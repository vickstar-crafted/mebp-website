-- =====================================================================
-- Payments workflow
--
-- 1. Cheque becomes a payment method.
-- 2. Staff and agent orders must be APPROVED by the admin before a
--    receipt can be prepared. The admin can also REJECT an order with a
--    reason (the order is then cancelled).
-- 3. An order is Completed only when every book is supplied AND the
--    receipts are fully paid. Supplied but unpaid stays "Processing".
-- 4. STAFF (not agents) log the payments they collect at schools. Each
--    one waits for the admin, who CONFIRMS it (it then becomes a real
--    payment on a receipt) or REJECTS it with a reason.
-- 5. Receipts get an optional payment due date, and admin_debtors()
--    lists who still owes money.
--
-- Requires migrations 20261209220000 to 20261210000300 to be applied.
-- Additive: new columns, one table and new/replaced functions only.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Cheque
-- ---------------------------------------------------------------------

ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_method_check;
ALTER TABLE public.payments ADD CONSTRAINT payments_method_check
    CHECK (method IN ('cash', 'pos', 'bank_transfer', 'cheque', 'paystack', 'other'));

-- ---------------------------------------------------------------------
-- 2. Approval of staff and agent orders
-- ---------------------------------------------------------------------

ALTER TABLE public.sales_orders
    ADD COLUMN IF NOT EXISTS approved_at timestamptz,
    ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES public.profiles (id),
    ADD COLUMN IF NOT EXISTS rejected_at timestamptz,
    ADD COLUMN IF NOT EXISTS rejected_by uuid REFERENCES public.profiles (id),
    ADD COLUMN IF NOT EXISTS rejection_reason text;

ALTER TABLE public.sales_orders DROP CONSTRAINT IF EXISTS sales_orders_review_check;
ALTER TABLE public.sales_orders ADD CONSTRAINT sales_orders_review_check
    CHECK (NOT (approved_at IS NOT NULL AND rejected_at IS NOT NULL));

