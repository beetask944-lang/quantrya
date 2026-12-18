CREATE TABLE public.platform_cleared_accounts (
 email text PRIMARY KEY,
 cleared_at timestamptz NOT NULL DEFAULT now(),
 cleared_by text NOT NULL
);
GRANT ALL ON public.platform_cleared_accounts TO service_role;
ALTER TABLE public.platform_cleared_accounts ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.prevent_cleared_account_recreation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(lower(trim(NEW.email)), 713));
 IF EXISTS(SELECT 1 FROM public.platform_cleared_accounts WHERE email=lower(trim(NEW.email))) THEN
  RAISE EXCEPTION 'ACCOUNT_PERMANENTLY_CLEARED';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER prevent_cleared_account_recreation BEFORE INSERT OR UPDATE ON public.platform_accounts
FOR EACH ROW EXECUTE FUNCTION public.prevent_cleared_account_recreation();

CREATE OR REPLACE FUNCTION public.admin_clear_deleted_accounts(_token uuid, _emails text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor_email text; target text; target_status text; target_role text; cleared text[] := ARRAY[]::text[];
BEGIN
 SELECT a.email INTO actor_email FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role
 WHERE s.token=_token AND s.role='admin' AND a.status='active' FOR SHARE OF a;
 IF actor_email IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 IF coalesce(array_length(_emails,1),0)=0 OR array_length(_emails,1)>500 THEN RAISE EXCEPTION 'INVALID_SELECTION'; END IF;
 FOR target IN SELECT DISTINCT lower(trim(e)) FROM unnest(_emails) e ORDER BY 1 LOOP
  IF target='quantyra@admin' THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(target,713));
  SELECT status,role INTO target_status,target_role FROM public.platform_accounts WHERE email=target FOR UPDATE;
  IF NOT FOUND THEN
   IF EXISTS(SELECT 1 FROM public.platform_cleared_accounts WHERE email=target) THEN cleared:=array_append(cleared,target); CONTINUE; END IF;
   RAISE EXCEPTION 'ACCOUNT_NOT_FOUND';
  END IF;
  IF target_status<>'deleted' OR target_role<>'user' THEN RAISE EXCEPTION 'ONLY_DELETED_USER_ACCOUNTS'; END IF;
  INSERT INTO public.platform_cleared_accounts(email,cleared_by) VALUES(target,actor_email);
  DELETE FROM public.platform_sessions WHERE email=target;
  DELETE FROM public.platform_accounts WHERE email=target AND status='deleted' AND role='user';
  cleared:=array_append(cleared,target);
 END LOOP;
 RETURN jsonb_build_object('emails',cleared);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_clear_deleted_accounts(uuid,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_clear_deleted_accounts(uuid,text[]) TO service_role;
REVOKE ALL ON FUNCTION public.prevent_cleared_account_recreation() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_cleared_account_recreation() TO service_role;