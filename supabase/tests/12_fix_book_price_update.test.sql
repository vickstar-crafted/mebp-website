-- =====================================================================
-- Test for 20261215000100_fix_book_price_update.sql
-- Run AFTER the migration. Ends with an error on purpose so everything is
-- rolled back. Copy the whole TEST_RESULT line and send it back.
-- =====================================================================
DO $test$
DECLARE
    v_admin uuid; v_staff uuid; b1 bigint; v_out text := '';
    cl_admin text; cl_staff text; r record; v_n integer; v_err text;
BEGIN
    SELECT id INTO v_admin FROM public.profiles WHERE role = 'admin' AND is_active LIMIT 1;
    SELECT id INTO v_staff FROM public.profiles WHERE role = 'staff' AND is_active AND invitation_status = 'accepted' LIMIT 1;
    SELECT b.id INTO b1 FROM public.books b
        LEFT JOIN public.book_prices bp ON bp.book_id = b.id
        WHERE bp.book_id IS NULL ORDER BY b.id LIMIT 1;
    cl_admin := json_build_object('sub', v_admin, 'role', 'authenticated')::text;
    cl_staff := json_build_object('sub', v_staff, 'role', 'authenticated')::text;

    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', cl_admin, true);

    SELECT * INTO r FROM public.admin_set_book_price(b1, 1000, 'first price');
    v_out := v_out || '1 first=' || r.standard_price || ' prev=' || coalesce(r.previous_price::text, 'none') || '; ';

    SELECT * INTO r FROM public.admin_set_book_price(b1, 1250.50, 'raise the price');
    v_out := v_out || '2 update=' || r.standard_price || ' prev=' || r.previous_price || ' (want 1250.50 prev 1000.00); ';

    SELECT * INTO r FROM public.admin_set_book_price(b1, 900, 'lower it again');
    v_out := v_out || '3 update-again=' || r.standard_price || ' prev=' || r.previous_price || '; ';

    SELECT count(*) INTO v_n FROM public.book_price_history WHERE book_id = b1;
    v_out := v_out || '4 history-rows=' || v_n || ' (want 3); ';

    BEGIN PERFORM public.admin_set_book_price(b1, 900, 'same price'); v_err := 'ALLOWED!';
    EXCEPTION WHEN OTHERS THEN v_err := left(SQLERRM, 45); END;
    v_out := v_out || '5 same-price=' || v_err || '; ';

    BEGIN PERFORM public.admin_set_book_price(b1, 5, 'x'); v_err := 'ALLOWED!';
    EXCEPTION WHEN OTHERS THEN v_err := left(SQLERRM, 45); END;
    v_out := v_out || '6 short-reason=' || v_err || '; ';

    BEGIN PERFORM public.admin_set_book_price(b1, 5.123, 'three decimals'); v_err := 'ALLOWED!';
    EXCEPTION WHEN OTHERS THEN v_err := left(SQLERRM, 45); END;
    v_out := v_out || '7 decimals=' || v_err || '; ';

    PERFORM set_config('request.jwt.claims', cl_staff, true);
    BEGIN PERFORM public.admin_set_book_price(b1, 700, 'staff try'); v_err := 'ALLOWED!';
    EXCEPTION WHEN OTHERS THEN v_err := left(SQLERRM, 45); END;
    v_out := v_out || '8 staff=' || v_err || '; ';

    EXECUTE 'RESET ROLE';
    EXECUTE 'SET LOCAL ROLE anon';
    BEGIN PERFORM public.admin_set_book_price(b1, 700, 'anon try'); v_err := 'ALLOWED!';
    EXCEPTION WHEN OTHERS THEN v_err := left(SQLERRM, 45); END;
    v_out := v_out || '9 anon=' || v_err || '; ';

    RAISE EXCEPTION 'TEST_RESULT: %', v_out;
END
$test$;
