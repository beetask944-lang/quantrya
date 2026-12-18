CREATE OR REPLACE FUNCTION public.admin_set_profit_transfer_policy(
  _token uuid, _email text, _enabled boolean, _limit numeric DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor_email text;
  target_email text := lower(trim(_email));
  updated_data jsonb;
BEGIN
  IF _enabled IS NULL
     OR (_limit IS NOT NULL AND (
       _limit::text IN ('NaN', 'Infinity', '-Infinity') OR _limit <= 0
     )) THEN
    RAISE EXCEPTION 'INVALID_TRANSFER_POLICY';
  END IF;

  SELECT a.email INTO actor_email
  FROM public.platform_sessions s
  JOIN public.platform_accounts a ON a.email = s.email AND a.role = s.role
  WHERE s.token = _token AND s.role = 'admin' AND a.status = 'active';
  IF actor_email IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHORISED';
  END IF;

  UPDATE public.platform_accounts AS a
  SET data = coalesce(a.data, '{}'::jsonb) || jsonb_build_object(
    'profitTransferEnabled', _enabled,
    'profitTransferLimit', _limit
  )
  WHERE a.email = target_email AND a.role = 'user' AND a.status <> 'deleted'
  RETURNING a.data INTO updated_data;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_NOT_FOUND';
  END IF;

  RETURN jsonb_build_object(
    'enabled', updated_data->'profitTransferEnabled',
    'limit', updated_data->'profitTransferLimit'
  );
END
$$;

CREATE OR REPLACE FUNCTION public.request_profit_transfer(
  _token uuid, _amount numeric, _ref uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  owner_email text;
  owner_data jsonb;
  current_amount numeric;
  reserved_amount numeric;
  transfer_row public.platform_profit_transfers%ROWTYPE;
  normalized_amount numeric;
  transfers_enabled boolean;
  transfer_limit numeric;
BEGIN
  SELECT a.email, coalesce(a.data, '{}'::jsonb) INTO owner_email, owner_data
  FROM public.platform_sessions s
  JOIN public.platform_accounts a ON a.email = s.email AND a.role = s.role
  WHERE s.token = _token AND s.role = 'user' AND a.status = 'active'
  FOR SHARE OF a;

  IF owner_email IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHORISED';
  END IF;
  IF _amount IS NULL OR _amount::text IN ('NaN', 'Infinity', '-Infinity')
     OR _amount <= 0 OR _ref IS NULL THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;
  normalized_amount := round(_amount, 2);
  IF normalized_amount <= 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;

  INSERT INTO public.platform_earnings(email)
  VALUES (owner_email)
  ON CONFLICT (email) DO NOTHING;

  SELECT amount INTO current_amount
  FROM public.platform_earnings
  WHERE email = owner_email
  FOR UPDATE;

  SELECT * INTO transfer_row
  FROM public.platform_profit_transfers
  WHERE email = owner_email AND request_ref = _ref;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'id', transfer_row.id,
      'amount', transfer_row.amount,
      'status', transfer_row.status,
      'requestedAt', transfer_row.requested_at
    );
  END IF;

  transfers_enabled := owner_data->'profitTransferEnabled' = 'true'::jsonb;
  IF jsonb_typeof(owner_data->'profitTransferLimit') = 'number' THEN
    transfer_limit := (owner_data->>'profitTransferLimit')::numeric;
  END IF;
  IF NOT coalesce(transfers_enabled, false)
     AND (transfer_limit IS NULL OR transfer_limit <= 0 OR current_amount < transfer_limit) THEN
    RAISE EXCEPTION 'PROFIT_TRANSFER_NOT_AVAILABLE';
  END IF;

  SELECT coalesce(sum(amount), 0) INTO reserved_amount
  FROM public.platform_profit_transfers
  WHERE email = owner_email AND status = 'pending';
  IF current_amount - reserved_amount < normalized_amount THEN
    RAISE EXCEPTION 'INSUFFICIENT_PROFIT_BALANCE';
  END IF;

  INSERT INTO public.platform_profit_transfers(email, amount, request_ref)
  VALUES (owner_email, normalized_amount, _ref)
  RETURNING * INTO transfer_row;

  RETURN jsonb_build_object(
    'id', transfer_row.id,
    'amount', transfer_row.amount,
    'status', transfer_row.status,
    'requestedAt', transfer_row.requested_at
  );
END
$$;

REVOKE ALL ON FUNCTION public.admin_set_profit_transfer_policy(uuid, text, boolean, numeric),
  public.request_profit_transfer(uuid, numeric, uuid)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_profit_transfer_policy(uuid, text, boolean, numeric),
  public.request_profit_transfer(uuid, numeric, uuid)
TO service_role;
