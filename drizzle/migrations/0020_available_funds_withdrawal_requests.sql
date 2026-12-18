CREATE OR REPLACE FUNCTION public.submit_platform_payment(_token uuid, _id bigint, _data jsonb)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  actor_email text;
  actor_role text;
  owner text;
  payment_type text;
  amount numeric;
  current_balance numeric;
  existing_owner text;
BEGIN
  SELECT s.email, s.role INTO actor_email, actor_role
  FROM public.platform_sessions s
  JOIN public.platform_accounts a ON a.email = s.email
  WHERE s.token = _token AND a.status = 'active' AND a.role = s.role;

  IF actor_email IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHORISED';
  END IF;

  owner := lower(trim(coalesce(_data->>'email', '')));
  payment_type := _data->>'type';
  IF owner = '' OR (actor_role <> 'admin' AND actor_email <> owner) THEN
    RAISE EXCEPTION 'NOT_AUTHORISED';
  END IF;
  IF payment_type NOT IN ('deposit', 'withdrawal') THEN
    RAISE EXCEPTION 'INVALID_PAYMENT';
  END IF;

  BEGIN
    amount := (_data->>'amount')::numeric;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'INVALID_PAYMENT';
  END;
  IF amount IS NULL OR amount <= 0 OR amount::text IN ('NaN', 'Infinity', '-Infinity') THEN
    RAISE EXCEPTION 'INVALID_PAYMENT';
  END IF;

  SELECT email INTO existing_owner FROM public.platform_payments WHERE id = _id;
  IF existing_owner IS NOT NULL THEN
    IF existing_owner <> owner THEN
      RAISE EXCEPTION 'NOT_AUTHORISED';
    END IF;
    RETURN 'exists';
  END IF;

  IF payment_type = 'withdrawal' THEN
    INSERT INTO public.platform_wallets(email) VALUES(owner) ON CONFLICT(email) DO NOTHING;
    SELECT balance INTO current_balance FROM public.platform_wallets WHERE email = owner FOR UPDATE;
    IF amount > current_balance THEN
      RAISE EXCEPTION 'INSUFFICIENT_FUNDS';
    END IF;
  END IF;

  INSERT INTO public.platform_payments(id, email, status, data)
  VALUES(
    _id,
    owner,
    'pending',
    _data || jsonb_build_object('email', owner, 'amount', amount, 'status', 'pending')
  )
  ON CONFLICT(id) DO NOTHING;

  IF NOT FOUND THEN
    SELECT email INTO existing_owner FROM public.platform_payments WHERE id = _id;
    IF existing_owner IS DISTINCT FROM owner THEN
      RAISE EXCEPTION 'NOT_AUTHORISED';
    END IF;
    RETURN 'exists';
  END IF;

  RETURN 'submitted';
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.submit_platform_payment(uuid, bigint, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_platform_payment(uuid, bigint, jsonb) TO service_role;