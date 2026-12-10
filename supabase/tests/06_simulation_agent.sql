-- =====================================================================
-- SIMULATION 2 of 2: every way an AGENT can buy books, and how the
-- office processes it, step by step.
--
-- Agents pay in person (cash, transfer or POS). They cannot log money
-- themselves: the admin records each payment on the receipt.
--
-- It uses your real admin and agent accounts and your real books, but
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
    v_t text; v_i integer; v_tbl text;
    v_total numeric; v_p1 numeric; v_p2 numeric; v_p3 numeric;
    r record; q record;
    so uuid; rc uuid; rc2 uuid; pid uuid;
    v_l bigint; v_lines jsonb; v_before text;
BEGIN
    SELECT id INTO v_admin FROM public.profiles WHERE role = 'admin' AND is_active LIMIT 1;
    SELECT id INTO v_staff FROM public.profiles WHERE role = 'staff' AND is_active AND invitation_status = 'accepted' LIMIT 1;
    SELECT id INTO v_agent FROM public.profiles WHERE role = 'agent' AND is_active AND invitation_status = 'accepted' LIMIT 1;
    IF v_admin IS NULL OR v_agent IS NULL THEN
        RAISE EXCEPTION 'SIM_AGENT: needs one active admin and one accepted agent account.';
    END IF;

    SELECT id, left(title, 28) INTO b1, n1 FROM public.books WHERE in_stock IS DISTINCT FROM false ORDER BY id LIMIT 1 OFFSET 0;
    SELECT id, left(title, 28) INTO b2, n2 FROM public.books WHERE in_stock IS DISTINCT FROM false ORDER BY id LIMIT 1 OFFSET 1;
    SELECT id, left(title, 28) INTO b3, n3 FROM public.books WHERE in_stock IS DISTINCT FROM false ORDER BY id LIMIT 1 OFFSET 2;
    SELECT id INTO b4 FROM public.books WHERE in_stock IS DISTINCT FROM false ORDER BY id LIMIT 1 OFFSET 3;

    v_pct := public.resolve_discount_percent(v_agent, 'agent');
    cl_admin := json_build_object('sub', v_admin, 'role', 'authenticated')::text;
    cl_agent := json_build_object('sub', v_agent, 'role', 'authenticated')::text;
    cl_staff := CASE WHEN v_staff IS NULL THEN cl_agent ELSE json_build_object('sub', v_staff, 'role', 'authenticated')::text END;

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

    v_out := v_out || format(E'AGENT SIMULATION. Agent discount in force: %s%%.\nBook A = %s (price 1000, stock 100). Book B = %s (price 2500, stock 10). Book C = %s (price 500, stock 5). One more book is set out of stock.\n',
                             v_pct, n1, n2, n3);

    -- ------------------------------------------------------------ A1
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_agent, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Agent School Cash', '08022220001', 'Yaba, Lagos', 'sim',
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 10)));
        so := r.id;
        v_out := v_out || E'\nA1 SIMPLE PURCHASE, PAID IN FULL IN CASH (10 x Book A)\n';
        v_out := v_out || format(E' 1 Agent sends the order -> %s\n', public.sim_order(so));
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        v_out := v_out || format(E' 2 Admin tries a receipt before approving -> %s\n',
            public.sim_try(format('SELECT public.admin_create_receipt_draft(%L,%L)', 'team', so::text)));
        PERFORM public.admin_approve_sales_order(so);
        v_before := public.sim_stock(b1);
        rc := public.admin_create_receipt_draft('team', so::text);
        SELECT total, discount_percent INTO r FROM public.receipts WHERE id = rc;
        v_t := public.admin_issue_receipt(rc);
        v_out := v_out || format(E' 3 Admin approves and issues the receipt: total %s after %s%% discount. Stock of A %s -> %s. Order: %s\n',
            r.total, r.discount_percent, v_before, public.sim_stock(b1), public.sim_order(so));
        PERFORM set_config('request.jwt.claims', cl_agent, true);
        v_out := v_out || format(E' 4 Agent tries to log a payment themselves -> %s\n',
            public.sim_try(format('SELECT public.staff_log_collection(%L,100,%L,NULL,NULL,NULL)', so, 'cash')));
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_record_payment(rc, r.total, 'cash', NULL, 'paid at the office', NULL);
        v_out := v_out || format(E' 5 Agent pays %s in cash at the office; admin records it on the receipt -> %s\n', r.total, public.sim_order(so));
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'A1 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ A2
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_agent, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Agent School Mixed', '08022220002', 'Ikorodu', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 20)));
        so := r.id;
        v_out := v_out || E'\nA2 PAYING IN SEVERAL WAYS (20 x Book A: cash, then POS, then transfer, then POS again)\n';
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        rc := public.admin_create_receipt_draft('team', so::text);
        v_t := public.admin_issue_receipt(rc);
        SELECT total INTO v_total FROM public.receipts WHERE id = rc;
        v_p1 := round(v_total * 0.2, 2); v_p2 := round(v_total * 0.3, 2); v_p3 := round(v_total * 0.3, 2);
        v_out := v_out || format(E' 1 Receipt issued, total %s\n', v_total);
        PERFORM public.admin_record_payment(rc, v_p1, 'cash', NULL, NULL, NULL);
        v_out := v_out || format(E' 2 Agent pays %s cash -> %s\n', v_p1, public.sim_order(so));
        v_out := v_out || format(E' 3 POS payment with no slip number -> %s\n',
            public.sim_try(format('SELECT public.admin_record_payment(%L,%s,%L,NULL,NULL,NULL)', rc, v_p2, 'pos')));
        PERFORM public.admin_record_payment(rc, v_p2, 'pos', 'SIM-POS-SLIP-1', NULL, NULL);
        v_out := v_out || format(E' 4 POS payment of %s with the slip number -> %s\n', v_p2, public.sim_order(so));
        v_out := v_out || format(E' 5 Bank transfer with no reference -> %s\n',
            public.sim_try(format('SELECT public.admin_record_payment(%L,%s,%L,NULL,NULL,NULL)', rc, v_p3, 'bank_transfer')));
        PERFORM public.admin_record_payment(rc, v_p3, 'bank_transfer', 'SIM-AG-TRF-1', NULL, NULL);
        v_out := v_out || format(E' 6 Bank transfer of %s with its reference -> %s\n', v_p3, public.sim_order(so));
        v_out := v_out || format(E' 7 Admin tries to record more than is still owed -> %s\n',
            public.sim_try(format('SELECT public.admin_record_payment(%L,%s,%L,NULL,NULL,NULL)', rc, v_total, 'cash')));
        PERFORM public.admin_record_payment(rc, v_total - v_p1 - v_p2 - v_p3, 'pos', 'SIM-POS-SLIP-2', 'final part', NULL);
        v_out := v_out || format(E' 8 Last part paid by POS -> %s\n', public.sim_order(so));
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'A2 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ A3
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_agent, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Agent School Multi', '08022220003', 'Abeokuta', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 5),
                              jsonb_build_object('id', b2, 'quantity', 2),
                              jsonb_build_object('id', b1, 'quantity', 3)));
        so := r.id;
        v_out := v_out || E'\nA3 SEVERAL BOOKS ON ONE ORDER, AND ORDERS THE SYSTEM SHOULD REFUSE\n';
        v_out := v_out || format(E' 1 Agent orders A x5, B x2, then A x3 again. Merged -> %s\n', public.sim_lines(so));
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
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'A3 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ A4
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_agent, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Agent School Rejected', '08022220004', 'Ogun', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 1)));
        so := r.id;
        v_out := v_out || E'\nA4 ADMIN DOES NOT APPROVE AN ORDER\n';
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_reject_sales_order(so, 'Customer not confirmed, please check');
        v_out := v_out || format(E' 1 Admin rejects with a reason -> %s\n', public.sim_order(so));
        PERFORM set_config('request.jwt.claims', cl_agent, true);
        SELECT coalesce(rejection_reason, 'none') INTO v_t FROM public.sales_orders WHERE id = so;
        v_out := v_out || format(E' 2 Agent opens the order and reads the reason: "%s"\n', v_t);
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        v_out := v_out || format(E' 3 Admin tries a receipt for it -> %s\n',
            public.sim_try(format('SELECT public.admin_create_receipt_draft(%L,%L)', 'team', so::text)));
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'A4 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ A5
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_agent, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Agent School Partial', '08022220005', 'Ado-Ekiti', NULL,
            jsonb_build_array(jsonb_build_object('id', b2, 'quantity', 10)));
        so := r.id;
        v_out := v_out || E'\nA5 SUPPLIED IN TWO DELIVERIES (10 x Book B, 4 now and 6 later)\n';
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        rc := public.admin_create_receipt_draft('team', so::text);
        SELECT id INTO v_l FROM public.receipt_lines WHERE receipt_id = rc LIMIT 1;
        PERFORM public.admin_update_receipt_draft(rc, v_pct, NULL, NULL,
            jsonb_build_array(jsonb_build_object('line_id', v_l, 'quantity_supplied', 4, 'unit_price', 2500)));
        v_before := public.sim_stock(b2);
        v_t := public.admin_issue_receipt(rc);
        SELECT total INTO v_p1 FROM public.receipts WHERE id = rc;
        v_out := v_out || format(E' 1 Admin supplies 4 now and issues receipt 1 (total %s). Stock of B %s -> %s. Order: %s\n',
            v_p1, v_before, public.sim_stock(b2), public.sim_order(so));
        PERFORM public.admin_record_payment(rc, v_p1, 'cash', NULL, 'receipt 1', NULL);
        v_out := v_out || format(E' 2 Receipt 1 paid in cash -> %s (not complete: 6 copies still to supply)\n', public.sim_order(so));
        rc2 := public.admin_create_receipt_draft('team', so::text);
        v_before := public.sim_stock(b2);
        v_t := public.admin_issue_receipt(rc2);
        SELECT total INTO v_p2 FROM public.receipts WHERE id = rc2;
        v_out := v_out || format(E' 3 Second receipt for the remaining copies issued (total %s). Stock of B %s -> %s. Order: %s\n',
            v_p2, v_before, public.sim_stock(b2), public.sim_order(so));
        PERFORM public.admin_record_payment(rc2, v_p2, 'bank_transfer', 'SIM-AG-TRF-501', 'receipt 2', NULL);
        v_out := v_out || format(E' 4 Receipt 2 paid by transfer -> %s\n', public.sim_order(so));
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'A5 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ A6
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_agent, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Agent School Credit', '08022220006', 'Warri', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 20)));
        so := r.id;
        v_out := v_out || E'\nA6 BUYING ON CREDIT (20 x Book A, paid in parts later)\n';
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        rc := public.admin_create_receipt_draft('team', so::text);
        v_t := public.admin_issue_receipt(rc);
        SELECT total INTO v_total FROM public.receipts WHERE id = rc;
        PERFORM public.admin_set_receipt_due_date(rc, current_date - 3);
        SELECT * INTO r FROM public.admin_debtors() WHERE debtor_name = 'SIM Agent School Credit';
        v_out := v_out || format(E' 1 Books given, nothing paid, due date already passed. "Who Owes Us": owes %s, late amount %s\n', r.balance_owed, r.overdue_amount);
        v_p1 := round(v_total * 0.4, 2);
        PERFORM public.admin_record_payment(rc, v_p1, 'cash', NULL, 'part payment', NULL);
        SELECT * INTO r FROM public.admin_debtors() WHERE debtor_name = 'SIM Agent School Credit';
        v_out := v_out || format(E' 2 Agent pays %s -> %s. Debtors list: owes %s\n', v_p1, public.sim_order(so), r.balance_owed);
        PERFORM public.admin_record_payment(rc, v_total - v_p1, 'pos', 'SIM-POS-SLIP-9', 'balance', NULL);
        SELECT * INTO r FROM public.admin_debtors() WHERE debtor_name = 'SIM Agent School Credit';
        v_out := v_out || format(E' 3 Agent pays the balance by POS -> %s. Debtors list: %s\n', public.sim_order(so),
            CASE WHEN r.debtor_name IS NULL THEN 'no longer listed' ELSE 'still owes ' || r.balance_owed END);
        SELECT id INTO pid FROM public.payments WHERE receipt_id = rc AND reversed_at IS NULL ORDER BY received_at DESC, id DESC LIMIT 1;
        PERFORM public.admin_reverse_payment(pid, 'POS slip was declined by the bank');
        SELECT * INTO r FROM public.admin_debtors() WHERE debtor_name = 'SIM Agent School Credit';
        v_out := v_out || format(E' 4 The bank declined that POS payment; admin reverses it -> %s. Debtors list: owes %s again\n', public.sim_order(so), r.balance_owed);
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'A6 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ A7
    BEGIN
        v_out := v_out || E'\nA7 SAME AGENT BUYING FOR TWO SCHOOLS THE SAME DAY (1 unpaid, 1 half paid)\n';
        PERFORM set_config('request.jwt.claims', cl_agent, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Agent School North', '08022220007', 'Kaduna', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 6)));
        so := r.id;
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        rc := public.admin_create_receipt_draft('team', so::text);
        v_t := public.admin_issue_receipt(rc);
        PERFORM set_config('request.jwt.claims', cl_agent, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Agent School South', '08022220008', 'Aba', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 8)));
        so := r.id;
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        rc2 := public.admin_create_receipt_draft('team', so::text);
        v_t := public.admin_issue_receipt(rc2);
        SELECT total INTO v_total FROM public.receipts WHERE id = rc2;
        PERFORM public.admin_record_payment(rc2, round(v_total / 2, 2), 'cash', NULL, NULL, NULL);
        FOR q IN SELECT debtor_name, balance_owed FROM public.admin_debtors() WHERE debtor_name LIKE 'SIM Agent School North' OR debtor_name LIKE 'SIM Agent School South' ORDER BY debtor_name LOOP
            v_out := v_out || format(E' - %s owes %s (listed separately)\n', q.debtor_name, q.balance_owed);
        END LOOP;
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'A7 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ A8
    BEGIN
        v_out := v_out || E'\nA8 DISCOUNT CONTROL\n';
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_set_discount_override(v_agent, 30, 'sim: special deal for this agent');
        PERFORM set_config('request.jwt.claims', cl_agent, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Agent School Discount', '08022220009', 'Awka', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 10)));
        so := r.id;
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        rc := public.admin_create_receipt_draft('team', so::text);
        SELECT default_discount_percent, total INTO r FROM public.receipts WHERE id = rc;
        v_out := v_out || format(E' 1 Admin gives this agent a personal 30%% rate. New receipt starts at %s%% -> total %s (normal agent rate is %s%%)\n',
            r.default_discount_percent, r.total, v_pct);
        SELECT jsonb_agg(jsonb_build_object('line_id', id, 'quantity_supplied', quantity_supplied, 'unit_price', unit_price))
        INTO v_lines FROM public.receipt_lines WHERE receipt_id = rc;
        v_out := v_out || format(E' 2 Admin changes this one receipt to 40%% without a reason -> %s\n',
            public.sim_try(format('SELECT public.admin_update_receipt_draft(%L,40,NULL,NULL,%L::jsonb)', rc, v_lines::text)));
        v_out := v_out || format(E' 3 Same change with a reason -> %s\n',
            public.sim_try(format('SELECT public.admin_update_receipt_draft(%L,40,%L,NULL,%L::jsonb)', rc, 'Bulk deal agreed with the owner', v_lines::text)));
        SELECT total, discount_percent INTO r FROM public.receipts WHERE id = rc;
        v_out := v_out || format(E' 4 The receipt now shows %s%% -> total %s\n', r.discount_percent, r.total);
        PERFORM public.admin_set_discount_override(v_agent, NULL, NULL);
        PERFORM public.admin_discard_receipt_draft(rc);
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'A8 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ A9
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_agent, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Agent School Mistake', '08022220010', 'Lokoja', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 2)));
        so := r.id;
        v_out := v_out || E'\nA9 THE OFFICE MAKES A MISTAKE (2 x Book A)\n';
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
        PERFORM public.admin_record_payment(rc, v_total, 'cash', NULL, NULL, NULL);
        v_out := v_out || format(E' 3 A new receipt is issued and paid -> %s\n', public.sim_order(so));
        v_out := v_out || format(E' 4 Admin tries to void a receipt that has a payment -> %s\n',
            public.sim_try(format('SELECT public.admin_void_receipt(%L,%L)', rc, 'try')));
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'A9 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ A10
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_agent, true);
        SELECT * INTO r FROM public.create_sales_order('SIM Agent School Manual', '08022220011', 'Makurdi', NULL,
            jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 4)));
        so := r.id;
        v_out := v_out || E'\nA10 ADMIN CHANGES THE STATUS BY HAND (the status box on the order page)\n';
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        PERFORM public.admin_approve_sales_order(so);
        rc := public.admin_create_receipt_draft('team', so::text);
        v_t := public.admin_issue_receipt(rc);
        v_t := public.sim_try(format('UPDATE public.sales_orders SET status=%L WHERE id=%L', 'Completed', so));
        v_out := v_out || format(E' 1 Issued and unpaid, admin picks Completed by hand: %s -> %s\n', v_t, public.sim_order(so));
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'A10 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ A11
    BEGIN
        v_out := v_out || E'\nA11 WHAT AN AGENT CAN AND CANNOT SEE OR DO\n';
        PERFORM set_config('request.jwt.claims', cl_agent, true);
        FOREACH v_tbl IN ARRAY ARRAY['receipts', 'receipt_lines', 'payments', 'payment_collections', 'book_prices', 'discount_rules', 'audit_logs', 'book_stock'] LOOP
            BEGIN
                EXECUTE format('SELECT count(*) FROM public.%I', v_tbl) INTO v_i;
                v_t := v_i || ' rows visible';
            EXCEPTION WHEN OTHERS THEN v_t := 'no access';
            END;
            v_out := v_out || format(E' - Table %s: %s\n', v_tbl, v_t);
        END LOOP;
        SELECT count(*) INTO v_i FROM public.sales_orders WHERE created_by = v_agent;
        v_out := v_out || format(E' - Own orders visible: %s\n', v_i);
        IF v_staff IS NOT NULL THEN
            SELECT count(*) INTO v_i FROM public.sales_orders WHERE created_by = v_staff;
            v_out := v_out || format(E' - A staff member orders visible to this agent: %s\n', v_i);
        END IF;
        FOR q IN SELECT * FROM (VALUES
            ('Approve an order', format('SELECT public.admin_approve_sales_order(%L)', so)),
            ('Change a book price', format('SELECT public.admin_set_book_price(%s, 1, %L)', b1, 'x')),
            ('Record a payment', format('SELECT public.admin_record_payment(%L, 1, %L, NULL, NULL, NULL)', rc, 'cash')),
            ('Issue a receipt', format('SELECT public.admin_issue_receipt(%L)', rc)),
            ('Open the debtors list', 'SELECT * FROM public.admin_debtors()'),
            ('Change stock', format('SELECT public.admin_set_stock(%s, 999, %L, NULL)', b1, 'count')),
            ('Log collected money (staff only)', format('SELECT public.staff_log_collection(%L,100,%L,NULL,NULL,NULL)', so, 'cash')),
            ('Create a book', format('SELECT public.admin_create_book(%L, 1, NULL, false, 1)', 'Hacked Book'))
        ) AS t(lbl, stmt) LOOP
            v_out := v_out || format(E' - Agent tries to: %s -> %s\n', q.lbl, public.sim_try(q.stmt));
        END LOOP;
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'A11 CRASHED: ' || SQLERRM || E'\n';
    END;

    -- ------------------------------------------------------------ A12
    BEGIN
        PERFORM set_config('request.jwt.claims', cl_admin, true);
        v_out := v_out || E'\nA12 WHO OWES US AT THE END OF THIS SIMULATION\n';
        FOR q IN SELECT debtor_name, balance_owed, next_due_date, overdue_amount
                 FROM public.admin_debtors() WHERE debtor_name LIKE 'SIM Agent%' ORDER BY debtor_name LOOP
            v_out := v_out || format(E' - %s owes %s (next due %s, late %s)\n', q.debtor_name, q.balance_owed, coalesce(q.next_due_date::text, 'no date'), q.overdue_amount);
        END LOOP;
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'A12 CRASHED: ' || SQLERRM || E'\n';
    END;

    RAISE EXCEPTION E'SIM_AGENT_REPORT\n%\nEverything above was rolled back. Nothing was saved.', v_out;
END
$sim$;
