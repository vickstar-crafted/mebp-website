-- =====================================================================
-- Test for 20261211000400_readable_16_digit_references.sql
-- Run AFTER the migration. It ends with an error on purpose so everything
-- it did is rolled back. Copy the whole TEST_RESULT message back.
-- =====================================================================
DO $test$
DECLARE
    v_admin uuid; v_staff uuid; v_agent uuid;
    cl_admin text; cl_staff text; cl_agent text;
    b1 bigint; v_out text := ''; v_t text; r record;
    so_staff uuid; rc uuid;
    ref_web text; ref_web2 text; ref_staff text; ref_agent text; ref_rcpt text;
    v_today text := to_char(now() AT TIME ZONE 'Africa/Lagos', 'YYYYMMDD');
    v_err text; v_n integer;
BEGIN
    SELECT id INTO v_admin FROM public.profiles WHERE role = 'admin' AND is_active LIMIT 1;
    SELECT id INTO v_staff FROM public.profiles WHERE role = 'staff' AND is_active AND invitation_status = 'accepted' LIMIT 1;
    SELECT id INTO v_agent FROM public.profiles WHERE role = 'agent' AND is_active AND invitation_status = 'accepted' LIMIT 1;
    SELECT id INTO b1 FROM public.books WHERE in_stock IS DISTINCT FROM false ORDER BY id LIMIT 1;
    cl_admin := json_build_object('sub', v_admin, 'role', 'authenticated')::text;
    cl_staff := json_build_object('sub', v_staff, 'role', 'authenticated')::text;
    cl_agent := json_build_object('sub', v_agent, 'role', 'authenticated')::text;

    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_set_book_price(b1, 1000, 'test');

    PERFORM set_config('request.jwt.claims', cl_staff, true);
    SELECT * INTO r FROM public.create_sales_order('T Ref Staff', '0800', 'Lagos', NULL, jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 2)));
    so_staff := r.id; ref_staff := r.order_reference;
    PERFORM set_config('request.jwt.claims', cl_agent, true);
    SELECT * INTO r FROM public.create_sales_order('T Ref Agent', '0800', 'Lagos', NULL, jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 2)));
    ref_agent := r.order_reference;
    v_out := v_out || '1 staff=' || ref_staff || ' ok=' || (ref_staff ~ ('^MEBP-SO-' || v_today || '-[0-9]{16}$'))::text
          || '; agent=' || ref_agent || ' ok=' || (ref_agent ~ ('^MEBP-SO-' || v_today || '-[0-9]{16}$'))::text
          || '; counting-up=' || (ref_agent > ref_staff)::text || '; ';

    EXECUTE 'RESET ROLE';
    EXECUTE 'SET LOCAL ROLE anon';
    SELECT * INTO r FROM public.create_complete_order('T Web One', '08031234567', 'T Web School', 'Lagos', 1, 3,
        jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 3)));
    ref_web := r.order_reference;
    SELECT * INTO r FROM public.create_complete_order('T Web Two', '08031234568', 'T Web School', 'Lagos', 1, 3,
        jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 3)));
    ref_web2 := r.order_reference;
    EXECUTE 'RESET ROLE';
    v_out := v_out || '2 web=' || ref_web || ' ok=' || (ref_web ~ ('^MEBP-' || v_today || '-[0-9]{16}$'))::text
          || '; second-higher=' || (ref_web2 > ref_web)::text || '; ';

    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_approve_sales_order(so_staff);
    rc := public.admin_create_receipt_draft('team', so_staff::text);
    ref_rcpt := public.admin_issue_receipt(rc);
    v_out := v_out || '3 receipt=' || ref_rcpt || ' ok=' || (ref_rcpt ~ ('^MEBP-RCPT-' || v_today || '-[0-9]{16}$'))::text || '; ';
    EXECUTE 'RESET ROLE';

    SELECT count(*) INTO v_n FROM (
        SELECT order_reference AS ref_v FROM public.enquiries WHERE order_reference IS NOT NULL
        UNION ALL SELECT order_reference FROM public.sales_orders
        UNION ALL SELECT receipt_number FROM public.receipts WHERE receipt_number IS NOT NULL
    ) a GROUP BY ref_v HAVING count(*) > 1;
    v_out := v_out || '4 duplicates=' || coalesce(v_n, 0) || '; ';

    SELECT count(*) INTO v_n FROM public.sales_orders WHERE order_reference LIKE 'MEBP-SO-________-______';
    v_out := v_out || '5 old-style-kept=' || v_n || '; ';

    FOREACH v_t IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        EXECUTE 'SET LOCAL ROLE ' || v_t;
        BEGIN
            PERFORM public.generate_reference(1);
            v_err := 'ALLOWED!';
        EXCEPTION WHEN OTHERS THEN v_err := left(SQLERRM, 40);
        END;
        EXECUTE 'RESET ROLE';
        v_out := v_out || '6 ' || v_t || '-generate=' || v_err || '; ';
    END LOOP;

    BEGIN
        PERFORM public.generate_reference(9); v_err := 'ALLOWED!';
    EXCEPTION WHEN OTHERS THEN v_err := left(SQLERRM, 40);
    END;
    v_out := v_out || '7 bad-kind=' || v_err;

    RAISE EXCEPTION 'TEST_RESULT: %', v_out;
END
$test$;
