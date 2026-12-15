-- =====================================================================
-- Test for 20261214000100_invoice_clerk.sql
-- Run AFTER the migration. Uses your real admin, staff and agent accounts
-- plus a temporary clerk. Ends with an error on purpose so everything is
-- rolled back. Copy the whole TEST_RESULT line and send it back.
-- =====================================================================
DO $test$
DECLARE
    v_admin uuid; v_staff uuid; v_agent uuid;
    v_clerk uuid := gen_random_uuid();
    v_clerk2 uuid := gen_random_uuid();
    cl_admin text; cl_staff text; cl_agent text; cl_clerk text; cl_clerk2 text;
    b1 bigint; v_out text := ''; v_t text; v_j jsonb; v_txt text; v_n integer; v_b boolean;
    r record; so1 uuid; so2 uuid; so3 uuid; rc1 uuid; rc2 uuid; rc3 uuid; v_pay uuid; i integer;
BEGIN
    SELECT id INTO v_admin FROM public.profiles WHERE role = 'admin' AND is_active LIMIT 1;
    SELECT id INTO v_staff FROM public.profiles WHERE role = 'staff' AND is_active AND invitation_status = 'accepted' LIMIT 1;
    SELECT id INTO v_agent FROM public.profiles WHERE role = 'agent' AND is_active AND invitation_status = 'accepted' LIMIT 1;
    -- A book with no price yet, so the test can set one cleanly
    SELECT b.id INTO b1 FROM public.books b
        LEFT JOIN public.book_prices bp ON bp.book_id = b.id
        WHERE bp.book_id IS NULL AND b.in_stock IS DISTINCT FROM false
        ORDER BY b.id LIMIT 1;

    -- Temporary clerk accounts (rolled back with everything else)
    INSERT INTO auth.users (id, email, aud, role) VALUES
        (v_clerk, 't-clerk-' || v_clerk || '@example.test', 'authenticated', 'authenticated'),
        (v_clerk2, 't-clerk2-' || v_clerk2 || '@example.test', 'authenticated', 'authenticated');
    INSERT INTO public.profiles (id, email, full_name, role, is_active, invitation_status)
    VALUES (v_clerk, 't-clerk-' || v_clerk || '@example.test', 'Test Clerk', 'clerk', true, 'accepted'),
           (v_clerk2, 't-clerk2-' || v_clerk2 || '@example.test', 'Pending Clerk', 'clerk', false, 'pending');
    v_out := v_out || '1 clerk-profile-ok; ';

    BEGIN
        INSERT INTO public.profiles (id, email, role) VALUES (gen_random_uuid(), 'x@example.test', 'superuser');
        v_out := v_out || '2 bad-role=ALLOWED!; ';
    EXCEPTION WHEN OTHERS THEN
        v_out := v_out || '2 bad-role=blocked; ';
    END;

    cl_admin := json_build_object('sub', v_admin, 'role', 'authenticated')::text;
    cl_staff := json_build_object('sub', v_staff, 'role', 'authenticated')::text;
    cl_agent := json_build_object('sub', v_agent, 'role', 'authenticated')::text;
    cl_clerk := json_build_object('sub', v_clerk, 'role', 'authenticated')::text;
    cl_clerk2 := json_build_object('sub', v_clerk2, 'role', 'authenticated',
                    'email', 't-clerk2-' || v_clerk2 || '@example.test')::text;

    EXECUTE $f$CREATE FUNCTION public.t_try(p_sql text) RETURNS text
        LANGUAGE plpgsql SET search_path TO '' AS $x$
        BEGIN EXECUTE p_sql; RETURN 'ALLOWED!';
        EXCEPTION WHEN OTHERS THEN RETURN left(SQLERRM, 60); END $x$ $f$;
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.t_try(text) TO authenticated, anon';

    -- Pending clerk activates through the invitation function
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', cl_clerk2, true);
    v_b := public.activate_mebp_invited_profile();
    v_out := v_out || '3 clerk-invite-activates=' || v_b || '; ';

    -- Orders, receipts and payments, as in real life
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_set_book_price(b1, 1000, 'test');

    PERFORM set_config('request.jwt.claims', cl_staff, true);
    SELECT * INTO r FROM public.create_sales_order('Zed Test School Cash', '0800', 'Lagos', 'SECRET staff note', jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 4))); so1 := r.id;
    SELECT * INTO r FROM public.create_sales_order('Zed Test School Credit', '0800', 'Lagos', NULL, jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 2))); so2 := r.id;
    SELECT * INTO r FROM public.create_sales_order('Zed Test School Void', '0800', 'Lagos', NULL, jsonb_build_array(jsonb_build_object('id', b1, 'quantity', 1))); so3 := r.id;

    PERFORM set_config('request.jwt.claims', cl_admin, true);
    PERFORM public.admin_approve_sales_order(so1);
    PERFORM public.admin_approve_sales_order(so2);
    PERFORM public.admin_approve_sales_order(so3);
    rc1 := public.admin_create_receipt_draft('team', so1::text);
    rc2 := public.admin_create_receipt_draft('team', so2::text);
    rc3 := public.admin_create_receipt_draft('team', so3::text);

    -- A draft is not an invoice yet
    PERFORM set_config('request.jwt.claims', cl_clerk, true);
    v_out := v_out || '4 draft-not-invoice=' || public.t_try(format('SELECT public.clerk_get_invoice(%L)', rc1)) || '; ';

    PERFORM set_config('request.jwt.claims', cl_admin, true);
    v_t := public.admin_issue_receipt(rc1);
    v_t := public.admin_issue_receipt(rc2);
    v_t := public.admin_issue_receipt(rc3);
    v_pay := public.admin_record_payment(rc1, 3200, 'cash', NULL, NULL, NULL);
    PERFORM public.admin_set_receipt_due_date(rc2, ((now() AT TIME ZONE 'Africa/Lagos')::date + 14));
    PERFORM public.admin_void_receipt(rc3, 'test void');

    -- Clerk lists and searches
    PERFORM set_config('request.jwt.claims', cl_clerk, true);
    v_j := public.clerk_list_invoices('Zed Test School', 20, 0);
    v_out := v_out || '5 search-total=' || (v_j->>'total') || ' (want 2, the void one is hidden) rows=' || jsonb_array_length(v_j->'rows') || '; ';
    v_out := v_out || '6 kinds=' || coalesce((SELECT string_agg(x->>'kind', ',' ORDER BY x->>'school_name') FROM jsonb_array_elements(v_j->'rows') x), '') || ' (want cash,credit); ';
    v_j := public.clerk_list_invoices('%', 20, 0);
    v_out := v_out || '7 percent-search-total=' || (v_j->>'total') || ' (want 0); ';
    v_j := public.clerk_list_invoices(repeat('a', 500), 9999, -5);
    v_out := v_out || '8 long-search-ok=' || (v_j->>'total') || '; ';

    -- The cash invoice: exactly what is printed
    v_j := public.clerk_get_invoice(rc1);
    v_txt := v_j::text;
    v_out := v_out || '9 cash kind=' || (v_j->>'kind') || ' lines=' || jsonb_array_length(v_j->'lines')
        || ' qty=' || (v_j->'lines'->0->>'quantity') || ' unit=' || (v_j->'lines'->0->>'unit_price')
        || ' subtotal=' || (v_j->>'subtotal') || ' disc%=' || (v_j->>'discount_percent')
        || ' disc=' || (v_j->>'discount_amount') || ' total=' || (v_j->>'total') || '; ';
    v_out := v_out || '10 hidden-words=' || (v_txt ILIKE '%SECRET%') || '/' || (v_txt ILIKE '%note%') || '/' || (v_txt ILIKE '%reason%')
        || '/' || (v_txt ILIKE '%paid%') || '/' || (v_txt ILIKE '%balance%') || '/' || (v_txt ILIKE '%method%')
        || '/' || (replace(v_txt, 'order_reference', '') ILIKE '%reference%') || '/' || (v_txt ILIKE '%recorded%')
        || ' (want all false); ';

    -- The credit invoice shows a due date, the cash one does not
    v_j := public.clerk_get_invoice(rc2);
    v_out := v_out || '11 credit kind=' || (v_j->>'kind') || ' due-shown=' || ((v_j->>'due_date') IS NOT NULL)
        || ' cash-due-hidden=' || ((public.clerk_get_invoice(rc1)->>'due_date') IS NULL) || '; ';

    -- A voided receipt is not an invoice
    v_out := v_out || '12 void-hidden=' || public.t_try(format('SELECT public.clerk_get_invoice(%L)', rc3)) || '; ';
    v_out := v_out || '13 unknown=' || public.t_try(format('SELECT public.clerk_get_invoice(%L)', gen_random_uuid())) || '; ';

    -- Printing is counted
    v_n := public.clerk_record_print(rc1);
    v_n := public.clerk_record_print(rc1);
    v_out := v_out || '14 prints=' || v_n || ' (want 2) list-shows=' ||
        ((SELECT x->>'print_count' FROM jsonb_array_elements(public.clerk_list_invoices('Zed Test School Cash', 5, 0)->'rows') x LIMIT 1)) || '; ';
    v_out := v_out || '15 print-void=' || public.t_try(format('SELECT public.clerk_record_print(%L)', rc3)) || '; ';

    -- The print log cannot be tampered with
    v_out := v_out || '16 clerk-edit-log=' || public.t_try('UPDATE public.invoice_prints SET printed_by = printed_by') || '; ';
    v_out := v_out || '17 clerk-delete-log=' || public.t_try('DELETE FROM public.invoice_prints') || '; ';
    v_out := v_out || '18 clerk-insert-log=' || public.t_try(format('INSERT INTO public.invoice_prints (receipt_id, printed_by) VALUES (%L, %L)', rc1, v_clerk)) || '; ';

    -- Clerk cannot read any financial table
    v_out := v_out || '19 ';
    BEGIN SELECT count(*) INTO v_n FROM public.receipts; v_out := v_out || 'receipts-rows=' || v_n; EXCEPTION WHEN OTHERS THEN v_out := v_out || 'receipts=' || left(SQLERRM, 25); END;
    BEGIN SELECT count(*) INTO v_n FROM public.payments; v_out := v_out || '/payments-rows=' || v_n; EXCEPTION WHEN OTHERS THEN v_out := v_out || '/payments=' || left(SQLERRM, 25); END;
    BEGIN SELECT count(*) INTO v_n FROM public.invoice_prints; v_out := v_out || '/prints-rows=' || v_n; EXCEPTION WHEN OTHERS THEN v_out := v_out || '/prints=' || left(SQLERRM, 25); END;
    BEGIN SELECT count(*) INTO v_n FROM public.sales_orders; v_out := v_out || '/orders-rows=' || v_n; EXCEPTION WHEN OTHERS THEN v_out := v_out || '/orders=' || left(SQLERRM, 25); END;
    BEGIN SELECT count(*) INTO v_n FROM public.audit_logs; v_out := v_out || '/audit-rows=' || v_n || ' (want all 0 or denied); '; EXCEPTION WHEN OTHERS THEN v_out := v_out || '/audit=' || left(SQLERRM, 25) || '; '; END;

    -- Clerk cannot use any other role's functions
    v_out := v_out || '20 clerk-admin-fn=' || public.t_try('SELECT public.admin_debtors()') || '; ';
    v_out := v_out || '21 clerk-price=' || public.t_try(format('SELECT public.admin_set_book_price(%L, 1, ''x'')', b1)) || '; ';
    v_out := v_out || '22 clerk-order=' || public.t_try(format('SELECT public.create_sales_order(''Ab'', ''0800'', ''x'', NULL, jsonb_build_array(jsonb_build_object(''id'', %s, ''quantity'', 1)))', b1)) || '; ';
    v_out := v_out || '23 clerk-collect=' || public.t_try(format('SELECT public.staff_log_collection(%L, 100, ''cash'', NULL, NULL, NULL)', so1)) || '; ';
    v_out := v_out || '24 clerk-final-receipt=' || public.t_try(format('SELECT public.my_final_receipts(%L)', so1)) || '; ';

    -- Nobody else can call the clerk functions
    PERFORM set_config('request.jwt.claims', cl_staff, true);
    v_out := v_out || '25 staff=' || public.t_try('SELECT public.clerk_list_invoices(NULL, 5, 0)') || '; ';
    PERFORM set_config('request.jwt.claims', cl_agent, true);
    v_out := v_out || '26 agent=' || public.t_try(format('SELECT public.clerk_get_invoice(%L)', rc1)) || '; ';
    PERFORM set_config('request.jwt.claims', cl_admin, true);
    v_out := v_out || '27 admin=' || public.t_try(format('SELECT public.clerk_record_print(%L)', rc1)) || '; ';
    v_out := v_out || '28 admin-sees-prints=' || (SELECT count(*) FROM public.invoice_prints) || ' (want 2); ';
    EXECUTE 'RESET ROLE';
    EXECUTE 'SET LOCAL ROLE anon';
    v_out := v_out || '29 anon=' || public.t_try('SELECT public.clerk_list_invoices(NULL, 5, 0)') || '; ';
    EXECUTE 'RESET ROLE';
    EXECUTE 'SET LOCAL ROLE authenticated';

    -- Rate limit: 30 prints a minute
    PERFORM set_config('request.jwt.claims', cl_clerk, true);
    FOR i IN 1..28 LOOP PERFORM public.clerk_record_print(rc2); END LOOP;
    v_out := v_out || '30 rate-limit=' || public.t_try(format('SELECT public.clerk_record_print(%L)', rc2)) || '; ';

    -- Deactivated clerk is locked out at once
    EXECUTE 'RESET ROLE';
    UPDATE public.profiles SET is_active = false WHERE id = v_clerk;
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', cl_clerk, true);
    v_out := v_out || '31 deactivated=' || public.t_try('SELECT public.clerk_list_invoices(NULL, 5, 0)') || '; ';

    -- The print log is also immutable for the database owner
    EXECUTE 'RESET ROLE';
    BEGIN UPDATE public.invoice_prints SET printed_by_name = 'x'; v_out := v_out || '32 owner-edit=ALLOWED!; ';
    EXCEPTION WHEN OTHERS THEN v_out := v_out || '32 owner-edit=' || left(SQLERRM, 40) || '; '; END;

    RAISE EXCEPTION 'TEST_RESULT: %', v_out;
END
$test$;
