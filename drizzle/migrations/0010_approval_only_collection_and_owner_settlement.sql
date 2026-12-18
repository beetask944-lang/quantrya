ALTER TABLE public.platform_investments ADD COLUMN IF NOT EXISTS collect_request_id uuid;
UPDATE public.platform_investments SET collected=greatest(0,collected-pending_collect),collect_request_id=gen_random_uuid() WHERE pending_collect>0 AND collect_request_id IS NULL;
CREATE OR REPLACE FUNCTION public.apply_balance_change(_email text,_delta numeric,_kind text,_ref text,_clamp boolean DEFAULT false) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cur numeric; nxt numeric; e text:=lower(trim(_email)); scoped_ref text;
BEGIN
 IF e IS NULL OR e='' OR _delta IS NULL OR _delta::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
 scoped_ref:=CASE WHEN _ref IS NULL THEN NULL ELSE e||':'||_ref END;
 INSERT INTO public.platform_wallets(email) VALUES(e) ON CONFLICT(email) DO NOTHING;
 SELECT balance INTO cur FROM public.platform_wallets WHERE email=e FOR UPDATE;
 IF _ref IS NOT NULL AND EXISTS(SELECT 1 FROM public.platform_ledger WHERE email=e AND ref IN (_ref,scoped_ref)) THEN RETURN cur; END IF;
 nxt:=round(cur+_delta,2);
 IF nxt<0 THEN IF _clamp THEN nxt:=0; ELSE RAISE EXCEPTION 'INSUFFICIENT_FUNDS'; END IF; END IF;
 UPDATE public.platform_wallets SET balance=nxt,updated_at=now() WHERE email=e;
 INSERT INTO public.platform_ledger(email,delta,balance_after,kind,ref) VALUES(e,nxt-cur,nxt,_kind,scoped_ref);
 RETURN nxt;
