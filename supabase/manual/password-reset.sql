-- Secure password recovery tokens.
-- Safe to re-run. Apply after platform_accounts exists.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.platform_password_reset_tokens (
  id bigserial PRIMARY KEY,
  email text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS platform_password_reset_tokens_email_created_idx
  ON public.platform_password_reset_tokens (email, created_at DESC);
CREATE INDEX IF NOT EXISTS platform_password_reset_tokens_active_idx
  ON public.platform_password_reset_tokens (token_hash, expires_at)
  WHERE used_at IS NULL;

GRANT ALL ON public.platform_password_reset_tokens TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.platform_password_reset_tokens_id_seq TO service_role;
ALTER TABLE public.platform_password_reset_tokens ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.create_password_reset_token(
  _email text,
  _raw_token text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $function$
DECLARE
  target_email text := lower(trim(_email));
BEGIN
  IF target_email IS NULL OR target_email = ''
     OR _raw_token IS NULL OR char_length(_raw_token) < 32 THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.platform_accounts
    WHERE lower(trim(email)) = target_email
      AND role = 'user'
      AND status = 'active'
  ) THEN
    RETURN false;
  END IF;

  UPDATE public.platform_password_reset_tokens
  SET used_at = now()
  WHERE lower(trim(email)) = target_email
    AND used_at IS NULL;

  INSERT INTO public.platform_password_reset_tokens(email, token_hash, expires_at)
  VALUES (
    target_email,
    encode(extensions.digest(_raw_token::bytea, 'sha256'), 'hex'),
    now() + interval '15 minutes'
  );

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_password_reset(
  _raw_token text,
  _new_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $function$
DECLARE
  token_row public.platform_password_reset_tokens%ROWTYPE;
  target_account public.platform_accounts%ROWTYPE;
  token_hash text;
BEGIN
  IF _raw_token IS NULL OR char_length(_raw_token) < 32 THEN
    RAISE EXCEPTION 'INVALID_RESET_TOKEN';
  END IF;
  IF _new_password IS NULL OR char_length(_new_password) < 6 THEN
    RAISE EXCEPTION 'INVALID_PASSWORD';
  END IF;

  token_hash := encode(extensions.digest(_raw_token::bytea, 'sha256'), 'hex');
  SELECT * INTO token_row
  FROM public.platform_password_reset_tokens
  WHERE token_hash = token_hash
    AND used_at IS NULL
    AND expires_at > now()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_OR_EXPIRED_TOKEN';
  END IF;

  SELECT * INTO target_account
  FROM public.platform_accounts
  WHERE lower(trim(email)) = lower(trim(token_row.email))
    AND role = 'user'
    AND status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_RESET_TOKEN';
  END IF;

  UPDATE public.platform_accounts
  SET password_hash = encode(
        extensions.digest(
          ('quantyra:' || lower(trim(target_account.email)) || ':' || _new_password)::bytea,
          'sha256'
        ),
        'hex'
      ),
      updated_at = now()
  WHERE email = target_account.email;

  UPDATE public.platform_password_reset_tokens
  SET used_at = now()
  WHERE id = token_row.id;

  RETURN jsonb_build_object('email', target_account.email);
END;
$function$;

REVOKE ALL ON FUNCTION public.create_password_reset_token(text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_password_reset_token(text, text)
  TO service_role;

REVOKE ALL ON FUNCTION public.complete_password_reset(text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_password_reset(text, text)
  TO service_role;

COMMIT;
