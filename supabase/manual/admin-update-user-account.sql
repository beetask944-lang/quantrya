-- Admin-only user identity updates. Apply after the platform schema and
-- pgcrypto extension are available. Safe to re-run.

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.admin_update_user_account(
  _token uuid,
  _target_email text,
  _new_email text,
  _new_username text,
  _new_phone text,
  _new_password text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $function$
DECLARE
  actor_email text;
  target_row public.platform_accounts%ROWTYPE;
  target_email text := lower(trim(_target_email));
  new_email text := lower(trim(_new_email));
  new_username text := lower(trim(_new_username));
  new_phone text := nullif(trim(_new_phone), '');
  new_password text := nullif(_new_password, '');
  new_password_hash text;
  constraint_name text;
BEGIN
  IF _token IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHORISED';
  END IF;

  SELECT a.email INTO actor_email
  FROM public.platform_sessions AS s
  JOIN public.platform_accounts AS a ON a.email = s.email AND a.role = s.role
  WHERE s.token = _token
    AND s.role = 'admin'
    AND a.role = 'admin'
    AND a.status = 'active'
  FOR SHARE OF a;

  IF actor_email IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHORISED';
  END IF;

  IF target_email IS NULL
     OR target_email = ''
     OR new_email IS NULL
     OR new_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     OR new_username IS NULL
     OR new_username = ''
     OR length(new_username) > 64
     OR length(coalesce(new_phone, '')) > 64 THEN
    RAISE EXCEPTION 'INVALID_USER_DETAILS';
  END IF;
  IF new_password IS NOT NULL AND length(new_password) < 6 THEN
    RAISE EXCEPTION 'INVALID_PASSWORD';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('account-email:' || new_email, 713));
  PERFORM pg_advisory_xact_lock(hashtextextended('account-username:' || new_username, 713));

  SELECT * INTO target_row
  FROM public.platform_accounts
  WHERE email = target_email AND role = 'user'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.platform_accounts
    WHERE lower(trim(email)) = new_email AND email <> target_row.email
  ) OR EXISTS (
    SELECT 1 FROM public.platform_cleared_accounts
    WHERE lower(trim(email)) = new_email
  ) THEN
    RAISE EXCEPTION 'EMAIL_ALREADY_IN_USE';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.platform_accounts
    WHERE lower(trim(username)) = new_username AND email <> target_row.email
  ) THEN
    RAISE EXCEPTION 'USERNAME_ALREADY_IN_USE';
  END IF;
  IF new_email <> target_row.email AND new_password IS NULL THEN
    RAISE EXCEPTION 'NEW_PASSWORD_REQUIRED';
  END IF;

  IF new_email <> target_row.email AND (
       EXISTS (SELECT 1 FROM public.platform_wallets WHERE lower(trim(email)) = new_email)
    OR EXISTS (SELECT 1 FROM public.platform_ledger WHERE lower(trim(email)) = new_email)
    OR EXISTS (SELECT 1 FROM public.platform_payments WHERE lower(trim(email)) = new_email)
    OR EXISTS (SELECT 1 FROM public.platform_earnings WHERE lower(trim(email)) = new_email)
    OR EXISTS (SELECT 1 FROM public.platform_earnings_ledger WHERE lower(trim(email)) = new_email)
    OR EXISTS (SELECT 1 FROM public.platform_profit_transfers WHERE lower(trim(email)) = new_email)
    OR EXISTS (SELECT 1 FROM public.platform_investments WHERE lower(trim(email)) = new_email)
    OR EXISTS (SELECT 1 FROM public.platform_holdings WHERE lower(trim(email)) = new_email)
    OR EXISTS (SELECT 1 FROM public.platform_trades WHERE lower(trim(email)) = new_email)
    OR EXISTS (SELECT 1 FROM public.platform_rewards WHERE lower(trim(email)) = new_email)
    OR EXISTS (SELECT 1 FROM public.platform_loan_applications WHERE lower(trim(email)) = new_email)
  ) THEN
    RAISE EXCEPTION 'EMAIL_ALREADY_IN_USE';
  END IF;

  IF new_password IS NOT NULL THEN
    new_password_hash := encode(
      extensions.digest(convert_to('quantyra:' || new_email || ':' || new_password, 'UTF8'), 'sha256'),
      'hex'
    );
  ELSE
    new_password_hash := target_row.password_hash;
  END IF;

  IF new_email <> target_row.email THEN
    DELETE FROM public.platform_sessions WHERE email = target_row.email;
    UPDATE public.platform_wallets SET email = new_email WHERE email = target_row.email;
    UPDATE public.platform_ledger SET email = new_email WHERE email = target_row.email;
    UPDATE public.platform_payments
    SET email = new_email,
        data = CASE WHEN data ? 'email' THEN jsonb_set(data, '{email}', to_jsonb(new_email), false) ELSE data END
    WHERE email = target_row.email;
    UPDATE public.platform_earnings SET email = new_email WHERE email = target_row.email;
    UPDATE public.platform_earnings_ledger SET email = new_email WHERE email = target_row.email;
    UPDATE public.platform_profit_transfers SET email = new_email WHERE email = target_row.email;
    UPDATE public.platform_investments SET email = new_email WHERE email = target_row.email;
    UPDATE public.platform_holdings SET email = new_email WHERE email = target_row.email;
    UPDATE public.platform_trades
    SET email = new_email,
        data = CASE WHEN data ? 'email' THEN jsonb_set(data, '{email}', to_jsonb(new_email), false) ELSE data END
    WHERE email = target_row.email;
    UPDATE public.platform_rewards
    SET email = new_email,
        data = CASE WHEN data ? 'email' THEN jsonb_set(data, '{email}', to_jsonb(new_email), false) ELSE data END
    WHERE email = target_row.email;
    UPDATE public.platform_loan_applications
    SET email = new_email,
        applicant_username = new_username,
        applicant_phone = coalesce(new_phone, '')
    WHERE email = target_row.email;
    UPDATE public.platform_chat_messages
    SET customer_email = new_email
    WHERE lower(trim(customer_email)) = target_row.email;
    UPDATE public.platform_chat_messages AS old_message
    SET conversation_id = new_email
    WHERE old_message.conversation_id = target_row.email
      AND NOT EXISTS (
        SELECT 1
        FROM public.platform_chat_messages AS new_message
        WHERE new_message.conversation_id = new_email
          AND new_message.client_key = old_message.client_key
      );
  END IF;

  UPDATE public.platform_accounts
  SET email = new_email,
      username = new_username,
      phone = new_phone,
      password_hash = new_password_hash,
      data = jsonb_set(
        jsonb_set(
          CASE WHEN data ? 'email' THEN jsonb_set(data, '{email}', to_jsonb(new_email), false) ELSE data END,
          '{username}', to_jsonb(new_username), false
        ),
        '{phone}', coalesce(to_jsonb(new_phone), 'null'::jsonb), false
      ),
      updated_at = now()
  WHERE email = target_row.email;

  RETURN jsonb_build_object(
    'email', new_email,
    'username', new_username,
    'phone', new_phone
  );
EXCEPTION
  WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS constraint_name = CONSTRAINT_NAME;
    IF position('username' IN lower(constraint_name)) > 0 THEN
      RAISE EXCEPTION 'USERNAME_ALREADY_IN_USE';
    END IF;
    RAISE EXCEPTION 'EMAIL_ALREADY_IN_USE';
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_update_user_account(uuid, text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_user_account(uuid, text, text, text, text, text)
  TO service_role;
