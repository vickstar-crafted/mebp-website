-- =====================================================================
-- Test for 20261211000100_payments_workflow.sql
--
-- Run this AFTER that migration. It creates pretend orders, collected
-- payments and receipts using your real staff, agent and admin accounts,
-- then ends with an error on purpose so EVERYTHING it did is rolled back.
-- The error message is the result: copy it and send it back.
-- A line containing "ALLOWED!" means a rule failed to block something.
--
-- Note: test 02 describes how things worked BEFORE this migration (it
-- does not approve orders first, and expects Completed without payment).
-- Do not re-run test 02 after this migration; use this test instead.
-- =====================================================================
DO $test$
DECLARE
    v_admin uuid; v_staff uuid; v_agent uuid;
    v_out text := ''; v_err text; v_n numeric; v_txt text; r record;
    v_b1 bigint;
    v_so uuid; v_so2 uuid; v_so3 uuid; v_ag_so uuid;
    v_rc uuid; v_rc4 uuid; v_enq bigint;
    v_l1 bigint; v_num text;
    v_c1 uuid; v_c2 uuid; v_c3 uuid; v_c4 uuid; v_pay uuid;
BEGIN
    SELECT id INTO v_admin FROM public.profiles WHERE role='admin' AND is_active LIMIT 1;
    SELECT id INTO v_staff FROM public.profiles WHERE role='staff' AND is_active AND invitation_status='accepted' LIMIT 1;
    SELECT id INTO v_agent FROM public.profiles WHERE role='agent' AND is_active AND invitation_status='accepted' LIMIT 1;
    SELECT id INTO v_b1 FROM public.books ORDER BY id LIMIT 1;
    SELECT e.id INTO v_enq FROM public.enquiries e
    WHERE e.status <> 'Cancelled'
      AND EXISTS (SELECT 1 FROM public.enquiry_items i
                  JOIN public.books b ON b.id = i.book_id
                  WHERE i.enquiry_id = e.id)
    ORDER BY e.id LIMIT 1;

    -- Staff places three orders, the agent places one
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
    SELECT * INTO r FROM public.create_sales_order('Test School', '08000000000', 'Lagos', NULL,
        jsonb_build_array(jsonb_build_object('id', v_b1, 'quantity', 5)));
    v_so := r.id;
    SELECT * INTO r FROM public.create_sales_order('Reject Me School', '08000000000', 'Lagos', NULL,
        jsonb_build_array(jsonb_build_object('id', v_b1, 'quantity', 1)));
    v_so2 := r.id;
    SELECT * INTO r FROM public.create_sales_order('Approved Then Reject School', '08000000000', 'Lagos', NULL,
        jsonb_build_array(jsonb_build_object('id', v_b1, 'quantity', 1)));
    v_so3 := r.id;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_agent, 'role', 'authenticated')::text, true);
    SELECT * INTO r FROM public.create_sales_order('Agent School', '08000000000', 'Lagos', NULL,
        jsonb_build_array(jsonb_build_object('id', v_b1, 'quantity', 2)));
    v_ag_so := r.id;
    v_out := v_out || '1 orders created; ';

    -- Before approval: no receipt and no payment logging
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    v_err := NULL;
    BEGIN PERFORM public.admin_create_receipt_draft('team', v_so::text);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '2 draft-before-approval=' || coalesce(left(v_err,32),'ALLOWED!') || '; ';

    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
    v_err := NULL;
    BEGIN PERFORM public.staff_log_collection(v_so, 1000, 'cash', NULL, NULL, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '3 collect-before-approval=' || coalesce(left(v_err,32),'ALLOWED!') || '; ';

    -- Staff and agents cannot approve or reject
    v_err := NULL;
    BEGIN PERFORM public.admin_approve_sales_order(v_so);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '4 staff-approve=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.admin_reject_sales_order(v_so2, 'not allowed');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '5 staff-reject=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';

    -- Admin approves, rejects
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    PERFORM public.admin_approve_sales_order(v_so);
    PERFORM public.admin_approve_sales_order(v_so3);
    PERFORM public.admin_approve_sales_order(v_ag_so);
    v_err := NULL;
    BEGIN PERFORM public.admin_approve_sales_order(v_so);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '6 approve-twice=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.admin_reject_sales_order(v_so3, 'too late');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '7 reject-approved=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.admin_reject_sales_order(v_so2, 'x');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '8 reject-no-reason=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    PERFORM public.admin_reject_sales_order(v_so2, 'Quantity looks wrong');
    SELECT status || ' / ' || coalesce(rejection_reason, 'none') INTO v_txt FROM public.sales_orders WHERE id = v_so2;
    v_out := v_out || '9 rejected=' || v_txt || '; ';

    -- Staff can read their rejection reason, agent cannot see staff orders
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
    SELECT coalesce(rejection_reason, 'none') INTO v_txt FROM public.sales_orders WHERE id = v_so2;
    v_out := v_out || '10 staff-sees-reason=' || v_txt || '; ';

    -- Admin prices the book, supplies the whole order: it is NOT Completed yet
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    BEGIN PERFORM public.admin_set_book_price(v_b1, 1000, 'test price');
    EXCEPTION WHEN OTHERS THEN v_out := v_out || 'price note=' || left(SQLERRM,40) || '; '; END;
    PERFORM public.admin_set_stock(v_b1, 50, 'count', NULL);
    v_rc := public.admin_create_receipt_draft('team', v_so::text);
    v_num := public.admin_issue_receipt(v_rc);
    SELECT total INTO v_n FROM public.receipts WHERE id = v_rc;
    SELECT status INTO v_txt FROM public.sales_orders WHERE id = v_so;
    v_out := v_out || '11 supplied-not-paid total=' || v_n || ' status=' || v_txt || '; ';

    -- Staff logs collected payments (receipt total is 4000 after the 20% staff discount)
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
    v_c1 := public.staff_log_collection(v_so, 1500, 'cash', NULL, 'first part', NULL);
    v_c2 := public.staff_log_collection(v_so, 1000, 'bank_transfer', 'TRF-TEST-001', NULL, NULL);
    v_c3 := public.staff_log_collection(v_so, 3000, 'cheque', 'CHQ-TEST-77', NULL, NULL);
    v_out := v_out || '12 logged 3; ';

    v_err := NULL;
    BEGIN PERFORM public.staff_log_collection(v_so, 100, 'bank_transfer', NULL, NULL, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '13 transfer-no-ref=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.staff_log_collection(v_so, 100, 'cheque', NULL, NULL, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '14 cheque-no-number=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.staff_log_collection(v_so, 100, 'bank_transfer', 'trf-test-001', NULL, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '15 duplicate-ref=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.staff_log_collection(v_so, 0, 'cash', NULL, NULL, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '16 zero-amount=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.staff_log_collection(v_so, 10.123, 'cash', NULL, NULL, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '17 three-decimals=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.staff_log_collection(v_so, 100, 'pos', 'POS-1', NULL, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '18 pos-not-allowed=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.staff_log_collection(v_ag_so, 100, 'cash', NULL, NULL, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '19 not-my-order=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.staff_log_collection(v_so, 100, 'cash', NULL, NULL, now() + interval '5 days');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '20 future-date=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';

    -- Staff see only their own collections and cannot touch them
    SELECT count(*) INTO v_n FROM public.payment_collections;
    v_out := v_out || '21 staff-sees-own=' || v_n || '; ';
    SELECT count(*) INTO v_n FROM public.payments;
    v_out := v_out || '22 staff-sees-payments=' || v_n || '; ';
    v_err := NULL;
    BEGIN UPDATE public.payment_collections SET status = 'confirmed' WHERE id = v_c1;
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '23 staff-self-confirm=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.admin_confirm_collection(v_c1, v_rc);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '24 staff-confirm-fn=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';

    -- Agent: cannot log, cannot see
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_agent, 'role', 'authenticated')::text, true);
    v_err := NULL;
    BEGIN PERFORM public.staff_log_collection(v_ag_so, 100, 'cash', NULL, NULL, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '25 agent-log=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    SELECT count(*) INTO v_n FROM public.payment_collections;
    v_out := v_out || '26 agent-sees-collections=' || v_n || '; ';

    -- Admin confirms, and the rules about the balance
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    v_pay := public.admin_confirm_collection(v_c1, v_rc);
    SELECT method || ' ' || amount || ' ' || left(note, 12) INTO v_txt FROM public.payments WHERE id = v_pay;
    v_out := v_out || '27 confirmed=' || v_txt || '; ';
    v_err := NULL;
    BEGIN PERFORM public.admin_confirm_collection(v_c1, v_rc);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '28 confirm-twice=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.admin_confirm_collection(v_c3, v_rc);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '29 over-balance=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.admin_reject_collection(v_c3, '');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '30 reject-no-reason=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    PERFORM public.admin_reject_collection(v_c3, 'Wrong amount, record again');
    SELECT status INTO v_txt FROM public.payment_collections WHERE id = v_c3;
    v_out := v_out || '31 rejected=' || v_txt || '; ';
    v_err := NULL;
    BEGIN PERFORM public.admin_confirm_collection(v_c3, v_rc);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '32 confirm-rejected=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';

    -- Due date, and the debtors list (4000 total, 1500 paid, so 2500 owed)
    v_err := NULL;
    BEGIN PERFORM public.admin_set_receipt_due_date(v_rc, current_date + 900);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '33 due-too-far=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    PERFORM public.admin_set_receipt_due_date(v_rc, current_date - 3);
    SELECT * INTO r FROM public.admin_debtors() WHERE debtor_name = 'Test School';
    v_out := v_out || '34 debtor owed=' || r.balance_owed || ' overdue=' || r.overdue_amount || ' count=' || r.receipts_count || '; ';

    -- Direct edits of an issued receipt are still blocked, the due date is the one exception
    EXECUTE 'RESET ROLE';
    v_err := NULL;
    BEGIN UPDATE public.receipts SET total = 1 WHERE id = v_rc;
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '35 edit-total=' || coalesce(left(v_err,28),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN UPDATE public.receipts SET payment_due_date = current_date + 10 WHERE id = v_rc;
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '36 edit-due-date=' || coalesce(left(v_err,28),'ok') || '; ';
    EXECUTE 'SET LOCAL ROLE authenticated';

    -- Cheque is a payment method, and it needs a cheque number
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    v_err := NULL;
    BEGIN PERFORM public.admin_record_payment(v_rc, 1000, 'cheque', NULL, NULL, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '37 cheque-no-number=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';

    PERFORM public.admin_confirm_collection(v_c2, v_rc);
    SELECT status INTO v_txt FROM public.sales_orders WHERE id = v_so;
    v_out := v_out || '38 paid 2500 of 4000 status=' || v_txt || '; ';

    -- Final payment by cheque completes the order; reversing re-opens it
    v_pay := public.admin_record_payment(v_rc, 1500, 'cheque', 'CHQ-ADMIN-01', NULL, NULL);
    SELECT status INTO v_txt FROM public.sales_orders WHERE id = v_so;
    v_out := v_out || '39 fully-paid status=' || v_txt || '; ';
    PERFORM public.admin_reverse_payment(v_pay, 'cheque bounced');
    SELECT status INTO v_txt FROM public.sales_orders WHERE id = v_so;
    v_out := v_out || '40 after-bounce status=' || v_txt || '; ';
    SELECT count(*) INTO v_n FROM public.admin_debtors() WHERE debtor_name = 'Test School';
    v_out := v_out || '41 owes-again=' || v_n || '; ';

    -- Only the admin sees the debtors; anonymous cannot call anything new
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
    v_err := NULL;
    BEGIN PERFORM public.admin_debtors();
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '42 staff-debtors=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.admin_set_receipt_due_date(v_rc, current_date);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '43 staff-due-date=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    EXECUTE 'RESET ROLE';
    EXECUTE 'SET LOCAL ROLE anon';
    v_err := NULL;
    BEGIN PERFORM public.staff_log_collection(v_so, 1, 'cash', NULL, NULL, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '44 anon-log=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.admin_approve_sales_order(v_so);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '45 anon-approve=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM 1 FROM public.payment_collections;
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '46 anon-reads=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    EXECUTE 'RESET ROLE';

    -- Website orders need no approval
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    v_rc4 := public.admin_create_receipt_draft('website', v_enq::text);
    PERFORM public.admin_discard_receipt_draft(v_rc4);
    v_out := v_out || '47 website-draft=ok; ';
    EXECUTE 'RESET ROLE';

    SELECT count(*) INTO v_n FROM public.audit_logs
    WHERE entity_type IN ('payment_collections', 'sales_orders', 'receipts')
      AND created_at > now() - interval '1 minute';
    v_out := v_out || '48 audit-rows=' || v_n;

    RAISE EXCEPTION 'TEST_RESULT: %', v_out;
END
$test$;
