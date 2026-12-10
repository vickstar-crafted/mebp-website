-- =====================================================================
-- Test for 20261210000200_receipts_payments.sql
--
-- Run this AFTER migrations 1 and 2. It creates pretend orders, receipts
-- and payments using your real staff, agent and admin accounts, then ends
-- with an error on purpose so EVERYTHING it did is rolled back.
-- The error message is the result: copy it and send it back.
-- A line containing "ALLOWED!" means a rule failed to block something.
-- =====================================================================
DO $test$
DECLARE
    v_admin uuid; v_staff uuid; v_agent uuid;
    v_out text := ''; v_err text; v_n numeric; v_txt text; r record;
    v_b1 bigint; v_b2 bigint;
    v_so uuid; v_rc uuid; v_rc2 uuid; v_rc3 uuid; v_enq bigint; v_rc4 uuid;
    v_l1 bigint; v_l2 bigint; v_pay uuid; v_num text;
BEGIN
    SELECT id INTO v_admin FROM public.profiles WHERE role='admin' AND is_active LIMIT 1;
    SELECT id INTO v_staff FROM public.profiles WHERE role='staff' AND is_active AND invitation_status='accepted' LIMIT 1;
    SELECT id INTO v_agent FROM public.profiles WHERE role='agent' AND is_active AND invitation_status='accepted' LIMIT 1;
    SELECT id INTO v_b1 FROM public.books ORDER BY id LIMIT 1;
    SELECT id INTO v_b2 FROM public.books ORDER BY id OFFSET 1 LIMIT 1;
    SELECT e.id INTO v_enq FROM public.enquiries e
    WHERE e.status <> 'Cancelled'
      AND EXISTS (SELECT 1 FROM public.enquiry_items i
                  JOIN public.books b ON b.id = i.book_id
                  WHERE i.enquiry_id = e.id)
    ORDER BY e.id LIMIT 1;

    -- Staff places an order for 5 and 3 copies
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
    SELECT * INTO r FROM public.create_sales_order(
        'Test School', '08000000000', 'Lagos', NULL,
        jsonb_build_array(jsonb_build_object('id', v_b1, 'quantity', 5), jsonb_build_object('id', v_b2, 'quantity', 3)));
    v_so := r.id;
    v_out := v_out || '1 order created; ';

    -- Staff cannot see receipts or call admin functions
    SELECT count(*) INTO v_n FROM public.receipts;
    v_out := v_out || '2 staff-sees-receipts=' || v_n || '; ';
    BEGIN PERFORM public.admin_create_receipt_draft('team', v_so::text);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '3 staff-create-draft=' || coalesce(left(v_err,40),'ALLOWED!') || '; ';

    -- Admin sets prices and a stock count
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    BEGIN PERFORM public.admin_set_book_price(v_b1, 1000, 'test price');
    EXCEPTION WHEN OTHERS THEN
        v_out := v_out || 'price1 note=' || left(SQLERRM,60) || '; ';
    END;
    BEGIN PERFORM public.admin_set_book_price(v_b2, 2500, 'test price');
    EXCEPTION WHEN OTHERS THEN
        v_out := v_out || 'price2 note=' || left(SQLERRM,60) || '; ';
    END;
    PERFORM public.admin_set_stock(v_b1, 10, 'count', NULL);

    -- Draft: 5 x 1000 + 3 x 2500 = 12500, staff discount 20% => 2500, total 10000
    v_rc := public.admin_create_receipt_draft('team', v_so::text);
    SELECT subtotal, discount_percent INTO r FROM public.receipts WHERE id = v_rc;
    SELECT total INTO v_n FROM public.receipts WHERE id = v_rc;
    v_out := v_out || '4 draft subtotal=' || r.subtotal || ' pct=' || r.discount_percent || ' total=' || v_n || '; ';

    SELECT id INTO v_l1 FROM public.receipt_lines WHERE receipt_id = v_rc AND book_id = v_b1;
    SELECT id INTO v_l2 FROM public.receipt_lines WHERE receipt_id = v_rc AND book_id = v_b2;

    -- Different discount without a reason is refused
    v_err := NULL;
    BEGIN PERFORM public.admin_update_receipt_draft(v_rc, 30, NULL, NULL,
        jsonb_build_array(jsonb_build_object('line_id', v_l1, 'quantity_supplied', 5, 'unit_price', 1000),
                          jsonb_build_object('line_id', v_l2, 'quantity_supplied', 3, 'unit_price', 2500)));
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '5 discount-no-reason=' || coalesce(left(v_err,40),'ALLOWED!') || '; ';

    -- Too many copies is refused
    v_err := NULL;
    BEGIN PERFORM public.admin_update_receipt_draft(v_rc, 20, NULL, NULL,
        jsonb_build_array(jsonb_build_object('line_id', v_l1, 'quantity_supplied', 6, 'unit_price', 1000)));
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '6 over-quantity=' || coalesce(left(v_err,40),'ALLOWED!') || '; ';

    -- Partial supply: 5 of book 1 only
    PERFORM public.admin_update_receipt_draft(v_rc, 20, NULL, NULL,
        jsonb_build_array(jsonb_build_object('line_id', v_l1, 'quantity_supplied', 5, 'unit_price', 1000),
                          jsonb_build_object('line_id', v_l2, 'quantity_supplied', 0, 'unit_price', 2500)));
    v_num := public.admin_issue_receipt(v_rc);
    v_out := v_out || '7 issued=' || (v_num ~ '^MEBP-RCPT-[0-9]{8}-[0-9]{6}$')::text || '; ';
    SELECT quantity INTO v_n FROM public.book_stock WHERE book_id = v_b1;
    SELECT status INTO v_txt FROM public.sales_orders WHERE id = v_so;
    SELECT total INTO r FROM public.receipts WHERE id = v_rc;
    v_out := v_out || '8 stock-after=' || v_n || ' order=' || v_txt || ' total=' || r.total || '; ';

    -- Issued receipt cannot be edited
    v_err := NULL;
    BEGIN UPDATE public.receipts SET total = 1 WHERE id = v_rc;
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '9 edit-issued=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN UPDATE public.receipt_lines SET unit_price = 1 WHERE receipt_id = v_rc;
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '10 edit-lines=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';

    -- Payments
    v_err := NULL;
    BEGIN PERFORM public.admin_record_payment(v_rc, 1000, 'pos', NULL, NULL, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '11 pos-no-ref=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN PERFORM public.admin_record_payment(v_rc, 999999, 'cash', NULL, NULL, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '12 overpay=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';

    v_pay := public.admin_record_payment(v_rc, 1000, 'cash', NULL, 'part cash', NULL);
    PERFORM public.admin_record_payment(v_rc, 1000, 'pos', 'POS-12345', NULL, NULL);
    SELECT coalesce(sum(amount), 0) INTO v_n FROM public.payments WHERE receipt_id = v_rc AND reversed_at IS NULL;
    v_out := v_out || '13 paid=' || v_n || '; ';

    v_err := NULL;
    BEGIN PERFORM public.admin_void_receipt(v_rc, 'testing void');
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '14 void-with-payments=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';

    v_err := NULL;
    BEGIN UPDATE public.payments SET amount = 1 WHERE id = v_pay;
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '15 edit-payment=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    v_err := NULL;
    BEGIN DELETE FROM public.payments WHERE id = v_pay;
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '16 delete-payment=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';

    PERFORM public.admin_reverse_payment(v_pay, 'recorded by mistake');
    SELECT coalesce(sum(amount), 0) INTO v_n FROM public.payments WHERE receipt_id = v_rc AND reversed_at IS NULL;
    v_out := v_out || '17 paid-after-reverse=' || v_n || '; ';

    -- Second receipt completes the order
    v_rc2 := public.admin_create_receipt_draft('team', v_so::text);
    SELECT id INTO v_l2 FROM public.receipt_lines WHERE receipt_id = v_rc2 AND book_id = v_b2;
    SELECT count(*) INTO v_n FROM public.receipt_lines WHERE receipt_id = v_rc2;
    v_out := v_out || '18 second-draft-lines=' || v_n || '; ';
    PERFORM public.admin_issue_receipt(v_rc2);
    SELECT status INTO v_txt FROM public.sales_orders WHERE id = v_so;
    v_out := v_out || '19 order-now=' || v_txt || '; ';

    v_err := NULL;
    BEGIN v_rc3 := public.admin_create_receipt_draft('team', v_so::text);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '20 third-draft=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';

    -- Voiding the second receipt reopens the order and restores stock
    PERFORM public.admin_void_receipt(v_rc2, 'customer returned the books');
    SELECT status INTO v_txt FROM public.sales_orders WHERE id = v_so;
    v_out := v_out || '21 after-void=' || v_txt || '; ';

    -- Paystack
    PERFORM public.admin_register_payment_link(v_rc, 'TESTREF1', 500, 'a@b.com', 'https://x', 'ac');
    EXECUTE 'RESET ROLE';
    EXECUTE 'SET LOCAL ROLE service_role';
    SELECT public.service_record_paystack_payment('TESTREF1', 50000, now(), 'card') INTO v_pay;
    v_out := v_out || '22 paystack-new=' || (v_pay IS NOT NULL)::text || '; ';
    SELECT public.service_record_paystack_payment('TESTREF1', 50000, now(), 'card') INTO v_pay;
    v_out := v_out || '23 paystack-duplicate=' || coalesce(v_pay::text, 'null'); v_out := v_out || '; ';
    SELECT public.service_record_paystack_payment('NOPE', 50000, now(), 'card') INTO v_pay;
    v_out := v_out || '24 paystack-unknown=' || coalesce(v_pay::text, 'null') || '; ';
    EXECUTE 'RESET ROLE';

    -- Website order draft and discard
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    v_rc4 := public.admin_create_receipt_draft('website', v_enq::text);
    SELECT discount_percent INTO v_n FROM public.receipts WHERE id = v_rc4;
    PERFORM public.admin_discard_receipt_draft(v_rc4);
    v_out := v_out || '25 website-draft-pct=' || v_n || ' discarded; ';

    -- Agent and anonymous cannot reach any of it
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_agent, 'role', 'authenticated')::text, true);
    SELECT count(*) INTO v_n FROM public.payments;
    v_out := v_out || '26 agent-sees-payments=' || v_n || '; ';
    EXECUTE 'RESET ROLE';
    EXECUTE 'SET LOCAL ROLE anon';
    v_err := NULL;
    BEGIN PERFORM public.admin_record_payment(v_rc, 1, 'cash', NULL, NULL, NULL);
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
    v_out := v_out || '27 anon-pay=' || coalesce(left(v_err,30),'ALLOWED!') || '; ';
    EXECUTE 'RESET ROLE';

    SELECT count(*) INTO v_n FROM public.audit_logs
    WHERE entity_type IN ('receipts', 'payments') AND created_at > now() - interval '1 minute';
    v_out := v_out || '28 audit-rows=' || v_n;

    RAISE EXCEPTION 'TEST_RESULT: %', v_out;
END
$test$;