CREATE OR REPLACE FUNCTION public.admin_approve_sales_order(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_o public.sales_orders%ROWTYPE;
BEGIN
    PERFORM public.assert_mebp_admin();

    SELECT * INTO v_o FROM public.sales_orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That order no longer exists.';
    END IF;
    IF v_o.status = 'Cancelled' THEN
        RAISE EXCEPTION 'This order is cancelled.';
    END IF;
    IF v_o.approved_at IS NOT NULL THEN
        RAISE EXCEPTION 'This order has already been approved.';
    END IF;

    UPDATE public.sales_orders
    SET approved_at = now(),
        approved_by = (SELECT auth.uid()),
        updated_at = now()
    WHERE id = p_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_sales_order(
    p_order_id uuid,
    p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_o public.sales_orders%ROWTYPE;
    v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
BEGIN
    PERFORM public.assert_mebp_admin();

    IF v_reason IS NULL OR char_length(v_reason) < 3 OR char_length(v_reason) > 500 THEN
        RAISE EXCEPTION 'Give a reason for not approving this order (3 to 500 characters).';
    END IF;

    SELECT * INTO v_o FROM public.sales_orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That order no longer exists.';
    END IF;
    IF v_o.status = 'Cancelled' THEN
        RAISE EXCEPTION 'This order is already cancelled.';
    END IF;
    IF v_o.approved_at IS NOT NULL THEN
        RAISE EXCEPTION 'This order has already been approved, so it cannot be rejected.';
    END IF;

    UPDATE public.sales_orders
    SET status = 'Cancelled',
        rejected_at = now(),
        rejected_by = (SELECT auth.uid()),
        rejection_reason = v_reason,
        updated_at = now()
    WHERE id = p_order_id;
END;
$$;

-- A receipt for a staff or agent order cannot exist until it is approved.
CREATE OR REPLACE FUNCTION public.require_approved_team_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
    IF NEW.sales_order_id IS NOT NULL
       AND NOT EXISTS (
           SELECT 1 FROM public.sales_orders o
           WHERE o.id = NEW.sales_order_id AND o.approved_at IS NOT NULL
       ) THEN
        RAISE EXCEPTION 'Approve this order before preparing a receipt for it.'
            USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.require_approved_team_order() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER receipts_require_approval
    BEFORE INSERT ON public.receipts
    FOR EACH ROW EXECUTE FUNCTION public.require_approved_team_order();

-- ---------------------------------------------------------------------
-- 3. Completed means supplied AND paid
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
        WHEN v_status = 'Completed' THEN 'Pending'
        ELSE v_status
    END;

    IF v_new = v_status THEN
        RETURN;
    END IF;

    IF p_enquiry_id IS NOT NULL THEN
        UPDATE public.enquiries SET status = v_new WHERE id = p_enquiry_id;
    ELSE
        UPDATE public.sales_orders SET status = v_new, updated_at = now() WHERE id = p_sales_order_id;
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_order_status(bigint, uuid)
    FROM PUBLIC, anon, authenticated;

-- Recording or reversing a payment can complete or re-open an order, so
-- these three functions now refresh the order status afterwards.

CREATE OR REPLACE FUNCTION public.admin_record_payment(
    p_receipt_id uuid,
    p_amount numeric,
    p_method text,
    p_reference text,
    p_note text,
    p_received_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_r public.receipts%ROWTYPE;
    v_balance numeric;
    v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
    v_received timestamptz := coalesce(p_received_at, now());
    v_id uuid;
BEGIN
    PERFORM public.assert_mebp_admin();

    SELECT * INTO v_r FROM public.receipts WHERE id = p_receipt_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That receipt no longer exists.';
    END IF;
    IF v_r.status <> 'issued' THEN
        RAISE EXCEPTION 'Payments can only be recorded on issued receipts.';
    END IF;

    IF p_method NOT IN ('cash', 'pos', 'bank_transfer', 'cheque', 'other') THEN
        RAISE EXCEPTION 'Choose how the payment was made.';
    END IF;

    IF p_amount IS NULL OR p_amount <= 0 OR p_amount <> round(p_amount, 2) THEN
        RAISE EXCEPTION 'Enter a payment amount with no more than two decimal places.';
    END IF;

    v_balance := v_r.total - public.receipt_amount_paid(p_receipt_id);
    IF p_amount > v_balance THEN
        RAISE EXCEPTION 'That is more than the balance still owed (₦%).', to_char(v_balance, 'FM999,999,999,990.00');
    END IF;

    IF p_method IN ('pos', 'bank_transfer', 'cheque')
       AND (v_reference IS NULL OR char_length(v_reference) < 3) THEN
        RAISE EXCEPTION 'Enter the POS slip, transfer reference or cheque number so this payment can be traced.';
    END IF;

    IF v_received > now() + interval '1 day' THEN
        RAISE EXCEPTION 'The payment date cannot be in the future.';
    END IF;

    INSERT INTO public.payments (
        receipt_id, amount, method, reference, note, received_at, source, recorded_by
    )
    VALUES (
        p_receipt_id, p_amount, p_method, v_reference,
        nullif(btrim(coalesce(p_note, '')), ''), v_received, 'manual', (SELECT auth.uid())
    )
    RETURNING id INTO v_id;

    PERFORM public.refresh_order_status(v_r.enquiry_id, v_r.sales_order_id);
    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reverse_payment(
    p_payment_id uuid,
    p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_p public.payments%ROWTYPE;
    v_r public.receipts%ROWTYPE;
    v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
BEGIN
    PERFORM public.assert_mebp_admin();

    IF v_reason IS NULL OR char_length(v_reason) < 3 THEN
        RAISE EXCEPTION 'Give a reason for reversing this payment.';
    END IF;

    SELECT * INTO v_p FROM public.payments WHERE id = p_payment_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That payment no longer exists.';
    END IF;
    IF v_p.reversed_at IS NOT NULL THEN
        RAISE EXCEPTION 'This payment has already been reversed.';
    END IF;
    IF v_p.source = 'paystack' THEN
        RAISE EXCEPTION 'Online payments are refunded from your Paystack dashboard, not here.';
    END IF;

    UPDATE public.payments
    SET reversed_at = now(), reversed_by = (SELECT auth.uid()), reverse_reason = v_reason
    WHERE id = p_payment_id;

    SELECT * INTO v_r FROM public.receipts WHERE id = v_p.receipt_id;
    IF FOUND THEN
        PERFORM public.refresh_order_status(v_r.enquiry_id, v_r.sales_order_id);
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.service_record_paystack_payment(
    p_reference text,
    p_amount_kobo bigint,
    p_paid_at timestamptz,
    p_channel text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_link public.payment_links%ROWTYPE;
    v_r public.receipts%ROWTYPE;
    v_id uuid;
BEGIN
    SELECT * INTO v_link FROM public.payment_links WHERE reference = p_reference FOR UPDATE;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    IF round(p_amount_kobo / 100.0, 2) <> v_link.amount THEN
        PERFORM public.write_audit_log(
            'payment_mismatch', 'payment_links', v_link.id::text,
            'Paystack reported an amount that does not match the payment link',
            jsonb_build_object(
                'reference', p_reference,
                'expected', v_link.amount,
                'received', round(p_amount_kobo / 100.0, 2)
            )
        );
        RETURN NULL;
    END IF;

    INSERT INTO public.payments (
        receipt_id, amount, method, reference, note, received_at, source, paystack_reference
    )
    VALUES (
        v_link.receipt_id, v_link.amount, 'paystack', p_reference,
        'Paystack' || coalesce(' (' || p_channel || ')', ''),
        coalesce(p_paid_at, now()), 'paystack', p_reference
    )
    ON CONFLICT (paystack_reference) DO NOTHING
    RETURNING id INTO v_id;

    UPDATE public.payment_links
    SET status = 'paid', paid_at = coalesce(p_paid_at, now())
    WHERE id = v_link.id AND status <> 'paid';

    IF v_id IS NOT NULL THEN
        SELECT * INTO v_r FROM public.receipts WHERE id = v_link.receipt_id;
        IF FOUND THEN
            PERFORM public.refresh_order_status(v_r.enquiry_id, v_r.sales_order_id);
        END IF;
    END IF;

    RETURN v_id;
END;
$$;

-- ---------------------------------------------------------------------
-- 4. Payments collected by staff, confirmed by the admin
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.payment_collections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sales_order_id uuid NOT NULL,
    collected_by uuid NOT NULL,
    amount numeric(14,2) NOT NULL,
    method text NOT NULL,
    reference text,
    note text,
    collected_at timestamptz DEFAULT now() NOT NULL,
    status text DEFAULT 'pending' NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamptz,
    reject_reason text,
    payment_id uuid,
    created_at timestamptz DEFAULT now() NOT NULL,
    CONSTRAINT payment_collections_pkey PRIMARY KEY (id),
    CONSTRAINT payment_collections_order_fkey
        FOREIGN KEY (sales_order_id) REFERENCES public.sales_orders (id),
    CONSTRAINT payment_collections_collector_fkey
        FOREIGN KEY (collected_by) REFERENCES public.profiles (id),
    CONSTRAINT payment_collections_payment_fkey
        FOREIGN KEY (payment_id) REFERENCES public.payments (id),
    CONSTRAINT payment_collections_amount_check
        CHECK (amount > 0 AND amount <= 1000000000),
    CONSTRAINT payment_collections_method_check
        CHECK (method IN ('cash', 'bank_transfer', 'cheque')),
    CONSTRAINT payment_collections_status_check
        CHECK (status IN ('pending', 'confirmed', 'rejected')),
    CONSTRAINT payment_collections_reference_check
        CHECK (method = 'cash' OR (reference IS NOT NULL AND char_length(reference) >= 3)),
    CONSTRAINT payment_collections_review_check CHECK (
        (status = 'pending' AND reviewed_at IS NULL AND payment_id IS NULL AND reject_reason IS NULL)
        OR (status = 'confirmed' AND reviewed_at IS NOT NULL AND payment_id IS NOT NULL)
        OR (status = 'rejected' AND reviewed_at IS NOT NULL AND reject_reason IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS payment_collections_order_idx
    ON public.payment_collections (sales_order_id);
CREATE INDEX IF NOT EXISTS payment_collections_collector_idx
    ON public.payment_collections (collected_by, created_at DESC);
CREATE INDEX IF NOT EXISTS payment_collections_pending_idx
    ON public.payment_collections (created_at) WHERE status = 'pending';

-- The same transfer or cheque number cannot be claimed twice.
CREATE UNIQUE INDEX IF NOT EXISTS payment_collections_reference_uidx
    ON public.payment_collections (method, lower(reference))
    WHERE reference IS NOT NULL AND status <> 'rejected';

ALTER TABLE public.payment_collections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_collections FROM anon, authenticated;
GRANT SELECT ON public.payment_collections TO authenticated;

-- Admin sees everything. Staff see only the collections they logged.
CREATE POLICY "payment_collections_select" ON public.payment_collections
    FOR SELECT TO authenticated
    USING ((SELECT public.is_mebp_admin()) OR collected_by = (SELECT auth.uid()));

-- Once reviewed a collection is final, and nothing else can be edited.
CREATE OR REPLACE FUNCTION public.guard_payment_collection_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
    v_old jsonb;
    v_new jsonb;
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Collected payments cannot be deleted.' USING ERRCODE = '42501';
    END IF;

    IF OLD.status <> 'pending' THEN
        RAISE EXCEPTION 'This collected payment has already been reviewed.' USING ERRCODE = '42501';
    END IF;

    v_old := to_jsonb(OLD) - 'status' - 'reviewed_by' - 'reviewed_at' - 'reject_reason' - 'payment_id';
    v_new := to_jsonb(NEW) - 'status' - 'reviewed_by' - 'reviewed_at' - 'reject_reason' - 'payment_id';
    IF v_old <> v_new THEN
        RAISE EXCEPTION 'A collected payment cannot be edited.' USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_payment_collection_change() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER payment_collections_guard
    BEFORE UPDATE OR DELETE ON public.payment_collections
    FOR EACH ROW EXECUTE FUNCTION public.guard_payment_collection_change();

CREATE OR REPLACE TRIGGER audit_payment_collections
    AFTER INSERT OR UPDATE ON public.payment_collections
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

-- Staff log a payment they collected on one of their own approved orders.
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

CREATE OR REPLACE FUNCTION public.admin_confirm_collection(
    p_collection_id uuid,
    p_receipt_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_c public.payment_collections%ROWTYPE;
    v_r public.receipts%ROWTYPE;
    v_balance numeric;
    v_name text;
    v_pid uuid;
BEGIN
    PERFORM public.assert_mebp_admin();

    SELECT * INTO v_c FROM public.payment_collections WHERE id = p_collection_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That collected payment no longer exists.';
    END IF;
    IF v_c.status <> 'pending' THEN
        RAISE EXCEPTION 'This collected payment has already been reviewed.';
    END IF;

    SELECT * INTO v_r FROM public.receipts WHERE id = p_receipt_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Choose the receipt this payment is for.';
    END IF;
    IF v_r.status <> 'issued' THEN
        RAISE EXCEPTION 'Payments can only be added to issued receipts.';
    END IF;
    IF v_r.sales_order_id IS DISTINCT FROM v_c.sales_order_id THEN
        RAISE EXCEPTION 'That receipt belongs to a different order.';
    END IF;

    v_balance := v_r.total - public.receipt_amount_paid(p_receipt_id);
    IF v_c.amount > v_balance THEN
        RAISE EXCEPTION 'That is more than the balance on this receipt (₦%). Choose another receipt, or reject it and ask the staff member to record the right amount.',
            to_char(v_balance, 'FM999,999,999,990.00');
    END IF;

    SELECT coalesce(nullif(btrim(p.full_name), ''), p.email) INTO v_name
    FROM public.profiles p WHERE p.id = v_c.collected_by;

    INSERT INTO public.payments (
        receipt_id, amount, method, reference, note, received_at, source, recorded_by
    )
    VALUES (
        p_receipt_id, v_c.amount, v_c.method, v_c.reference,
        'Collected by ' || coalesce(v_name, 'staff') || coalesce(' - ' || v_c.note, ''),
        v_c.collected_at, 'manual', (SELECT auth.uid())
    )
    RETURNING id INTO v_pid;

    UPDATE public.payment_collections
    SET status = 'confirmed',
        reviewed_by = (SELECT auth.uid()),
        reviewed_at = now(),
        payment_id = v_pid
    WHERE id = p_collection_id;

    PERFORM public.refresh_order_status(NULL, v_r.sales_order_id);
    RETURN v_pid;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_collection(
    p_collection_id uuid,
    p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_c public.payment_collections%ROWTYPE;
    v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
BEGIN
    PERFORM public.assert_mebp_admin();

    IF v_reason IS NULL OR char_length(v_reason) < 3 OR char_length(v_reason) > 500 THEN
        RAISE EXCEPTION 'Give a reason for not confirming this payment (3 to 500 characters).';
    END IF;

    SELECT * INTO v_c FROM public.payment_collections WHERE id = p_collection_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That collected payment no longer exists.';
    END IF;
    IF v_c.status <> 'pending' THEN
        RAISE EXCEPTION 'This collected payment has already been reviewed.';
    END IF;

    UPDATE public.payment_collections
    SET status = 'rejected',
        reviewed_by = (SELECT auth.uid()),
        reviewed_at = now(),
        reject_reason = v_reason
    WHERE id = p_collection_id;
END;
$$;

-- ---------------------------------------------------------------------
-- 5. Payment due dates and "who owes us"
-- ---------------------------------------------------------------------

ALTER TABLE public.receipts ADD COLUMN IF NOT EXISTS payment_due_date date;

-- An issued receipt stays locked, except for its payment due date.
CREATE OR REPLACE FUNCTION public.guard_receipt_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
    v_old jsonb;
    v_new jsonb;
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.status <> 'draft' THEN
            RAISE EXCEPTION 'Issued and void receipts cannot be deleted.' USING ERRCODE = '42501';
        END IF;
        RETURN OLD;
    END IF;

    IF OLD.status = 'draft' THEN
        RETURN NEW;
    END IF;

    IF OLD.status = 'issued' AND NEW.status = 'issued' THEN
        v_old := to_jsonb(OLD) - 'payment_due_date' - 'updated_at';
        v_new := to_jsonb(NEW) - 'payment_due_date' - 'updated_at';
        IF v_old = v_new THEN
            RETURN NEW;
        END IF;
    END IF;

    IF OLD.status = 'issued' AND NEW.status = 'void' THEN
        v_old := to_jsonb(OLD) - 'status' - 'voided_by' - 'voided_at' - 'void_reason' - 'updated_at';
        v_new := to_jsonb(NEW) - 'status' - 'voided_by' - 'voided_at' - 'void_reason' - 'updated_at';
        IF v_old = v_new THEN
            RETURN NEW;
        END IF;
    END IF;

    RAISE EXCEPTION 'Issued receipts cannot be changed. Void the receipt and issue a new one.'
        USING ERRCODE = '42501';
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_receipt_due_date(
    p_receipt_id uuid,
    p_due date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_r public.receipts%ROWTYPE;
    v_today date := (now() AT TIME ZONE 'Africa/Lagos')::date;
BEGIN
    PERFORM public.assert_mebp_admin();

    SELECT * INTO v_r FROM public.receipts WHERE id = p_receipt_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That receipt no longer exists.';
    END IF;
    IF v_r.status = 'void' THEN
        RAISE EXCEPTION 'A voided receipt has no payment due date.';
    END IF;
    IF p_due IS NOT NULL AND (p_due < v_today - 365 OR p_due > v_today + 730) THEN
        RAISE EXCEPTION 'Check the due date. It should be within the next two years.';
    END IF;

    UPDATE public.receipts
    SET payment_due_date = p_due, updated_at = now()
    WHERE id = p_receipt_id;

    PERFORM public.write_audit_log(
        'due_date_changed', 'receipts', p_receipt_id::text,
        'Payment due date for ' || coalesce(v_r.receipt_number, v_r.order_reference)
            || ' set to ' || coalesce(p_due::text, 'none'),
        jsonb_build_object('from', v_r.payment_due_date, 'to', p_due)
    );
END;
$$;

-- Everyone who still owes money on issued receipts, biggest balance first.
CREATE OR REPLACE FUNCTION public.admin_debtors()
RETURNS TABLE (
    debtor_name text,
    debtor_source text,
    receipts_count integer,
    total_billed numeric,
    total_paid numeric,
    balance_owed numeric,
    oldest_issued_at timestamptz,
    next_due_date date,
    overdue_amount numeric
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_today date := (now() AT TIME ZONE 'Africa/Lagos')::date;
BEGIN
    PERFORM public.assert_mebp_admin();

    RETURN QUERY
    WITH rc AS (
        SELECT r.order_source AS csource,
               coalesce(nullif(btrim(r.school_name), ''), nullif(btrim(r.customer_name), ''), 'Unknown') AS cname,
               r.total AS ctotal,
               r.issued_at AS cissued,
               r.payment_due_date AS cdue,
               coalesce((
                   SELECT sum(p.amount) FROM public.payments p
                   WHERE p.receipt_id = r.id AND p.reversed_at IS NULL
               ), 0) AS cpaid
        FROM public.receipts r
        WHERE r.status = 'issued'
    )
    SELECT min(rc.cname),
           CASE WHEN count(DISTINCT rc.csource) > 1 THEN 'both' ELSE min(rc.csource) END,
           count(*)::integer,
           sum(rc.ctotal),
           sum(rc.cpaid),
           sum(rc.ctotal - rc.cpaid),
           min(rc.cissued),
           min(rc.cdue),
           coalesce(sum(rc.ctotal - rc.cpaid) FILTER (WHERE rc.cdue IS NOT NULL AND rc.cdue < v_today), 0)
    FROM rc
    WHERE rc.ctotal - rc.cpaid > 0
    GROUP BY lower(rc.cname)
    ORDER BY sum(rc.ctotal - rc.cpaid) DESC, min(rc.cname);
END;
$$;

-- ---------------------------------------------------------------------
-- Access for the new functions
-- ---------------------------------------------------------------------

DO $$
DECLARE
    f text;
BEGIN
    FOREACH f IN ARRAY ARRAY[
        'admin_approve_sales_order(uuid)',
        'admin_reject_sales_order(uuid, text)',
        'staff_log_collection(uuid, numeric, text, text, text, timestamptz)',
        'admin_confirm_collection(uuid, uuid)',
        'admin_reject_collection(uuid, text)',
        'admin_set_receipt_due_date(uuid, date)',
        'admin_debtors()',
        'admin_record_payment(uuid, numeric, text, text, text, timestamptz)',
        'admin_reverse_payment(uuid, text)'
    ] LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
    END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.service_record_paystack_payment(text, bigint, timestamptz, text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_record_paystack_payment(text, bigint, timestamptz, text)
    TO service_role;
