-- =====================================================================
-- Test for 20261211000200_order_status_rules.sql
--
-- Run this AFTER that migration. It uses your real admin, staff and agent
-- accounts, then ends with an error on purpose so EVERYTHING it did is
-- rolled back. The error message is the result: copy it and send it back.
-- A value of "ALLOWED!" means a rule failed to block something.
-- =====================================================================
DO $test$
DECLARE
    v_admin uuid; v_staff uuid; v_agent uuid;
    cl_admin text; cl_staff text; cl_agent text;
    b1 bigint; v_out text := ''; v_t text; v_n integer;
    r record;
    so1 uuid; so2 uuid; so3 uuid; so4 uuid; so5 uuid;
    rc uuid; rc3 uuid; rc4 uuid; c uuid; c4 uuid; v_total numeric;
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
        EXCEPTION WHEN OTHERS THEN RETURN left(SQLERRM, 60); END $x$ $f$;
    EXECUTE $f$CREATE FUNCTION public.t_status(p_id uuid) RETURNS text
        LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $x$
        SELECT status FROM public.sales_orders WHERE id = p_id $x$ $f$;
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.t_try(text), public.t_status(uuid) TO authenticated';

    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_set_book_price(b1, 1000, 'test');
    PERFORM public.admin_set_stock(b1, 200, 'count', NULL);

    -- Five orders from the staff member
    PERFORM set_config('request.jwt.claims', cl_staff, true);
    SELECT * INTO r FROM public.create_sales_order('T School One', '0800', 'Lagos', NULL, jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 4))); so1 := r.id;
    SELECT * INTO r FROM public.create_sales_order('T School Two', '0800', 'Lagos', NULL, jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 1))); so2 := r.id;
    SELECT * INTO r FROM public.create_sales_order('T School Three', '0800', 'Lagos', NULL, jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 5))); so3 := r.id;
    SELECT * INTO r FROM public.create_sales_order('T School Four', '0800', 'Lagos', NULL, jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 10))); so4 := r.id;
    SELECT * INTO r FROM public.create_sales_order('T School Five', '0800', 'Lagos', NULL, jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 1))); so5 := r.id;
    v_out := v_out || '1 orders created; ';

    -- Order 1: approved, receipt issued, nothing paid
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_approve_sales_order(so1);
    rc := public.admin_create_receipt_draft('team', so1::text);
    v_t := public.admin_issue_receipt(rc);
    v_out := v_out || '2 status-after-issue=' || public.t_status(so1) || '; ';
    v_out := v_out || '3 manual-completed=' || public.t_try(format('UPDATE public.sales_orders SET status=%L WHERE id=%L', 'Completed', so1)) || '; ';
    v_out := v_out || '4 manual-pending=' || public.t_try(format('UPDATE public.sales_orders SET status=%L WHERE id=%L', 'Pending', so1)) || '; ';
    v_out := v_out || '5 cancel-with-receipt=' || public.t_try(format('UPDATE public.sales_orders SET status=%L WHERE id=%L', 'Cancelled', so1)) || '; ';
    v_out := v_out || '6 still=' || public.t_status(so1) || '; ';

    -- Void the only receipt: back to Pending, then cancel and re-open by hand
    PERFORM public.admin_void_receipt(rc, 'test void');
    v_out := v_out || '7 after-void=' || public.t_status(so1) || '; ';
    v_out := v_out || '8 cancel-by-hand=' || public.t_try(format('UPDATE public.sales_orders SET status=%L WHERE id=%L', 'Cancelled', so1));
    v_out := v_out || '->' || public.t_status(so1) || '; ';
    v_out := v_out || '9 reopen=' || public.t_try(format('UPDATE public.sales_orders SET status=%L WHERE id=%L', 'Pending', so1));
    v_out := v_out || '->' || public.t_status(so1) || '; ';

    -- Order 2: rejected by the admin cannot be re-opened by hand
    PERFORM public.admin_reject_sales_order(so2, 'test rejection');
    v_out := v_out || '10 rejected=' || public.t_status(so2) || '; ';
    v_out := v_out || '11 reopen-rejected=' || public.t_try(format('UPDATE public.sales_orders SET status=%L WHERE id=%L', 'Pending', so2)) || '; ';

    -- Order 5: not approved yet, cancelled by hand is fine
    v_out := v_out || '12 cancel-unapproved=' || public.t_try(format('UPDATE public.sales_orders SET status=%L WHERE id=%L', 'Cancelled', so5));
    v_out := v_out || '->' || public.t_status(so5) || '; ';

    -- Order 3: normal flow still completes by itself
    PERFORM public.admin_approve_sales_order(so3);
    rc3 := public.admin_create_receipt_draft('team', so3::text);
    v_t := public.admin_issue_receipt(rc3);
    SELECT total INTO v_total FROM public.receipts WHERE id = rc3;
    PERFORM set_config('request.jwt.claims', cl_staff, true);
    c := public.staff_log_collection(so3, v_total, 'cash', NULL, NULL, NULL);
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_confirm_collection(c, rc3);
    v_out := v_out || '13 auto-completed=' || public.t_status(so3) || '; ';
    PERFORM set_config('request.jwt.claims', cl_staff, true);
    v_out := v_out || '14 log-on-completed=' || public.t_try(format('SELECT public.staff_log_collection(%L,100,%L,NULL,NULL,NULL)', so3, 'cash')) || '; ';

    -- Order 4: part paid, staff may keep logging more
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_approve_sales_order(so4);
    rc4 := public.admin_create_receipt_draft('team', so4::text);
    v_t := public.admin_issue_receipt(rc4);
    PERFORM set_config('request.jwt.claims', cl_staff, true);
    c4 := public.staff_log_collection(so4, 1000, 'cash', NULL, NULL, NULL);
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_confirm_collection(c4, rc4);
    PERFORM set_config('request.jwt.claims', cl_staff, true);
    v_out := v_out || '15 log-on-part-paid=' || replace(public.t_try(format('SELECT public.staff_log_collection(%L,100,%L,NULL,NULL,NULL)', so4, 'cash')), 'ALLOWED!', 'ok') || ' status=' || public.t_status(so4) || '; ';

    -- Staff and agents cannot change a status themselves
    v_out := v_out || '16 staff-direct-update=' || public.t_try(format('UPDATE public.sales_orders SET status=%L WHERE id=%L', 'Completed', so4));
    v_out := v_out || ' status=' || public.t_status(so4) || '; ';
    PERFORM set_config('request.jwt.claims', cl_agent, true);
    v_out := v_out || '17 agent-direct-update=' || public.t_try(format('UPDATE public.sales_orders SET status=%L WHERE id=%L', 'Completed', so4));
    v_out := v_out || ' status=' || public.t_status(so4) || '; ';

    -- Permissions on the new function and trigger
    EXECUTE 'RESET ROLE';
    SELECT count(*) INTO v_n FROM pg_trigger t JOIN pg_class cl ON cl.oid = t.tgrelid
    WHERE t.tgname = 'sales_orders_status_guard' AND cl.relname = 'sales_orders';
    v_out := v_out || '18 trigger-present=' || v_n || '; ';
    v_out := v_out || '19 guard-fn-callable=' ||
        has_function_privilege('anon', 'public.guard_sales_order_status()', 'execute') || '/' ||
        has_function_privilege('authenticated', 'public.guard_sales_order_status()', 'execute') || ' (want false/false); ';
    v_out := v_out || '20 refresh-fn-callable=' ||
        has_function_privilege('anon', 'public.refresh_order_status(bigint,uuid)', 'execute') || '/' ||
        has_function_privilege('authenticated', 'public.refresh_order_status(bigint,uuid)', 'execute') || ' (want false/false); ';
    v_out := v_out || '21 staff-log-anon=' ||
        has_function_privilege('anon', 'public.staff_log_collection(uuid,numeric,text,text,text,timestamptz)', 'execute') || ' (want false); ';

    RAISE EXCEPTION 'TEST_RESULT: %', v_out;
END
$test$;
