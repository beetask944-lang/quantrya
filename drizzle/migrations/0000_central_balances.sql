CREATE TABLE public.platform_wallets (
  email text PRIMARY KEY,
  balance numeric(20,2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.platform_ledger (
  id bigserial PRIMARY KEY,
  email text NOT NULL,
  delta numeric(20,2) NOT NULL,
  balance_after numeric(20,2) NOT NULL,
  kind text NOT NULL,
  ref text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX platform_ledger_email_idx ON public.platform_ledger(email);
CREATE TABLE public.platform_payments (
  id bigint PRIMARY KEY,
  email text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX platform_payments_email_idx ON public.platform_payments(email);
GRANT ALL ON public.platform_wallets TO service_role;
GRANT ALL ON public.platform_ledger TO service_role;
GRANT ALL ON public.platform_payments TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.platform_ledger_id_seq TO service_role;
ALTER TABLE public.platform_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_payments ENABLE ROW LEVEL SECURITY;

-- Atomic, idempotent balance change. Row lock serialises concurrent changes.
CREATE OR REPLACE FUNCTION public.apply_balance_change(_email text, _delta numeric, _kind text, _ref text, _clamp boolean DEFAULT false)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cur numeric; nxt numeric; e text := lower(trim(_email));
BEGIN
  INSERT INTO platform_wallets(email) VALUES (e) ON CONFLICT (email) DO NOTHING;
  SELECT balance INTO cur FROM platform_wallets WHERE email = e FOR UPDATE;
  IF _ref IS NOT NULL AND EXISTS (SELECT 1 FROM platform_ledger WHERE ref = _ref) THEN
    RETURN cur;
  END IF;
  nxt := cur + _delta;
  IF nxt < 0 THEN
    IF _clamp THEN nxt := 0; ELSE RAISE EXCEPTION 'INSUFFICIENT_FUNDS'; END IF;
  END IF;
  UPDATE platform_wallets SET balance = nxt, updated_at = now() WHERE email = e;
  INSERT INTO platform_ledger(email, delta, balance_after, kind, ref) VALUES (e, nxt - cur, nxt, _kind, _ref);
  RETURN nxt;
END $$;

-- Approve/reject a pending payment exactly once, applying the balance change in the same transaction.
CREATE OR REPLACE FUNCTION public.decide_payment(_id bigint, _ok boolean, _decided_at text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p platform_payments%ROWTYPE; amt numeric;
BEGIN
  SELECT * INTO p FROM platform_payments WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF p.status <> 'pending' THEN RETURN p.status; END IF;
  amt := COALESCE((p.data->>'amount')::numeric, 0);
  IF _ok THEN
    PERFORM apply_balance_change(p.email, CASE WHEN p.data->>'type' = 'deposit' THEN amt ELSE -amt END, 'payment', 'payment:' || p.id);
  END IF;
  UPDATE platform_payments SET status = CASE WHEN _ok THEN 'approved' ELSE 'rejected' END,
    data = data || jsonb_build_object('status', CASE WHEN _ok THEN 'approved' ELSE 'rejected' END, 'decidedAt', _decided_at)
  WHERE id = _id;
  RETURN CASE WHEN _ok THEN 'approved' ELSE 'rejected' END;
END $$;
REVOKE ALL ON FUNCTION public.apply_balance_change(text, numeric, text, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.decide_payment(bigint, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_balance_change(text, numeric, text, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.decide_payment(bigint, boolean, text) TO service_role;