CREATE OR REPLACE FUNCTION public.investment_action(
  _email text,
  _id bigint,
  _action text,
  _data jsonb DEFAULT '{}'::jsonb,
  _price numeric DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.platform_investments%ROWTYPE;
  t public.platform_trades%ROWTYPE;
  amount numeric;
  profit numeric;
  outcome_profit numeric;
  available numeric;
  credit numeric;
  e text := lower(trim(_email));
  elapsed_days numeric;
BEGIN
  IF _action = 'adopt-trade' THEN
    SELECT * INTO t
    FROM public.platform_trades
    WHERE email = e AND data->>'id' = _id::text
    FOR UPDATE;
    IF NOT FOUND OR t.data->>'status' <> 'open' OR t.data->'position' IS NULL THEN
      RAISE EXCEPTION 'INVESTMENT_NOT_FOUND';
    END IF;
    INSERT INTO public.platform_investments(id, email, data, status, opened_at, ends_at)
    VALUES (
      _id,
      e,
      (t.data->'position') || jsonb_build_object(
        'id', _id,
        'legacyTradeId', _id,
        'profitOverride', t.data->'profitOverride',
        'pendingProfitOverride', t.data->'pendingProfitOverride'
      ),
      'active',
      coalesce((t.data->'position'->>'openedAt')::timestamptz, now()),
      NULL
    )
    ON CONFLICT(id) DO NOTHING;
    IF NOT EXISTS (SELECT 1 FROM public.platform_investments WHERE id = _id AND email = e) THEN
      RAISE EXCEPTION 'INVESTMENT_NOT_FOUND';
    END IF;
    RETURN jsonb_build_object('result', 'adopted');
  END IF;

  IF _action = 'submit' THEN
    amount := (_data->>'amount')::numeric;
    IF amount IS NULL OR amount <= 0
      OR (_data->>'earnKind' IS NULL AND amount < 50)
      OR coalesce((_data->>'entry')::numeric, 0) <= 0 THEN
      RAISE EXCEPTION 'INVALID_INVESTMENT';
    END IF;
    INSERT INTO public.platform_investments(id, email, data)
    VALUES (_id, e, _data)
    ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN
      IF NOT EXISTS (SELECT 1 FROM public.platform_investments WHERE id = _id AND email = e) THEN
        RAISE EXCEPTION 'INVESTMENT_NOT_FOUND';
      END IF;
      RETURN jsonb_build_object('result', 'exists');
    END IF;
    PERFORM public.apply_balance_change(e, -amount, 'investment', 'investment:open:' || _id);
    RETURN jsonb_build_object('result', 'submitted');
  END IF;

  SELECT * INTO p
  FROM public.platform_investments
  WHERE id = _id AND email = e
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
  amount := (p.data->>'amount')::numeric;

  IF _action = 'approve' AND p.status = 'pending' THEN
    UPDATE public.platform_investments SET status = 'active', opened_at = now(), ends_at = NULL
    WHERE id = _id AND email = e;
    RETURN jsonb_build_object('result', 'approved');
  ELSIF _action = 'reject' AND p.status = 'pending' THEN
    PERFORM public.apply_balance_change(e, amount, 'investment-refund', 'investment:refund:' || _id);
    UPDATE public.platform_investments SET status = 'rejected' WHERE id = _id AND email = e;
    RETURN jsonb_build_object('result', 'rejected');
  ELSIF _action = 'adjust' AND p.status = 'active' THEN
    UPDATE public.platform_investments SET profit_adjustment = (_data->>'profit')::numeric
    WHERE id = _id AND email = e;
    RETURN jsonb_build_object('result', 'updated');
  ELSIF _action = 'set-outcome' AND p.status = 'active' THEN
    IF _data->>'profit' IS NULL
      OR _data->>'profit' IN ('NaN', 'Infinity', '-Infinity')
      OR abs((_data->>'profit')::numeric) > 1000000000000
      OR coalesce(_data->>'profitTiming', 'now') NOT IN ('now', 'close') THEN
      RAISE EXCEPTION 'INVALID_AMOUNT';
    END IF;
    outcome_profit := round((_data->>'profit')::numeric, 2);
    IF amount + outcome_profit < p.collected THEN
      RAISE EXCEPTION 'OUTCOME_BELOW_COLLECTED';
    END IF;
    IF coalesce(_data->>'profitTiming', 'now') = 'close' THEN
      UPDATE public.platform_investments
      SET data = (data - 'profitOverride') || jsonb_build_object(
        'profitOverride', NULL,
        'pendingProfitOverride', outcome_profit
      ), profit_adjustment = 0
      WHERE id = _id AND email = e;
      IF p.data->>'legacyTradeId' IS NOT NULL THEN
        UPDATE public.platform_trades
        SET data = (data - 'profitOverride') || jsonb_build_object(
          'profitOverride', NULL,
          'pendingProfitOverride', outcome_profit
        )
        WHERE email = e AND data->>'id' = p.data->>'legacyTradeId';
      END IF;
    ELSE
      UPDATE public.platform_investments
      SET data = (data - 'pendingProfitOverride') || jsonb_build_object('profitOverride', outcome_profit),
          profit_adjustment = 0
      WHERE id = _id AND email = e;
      IF p.data->>'legacyTradeId' IS NOT NULL THEN
        UPDATE public.platform_trades
        SET data = (data - 'pendingProfitOverride') || jsonb_build_object(
          'profitOverride', outcome_profit,
          'pnl', outcome_profit
        )
        WHERE email = e AND data->>'id' = p.data->>'legacyTradeId';
      END IF;
    END IF;
    RETURN jsonb_build_object('result', 'updated', 'profit', outcome_profit);
  ELSIF _action = 'reject-close' AND p.close_status = 'pending' AND p.status = 'active' THEN
    UPDATE public.platform_investments SET close_status = 'rejected' WHERE id = _id AND email = e;
    RETURN jsonb_build_object('result', 'rejected');
  ELSIF _action = 'approve-collect' AND p.status = 'active'
    AND p.collect_status = 'pending' AND p.pending_collect > 0 THEN
    PERFORM public.apply_balance_change(e, p.pending_collect, 'investment-profit', 'investment:profit:' || _id || ':' || p.collect_request_id);
    UPDATE public.platform_investments
    SET collected = collected + pending_collect, pending_collect = 0, collect_status = 'approved'
    WHERE id = _id AND email = e;
    RETURN jsonb_build_object('result', 'approved', 'credit', p.pending_collect);
  ELSIF _action = 'reject-collect' AND p.status = 'active' AND p.collect_status = 'pending' THEN
    UPDATE public.platform_investments SET pending_collect = 0, collect_status = 'rejected'
    WHERE id = _id AND email = e;
    RETURN jsonb_build_object('result', 'rejected');
  ELSIF _action IN ('approve-collect', 'reject-collect')
    AND p.collect_status IN ('approved', 'rejected') AND p.pending_collect = 0 THEN
    RETURN jsonb_build_object('result', p.collect_status, 'alreadyProcessed', true, 'credit', 0);
  ELSIF _action = 'approve-close' AND p.status = 'closed' THEN
    RETURN jsonb_build_object('result', 'approved', 'alreadyProcessed', true, 'credit', 0);
  END IF;

  IF p.status <> 'active' THEN RAISE EXCEPTION 'INVESTMENT_NOT_ACTIVE'; END IF;
  IF _action IN ('request-close', 'close') THEN
    UPDATE public.platform_investments SET close_status = 'pending' WHERE id = _id AND email = e;
    RETURN jsonb_build_object('result', 'submitted');
  END IF;
  IF _action = 'collect' AND (p.collect_status = 'pending' OR p.pending_collect > 0) THEN
    RETURN jsonb_build_object('result', 'submitted', 'alreadyPending', true, 'pendingAmount', p.pending_collect);
  END IF;
  IF _action = 'collect' AND p.close_status = 'pending' THEN RAISE EXCEPTION 'CLOSE_PENDING'; END IF;

  IF _action = 'approve-close' AND p.data->>'pendingProfitOverride' IS NOT NULL THEN
    profit := round((p.data->>'pendingProfitOverride')::numeric, 2);
  ELSIF p.data->>'earnKind' IN ('staking', 'mining') THEN
    elapsed_days := greatest(0, extract(epoch FROM (least(now(), p.ends_at) - p.opened_at)) / 86400);
    profit := round(coalesce(
      (p.data->>'profitOverride')::numeric,
      amount * coalesce((p.data->>'dailyRate')::numeric, 0) / 100 * elapsed_days + p.profit_adjustment
    ), 2);
  ELSE
    IF _price IS NULL OR _price <= 0 THEN RAISE EXCEPTION 'QUOTE_UNAVAILABLE'; END IF;
    profit := round(coalesce(
      (p.data->>'profitOverride')::numeric,
      ((_price - (p.data->>'entry')::numeric) / (p.data->>'entry')::numeric)
        * amount * (CASE WHEN p.data->>'side' = 'SELL' THEN -1 ELSE 1 END)
    ) + p.profit_adjustment, 2);
    IF p.data->>'legacyTradeId' IS NOT NULL THEN
      profit := round(coalesce((
        SELECT coalesce(data->>'profitOverride', data->>'pnl')::numeric
        FROM public.platform_trades
        WHERE email = e AND data->>'id' = p.data->>'legacyTradeId'
        LIMIT 1
      ), profit), 2);
    END IF;
  END IF;

  available := greatest(0, profit - p.collected);
  IF _action = 'collect' THEN
    IF available <= 0 THEN RAISE EXCEPTION 'NO_AVAILABLE_PROFIT'; END IF;
    UPDATE public.platform_investments
    SET pending_collect = available, collect_status = 'pending', collect_request_id = gen_random_uuid()
    WHERE id = _id AND email = e;
    RETURN jsonb_build_object('result', 'submitted', 'pendingAmount', available);
  ELSIF _action = 'approve-close' AND p.close_status = 'pending' THEN
    credit := greatest(0, amount + profit - p.collected);
    PERFORM public.apply_balance_change(e, credit, 'investment-close', 'investment:close:' || _id);
    UPDATE public.platform_investments
    SET status = 'closed',
        close_status = 'approved',
        pending_collect = 0,
        collect_status = CASE WHEN p.pending_collect > 0 THEN 'approved' ELSE collect_status END,
        collected = collected + p.pending_collect,
        data = (data - 'pendingProfitOverride') || jsonb_build_object('finalProfit', profit, 'profitOverride', profit)
    WHERE id = _id AND email = e;
    IF p.data->>'legacyTradeId' IS NOT NULL THEN
      UPDATE public.platform_trades
      SET data = (data - 'pendingProfitOverride') || jsonb_build_object(
        'status', 'closed',
        'pnl', profit,
        'profitOverride', profit
      )
      WHERE email = e AND data->>'id' = p.data->>'legacyTradeId';
    ELSE
      INSERT INTO public.platform_trades(email, data)
      VALUES (
        e,
        jsonb_build_object(
          'id', _id,
          'user', e,
          'email', e,
          'symbol', p.data->>'sym',
          'side', p.data->>'side',
          'qty', amount / (p.data->>'entry')::numeric,
          'price', (p.data->>'entry')::numeric,
          'pnl', profit,
          'status', 'closed',
          'createdAt', now(),
          'segment', coalesce(p.data->>'earnKind', p.data->>'cls'),
          'profitOverride', profit
        )
      );
    END IF;
    RETURN jsonb_build_object('result', 'approved', 'credit', credit);
  END IF;
  RAISE EXCEPTION 'INVALID_ACTION';
END
$$;

CREATE OR REPLACE FUNCTION public.request_legacy_trade_closure(_token uuid, _id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  e text;
  t public.platform_trades%ROWTYPE;
  position jsonb;
  amount numeric;
  started timestamptz;
  duration numeric;
BEGIN
  SELECT a.email INTO e
  FROM public.platform_sessions s
  JOIN public.platform_accounts a ON a.email = s.email AND a.role = s.role
  WHERE s.token = _token AND a.status = 'active';
  IF e IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
  SELECT * INTO t
  FROM public.platform_trades
  WHERE email = e AND data->>'id' = _id::text
  FOR UPDATE;
  IF NOT FOUND OR t.data->>'status' <> 'open' THEN RAISE EXCEPTION 'TRADE_NOT_OPEN'; END IF;
  position := coalesce(t.data->'position', '{}'::jsonb);
  amount := coalesce((position->>'amount')::numeric, (t.data->>'qty')::numeric * (t.data->>'price')::numeric);
  started := coalesce((position->>'openedAt')::timestamptz, t.created_at);
  duration := coalesce((position->>'durationHours')::numeric, 24);
  IF amount IS NULL OR amount <= 0 OR coalesce((t.data->>'price')::numeric, 0) <= 0 THEN
    RAISE EXCEPTION 'INVALID_TRADE';
  END IF;
  position := position || jsonb_build_object(
    'id', _id,
    'legacyTradeId', _id,
    'ownerEmail', e,
    'sym', t.data->>'symbol',
    'name', coalesce(position->>'name', t.data->>'symbol'),
    'cls', coalesce(t.data->>'segment', 'crypto'),
    'side', t.data->>'side',
    'amount', amount,
    'entry', t.data->'price',
    'digits', coalesce(position->'digits', '2'::jsonb),
    'openedAt', started,
    'durationHours', duration,
    'durationLabel', coalesce(position->>'durationLabel', 'Market trade'),
    'rate', 0,
    'profitOverride', t.data->'profitOverride',
    'pendingProfitOverride', t.data->'pendingProfitOverride'
  );
  INSERT INTO public.platform_investments(id, email, data, status, opened_at, ends_at, close_status)
  VALUES (
    _id,
    e,
    position,
    'active',
    started,
    NULL,
    'pending'
  )
  ON CONFLICT(id) DO NOTHING;
  IF NOT EXISTS (
    SELECT 1 FROM public.platform_investments
    WHERE id = _id AND email = e AND data->>'legacyTradeId' = _id::text
  ) THEN
    RAISE EXCEPTION 'INVESTMENT_NOT_FOUND';
  END IF;
  RETURN public.investment_action(e, _id, 'close');
END
$$;

CREATE OR REPLACE FUNCTION public.admin_patch_legacy_trade(
  _token uuid,
  _email text,
  _id bigint,
  _patch jsonb
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor text;
  t public.platform_trades%ROWTYPE;
  e text := lower(trim(_email));
  next_data jsonb;
  amount numeric;
  scheduled_profit numeric;
BEGIN
  SELECT a.email INTO actor
  FROM public.platform_sessions s
  JOIN public.platform_accounts a ON a.email = s.email AND a.role = s.role
  WHERE s.token = _token AND s.role = 'admin' AND a.status = 'active';
  IF actor IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
  SELECT * INTO t
  FROM public.platform_trades
  WHERE email = e AND data->>'id' = _id::text
  FOR UPDATE;
  IF NOT FOUND OR t.data->>'status' = 'deleted' THEN RAISE EXCEPTION 'TRADE_NOT_FOUND'; END IF;
  next_data := t.data || _patch;
  amount := coalesce(
    (t.data->'position'->>'amount')::numeric,
    (t.data->>'qty')::numeric * (t.data->>'price')::numeric,
    0
  );
  IF _patch->>'pendingProfitOverride' IS NOT NULL THEN
    next_data := next_data - 'profitOverride';
  END IF;
  IF _patch->>'status' = 'closed'
    AND t.data->>'pendingProfitOverride' IS NOT NULL
    AND _patch->>'profitOverride' IS NULL THEN
    scheduled_profit := (t.data->>'pendingProfitOverride')::numeric;
    next_data := (next_data - 'pendingProfitOverride')
      || jsonb_build_object('pnl', scheduled_profit, 'profitOverride', scheduled_profit);
  END IF;
  IF _patch->>'status' = 'cancelled' AND t.data->>'status' = 'pending' THEN
    PERFORM public.apply_balance_change(e, amount, 'trade-refund', 'trade:refund:' || t.id);
  ELSIF _patch->>'status' = 'closed' AND t.data->>'status' = 'open' THEN
    IF EXISTS (SELECT 1 FROM public.platform_investments WHERE id = _id AND email = e) THEN
      RAISE EXCEPTION 'USE_CLOSURE_APPROVAL';
    END IF;
    PERFORM public.apply_balance_change(
      e,
      greatest(0, amount + coalesce((next_data->>'profitOverride')::numeric, (next_data->>'pnl')::numeric, 0)),
      'trade-close',
      'trade:close:' || t.id
    );
  END IF;
  UPDATE public.platform_trades SET data = next_data WHERE id = t.id AND email = e;
END
$$;

REVOKE ALL ON FUNCTION public.investment_action(text, bigint, text, jsonb, numeric),
  public.request_legacy_trade_closure(uuid, bigint),
  public.admin_patch_legacy_trade(uuid, text, bigint, jsonb)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.investment_action(text, bigint, text, jsonb, numeric),
  public.request_legacy_trade_closure(uuid, bigint),
  public.admin_patch_legacy_trade(uuid, text, bigint, jsonb)
TO service_role;
