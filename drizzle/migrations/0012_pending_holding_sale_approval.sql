CREATE OR REPLACE FUNCTION public.settle_holding_sale(_token uuid,_sym text,_units numeric,_price numeric,_ref uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e text; h public.platform_holdings%ROWTYPE; proceeds numeric; cost numeric; request_id bigint; existing public.platform_investments%ROWTYPE;
BEGIN
 SELECT a.email INTO e FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role WHERE s.token=_token AND a.status='active';
 IF e IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 IF _units IS NULL OR _units<=0 OR _units::text IN ('NaN','Infinity','-Infinity') OR _price IS NULL OR _price<=0 OR _price::text IN ('NaN','Infinity','-Infinity') OR _ref IS NULL THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(e||':sale:'||_ref,719));
 SELECT * INTO existing FROM public.platform_investments WHERE email=e AND data->>'saleRef'=_ref::text;
 IF FOUND THEN RETURN jsonb_build_object('proceeds',(existing.data->>'amount')::numeric,'profit',(existing.data->>'saleProfit')::numeric,'id',existing.id,'pending',existing.status='active','alreadyProcessed',true); END IF;
 IF EXISTS(SELECT 1 FROM public.platform_ledger WHERE email=e AND ref=e||':asset-sale:'||_ref) THEN RAISE EXCEPTION 'ALREADY_PROCESSED'; END IF;
 SELECT * INTO h FROM public.platform_holdings WHERE email=e AND sym=_sym FOR UPDATE;
 IF NOT FOUND OR h.units<_units THEN RAISE EXCEPTION 'INSUFFICIENT_HOLDINGS'; END IF;
 proceeds:=round(_units*_price,2); cost:=h.cost_usd*_units/h.units;
 IF proceeds<=0 THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
 request_id:=('x'||substr(replace(_ref::text,'-',''),1,13))::bit(52)::bigint;
 INSERT INTO public.platform_investments(id,email,data,status,opened_at,ends_at,close_status)
 VALUES(request_id,e,jsonb_build_object('id',request_id,'ownerEmail',e,'sym',_sym,'name',h.name,'cls',CASE WHEN _sym LIKE '%/USDT' THEN 'crypto' WHEN length(_sym)=3 THEN 'forex' ELSE 'stocks' END,'side','SELL','amount',proceeds,'entry',1,'digits',2,'rate',0,'durationLabel','Instant','durationHours',0,'earnKind','asset-sale','profitOverride',0,'saleRef',_ref,'saleUnits',_units,'salePrice',_price,'saleCost',cost,'saleProfit',proceeds-cost),'active',now(),now(),'pending');
 UPDATE public.platform_holdings SET units=units-_units,cost_usd=cost_usd-cost,updated_at=now() WHERE email=e AND sym=_sym;
 RETURN jsonb_build_object('proceeds',proceeds,'profit',proceeds-cost,'id',request_id,'pending',true);
END $$;
CREATE OR REPLACE FUNCTION public.decide_holding_sale(_token uuid,_id bigint,_approved boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor text; p public.platform_investments%ROWTYPE; proceeds numeric;
BEGIN
 SELECT a.email INTO actor FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role WHERE s.token=_token AND s.role='admin' AND a.status='active';
 IF actor IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 SELECT * INTO p FROM public.platform_investments WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR p.data->>'earnKind'<>'asset-sale' THEN RAISE EXCEPTION 'SALE_NOT_FOUND'; END IF;
 IF p.status IN ('closed','rejected') THEN RETURN jsonb_build_object('result',p.close_status,'alreadyProcessed',true,'credit',0); END IF;
 IF p.status<>'active' OR p.close_status<>'pending' THEN RAISE EXCEPTION 'SALE_NOT_PENDING'; END IF;
 proceeds:=(p.data->>'amount')::numeric;
 IF _approved THEN
  PERFORM public.apply_balance_change(p.email,proceeds,'trade-close','sale:close:'||_id);
  UPDATE public.platform_investments SET status='closed',close_status='approved',data=data||jsonb_build_object('finalProfit',0) WHERE id=_id AND email=p.email;
  INSERT INTO public.platform_trades(email,data) VALUES(p.email,jsonb_build_object('id',_id,'email',p.email,'user',p.email,'symbol',p.data->>'sym','side','SELL','qty',p.data->'saleUnits','price',p.data->'salePrice','pnl',p.data->'saleProfit','status','closed','createdAt',now(),'segment',p.data->>'cls'));
  RETURN jsonb_build_object('result','approved','credit',proceeds);
 END IF;
 INSERT INTO public.platform_holdings(email,sym,name,units,cost_usd) VALUES(p.email,p.data->>'sym',p.data->>'name',(p.data->>'saleUnits')::numeric,(p.data->>'saleCost')::numeric)
 ON CONFLICT(email,sym) DO UPDATE SET units=platform_holdings.units+excluded.units,cost_usd=platform_holdings.cost_usd+excluded.cost_usd,updated_at=now();
 UPDATE public.platform_investments SET status='rejected',close_status='rejected' WHERE id=_id AND email=p.email;
 RETURN jsonb_build_object('result','rejected','credit',0);
END $$;
REVOKE ALL ON FUNCTION public.settle_holding_sale(uuid,text,numeric,numeric,uuid),public.decide_holding_sale(uuid,bigint,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.settle_holding_sale(uuid,text,numeric,numeric,uuid),public.decide_holding_sale(uuid,bigint,boolean) TO service_role;