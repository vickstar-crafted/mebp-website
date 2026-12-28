-- =====================================================================
-- Test for 20261228000100_offline_invoices.sql
-- Run AFTER the migration. Uses your real admin, staff and agent
-- accounts plus a temporary clerk. Ends with an error on purpose so
-- everything is rolled back. Copy the whole TEST_RESULT line back.
-- =====================================================================
DO $test$
DECLARE
    v_admin uuid; v_staff uuid; v_agent uuid;
    v_clerk uuid := gen_random_uuid();
    v_clerk2 uuid := gen_random_uuid();
    cl_admin text; cl_staff text; cl_agent text; cl_clerk text; cl_clerk2 text;
    b1 bigint; b2 bigint; v_out text := ''; v_j jsonb; v_j2 jsonb; v_n integer; v_t text;
    n1 text; n2 text; n3 text; n4 text; n5 text; v_batch uuid; v_batch2 uuid;
    r record; so1 uuid; rc1 uuid; i integer;
BEGIN
    SELECT id INTO v_admin FROM public.profiles WHERE role = 'admin' AND is_active LIMIT 1;
    SELECT id INTO v_staff FROM public.profiles WHERE role = 'staff' AND is_active AND invitation_status = 'accepted' LIMIT 1;
    SELECT id INTO v_agent FROM public.profiles WHERE role = 'agent' AND is_active AND invitation_status = 'accepted' LIMIT 1;
    SELECT b.id INTO b1 FROM public.books b
        LEFT JOIN public.book_prices bp ON bp.book_id = b.id
        WHERE bp.book_id IS NULL AND b.in_stock IS DISTINCT FROM false ORDER BY b.id LIMIT 1;
    SELECT b.id INTO b2 FROM public.books b
        LEFT JOIN public.book_prices bp ON bp.book_id = b.id
        WHERE bp.book_id IS NULL AND b.in_stock IS DISTINCT FROM false AND b.id <> b1 ORDER BY b.id LIMIT 1;

    INSERT INTO auth.users (id, email, aud, role) VALUES
        (v_clerk, 't-clerk-' || v_clerk || '@example.test', 'authenticated', 'authenticated'),
        (v_clerk2, 't-clerk2-' || v_clerk2 || '@example.test', 'authenticated', 'authenticated');
    INSERT INTO public.profiles (id, email, full_name, role, is_active, invitation_status)
    VALUES (v_clerk, 't-clerk-' || v_clerk || '@example.test', 'Test Clerk', 'clerk', true, 'accepted'),
           (v_clerk2, 't-clerk2-' || v_clerk2 || '@example.test', 'Second Clerk', 'clerk', true, 'accepted');

    cl_admin := json_build_object('sub', v_admin, 'role', 'authenticated')::text;
    cl_staff := json_build_object('sub', v_staff, 'role', 'authenticated')::text;
    cl_agent := json_build_object('sub', v_agent, 'role', 'authenticated')::text;
    cl_clerk := json_build_object('sub', v_clerk, 'role', 'authenticated')::text;
    cl_clerk2 := json_build_object('sub', v_clerk2, 'role', 'authenticated')::text;

    EXECUTE $f$CREATE FUNCTION public.t_try(p_sql text) RETURNS text
        LANGUAGE plpgsql SET search_path TO '' AS $x$
        BEGIN EXECUTE p_sql; RETURN 'ALLOWED!';
        EXCEPTION WHEN OTHERS THEN RETURN left(SQLERRM, 60); END $x$ $f$;
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.t_try(text) TO authenticated, anon';

    -- Prices and one issued office invoice
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_set_book_price(b1, 1000, 'test');
    PERFORM public.admin_set_book_price(b2, 1500, 'test');

    PERFORM set_config('request.jwt.claims', cl_staff, true);
    SELECT * INTO r FROM public.create_sales_order('Zed Offline School', '0800', 'Lagos', NULL,
        jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 4))); so1 := r.id;
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_approve_sales_order(so1);
    rc1 := public.admin_create_receipt_draft('team', so1::text);
    v_t := public.admin_issue_receipt(rc1);

    -- 1. Pack: numbers, books, invoices
    PERFORM set_config('request.jwt.claims', cl_clerk, true);
    v_j := public.clerk_offline_pack();
    v_out := v_out || coalesce('1 numbers=' || jsonb_array_length(v_j->'numbers') || ' (want 30) books-have-b1='
        || EXISTS (SELECT 1 FROM jsonb_array_elements(v_j->'books') x WHERE (x->>'id')::bigint = b1)
        || ' invoices-have-office=' || EXISTS (SELECT 1 FROM jsonb_array_elements(v_j->'invoices') x WHERE x->>'school_name' = 'Zed Offline School')
        || ' blocked=' || coalesce(v_j->>'blocked_reason', 'none') || '; ', '<<STEP 1 HAD A NULL>>; ');
    n1 := v_j->'numbers'->>0; n2 := v_j->'numbers'->>1; n3 := v_j->'numbers'->>2;
    n4 := v_j->'numbers'->>3; n5 := v_j->'numbers'->>4;
    v_out := v_out || coalesce('1b max-discount=' || (v_j->>'max_discount_percent') || ' (want 30); ', '<<STEP 1b HAD A NULL>>; ');
    v_out := v_out || coalesce('2 format-ok=' || (n1 ~ '^MEBP-CI-[0-9]{8}-[0-9]{16}$') || ' ascending=' || (n1 < n2) || '; ', '<<STEP 2 HAD A NULL>>; ');

    -- No debts or payments in what the clerk gets
    v_out := v_out || coalesce('3 pack-hidden-words=' || (v_j::text ~* '"(paid|balance|payment_method|payments|notes|reason|stock|amount_paid)"[ ]*:') || ' (want false); ', '<<STEP 3 HAD A NULL>>; ');

    -- 2. A second pack does not hand out more numbers
    v_j2 := public.clerk_offline_pack();
    v_out := v_out || coalesce('4 repack-numbers=' || jsonb_array_length(v_j2->'numbers') || ' (want 30); ', '<<STEP 4 HAD A NULL>>; ');

    -- 3. Sync: n1 valid counter invoice, n2 voided, n3 skipped, n4 with a made-up price
    v_batch := gen_random_uuid();
    v_j := public.clerk_offline_sync(jsonb_build_object(
        'batch_id', v_batch, 'device_label', 'Old desktop',
        'invoices', jsonb_build_array(
            jsonb_build_object('number', n1, 'customer_name', 'Walk-in Customer', 'printed_at', now(), 'print_count', 1,
                'discount_percent', 10, 'discount_reason', 'Regular customer',
                'lines', jsonb_build_array(jsonb_build_object('book_id', b1, 'quantity', 3, 'unit_price', 1000),
                                          jsonb_build_object('book_id', b2, 'quantity', 2, 'unit_price', 1500))),
            jsonb_build_object('number', n2, 'voided', true, 'void_reason', 'Printed wrong customer'),
            jsonb_build_object('number', n4, 'customer_name', 'Cheap Customer', 'printed_at', now(), 'print_count', 1,
                'discount_percent', 40,
                'lines', jsonb_build_array(jsonb_build_object('book_id', b1, 'quantity', 5, 'unit_price', 10)))
        ),
        'prints', jsonb_build_array(jsonb_build_object('receipt_id', rc1, 'count', 2, 'last_printed_at', now()))));
    v_out := v_out || coalesce('5 sync invoices=' || (v_j->>'invoices') || ' cancelled=' || (v_j->>'cancelled')
        || ' prints=' || (v_j->>'prints') || ' flagged=' || (v_j->>'flagged') || ' missing=' || (v_j->>'missing')
        || ' rejected=' || jsonb_array_length(v_j->'rejected') || ' (want 2,1,2,1,1,0); ', '<<STEP 5 HAD A NULL>>; ');

    -- Admin reads what was saved
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    SELECT total INTO r FROM public.offline_invoices WHERE number = n1;
    v_out := v_out || coalesce('6 n1 subtotal/discount/total=' || (SELECT subtotal || '/' || discount_amount || '/' || total
        FROM public.offline_invoices WHERE number = n1) || ' (want 6000.00/600.00/5400.00); ', '<<STEP 6 HAD A NULL>>; ');
    v_out := v_out || coalesce('7 n3-status=' || (SELECT status FROM public.offline_invoices WHERE number = n3)
        || ' n4-flags=' || (SELECT array_to_string(flags, ',') FROM public.offline_invoices WHERE number = n4)
        || ' (want price_not_from_pack,discount_over_limit,discount_without_reason); n1-flags=['
        || (SELECT array_to_string(flags, ',') FROM public.offline_invoices WHERE number = n1) || '] (want empty); '
        || 'n4 total=' || (SELECT total FROM public.offline_invoices WHERE number = n4) || ' (want 30.00); ', '<<STEP 7 HAD A NULL>>; ');
    v_out := v_out || coalesce('8 lines-title-from-server=' || (SELECT count(*) FROM public.offline_invoice_lines l
        JOIN public.books b ON b.id = l.book_id WHERE l.invoice_number = n1 AND l.title = b.title) || ' (want 2); ', '<<STEP 8 HAD A NULL>>; ');
    v_out := v_out || coalesce('9 office-prints-recorded=' || (SELECT count(*) FROM public.invoice_prints WHERE receipt_id = rc1) || ' (want 2); ', '<<STEP 9 HAD A NULL>>; ');

    -- 4. Same batch sent again does nothing
    PERFORM set_config('request.jwt.claims', cl_clerk, true);
    v_j := public.clerk_offline_sync(jsonb_build_object('batch_id', v_batch, 'invoices', '[]'::jsonb));
    v_out := v_out || coalesce('10 repeat-batch=' || coalesce(v_j->>'already_received', 'no') || '; ', '<<STEP 10 HAD A NULL>>; ');

    -- 5. Using a reported number again is refused
    v_batch2 := gen_random_uuid();
    v_j := public.clerk_offline_sync(jsonb_build_object('batch_id', v_batch2, 'invoices', jsonb_build_array(
        jsonb_build_object('number', n1, 'customer_name', 'Again', 'lines',
            jsonb_build_array(jsonb_build_object('book_id', b1, 'quantity', 1, 'unit_price', 1000))))));
    v_out := v_out || coalesce('11 reuse=' || coalesce(v_j->'rejected'->0->>'reason', 'ALLOWED!') || '; ', '<<STEP 11 HAD A NULL>>; ');

    -- 6. Someone else's number, an unknown number, and bad data
    PERFORM set_config('request.jwt.claims', cl_clerk2, true);
    v_j2 := public.clerk_offline_pack();
    PERFORM set_config('request.jwt.claims', cl_clerk, true);
    v_j := public.clerk_offline_sync(jsonb_build_object('batch_id', gen_random_uuid(), 'invoices', jsonb_build_array(
        jsonb_build_object('number', v_j2->'numbers'->>0, 'customer_name', 'Steal', 'lines',
            jsonb_build_array(jsonb_build_object('book_id', b1, 'quantity', 1, 'unit_price', 1000))),
        jsonb_build_object('number', 'MEBP-CI-00000000-0000000000000000', 'customer_name', 'Fake', 'lines',
            jsonb_build_array(jsonb_build_object('book_id', b1, 'quantity', 1, 'unit_price', 1000))),
        jsonb_build_object('number', n5, 'customer_name', 'X', 'lines',
            jsonb_build_array(jsonb_build_object('book_id', b1, 'quantity', 0, 'unit_price', 1000))),
        jsonb_build_object('number', n5, 'customer_name', 'Good Name', 'lines',
            jsonb_build_array(jsonb_build_object('book_id', b1, 'quantity', 1, 'unit_price', 0.001))),
        jsonb_build_object('number', n5, 'customer_name', 'Good Name', 'lines',
            jsonb_build_array(jsonb_build_object('book_id', 999999999, 'quantity', 1, 'unit_price', 1000))),
        jsonb_build_object('number', n5, 'customer_name', 'Good Name'),
        jsonb_build_object('number', n5, 'customer_name', 'Good Name', 'discount_percent', 150, 'lines',
            jsonb_build_array(jsonb_build_object('book_id', b1, 'quantity', 1, 'unit_price', 1000)))
    )));
    v_out := v_out || coalesce('12 bad-rejected=' || jsonb_array_length(v_j->'rejected') || ' accepted=' || (v_j->>'invoices') || ' (want 7,0); ', '<<STEP 12 HAD A NULL>>; ');
    PERFORM set_config('request.jwt.claims', cl_admin, true);  -- the clerk can not read the table, so look as admin
    v_out := v_out || coalesce('13 n5-still-open=' || (SELECT status FROM public.offline_invoices WHERE number = n5) || '; ', '<<STEP 13 HAD A NULL>>; ');
    PERFORM set_config('request.jwt.claims', cl_clerk, true);

    -- 7. Missing numbers stop new numbers until the admin decides
    v_j := public.clerk_offline_pack();
    v_out := v_out || coalesce('14 blocked=' || coalesce(left(v_j->>'blocked_reason', 30), 'NOT BLOCKED') || '; ', '<<STEP 14 HAD A NULL>>; ');
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    v_out := v_out || coalesce('15 note-needed=' || public.t_try(format('SELECT public.admin_review_offline_invoice(%L, %L, %L)', n3, 'accepted', '')) || '; ', '<<STEP 15 HAD A NULL>>; ');
    PERFORM public.admin_review_offline_invoice(n3, 'accepted', 'Checked with clerk, never printed');
    v_out := v_out || coalesce('16 twice=' || public.t_try(format('SELECT public.admin_review_offline_invoice(%L, %L, %L)', n3, 'accepted', 'again ok')) || '; ', '<<STEP 16 HAD A NULL>>; ');
    PERFORM set_config('request.jwt.claims', cl_clerk, true);
    v_j := public.clerk_offline_pack();
    v_out := v_out || coalesce('17 unblocked=' || coalesce(v_j->>'blocked_reason', 'none') || '; ', '<<STEP 17 HAD A NULL>>; ');

    -- 8. Records can not be changed
    v_out := v_out || coalesce('18 clerk-write=' || public.t_try(format('UPDATE public.offline_invoices SET total = 1 WHERE number = %L', n1)) || '; ', '<<STEP 18 HAD A NULL>>; ');
    v_out := v_out || coalesce('19 clerk-read(ALLOWED with rows=0 is correct)=' || public.t_try('SELECT count(*) FROM public.offline_invoices') || ' rows='
        || (SELECT count(*) FROM public.offline_invoices) || ' (want 0 rows); ', '<<STEP 19 HAD A NULL>>; ');
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    v_out := v_out || coalesce('20 admin-sees=' || (SELECT count(*) FROM public.offline_invoices WHERE clerk_id = v_clerk) || '; ', '<<STEP 20 HAD A NULL>>; ');
    v_out := v_out || coalesce('21 admin-edit-total=' || public.t_try(format('UPDATE public.offline_invoices SET total = 1 WHERE number = %L', n1)) || '; ', '<<STEP 21 HAD A NULL>>; ');
    v_out := v_out || coalesce('22 delete=' || public.t_try(format('DELETE FROM public.offline_invoices WHERE number = %L', n1)) || '; ', '<<STEP 22 HAD A NULL>>; ');
    v_out := v_out || coalesce('23 line-edit=' || public.t_try(format('UPDATE public.offline_invoice_lines SET quantity = 9 WHERE invoice_number = %L', n1)) || '; ', '<<STEP 23 HAD A NULL>>; ');

    -- 9. Other roles and visitors
    PERFORM set_config('request.jwt.claims', cl_staff, true);
    v_out := v_out || coalesce('24 staff-pack=' || public.t_try('SELECT public.clerk_offline_pack()') || '; ', '<<STEP 24 HAD A NULL>>; ');
    v_out := v_out || coalesce('25 staff-sees=' || (SELECT count(*) FROM public.offline_invoices) || '; ', '<<STEP 25 HAD A NULL>>; ');
    PERFORM set_config('request.jwt.claims', cl_agent, true);
    v_out := v_out || coalesce('26 agent-sync=' || public.t_try('SELECT public.clerk_offline_sync(''{}''::jsonb)') || '; ', '<<STEP 26 HAD A NULL>>; ');
    PERFORM set_config('request.jwt.claims', cl_clerk, true);
    v_out := v_out || coalesce('27 clerk-review=' || public.t_try(format('SELECT public.admin_review_offline_invoice(%L, %L, %L)', n4, 'accepted', 'nope ok')) || '; ', '<<STEP 27 HAD A NULL>>; ');
    EXECUTE 'RESET ROLE';
    EXECUTE 'SET LOCAL ROLE anon';
    v_out := v_out || coalesce('28 anon-pack=' || public.t_try('SELECT public.clerk_offline_pack()') || '; ', '<<STEP 28 HAD A NULL>>; ');
    EXECUTE 'RESET ROLE';

    -- 10. Size limits
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', cl_clerk, true);
    v_out := v_out || coalesce('29 not-object=' || public.t_try('SELECT public.clerk_offline_sync(''[]''::jsonb)') || '; ', '<<STEP 29 HAD A NULL>>; ');
    v_out := v_out || coalesce('30 no-batch=' || public.t_try('SELECT public.clerk_offline_sync(''{"invoices":[]}''::jsonb)') || '; ', '<<STEP 30 HAD A NULL>>; ');
    v_out := v_out || coalesce('31 too-many=' || public.t_try(format('SELECT public.clerk_offline_sync(%L::jsonb)',
        (SELECT jsonb_build_object('batch_id', gen_random_uuid(),
            'invoices', jsonb_agg(jsonb_build_object('number', 'x' || g))) FROM generate_series(1, 101) g)::text)) || '; ', '<<STEP 31 HAD A NULL>>; ');

    RAISE EXCEPTION 'TEST_RESULT: %', v_out;
END
$test$;
