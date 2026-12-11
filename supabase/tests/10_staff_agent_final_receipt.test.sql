-- =====================================================================
-- Test for 20261211000500_staff_agent_final_receipt.sql
-- Run AFTER the migration. Uses your real admin, staff and agent accounts
-- and ends with an error on purpose so everything is rolled back.
-- Copy the whole TEST_RESULT line and send it back.
-- =====================================================================
DO $test$
DECLARE
    v_admin uuid; v_staff uuid; v_agent uuid;
    cl_admin text; cl_staff text; cl_agent text;
    b1 bigint; v_out text := ''; v_t text; v_j jsonb; v_txt text;
    v_n integer; r record; so_s uuid; so_s2 uuid; so_a uuid; rc uuid; rc2 uuid; rca uuid; c uuid; v_total numeric;
BEGIN
    SELECT id INTO v_admin FROM public.profiles WHERE role = 'admin' AND is_active LIMIT 1;
    SELECT id INTO v_staff FROM public.profiles WHERE role = 'staff' AND is_active AND invitation_status = 'accepted' LIMIT 1;
    SELECT id INTO v_agent FROM public.profiles WHERE role = 'agent' AND is_active AND invitation_status = 'accepted' LIMIT 1;
    SELECT id INTO b1 FROM public.books WHERE in_stock IS DISTINCT FROM false ORDER BY id LIMIT 1;
    cl_admin := json_build_object('sub', v_admin, 'role', 'authenticated')::text;
    cl_staff := json_build_object('sub', v_staff, 'role', 'authenticated')::text;
    cl_agent := json_build_object('sub', v_agent, 'role', 'authenticated')::text;

    EXECUTE $f$CREATE FUNCTION public.t_try(p_sql text) RETURNS text
        LANGUAGE plpgsql SET search_path TO '' AS $x$
        BEGIN EXECUTE p_sql; RETURN 'ALLOWED!';
        EXCEPTION WHEN OTHERS THEN RETURN left(SQLERRM, 70); END $x$ $f$;
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.t_try(text) TO authenticated';

    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_set_book_price(b1, 1000, 'test');

    -- Staff order 1 (4 copies): approved, receipt issued, paid in full by staff collection
    PERFORM set_config('request.jwt.claims', cl_staff, true);
    SELECT * INTO r FROM public.create_sales_order('T School One', '0800', 'Lagos', 'staff note', jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 4))); so_s := r.id;
    SELECT * INTO r FROM public.create_sales_order('T School Two', '0800', 'Lagos', NULL, jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 2))); so_s2 := r.id;
    PERFORM set_config('request.jwt.claims', cl_agent, true);
    SELECT * INTO r FROM public.create_sales_order('T Agent School', '0800', 'Abuja', NULL, jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 5))); so_a := r.id;
    v_out := v_out || '1 orders created; ';

    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_approve_sales_order(so_s);
    PERFORM public.admin_approve_sales_order(so_s2);
    PERFORM public.admin_approve_sales_order(so_a);
    rc := public.admin_create_receipt_draft('team', so_s::text);
    v_t := public.admin_issue_receipt(rc);
    rc2 := public.admin_create_receipt_draft('team', so_s2::text);
    v_t := public.admin_issue_receipt(rc2);
    rca := public.admin_create_receipt_draft('team', so_a::text);
    v_t := public.admin_issue_receipt(rca);
    SELECT total INTO v_total FROM public.receipts WHERE id = rc;  -- read as admin: staff cannot see receipts

    -- Not completed yet: refused
    PERFORM set_config('request.jwt.claims', cl_staff, true);
    v_out := v_out || '2 before-paid=' || public.t_try(format('SELECT public.my_final_receipts(%L)', so_s)) || '; ';

    -- Pay order 1 in full through the staff collection and admin confirmation
    c := public.staff_log_collection(so_s, v_total, 'cash', NULL, NULL, NULL);
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_confirm_collection(c, rc);

    -- Completed: staff sees the receipt
    PERFORM set_config('request.jwt.claims', cl_staff, true);
    v_j := public.my_final_receipts(so_s);
    v_txt := v_j::text;
    v_out := v_out || '3 receipts=' || jsonb_array_length(v_j) || ' number-ok=' || ((v_j->0->>'receipt_number') LIKE 'MEBP-RCPT-%') || '; ';
    v_out := v_out || '4 net-unit=' || (v_j->0->'lines'->0->>'unit_price') || ' (want 800.00) amount=' || (v_j->0->'lines'->0->>'amount') || ' (want 3200.00) total=' || (v_j->0->>'total') || ' paid=' || (v_j->0->>'paid') || ' balance=' || (v_j->0->>'balance') || '; ';
    v_out := v_out || '5 hidden-words=' ||
        (v_txt ILIKE '%discount%') || '/' || (v_txt ILIKE '%subtotal%') || '/' || (v_txt ILIKE '%note%') || '/' || (v_txt ILIKE '%standard%') || '/' || (replace(v_txt, 'order_reference', '') ILIKE '%reference%') || ' (want false/false/false/false/false); ';
    v_out := v_out || '6 payment-rows=' || jsonb_array_length(v_j->0->'payments') || '; ';

    -- Other people's orders, unknown orders
    PERFORM set_config('request.jwt.claims', cl_agent, true);
    v_out := v_out || '7 agent-opens-staff-order=' || public.t_try(format('SELECT public.my_final_receipts(%L)', so_s)) || '; ';
    PERFORM set_config('request.jwt.claims', cl_staff, true);
    v_out := v_out || '8 unknown-order=' || public.t_try(format('SELECT public.my_final_receipts(%L)', gen_random_uuid())) || '; ';
    v_out := v_out || '9 unpaid-order2=' || public.t_try(format('SELECT public.my_final_receipts(%L)', so_s2)) || '; ';

    -- Agent: the admin records the payment, then the agent sees their receipt
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    SELECT total INTO v_total FROM public.receipts WHERE id = rca;
    PERFORM public.admin_record_payment(rca, v_total, 'pos', 'POS-T-1', NULL, NULL);
    PERFORM set_config('request.jwt.claims', cl_agent, true);
    v_j := public.my_final_receipts(so_a);
    v_txt := v_j::text;
    v_out := v_out || '10 agent-net-unit=' || (v_j->0->'lines'->0->>'unit_price') || ' (want 750.00) total=' || (v_j->0->>'total') || ' (want 3750.00) pos-ref-hidden=' || (v_txt NOT ILIKE '%POS-T-1%') || '; ';

    -- The admin is neither staff nor agent
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    v_out := v_out || '11 admin-calls=' || public.t_try(format('SELECT public.my_final_receipts(%L)', so_s)) || '; ';

    -- Receipts table is still closed to staff and agents
    PERFORM set_config('request.jwt.claims', cl_staff, true);
    BEGIN
        SELECT count(*) INTO v_n FROM public.receipts;
        v_out := v_out || '12 staff-sees-receipts=' || v_n || ' (want 0); ';
    EXCEPTION WHEN OTHERS THEN
        v_out := v_out || '12 staff-sees-receipts=blocked (ok); ';
    END;

    -- Visitors
    EXECUTE 'RESET ROLE';
    v_out := v_out || '13 anon-can-run=' || has_function_privilege('anon', 'public.my_final_receipts(uuid)', 'execute') || ' (want false); ';
    v_out := v_out || '14 authenticated-can-run=' || has_function_privilege('authenticated', 'public.my_final_receipts(uuid)', 'execute') || ' (want true)';

    RAISE EXCEPTION 'TEST_RESULT: %', v_out;
END
$test$;
