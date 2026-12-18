CREATE TABLE public.platform_investments (id bigint PRIMARY KEY, email text NOT NULL, data jsonb NOT NULL, status text NOT NULL DEFAULT 'pending', opened_at timestamptz, ends_at timestamptz, collected numeric NOT NULL DEFAULT 0, profit_adjustment numeric NOT NULL DEFAULT 0, close_status text, created_at timestamptz NOT NULL DEFAULT now());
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