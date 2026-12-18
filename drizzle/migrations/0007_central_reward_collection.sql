CREATE TABLE public.platform_rewards (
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
CREATE INDEX platform_rewards_owner ON public.platform_rewards(email);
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