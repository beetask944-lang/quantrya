-- Admin live-chat unread badge.
-- Safe to re-run. Apply after platform_chat_messages and account/session tables exist.

BEGIN;

ALTER TABLE public.platform_chat_messages
  ADD COLUMN IF NOT EXISTS admin_read boolean NOT NULL DEFAULT false;

UPDATE public.platform_chat_messages
SET admin_read = false
WHERE admin_read IS NULL;

CREATE INDEX IF NOT EXISTS platform_chat_messages_admin_read_created_idx
  ON public.platform_chat_messages (admin_read, created_at);

CREATE OR REPLACE FUNCTION public.admin_get_unread_chat_count(_token uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  unread_count integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.platform_sessions AS s
    JOIN public.platform_accounts AS a
      ON lower(trim(a.email)) = lower(trim(s.email))
     AND a.role = s.role
    WHERE s.token = _token
      AND s.role = 'admin'
      AND a.role = 'admin'
      AND a.status = 'active'
  ) THEN
    RAISE EXCEPTION 'NOT_AUTHORISED';
  END IF;

  SELECT count(*)::integer
    INTO unread_count
  FROM public.platform_chat_messages
  WHERE sender = 'user'
    AND admin_read = false
    AND deleted_at IS NULL;

  RETURN unread_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_mark_chat_read(_token uuid, _user_email text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  target_email text := lower(trim(_user_email));
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.platform_sessions AS s
    JOIN public.platform_accounts AS a
      ON lower(trim(a.email)) = lower(trim(s.email))
     AND a.role = s.role
    WHERE s.token = _token
      AND s.role = 'admin'
      AND a.role = 'admin'
      AND a.status = 'active'
  ) THEN
    RAISE EXCEPTION 'NOT_AUTHORISED';
  END IF;

  IF target_email IS NULL OR target_email = '' THEN
    RAISE EXCEPTION 'INVALID_USER_EMAIL';
  END IF;

  UPDATE public.platform_chat_messages
  SET admin_read = true
  WHERE lower(trim(customer_email)) = target_email
    AND sender = 'user'
    AND admin_read = false
    AND deleted_at IS NULL;

  RETURN public.admin_get_unread_chat_count(_token);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_get_unread_chat_count(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_unread_chat_count(uuid)
  TO service_role;

REVOKE ALL ON FUNCTION public.admin_mark_chat_read(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_mark_chat_read(uuid, text)
  TO service_role;

COMMIT;
