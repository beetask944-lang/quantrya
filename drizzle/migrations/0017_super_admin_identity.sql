-- Free the unique username so the current address can be created alongside the old one.
UPDATE public.platform_accounts
SET username = 'superadmin__legacy', updated_at = now()
WHERE email = 'quantyra@admin'
  AND NOT EXISTS (SELECT 1 FROM public.platform_accounts WHERE email = 'admin@quantyra.com');

-- Create the administrator account under its current address with the new password.
INSERT INTO public.platform_accounts (email, username, phone, role, status, password_hash, data, created_at, updated_at)
SELECT 'admin@quantyra.com', 'superadmin', phone, role, status,
       '79b659c909e83be1068733e6c37ad5c10b2d622e3d88fc96a2df8e8ca2379822',
       jsonb_set(coalesce(data, '{}'::jsonb), '{email}', '"admin@quantyra.com"'::jsonb),
       created_at, now()
FROM public.platform_accounts
WHERE email = 'quantyra@admin'
  AND NOT EXISTS (SELECT 1 FROM public.platform_accounts WHERE email = 'admin@quantyra.com');

-- Sessions opened before the move keep working under the new address.
UPDATE public.platform_sessions SET email = 'admin@quantyra.com' WHERE email = 'quantyra@admin';

-- Remove the previous address now that the current one is in place.
DELETE FROM public.platform_accounts
WHERE email = 'quantyra@admin'
  AND EXISTS (SELECT 1 FROM public.platform_accounts WHERE email = 'admin@quantyra.com');

-- Permanent clearing keeps protecting both addresses.
CREATE OR REPLACE FUNCTION public.admin_clear_deleted_accounts(_token uuid, _emails text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor_email text; target text; target_status text; target_role text; cleared text[] := ARRAY[]::text[];
BEGIN
 SELECT a.email INTO actor_email FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role
 WHERE s.token=_token AND s.role='admin' AND a.status='active' FOR SHARE OF a;
 IF actor_email IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 IF coalesce(array_length(_emails,1),0)=0 OR array_length(_emails,1)>500 THEN RAISE EXCEPTION 'INVALID_SELECTION'; END IF;
 FOR target IN SELECT DISTINCT lower(trim(e)) FROM unnest(_emails) e ORDER BY 1 LOOP
  IF target IN ('admin@quantyra.com','quantyra@admin') THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT'; END IF;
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