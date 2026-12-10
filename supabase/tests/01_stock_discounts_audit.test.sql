-- =====================================================================
-- Test for 20261210000100_stock_discounts_audit.sql
--
-- Run this AFTER the migration. It creates and changes pretend data,
-- then ends with an error on purpose so that EVERYTHING it did is rolled
-- back. The error message is the result: copy it and send it back.
-- A line containing "ALLOWED!" means a rule failed to block something.
-- =====================================================================
DO $test$
DECLARE
    v_admin uuid; v_staff uuid; v_agent uuid;
    v_out text := ''; v_err text; v_n int; v_num numeric; v_txt text; r record;
    v_book bigint; v_book2 bigint; v_ordered bigint;
BEGIN
    SELECT id INTO v_admin FROM public.profiles WHERE role='admin' AND is_active LIMIT 1;
    SELECT id INTO v_staff FROM public.profiles WHERE role='staff' AND is_active AND invitation_status='accepted' LIMIT 1;
    SELECT id INTO v_agent FROM public.profiles WHERE role='agent' AND is_active AND invitation_status='accepted' LIMIT 1;
    SELECT book_id INTO v_ordered FROM public.enquiry_items WHERE book_id IS NOT NULL LIMIT 1;

    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

    SELECT * INTO r FROM public.admin_create_book('  Test Book One ', 1, 'desc', true, NULL);
    v_book := r.book_id;
    v_out := v_out || '1 created id=' || v_book || ' slug=' || r.book_slug || '; ';

    SELECT * INTO r FROM public.admin_create_book('Test Book One', 1, NULL, false, NULL);
    v_book2 := r.book_id;
    v_out := v_out || '2 dupslug=' || r.book_slug || '; ';

    PERFORM public.admin_update_book(v_book, 'Test Book Uno', 2, 'd2', false, 5);
    SELECT category_name INTO v_txt FROM public.books WHERE id = v_book;
    v_out := v_out || '3 updated cat=' || v_txt || '; ';

    PERFORM public.admin_set_book_availability(v_book, false);
    SELECT count(*) INTO v_n FROM public.books WHERE id = v_book AND in_stock = false;
    v_out := v_out || '4 outofstock=' || v_n || '; ';
    PERFORM public.admin_set_book_availability(v_book, true);

    BEGIN PERFORM public.admin_set_stock(v_book, 5, 'adjustment', 'x');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '5 adjust-before-count=' || coalesce(v_err,'ALLOWED!') || '; ';

    PERFORM public.admin_set_stock(v_book, 50, 'count', NULL);
    PERFORM public.admin_set_stock(v_book, 45, 'adjustment', 'damaged in transit');
    SELECT quantity INTO v_n FROM public.book_stock WHERE book_id = v_book;
    SELECT count(*) INTO v_num FROM public.stock_movements WHERE book_id = v_book;
    v_out := v_out || '6 qty=' || v_n || ' movements=' || v_num || '; ';

    v_err := NULL;
    BEGIN PERFORM public.admin_set_stock(v_book, 40, 'adjustment', '');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '7 adjust-no-reason=' || coalesce(v_err,'ALLOWED!') || '; ';

    PERFORM public.admin_set_stock(v_book, 0, 'count', NULL);
    SELECT count(*) INTO v_n FROM public.books WHERE id = v_book AND in_stock = false;
    v_out := v_out || '8 zero-count-hides=' || v_n || '; ';

    PERFORM public.admin_set_stock_threshold(v_book, 7);
    SELECT low_stock_threshold INTO v_n FROM public.book_stock WHERE book_id = v_book;
    v_out := v_out || '9 threshold=' || v_n || '; ';

    v_err := NULL;
    BEGIN PERFORM public.admin_delete_book(v_ordered);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '10 delete-ordered=' || coalesce(left(v_err, 40),'ALLOWED!') || '; ';

    PERFORM public.admin_set_book_price(v_book, 1500, 'test price');
    v_err := NULL;
    BEGIN PERFORM public.admin_delete_book(v_book);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '11 delete-priced=' || coalesce(left(v_err, 40),'ALLOWED!') || '; ';

    v_txt := public.admin_delete_book(v_book2);
    SELECT count(*) INTO v_n FROM public.books WHERE id = v_book2;
    v_out := v_out || '12 delete-fresh slug=' || v_txt || ' remaining=' || v_n || '; ';

    EXECUTE 'RESET ROLE';
    v_num := public.resolve_discount_percent(v_staff, 'staff');
    v_out := v_out || '13 staff=' || v_num || ' agent=' || public.resolve_discount_percent(v_agent, 'agent') || ' web=' || public.resolve_discount_percent(NULL, 'website') || '; ';

    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM public.admin_set_discount_override(v_agent, 30, 'big school');
    PERFORM public.admin_set_discount_rule('staff', 22.5);
    EXECUTE 'RESET ROLE';
    v_out := v_out || '14 agent-override=' || public.resolve_discount_percent(v_agent, 'agent') || ' staff-rule=' || public.resolve_discount_percent(v_staff, 'staff') || '; ';
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM public.admin_set_discount_override(v_agent, NULL, NULL);
    v_err := NULL;
    BEGIN PERFORM public.admin_set_discount_rule('staff', 101);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '15 bad-percent=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';

    SELECT count(*) INTO v_n FROM public.audit_logs WHERE entity_type = 'books';
    SELECT count(*) INTO v_num FROM public.audit_logs WHERE entity_type IN ('discount_rules','discount_overrides');
    v_out := v_out || '16 admin-sees-audit books=' || v_n || ' discounts=' || v_num || '; ';
    SELECT summary INTO v_txt FROM public.audit_logs WHERE entity_type='books' AND action='updated' ORDER BY id DESC LIMIT 1;
    v_out := v_out || '17 sample="' || left(v_txt, 70) || '"; ';

    v_err := NULL;
    BEGIN UPDATE public.audit_logs SET summary = 'tampered' WHERE id = (SELECT max(a.id) FROM public.audit_logs a);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '18 audit-update=' || coalesce(left(v_err, 40), 'ALLOWED!') || '; ';

    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
    v_err := NULL;
    BEGIN PERFORM public.admin_create_book('Staff Book', 1, NULL, false, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '19 staff-create-book=' || coalesce(v_err,'ALLOWED!') || '; ';
    SELECT count(*) INTO v_n FROM public.audit_logs;
    SELECT count(*) INTO v_num FROM public.book_stock;
    v_out := v_out || '20 staff-sees audit=' || v_n || ' stock=' || v_num || '; ';
    v_err := NULL;
    BEGIN PERFORM public.admin_set_stock(v_book, 99, 'count', NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '21 staff-set-stock=' || coalesce(v_err,'ALLOWED!') || '; ';

    EXECUTE 'RESET ROLE';
    EXECUTE 'SET LOCAL ROLE anon';
    SELECT count(*) INTO v_n FROM public.books;
    v_out := v_out || '22 anon-reads-books=' || v_n || '; ';
    v_err := NULL;
    BEGIN PERFORM public.admin_create_book('Anon Book', 1, NULL, false, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '23 anon-create=' || coalesce(left(v_err, 40),'ALLOWED!') || '; ';
    EXECUTE 'RESET ROLE';

    RAISE EXCEPTION 'TEST_RESULT: %', v_out;
END
$test$;
