-- Run against the test database; every change is rolled back.
BEGIN;
DO $$
DECLARE
 a text := 'approval-db-test-a@example.invalid';
 b text := 'approval-db-test-b@example.invalid';
 c text := 'approval-db-test-zero@example.invalid';
 administrator text := 'approval-db-test-admin@example.invalid';
 token uuid := gen_random_uuid();
 zero_token uuid := '90000000-0000-4000-8000-000000000010';
 investment_id bigint := 900000000000001;
 payment_id bigint := 900000000000002;
 withdrawal_id bigint := 900000000000003;
 wallet_before numeric;
 earnings_amount numeric;
 result jsonb;
 denied boolean := false;
BEGIN
 INSERT INTO public.platform_accounts(email,username,role,password_hash)
 VALUES(a,'approval-db-test-a','user','unusable-test-hash'),
       (b,'approval-db-test-b','user','unusable-test-hash'),
       (c,'approval-db-test-zero','user','unusable-test-hash'),
       (administrator,'approval-db-test-admin','admin','unusable-test-hash');
 INSERT INTO public.platform_sessions(token,email,role) VALUES(token,administrator,'admin'),(zero_token,c,'user');
 INSERT INTO public.platform_wallets(email,balance) VALUES(c,0);
 PERFORM public.apply_balance_change(a,500,'admin','initial-funding');
 PERFORM public.apply_balance_change(b,500,'admin','initial-funding');
 IF (SELECT balance FROM public.platform_wallets WHERE email=b)<>500 THEN RAISE EXCEPTION 'Cross-owner reference collision'; END IF;

 PERFORM public.investment_action(a,investment_id,'submit',jsonb_build_object('amount',100,'entry',100,'sym','TEST','side','BUY','cls','stocks'));
 IF (SELECT status FROM public.platform_investments WHERE id=investment_id)<>'pending' THEN RAISE EXCEPTION 'Trade bypassed approval'; END IF;
 PERFORM public.investment_action(a,investment_id,'approve');
 IF (SELECT ends_at FROM public.platform_investments WHERE id=investment_id) IS NOT NULL THEN RAISE EXCEPTION 'Trade still expires'; END IF;
 PERFORM public.investment_action(a,investment_id,'adjust','{"profit":20}');
 result := public.investment_action(a,investment_id,'collect','{}',100);
 IF result ? 'credit' THEN RAISE EXCEPTION 'Pending profit advertised as credit'; END IF;
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>400 THEN RAISE EXCEPTION 'Pending profit credited'; END IF;
 PERFORM public.investment_action(a,investment_id,'collect','{}',100);
 IF (SELECT pending_collect FROM public.platform_investments WHERE id=investment_id)<>20 THEN RAISE EXCEPTION 'Duplicate collection'; END IF;
 IF (SELECT collected FROM public.platform_investments WHERE id=investment_id)<>0 THEN RAISE EXCEPTION 'Pending profit counted as paid'; END IF;
 BEGIN
  PERFORM public.investment_action(b,investment_id,'collect','{}',100);
 EXCEPTION WHEN OTHERS THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Another owner collected profit'; END IF;
 PERFORM public.investment_action(a,investment_id,'reject-collect');
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>400 THEN RAISE EXCEPTION 'Rejected profit credited'; END IF;
 PERFORM public.investment_action(a,investment_id,'collect','{}',100);
 PERFORM public.investment_action(a,investment_id,'approve-collect');
 PERFORM public.investment_action(a,investment_id,'approve-collect');
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>420 THEN RAISE EXCEPTION 'Approved profit paid more than once'; END IF;
 PERFORM public.investment_action(a,investment_id,'close');
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>420 THEN RAISE EXCEPTION 'Pending closure credited'; END IF;
 PERFORM public.investment_action(a,investment_id,'reject-close');
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>420 THEN RAISE EXCEPTION 'Rejected closure credited'; END IF;
 PERFORM public.investment_action(a,investment_id,'close');
 PERFORM public.investment_action(a,investment_id,'approve-close','{}',100);
 PERFORM public.investment_action(a,investment_id,'approve-close','{}',100);
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>520 THEN RAISE EXCEPTION 'Closure paid twice or collected profit repaid'; END IF;

 INSERT INTO public.platform_payments(id,email,data) VALUES(payment_id,a,'{"type":"deposit","amount":100}');
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>520 THEN RAISE EXCEPTION 'Pending deposit credited'; END IF;
 PERFORM public.decide_payment(payment_id,true,now()::text);
 PERFORM public.decide_payment(payment_id,true,now()::text);
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>620 THEN RAISE EXCEPTION 'Approved deposit paid twice'; END IF;
 INSERT INTO public.platform_payments(id,email,data) VALUES(withdrawal_id,a,'{"type":"withdrawal","amount":30}');
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>620 THEN RAISE EXCEPTION 'Pending withdrawal changed wallet'; END IF;
 PERFORM public.decide_payment(withdrawal_id,true,now()::text);
 PERFORM public.decide_payment(withdrawal_id,true,now()::text);
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>590 THEN RAISE EXCEPTION 'Withdrawal debited twice'; END IF;
 PERFORM public.apply_balance_change(a,11,'admin','admin-adjustment');
 PERFORM public.apply_balance_change(a,11,'admin','admin-adjustment');
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>601 THEN RAISE EXCEPTION 'Administrator adjustment repeated'; END IF;
 IF (SELECT balance FROM public.platform_wallets WHERE email=b)<>500 THEN RAISE EXCEPTION 'Another user wallet changed'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_ledger WHERE email=b AND kind<>'admin') THEN RAISE EXCEPTION 'Another user transaction changed'; END IF;
 wallet_before := (SELECT balance FROM public.platform_wallets WHERE email=a);
 earnings_amount := public.admin_adjust_earnings(token,a,75,'earnings-add');
 IF earnings_amount<>75 THEN RAISE EXCEPTION 'Admin earnings credit failed'; END IF;
 earnings_amount := public.admin_adjust_earnings(token,a,75,'earnings-add');
 IF earnings_amount<>75 THEN RAISE EXCEPTION 'Admin earnings adjustment was not idempotent'; END IF;
 earnings_amount := public.admin_adjust_earnings(token,a,-20,'earnings-deduct');
 IF earnings_amount<>55 THEN RAISE EXCEPTION 'Admin earnings deduction failed'; END IF;
 earnings_amount := public.admin_adjust_earnings(token,a,-100,'earnings-clamp');
 IF earnings_amount<>0 THEN RAISE EXCEPTION 'Admin earnings deduction did not clamp at zero'; END IF;
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>wallet_before THEN RAISE EXCEPTION 'Earnings adjustment changed wallet balance'; END IF;
 denied:=false;
 BEGIN
  PERFORM public.admin_adjust_earnings(zero_token,a,10,'earnings-unauthorised');
 EXCEPTION WHEN OTHERS THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'User adjusted administrator earnings'; END IF;
 INSERT INTO public.platform_sessions(token,email,role) VALUES('90000000-0000-4000-8000-000000000001',a,'user');
 result:=public.request_asset_exchange('90000000-0000-4000-8000-000000000001','USD','QA',100,1,50,'QA asset','stocks','90000000-0000-4000-8000-000000000002');
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>501 THEN RAISE EXCEPTION 'Exchange did not reserve cash'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_holdings WHERE email=a AND sym='QA' AND units>0) THEN RAISE EXCEPTION 'Asset delivered before approval'; END IF;
 PERFORM public.request_asset_exchange('90000000-0000-4000-8000-000000000001','USD','QA',100,1,50,'QA asset','stocks','90000000-0000-4000-8000-000000000002');
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>501 THEN RAISE EXCEPTION 'Exchange debited twice'; END IF;
 denied:=false;
 BEGIN PERFORM public.decide_asset_exchange('90000000-0000-4000-8000-000000000001',(result->>'id')::bigint,true); EXCEPTION WHEN OTHERS THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'User approved exchange'; END IF;
 PERFORM public.decide_asset_exchange(token,(result->>'id')::bigint,false);
 PERFORM public.decide_asset_exchange(token,(result->>'id')::bigint,false);
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>601 THEN RAISE EXCEPTION 'Rejected exchange refund repeated'; END IF;
 result:=public.request_asset_exchange('90000000-0000-4000-8000-000000000001','USD','QA',100,1,50,'QA asset','stocks','90000000-0000-4000-8000-000000000003');
 PERFORM public.decide_asset_exchange(token,(result->>'id')::bigint,true);
 PERFORM public.decide_asset_exchange(token,(result->>'id')::bigint,true);
 IF (SELECT units FROM public.platform_holdings WHERE email=a AND sym='QA')<>2 THEN RAISE EXCEPTION 'Approved exchange paid twice'; END IF;
 result:=public.request_asset_exchange('90000000-0000-4000-8000-000000000001','QA','QB',1,50,25,'QB asset','stocks','90000000-0000-4000-8000-000000000004');
 IF (SELECT units FROM public.platform_holdings WHERE email=a AND sym='QA')<>1 THEN RAISE EXCEPTION 'Conversion did not reserve holdings'; END IF;
 PERFORM public.decide_asset_exchange(token,(result->>'id')::bigint,false);
 IF (SELECT units FROM public.platform_holdings WHERE email=a AND sym='QA')<>2 THEN RAISE EXCEPTION 'Rejected conversion did not restore holdings'; END IF;
 IF (SELECT balance FROM public.platform_wallets WHERE email=b)<>500 OR EXISTS(SELECT 1 FROM public.platform_holdings WHERE email=b) THEN RAISE EXCEPTION 'Exchange affected another owner'; END IF;
 PERFORM public.investment_action(a,900000000000004,'submit','{"amount":100,"entry":1,"sym":"QA-MINING","side":"BUY","cls":"crypto","earnKind":"mining","dailyRate":1,"earnData":{"days":1}}');
 PERFORM public.investment_action(a,900000000000004,'approve');
 UPDATE public.platform_investments SET opened_at=now()-interval '3 days' WHERE id=900000000000004;
 result:=public.investment_action(a,900000000000004,'collect','{}',1);
 IF (result->>'pendingAmount')::numeric<>3 THEN RAISE EXCEPTION 'Mining stopped at old expiry'; END IF;
 IF (SELECT balance FROM public.platform_wallets WHERE email=a)<>401 THEN RAISE EXCEPTION 'Open ended profit credited without approval'; END IF;

 -- Available-funds rules: zero and excessive requests fail without creating records.
 denied:=false;
 BEGIN
  PERFORM public.submit_platform_payment(token,900000000000010,jsonb_build_object('email',c,'type','withdrawal','amount',50));
 EXCEPTION WHEN OTHERS THEN denied:=true;
 END;
 IF NOT denied OR EXISTS(SELECT 1 FROM public.platform_payments WHERE id=900000000000010) THEN RAISE EXCEPTION 'Zero balance withdrawal accepted'; END IF;
 denied:=false;
 BEGIN
  PERFORM public.submit_platform_payment(token,900000000000011,jsonb_build_object('email',b,'type','withdrawal','amount',500.01));
 EXCEPTION WHEN OTHERS THEN denied:=true;
 END;
 IF NOT denied OR EXISTS(SELECT 1 FROM public.platform_payments WHERE id=900000000000011) THEN RAISE EXCEPTION 'Excessive withdrawal accepted'; END IF;
 IF public.submit_platform_payment(token,900000000000012,jsonb_build_object('email',b,'type','withdrawal','amount',500))<>'submitted' THEN RAISE EXCEPTION 'Exact balance withdrawal rejected'; END IF;
 IF (SELECT balance FROM public.platform_wallets WHERE email=b)<>500 THEN RAISE EXCEPTION 'Pending exact balance withdrawal changed wallet'; END IF;
 denied:=false;
 BEGIN
  PERFORM public.investment_action(c,900000000000013,'submit',jsonb_build_object('amount',50,'entry',100,'sym','ZERO','side','BUY','cls','stocks'));
 EXCEPTION WHEN OTHERS THEN denied:=true;
 END;
 IF NOT denied OR EXISTS(SELECT 1 FROM public.platform_investments WHERE id=900000000000013) THEN RAISE EXCEPTION 'Zero balance investment accepted'; END IF;
 denied:=false;
 BEGIN
  PERFORM public.request_asset_exchange(zero_token,'USD','ZERO',50,1,100,'Zero asset','stocks','90000000-0000-4000-8000-000000000014');
 EXCEPTION WHEN OTHERS THEN denied:=true;
 END;
 IF NOT denied OR EXISTS(SELECT 1 FROM public.platform_investments WHERE email=c AND data->>'exchangeRef'='90000000-0000-4000-8000-000000000014') THEN RAISE EXCEPTION 'Zero balance purchase accepted'; END IF;
 IF (SELECT balance FROM public.platform_wallets WHERE email=c)<>0 THEN RAISE EXCEPTION 'Rejected zero balance requests changed wallet'; END IF;
END $$;
ROLLBACK;