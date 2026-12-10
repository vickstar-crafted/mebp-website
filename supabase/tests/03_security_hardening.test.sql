-- =============================================================================
-- Test for 20261210000300_security_hardening.sql
--
-- Run AFTER the migration. It ends with a red "TEST_RESULT: ..." message on
-- purpose, which also rolls back everything the test created.
-- =============================================================================
DO $test$
DECLARE
  v_out text := '';
  v_err text;
  v_book bigint;
  v_non_admin uuid;
  v_n integer;
  i integer;
BEGIN
  SELECT b.id INTO v_book
  FROM public.books b
  WHERE b.in_stock IS DISTINCT FROM false
  ORDER BY b.id LIMIT 1;

  SELECT p.id INTO v_non_admin
  FROM public.profiles p
  WHERE p.role <> 'admin'
  ORDER BY p.created_at LIMIT 1;

  -- 1. Privileges ------------------------------------------------------------
  v_out := v_out || '1 anon-write-categories='
    || has_table_privilege('anon', 'public.categories', 'INSERT') || '/'
    || has_table_privilege('anon', 'public.categories', 'UPDATE') || '/'
    || has_table_privilege('anon', 'public.categories', 'DELETE') || '/'
    || has_table_privilege('anon', 'public.categories', 'TRUNCATE')
    || ' (want false/false/false/false); ';

  v_out := v_out || '2 anon-reads=books:'
    || has_table_privilege('anon', 'public.books', 'SELECT')
    || ',categories:' || has_table_privilege('anon', 'public.categories', 'SELECT')
    || ' (want true,true); ';

  v_out := v_out || '3 auth-truncate/delete-profiles='
    || has_table_privilege('authenticated', 'public.profiles', 'TRUNCATE') || '/'
    || has_table_privilege('authenticated', 'public.profiles', 'DELETE')
    || ' (want false/false); ';

  v_out := v_out || '4 trigger-fn-callable='
    || has_function_privilege('anon', 'public.guard_payment_change()', 'EXECUTE') || '/'
    || has_function_privilege('authenticated', 'public.guard_receipt_change()', 'EXECUTE')
    || ' (want false/false); ';

  SELECT count(*) INTO v_n
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'create_complete_order';
  v_out := v_out || '5 checkout-overloads=' || v_n || ' (want 1); ';

  -- 2. Public checkout, as the anonymous website visitor ----------------------
  SET LOCAL ROLE anon;

  BEGIN
    PERFORM public.create_complete_order(
      'Test Buyer', '0801 234 5678', 'Test School', 'Lagos', 1, 2,
      jsonb_build_array(jsonb_build_object('id', v_book, 'quantity', 2)));
    v_out := v_out || '6 valid-order=ok; ';
  EXCEPTION WHEN OTHERS THEN
    v_out := v_out || '6 valid-order=FAILED ' || left(SQLERRM, 60) || '; ';
  END;

  BEGIN
    PERFORM public.create_complete_order(
      repeat('a', 121), '08012345678', NULL, NULL, 1, 1,
      jsonb_build_array(jsonb_build_object('id', v_book, 'quantity', 1)));
    v_out := v_out || '7 long-name=ALLOWED!; ';
  EXCEPTION WHEN OTHERS THEN
    v_out := v_out || '7 long-name=' || left(SQLERRM, 40) || '; ';
  END;

  BEGIN
    PERFORM public.create_complete_order(
      'Test Buyer', '123', NULL, NULL, 1, 1,
      jsonb_build_array(jsonb_build_object('id', v_book, 'quantity', 1)));
    v_out := v_out || '8 short-phone=ALLOWED!; ';
  EXCEPTION WHEN OTHERS THEN
    v_out := v_out || '8 short-phone=' || left(SQLERRM, 40) || '; ';
  END;

  BEGIN
    PERFORM public.create_complete_order(
      'Test Buyer', '08011112222', NULL, NULL, 1, 10001,
      jsonb_build_array(jsonb_build_object('id', v_book, 'quantity', 10001)));
    v_out := v_out || '9 huge-quantity=ALLOWED!; ';
  EXCEPTION WHEN OTHERS THEN
    v_out := v_out || '9 huge-quantity=' || left(SQLERRM, 45) || '; ';
  END;

  BEGIN
    PERFORM public.create_complete_order(
      'Test Buyer', '08011112222', NULL, NULL, 1, 1,
      (SELECT jsonb_agg(jsonb_build_object('id', g, 'quantity', 1))
       FROM generate_series(1, 201) AS g));
    v_out := v_out || '10 201-items=ALLOWED!; ';
  EXCEPTION WHEN OTHERS THEN
    v_out := v_out || '10 201-items=' || left(SQLERRM, 45) || '; ';
  END;

  -- Rate limit: five orders from one phone are fine, the sixth is refused.
  FOR i IN 1..5 LOOP
    BEGIN
      PERFORM public.create_complete_order(
        'Rate Tester', '0809 999 0000', NULL, NULL, 1, 1,
        jsonb_build_array(jsonb_build_object('id', v_book, 'quantity', 1)));
    EXCEPTION WHEN OTHERS THEN
      v_out := v_out || '11 rate-setup-' || i || '=' || left(SQLERRM, 40) || '; ';
    END;
  END LOOP;

  BEGIN
    PERFORM public.create_complete_order(
      'Rate Tester', '0809 999 0000', NULL, NULL, 1, 1,
      jsonb_build_array(jsonb_build_object('id', v_book, 'quantity', 1)));
    v_out := v_out || '12 sixth-order=ALLOWED!; ';
  EXCEPTION WHEN OTHERS THEN
    v_out := v_out || '12 sixth-order=' || left(SQLERRM, 40) || '; ';
  END;

  -- Anonymous visitors still cannot write categories.
  BEGIN
    INSERT INTO public.categories (name) VALUES ('Hacked');
    v_out := v_out || '13 anon-insert-category=ALLOWED!; ';
  EXCEPTION WHEN OTHERS THEN
    v_out := v_out || '13 anon-insert-category=' || left(SQLERRM, 35) || '; ';
  END;

  RESET ROLE;

  -- 3. One administrator ------------------------------------------------------
  BEGIN
    UPDATE public.profiles SET role = 'admin' WHERE id = v_non_admin;
    v_out := v_out || '14 second-admin=ALLOWED!; ';
  EXCEPTION WHEN unique_violation THEN
    v_out := v_out || '14 second-admin=blocked; ';
  WHEN OTHERS THEN
    v_out := v_out || '14 second-admin=' || left(SQLERRM, 40) || '; ';
  END;

  -- 4. Storage limits ----------------------------------------------------------
  SELECT string_agg(b.id || ':' || coalesce(b.file_size_limit::text, 'none') || ':'
                    || coalesce(array_to_string(b.allowed_mime_types, '|'), 'any'), ' , ')
  INTO v_err
  FROM storage.buckets b
  WHERE b.id IN ('book-covers', 'book-covers-originals');
  v_out := v_out || '15 buckets=' || coalesce(v_err, 'none') || '; ';

  RAISE EXCEPTION 'TEST_RESULT: %', v_out;
END
$test$;