END $$;
CREATE OR REPLACE FUNCTION public.investment_action(_email text,_id bigint,_action text,_data jsonb DEFAULT '{}'::jsonb,_price numeric DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.platform_investments%ROWTYPE; t public.platform_trades%ROWTYPE; amount numeric; profit numeric; available numeric; credit numeric; e text:=lower(trim(_email)); elapsed_days numeric;
BEGIN
 IF _action='adopt-trade' THEN
  SELECT * INTO t FROM public.platform_trades WHERE email=e AND data->>'id'=_id::text FOR UPDATE;
  IF NOT FOUND OR t.data->>'status'<>'open' OR t.data->'position' IS NULL THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
  INSERT INTO public.platform_investments(id,email,data,status,opened_at,ends_at) VALUES(_id,e,(t.data->'position')||jsonb_build_object('id',_id,'legacyTradeId',_id,'profitOverride',t.data->'profitOverride'),'active',coalesce((t.data->'position'->>'openedAt')::timestamptz,now()),coalesce((t.data->'position'->>'maturesAt')::timestamptz,now()+coalesce((t.data->'position'->>'durationHours')::numeric,24)*interval '1 hour')) ON CONFLICT(id) DO NOTHING;
  IF NOT EXISTS(SELECT 1 FROM public.platform_investments WHERE id=_id AND email=e) THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
  RETURN jsonb_build_object('result','adopted');
 END IF;
 IF _action='submit' THEN
  amount:=(_data->>'amount')::numeric;
  IF amount IS NULL OR amount<=0 OR (_data->>'earnKind' IS NULL AND amount<50) OR coalesce((_data->>'durationHours')::numeric,0)<=0 OR coalesce((_data->>'entry')::numeric,0)<=0 THEN RAISE EXCEPTION 'INVALID_INVESTMENT'; END IF;
  INSERT INTO public.platform_investments(id,email,data) VALUES(_id,e,_data) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
   IF NOT EXISTS(SELECT 1 FROM public.platform_investments WHERE id=_id AND email=e) THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
   RETURN jsonb_build_object('result','exists');
  END IF;
  PERFORM public.apply_balance_change(e,-amount,'investment','investment:open:'||_id);
  RETURN jsonb_build_object('result','submitted');
 END IF;
 SELECT * INTO p FROM public.platform_investments WHERE id=_id AND email=e FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
 amount:=(p.data->>'amount')::numeric;
 IF _action='approve' AND p.status='pending' THEN
  UPDATE public.platform_investments SET status='active',opened_at=now(),ends_at=now()+((p.data->>'durationHours')::numeric*interval '1 hour') WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','approved');
 ELSIF _action='reject' AND p.status='pending' THEN
  PERFORM public.apply_balance_change(e,amount,'investment-refund','investment:refund:'||_id);
  UPDATE public.platform_investments SET status='rejected' WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','rejected');
 ELSIF _action='adjust' AND p.status='active' THEN
  UPDATE public.platform_investments SET profit_adjustment=(_data->>'profit')::numeric WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','updated');
 ELSIF _action='reject-close' AND p.close_status='pending' AND p.status='active' THEN
  UPDATE public.platform_investments SET close_status='rejected' WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','rejected');
 ELSIF _action='approve-collect' AND p.status='active' AND p.collect_status='pending' AND p.pending_collect>0 THEN
  PERFORM public.apply_balance_change(e,p.pending_collect,'investment-profit','investment:profit:'||_id||':'||p.collect_request_id);
  UPDATE public.platform_investments SET collected=collected+pending_collect,pending_collect=0,collect_status='approved' WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','approved','credit',p.pending_collect);
 ELSIF _action='reject-collect' AND p.status='active' AND p.collect_status='pending' THEN
  UPDATE public.platform_investments SET pending_collect=0,collect_status='rejected' WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','rejected');
 ELSIF _action IN ('approve-collect','reject-collect') AND p.collect_status IN ('approved','rejected') AND p.pending_collect=0 THEN
  RETURN jsonb_build_object('result',p.collect_status,'alreadyProcessed',true,'credit',0);
 ELSIF _action='approve-close' AND p.status='closed' THEN
  RETURN jsonb_build_object('result','approved','alreadyProcessed',true,'credit',0);
 END IF;
 IF p.status<>'active' THEN RAISE EXCEPTION 'INVESTMENT_NOT_ACTIVE'; END IF;
 IF _action IN ('request-close','close') THEN
  UPDATE public.platform_investments SET close_status='pending' WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','submitted');
 END IF;
 IF _action='collect' AND (p.collect_status='pending' OR p.pending_collect>0) THEN RETURN jsonb_build_object('result','submitted','alreadyPending',true,'pendingAmount',p.pending_collect); END IF;
 IF _action='collect' AND p.close_status='pending' THEN RAISE EXCEPTION 'CLOSE_PENDING'; END IF;
 IF p.data->>'earnKind' IN ('staking','mining') THEN
  elapsed_days:=greatest(0,extract(epoch FROM (least(now(),p.ends_at)-p.opened_at))/86400);
  profit:=round(amount*coalesce((p.data->>'dailyRate')::numeric,0)/100*elapsed_days+p.profit_adjustment,2);
 ELSE
  IF _price IS NULL OR _price<=0 THEN RAISE EXCEPTION 'QUOTE_UNAVAILABLE'; END IF;
  profit:=round(coalesce((p.data->>'profitOverride')::numeric,((_price-(p.data->>'entry')::numeric)/(p.data->>'entry')::numeric)*amount*(CASE WHEN p.data->>'side'='SELL' THEN -1 ELSE 1 END))+p.profit_adjustment,2);
  IF p.data->>'legacyTradeId' IS NOT NULL THEN
   profit:=round(coalesce((SELECT coalesce(data->>'profitOverride',data->>'pnl')::numeric FROM public.platform_trades WHERE email=e AND data->>'id'=p.data->>'legacyTradeId' LIMIT 1),profit),2);
  END IF;
 END IF;
 available:=greatest(0,profit-p.collected);
 IF _action='collect' THEN
  IF available<=0 THEN RAISE EXCEPTION 'NO_AVAILABLE_PROFIT'; END IF;
  UPDATE public.platform_investments SET pending_collect=available,collect_status='pending',collect_request_id=gen_random_uuid() WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','submitted','pendingAmount',available);
 ELSIF _action='approve-close' AND p.close_status='pending' THEN
  credit:=greatest(0,amount+profit-p.collected);
  PERFORM public.apply_balance_change(e,credit,'investment-close','investment:close:'||_id);
  UPDATE public.platform_investments SET status='closed',close_status='approved',pending_collect=0,collect_status=CASE WHEN p.pending_collect>0 THEN 'approved' ELSE collect_status END,collected=collected+p.pending_collect,data=data||jsonb_build_object('finalProfit',profit) WHERE id=_id AND email=e;
  IF p.data->>'legacyTradeId' IS NOT NULL THEN
   UPDATE public.platform_trades SET data=data||jsonb_build_object('status','closed','pnl',profit) WHERE email=e AND data->>'id'=p.data->>'legacyTradeId';
  ELSE
   INSERT INTO public.platform_trades(email,data) VALUES(e,jsonb_build_object('id',_id,'user',e,'email',e,'symbol',p.data->>'sym','side',p.data->>'side','qty',amount/(p.data->>'entry')::numeric,'price',(p.data->>'entry')::numeric,'pnl',profit,'status','closed','createdAt',now(),'segment',coalesce(p.data->>'earnKind',p.data->>'cls')));
  END IF;
  RETURN jsonb_build_object('result','approved','credit',credit);
 END IF;
 RAISE EXCEPTION 'INVALID_ACTION';
END $$;
CREATE OR REPLACE FUNCTION public.settle_holding_sale(_token uuid,_sym text,_units numeric,_price numeric,_ref uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e text; h public.platform_holdings%ROWTYPE; credit numeric; cost numeric; balance_after numeric;
BEGIN
 SELECT a.email INTO e FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role WHERE s.token=_token AND a.status='active';
 IF e IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 IF _units IS NULL OR _units<=0 OR _price IS NULL OR _price<=0 OR _ref IS NULL THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(e||':sale:'||_ref,719));
 SELECT delta INTO credit FROM public.platform_ledger WHERE email=e AND ref=e||':asset-sale:'||_ref;
 IF FOUND THEN RETURN jsonb_build_object('credit',credit,'alreadyProcessed',true); END IF;
 SELECT * INTO h FROM public.platform_holdings WHERE email=e AND sym=_sym FOR UPDATE;
 IF NOT FOUND OR h.units<_units THEN RAISE EXCEPTION 'INSUFFICIENT_HOLDINGS'; END IF;
 credit:=round(_units*_price,2); cost:=h.cost_usd*_units/h.units;
 UPDATE public.platform_holdings SET units=units-_units,cost_usd=cost_usd-cost,updated_at=now() WHERE email=e AND sym=_sym;
 balance_after:=public.apply_balance_change(e,credit,'asset-sale','asset-sale:'||_ref);
 RETURN jsonb_build_object('credit',credit,'balance',balance_after,'profit',credit-cost);
END $$;
REVOKE ALL ON FUNCTION public.settle_holding_sale(uuid,text,numeric,numeric,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.settle_holding_sale(uuid,text,numeric,numeric,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.apply_balance_change(text,numeric,text,text,boolean), public.investment_action(text,bigint,text,jsonb,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_balance_change(text,numeric,text,text,boolean), public.investment_action(text,bigint,text,jsonb,numeric) TO service_role;