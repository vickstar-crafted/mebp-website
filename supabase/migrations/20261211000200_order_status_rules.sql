-- =====================================================================
-- Order status rules for staff and agent orders
--
-- Found by the purchase simulation:
--  * The admin's status box could mark an unpaid order "Completed", and
--    could cancel an order that still had an issued receipt (it then kept
--    showing as owing money).
--  * Voiding the only receipt put the stock back but left the order on
--    "Processing" although nothing was supplied.
--  * Staff could still log money on an order that was already paid in full.
--
-- After this migration:
--  * "Processing" and "Completed" are set only by the system (receipts and
--    confirmed payments). By hand the admin can only cancel an order (and
--    only when it has no issued receipts), or re-open one cancelled by
--    hand. An order the admin rejected cannot be re-opened.
--  * Voiding the only receipt returns the order to "Pending".
--  * Staff cannot log money on an order that is Completed.
--
-- Website orders (the enquiries table) are NOT affected.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. refresh_order_status: automatic changes are flagged so the guard
--    below lets them through; nothing supplied -> back to Pending.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.refresh_order_status(
    p_enquiry_id bigint,
    p_sales_order_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_status text;
    v_all boolean;
    v_any boolean;
    v_billed numeric;
    v_paid numeric;
    v_new text;
BEGIN
    IF p_enquiry_id IS NOT NULL THEN
        SELECT e.status INTO v_status FROM public.enquiries e WHERE e.id = p_enquiry_id FOR UPDATE;
    ELSE
        SELECT o.status INTO v_status FROM public.sales_orders o WHERE o.id = p_sales_order_id FOR UPDATE;
    END IF;

    IF v_status IS NULL OR v_status = 'Cancelled' THEN
        RETURN;
    END IF;

    SELECT coalesce(bool_and(l.qty_supplied >= l.qty_ordered), false),
           coalesce(bool_or(l.qty_supplied > 0), false)
    INTO v_all, v_any
    FROM public.order_lines_with_supply(p_enquiry_id, p_sales_order_id) l;

    SELECT coalesce(sum(r.total), 0)
    INTO v_billed
    FROM public.receipts r
    WHERE r.status = 'issued'
      AND ((p_enquiry_id IS NOT NULL AND r.enquiry_id = p_enquiry_id)
        OR (p_sales_order_id IS NOT NULL AND r.sales_order_id = p_sales_order_id));

    SELECT coalesce(sum(p.amount), 0)
    INTO v_paid
    FROM public.payments p
    JOIN public.receipts r ON r.id = p.receipt_id
    WHERE p.reversed_at IS NULL
      AND r.status = 'issued'
      AND ((p_enquiry_id IS NOT NULL AND r.enquiry_id = p_enquiry_id)
        OR (p_sales_order_id IS NOT NULL AND r.sales_order_id = p_sales_order_id));

    v_new := CASE
        WHEN v_all AND v_billed > 0 AND v_paid >= v_billed THEN 'Completed'
        WHEN v_all OR v_any THEN 'Processing'
        WHEN v_status IN ('Completed', 'Processing') THEN 'Pending'
        ELSE v_status
    END;

    IF v_new = v_status THEN
        RETURN;
    END IF;

    IF p_enquiry_id IS NOT NULL THEN
        UPDATE public.enquiries SET status = v_new WHERE id = p_enquiry_id;
    ELSE
        -- Tell the status guard this change comes from the system.
        PERFORM pg_catalog.set_config('mebp.auto_status', '1', true);
        UPDATE public.sales_orders SET status = v_new, updated_at = now() WHERE id = p_sales_order_id;
        PERFORM pg_catalog.set_config('mebp.auto_status', '', true);
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_order_status(bigint, uuid)
    FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Guard: manual status changes on staff and agent orders
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_sales_order_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
        RETURN NEW;
    END IF;

    -- Changes made by the system (receipts and payments) are allowed.
    IF coalesce(pg_catalog.current_setting('mebp.auto_status', true), '') = '1' THEN
        RETURN NEW;
    END IF;

    IF NEW.status = 'Cancelled' THEN
        IF EXISTS (
            SELECT 1 FROM public.receipts r
            WHERE r.sales_order_id = OLD.id AND r.status = 'issued'
        ) THEN
            RAISE EXCEPTION 'This order has issued receipts. Void them first, then cancel the order.';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.status = 'Pending' AND OLD.status = 'Cancelled' AND OLD.rejected_at IS NULL THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Processing and Completed are set automatically: Processing once books are supplied, Completed when everything is supplied and fully paid. You can only cancel an order, or re-open one you cancelled.';
END;
$$;

REVOKE ALL ON FUNCTION public.guard_sales_order_status()
    FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER sales_orders_status_guard
    BEFORE UPDATE OF status ON public.sales_orders
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_sales_order_status();

-- ---------------------------------------------------------------------
-- 3. staff_log_collection: not on an order that is already paid in full
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_log_collection(
    p_order_id uuid,
    p_amount numeric,
    p_method text,
    p_reference text,
    p_note text,
    p_collected_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_user uuid := auth.uid();
    v_o public.sales_orders%ROWTYPE;
    v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
    v_note text := nullif(btrim(coalesce(p_note, '')), '');
    v_when timestamptz := coalesce(p_collected_at, now());
    v_recent integer;
    v_pending integer;
    v_id uuid;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = v_user
          AND p.role = 'staff'
          AND p.is_active = true
          AND p.invitation_status = 'accepted'
    ) THEN
        RAISE EXCEPTION 'Only active staff can record collected payments.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_o
    FROM public.sales_orders o
    WHERE o.id = p_order_id AND o.created_by = v_user
    FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That order was not found.';
    END IF;
    IF v_o.approved_at IS NULL OR v_o.status = 'Cancelled' THEN
        RAISE EXCEPTION 'Payments can only be recorded on approved orders.';
    END IF;
    IF v_o.status = 'Completed' THEN
        RAISE EXCEPTION 'This order is already paid in full.';
    END IF;

    IF p_method IS NULL OR p_method NOT IN ('cash', 'bank_transfer', 'cheque') THEN
        RAISE EXCEPTION 'Choose cash, bank transfer or cheque.';
    END IF;

    IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 1000000000
       OR p_amount <> round(p_amount, 2) THEN
        RAISE EXCEPTION 'Enter the amount you collected, in naira (no more than two decimal places).';
    END IF;

    IF p_method IN ('bank_transfer', 'cheque')
       AND (v_reference IS NULL OR char_length(v_reference) < 3) THEN
        RAISE EXCEPTION 'Enter the transfer reference or the cheque number.';
    END IF;
    IF v_reference IS NOT NULL AND char_length(v_reference) > 100 THEN
        RAISE EXCEPTION 'The reference is too long.';
    END IF;
    IF v_note IS NOT NULL AND char_length(v_note) > 500 THEN
        RAISE EXCEPTION 'The note is too long (500 characters at most).';
    END IF;

    IF v_when > now() + interval '1 day' OR v_when < now() - interval '1 year' THEN
        RAISE EXCEPTION 'Check the date you collected the payment.';
    END IF;

    SELECT count(*) INTO v_recent
    FROM public.payment_collections c
    WHERE c.collected_by = v_user AND c.created_at > now() - interval '1 hour';
    IF v_recent >= 30 THEN
        RAISE EXCEPTION 'Too many payments were recorded in the last hour. Please try again later.';
    END IF;

    SELECT count(*) INTO v_pending
    FROM public.payment_collections c
    WHERE c.sales_order_id = p_order_id AND c.status = 'pending';
    IF v_pending >= 20 THEN
        RAISE EXCEPTION 'This order already has many payments waiting for the office to confirm.';
    END IF;

    BEGIN
        INSERT INTO public.payment_collections (
            sales_order_id, collected_by, amount, method, reference, note, collected_at
        )
        VALUES (
            p_order_id, v_user, p_amount, p_method, v_reference, v_note, v_when
        )
        RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'That transfer reference or cheque number has already been recorded.';
    END;

    RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_log_collection(uuid, numeric, text, text, text, timestamptz)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_log_collection(uuid, numeric, text, text, text, timestamptz)
    TO authenticated;
