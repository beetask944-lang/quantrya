-- Exact user-owned financial reads for dashboard, portfolio, profile and history.
-- Safe to re-run. Apply after the platform_accounts, platform_sessions,
-- platform_wallets, platform_ledger, platform_payments, platform_earnings,
-- platform_earnings_ledger, platform_profit_transfers, platform_investments,
-- platform_holdings and platform_trades tables exist.

BEGIN;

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

CREATE OR REPLACE FUNCTION public.get_own_financial_snapshot(_token uuid)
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

REVOKE ALL ON FUNCTION public.get_own_financial_snapshot(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_own_financial_snapshot(uuid)
  TO service_role;

COMMIT;
