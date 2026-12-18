CREATE TABLE IF NOT EXISTS public.platform_earnings (
  email text PRIMARY KEY,
  amount numeric(20,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.platform_earnings_ledger (
  id bigserial PRIMARY KEY,
  email text NOT NULL,
  delta numeric(20,2) NOT NULL,
  amount_after numeric(20,2) NOT NULL,
  kind text NOT NULL,
  ref text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (email, ref)
);

CREATE INDEX IF NOT EXISTS platform_earnings_ledger_email_idx ON public.platform_earnings_ledger(email);

GRANT ALL ON public.platform_earnings TO service_role;
GRANT ALL ON public.platform_earnings_ledger TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.platform_earnings_ledger_id_seq TO service_role;

ALTER TABLE public.platform_earnings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_earnings_ledger ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.admin_adjust_earnings(
  _token uuid, _email text, _delta numeric, _ref text
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor_email text;
  owner_email text := lower(trim(_email));
  current_amount numeric;
  next_amount numeric;
  applied_delta numeric;
  scoped_ref text;
BEGIN
  SELECT a.email INTO actor_email
  FROM public.platform_sessions s
  JOIN public.platform_accounts a ON a.email = s.email AND a.role = s.role
  WHERE s.token = _token AND s.role = 'admin' AND a.status = 'active';

  IF actor_email IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHORISED';
  END IF;
  IF owner_email IS NULL OR owner_email = ''
     OR _delta IS NULL OR _delta = 0
     OR _delta::text IN ('NaN', 'Infinity', '-Infinity')
     OR _ref IS NULL OR trim(_ref) = '' THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;

  scoped_ref := owner_email || ':' || _ref;
  INSERT INTO public.platform_earnings(email)
  VALUES (owner_email)
  ON CONFLICT (email) DO NOTHING;

  SELECT amount INTO current_amount
  FROM public.platform_earnings
  WHERE email = owner_email
  FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM public.platform_earnings_ledger
    WHERE email = owner_email AND ref = scoped_ref
  ) THEN
    RETURN current_amount;
  END IF;

  next_amount := greatest(0, round(current_amount + _delta, 2));
  applied_delta := next_amount - current_amount;

  UPDATE public.platform_earnings
  SET amount = next_amount, updated_at = now()
  WHERE email = owner_email;

  INSERT INTO public.platform_earnings_ledger(email, delta, amount_after, kind, ref)
  VALUES (owner_email, applied_delta, next_amount, 'admin-adjustment', scoped_ref);

  RETURN next_amount;
END
$$;

REVOKE ALL ON FUNCTION public.admin_adjust_earnings(uuid, text, numeric, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_adjust_earnings(uuid, text, numeric, text)
  TO service_role;
