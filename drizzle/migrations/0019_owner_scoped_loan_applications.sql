CREATE TABLE public.platform_loan_applications (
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
CREATE UNIQUE INDEX loan_one_pending_owner ON public.platform_loan_applications(email) WHERE status='pending';
CREATE INDEX loan_owner_created ON public.platform_loan_applications(email,created_at DESC);
CREATE INDEX loan_status_created ON public.platform_loan_applications(status,created_at DESC);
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