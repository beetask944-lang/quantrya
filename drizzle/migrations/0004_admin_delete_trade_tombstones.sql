CREATE OR REPLACE FUNCTION public.admin_delete_trade(_token uuid, _id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE actor_email text;
BEGIN
  SELECT s.email INTO actor_email FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email WHERE s.token=_token AND s.role='admin' AND a.role='admin' AND a.status='active';
  IF actor_email IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
  PERFORM id FROM public.platform_investments WHERE id=_id FOR UPDATE;
  UPDATE public.platform_investments SET status='deleted',close_status=NULL WHERE id=_id;
  UPDATE public.platform_trades SET data=data || jsonb_build_object('status','deleted','deletedAt',now(),'deletedBy',actor_email) WHERE data->>'id'=_id::text;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_delete_trade(uuid,bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_trade(uuid,bigint) TO service_role;