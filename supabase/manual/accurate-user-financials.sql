-- Exact user-owned financial reads for dashboard, portfolio, profile and history.
-- Safe to re-run. Apply after the platform_accounts, platform_sessions,
-- platform_wallets, platform_ledger, platform_payments, platform_earnings,
-- platform_earnings_ledger, platform_profit_transfers, platform_investments,
-- platform_holdings and platform_trades tables exist.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE INDEX IF NOT EXISTS platform_wallets_normalized_email_idx
  ON public.platform_wallets (lower(trim(email)));
CREATE INDEX IF NOT EXISTS platform_ledger_normalized_email_created_idx
  ON public.platform_ledger (lower(trim(email)), created_at DESC);
CREATE INDEX IF NOT EXISTS platform_payments_normalized_email_created_idx
  ON public.platform_payments (lower(trim(email)), created_at DESC);
CREATE INDEX IF NOT EXISTS platform_earnings_normalized_email_idx
  ON public.platform_earnings (lower(trim(email)));
CREATE INDEX IF NOT EXISTS platform_earnings_ledger_normalized_email_created_idx
  ON public.platform_earnings_ledger (lower(trim(email)), created_at DESC);
CREATE INDEX IF NOT EXISTS platform_profit_transfers_normalized_email_requested_idx
  ON public.platform_profit_transfers (lower(trim(email)), requested_at DESC);
CREATE INDEX IF NOT EXISTS platform_investments_normalized_email_created_idx
  ON public.platform_investments (lower(trim(email)), created_at DESC);
CREATE INDEX IF NOT EXISTS platform_holdings_normalized_email_idx
  ON public.platform_holdings (lower(trim(email)));
CREATE INDEX IF NOT EXISTS platform_trades_normalized_email_created_idx
  ON public.platform_trades (lower(trim(email)), created_at DESC);

