-- =====================================================================
-- Test for 20261211000300_sixteen_digit_references.sql
-- Run AFTER the migration. It ends with an error on purpose so everything
-- it did is rolled back. Copy the whole TEST_RESULT message back.
-- =====================================================================
DO $test$
DECLARE
    v_admin uuid; v_staff uuid; v_agent uuid;
    cl_admin text; cl_staff text; cl_agent text; cl_anon text;
    b1 bigint; v_out text := ''; v_t text; r record;
    so_staff uuid; so_agent uuid; rc uuid;
    ref_web text; ref_staff text; ref_agent text; ref_rcpt text;
    v_dups integer; v_old text; v_err text;
BEGIN
    SELECT id INTO v_admin FROM public.profiles WHERE role = 'admin' AND is_active LIMIT 1;
    SELECT id INTO v_staff FROM public.profiles WHERE role = 'staff' AND is_active AND invitation_status = 'accepted' LIMIT 1;
    SELECT id INTO v_agent FROM public.profiles WHERE role = 'agent' AND is_active AND invitation_status = 'accepted' LIMIT 1;
    SELECT id INTO b1 FROM public.books WHERE in_stock IS DISTINCT FROM false ORDER BY id LIMIT 1;
    cl_admin := json_build_object('sub', v_admin, 'role', 'authenticated')::text;
    cl_staff := json_build_object('sub', v_staff, 'role', 'authenticated')::text;
    cl_agent := json_build_object('sub', v_agent, 'role', 'authenticated')::text;

    -- Old records are untouched
    SELECT order_reference INTO v_old FROM public.sales_orders WHERE order_reference LIKE 'MEBP-SO-%' ORDER BY created_at LIMIT 1;
    v_out := v_out || '1 old-kept=' || coalesce(v_old, 'none') || '; ';

    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_set_book_price(b1, 1000, 'test');

    -- Staff and agent orders
    PERFORM set_config('request.jwt.claims', cl_staff, true);
    SELECT * INTO r FROM public.create_sales_order('T Ref School Staff', '0800', 'Lagos', NULL, jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 2)));
    so_staff := r.id; ref_staff := r.order_reference;
    PERFORM set_config('request.jwt.claims', cl_agent, true);
    SELECT * INTO r FROM public.create_sales_order('T Ref School Agent', '0800', 'Lagos', NULL, jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 2)));
    so_agent := r.id; ref_agent := r.order_reference;
    v_out := v_out || '2 staff=' || ref_staff || ' fmt=' || (ref_staff ~ '^2[0-9]{15}$')::text
          || ' agent=' || ref_agent || ' fmt=' || (ref_agent ~ '^2[0-9]{15}$')::text || '; ';

    -- Website order (public checkout)
    EXECUTE 'RESET ROLE';
    EXECUTE 'SET LOCAL ROLE anon';
    SELECT * INTO r FROM public.create_complete_order('T Web Customer', '08031234567', 'T Web School', 'Lagos', 1, 3,
        jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 3)));
    ref_web := r.order_reference;
    v_out := v_out || '3 web=' || ref_web || ' fmt=' || (ref_web ~ '^1[0-9]{15}$')::text || '; ';
    EXECUTE 'RESET ROLE';

    -- Receipt
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_approve_sales_order(so_staff);
    rc := public.admin_create_receipt_draft('team', so_staff::text);
    ref_rcpt := public.admin_issue_receipt(rc);
    v_out := v_out || '4 receipt=' || ref_rcpt || ' fmt=' || (ref_rcpt ~ '^3[0-9]{15}$')::text || '; ';

    -- Date part is today's Lagos date
    v_out := v_out || '5 date-ok=' || (substr(ref_staff, 2, 6) = to_char(now() AT TIME ZONE 'Africa/Lagos', 'YYMMDD'))::text || '; ';

    -- Stock history mentions the new number and the order still works
    v_out := v_out || '6 staff-order-status=' || (SELECT status FROM public.sales_orders WHERE id = so_staff) || '; ';

    -- All three types are unique
    EXECUTE 'RESET ROLE';
    SELECT count(*) INTO v_dups FROM (
        SELECT order_reference FROM public.enquiries
        UNION ALL SELECT order_reference FROM public.sales_orders
        UNION ALL SELECT receipt_number FROM public.receipts WHERE receipt_number IS NOT NULL
    ) a GROUP BY order_reference HAVING count(*) > 1;
    v_out := v_out || '7 duplicates=' || coalesce(v_dups, 0) || '; ';

    -- Many references are all 16 digits and different
    SELECT count(DISTINCT public.generate_reference(((g % 3) + 1)::integer)) INTO v_dups FROM generate_series(1, 300) g;
    v_out := v_out || '8 distinct-of-300=' || v_dups || '; ';

    -- Nobody outside can call the generator
    FOREACH v_t IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        EXECUTE 'SET LOCAL ROLE ' || v_t;
        BEGIN
            PERFORM public.generate_reference(1);
            v_err := 'ALLOWED!';
        EXCEPTION WHEN OTHERS THEN v_err := left(SQLERRM, 40);
        END;
        EXECUTE 'RESET ROLE';
        v_out := v_out || '9 ' || v_t || '-generate=' || v_err || '; ';
    END LOOP;

    -- Bad type is refused
    BEGIN
        PERFORM public.generate_reference(9); v_err := 'ALLOWED!';
    EXCEPTION WHEN OTHERS THEN v_err := left(SQLERRM, 40);
    END;
    v_out := v_out || '10 bad-kind=' || v_err;

    RAISE EXCEPTION 'TEST_RESULT: %', v_out;
END
$test$;
