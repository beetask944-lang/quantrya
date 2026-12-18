ALTER TABLE public.platform_investments ADD COLUMN restarted_from bigint;
CREATE UNIQUE INDEX platform_investments_restart_once ON public.platform_investments(restarted_from) WHERE restarted_from IS NOT NULL;
CREATE SEQUENCE public.platform_investment_restart_ids START WITH 2000000000000000;
GRANT USAGE, SELECT ON SEQUENCE public.platform_investment_restart_ids TO service_role;
CREATE OR REPLACE FUNCTION public.admin_continue_investment(_token uuid, _id bigint, _price numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.platform_investments%ROWTYPE; next_id bigint; amount numeric; duration_hours numeric; actor_email text; next_data jsonb;
BEGIN
 SELECT a.email INTO actor_email FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email WHERE s.token=_token AND s.role='admin' AND a.role='admin' AND a.status='active';
 IF actor_email IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 SELECT * INTO p FROM public.platform_investments WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR p.status<>'closed' THEN RAISE EXCEPTION 'INVESTMENT_NOT_CLOSED'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.platform_accounts WHERE email=p.email AND status='active') THEN RAISE EXCEPTION 'ACCOUNT_UNAVAILABLE'; END IF;
 SELECT id INTO next_id FROM public.platform_investments WHERE restarted_from=_id;
 IF next_id IS NOT NULL THEN RETURN jsonb_build_object('result','already-running','id',next_id); END IF;
 amount := (p.data->>'amount')::numeric;
 duration_hours := (p.data->>'durationHours')::numeric;
 IF amount IS NULL OR amount<50 OR duration_hours IS NULL OR duration_hours<=0 OR duration_hours>8760 THEN RAISE EXCEPTION 'INVALID_INVESTMENT'; END IF;
 IF _price IS NULL OR _price<=0 THEN RAISE EXCEPTION 'QUOTE_UNAVAILABLE'; END IF;
 next_id := nextval('public.platform_investment_restart_ids');
 PERFORM public.apply_balance_change(p.email,-amount,'investment','investment:continue:'||_id);
 next_data := (p.data - 'finalProfit' - 'profitOverride' - 'closedAt' - 'deletedAt' - 'deletedBy') || jsonb_build_object('id',next_id,'entry',_price,'openedAt',now(),'status','active','rate',0);
 INSERT INTO public.platform_investments(id,email,data,status,opened_at,ends_at,restarted_from) VALUES(next_id,p.email,next_data,'active',now(),now()+(duration_hours * interval '1 hour'),_id);
 RETURN jsonb_build_object('result','running','id',next_id);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_continue_investment(uuid,bigint,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_continue_investment(uuid,bigint,numeric) TO service_role;