CREATE OR REPLACE FUNCTION public.get_user_dashboard_snapshot(_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  owner_email text;
  account_data jsonb;
BEGIN
  SELECT lower(trim(s.email)),
         jsonb_build_object(
           'email', a.email,
           'username', a.username,
           'phone', a.phone,
           'role', a.role,
           'status', a.status,
           'created_at', a.created_at,
           'data', coalesce(a.data, '{}'::jsonb)
         )
    INTO owner_email, account_data
  FROM public.platform_sessions AS s
  JOIN public.platform_accounts AS a
    ON lower(trim(a.email)) = lower(trim(s.email))
   AND a.role = s.role
  WHERE s.token = _token
    AND s.role = 'user'
    AND a.role = 'user'
    AND a.status = 'active'
  ORDER BY (a.email = s.email) DESC, a.created_at DESC
  LIMIT 1;

  IF owner_email IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHORISED';
  END IF;

  RETURN jsonb_build_object(
    'email', owner_email,
    'account', account_data,
    'balance', coalesce((
      SELECT w.balance
      FROM public.platform_wallets AS w
      WHERE lower(trim(w.email)) = owner_email
      ORDER BY (w.email = owner_email) DESC, w.updated_at DESC
      LIMIT 1
    ), 0),
    'profitBalance', coalesce((
      SELECT e.amount
      FROM public.platform_earnings AS e
      WHERE lower(trim(e.email)) = owner_email
      ORDER BY (e.email = owner_email) DESC, e.updated_at DESC
      LIMIT 1
    ), 0),
    'investments', coalesce((
      SELECT jsonb_agg(to_jsonb(i) ORDER BY i.created_at DESC, i.id DESC)
      FROM public.platform_investments AS i
      WHERE lower(trim(i.email)) = owner_email
    ), '[]'::jsonb),
    'payments', coalesce((
      SELECT jsonb_agg(to_jsonb(p) ORDER BY p.created_at DESC, p.id DESC)
      FROM public.platform_payments AS p
      WHERE lower(trim(p.email)) = owner_email
    ), '[]'::jsonb),
    'ledger', coalesce((
      SELECT jsonb_agg(to_jsonb(l) ORDER BY l.created_at DESC, l.id DESC)
      FROM public.platform_ledger AS l
      WHERE lower(trim(l.email)) = owner_email
    ), '[]'::jsonb),
    'earningsLedger', coalesce((
      SELECT jsonb_agg(to_jsonb(el) ORDER BY el.created_at DESC, el.id DESC)
      FROM public.platform_earnings_ledger AS el
      WHERE lower(trim(el.email)) = owner_email
    ), '[]'::jsonb),
    'profitTransfers', coalesce((
      SELECT jsonb_agg(to_jsonb(pt) ORDER BY pt.requested_at DESC, pt.id DESC)
      FROM public.platform_profit_transfers AS pt
      WHERE lower(trim(pt.email)) = owner_email
    ), '[]'::jsonb),
    'holdings', coalesce((
      SELECT jsonb_agg(to_jsonb(h) ORDER BY h.sym)
      FROM public.platform_holdings AS h
      WHERE lower(trim(h.email)) = owner_email
    ), '[]'::jsonb),
    'trades', coalesce((
      SELECT jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC, t.id DESC)
      FROM public.platform_trades AS t
      WHERE lower(trim(t.email)) = owner_email
    ), '[]'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_user_dashboard_snapshot(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_dashboard_snapshot(uuid)
  TO service_role;

DROP FUNCTION IF EXISTS public.get_own_financial_snapshot(uuid);

CREATE OR REPLACE FUNCTION public.admin_update_user_account(
  _token uuid,
  _target_email text,
  _new_full_name text,
  _new_email text,
  _new_username text,
  _new_phone text,
  _new_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $function$
DECLARE
  target_email text := lower(trim(_target_email));
  new_email text := lower(trim(_new_email));
  new_full_name text := trim(_new_full_name);
  new_username text := lower(trim(_new_username));
  new_phone text := nullif(trim(_new_phone), '');
  target_account public.platform_accounts%ROWTYPE;
  password_hash text;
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

  IF target_email IS NULL OR target_email = ''
     OR new_email IS NULL OR new_email = ''
     OR position('@' IN new_email) < 2
     OR position('@' IN new_email) = length(new_email) THEN
    RAISE EXCEPTION 'INVALID_EMAIL';
  END IF;

  IF new_username IS NULL OR new_username = '' THEN
    RAISE EXCEPTION 'INVALID_USERNAME';
  END IF;

  IF new_full_name IS NULL OR new_full_name = '' THEN
    RAISE EXCEPTION 'INVALID_FULL_NAME';
  END IF;

  IF _new_password IS NOT NULL AND _new_password <> ''
     AND char_length(_new_password) < 6 THEN
    RAISE EXCEPTION 'INVALID_PASSWORD';
  END IF;

  SELECT * INTO target_account
  FROM public.platform_accounts
  WHERE lower(trim(email)) = target_email
    AND role = 'user'
  ORDER BY (email = target_email) DESC, created_at DESC
  LIMIT 1
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TARGET_NOT_FOUND';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.platform_accounts
    WHERE lower(trim(email)) = new_email
      AND lower(trim(email)) <> target_email
  ) THEN
    RAISE EXCEPTION 'EMAIL_IN_USE';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.platform_accounts
    WHERE lower(trim(username)) = new_username
      AND lower(trim(email)) <> target_email
  ) THEN
    RAISE EXCEPTION 'USERNAME_IN_USE';
  END IF;

  IF _new_password IS NOT NULL AND _new_password <> '' THEN
    password_hash := encode(
      extensions.digest(
        ('quantyra:' || new_email || ':' || _new_password)::bytea,
        'sha256'
      ),
      'hex'
    );
  ELSE
    password_hash := target_account.password_hash;
  END IF;

  IF new_email <> target_email THEN
    INSERT INTO public.platform_accounts(
      email, username, phone, role, status, password_hash, data,
      created_at, updated_at
    )
    VALUES (
      new_email, new_username, new_phone, target_account.role,
      target_account.status, password_hash, target_account.data,
      target_account.created_at, now()
    );

    UPDATE public.platform_accounts
      SET data = jsonb_set(coalesce(data, '{}'::jsonb), '{name}', to_jsonb(new_full_name), true)
      WHERE email = new_email;

    UPDATE public.platform_sessions
      SET email = new_email
      WHERE lower(trim(email)) = target_email;

    UPDATE public.platform_wallets SET email = new_email WHERE lower(trim(email)) = target_email;
    UPDATE public.platform_ledger SET email = new_email WHERE lower(trim(email)) = target_email;
    UPDATE public.platform_payments SET email = new_email WHERE lower(trim(email)) = target_email;
    UPDATE public.platform_earnings SET email = new_email WHERE lower(trim(email)) = target_email;
    UPDATE public.platform_earnings_ledger SET email = new_email WHERE lower(trim(email)) = target_email;
    UPDATE public.platform_profit_transfers SET email = new_email WHERE lower(trim(email)) = target_email;
    UPDATE public.platform_investments SET email = new_email WHERE lower(trim(email)) = target_email;
    UPDATE public.platform_holdings SET email = new_email WHERE lower(trim(email)) = target_email;
    UPDATE public.platform_trades SET email = new_email WHERE lower(trim(email)) = target_email;
    UPDATE public.platform_rewards SET email = new_email WHERE lower(trim(email)) = target_email;
    UPDATE public.platform_loan_applications SET email = new_email WHERE lower(trim(email)) = target_email;
    UPDATE public.platform_chat_messages SET customer_email = new_email WHERE lower(trim(customer_email)) = target_email;

    DELETE FROM public.platform_accounts
      WHERE email = target_account.email;
  ELSE
    UPDATE public.platform_accounts
      SET username = new_username,
          phone = new_phone,
          password_hash = password_hash,
          data = jsonb_set(coalesce(data, '{}'::jsonb), '{name}', to_jsonb(new_full_name), true),
          updated_at = now()
      WHERE email = target_account.email;
  END IF;

  RETURN jsonb_build_object(
    'email', new_email,
    'full_name', new_full_name,
    'username', new_username,
    'phone', new_phone,
    'role', target_account.role,
    'status', target_account.status,
    'data', target_account.data,
    'created_at', target_account.created_at
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_update_user_account(
  uuid, text, text, text, text, text, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_user_account(
  uuid, text, text, text, text, text, text
) TO service_role;

CREATE OR REPLACE FUNCTION public.user_update_own_profile(
  _token uuid,
  _current_password text,
  _new_full_name text,
  _new_username text,
  _new_phone text,
  _new_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $function$
DECLARE
  target_account public.platform_accounts%ROWTYPE;
  new_full_name text := trim(_new_full_name);
  new_username text := lower(trim(_new_username));
  new_phone text := nullif(trim(_new_phone), '');
  password_hash text;
BEGIN
  SELECT a.*
    INTO target_account
  FROM public.platform_sessions AS s
  JOIN public.platform_accounts AS a
    ON lower(trim(a.email)) = lower(trim(s.email))
   AND a.role = s.role
  WHERE s.token = _token
    AND s.role = 'user'
    AND a.role = 'user'
    AND a.status = 'active'
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_AUTHORISED';
  END IF;
  IF new_full_name IS NULL OR new_full_name = '' THEN
    RAISE EXCEPTION 'INVALID_FULL_NAME';
  END IF;
  IF new_username IS NULL OR new_username = '' THEN
    RAISE EXCEPTION 'INVALID_USERNAME';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.platform_accounts
    WHERE lower(trim(username)) = new_username
      AND lower(trim(email)) <> lower(trim(target_account.email))
  ) THEN
    RAISE EXCEPTION 'USERNAME_IN_USE';
  END IF;

  IF _new_password IS NOT NULL AND _new_password <> '' THEN
    IF _current_password IS NULL OR _current_password = '' THEN
      RAISE EXCEPTION 'CURRENT_PASSWORD_INCORRECT';
    END IF;
    IF char_length(_new_password) < 6 THEN
      RAISE EXCEPTION 'INVALID_PASSWORD';
    END IF;
    IF target_account.password_hash <> encode(
      extensions.digest(
        ('quantyra:' || lower(trim(target_account.email)) || ':' || _current_password)::bytea,
        'sha256'
      ),
      'hex'
    ) THEN
      RAISE EXCEPTION 'CURRENT_PASSWORD_INCORRECT';
    END IF;
    password_hash := encode(
      extensions.digest(
        ('quantyra:' || lower(trim(target_account.email)) || ':' || _new_password)::bytea,
        'sha256'
      ),
      'hex'
    );
  ELSE
    password_hash := target_account.password_hash;
  END IF;

  UPDATE public.platform_accounts
    SET username = new_username,
        phone = new_phone,
        password_hash = password_hash,
        data = jsonb_set(coalesce(data, '{}'::jsonb), '{name}', to_jsonb(new_full_name), true),
        updated_at = now()
    WHERE email = target_account.email;

  RETURN jsonb_build_object(
    'email', target_account.email,
    'username', new_username,
    'phone', new_phone,
    'role', target_account.role,
    'status', target_account.status,
    'data', jsonb_set(coalesce(target_account.data, '{}'::jsonb), '{name}', to_jsonb(new_full_name), true),
    'created_at', target_account.created_at
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.user_update_own_profile(
  uuid, text, text, text, text, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_update_own_profile(
  uuid, text, text, text, text, text
) TO service_role;

COMMIT;
