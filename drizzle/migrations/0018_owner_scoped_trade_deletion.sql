CREATE OR REPLACE FUNCTION public.admin_delete_owner_trade(_token uuid,_id bigint,_email text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor_email text; owner_email text:=lower(trim(_email));
BEGIN
 SELECT a.email INTO actor_email FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email WHERE s.token=_token AND s.role='admin' AND a.role='admin' AND a.status='active';
 IF actor_email IS NULL OR owner_email IS NULL OR owner_email='' THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 PERFORM id FROM public.platform_investments WHERE id=_id AND email=owner_email FOR UPDATE;
 UPDATE public.platform_investments SET status='deleted',close_status=NULL WHERE id=_id AND email=owner_email;
 UPDATE public.platform_trades SET data=data||jsonb_build_object('status','deleted','deletedAt',now(),'deletedBy',actor_email) WHERE email=owner_email AND data->>'id'=_id::text;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_delete_owner_trade(uuid,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_owner_trade(uuid,bigint,text) TO service_role;
COMMENT ON FUNCTION public.admin_delete_trade(uuid,bigint) IS 'DEPRECATED: application uses owner-scoped admin_delete_owner_trade.';