-- Quantyra platform schema bootstrap for a fresh Supabase project.
-- Source order: supabase/migrations, then drizzle/migrations.
-- Rerunnable DDL guards are applied to tables, indexes, sequences, columns, and triggers.
-- Financial updates in the source migrations are retained; review them before applying to a populated database.
-- Administrator account credentials and identity changes are intentionally not migrated here.

BEGIN;


-- Source: supabase/migrations/20260903224829_1e892cfd-bc95-452d-8cb4-10fbe2fccfd3.sql
CREATE TABLE IF NOT EXISTS public.platform_accounts (
  email text PRIMARY KEY,
  username text NOT NULL UNIQUE,
  phone text,
  role text NOT NULL DEFAULT 'user',
  status text NOT NULL DEFAULT 'active',
  password_hash text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.platform_sessions (
  token uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL REFERENCES public.platform_accounts(email) ON DELETE CASCADE,
  role text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS platform_sessions_email_idx ON public.platform_sessions(email);

GRANT ALL ON public.platform_accounts TO service_role;
GRANT ALL ON public.platform_sessions TO service_role;

ALTER TABLE public.platform_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_sessions ENABLE ROW LEVEL SECURITY;


-- Source: supabase/migrations/20260907041549_ab134098-9a1b-4c0c-bc42-0cd7f92d886f.sql
CREATE TABLE IF NOT EXISTS public.platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.platform_settings TO service_role;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;


-- Source: drizzle/migrations/0000_central_balances.sql
CREATE TABLE IF NOT EXISTS public.platform_wallets (
  email text PRIMARY KEY,
  balance numeric(20,2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.platform_ledger (
  id bigserial PRIMARY KEY,
  email text NOT NULL,
  delta numeric(20,2) NOT NULL,
  balance_after numeric(20,2) NOT NULL,
  kind text NOT NULL,
  ref text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS platform_ledger_email_idx ON public.platform_ledger(email);
CREATE TABLE IF NOT EXISTS public.platform_payments (
  id bigint PRIMARY KEY,
  email text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS platform_payments_email_idx ON public.platform_payments(email);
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


-- Source: drizzle/migrations/0001_create_platform_holdings_and_trades.sql
CREATE TABLE IF NOT EXISTS public.platform_holdings (
  email text not null,
  sym text not null,
  name text not null default '',
  units numeric not null default 0,
  cost_usd numeric not null default 0,
  pnl_adjustment numeric not null default 0,
  updated_at timestamptz not null default now(),
  PRIMARY KEY (email, sym)
);
GRANT ALL ON public.platform_holdings TO service_role;
ALTER TABLE public.platform_holdings ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.platform_trades (
  id bigint generated always as identity primary key,
  email text not null default '',
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
GRANT ALL ON public.platform_trades TO service_role;
ALTER TABLE public.platform_trades ENABLE ROW LEVEL SECURITY;


-- Source: drizzle/migrations/0002_investment_lifecycle.sql
CREATE TABLE IF NOT EXISTS public.platform_investments (id bigint PRIMARY KEY, email text NOT NULL, data jsonb NOT NULL, status text NOT NULL DEFAULT 'pending', opened_at timestamptz, ends_at timestamptz, collected numeric NOT NULL DEFAULT 0, profit_adjustment numeric NOT NULL DEFAULT 0, close_status text, created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.platform_investments TO service_role;
ALTER TABLE public.platform_investments ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.investment_action(_email text, _id bigint, _action text, _data jsonb DEFAULT '{}'::jsonb, _price numeric DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p platform_investments%ROWTYPE; amount numeric; profit numeric; available numeric; credit numeric; result text;
BEGIN
 IF _action = 'submit' THEN
  amount := (_data->>'amount')::numeric;
  IF amount < 50 OR (_data->>'durationHours')::numeric <= 0 OR (_data->>'entry')::numeric <= 0 THEN RAISE EXCEPTION 'INVALID_INVESTMENT'; END IF;
  INSERT INTO platform_investments(id,email,data) VALUES (_id,_email,_data) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN jsonb_build_object('result','exists'); END IF;
  PERFORM apply_balance_change(_email,-amount,'investment','investment:open:'||_id);
  RETURN jsonb_build_object('result','submitted');
 END IF;
 SELECT * INTO p FROM platform_investments WHERE id=_id AND email=_email FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
 amount := (p.data->>'amount')::numeric;
 IF _action='approve' AND p.status='pending' THEN
  UPDATE platform_investments SET status='active', opened_at=now(), ends_at=now()+((_data->>'unused')::numeric * interval '1 hour') WHERE false;
  UPDATE platform_investments SET status='active',opened_at=now(),ends_at=now()+((p.data->>'durationHours')::numeric * interval '1 hour') WHERE id=_id;
  RETURN jsonb_build_object('result','approved');
 ELSIF _action='reject' AND p.status='pending' THEN
  PERFORM apply_balance_change(_email,amount,'investment-refund','investment:refund:'||_id);
  UPDATE platform_investments SET status='rejected' WHERE id=_id;
  RETURN jsonb_build_object('result','rejected');
 ELSIF _action='adjust' AND p.status='active' THEN
  UPDATE platform_investments SET profit_adjustment=(_data->>'profit')::numeric WHERE id=_id;
  RETURN jsonb_build_object('result','updated');
 ELSIF _action='reject-close' AND p.close_status='pending' AND p.status='active' THEN
  UPDATE platform_investments SET close_status='rejected' WHERE id=_id;
  RETURN jsonb_build_object('result','rejected');
 END IF;
 IF p.status <> 'active' THEN RAISE EXCEPTION 'INVESTMENT_NOT_ACTIVE'; END IF;
 IF _action='request-close' AND now()<p.ends_at THEN
  UPDATE platform_investments SET close_status='pending' WHERE id=_id;
  RETURN jsonb_build_object('result','submitted');
 END IF;
 IF _price IS NULL OR _price<=0 THEN RAISE EXCEPTION 'QUOTE_UNAVAILABLE'; END IF;
 profit := round(((_price-(p.data->>'entry')::numeric)/(p.data->>'entry')::numeric)*amount*(CASE WHEN p.data->>'side'='SELL' THEN -1 ELSE 1 END)+p.profit_adjustment,2);
 available := greatest(0,profit-p.collected);
 IF _action='collect' THEN
  IF available <= 0 THEN RAISE EXCEPTION 'NO_AVAILABLE_PROFIT'; END IF;
  PERFORM apply_balance_change(_email,available,'investment-profit','investment:profit:'||_id||':'||(p.collected+available));
  UPDATE platform_investments SET collected=collected+available WHERE id=_id;
  RETURN jsonb_build_object('result','collected','credit',available);
 ELSIF (_action='close' AND now()>=p.ends_at) OR (_action='approve-close' AND p.close_status='pending') THEN
  credit := greatest(0,amount+profit-p.collected);
  PERFORM apply_balance_change(_email,credit,'investment-close','investment:close:'||_id);
  UPDATE platform_investments SET status='closed',close_status='approved',data=data||jsonb_build_object('finalProfit',profit) WHERE id=_id;
  INSERT INTO platform_trades(id,email,data) VALUES(_id,_email,jsonb_build_object('id',_id,'user',_email,'email',_email,'symbol',p.data->>'sym','side',p.data->>'side','qty',amount/(p.data->>'entry')::numeric,'price',(p.data->>'entry')::numeric,'pnl',profit,'status','closed','createdAt',now(),'segment',p.data->>'cls')) ON CONFLICT DO NOTHING;
  RETURN jsonb_build_object('result','approved','credit',credit);
 END IF;
 RAISE EXCEPTION 'INVALID_ACTION';
END $$;
REVOKE ALL ON FUNCTION public.investment_action(text,bigint,text,jsonb,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.investment_action(text,bigint,text,jsonb,numeric) TO service_role;


-- Source: drizzle/migrations/0003_investment_history_settlement.sql
CREATE OR REPLACE FUNCTION public.investment_action(_email text, _id bigint, _action text, _data jsonb DEFAULT '{}'::jsonb, _price numeric DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p platform_investments%ROWTYPE; amount numeric; profit numeric; available numeric; credit numeric;
BEGIN
 IF _action = 'submit' THEN
  amount := (_data->>'amount')::numeric;
  IF amount IS NULL OR amount < 50 OR COALESCE((_data->>'durationHours')::numeric,0) <= 0 OR COALESCE((_data->>'entry')::numeric,0) <= 0 THEN RAISE EXCEPTION 'INVALID_INVESTMENT'; END IF;
  INSERT INTO platform_investments(id,email,data) VALUES (_id,_email,_data) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN jsonb_build_object('result','exists'); END IF;
  PERFORM apply_balance_change(_email,-amount,'investment','investment:open:'||_id);
  RETURN jsonb_build_object('result','submitted');
 END IF;
 SELECT * INTO p FROM platform_investments WHERE id=_id AND email=_email FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
 amount := (p.data->>'amount')::numeric;
 IF _action='approve' AND p.status='pending' THEN
  UPDATE platform_investments SET status='active',opened_at=now(),ends_at=now()+((p.data->>'durationHours')::numeric * interval '1 hour') WHERE id=_id;
  RETURN jsonb_build_object('result','approved');
 ELSIF _action='reject' AND p.status='pending' THEN
  PERFORM apply_balance_change(_email,amount,'investment-refund','investment:refund:'||_id);
  UPDATE platform_investments SET status='rejected' WHERE id=_id;
  RETURN jsonb_build_object('result','rejected');
 ELSIF _action='adjust' AND p.status='active' THEN
  UPDATE platform_investments SET profit_adjustment=(_data->>'profit')::numeric WHERE id=_id;
  RETURN jsonb_build_object('result','updated');
 ELSIF _action='reject-close' AND p.close_status='pending' AND p.status='active' THEN
  UPDATE platform_investments SET close_status='rejected' WHERE id=_id;
  RETURN jsonb_build_object('result','rejected');
 END IF;
 IF p.status <> 'active' THEN RAISE EXCEPTION 'INVESTMENT_NOT_ACTIVE'; END IF;
 IF _action='request-close' AND now()<p.ends_at THEN
  UPDATE platform_investments SET close_status='pending' WHERE id=_id;
  RETURN jsonb_build_object('result','submitted');
 END IF;
 IF _price IS NULL OR _price<=0 THEN RAISE EXCEPTION 'QUOTE_UNAVAILABLE'; END IF;
 profit := round(((_price-(p.data->>'entry')::numeric)/(p.data->>'entry')::numeric)*amount*(CASE WHEN p.data->>'side'='SELL' THEN -1 ELSE 1 END)+p.profit_adjustment,2);
 available := greatest(0,profit-p.collected);
 IF _action='collect' THEN
  IF available <= 0 THEN RAISE EXCEPTION 'NO_AVAILABLE_PROFIT'; END IF;
  PERFORM apply_balance_change(_email,available,'investment-profit','investment:profit:'||_id||':'||(p.collected+available));
  UPDATE platform_investments SET collected=collected+available WHERE id=_id;
  RETURN jsonb_build_object('result','collected','credit',available);
 ELSIF (_action='close' AND now()>=p.ends_at) OR (_action='approve-close' AND p.close_status='pending') THEN
  credit := greatest(0,amount+profit-p.collected);
  PERFORM apply_balance_change(_email,credit,'investment-close','investment:close:'||_id);
  UPDATE platform_investments SET status='closed',close_status='approved',data=data||jsonb_build_object('finalProfit',profit) WHERE id=_id;
  INSERT INTO platform_trades(email,data) VALUES(_email,jsonb_build_object('id',_id,'user',_email,'email',_email,'symbol',p.data->>'sym','side',p.data->>'side','qty',amount/(p.data->>'entry')::numeric,'price',(p.data->>'entry')::numeric,'pnl',profit,'status','closed','createdAt',now(),'segment',p.data->>'cls'));
  RETURN jsonb_build_object('result','approved','credit',credit);
 END IF;
 RAISE EXCEPTION 'INVALID_ACTION';
END $$;
REVOKE ALL ON FUNCTION public.investment_action(text,bigint,text,jsonb,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.investment_action(text,bigint,text,jsonb,numeric) TO service_role;


-- Source: drizzle/migrations/0004_admin_delete_trade_tombstones.sql
CREATE OR REPLACE FUNCTION public.admin_delete_trade(_token uuid, _id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE actor_email text;
BEGIN
  SELECT s.email INTO actor_email FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email WHERE s.token=_token AND s.role='admin' AND a.role='admin' AND a.status='active';
  IF actor_email IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
  PERFORM id FROM public.platform_investments WHERE id=_id FOR UPDATE;
  UPDATE public.platform_investments SET status='deleted',close_status=NULL WHERE id=_id;
  UPDATE public.platform_trades SET data=data || jsonb_build_object('status','deleted','deletedAt',now(),'deletedBy',actor_email) WHERE data->>'id'=_id::text;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_delete_trade(uuid,bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_trade(uuid,bigint) TO service_role;


-- Source: drizzle/migrations/0005_persistent_support_chat.sql
CREATE TABLE IF NOT EXISTS public.platform_chat_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 conversation_id text NOT NULL,
 client_key text NOT NULL,
 customer_name text NOT NULL DEFAULT '',
 customer_email text NOT NULL DEFAULT '',
 sender text NOT NULL CHECK (sender IN ('user','agent')),
 body text NOT NULL DEFAULT '',
 attachment jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 deleted_at timestamptz,
 deleted_by text,
 UNIQUE (conversation_id, client_key)
);
GRANT ALL ON public.platform_chat_messages TO service_role;
ALTER TABLE public.platform_chat_messages ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS platform_chat_messages_conversation_time ON public.platform_chat_messages (conversation_id, created_at);
COMMENT ON TABLE public.platform_chat_messages IS 'Durable private support messages accessed only through server-validated platform sessions or unguessable guest capabilities. No expiry or automatic deletion. Administrator manual deletion creates a tombstone.';


-- Source: drizzle/migrations/0006_pending_profit_and_closure_payouts.sql
ALTER TABLE public.platform_investments ADD COLUMN IF NOT EXISTS pending_collect numeric NOT NULL DEFAULT 0;
ALTER TABLE public.platform_investments ADD COLUMN IF NOT EXISTS collect_status text;
CREATE OR REPLACE FUNCTION public.investment_action(_email text, _id bigint, _action text, _data jsonb DEFAULT '{}'::jsonb, _price numeric DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p platform_investments%ROWTYPE; amount numeric; profit numeric; available numeric; credit numeric;
BEGIN
 IF _action = 'submit' THEN
  amount := (_data->>'amount')::numeric;
  IF amount IS NULL OR amount < 50 OR COALESCE((_data->>'durationHours')::numeric,0) <= 0 OR COALESCE((_data->>'entry')::numeric,0) <= 0 THEN RAISE EXCEPTION 'INVALID_INVESTMENT'; END IF;
  INSERT INTO platform_investments(id,email,data) VALUES (_id,_email,_data) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN jsonb_build_object('result','exists'); END IF;
  PERFORM apply_balance_change(_email,-amount,'investment','investment:open:'||_id);
  RETURN jsonb_build_object('result','submitted');
 END IF;
 SELECT * INTO p FROM platform_investments WHERE id=_id AND email=_email FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
 amount := (p.data->>'amount')::numeric;
 IF _action='approve' AND p.status='pending' THEN
  UPDATE platform_investments SET status='active',opened_at=now(),ends_at=now()+((p.data->>'durationHours')::numeric * interval '1 hour') WHERE id=_id;
  RETURN jsonb_build_object('result','approved');
 ELSIF _action='reject' AND p.status='pending' THEN
  PERFORM apply_balance_change(_email,amount,'investment-refund','investment:refund:'||_id);
  UPDATE platform_investments SET status='rejected' WHERE id=_id;
  RETURN jsonb_build_object('result','rejected');
 ELSIF _action='adjust' AND p.status='active' THEN
  UPDATE platform_investments SET profit_adjustment=(_data->>'profit')::numeric WHERE id=_id;
  RETURN jsonb_build_object('result','updated');
 ELSIF _action='reject-close' AND p.close_status='pending' AND p.status='active' THEN
  UPDATE platform_investments SET close_status='rejected' WHERE id=_id;
  RETURN jsonb_build_object('result','rejected');
 ELSIF _action='approve-collect' AND p.pending_collect>0 THEN
  PERFORM apply_balance_change(_email,p.pending_collect,'investment-profit','investment:profit:'||_id||':'||p.collected);
  UPDATE platform_investments SET pending_collect=0,collect_status='approved' WHERE id=_id;
  RETURN jsonb_build_object('result','approved','credit',p.pending_collect);
 ELSIF _action='reject-collect' AND p.pending_collect>0 THEN
  UPDATE platform_investments SET collected=collected-pending_collect,pending_collect=0,collect_status='rejected' WHERE id=_id;
  RETURN jsonb_build_object('result','rejected');
 END IF;
 IF p.status <> 'active' THEN RAISE EXCEPTION 'INVESTMENT_NOT_ACTIVE'; END IF;
 IF _action IN ('request-close','close') THEN
  IF p.close_status='pending' THEN RETURN jsonb_build_object('result','submitted'); END IF;
  UPDATE platform_investments SET close_status='pending' WHERE id=_id;
  RETURN jsonb_build_object('result','submitted');
 END IF;
 IF _price IS NULL OR _price<=0 THEN RAISE EXCEPTION 'QUOTE_UNAVAILABLE'; END IF;
 profit := round(((_price-(p.data->>'entry')::numeric)/(p.data->>'entry')::numeric)*amount*(CASE WHEN p.data->>'side'='SELL' THEN -1 ELSE 1 END)+p.profit_adjustment,2);
 available := greatest(0,profit-p.collected);
 IF _action='collect' THEN
  IF p.pending_collect>0 THEN RAISE EXCEPTION 'COLLECT_PENDING'; END IF;
  IF available <= 0 THEN RAISE EXCEPTION 'NO_AVAILABLE_PROFIT'; END IF;
  UPDATE platform_investments SET collected=collected+available,pending_collect=available,collect_status='pending' WHERE id=_id;
  RETURN jsonb_build_object('result','submitted','credit',available);
 ELSIF _action='approve-close' AND p.close_status='pending' THEN
  credit := greatest(0,amount+profit-p.collected+p.pending_collect);
  PERFORM apply_balance_change(_email,credit,'investment-close','investment:close:'||_id);
  UPDATE platform_investments SET status='closed',close_status='approved',pending_collect=0,collect_status=CASE WHEN p.pending_collect>0 THEN 'approved' ELSE collect_status END,data=data||jsonb_build_object('finalProfit',profit) WHERE id=_id;
  INSERT INTO platform_trades(email,data) VALUES(_email,jsonb_build_object('id',_id,'user',_email,'email',_email,'symbol',p.data->>'sym','side',p.data->>'side','qty',amount/(p.data->>'entry')::numeric,'price',(p.data->>'entry')::numeric,'pnl',profit,'status','closed','createdAt',now(),'segment',p.data->>'cls'));
  RETURN jsonb_build_object('result','approved','credit',credit);
 END IF;
 RAISE EXCEPTION 'INVALID_ACTION';
END $$;
REVOKE ALL ON FUNCTION public.investment_action(text,bigint,text,jsonb,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.investment_action(text,bigint,text,jsonb,numeric) TO service_role;


-- Source: drizzle/migrations/0007_central_reward_collection.sql
CREATE TABLE IF NOT EXISTS public.platform_rewards (
 id bigint PRIMARY KEY,
 email text NOT NULL,
 data jsonb NOT NULL,
 amount numeric NOT NULL CHECK (amount > 0),
 status text NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned','credited','deleted')),
 created_at timestamptz NOT NULL DEFAULT now(),
 credited_at timestamptz
);
GRANT ALL ON public.platform_rewards TO service_role;
ALTER TABLE public.platform_rewards ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS platform_rewards_owner ON public.platform_rewards(email);
CREATE OR REPLACE FUNCTION public.collect_platform_reward(_token uuid, _id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE actor_email text; actor_role text; r public.platform_rewards%ROWTYPE; wallet_balance numeric;
BEGIN
 SELECT a.email,a.role INTO actor_email,actor_role FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role WHERE s.token=_token AND a.status='active';
 IF actor_email IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 SELECT * INTO r FROM public.platform_rewards WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR r.status='deleted' THEN RAISE EXCEPTION 'REWARD_NOT_FOUND'; END IF;
 IF actor_role <> 'admin' AND lower(trim(r.email)) <> lower(trim(actor_email)) THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 IF r.status='credited' THEN
  SELECT balance INTO wallet_balance FROM public.platform_wallets WHERE email=r.email;
  RETURN jsonb_build_object('status','credited','alreadyCollected',true,'balance',coalesce(wallet_balance,0));
 END IF;
 wallet_balance := public.apply_balance_change(r.email,r.amount,'reward','reward:'||r.email||':'||r.id);
 UPDATE public.platform_rewards SET status='credited',credited_at=now() WHERE id=r.id;
 RETURN jsonb_build_object('status','credited','alreadyCollected',false,'balance',wallet_balance);
END;
$$;
REVOKE ALL ON FUNCTION public.collect_platform_reward(uuid,bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.collect_platform_reward(uuid,bigint) TO service_role;


-- Source: drizzle/migrations/0008_admin_continue_closed_investments.sql
ALTER TABLE public.platform_investments ADD COLUMN IF NOT EXISTS restarted_from bigint;
CREATE UNIQUE INDEX IF NOT EXISTS platform_investments_restart_once ON public.platform_investments(restarted_from) WHERE restarted_from IS NOT NULL;
CREATE SEQUENCE IF NOT EXISTS public.platform_investment_restart_ids START WITH 2000000000000000;
GRANT USAGE, SELECT ON SEQUENCE public.platform_investment_restart_ids TO service_role;
CREATE OR REPLACE FUNCTION public.admin_continue_investment(_token uuid, _id bigint, _price numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.platform_investments%ROWTYPE; next_id bigint; amount numeric; duration_hours numeric; actor_email text; next_data jsonb;
BEGIN
 SELECT a.email INTO actor_email FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email WHERE s.token=_token AND s.role='admin' AND a.role='admin' AND a.status='active';
 IF actor_email IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 SELECT * INTO p FROM public.platform_investments WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR p.status<>'closed' THEN RAISE EXCEPTION 'INVESTMENT_NOT_CLOSED'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.platform_accounts WHERE email=p.email AND status='active') THEN RAISE EXCEPTION 'ACCOUNT_UNAVAILABLE'; END IF;
 SELECT id INTO next_id FROM public.platform_investments WHERE restarted_from=_id;
 IF next_id IS NOT NULL THEN RETURN jsonb_build_object('result','already-running','id',next_id); END IF;
 amount := (p.data->>'amount')::numeric;
 duration_hours := (p.data->>'durationHours')::numeric;
 IF amount IS NULL OR amount<50 OR duration_hours IS NULL OR duration_hours<=0 OR duration_hours>8760 THEN RAISE EXCEPTION 'INVALID_INVESTMENT'; END IF;
 IF _price IS NULL OR _price<=0 THEN RAISE EXCEPTION 'QUOTE_UNAVAILABLE'; END IF;
 next_id := nextval('public.platform_investment_restart_ids');
 PERFORM public.apply_balance_change(p.email,-amount,'investment','investment:continue:'||_id);
 next_data := (p.data - 'finalProfit' - 'profitOverride' - 'closedAt' - 'deletedAt' - 'deletedBy') || jsonb_build_object('id',next_id,'entry',_price,'openedAt',now(),'status','active','rate',0);
 INSERT INTO public.platform_investments(id,email,data,status,opened_at,ends_at,restarted_from) VALUES(next_id,p.email,next_data,'active',now(),now()+(duration_hours * interval '1 hour'),_id);
 RETURN jsonb_build_object('result','running','id',next_id);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_continue_investment(uuid,bigint,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_continue_investment(uuid,bigint,numeric) TO service_role;


-- Source: drizzle/migrations/0009_permanent_account_clearing.sql
CREATE TABLE IF NOT EXISTS public.platform_cleared_accounts (
 email text PRIMARY KEY,
 cleared_at timestamptz NOT NULL DEFAULT now(),
 cleared_by text NOT NULL
);
GRANT ALL ON public.platform_cleared_accounts TO service_role;
ALTER TABLE public.platform_cleared_accounts ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.prevent_cleared_account_recreation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(lower(trim(NEW.email)), 713));
 IF EXISTS(SELECT 1 FROM public.platform_cleared_accounts WHERE email=lower(trim(NEW.email))) THEN
  RAISE EXCEPTION 'ACCOUNT_PERMANENTLY_CLEARED';
 END IF;
 RETURN NEW;
END;
$$;
DO $platform_trigger_guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'prevent_cleared_account_recreation' AND tgrelid = 'public.platform_accounts'::regclass AND NOT tgisinternal) THEN
    EXECUTE $platform_trigger_stmt$CREATE TRIGGER prevent_cleared_account_recreation BEFORE INSERT OR UPDATE ON public.platform_accounts
FOR EACH ROW EXECUTE FUNCTION public.prevent_cleared_account_recreation()$platform_trigger_stmt$;
  END IF;
END
$platform_trigger_guard$;

CREATE OR REPLACE FUNCTION public.admin_clear_deleted_accounts(_token uuid, _emails text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor_email text; target text; target_status text; target_role text; cleared text[] := ARRAY[]::text[];
BEGIN
 SELECT a.email INTO actor_email FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role
 WHERE s.token=_token AND s.role='admin' AND a.status='active' FOR SHARE OF a;
 IF actor_email IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 IF coalesce(array_length(_emails,1),0)=0 OR array_length(_emails,1)>500 THEN RAISE EXCEPTION 'INVALID_SELECTION'; END IF;
 FOR target IN SELECT DISTINCT lower(trim(e)) FROM unnest(_emails) e ORDER BY 1 LOOP
  IF target='quantyra@admin' THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(target,713));
  SELECT status,role INTO target_status,target_role FROM public.platform_accounts WHERE email=target FOR UPDATE;
  IF NOT FOUND THEN
   IF EXISTS(SELECT 1 FROM public.platform_cleared_accounts WHERE email=target) THEN cleared:=array_append(cleared,target); CONTINUE; END IF;
   RAISE EXCEPTION 'ACCOUNT_NOT_FOUND';
  END IF;
  IF target_status<>'deleted' OR target_role<>'user' THEN RAISE EXCEPTION 'ONLY_DELETED_USER_ACCOUNTS'; END IF;
  INSERT INTO public.platform_cleared_accounts(email,cleared_by) VALUES(target,actor_email);
  DELETE FROM public.platform_sessions WHERE email=target;
  DELETE FROM public.platform_accounts WHERE email=target AND status='deleted' AND role='user';
  cleared:=array_append(cleared,target);
 END LOOP;
 RETURN jsonb_build_object('emails',cleared);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_clear_deleted_accounts(uuid,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_clear_deleted_accounts(uuid,text[]) TO service_role;
REVOKE ALL ON FUNCTION public.prevent_cleared_account_recreation() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_cleared_account_recreation() TO service_role;


-- Source: drizzle/migrations/0010_approval_only_collection_and_owner_settlement.sql
ALTER TABLE public.platform_investments ADD COLUMN IF NOT EXISTS collect_request_id uuid;
UPDATE public.platform_investments SET collected=greatest(0,collected-pending_collect),collect_request_id=gen_random_uuid() WHERE pending_collect>0 AND collect_request_id IS NULL;
CREATE OR REPLACE FUNCTION public.apply_balance_change(_email text,_delta numeric,_kind text,_ref text,_clamp boolean DEFAULT false) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cur numeric; nxt numeric; e text:=lower(trim(_email)); scoped_ref text;
BEGIN
 IF e IS NULL OR e='' OR _delta IS NULL OR _delta::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
 scoped_ref:=CASE WHEN _ref IS NULL THEN NULL ELSE e||':'||_ref END;
 INSERT INTO public.platform_wallets(email) VALUES(e) ON CONFLICT(email) DO NOTHING;
 SELECT balance INTO cur FROM public.platform_wallets WHERE email=e FOR UPDATE;
 IF _ref IS NOT NULL AND EXISTS(SELECT 1 FROM public.platform_ledger WHERE email=e AND ref IN (_ref,scoped_ref)) THEN RETURN cur; END IF;
 nxt:=round(cur+_delta,2);
 IF nxt<0 THEN IF _clamp THEN nxt:=0; ELSE RAISE EXCEPTION 'INSUFFICIENT_FUNDS'; END IF; END IF;
 UPDATE public.platform_wallets SET balance=nxt,updated_at=now() WHERE email=e;
 INSERT INTO public.platform_ledger(email,delta,balance_after,kind,ref) VALUES(e,nxt-cur,nxt,_kind,scoped_ref);
 RETURN nxt;
END $$;
CREATE OR REPLACE FUNCTION public.investment_action(_email text,_id bigint,_action text,_data jsonb DEFAULT '{}'::jsonb,_price numeric DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.platform_investments%ROWTYPE; t public.platform_trades%ROWTYPE; amount numeric; profit numeric; available numeric; credit numeric; e text:=lower(trim(_email)); elapsed_days numeric;
BEGIN
 IF _action='adopt-trade' THEN
  SELECT * INTO t FROM public.platform_trades WHERE email=e AND data->>'id'=_id::text FOR UPDATE;
  IF NOT FOUND OR t.data->>'status'<>'open' OR t.data->'position' IS NULL THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
  INSERT INTO public.platform_investments(id,email,data,status,opened_at,ends_at) VALUES(_id,e,(t.data->'position')||jsonb_build_object('id',_id,'legacyTradeId',_id,'profitOverride',t.data->'profitOverride'),'active',coalesce((t.data->'position'->>'openedAt')::timestamptz,now()),coalesce((t.data->'position'->>'maturesAt')::timestamptz,now()+coalesce((t.data->'position'->>'durationHours')::numeric,24)*interval '1 hour')) ON CONFLICT(id) DO NOTHING;
  IF NOT EXISTS(SELECT 1 FROM public.platform_investments WHERE id=_id AND email=e) THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
  RETURN jsonb_build_object('result','adopted');
 END IF;
 IF _action='submit' THEN
  amount:=(_data->>'amount')::numeric;
  IF amount IS NULL OR amount<=0 OR (_data->>'earnKind' IS NULL AND amount<50) OR coalesce((_data->>'durationHours')::numeric,0)<=0 OR coalesce((_data->>'entry')::numeric,0)<=0 THEN RAISE EXCEPTION 'INVALID_INVESTMENT'; END IF;
  INSERT INTO public.platform_investments(id,email,data) VALUES(_id,e,_data) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
   IF NOT EXISTS(SELECT 1 FROM public.platform_investments WHERE id=_id AND email=e) THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
   RETURN jsonb_build_object('result','exists');
  END IF;
  PERFORM public.apply_balance_change(e,-amount,'investment','investment:open:'||_id);
  RETURN jsonb_build_object('result','submitted');
 END IF;
 SELECT * INTO p FROM public.platform_investments WHERE id=_id AND email=e FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
 amount:=(p.data->>'amount')::numeric;
 IF _action='approve' AND p.status='pending' THEN
  UPDATE public.platform_investments SET status='active',opened_at=now(),ends_at=now()+((p.data->>'durationHours')::numeric*interval '1 hour') WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','approved');
 ELSIF _action='reject' AND p.status='pending' THEN
  PERFORM public.apply_balance_change(e,amount,'investment-refund','investment:refund:'||_id);
  UPDATE public.platform_investments SET status='rejected' WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','rejected');
 ELSIF _action='adjust' AND p.status='active' THEN
  UPDATE public.platform_investments SET profit_adjustment=(_data->>'profit')::numeric WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','updated');
 ELSIF _action='reject-close' AND p.close_status='pending' AND p.status='active' THEN
  UPDATE public.platform_investments SET close_status='rejected' WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','rejected');
 ELSIF _action='approve-collect' AND p.status='active' AND p.collect_status='pending' AND p.pending_collect>0 THEN
  PERFORM public.apply_balance_change(e,p.pending_collect,'investment-profit','investment:profit:'||_id||':'||p.collect_request_id);
  UPDATE public.platform_investments SET collected=collected+pending_collect,pending_collect=0,collect_status='approved' WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','approved','credit',p.pending_collect);
 ELSIF _action='reject-collect' AND p.status='active' AND p.collect_status='pending' THEN
  UPDATE public.platform_investments SET pending_collect=0,collect_status='rejected' WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','rejected');
 ELSIF _action IN ('approve-collect','reject-collect') AND p.collect_status IN ('approved','rejected') AND p.pending_collect=0 THEN
  RETURN jsonb_build_object('result',p.collect_status,'alreadyProcessed',true,'credit',0);
 ELSIF _action='approve-close' AND p.status='closed' THEN
  RETURN jsonb_build_object('result','approved','alreadyProcessed',true,'credit',0);
 END IF;
 IF p.status<>'active' THEN RAISE EXCEPTION 'INVESTMENT_NOT_ACTIVE'; END IF;
 IF _action IN ('request-close','close') THEN
  UPDATE public.platform_investments SET close_status='pending' WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','submitted');
 END IF;
 IF _action='collect' AND (p.collect_status='pending' OR p.pending_collect>0) THEN RETURN jsonb_build_object('result','submitted','alreadyPending',true,'pendingAmount',p.pending_collect); END IF;
 IF _action='collect' AND p.close_status='pending' THEN RAISE EXCEPTION 'CLOSE_PENDING'; END IF;
 IF p.data->>'earnKind' IN ('staking','mining') THEN
  elapsed_days:=greatest(0,extract(epoch FROM (least(now(),p.ends_at)-p.opened_at))/86400);
  profit:=round(amount*coalesce((p.data->>'dailyRate')::numeric,0)/100*elapsed_days+p.profit_adjustment,2);
 ELSE
  IF _price IS NULL OR _price<=0 THEN RAISE EXCEPTION 'QUOTE_UNAVAILABLE'; END IF;
  profit:=round(coalesce((p.data->>'profitOverride')::numeric,((_price-(p.data->>'entry')::numeric)/(p.data->>'entry')::numeric)*amount*(CASE WHEN p.data->>'side'='SELL' THEN -1 ELSE 1 END))+p.profit_adjustment,2);
  IF p.data->>'legacyTradeId' IS NOT NULL THEN
   profit:=round(coalesce((SELECT coalesce(data->>'profitOverride',data->>'pnl')::numeric FROM public.platform_trades WHERE email=e AND data->>'id'=p.data->>'legacyTradeId' LIMIT 1),profit),2);
  END IF;
 END IF;
 available:=greatest(0,profit-p.collected);
 IF _action='collect' THEN
  IF available<=0 THEN RAISE EXCEPTION 'NO_AVAILABLE_PROFIT'; END IF;
  UPDATE public.platform_investments SET pending_collect=available,collect_status='pending',collect_request_id=gen_random_uuid() WHERE id=_id AND email=e;
  RETURN jsonb_build_object('result','submitted','pendingAmount',available);
 ELSIF _action='approve-close' AND p.close_status='pending' THEN
  credit:=greatest(0,amount+profit-p.collected);
  PERFORM public.apply_balance_change(e,credit,'investment-close','investment:close:'||_id);
  UPDATE public.platform_investments SET status='closed',close_status='approved',pending_collect=0,collect_status=CASE WHEN p.pending_collect>0 THEN 'approved' ELSE collect_status END,collected=collected+p.pending_collect,data=data||jsonb_build_object('finalProfit',profit) WHERE id=_id AND email=e;
  IF p.data->>'legacyTradeId' IS NOT NULL THEN
   UPDATE public.platform_trades SET data=data||jsonb_build_object('status','closed','pnl',profit) WHERE email=e AND data->>'id'=p.data->>'legacyTradeId';
  ELSE
   INSERT INTO public.platform_trades(email,data) VALUES(e,jsonb_build_object('id',_id,'user',e,'email',e,'symbol',p.data->>'sym','side',p.data->>'side','qty',amount/(p.data->>'entry')::numeric,'price',(p.data->>'entry')::numeric,'pnl',profit,'status','closed','createdAt',now(),'segment',coalesce(p.data->>'earnKind',p.data->>'cls')));
  END IF;
  RETURN jsonb_build_object('result','approved','credit',credit);
 END IF;
 RAISE EXCEPTION 'INVALID_ACTION';
END $$;
CREATE OR REPLACE FUNCTION public.settle_holding_sale(_token uuid,_sym text,_units numeric,_price numeric,_ref uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e text; h public.platform_holdings%ROWTYPE; credit numeric; cost numeric; balance_after numeric;
BEGIN
 SELECT a.email INTO e FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role WHERE s.token=_token AND a.status='active';
 IF e IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 IF _units IS NULL OR _units<=0 OR _price IS NULL OR _price<=0 OR _ref IS NULL THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(e||':sale:'||_ref,719));
 SELECT delta INTO credit FROM public.platform_ledger WHERE email=e AND ref=e||':asset-sale:'||_ref;
 IF FOUND THEN RETURN jsonb_build_object('credit',credit,'alreadyProcessed',true); END IF;
 SELECT * INTO h FROM public.platform_holdings WHERE email=e AND sym=_sym FOR UPDATE;
 IF NOT FOUND OR h.units<_units THEN RAISE EXCEPTION 'INSUFFICIENT_HOLDINGS'; END IF;
 credit:=round(_units*_price,2); cost:=h.cost_usd*_units/h.units;
 UPDATE public.platform_holdings SET units=units-_units,cost_usd=cost_usd-cost,updated_at=now() WHERE email=e AND sym=_sym;
 balance_after:=public.apply_balance_change(e,credit,'asset-sale','asset-sale:'||_ref);
 RETURN jsonb_build_object('credit',credit,'balance',balance_after,'profit',credit-cost);
END $$;
REVOKE ALL ON FUNCTION public.settle_holding_sale(uuid,text,numeric,numeric,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.settle_holding_sale(uuid,text,numeric,numeric,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.apply_balance_change(text,numeric,text,text,boolean), public.investment_action(text,bigint,text,jsonb,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_balance_change(text,numeric,text,text,boolean), public.investment_action(text,bigint,text,jsonb,numeric) TO service_role;


-- Source: drizzle/migrations/0011_legacy_trade_approval_settlement.sql
CREATE OR REPLACE FUNCTION public.request_legacy_trade_closure(_token uuid,_id bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e text; t public.platform_trades%ROWTYPE; position jsonb; amount numeric; started timestamptz; duration numeric;
BEGIN
 SELECT a.email INTO e FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role WHERE s.token=_token AND a.status='active';
 IF e IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 SELECT * INTO t FROM public.platform_trades WHERE email=e AND data->>'id'=_id::text FOR UPDATE;
 IF NOT FOUND OR t.data->>'status'<>'open' THEN RAISE EXCEPTION 'TRADE_NOT_OPEN'; END IF;
 position:=coalesce(t.data->'position','{}'::jsonb);
 amount:=coalesce((position->>'amount')::numeric,(t.data->>'qty')::numeric*(t.data->>'price')::numeric);
 started:=coalesce((position->>'openedAt')::timestamptz,t.created_at);
 duration:=coalesce((position->>'durationHours')::numeric,24);
 IF amount IS NULL OR amount<=0 OR coalesce((t.data->>'price')::numeric,0)<=0 THEN RAISE EXCEPTION 'INVALID_TRADE'; END IF;
 position:=position||jsonb_build_object('id',_id,'legacyTradeId',_id,'ownerEmail',e,'sym',t.data->>'symbol','name',coalesce(position->>'name',t.data->>'symbol'),'cls',coalesce(t.data->>'segment','crypto'),'side',t.data->>'side','amount',amount,'entry',t.data->'price','digits',coalesce(position->'digits','2'::jsonb),'openedAt',started,'durationHours',duration,'durationLabel',coalesce(position->>'durationLabel','Market trade'),'rate',0);
 INSERT INTO public.platform_investments(id,email,data,status,opened_at,ends_at,close_status) VALUES(_id,e,position,'active',started,coalesce((position->>'maturesAt')::timestamptz,started+duration*interval '1 hour'),'pending') ON CONFLICT(id) DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM public.platform_investments WHERE id=_id AND email=e AND data->>'legacyTradeId'=_id::text) THEN RAISE EXCEPTION 'INVESTMENT_NOT_FOUND'; END IF;
 RETURN public.investment_action(e,_id,'close');
END $$;
CREATE OR REPLACE FUNCTION public.admin_patch_legacy_trade(_token uuid,_email text,_id bigint,_patch jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor text; t public.platform_trades%ROWTYPE; e text:=lower(trim(_email)); next_data jsonb; amount numeric;
BEGIN
 SELECT a.email INTO actor FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role WHERE s.token=_token AND s.role='admin' AND a.status='active';
 IF actor IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 SELECT * INTO t FROM public.platform_trades WHERE email=e AND data->>'id'=_id::text FOR UPDATE;
 IF NOT FOUND OR t.data->>'status'='deleted' THEN RAISE EXCEPTION 'TRADE_NOT_FOUND'; END IF;
 next_data:=t.data||_patch;
 amount:=coalesce((t.data->'position'->>'amount')::numeric,(t.data->>'qty')::numeric*(t.data->>'price')::numeric,0);
 IF _patch->>'status'='cancelled' AND t.data->>'status'='pending' THEN
  PERFORM public.apply_balance_change(e,amount,'trade-refund','trade:refund:'||t.id);
 ELSIF _patch->>'status'='closed' AND t.data->>'status'='open' THEN
  IF EXISTS(SELECT 1 FROM public.platform_investments WHERE id=_id AND email=e) THEN RAISE EXCEPTION 'USE_CLOSURE_APPROVAL'; END IF;
  PERFORM public.apply_balance_change(e,greatest(0,amount+coalesce((next_data->>'profitOverride')::numeric,(next_data->>'pnl')::numeric,0)),'trade-close','trade:close:'||t.id);
 END IF;
 UPDATE public.platform_trades SET data=next_data WHERE id=t.id AND email=e;
END $$;
REVOKE ALL ON FUNCTION public.request_legacy_trade_closure(uuid,bigint),public.admin_patch_legacy_trade(uuid,text,bigint,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.request_legacy_trade_closure(uuid,bigint),public.admin_patch_legacy_trade(uuid,text,bigint,jsonb) TO service_role;


-- Source: drizzle/migrations/0012_pending_holding_sale_approval.sql
CREATE OR REPLACE FUNCTION public.settle_holding_sale(_token uuid,_sym text,_units numeric,_price numeric,_ref uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e text; h public.platform_holdings%ROWTYPE; proceeds numeric; cost numeric; request_id bigint; existing public.platform_investments%ROWTYPE;
BEGIN
 SELECT a.email INTO e FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role WHERE s.token=_token AND a.status='active';
 IF e IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 IF _units IS NULL OR _units<=0 OR _units::text IN ('NaN','Infinity','-Infinity') OR _price IS NULL OR _price<=0 OR _price::text IN ('NaN','Infinity','-Infinity') OR _ref IS NULL THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(e||':sale:'||_ref,719));
 SELECT * INTO existing FROM public.platform_investments WHERE email=e AND data->>'saleRef'=_ref::text;
 IF FOUND THEN RETURN jsonb_build_object('proceeds',(existing.data->>'amount')::numeric,'profit',(existing.data->>'saleProfit')::numeric,'id',existing.id,'pending',existing.status='active','alreadyProcessed',true); END IF;
 IF EXISTS(SELECT 1 FROM public.platform_ledger WHERE email=e AND ref=e||':asset-sale:'||_ref) THEN RAISE EXCEPTION 'ALREADY_PROCESSED'; END IF;
 SELECT * INTO h FROM public.platform_holdings WHERE email=e AND sym=_sym FOR UPDATE;
 IF NOT FOUND OR h.units<_units THEN RAISE EXCEPTION 'INSUFFICIENT_HOLDINGS'; END IF;
 proceeds:=round(_units*_price,2); cost:=h.cost_usd*_units/h.units;
 IF proceeds<=0 THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
 request_id:=('x'||substr(replace(_ref::text,'-',''),1,13))::bit(52)::bigint;
 INSERT INTO public.platform_investments(id,email,data,status,opened_at,ends_at,close_status)
 VALUES(request_id,e,jsonb_build_object('id',request_id,'ownerEmail',e,'sym',_sym,'name',h.name,'cls',CASE WHEN _sym LIKE '%/USDT' THEN 'crypto' WHEN length(_sym)=3 THEN 'forex' ELSE 'stocks' END,'side','SELL','amount',proceeds,'entry',1,'digits',2,'rate',0,'durationLabel','Instant','durationHours',0,'earnKind','asset-sale','profitOverride',0,'saleRef',_ref,'saleUnits',_units,'salePrice',_price,'saleCost',cost,'saleProfit',proceeds-cost),'active',now(),now(),'pending');
 UPDATE public.platform_holdings SET units=units-_units,cost_usd=cost_usd-cost,updated_at=now() WHERE email=e AND sym=_sym;
 RETURN jsonb_build_object('proceeds',proceeds,'profit',proceeds-cost,'id',request_id,'pending',true);
END $$;
CREATE OR REPLACE FUNCTION public.decide_holding_sale(_token uuid,_id bigint,_approved boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor text; p public.platform_investments%ROWTYPE; proceeds numeric;
BEGIN
 SELECT a.email INTO actor FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role WHERE s.token=_token AND s.role='admin' AND a.status='active';
 IF actor IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 SELECT * INTO p FROM public.platform_investments WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR p.data->>'earnKind'<>'asset-sale' THEN RAISE EXCEPTION 'SALE_NOT_FOUND'; END IF;
 IF p.status IN ('closed','rejected') THEN RETURN jsonb_build_object('result',p.close_status,'alreadyProcessed',true,'credit',0); END IF;
 IF p.status<>'active' OR p.close_status<>'pending' THEN RAISE EXCEPTION 'SALE_NOT_PENDING'; END IF;
 proceeds:=(p.data->>'amount')::numeric;
 IF _approved THEN
  PERFORM public.apply_balance_change(p.email,proceeds,'trade-close','sale:close:'||_id);
  UPDATE public.platform_investments SET status='closed',close_status='approved',data=data||jsonb_build_object('finalProfit',0) WHERE id=_id AND email=p.email;
  INSERT INTO public.platform_trades(email,data) VALUES(p.email,jsonb_build_object('id',_id,'email',p.email,'user',p.email,'symbol',p.data->>'sym','side','SELL','qty',p.data->'saleUnits','price',p.data->'salePrice','pnl',p.data->'saleProfit','status','closed','createdAt',now(),'segment',p.data->>'cls'));
  RETURN jsonb_build_object('result','approved','credit',proceeds);
 END IF;
 INSERT INTO public.platform_holdings(email,sym,name,units,cost_usd) VALUES(p.email,p.data->>'sym',p.data->>'name',(p.data->>'saleUnits')::numeric,(p.data->>'saleCost')::numeric)
 ON CONFLICT(email,sym) DO UPDATE SET units=platform_holdings.units+excluded.units,cost_usd=platform_holdings.cost_usd+excluded.cost_usd,updated_at=now();
 UPDATE public.platform_investments SET status='rejected',close_status='rejected' WHERE id=_id AND email=p.email;
 RETURN jsonb_build_object('result','rejected','credit',0);
END $$;
REVOKE ALL ON FUNCTION public.settle_holding_sale(uuid,text,numeric,numeric,uuid),public.decide_holding_sale(uuid,bigint,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.settle_holding_sale(uuid,text,numeric,numeric,uuid),public.decide_holding_sale(uuid,bigint,boolean) TO service_role;


-- Source: drizzle/migrations/0013_chat_message_read_receipts.sql
ALTER TABLE public.platform_chat_messages ADD COLUMN IF NOT EXISTS seen_at timestamptz;
CREATE INDEX IF NOT EXISTS platform_chat_unseen_idx ON public.platform_chat_messages (conversation_id, sender) WHERE seen_at IS NULL AND deleted_at IS NULL;
COMMENT ON COLUMN public.platform_chat_messages.seen_at IS 'Recipient read timestamp; set only through validated conversation access.';


-- Source: drizzle/migrations/0014_product_catalog_deletion.sql
CREATE OR REPLACE FUNCTION public.admin_product_catalog_action(_token uuid, _action text, _products jsonb DEFAULT '[]'::jsonb, _symbols text[] DEFAULT ARRAY[]::text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor text; p jsonb; current_value jsonb; k text; changed integer:=0;
BEGIN
 SELECT a.email INTO actor FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role WHERE s.token=_token AND s.role='admin' AND a.status='active';
 IF actor IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 IF _action NOT IN ('save','delete','clear','clear-all') THEN RAISE EXCEPTION 'INVALID_ACTION'; END IF;
 PERFORM pg_advisory_xact_lock(7142026);
 IF _action IN ('save','delete') THEN
  IF jsonb_typeof(_products)<>'array' OR jsonb_array_length(_products)=0 OR jsonb_array_length(_products)>500 THEN RAISE EXCEPTION 'INVALID_SELECTION'; END IF;
  FOR p IN SELECT value FROM jsonb_array_elements(_products) LOOP
   IF coalesce(p->>'sym','')='' THEN RAISE EXCEPTION 'INVALID_PRODUCT'; END IF;
   k:='investment-product:'||(p->>'sym');
   SELECT value INTO current_value FROM public.platform_settings WHERE key=k FOR UPDATE;
   IF _action='save' AND current_value->>'status' IN ('deleted','cleared') THEN RAISE EXCEPTION 'PRODUCT_DELETED'; END IF;
   IF _action='delete' AND current_value->>'status' IN ('deleted','cleared') THEN CONTINUE; END IF;
   IF _action='delete' THEN p:=coalesce(current_value,p)||jsonb_build_object('status','deleted','deletedAt',now()); ELSE p:=p||jsonb_build_object('status','active'); END IF;
   INSERT INTO public.platform_settings(key,value,updated_at) VALUES(k,p,now()) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at;
   changed:=changed+1;
  END LOOP;
 ELSE
  IF _action='clear' AND coalesce(array_length(_symbols,1),0)=0 THEN RAISE EXCEPTION 'INVALID_SELECTION'; END IF;
  IF _action='clear' AND EXISTS(SELECT 1 FROM unnest(_symbols) sym WHERE NOT EXISTS(SELECT 1 FROM public.platform_settings WHERE key='investment-product:'||sym AND value->>'status' IN ('deleted','cleared'))) THEN RAISE EXCEPTION 'ONLY_DELETED_PRODUCTS'; END IF;
  FOR k,current_value IN SELECT key,value FROM public.platform_settings WHERE key LIKE 'investment-product:%' AND value->>'status'='deleted' AND (_action='clear-all' OR substring(key from length('investment-product:')+1)=ANY(_symbols)) FOR UPDATE LOOP
   UPDATE public.platform_settings SET value=jsonb_build_object('sym',current_value->>'sym','name',current_value->>'sym','category',current_value->>'category','sourceSymbol',current_value->>'sourceSymbol','digits',current_value->'digits','photo','','logo','','description','','unit','','status','cleared'),updated_at=now() WHERE key=k;
   changed:=changed+1;
  END LOOP;
 END IF;
 RETURN jsonb_build_object('changed',changed);
END $$;
REVOKE ALL ON FUNCTION public.admin_product_catalog_action(uuid,text,jsonb,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_product_catalog_action(uuid,text,jsonb,text[]) TO service_role;


-- Source: drizzle/migrations/0015_open_ended_investment_activities.sql
CREATE OR REPLACE FUNCTION public.normalize_open_ended_investment() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF NEW.status IN ('pending','active') THEN NEW.ends_at:=NULL; NEW.data:=NEW.data-'durationHours'-'durationId'-'durationLabel'-'maturesAt'; IF NEW.data->>'earnKind' IN ('staking','mining') THEN NEW.data:=jsonb_set(NEW.data,'{earnData}',coalesce(NEW.data->'earnData','{}'::jsonb)||jsonb_build_object('lockDays',0,'days',0)); END IF; END IF; RETURN NEW; END $$;
DO $platform_trigger_guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'normalize_open_ended_investment' AND tgrelid = 'public.platform_investments'::regclass AND NOT tgisinternal) THEN
    EXECUTE $platform_trigger_stmt$CREATE TRIGGER normalize_open_ended_investment BEFORE INSERT OR UPDATE ON public.platform_investments FOR EACH ROW EXECUTE FUNCTION public.normalize_open_ended_investment()$platform_trigger_stmt$;
  END IF;
END
$platform_trigger_guard$;
DO $$ DECLARE definition text; BEGIN SELECT pg_get_functiondef('public.investment_action(text,bigint,text,jsonb,numeric)'::regprocedure) INTO definition; definition:=replace(definition,' OR coalesce((_data->>''durationHours'')::numeric,0)<=0',''); definition:=replace(definition,'ends_at=now()+((p.data->>''durationHours'')::numeric*interval ''1 hour'')','ends_at=NULL'); EXECUTE definition;
SELECT pg_get_functiondef('public.admin_continue_investment(uuid,bigint,numeric)'::regprocedure) INTO definition; definition:=replace(definition,' OR duration_hours IS NULL OR duration_hours<=0 OR duration_hours>8760',''); definition:=replace(definition,'now()+(duration_hours * interval ''1 hour'')','NULL'); EXECUTE definition; END $$;
UPDATE public.platform_investments SET ends_at=NULL WHERE status IN ('pending','active');
COMMENT ON COLUMN public.platform_investments.ends_at IS 'DEPRECATED: activities are open-ended; historical closed records retain their previous expiry for audit only.';


-- Source: drizzle/migrations/0016_approval_only_asset_exchanges.sql
CREATE OR REPLACE FUNCTION public.request_asset_exchange(_token uuid,_from text,_to text,_units numeric,_from_price numeric,_to_price numeric,_name text,_cls text,_ref uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE owner text; h public.platform_holdings%ROWTYPE; request_id bigint; amount numeric; cost numeric; source_name text; adjustment numeric:=0;
BEGIN
 SELECT a.email INTO owner FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email WHERE s.token=_token AND a.status='active';
 IF owner IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 IF _from=_to OR _to='USD' OR _units IS NULL OR _units<=0 OR _from_price IS NULL OR _from_price<=0 OR _to_price IS NULL OR _to_price<=0 THEN RAISE EXCEPTION 'INVALID_EXCHANGE'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('asset-exchange:'||owner,0));
 SELECT id INTO request_id FROM public.platform_investments WHERE email=owner AND data->>'exchangeRef'=_ref::text;
 IF request_id IS NOT NULL THEN RETURN jsonb_build_object('result','submitted','id',request_id,'alreadyPending',true); END IF;
 request_id:=nextval('public.platform_investment_restart_ids'); amount:=round(_units*_from_price,2);
 IF amount<=0 THEN RAISE EXCEPTION 'INVALID_EXCHANGE'; END IF;
 IF _from='USD' THEN PERFORM public.apply_balance_change(owner,-amount,'investment','exchange:open:'||request_id); cost:=amount; source_name:='USD';
 ELSE
 SELECT * INTO h FROM public.platform_holdings WHERE email=owner AND sym=_from FOR UPDATE;
 IF NOT FOUND OR h.units<_units THEN RAISE EXCEPTION 'INSUFFICIENT_HOLDINGS'; END IF;
 cost:=h.cost_usd*_units/h.units; adjustment:=h.pnl_adjustment*_units/h.units; source_name:=h.name;
 UPDATE public.platform_holdings SET units=units-_units,cost_usd=cost_usd-cost,pnl_adjustment=pnl_adjustment-adjustment,updated_at=now() WHERE email=owner AND sym=_from;
 END IF;
 INSERT INTO public.platform_investments(id,email,data,status) VALUES(request_id,owner,jsonb_build_object('id',request_id,'sym',_to,'name',_name,'cls',_cls,'side','BUY','amount',amount,'entry',_to_price,'digits',6,'rate',0,'earnKind','asset-exchange','exchangeRef',_ref,'fromSym',_from,'fromName',source_name,'fromUnits',_units,'fromCost',cost,'fromAdjustment',adjustment,'toUnits',amount/_to_price),'pending');
 RETURN jsonb_build_object('result','submitted','id',request_id);
END $$;
REVOKE ALL ON FUNCTION public.request_asset_exchange(uuid,text,text,numeric,numeric,numeric,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.request_asset_exchange(uuid,text,text,numeric,numeric,numeric,text,text,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.decide_asset_exchange(_token uuid,_id bigint,_approved boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor text; p public.platform_investments%ROWTYPE; amount numeric;
BEGIN
 SELECT a.email INTO actor FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email WHERE s.token=_token AND s.role='admin' AND a.role='admin' AND a.status='active';
 IF actor IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 SELECT * INTO p FROM public.platform_investments WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR p.data->>'earnKind'<>'asset-exchange' THEN RAISE EXCEPTION 'EXCHANGE_NOT_FOUND'; END IF;
 IF p.status IN ('closed','rejected') THEN RETURN jsonb_build_object('result',CASE WHEN p.status='closed' THEN 'approved' ELSE 'rejected' END,'alreadyProcessed',true); END IF;
 IF p.status<>'pending' THEN RAISE EXCEPTION 'INVALID_EXCHANGE'; END IF;
 amount:=(p.data->>'amount')::numeric;
 IF _approved THEN
 INSERT INTO public.platform_holdings(email,sym,name,units,cost_usd) VALUES(p.email,p.data->>'sym',p.data->>'name',(p.data->>'toUnits')::numeric,amount) ON CONFLICT(email,sym) DO UPDATE SET units=platform_holdings.units+excluded.units,cost_usd=platform_holdings.cost_usd+excluded.cost_usd,updated_at=now();
 UPDATE public.platform_investments SET status='closed',data=data||jsonb_build_object('finalProfit',0) WHERE id=_id;
 INSERT INTO public.platform_trades(email,data) VALUES(p.email,jsonb_build_object('id',_id,'email',p.email,'user',p.email,'symbol',p.data->>'sym','side','BUY','qty',(p.data->>'toUnits')::numeric,'price',(p.data->>'entry')::numeric,'pnl',0,'status','closed','createdAt',now(),'segment',p.data->>'cls','source','manual'));
 ELSE
 IF p.data->>'fromSym'='USD' THEN PERFORM public.apply_balance_change(p.email,amount,'investment-refund','exchange:refund:'||_id);
 ELSE
 INSERT INTO public.platform_holdings(email,sym,name,units,cost_usd,pnl_adjustment) VALUES(p.email,p.data->>'fromSym',p.data->>'fromName',(p.data->>'fromUnits')::numeric,(p.data->>'fromCost')::numeric,(p.data->>'fromAdjustment')::numeric) ON CONFLICT(email,sym) DO UPDATE SET units=platform_holdings.units+excluded.units,cost_usd=platform_holdings.cost_usd+excluded.cost_usd,pnl_adjustment=platform_holdings.pnl_adjustment+excluded.pnl_adjustment,updated_at=now();
 END IF;
 UPDATE public.platform_investments SET status='rejected' WHERE id=_id;
 END IF;
 RETURN jsonb_build_object('result',CASE WHEN _approved THEN 'approved' ELSE 'rejected' END);
END $$;
REVOKE ALL ON FUNCTION public.decide_asset_exchange(uuid,bigint,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.decide_asset_exchange(uuid,bigint,boolean) TO service_role;


-- Permanent clearing protects deleted account addresses from recreation.
CREATE OR REPLACE FUNCTION public.admin_clear_deleted_accounts(_token uuid, _emails text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor_email text; target text; target_status text; target_role text; cleared text[] := ARRAY[]::text[];
BEGIN
 SELECT a.email INTO actor_email FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role
 WHERE s.token=_token AND s.role='admin' AND a.status='active' FOR SHARE OF a;
 IF actor_email IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 IF coalesce(array_length(_emails,1),0)=0 OR array_length(_emails,1)>500 THEN RAISE EXCEPTION 'INVALID_SELECTION'; END IF;
 FOR target IN SELECT DISTINCT lower(trim(e)) FROM unnest(_emails) e ORDER BY 1 LOOP
  IF target IN ('admin@quantyra.com','quantyra@admin') THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(target,713));
  SELECT status,role INTO target_status,target_role FROM public.platform_accounts WHERE email=target FOR UPDATE;
  IF NOT FOUND THEN
   IF EXISTS(SELECT 1 FROM public.platform_cleared_accounts WHERE email=target) THEN cleared:=array_append(cleared,target); CONTINUE; END IF;
   RAISE EXCEPTION 'ACCOUNT_NOT_FOUND';
  END IF;
  IF target_status<>'deleted' OR target_role<>'user' THEN RAISE EXCEPTION 'ONLY_DELETED_USER_ACCOUNTS'; END IF;
  INSERT INTO public.platform_cleared_accounts(email,cleared_by) VALUES(target,actor_email);
  DELETE FROM public.platform_sessions WHERE email=target;
  DELETE FROM public.platform_accounts WHERE email=target AND status='deleted' AND role='user';
  cleared:=array_append(cleared,target);
 END LOOP;
 RETURN jsonb_build_object('emails',cleared);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_clear_deleted_accounts(uuid,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_clear_deleted_accounts(uuid,text[]) TO service_role;


-- Source: drizzle/migrations/0018_owner_scoped_trade_deletion.sql
CREATE OR REPLACE FUNCTION public.admin_delete_owner_trade(_token uuid,_id bigint,_email text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor_email text; owner_email text:=lower(trim(_email));
BEGIN
 SELECT a.email INTO actor_email FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email WHERE s.token=_token AND s.role='admin' AND a.role='admin' AND a.status='active';
 IF actor_email IS NULL OR owner_email IS NULL OR owner_email='' THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 PERFORM id FROM public.platform_investments WHERE id=_id AND email=owner_email FOR UPDATE;
 UPDATE public.platform_investments SET status='deleted',close_status=NULL WHERE id=_id AND email=owner_email;
 UPDATE public.platform_trades SET data=data||jsonb_build_object('status','deleted','deletedAt',now(),'deletedBy',actor_email) WHERE email=owner_email AND data->>'id'=_id::text;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_delete_owner_trade(uuid,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_owner_trade(uuid,bigint,text) TO service_role;
COMMENT ON FUNCTION public.admin_delete_trade(uuid,bigint) IS 'DEPRECATED: application uses owner-scoped admin_delete_owner_trade.';


-- Source: drizzle/migrations/0019_owner_scoped_loan_applications.sql
CREATE TABLE IF NOT EXISTS public.platform_loan_applications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL,
 applicant_name text NOT NULL DEFAULT '', applicant_username text NOT NULL DEFAULT '', applicant_phone text NOT NULL DEFAULT '',
 tier text NOT NULL, amount numeric(16,2) NOT NULL, purpose text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'pending', request_key uuid NOT NULL,
 review_note text NOT NULL DEFAULT '', reviewed_by text, reviewed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT loan_tier_valid CHECK (tier IN ('basic','elite','gold','diamond')),
 CONSTRAINT loan_status_valid CHECK (status IN ('pending','approved','declined')),
 CONSTRAINT loan_amount_valid CHECK (amount>0 AND amount <= (CASE tier WHEN 'basic' THEN 5000 WHEN 'elite' THEN 25000 WHEN 'gold' THEN 100000 WHEN 'diamond' THEN 500000 END)),
 UNIQUE(email,request_key)
);
GRANT ALL ON public.platform_loan_applications TO service_role;
REVOKE ALL ON public.platform_loan_applications FROM anon,authenticated;
ALTER TABLE public.platform_loan_applications ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX IF NOT EXISTS loan_one_pending_owner ON public.platform_loan_applications(email) WHERE status='pending';
CREATE INDEX IF NOT EXISTS loan_owner_created ON public.platform_loan_applications(email,created_at DESC);
CREATE INDEX IF NOT EXISTS loan_status_created ON public.platform_loan_applications(status,created_at DESC);
CREATE OR REPLACE FUNCTION public.loan_application_action(_token uuid, _action text, _payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor public.platform_accounts%ROWTYPE; r public.platform_loan_applications%ROWTYPE; rows_json jsonb; row_count bigint; selected_tier text; requested_amount numeric; chosen_status text; page_offset integer;
BEGIN
 SELECT a.* INTO actor FROM public.platform_sessions s JOIN public.platform_accounts a ON a.email=s.email AND a.role=s.role WHERE s.token=_token AND a.status='active';
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
 IF _action='list' THEN
  chosen_status:=coalesce(_payload->>'status','all'); page_offset:=greatest(0,least(coalesce((_payload->>'offset')::integer,0),1000000));
  SELECT count(*) INTO row_count FROM public.platform_loan_applications l WHERE (actor.role='admin' OR l.email=actor.email) AND (chosen_status='all' OR l.status=chosen_status);
  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC,x.id),'[]'::jsonb) INTO rows_json FROM (SELECT l.* FROM public.platform_loan_applications l WHERE (actor.role='admin' OR l.email=actor.email) AND (chosen_status='all' OR l.status=chosen_status) ORDER BY l.created_at DESC,l.id LIMIT 25 OFFSET page_offset) x;
  RETURN jsonb_build_object('rows',rows_json,'total',row_count);
 ELSIF _action='submit' THEN
  IF actor.role <> 'user' THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
  PERFORM 1 FROM public.platform_accounts WHERE email=actor.email FOR UPDATE;
  SELECT * INTO r FROM public.platform_loan_applications WHERE email=actor.email AND request_key=(_payload->>'requestKey')::uuid;
  IF FOUND THEN RETURN to_jsonb(r); END IF;
  IF EXISTS(SELECT 1 FROM public.platform_loan_applications WHERE email=actor.email AND status='pending') THEN RAISE EXCEPTION 'LOAN_ALREADY_PENDING'; END IF;
  selected_tier:=_payload->>'tier'; requested_amount:=(_payload->>'amount')::numeric;
  IF selected_tier NOT IN ('basic','elite','gold','diamond') OR selected_tier IS NULL OR requested_amount IS NULL OR requested_amount='NaN'::numeric OR requested_amount<=0 OR requested_amount>(CASE selected_tier WHEN 'basic' THEN 5000 WHEN 'elite' THEN 25000 WHEN 'gold' THEN 100000 WHEN 'diamond' THEN 500000 END) THEN RAISE EXCEPTION 'INVALID_LOAN_AMOUNT'; END IF;
  IF length(trim(coalesce(_payload->>'purpose','')))>500 THEN RAISE EXCEPTION 'INVALID_LOAN_PURPOSE'; END IF;
  INSERT INTO public.platform_loan_applications(email,applicant_name,applicant_username,applicant_phone,tier,amount,purpose,request_key)
  VALUES(actor.email,coalesce(actor.data->>'name',''),actor.username,coalesce(actor.phone,''),selected_tier,requested_amount,trim(coalesce(_payload->>'purpose','')),(_payload->>'requestKey')::uuid) RETURNING * INTO r;
  RETURN to_jsonb(r);
 ELSIF _action='decide' THEN
  IF actor.role <> 'admin' THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;
  chosen_status:=_payload->>'status';
  IF chosen_status NOT IN ('approved','declined') OR chosen_status IS NULL THEN RAISE EXCEPTION 'INVALID_LOAN_DECISION'; END IF;
  IF length(coalesce(_payload->>'note',''))>500 THEN RAISE EXCEPTION 'INVALID_LOAN_NOTE'; END IF;
  SELECT * INTO r FROM public.platform_loan_applications WHERE id=(_payload->>'id')::uuid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LOAN_NOT_FOUND'; END IF;
  IF r.status<>'pending' THEN
   IF r.status=chosen_status THEN RETURN to_jsonb(r); END IF;
   RAISE EXCEPTION 'LOAN_ALREADY_REVIEWED';
  END IF;
  UPDATE public.platform_loan_applications SET status=chosen_status,review_note=trim(coalesce(_payload->>'note','')),reviewed_by=actor.email,reviewed_at=now() WHERE id=r.id RETURNING * INTO r;
  RETURN to_jsonb(r);
 END IF;
 RAISE EXCEPTION 'INVALID_LOAN_ACTION';
END;
$$;
REVOKE ALL ON FUNCTION public.loan_application_action(uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.loan_application_action(uuid,text,jsonb) TO service_role;
COMMENT ON TABLE public.platform_loan_applications IS 'Owner-scoped loan applications reviewed by administrators; review never changes wallets. Direct access is locked; the service-only action validates platform sessions.';


-- Source: drizzle/migrations/0020_available_funds_withdrawal_requests.sql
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


-- Source: drizzle/migrations/0021_central_admin_earnings.sql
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


-- Product images are accessed by server-side service-role routes.
INSERT INTO storage.buckets (id, name, public)
VALUES ('investment-products', 'investment-products', false)
ON CONFLICT (id) DO UPDATE SET public = false;

-- Source: drizzle/migrations/0022_admin_trade_profit_timing.sql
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

-- Source: drizzle/migrations/0023_profit_balance_transfers.sql
CREATE TABLE IF NOT EXISTS public.platform_profit_transfers (
  id bigserial PRIMARY KEY,
  email text NOT NULL,
  amount numeric(20,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  request_ref uuid NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by text,
  UNIQUE (email, request_ref)
);
-- Keep the newly introduced table usable if it was created only partially.
ALTER TABLE public.platform_profit_transfers
  ADD COLUMN IF NOT EXISTS id bigint GENERATED BY DEFAULT AS IDENTITY,
  ADD COLUMN IF NOT EXISTS email text NOT NULL,
  ADD COLUMN IF NOT EXISTS amount numeric(20,2) NOT NULL,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS request_ref uuid NOT NULL,
  ADD COLUMN IF NOT EXISTS requested_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by text;

CREATE INDEX IF NOT EXISTS platform_profit_transfers_status_requested_idx
  ON public.platform_profit_transfers(status, requested_at DESC);
CREATE INDEX IF NOT EXISTS platform_profit_transfers_email_requested_idx
  ON public.platform_profit_transfers(email, requested_at DESC);

ALTER TABLE public.platform_profit_transfers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_profit_transfers FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.platform_profit_transfers TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.platform_profit_transfers_id_seq TO service_role;

CREATE OR REPLACE FUNCTION public.apply_earnings_change(
  _email text, _delta numeric, _kind text, _ref text
) RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  owner_email text := lower(trim(_email));
  current_amount numeric;
  next_amount numeric;
BEGIN
  IF owner_email IS NULL OR owner_email = ''
     OR _delta IS NULL OR _delta = 0
     OR _delta::text IN ('NaN', 'Infinity', '-Infinity')
     OR _kind IS NULL OR trim(_kind) = ''
     OR _ref IS NULL OR trim(_ref) = '' THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;

  INSERT INTO public.platform_earnings(email)
  VALUES (owner_email)
  ON CONFLICT (email) DO NOTHING;

  SELECT amount INTO current_amount
  FROM public.platform_earnings
  WHERE email = owner_email
  FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM public.platform_earnings_ledger
    WHERE email = owner_email AND ref = _ref
  ) THEN
    RETURN current_amount;
  END IF;

  next_amount := round(current_amount + _delta, 2);
  IF next_amount < 0 THEN
    RAISE EXCEPTION 'INSUFFICIENT_PROFIT_BALANCE';
  END IF;

  UPDATE public.platform_earnings
  SET amount = next_amount, updated_at = now()
  WHERE email = owner_email;

  INSERT INTO public.platform_earnings_ledger(email, delta, amount_after, kind, ref)
  VALUES (owner_email, next_amount - current_amount, next_amount, _kind, _ref);

  RETURN next_amount;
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
  current_amount numeric;
  reserved_amount numeric;
  transfer_row public.platform_profit_transfers%ROWTYPE;
  normalized_amount numeric;
BEGIN
  SELECT a.email INTO owner_email
  FROM public.platform_sessions s
  JOIN public.platform_accounts a ON a.email = s.email AND a.role = s.role
  WHERE s.token = _token AND s.role = 'user' AND a.status = 'active';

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

CREATE OR REPLACE FUNCTION public.admin_review_profit_transfer(
  _token uuid, _id bigint, _approved boolean
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor_email text;
  transfer_row public.platform_profit_transfers%ROWTYPE;
  current_amount numeric;
  wallet_amount numeric;
BEGIN
  IF _id IS NULL OR _id <= 0 OR _approved IS NULL THEN
    RAISE EXCEPTION 'INVALID_TRANSFER';
  END IF;
  SELECT a.email INTO actor_email
  FROM public.platform_sessions s
  JOIN public.platform_accounts a ON a.email = s.email AND a.role = s.role
  WHERE s.token = _token AND s.role = 'admin' AND a.status = 'active';
  IF actor_email IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHORISED';
  END IF;

  SELECT * INTO transfer_row
  FROM public.platform_profit_transfers
  WHERE id = _id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFIT_TRANSFER_NOT_FOUND';
  END IF;
  IF transfer_row.status <> 'pending' THEN
    RETURN jsonb_build_object(
      'result', transfer_row.status,
      'alreadyProcessed', true,
      'amount', transfer_row.amount
    );
  END IF;

  IF _approved THEN
    SELECT amount INTO current_amount
    FROM public.platform_earnings
    WHERE email = transfer_row.email
    FOR UPDATE;
    IF NOT FOUND OR current_amount < transfer_row.amount THEN
      RAISE EXCEPTION 'INSUFFICIENT_PROFIT_BALANCE';
    END IF;

    PERFORM public.apply_earnings_change(
      transfer_row.email,
      -transfer_row.amount,
      'profit-transfer',
      'profit-transfer:' || transfer_row.id
    );
    wallet_amount := public.apply_balance_change(
      transfer_row.email,
      transfer_row.amount,
      'profit-transfer',
      'profit-transfer:' || transfer_row.id
    );
    UPDATE public.platform_profit_transfers
    SET status = 'approved', reviewed_at = now(), reviewed_by = actor_email
    WHERE id = transfer_row.id;
  ELSE
    UPDATE public.platform_profit_transfers
    SET status = 'rejected', reviewed_at = now(), reviewed_by = actor_email
    WHERE id = transfer_row.id;
  END IF;

  RETURN jsonb_build_object(
    'result', CASE WHEN _approved THEN 'approved' ELSE 'rejected' END,
    'amount', transfer_row.amount,
    'walletBalance', wallet_amount
  );
END
$$;

CREATE OR REPLACE FUNCTION public.admin_adjust_earnings(
  _token uuid, _email text, _delta numeric, _ref text
) RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor_email text;
  owner_email text := lower(trim(_email));
  current_amount numeric;
  next_amount numeric;
  reserved_amount numeric;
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

  SELECT coalesce(sum(amount), 0) INTO reserved_amount
  FROM public.platform_profit_transfers
  WHERE email = owner_email AND status = 'pending';

  next_amount := greatest(reserved_amount, round(current_amount + _delta, 2));
  applied_delta := next_amount - current_amount;

  UPDATE public.platform_earnings
  SET amount = next_amount, updated_at = now()
  WHERE email = owner_email;

  INSERT INTO public.platform_earnings_ledger(email, delta, amount_after, kind, ref)
  VALUES (owner_email, applied_delta, next_amount, 'admin-adjustment', scoped_ref);

  RETURN next_amount;
END
$$;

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
  remaining_profit numeric;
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
    PERFORM public.apply_earnings_change(
      e, p.pending_collect, 'investment-profit',
      'investment:profit:' || _id || ':' || p.collect_request_id
    );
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
    remaining_profit := profit - p.collected;
    credit := greatest(0, amount + least(0, remaining_profit));
    IF remaining_profit > 0 THEN
      PERFORM public.apply_earnings_change(
        e, remaining_profit, 'investment-profit', 'investment:close-profit:' || _id
      );
    END IF;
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
    RETURN jsonb_build_object('result', 'approved', 'credit', credit, 'profitCredit', greatest(0, remaining_profit));
  END IF;
  RAISE EXCEPTION 'INVALID_ACTION';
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
  realized_profit numeric;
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
    realized_profit := coalesce(
      (next_data->>'profitOverride')::numeric,
      (next_data->>'pnl')::numeric,
      0
    );
    IF realized_profit > 0 THEN
      PERFORM public.apply_earnings_change(
        e, realized_profit, 'trade-profit', 'trade:profit:' || t.id
      );
    END IF;
    PERFORM public.apply_balance_change(
      e,
      greatest(0, amount + least(0, realized_profit)),
      'trade-close',
      'trade:close:' || t.id
    );
  END IF;
  UPDATE public.platform_trades SET data = next_data WHERE id = t.id AND email = e;
END
$$;

CREATE OR REPLACE FUNCTION public.decide_holding_sale(
  _token uuid, _id bigint, _approved boolean
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor text;
  p public.platform_investments%ROWTYPE;
  proceeds numeric;
  sale_cost numeric;
  sale_profit numeric;
  capital_return numeric;
BEGIN
  SELECT a.email INTO actor
  FROM public.platform_sessions s
  JOIN public.platform_accounts a ON a.email = s.email AND a.role = s.role
  WHERE s.token = _token AND s.role = 'admin' AND a.status = 'active';
  IF actor IS NULL THEN RAISE EXCEPTION 'NOT_AUTHORISED'; END IF;

  SELECT * INTO p FROM public.platform_investments WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR p.data->>'earnKind' <> 'asset-sale' THEN RAISE EXCEPTION 'SALE_NOT_FOUND'; END IF;
  IF p.status IN ('closed', 'rejected') THEN
    RETURN jsonb_build_object('result', p.close_status, 'alreadyProcessed', true, 'credit', 0);
  END IF;
  IF p.status <> 'active' OR p.close_status <> 'pending' THEN RAISE EXCEPTION 'SALE_NOT_PENDING'; END IF;

  proceeds := (p.data->>'amount')::numeric;
  sale_cost := coalesce((p.data->>'saleCost')::numeric, 0);
  sale_profit := coalesce((p.data->>'saleProfit')::numeric, proceeds - sale_cost);
  IF _approved THEN
    capital_return := greatest(0, sale_cost + least(0, sale_profit));
    IF sale_profit > 0 THEN
      PERFORM public.apply_earnings_change(
        p.email, sale_profit, 'asset-sale-profit', 'sale:profit:' || _id
      );
    END IF;
    PERFORM public.apply_balance_change(p.email, capital_return, 'trade-close', 'sale:close:' || _id);
    UPDATE public.platform_investments
    SET status = 'closed', close_status = 'approved', data = data || jsonb_build_object('finalProfit', sale_profit)
    WHERE id = _id AND email = p.email;
    INSERT INTO public.platform_trades(email, data)
    VALUES (
      p.email,
      jsonb_build_object(
        'id', _id, 'email', p.email, 'user', p.email,
        'symbol', p.data->>'sym', 'side', 'SELL',
        'qty', p.data->'saleUnits', 'price', p.data->'salePrice',
        'pnl', sale_profit, 'status', 'closed', 'createdAt', now(),
        'segment', p.data->>'cls'
      )
    );
    RETURN jsonb_build_object(
      'result', 'approved',
      'credit', capital_return,
      'profitCredit', greatest(0, sale_profit)
    );
  END IF;

  INSERT INTO public.platform_holdings(email, sym, name, units, cost_usd)
  VALUES (
    p.email, p.data->>'sym', p.data->>'name',
    (p.data->>'saleUnits')::numeric, sale_cost
  )
  ON CONFLICT(email, sym) DO UPDATE
  SET units = platform_holdings.units + excluded.units,
      cost_usd = platform_holdings.cost_usd + excluded.cost_usd,
      updated_at = now();
  UPDATE public.platform_investments
  SET status = 'rejected', close_status = 'rejected'
  WHERE id = _id AND email = p.email;
  RETURN jsonb_build_object('result', 'rejected', 'credit', 0);
END
$$;

REVOKE ALL ON FUNCTION public.apply_earnings_change(text, numeric, text, text),
  public.request_profit_transfer(uuid, numeric, uuid),
  public.admin_review_profit_transfer(uuid, bigint, boolean),
  public.admin_adjust_earnings(uuid, text, numeric, text),
  public.investment_action(text, bigint, text, jsonb, numeric),
  public.admin_patch_legacy_trade(uuid, text, bigint, jsonb),
  public.decide_holding_sale(uuid, bigint, boolean)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_earnings_change(text, numeric, text, text),
  public.request_profit_transfer(uuid, numeric, uuid),
  public.admin_review_profit_transfer(uuid, bigint, boolean),
  public.admin_adjust_earnings(uuid, text, numeric, text),
  public.investment_action(text, bigint, text, jsonb, numeric),
  public.admin_patch_legacy_trade(uuid, text, bigint, jsonb),
  public.decide_holding_sale(uuid, bigint, boolean)
TO service_role;



-- Source: drizzle/migrations/0024_profit_transfer_unlock_policy.sql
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

COMMIT;
