-- =====================================================================
-- Final receipt for staff and agents (completed orders only)
--
-- Staff and agents may see the receipt of an order that is Completed
-- (everything delivered AND fully paid) and that they created themselves.
-- They get a narrow, read-only view: NOT the receipts table.
--
-- Shown:   receipt number, date, school details, books and quantities
--          supplied, the net price per book and per line, the total,
--          what was paid and the payment dates and methods.
-- Hidden:  discount percentage, discount amount, subtotal before discount,
--          the standard price, admin notes, price/discount reasons,
--          payment references and who recorded anything.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.my_final_receipts(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_user uuid := auth.uid();
    v_o public.sales_orders%ROWTYPE;
    v_rc public.receipts%ROWTYPE;
    v_ln public.receipt_lines%ROWTYPE;
    v_out jsonb := '[]'::jsonb;
    v_lines jsonb;
    v_pay jsonb;
    v_paid numeric;
    v_factor numeric;
    v_n integer;
    v_i integer;
    v_net numeric;
    v_running numeric;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = v_user
          AND p.role IN ('staff', 'agent')
          AND p.is_active = true
          AND p.invitation_status = 'accepted'
    ) THEN
        RAISE EXCEPTION 'Only active staff and agents can open their receipts.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_o
    FROM public.sales_orders o
    WHERE o.id = p_order_id AND o.created_by = v_user;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That order was not found.';
    END IF;

    IF v_o.status <> 'Completed' THEN
        RAISE EXCEPTION 'The receipt is available once the order is delivered and paid in full.';
    END IF;

    FOR v_rc IN
        SELECT * FROM public.receipts r
        WHERE r.sales_order_id = p_order_id AND r.status = 'issued'
        ORDER BY r.issued_at, r.created_at
    LOOP
        v_factor := 1 - (v_rc.discount_percent / 100);

        SELECT count(*) INTO v_n
        FROM public.receipt_lines l
        WHERE l.receipt_id = v_rc.id AND l.quantity_supplied > 0;

        v_i := 0;
        v_running := 0;
        v_lines := '[]'::jsonb;
        FOR v_ln IN
            SELECT * FROM public.receipt_lines l
            WHERE l.receipt_id = v_rc.id AND l.quantity_supplied > 0
            ORDER BY l.position, l.id
        LOOP
            v_i := v_i + 1;
            IF v_i < v_n THEN
                v_net := round(v_ln.line_total * v_factor, 2);
            ELSE
                -- the last line absorbs any kobo rounding so the lines add up to the total
                v_net := v_rc.total - v_running;
            END IF;
            v_running := v_running + v_net;
            v_lines := v_lines || jsonb_build_object(
                'title', v_ln.title,
                'quantity', v_ln.quantity_supplied,
                'unit_price', round(v_ln.unit_price * v_factor, 2),
                'amount', v_net
            );
        END LOOP;

        SELECT coalesce(jsonb_agg(jsonb_build_object(
                   'date', pm.received_at,
                   'method', pm.method,
                   'amount', pm.amount) ORDER BY pm.received_at), '[]'::jsonb),
               coalesce(sum(pm.amount), 0)
          INTO v_pay, v_paid
        FROM public.payments pm
        WHERE pm.receipt_id = v_rc.id AND pm.reversed_at IS NULL;

        v_out := v_out || jsonb_build_object(
            'receipt_number', v_rc.receipt_number,
            'issued_at', v_rc.issued_at,
            'order_reference', v_rc.order_reference,
            'school_name', v_rc.school_name,
            'customer_name', v_rc.customer_name,
            'phone', v_rc.phone,
            'location', v_rc.location,
            'lines', v_lines,
            'total', v_rc.total,
            'paid', v_paid,
            'balance', greatest(v_rc.total - v_paid, 0),
            'payments', v_pay
        );
    END LOOP;

    RETURN v_out;
END;
$$;

REVOKE ALL ON FUNCTION public.my_final_receipts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_final_receipts(uuid) TO authenticated;
