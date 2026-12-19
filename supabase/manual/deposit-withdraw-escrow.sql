-- Idempotent SQL update for Deposit/Withdrawal Lifecycle
-- 1. Modify or create a trigger or function to handle automatic withdrawal deduction
-- 2. Ensure decide_payment updates status and balances correctly

BEGIN;

-- Update `decide_payment` to enforce the new lifecycle
-- - Deposit: approved -> credit main balance.
-- - Withdrawal: pending -> deduct on submit, refund on reject, do NOT deduct on approve.

CREATE OR REPLACE FUNCTION public.submit_platform_payment(_token uuid, _id bigint, _data jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE actor_email text; amount numeric; p_type text;
BEGIN
  SELECT a.email INTO actor_email FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email WHERE s.token=_token AND a.status='active';
  IF actor_email IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
  
  amount := (_data->>'amount')::numeric;
  p_type := _data->>'type';
  
  IF p_type = 'withdrawal' THEN
    -- Immediately deduct on submission
    PERFORM public.apply_balance_change(actor_email, -amount, 'withdrawal-pending', 'withdrawal:' || _id);
  END IF;

  INSERT INTO public.platform_payments(id, email, status, data)
  VALUES (_id, actor_email, 'pending', _data);
END $$;

CREATE OR REPLACE FUNCTION public.decide_payment(_id bigint, _ok boolean, _decided_at text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p platform_payments%ROWTYPE; amt numeric;
BEGIN
  SELECT * INTO p FROM platform_payments WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF p.status <> 'pending' THEN RETURN p.status; END IF;
  
  amt := COALESCE((p.data->>'amount')::numeric, 0);
  
  IF p.data->>'type' = 'deposit' THEN
    IF _ok THEN
      PERFORM apply_balance_change(p.email, amt, 'deposit', 'payment:' || p.id);
    END IF;
  ELSIF p.data->>'type' = 'withdrawal' THEN
    IF NOT _ok THEN
      -- Refund on reject
      PERFORM apply_balance_change(p.email, amt, 'withdrawal-refund', 'withdrawal-refund:' || p.id);
    END IF;
    -- Approved withdrawals do nothing as they were already deducted on submit
  END IF;

  UPDATE platform_payments SET status = CASE WHEN _ok THEN 'approved' ELSE 'rejected' END,
    data = data || jsonb_build_object('status', CASE WHEN _ok THEN 'approved' ELSE 'rejected' END, 'decidedAt', _decided_at)
  WHERE id = _id;
  
  RETURN CASE WHEN _ok THEN 'approved' ELSE 'rejected' END;
END $$;

-- Ensure required grants
GRANT EXECUTE ON FUNCTION public.submit_platform_payment(uuid, bigint, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.decide_payment(bigint, boolean, text) TO service_role;

COMMIT;
