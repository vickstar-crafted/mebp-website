-- =====================================================================
-- SIMULATION 1 of 2: every way a STAFF member can buy books, and how the
-- office processes it, step by step.
--
-- It uses your real admin and staff accounts and your real books, but
-- everything it does is rolled back at the end (it finishes with an error
-- on purpose). The red message IS the report: copy all of it and send it.
-- Nothing stays in your database. Safe to run any number of times.
--
-- Run it in the Supabase SQL editor: New query, paste, Run.
-- =====================================================================
DO $sim$
DECLARE
    v_admin uuid; v_staff uuid; v_agent uuid;
    cl_admin text; cl_staff text; cl_agent text;
    b1 bigint; b2 bigint; b3 bigint; b4 bigint;
    n1 text; n2 text; n3 text;
    v_pct numeric;
    v_out text := '';
    v_t text; v_n numeric; v_i integer; v_tbl text;
    v_total numeric; v_p1 numeric; v_p2 numeric;
    r record; q record;
    so uuid; so2 uuid; rc uuid; rc2 uuid; c uuid; c2 uuid; c3 uuid; pid uuid;
    v_l bigint; v_lines jsonb; v_before text;
BEGIN
    SELECT id INTO v_admin FROM public.profiles WHERE role = 'admin' AND is_active LIMIT 1;
    SELECT id INTO v_staff FROM public.profiles WHERE role = 'staff' AND is_active AND invitation_status = 'accepted' LIMIT 1;
    SELECT id INTO v_agent FROM public.profiles WHERE role = 'agent' AND is_active AND invitation_status = 'accepted' LIMIT 1;
    IF v_admin IS NULL OR v_staff IS NULL THEN
        RAISE EXCEPTION 'SIM_STAFF: needs one active admin and one accepted staff account.';
    END IF;

    SELECT id, left(title, 28) INTO b1, n1 FROM public.books WHERE in_stock IS DISTINCT FROM false ORDER BY id LIMIT 1 OFFSET 0;
    SELECT id, left(title, 28) INTO b2, n2 FROM public.books WHERE in_stock IS DISTINCT FROM false ORDER BY id LIMIT 1 OFFSET 1;
    SELECT id, left(title, 28) INTO b3, n3 FROM public.books WHERE in_stock IS DISTINCT FROM false ORDER BY id LIMIT 1 OFFSET 2;
    SELECT id INTO b4 FROM public.books WHERE in_stock IS DISTINCT FROM false ORDER BY id LIMIT 1 OFFSET 3;

    v_pct := public.resolve_discount_percent(v_staff, 'staff');
    cl_admin := json_build_object('sub', v_admin, 'role', 'authenticated')::text;
    cl_staff := json_build_object('sub', v_staff, 'role', 'authenticated')::text;
    cl_agent := json_build_object('sub', v_agent, 'role', 'authenticated')::text;

    -- Temporary helpers (removed by the rollback at the end)
    EXECUTE $f$CREATE FUNCTION public.sim_try(p_sql text) RETURNS text
        LANGUAGE plpgsql SET search_path TO '' AS $x$
        BEGIN EXECUTE p_sql; RETURN 'ok';
        EXCEPTION WHEN OTHERS THEN RETURN 'BLOCKED: ' || left(SQLERRM, 75); END $x$ $f$;
    EXECUTE $f$CREATE FUNCTION public.sim_order(p_id uuid) RETURNS text
        LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $x$
        SELECT o.status
            || ', billed ' || coalesce((SELECT sum(r.total) FROM public.receipts r WHERE r.sales_order_id = o.id AND r.status = 'issued'), 0)
            || ', paid ' || coalesce((SELECT sum(p.amount) FROM public.payments p JOIN public.receipts r ON r.id = p.receipt_id
                                       WHERE r.sales_order_id = o.id AND r.status = 'issued' AND p.reversed_at IS NULL), 0)
        FROM public.sales_orders o WHERE o.id = p_id $x$ $f$;
    EXECUTE $f$CREATE FUNCTION public.sim_stock(p_book bigint) RETURNS text
        LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $x$
        SELECT coalesce((SELECT s.quantity::text FROM public.book_stock s WHERE s.book_id = p_book), 'not counted') $x$ $f$;
    EXECUTE $f$CREATE FUNCTION public.sim_lines(p_id uuid) RETURNS text
        LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $x$
        SELECT count(*) || ' line(s), ' || coalesce(sum(i.quantity), 0) || ' copies'
        FROM public.sales_order_items i WHERE i.order_id = p_id $x$ $f$;
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.sim_try(text), public.sim_order(uuid), public.sim_stock(bigint), public.sim_lines(uuid) TO authenticated';

    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', cl_admin, true);

    -- Setup: prices and counted stock for three books, one book out of stock
    FOR q IN SELECT unnest(ARRAY[
        format('SELECT public.admin_set_book_price(%s, 1000, %L)', b1, 'sim'),
        format('SELECT public.admin_set_book_price(%s, 2500, %L)', b2, 'sim'),
        format('SELECT public.admin_set_book_price(%s, 500, %L)', b3, 'sim'),
        format('SELECT public.admin_set_stock(%s, 100, %L, NULL)', b1, 'count'),
        format('SELECT public.admin_set_stock(%s, 10, %L, NULL)', b2, 'count'),
        format('SELECT public.admin_set_stock(%s, 5, %L, NULL)', b3, 'count'),
        format('SELECT public.admin_set_book_availability(%s, false)', b4)
    ]) AS s LOOP
        v_t := public.sim_try(q.s);
        IF v_t <> 'ok' THEN v_out := v_out || 'SETUP PROBLEM: ' || v_t || E'\n'; END IF;
    END LOOP;

    v_out := v_out || format(E'STAFF SIMULATION. Staff discount in force: %s%%.\nBook A = %s (price 1000, stock 100). Book B = %s (price 2500, stock 10). Book C = %s (price 500, stock 5). One more book is set out of stock.\n',
                             v_pct, n1, n2, n3);

    -- ------------------------------------------------------------ S1
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Staff School Cash', '08011110001', 'Ikeja, Lagos', 'sim',
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 10)));
        so := r.id;
        v_out := v_out || E'\nS1 SIMPLE PURCHASE, PAID IN FULL IN CASH (10 x Book A)\n';
        v_out := v_out || format(E' 1 Staff sends the order -> %s\n', public.sim_order(so));
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        v_out := v_out || format(E' 2 Admin tries a receipt before approving -> %s\n',
            public.sim_try(format('SELECT public.admin_create_receipt_draft(%L,%L)', 'team', so::text)));
        PERFORM public.admin_approve_sales_order(so);
        v_before := public.sim_stock(b1);
        rc := public.admin_create_receipt_draft('team', so::text);
        SELECT total, discount_percent INTO r FROM public.receipts WHERE id = rc;
        v_t := public.admin_issue_receipt(rc);
        v_out := v_out || format(E' 3 Admin approves, makes and issues the receipt: total %s after %s%% discount. Stock of A %s -> %s. Order: %s\n',
            r.total, r.discount_percent, v_before, public.sim_stock(b1), public.sim_order(so));
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        c := public.staff_log_collection(so, r.total, 'cash', NULL, 'collected in full', NULL);
        v_out := v_out || format(E' 4 Staff collects %s cash at the school and logs it -> order still: %s\n', r.total, public.sim_order(so));
        v_out := v_out || format(E' 5 Staff tries to confirm their own payment -> %s\n',
            public.sim_try(format('SELECT public.admin_confirm_collection(%L,%L)', c, rc)));
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_confirm_collection(c, rc);
        v_out := v_out || format(E' 6 Admin confirms the money arrived -> %s\n', public.sim_order(so));
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        v_out := v_out || format(E' 7 Staff tries to log more money on the finished order -> %s\n',
            public.sim_try(format('SELECT public.staff_log_collection(%L,100,%L,NULL,NULL,NULL)', so, 'cash')));
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'S1 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ S2
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Staff School Multi', '08011110002', 'Abuja', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 5),
                              jsonb_build_object('id', b2, 'quantity', 2),
                              jsonb_build_object('id', b1, 'quantity', 3)));
        so := r.id;
        v_out := v_out || E'\nS2 SEVERAL BOOKS ON ONE ORDER (A x5, B x2, then A x3 again)\n';
        v_out := v_out || format(E' 1 Staff sends it. Book A listed twice is merged -> %s\n', public.sim_lines(so));
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        rc := public.admin_create_receipt_draft('team', so::text);
        SELECT total, discount_percent INTO r FROM public.receipts WHERE id = rc;
        v_out := v_out || format(E' 2 Admin approves and opens a receipt: 8 x 1000 + 2 x 2500 = 13000 less %s%% -> draft total %s\n', r.discount_percent, r.total);
        PERFORM public.admin_discard_receipt_draft(rc);
        v_out := v_out || E' 3 Admin discards the draft (nothing was supplied yet)\n';
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'S2 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ S3
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        v_out := v_out || E'\nS3 ORDERS THE SYSTEM SHOULD REFUSE\n';
        FOR q IN SELECT * FROM (VALUES
            ('A book that is out of stock', 'SIM Check', jsonb_build_array(jsonb_build_object('id', b4, 'quantity', 1))),
            ('An empty order', 'SIM Check', '[]'::jsonb),
            ('Quantity zero', 'SIM Check', jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 0))),
            ('Quantity 100,001', 'SIM Check', jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 100001))),
            ('A book that does not exist', 'SIM Check', jsonb_build_array(jsonb_build_object('id', 999999999, 'quantity', 1))),
            ('School name too short', 'A', jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 1)))
        ) AS t(lbl, school, items) LOOP
            v_out := v_out || format(E' - %s -> %s\n', q.lbl,
                public.sim_try(format('SELECT public.create_sales_order(%L,%L,%L,NULL,%L::jsonb)', q.school, '08000000000', 'Lagos', q.items::text)));
        END LOOP;
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'S3 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ S4
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Staff School Rejected', '08011110003', 'Ibadan', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 1)));
        so := r.id;
        v_out := v_out || E'\nS4 ADMIN DOES NOT APPROVE AN ORDER\n';
        v_out := v_out || format(E' 1 Staff sends the order -> %s\n', public.sim_order(so));
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        v_out := v_out || format(E' 2 Admin rejects without a reason -> %s\n',
            public.sim_try(format('SELECT public.admin_reject_sales_order(%L,%L)', so, 'x')));
        PERFORM public.admin_reject_sales_order(so, 'Quantity looks wrong, please check');
        v_out := v_out || format(E' 3 Admin rejects with a reason -> %s\n', public.sim_order(so));
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        SELECT coalesce(rejection_reason, 'none') INTO v_t FROM public.sales_orders WHERE id = so;
        v_out := v_out || format(E' 4 Staff opens the order and reads the reason: "%s"\n', v_t);
        v_out := v_out || format(E' 5 Staff tries to log money on it -> %s\n',
            public.sim_try(format('SELECT public.staff_log_collection(%L,100,%L,NULL,NULL,NULL)', so, 'cash')));
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        v_out := v_out || format(E' 6 Admin tries a receipt for it -> %s\n',
            public.sim_try(format('SELECT public.admin_create_receipt_draft(%L,%L)', 'team', so::text)));
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'S4 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ S5
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Staff School Partial', '08011110004', 'Kano', NULL,
            jsonb_build_array(jsonb_build_object('id', b2, 'quantity', 10)));
        so := r.id;
        v_out := v_out || E'\nS5 SUPPLIED IN TWO DELIVERIES (10 x Book B, 4 now and 6 later)\n';
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        rc := public.admin_create_receipt_draft('team', so::text);
        SELECT id INTO v_l FROM public.receipt_lines WHERE receipt_id = rc LIMIT 1;
        PERFORM public.admin_update_receipt_draft(rc, v_pct, NULL, NULL,
            jsonb_build_array(jsonb_build_object('line_id', v_l, 'quantity_supplied', 4, 'unit_price', 2500)));
        v_before := public.sim_stock(b2);
        v_t := public.admin_issue_receipt(rc);
        SELECT total INTO v_total FROM public.receipts WHERE id = rc;
        v_out := v_out || format(E' 1 Admin supplies 4 now and issues receipt 1 (total %s). Stock of B %s -> %s. Order: %s\n',
            v_total, v_before, public.sim_stock(b2), public.sim_order(so));
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        c := public.staff_log_collection(so, v_total, 'bank_transfer', 'SIM-TRF-501', 'receipt 1', NULL);
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_confirm_collection(c, rc);
        v_out := v_out || format(E' 2 Staff logs a transfer for receipt 1, admin confirms -> %s (not complete: 6 copies still to supply)\n', public.sim_order(so));
        rc2 := public.admin_create_receipt_draft('team', so::text);
        SELECT quantity_remaining INTO v_i FROM public.receipt_lines WHERE receipt_id = rc2 LIMIT 1;
        v_before := public.sim_stock(b2);
        v_t := public.admin_issue_receipt(rc2);
        SELECT total INTO v_p2 FROM public.receipts WHERE id = rc2;
        SELECT in_stock::text INTO v_t FROM public.books WHERE id = b2;
        v_out := v_out || format(E' 3 Second receipt offers the remaining %s copies; admin issues it (total %s). Stock of B %s -> %s, book marked in stock: %s. Order: %s\n',
            v_i, v_p2, v_before, public.sim_stock(b2), v_t, public.sim_order(so));
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        c2 := public.staff_log_collection(so, v_p2, 'cheque', 'SIM-CHQ-501', 'receipt 2', NULL);
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_confirm_collection(c2, rc2);
        v_out := v_out || format(E' 4 Staff logs a cheque for receipt 2, admin confirms -> %s\n', public.sim_order(so));
        v_out := v_out || format(E' 5 Admin tries a third receipt -> %s\n',
            public.sim_try(format('SELECT public.admin_create_receipt_draft(%L,%L)', 'team', so::text)));
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'S5 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ S6
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Staff School Shortage', '08011110005', 'Enugu', NULL,
            jsonb_build_array(jsonb_build_object('id', b3, 'quantity', 8)));
        so := r.id;
        v_out := v_out || E'\nS6 ORDER FOR MORE COPIES THAN WE HAVE COUNTED (8 x Book C, stock is 5)\n';
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        rc := public.admin_create_receipt_draft('team', so::text);
        v_before := public.sim_stock(b3);
        v_t := public.admin_issue_receipt(rc);
        SELECT in_stock::text INTO v_t FROM public.books WHERE id = b3;
        v_out := v_out || format(E' 1 Admin supplies all 8 anyway -> %s. Stock of C %s -> %s, book marked in stock: %s\n',
            public.sim_order(so), v_before, public.sim_stock(b3), v_t);
        v_out := v_out || E' NOTE: the system let 8 be supplied from 5 counted. It does not stop over-supply; stock simply floors at 0.\n';
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'S6 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ S7
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Staff School Credit', '08011110006', 'Port Harcourt', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 20)));
        so := r.id;
        v_out := v_out || E'\nS7 BUYING ON CREDIT AND PAYING IN PARTS (20 x Book A)\n';
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        rc := public.admin_create_receipt_draft('team', so::text);
        v_t := public.admin_issue_receipt(rc);
        SELECT total INTO v_total FROM public.receipts WHERE id = rc;
        PERFORM public.admin_set_receipt_due_date(rc, current_date + 14);
        SELECT * INTO r FROM public.admin_debtors() WHERE debtor_name = 'SIM Staff School Credit';
        v_out := v_out || format(E' 1 Receipt issued, total %s, nothing paid. Admin sets a due date in 14 days. "Who Owes Us" shows: owes %s, due %s, late amount %s\n',
            v_total, r.balance_owed, r.next_due_date, r.overdue_amount);
        v_p1 := round(v_total * 0.4, 2);
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        c := public.staff_log_collection(so, v_p1, 'cheque', 'SIM-CHQ-1001', 'first cheque', NULL);
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_reject_collection(c, 'Cheque bounced at the bank');
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        SELECT status, reject_reason INTO r FROM public.payment_collections WHERE id = c;
        v_out := v_out || format(E' 2 Staff logs a cheque of %s; the bank bounces it, admin rejects it. Staff sees: %s - "%s"\n', v_p1, r.status, r.reject_reason);
        c2 := public.staff_log_collection(so, v_total * 5, 'bank_transfer', 'SIM-TRF-OVER', 'typed too much', NULL);
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        v_out := v_out || format(E' 3 Staff logs %s, far more than is owed. Admin tries to confirm it -> %s\n', v_total * 5,
            public.sim_try(format('SELECT public.admin_confirm_collection(%L,%L)', c2, rc)));
        PERFORM public.admin_reject_collection(c2, 'Amount was wrong');
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        c3 := public.staff_log_collection(so, v_p1, 'cheque', 'SIM-CHQ-1002', 'replacement cheque', NULL);
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_confirm_collection(c3, rc);
        SELECT * INTO r FROM public.admin_debtors() WHERE debtor_name = 'SIM Staff School Credit';
        v_out := v_out || format(E' 4 Replacement cheque of %s confirmed -> %s. Debtors list now: owes %s\n', v_p1, public.sim_order(so), r.balance_owed);
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        c := public.staff_log_collection(so, v_total - v_p1, 'cash', NULL, 'balance', NULL);
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_confirm_collection(c, rc);
        SELECT * INTO r FROM public.admin_debtors() WHERE debtor_name = 'SIM Staff School Credit';
        v_out := v_out || format(E' 5 Staff logs the balance in cash, admin confirms -> %s. On the debtors list: %s\n', public.sim_order(so),
            CASE WHEN r.debtor_name IS NULL THEN 'no longer listed' ELSE 'still owes ' || r.balance_owed END);
        SELECT payment_id INTO pid FROM public.payment_collections WHERE id = c;
        PERFORM public.admin_reverse_payment(pid, 'Counted the cash wrongly');
        SELECT * INTO r FROM public.admin_debtors() WHERE debtor_name = 'SIM Staff School Credit';
        v_out := v_out || format(E' 6 Admin finds the cash was miscounted and reverses that payment -> %s. Debtors list: owes %s again\n', public.sim_order(so), r.balance_owed);
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'S7 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ S8
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Staff School Mistake', '08011110007', 'Jos', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 2)));
        so := r.id;
        v_out := v_out || E'\nS8 THE OFFICE MAKES A MISTAKE (2 x Book A)\n';
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        rc := public.admin_create_receipt_draft('team', so::text);
        v_before := public.sim_stock(b1);
        v_t := public.admin_issue_receipt(rc);
        v_out := v_out || format(E' 1 Receipt issued. Stock of A %s -> %s. Order: %s\n', v_before, public.sim_stock(b1), public.sim_order(so));
        PERFORM public.admin_void_receipt(rc, 'Issued by mistake');
        v_out := v_out || format(E' 2 Admin voids it with a reason. Stock of A back to %s. Order: %s\n', public.sim_stock(b1), public.sim_order(so));
        rc := public.admin_create_receipt_draft('team', so::text);
        v_t := public.admin_issue_receipt(rc);
        SELECT total INTO v_total FROM public.receipts WHERE id = rc;
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        c := public.staff_log_collection(so, v_total, 'cash', NULL, NULL, NULL);
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_confirm_collection(c, rc);
        v_out := v_out || format(E' 3 A new receipt is issued and paid -> %s\n', public.sim_order(so));
        v_out := v_out || format(E' 4 Admin tries to void a receipt that has a payment -> %s\n',
            public.sim_try(format('SELECT public.admin_void_receipt(%L,%L)', rc, 'try')));
        SELECT payment_id INTO pid FROM public.payment_collections WHERE id = c;
        PERFORM public.admin_reverse_payment(pid, 'Wrong receipt');
        PERFORM public.admin_void_receipt(rc, 'Wrong receipt');
        v_out := v_out || format(E' 5 Admin reverses the payment, then voids -> %s. Stock of A %s\n', public.sim_order(so), public.sim_stock(b1));
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'S8 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ S9
    BEGIN
        v_out := v_out || E'\nS9 DISCOUNT CONTROL\n';
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_set_discount_override(v_staff, 30, 'sim: special deal for this person');
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Staff School Discount', '08011110008', 'Benin', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 10)));
        so := r.id;
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        rc := public.admin_create_receipt_draft('team', so::text);
        SELECT default_discount_percent, total INTO r FROM public.receipts WHERE id = rc;
        v_out := v_out || format(E' 1 Admin gives this staff member a personal 30%% rate. New receipt starts at %s%% -> total %s (normal rate is %s%%)\n',
            r.default_discount_percent, r.total, v_pct);
        SELECT jsonb_agg(jsonb_build_object('line_id', id, 'quantity_supplied', quantity_supplied, 'unit_price', unit_price))
        INTO v_lines FROM public.receipt_lines WHERE receipt_id = rc;
        v_out := v_out || format(E' 2 Admin changes this one receipt to 40%% without a reason -> %s\n',
            public.sim_try(format('SELECT public.admin_update_receipt_draft(%L,40,NULL,NULL,%L::jsonb)', rc, v_lines::text)));
        v_out := v_out || format(E' 3 Same change with a reason -> %s\n',
            public.sim_try(format('SELECT public.admin_update_receipt_draft(%L,40,%L,NULL,%L::jsonb)', rc, 'Bulk deal agreed with the owner', v_lines::text)));
        SELECT total, discount_percent INTO r FROM public.receipts WHERE id = rc;
        v_out := v_out || format(E' 4 The receipt now shows %s%% -> total %s\n', r.discount_percent, r.total);
        PERFORM public.admin_set_discount_override(v_staff, NULL, NULL);
        PERFORM public.admin_discard_receipt_draft(rc);
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'S9 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ S10
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Staff School Manual', '08011110009', 'Calabar', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 4)));
        so := r.id;
        v_out := v_out || E'\nS10 ADMIN CHANGES THE STATUS BY HAND (the status box on the order page)\n';
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        rc := public.admin_create_receipt_draft('team', so::text);
        v_t := public.admin_issue_receipt(rc);
        v_out := v_out || format(E' 1 Issued, nothing paid -> %s\n', public.sim_order(so));
        v_t := public.sim_try(format('UPDATE public.sales_orders SET status=%L WHERE id=%L', 'Completed', so));
        v_out := v_out || format(E' 2 Admin picks Completed by hand: %s -> %s\n', v_t, public.sim_order(so));
        v_t := public.sim_try(format('UPDATE public.sales_orders SET status=%L WHERE id=%L', 'Cancelled', so));
        SELECT * INTO r FROM public.admin_debtors() WHERE debtor_name = 'SIM Staff School Manual';
        v_out := v_out || format(E' 3 Admin picks Cancelled by hand: %s -> %s. Debtors list: %s\n', v_t, public.sim_order(so),
            CASE WHEN r.debtor_name IS NULL THEN 'not listed' ELSE 'still owes ' || r.balance_owed END);
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'S10 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ S11
    BEGIN
        v_out := v_out || E'\nS11 WHAT A STAFF MEMBER CAN AND CANNOT SEE OR DO\n';
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        FOREACH v_tbl IN ARRAY ARRAY['receipts', 'receipt_lines', 'payments', 'book_prices', 'discount_rules', 'audit_logs', 'book_stock'] LOOP
            BEGIN
                EXECUTE format('SELECT count(*) FROM public.%I', v_tbl) INTO v_i;
                v_t := v_i || ' rows visible';
            EXCEPTION WHEN OTHERS THEN v_t := 'no access';
            END;
            v_out := v_out || format(E' - Table %s: %s\n', v_tbl, v_t);
        END LOOP;
        SELECT count(*) INTO v_i FROM public.sales_orders WHERE created_by = v_staff;
        v_out := v_out || format(E' - Own orders visible: %s\n', v_i);
        IF v_agent IS NOT NULL THEN
            PERFORM set_config('request.jwt.claims', cl_agent, true);
            SELECT count(*) INTO v_i FROM public.sales_orders WHERE created_by = v_staff;
            v_out := v_out || format(E' - Agent looking at the staff member orders: %s visible\n', v_i);
            PERFORM set_config('request.jwt.claims', cl_staff, true);
        END IF;
        FOR q IN SELECT * FROM (VALUES
            ('Approve an order', format('SELECT public.admin_approve_sales_order(%L)', so)),
            ('Change a book price', format('SELECT public.admin_set_book_price(%s, 1, %L)', b1, 'x')),
            ('Record a payment', format('SELECT public.admin_record_payment(%L, 1, %L, NULL, NULL, NULL)', rc, 'cash')),
            ('Issue a receipt', format('SELECT public.admin_issue_receipt(%L)', rc)),
            ('Open the debtors list', 'SELECT * FROM public.admin_debtors()'),
            ('Change stock', format('SELECT public.admin_set_stock(%s, 999, %L, NULL)', b1, 'count')),
            ('Create a book', format('SELECT public.admin_create_book(%L, 1, NULL, false, 1)', 'Hacked Book'))
        ) AS t(lbl, stmt) LOOP
            v_out := v_out || format(E' - Staff tries to: %s -> %s\n', q.lbl, public.sim_try(q.stmt));
        END LOOP;
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'S11 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ S12
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Staff School Checks', '08011110010', 'Owerri', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 3)));
        so := r.id;
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        v_out := v_out || E'\nS12 CHECKS WHEN STAFF LOG COLLECTED MONEY\n';
        FOR q IN SELECT * FROM (VALUES
            ('POS (staff may only use cash, transfer or cheque)', '500', 'pos', 'POS-1', NULL),
            ('Transfer without a reference', '500', 'bank_transfer', NULL, NULL),
            ('Cheque without a number', '500', 'cheque', NULL, NULL),
            ('Amount zero', '0', 'cash', NULL, NULL),
            ('Amount with 3 decimals', '10.123', 'cash', NULL, NULL),
            ('Collected date in the future', '500', 'cash', NULL, (now() + interval '3 days')::text),
            ('Amount above 1 billion', '2000000000', 'cash', NULL, NULL)
        ) AS t(lbl, amt, mth, ref, dt) LOOP
            v_out := v_out || format(E' - %s -> %s\n', q.lbl,
                public.sim_try(format('SELECT public.staff_log_collection(%L,%s,%L,%L,NULL,%L)', so, q.amt, q.mth, q.ref, q.dt)));
        END LOOP;
        PERFORM public.staff_log_collection(so, 500, 'bank_transfer', 'SIM-DUP-1', NULL, NULL);
        v_out := v_out || format(E' - A transfer reference logged once (SIM-DUP-1) -> ok\n - Same reference again, in lower case -> %s\n',
            public.sim_try(format('SELECT public.staff_log_collection(%L,500,%L,%L,NULL,NULL)', so, 'bank_transfer', 'sim-dup-1')));
        SELECT * INTO r FROM public.create_sales_order('SIM Staff School Checks 2', '08011110011', 'Owerri', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 1)));
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(r.id);
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        v_out := v_out || format(E' - Same reference reused on a different order -> %s\n',
            public.sim_try(format('SELECT public.staff_log_collection(%L,500,%L,%L,NULL,NULL)', r.id, 'bank_transfer', 'SIM-DUP-1')));
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'S12 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ S13 (last: it uses up the hourly allowance)
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Staff School Cap', '08011110012', 'Sokoto', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 1)));
        so := r.id;
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        PERFORM set_config('request.jwt.claims', cl_staff, true);
        v_i := 0;
        LOOP
            v_t := public.sim_try(format('SELECT public.staff_log_collection(%L,1,%L,NULL,NULL,NULL)', so, 'cash'));
            EXIT WHEN v_t <> 'ok' OR v_i >= 60;
            v_i := v_i + 1;
        END LOOP;
        v_out := v_out || format(E'\nS13 LIMIT ON LOGGING\n - Staff keeps logging small payments on one order: %s accepted, then -> %s\n', v_i, v_t);
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'S13 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ S14
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        v_out := v_out || E'\nS14 WHO OWES US AT THE END OF THIS SIMULATION\n';
        FOR q IN SELECT debtor_name, balance_owed, next_due_date, overdue_amount
                 FROM public.admin_debtors() WHERE debtor_name LIKE 'SIM Staff%' ORDER BY debtor_name LOOP
            v_out := v_out || format(E' - %s owes %s (next due %s, late %s)\n', q.debtor_name, q.balance_owed, coalesce(q.next_due_date::text, 'no date'), q.overdue_amount);
        END LOOP;
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'S14 CRASHED: ' || SQLERRM || E'\n';
    END;

    RAISE EXCEPTION E'SIM_STAFF_REPORT\n%\nEverything above was rolled back. Nothing was saved.', v_out;
END
$sim$;
