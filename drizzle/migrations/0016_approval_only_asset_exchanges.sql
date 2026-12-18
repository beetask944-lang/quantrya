CREATE OR REPLACE FUNCTION public.request_asset_exchange(_token uuid,_from text,_to text,_units numeric,_from_price numeric,_to_price numeric,_name text,_cls text,_ref uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE owner text; h public.platform_holdings%ROWTYPE; request_id bigint; amount numeric; cost numeric; source_name text; adjustment numeric:=0;
BEGIN
 SELECT a.email INTO owner FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email WHERE s.token=_token AND a.status='active';
 IF owner IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 IF _from=_to OR _to='USD' OR _units IS NULL OR _units<=0 OR _from_price IS NULL OR _from_price<=0 OR _to_price IS NULL OR _to_price<=0 THEN RAISE EXCEPTION 'INVALID_EXCHANGE'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('asset-exchange:'||owner,0));
 SELECT id INTO request_id FROM public.platform_investments WHERE email=owner AND data->>'exchangeRef'=_ref::text;
 IF request_id IS NOT NULL THEN RETURN jsonb_build_object('result','submitted','id',request_id,'alreadyPending',true); END IF;
 request_id:=nextval('public.platform_investment_restart_ids'); amount:=round(_units*_from_price,2);
 IF amount<=0 THEN RAISE EXCEPTION 'INVALID_EXCHANGE'; END IF;
 IF _from='USD' THEN PERFORM public.apply_balance_change(owner,-amount,'investment','exchange:open:'||request_id); cost:=amount; source_name:='USD';
 ELSE
 SELECT * INTO h FROM public.platform_holdings WHERE email=owner AND sym=_from FOR UPDATE;
 IF NOT FOUND OR h.units<_units THEN RAISE EXCEPTION 'INSUFFICIENT_HOLDINGS'; END IF;
 cost:=h.cost_usd*_units/h.units; adjustment:=h.pnl_adjustment*_units/h.units; source_name:=h.name;
 UPDATE public.platform_holdings SET units=units-_units,cost_usd=cost_usd-cost,pnl_adjustment=pnl_adjustment-adjustment,updated_at=now() WHERE email=owner AND sym=_from;
 END IF;
 INSERT INTO public.platform_investments(id,email,data,status) VALUES(request_id,owner,jsonb_build_object('id',request_id,'sym',_to,'name',_name,'cls',_cls,'side','BUY','amount',amount,'entry',_to_price,'digits',6,'rate',0,'earnKind','asset-exchange','exchangeRef',_ref,'fromSym',_from,'fromName',source_name,'fromUnits',_units,'fromCost',cost,'fromAdjustment',adjustment,'toUnits',amount/_to_price),'pending');
 RETURN jsonb_build_object('result','submitted','id',request_id);
END $$;
REVOKE ALL ON FUNCTION public.request_asset_exchange(uuid,text,text,numeric,numeric,numeric,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.request_asset_exchange(uuid,text,text,numeric,numeric,numeric,text,text,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.decide_asset_exchange(_token uuid,_id bigint,_approved boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor text; p public.platform_investments%ROWTYPE; amount numeric;
BEGIN
 SELECT a.email INTO actor FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email WHERE s.token=_token AND s.role='admin' AND a.role='admin' AND a.status='active';
 IF actor IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 SELECT * INTO p FROM public.platform_investments WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR p.data->>'earnKind'<>'asset-exchange' THEN RAISE EXCEPTION 'EXCHANGE_NOT_FOUND'; END IF;
 IF p.status IN ('closed','rejected') THEN RETURN jsonb_build_object('result',CASE WHEN p.status='closed' THEN 'approved' ELSE 'rejected' END,'alreadyProcessed',true); END IF;
 IF p.status<>'pending' THEN RAISE EXCEPTION 'INVALID_EXCHANGE'; END IF;
 amount:=(p.data->>'amount')::numeric;
 IF _approved THEN
 INSERT INTO public.platform_holdings(email,sym,name,units,cost_usd) VALUES(p.email,p.data->>'sym',p.data->>'name',(p.data->>'toUnits')::numeric,amount) ON CONFLICT(email,sym) DO UPDATE SET units=platform_holdings.units+excluded.units,cost_usd=platform_holdings.cost_usd+excluded.cost_usd,updated_at=now();
 UPDATE public.platform_investments SET status='closed',data=data||jsonb_build_object('finalProfit',0) WHERE id=_id;
 INSERT INTO public.platform_trades(email,data) VALUES(p.email,jsonb_build_object('id',_id,'email',p.email,'user',p.email,'symbol',p.data->>'sym','side','BUY','qty',(p.data->>'toUnits')::numeric,'price',(p.data->>'entry')::numeric,'pnl',0,'status','closed','createdAt',now(),'segment',p.data->>'cls','source','manual'));
 ELSE
 IF p.data->>'fromSym'='USD' THEN PERFORM public.apply_balance_change(p.email,amount,'investment-refund','exchange:refund:'||_id);
 ELSE
 INSERT INTO public.platform_holdings(email,sym,name,units,cost_usd,pnl_adjustment) VALUES(p.email,p.data->>'fromSym',p.data->>'fromName',(p.data->>'fromUnits')::numeric,(p.data->>'fromCost')::numeric,(p.data->>'fromAdjustment')::numeric) ON CONFLICT(email,sym) DO UPDATE SET units=platform_holdings.units+excluded.units,cost_usd=platform_holdings.cost_usd+excluded.cost_usd,pnl_adjustment=platform_holdings.pnl_adjustment+excluded.pnl_adjustment,updated_at=now();
 END IF;
 UPDATE public.platform_investments SET status='rejected' WHERE id=_id;
 END IF;
 RETURN jsonb_build_object('result',CASE WHEN _approved THEN 'approved' ELSE 'rejected' END);
END $$;
REVOKE ALL ON FUNCTION public.decide_asset_exchange(uuid,bigint,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.decide_asset_exchange(uuid,bigint,boolean) TO service_role;