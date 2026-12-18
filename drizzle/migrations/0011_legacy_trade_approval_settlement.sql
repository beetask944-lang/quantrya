CREATE OR REPLACE FUNCTION public.request_legacy_trade_closure(_token uuid,_id bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e text; t public.platform_trades%ROWTYPE; position jsonb; amount numeric; started timestamptz; duration numeric;
BEGIN
 SELECT a.email INTO e FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role WHERE s.token=_token AND a.status='active';
 IF e IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 SELECT * INTO t FROM public.platform_trades WHERE email=e AND data->>'id'=_id::text FOR UPDATE;
 IF NOT FOUND OR t.data->>'status'<>'open' THEN RAISE EXCEPTION 'TRADE_NOT_OPEN'; END IF;
 position:=coalesce(t.data->'position','{}'::jsonb);
 amount:=coalesce((position->>'amount')::numeric,(t.data->>'qty')::numeric*(t.data->>'price')::numeric);
 started:=coalesce((position->>'openedAt')::timestamptz,t.created_at);
 duration:=coalesce((position->>'durationHours')::numeric,24);
 IF amount IS NULL OR amount<=0 OR coalesce((t.data->>'price')::numeric,0)<=0 THEN RAISE EXCEPTION 'INVALID_TRADE'; END IF;
 position:=position||jsonb_build_object('id',_id,'legacyTradeId',_id,'ownerEmail',e,'sym',t.data->>'symbol','name',coalesce(position->>'name',t.data->>'symbol'),'cls',coalesce(t.data->>'segment','crypto'),'side',t.data->>'side','amount',amount,'entry',t.data->'price','digits',coalesce(position->'digits','2'::jsonb),'openedAt',started,'durationHours',duration,'durationLabel',coalesce(position->>'durationLabel','Market trade'),'rate',0);
 INSERT INTO public.platform_investments(id,email,data,status,opened_at,ends_at,close_status) VALUES(_id,e,position,'active',started,coalesce((position->>'maturesAt')::timestamptz,started+duration*interval '1 hour'),'pending') ON CONFLICT(id) DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM public.platform_investments WHERE id=_id AND email=e AND data->>'legacyTradeId'=_id::text) THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
 RETURN public.investment_action(e,_id,'close');
END $$;
CREATE OR REPLACE FUNCTION public.admin_patch_legacy_trade(_token uuid,_email text,_id bigint,_patch jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor text; t public.platform_trades%ROWTYPE; e text:=lower(trim(_email)); next_data jsonb; amount numeric;
BEGIN
 SELECT a.email INTO actor FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role WHERE s.token=_token AND s.role='admin' AND a.status='active';
 IF actor IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 SELECT * INTO t FROM public.platform_trades WHERE email=e AND data->>'id'=_id::text FOR UPDATE;
 IF NOT FOUND OR t.data->>'status'='deleted' THEN RAISE EXCEPTION 'TRADE_NOT_FOUND'; END IF;
 next_data:=t.data||_patch;
 amount:=coalesce((t.data->'position'->>'amount')::numeric,(t.data->>'qty')::numeric*(t.data->>'price')::numeric,0);
 IF _patch->>'status'='cancelled' AND t.data->>'status'='pending' THEN
  PERFORM public.apply_balance_change(e,amount,'trade-refund','trade:refund:'||t.id);
 ELSIF _patch->>'status'='closed' AND t.data->>'status'='open' THEN
  IF EXISTS(SELECT 1 FROM public.platform_investments WHERE id=_id AND email=e) THEN RAISE EXCEPTION 'USE_CLOSURE_APPROVAL'; END IF;
  PERFORM public.apply_balance_change(e,greatest(0,amount+coalesce((next_data->>'profitOverride')::numeric,(next_data->>'pnl')::numeric,0)),'trade-close','trade:close:'||t.id);
 END IF;
 UPDATE public.platform_trades SET data=next_data WHERE id=t.id AND email=e;
END $$;
REVOKE ALL ON FUNCTION public.request_legacy_trade_closure(uuid,bigint),public.admin_patch_legacy_trade(uuid,text,bigint,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.request_legacy_trade_closure(uuid,bigint),public.admin_patch_legacy_trade(uuid,text,bigint,jsonb) TO service_role;