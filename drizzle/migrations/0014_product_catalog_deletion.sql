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