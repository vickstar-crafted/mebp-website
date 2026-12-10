-- =====================================================================
-- Receipts, supply tracking and payments
--
-- * A receipt is one delivery against an order (website or staff/agent).
--   An order can have several receipts, which is how partial supply works.
-- * Admin prepares a DRAFT (prices, quantities supplied, discount), then
--   ISSUES it. An issued receipt can never be edited, only voided.
-- * Prices, discount and totals are calculated here in the database.
-- * Payments are recorded against a receipt: cash, POS, bank transfer or
--   Paystack. Payments are never edited, only reversed with a reason.
--
-- Requires 20261210000100_stock_discounts_audit.sql to be applied first.
-- Additive: new tables and functions only.
-- =====================================================================

CREATE SEQUENCE IF NOT EXISTS public.receipt_number_seq
    START WITH 1 INCREMENT BY 1 NO MINVALUE MAXVALUE 999999999999 CACHE 1;

CREATE TABLE IF NOT EXISTS public.receipts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    receipt_number text,
    status text DEFAULT 'draft' NOT NULL,
    order_source text NOT NULL,
    enquiry_id bigint,
    sales_order_id uuid,
    order_reference text NOT NULL,
    customer_name text,
    school_name text,
    phone text,
    location text,
    recorded_by uuid,
    recorded_by_name text,
    recorded_by_role text NOT NULL,
    default_discount_percent numeric(5,2) DEFAULT 0 NOT NULL,
    discount_percent numeric(5,2) DEFAULT 0 NOT NULL,
    discount_reason text,
    subtotal numeric(14,2) DEFAULT 0 NOT NULL,
    discount_amount numeric(14,2) DEFAULT 0 NOT NULL,
    total numeric(14,2) DEFAULT 0 NOT NULL,
    currency text DEFAULT 'NGN' NOT NULL,
    notes text,
    created_by uuid NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    issued_by uuid,
    issued_at timestamptz,
    voided_by uuid,
    voided_at timestamptz,
    void_reason text,
    CONSTRAINT receipts_pkey PRIMARY KEY (id),
    CONSTRAINT receipts_number_key UNIQUE (receipt_number),
    CONSTRAINT receipts_enquiry_fkey
        FOREIGN KEY (enquiry_id) REFERENCES public.enquiries (id),
    CONSTRAINT receipts_sales_order_fkey
        FOREIGN KEY (sales_order_id) REFERENCES public.sales_orders (id),
    CONSTRAINT receipts_status_check CHECK (status IN ('draft', 'issued', 'void')),
    CONSTRAINT receipts_source_check CHECK (
        (order_source = 'website' AND enquiry_id IS NOT NULL AND sales_order_id IS NULL)
        OR (order_source = 'team' AND sales_order_id IS NOT NULL AND enquiry_id IS NULL)
    ),
    CONSTRAINT receipts_number_present CHECK (status = 'draft' OR receipt_number IS NOT NULL),
    CONSTRAINT receipts_percent_check
        CHECK (discount_percent >= 0 AND discount_percent <= 100)
);

CREATE UNIQUE INDEX IF NOT EXISTS receipts_one_draft_per_enquiry_uidx
    ON public.receipts (enquiry_id) WHERE status = 'draft' AND enquiry_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS receipts_one_draft_per_sales_order_uidx
    ON public.receipts (sales_order_id) WHERE status = 'draft' AND sales_order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS receipts_issued_at_idx ON public.receipts (issued_at DESC);
CREATE INDEX IF NOT EXISTS receipts_enquiry_idx ON public.receipts (enquiry_id);
CREATE INDEX IF NOT EXISTS receipts_sales_order_idx ON public.receipts (sales_order_id);

CREATE TABLE IF NOT EXISTS public.receipt_lines (
    id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    receipt_id uuid NOT NULL,
    position integer NOT NULL,
    book_id bigint,
    title text NOT NULL,
    quantity_ordered integer NOT NULL,
    quantity_remaining integer NOT NULL,
    quantity_supplied integer NOT NULL,
    standard_price numeric(14,2),
    unit_price numeric(14,2) NOT NULL,
    line_total numeric(14,2) DEFAULT 0 NOT NULL,
    CONSTRAINT receipt_lines_pkey PRIMARY KEY (id),
    CONSTRAINT receipt_lines_receipt_fkey
        FOREIGN KEY (receipt_id) REFERENCES public.receipts (id) ON DELETE CASCADE,
    CONSTRAINT receipt_lines_quantity_check CHECK (quantity_supplied >= 0),
    CONSTRAINT receipt_lines_price_check CHECK (unit_price >= 0)
);

CREATE INDEX IF NOT EXISTS receipt_lines_receipt_idx ON public.receipt_lines (receipt_id);

CREATE TABLE IF NOT EXISTS public.payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    receipt_id uuid NOT NULL,
    amount numeric(14,2) NOT NULL,
    method text NOT NULL,
    reference text,
    note text,
    received_at timestamptz DEFAULT now() NOT NULL,
    source text DEFAULT 'manual' NOT NULL,
    paystack_reference text,
    recorded_by uuid,
    created_at timestamptz DEFAULT now() NOT NULL,
    reversed_at timestamptz,
    reversed_by uuid,
    reverse_reason text,
    CONSTRAINT payments_pkey PRIMARY KEY (id),
    CONSTRAINT payments_receipt_fkey FOREIGN KEY (receipt_id) REFERENCES public.receipts (id),
    CONSTRAINT payments_amount_check CHECK (amount > 0),
    CONSTRAINT payments_method_check
        CHECK (method IN ('cash', 'pos', 'bank_transfer', 'paystack', 'other')),
    CONSTRAINT payments_source_check CHECK (source IN ('manual', 'paystack')),
    CONSTRAINT payments_paystack_reference_key UNIQUE (paystack_reference)
);

CREATE INDEX IF NOT EXISTS payments_receipt_idx ON public.payments (receipt_id);
CREATE INDEX IF NOT EXISTS payments_received_at_idx ON public.payments (received_at DESC);

CREATE TABLE IF NOT EXISTS public.payment_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    receipt_id uuid NOT NULL,
    reference text NOT NULL,
    amount numeric(14,2) NOT NULL,
    customer_email text NOT NULL,
    authorization_url text NOT NULL,
    access_code text,
    status text DEFAULT 'pending' NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    paid_at timestamptz,
    CONSTRAINT payment_links_pkey PRIMARY KEY (id),
    CONSTRAINT payment_links_reference_key UNIQUE (reference),
    CONSTRAINT payment_links_receipt_fkey FOREIGN KEY (receipt_id) REFERENCES public.receipts (id),
    CONSTRAINT payment_links_amount_check CHECK (amount > 0),
    CONSTRAINT payment_links_status_check CHECK (status IN ('pending', 'paid', 'cancelled'))
);

CREATE INDEX IF NOT EXISTS payment_links_receipt_idx ON public.payment_links (receipt_id);

-- ---------------------------------------------------------------------
-- Access: only the admin can read. Nobody can write directly.
-- ---------------------------------------------------------------------

ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipt_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_links ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.receipts FROM anon, authenticated;
REVOKE ALL ON public.receipt_lines FROM anon, authenticated;
REVOKE ALL ON public.payments FROM anon, authenticated;
REVOKE ALL ON public.payment_links FROM anon, authenticated;
GRANT SELECT ON public.receipts TO authenticated;
GRANT SELECT ON public.receipt_lines TO authenticated;
GRANT SELECT ON public.payments TO authenticated;
GRANT SELECT ON public.payment_links TO authenticated;

CREATE POLICY "receipts_admin_select" ON public.receipts FOR SELECT TO authenticated
    USING ((SELECT public.is_mebp_admin()));
CREATE POLICY "receipt_lines_admin_select" ON public.receipt_lines FOR SELECT TO authenticated
    USING ((SELECT public.is_mebp_admin()));
CREATE POLICY "payments_admin_select" ON public.payments FOR SELECT TO authenticated
    USING ((SELECT public.is_mebp_admin()));
CREATE POLICY "payment_links_admin_select" ON public.payment_links FOR SELECT TO authenticated
    USING ((SELECT public.is_mebp_admin()));

-- ---------------------------------------------------------------------
-- Guards: issued receipts, their lines and payments cannot be altered.
-- ---------------------------------------------------------------------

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

CREATE OR REPLACE TRIGGER receipts_guard
    BEFORE UPDATE OR DELETE ON public.receipts
    FOR EACH ROW EXECUTE FUNCTION public.guard_receipt_change();

CREATE OR REPLACE FUNCTION public.guard_receipt_line_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
    v_status text;
BEGIN
    SELECT r.status INTO v_status
    FROM public.receipts r
    WHERE r.id = coalesce(NEW.receipt_id, OLD.receipt_id);

    -- Parent already gone: this is the cascade from deleting a draft.
    IF NOT FOUND THEN
        RETURN coalesce(NEW, OLD);
    END IF;

    IF v_status <> 'draft' THEN
        RAISE EXCEPTION 'The books on an issued receipt cannot be changed.' USING ERRCODE = '42501';
    END IF;

    RETURN coalesce(NEW, OLD);
END;
$$;

CREATE OR REPLACE TRIGGER receipt_lines_guard
    BEFORE INSERT OR UPDATE OR DELETE ON public.receipt_lines
    FOR EACH ROW EXECUTE FUNCTION public.guard_receipt_line_change();

CREATE OR REPLACE FUNCTION public.guard_payment_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
    v_old jsonb;
    v_new jsonb;
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Payments cannot be deleted. Reverse the payment instead.' USING ERRCODE = '42501';
    END IF;

    IF OLD.reversed_at IS NOT NULL THEN
        RAISE EXCEPTION 'This payment has already been reversed.' USING ERRCODE = '42501';
    END IF;

    v_old := to_jsonb(OLD) - 'reversed_at' - 'reversed_by' - 'reverse_reason';
    v_new := to_jsonb(NEW) - 'reversed_at' - 'reversed_by' - 'reverse_reason';

    IF v_old <> v_new THEN
        RAISE EXCEPTION 'Payments cannot be edited. Reverse the payment and record it again.'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER payments_guard
    BEFORE UPDATE OR DELETE ON public.payments
    FOR EACH ROW EXECUTE FUNCTION public.guard_payment_change();

-- Audit: drafts are not logged, only issuing and voiding.
CREATE OR REPLACE TRIGGER audit_receipts
    AFTER UPDATE ON public.receipts
    FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION public.audit_row_change();

CREATE OR REPLACE TRIGGER audit_payments
    AFTER INSERT OR UPDATE ON public.payments
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

CREATE OR REPLACE TRIGGER audit_payment_links
    AFTER INSERT OR UPDATE ON public.payment_links
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

-- ---------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------

-- Every book on an order with how many copies were ordered and how many
-- have been supplied on issued receipts so far.
CREATE OR REPLACE FUNCTION public.order_lines_with_supply(
    p_enquiry_id bigint,
    p_sales_order_id uuid
)
RETURNS TABLE (line_book_id bigint, line_title text, qty_ordered integer, qty_supplied integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
    SELECT b.id, b.title, o.qty, coalesce(s.supplied, 0)
    FROM (
        SELECT i.book_id, sum(i.quantity)::integer AS qty
        FROM public.enquiry_items i
        WHERE p_enquiry_id IS NOT NULL AND i.enquiry_id = p_enquiry_id
        GROUP BY i.book_id
        UNION ALL
        SELECT i.book_id, sum(i.quantity)::integer
        FROM public.sales_order_items i
        WHERE p_sales_order_id IS NOT NULL AND i.order_id = p_sales_order_id
        GROUP BY i.book_id
    ) o
    JOIN public.books b ON b.id = o.book_id
    LEFT JOIN (
        SELECT l.book_id, sum(l.quantity_supplied)::integer AS supplied
        FROM public.receipt_lines l
        JOIN public.receipts r ON r.id = l.receipt_id
        WHERE r.status = 'issued'
          AND (
              (p_enquiry_id IS NOT NULL AND r.enquiry_id = p_enquiry_id)
              OR (p_sales_order_id IS NOT NULL AND r.sales_order_id = p_sales_order_id)
          )
        GROUP BY l.book_id
    ) s ON s.book_id = o.book_id;
$$;

REVOKE ALL ON FUNCTION public.order_lines_with_supply(bigint, uuid)
    FROM PUBLIC, anon, authenticated;

-- Moves the order between Pending, Processing and Completed based on how
-- much has been supplied. Cancelled orders stay cancelled.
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

    v_new := CASE
        WHEN v_all THEN 'Completed'
        WHEN v_any THEN 'Processing'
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

CREATE OR REPLACE FUNCTION public.recalculate_receipt(p_receipt_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
    UPDATE public.receipt_lines
    SET line_total = round(quantity_supplied * unit_price, 2)
    WHERE receipt_id = p_receipt_id;

    UPDATE public.receipts r
    SET subtotal = s.sub,
        discount_amount = round(s.sub * r.discount_percent / 100, 2),
        total = s.sub - round(s.sub * r.discount_percent / 100, 2),
        updated_at = now()
    FROM (
        SELECT coalesce(sum(l.line_total), 0) AS sub
        FROM public.receipt_lines l
        WHERE l.receipt_id = p_receipt_id
    ) s
    WHERE r.id = p_receipt_id;
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_receipt(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.receipt_amount_paid(p_receipt_id uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
    SELECT coalesce(sum(p.amount), 0)
    FROM public.payments p
    WHERE p.receipt_id = p_receipt_id AND p.reversed_at IS NULL;
$$;

REVOKE ALL ON FUNCTION public.receipt_amount_paid(uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------
-- Draft, edit, issue and void
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_create_receipt_draft(
    p_order_source text,
    p_order_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_enq public.enquiries%ROWTYPE;
    v_so public.sales_orders%ROWTYPE;
    v_id uuid;
    v_percent numeric;
    v_role text;
    v_recorded_by uuid;
    v_name text;
    v_count integer;
    v_enq_id bigint;
    v_so_id uuid;
BEGIN
    PERFORM public.assert_mebp_admin();

    IF p_order_source = 'website' THEN
        IF p_order_id IS NULL OR p_order_id !~ '^[0-9]{1,18}$' THEN
            RAISE EXCEPTION 'Invalid order.';
        END IF;
        SELECT * INTO v_enq FROM public.enquiries WHERE id = p_order_id::bigint;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'That order no longer exists.';
        END IF;
        IF v_enq.status = 'Cancelled' THEN
            RAISE EXCEPTION 'This order is cancelled.';
        END IF;
        v_enq_id := v_enq.id;
        v_role := 'website';
        v_recorded_by := NULL;
    ELSIF p_order_source = 'team' THEN
        IF p_order_id IS NULL OR p_order_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            RAISE EXCEPTION 'Invalid order.';
        END IF;
        SELECT * INTO v_so FROM public.sales_orders WHERE id = p_order_id::uuid;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'That order no longer exists.';
        END IF;
        IF v_so.status = 'Cancelled' THEN
            RAISE EXCEPTION 'This order is cancelled.';
        END IF;
        v_so_id := v_so.id;
        v_role := v_so.created_by_role;
        v_recorded_by := v_so.created_by;
        SELECT coalesce(nullif(btrim(p.full_name), ''), p.email) INTO v_name
        FROM public.profiles p WHERE p.id = v_so.created_by;
    ELSE
        RAISE EXCEPTION 'Unknown order type.';
    END IF;

    v_percent := public.resolve_discount_percent(v_recorded_by, v_role);

    IF p_order_source = 'website' THEN
        INSERT INTO public.receipts (
            order_source, enquiry_id, order_reference, customer_name, school_name,
            phone, location, recorded_by_role, default_discount_percent,
            discount_percent, created_by
        )
        VALUES (
            'website', v_enq.id, coalesce(v_enq.order_reference, 'ENQ-' || v_enq.id::text), v_enq.customer_name, v_enq.school_name,
            v_enq.phone, v_enq.location, 'website', v_percent, v_percent, (SELECT auth.uid())
        )
        RETURNING id INTO v_id;
    ELSE
        INSERT INTO public.receipts (
            order_source, sales_order_id, order_reference, customer_name, school_name,
            phone, location, recorded_by, recorded_by_name, recorded_by_role,
            default_discount_percent, discount_percent, created_by
        )
        VALUES (
            'team', v_so.id, v_so.order_reference, NULL, v_so.school_name,
            v_so.phone, v_so.location, v_so.created_by, v_name, v_so.created_by_role,
            v_percent, v_percent, (SELECT auth.uid())
        )
        RETURNING id INTO v_id;
    END IF;

    INSERT INTO public.receipt_lines (
        receipt_id, position, book_id, title, quantity_ordered, quantity_remaining,
        quantity_supplied, standard_price, unit_price
    )
    SELECT v_id,
           (row_number() OVER (ORDER BY l.line_title))::integer,
           l.line_book_id,
           l.line_title,
           l.qty_ordered,
           l.qty_ordered - l.qty_supplied,
           l.qty_ordered - l.qty_supplied,
           bp.standard_price,
           coalesce(bp.standard_price, 0)
    FROM public.order_lines_with_supply(v_enq_id, v_so_id) l
    LEFT JOIN public.book_prices bp ON bp.book_id = l.line_book_id
    WHERE l.qty_ordered - l.qty_supplied > 0;

    GET DIAGNOSTICS v_count = ROW_COUNT;
    IF v_count = 0 THEN
        RAISE EXCEPTION 'Everything on this order has already been supplied.';
    END IF;

    PERFORM public.recalculate_receipt(v_id);
    RETURN v_id;
END;
$$;

-- p_lines: [{"line_id": 12, "quantity_supplied": 3, "unit_price": 1500}]
CREATE OR REPLACE FUNCTION public.admin_update_receipt_draft(
    p_receipt_id uuid,
    p_discount_percent numeric,
    p_discount_reason text,
    p_notes text,
    p_lines jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_r public.receipts%ROWTYPE;
    v_l public.receipt_lines%ROWTYPE;
    v_item jsonb;
    v_qty integer;
    v_price numeric;
    v_override boolean;
    v_reason text := nullif(btrim(coalesce(p_discount_reason, '')), '');
BEGIN
    PERFORM public.assert_mebp_admin();

    SELECT * INTO v_r FROM public.receipts WHERE id = p_receipt_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That receipt no longer exists.';
    END IF;
    IF v_r.status <> 'draft' THEN
        RAISE EXCEPTION 'Only draft receipts can be edited.';
    END IF;

    IF p_discount_percent IS NULL OR p_discount_percent < 0 OR p_discount_percent > 100 THEN
        RAISE EXCEPTION 'A discount must be between 0 and 100 percent.';
    END IF;

    IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' THEN
        RAISE EXCEPTION 'The list of books is not valid.';
    END IF;

    v_override := round(p_discount_percent, 2) <> v_r.default_discount_percent;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
        IF jsonb_typeof(v_item) <> 'object'
           OR (v_item ->> 'line_id') IS NULL OR (v_item ->> 'line_id') !~ '^[0-9]{1,18}$'
           OR (v_item ->> 'quantity_supplied') IS NULL OR (v_item ->> 'quantity_supplied') !~ '^[0-9]{1,9}$'
           OR (v_item ->> 'unit_price') IS NULL OR (v_item ->> 'unit_price') !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$' THEN
            RAISE EXCEPTION 'Each book needs a valid quantity and price.';
        END IF;

        SELECT * INTO v_l
        FROM public.receipt_lines
        WHERE id = (v_item ->> 'line_id')::bigint AND receipt_id = p_receipt_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'One of the books is not on this receipt.';
        END IF;

        v_qty := (v_item ->> 'quantity_supplied')::integer;
        v_price := round((v_item ->> 'unit_price')::numeric, 2);

        IF v_qty > v_l.quantity_remaining THEN
            RAISE EXCEPTION 'Quantity supplied for "%" cannot be more than % (what is still owed).',
                v_l.title, v_l.quantity_remaining;
        END IF;

        IF v_qty > 0 AND (v_l.standard_price IS NULL OR v_price <> v_l.standard_price) THEN
            v_override := true;
        END IF;

        UPDATE public.receipt_lines
        SET quantity_supplied = v_qty, unit_price = v_price
        WHERE id = v_l.id;
    END LOOP;

    IF v_override AND (v_reason IS NULL OR char_length(v_reason) < 3) THEN
        RAISE EXCEPTION 'Explain why the price or discount differs from the standard.';
    END IF;

    UPDATE public.receipts
    SET discount_percent = round(p_discount_percent, 2),
        discount_reason = v_reason,
        notes = nullif(btrim(coalesce(p_notes, '')), ''),
        updated_at = now()
    WHERE id = p_receipt_id;

    PERFORM public.recalculate_receipt(p_receipt_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_discard_receipt_draft(p_receipt_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_status text;
BEGIN
    PERFORM public.assert_mebp_admin();

    SELECT r.status INTO v_status FROM public.receipts r WHERE r.id = p_receipt_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That receipt no longer exists.';
    END IF;
    IF v_status <> 'draft' THEN
        RAISE EXCEPTION 'Only draft receipts can be discarded.';
    END IF;

    DELETE FROM public.receipts WHERE id = p_receipt_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_issue_receipt(p_receipt_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_r public.receipts%ROWTYPE;
    v_l record;
    v_number text;
    v_before integer;
    v_after integer;
    v_unpriced integer;
BEGIN
    PERFORM public.assert_mebp_admin();

    SELECT * INTO v_r FROM public.receipts WHERE id = p_receipt_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That receipt no longer exists.';
    END IF;
    IF v_r.status <> 'draft' THEN
        RAISE EXCEPTION 'This receipt has already been issued.';
    END IF;

    DELETE FROM public.receipt_lines
    WHERE receipt_id = p_receipt_id AND quantity_supplied = 0;

    IF NOT EXISTS (SELECT 1 FROM public.receipt_lines l WHERE l.receipt_id = p_receipt_id) THEN
        RAISE EXCEPTION 'Enter a quantity supplied for at least one book.';
    END IF;

    SELECT count(*) INTO v_unpriced
    FROM public.receipt_lines l
    WHERE l.receipt_id = p_receipt_id AND l.unit_price <= 0;
    IF v_unpriced > 0 THEN
        RAISE EXCEPTION 'Set a price for every book being supplied.';
    END IF;

    PERFORM public.recalculate_receipt(p_receipt_id);

    v_number := 'MEBP-RCPT-'
        || to_char(now() AT TIME ZONE 'Africa/Lagos', 'YYYYMMDD')
        || '-' || lpad(nextval('public.receipt_number_seq')::text, 6, '0');

    UPDATE public.receipts
    SET status = 'issued',
        receipt_number = v_number,
        issued_by = (SELECT auth.uid()),
        issued_at = now(),
        updated_at = now()
    WHERE id = p_receipt_id;

    FOR v_l IN
        SELECT l.book_id, l.title, l.quantity_supplied
        FROM public.receipt_lines l
        WHERE l.receipt_id = p_receipt_id AND l.book_id IS NOT NULL
    LOOP
        SELECT s.quantity INTO v_before
        FROM public.book_stock s WHERE s.book_id = v_l.book_id FOR UPDATE;

        IF FOUND AND v_before IS NOT NULL THEN
            v_after := greatest(v_before - v_l.quantity_supplied, 0);

            UPDATE public.book_stock
            SET quantity = v_after, updated_at = now()
            WHERE book_id = v_l.book_id;

            INSERT INTO public.stock_movements (
                book_id, book_title, movement_type, quantity_before, quantity_after,
                quantity_change, reason, receipt_id, performed_by
            )
            VALUES (
                v_l.book_id, v_l.title, 'supply', v_before, v_after,
                v_after - v_before, 'Supplied on ' || v_number, p_receipt_id, (SELECT auth.uid())
            );

            IF v_after = 0 THEN
                UPDATE public.books SET in_stock = false
                WHERE id = v_l.book_id AND in_stock IS DISTINCT FROM false;
            END IF;
        END IF;
    END LOOP;

    PERFORM public.refresh_order_status(v_r.enquiry_id, v_r.sales_order_id);
    RETURN v_number;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_void_receipt(
    p_receipt_id uuid,
    p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_r public.receipts%ROWTYPE;
    v_l record;
    v_before integer;
    v_after integer;
    v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
BEGIN
    PERFORM public.assert_mebp_admin();

    IF v_reason IS NULL OR char_length(v_reason) < 3 THEN
        RAISE EXCEPTION 'Give a reason for voiding this receipt.';
    END IF;

    SELECT * INTO v_r FROM public.receipts WHERE id = p_receipt_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That receipt no longer exists.';
    END IF;
    IF v_r.status <> 'issued' THEN
        RAISE EXCEPTION 'Only issued receipts can be voided.';
    END IF;

    IF public.receipt_amount_paid(p_receipt_id) > 0 THEN
        RAISE EXCEPTION 'Reverse the payments recorded on this receipt before voiding it.';
    END IF;

    UPDATE public.receipts
    SET status = 'void',
        voided_by = (SELECT auth.uid()),
        voided_at = now(),
        void_reason = v_reason,
        updated_at = now()
    WHERE id = p_receipt_id;

    FOR v_l IN
        SELECT l.book_id, l.title, l.quantity_supplied
        FROM public.receipt_lines l
        WHERE l.receipt_id = p_receipt_id AND l.book_id IS NOT NULL
    LOOP
        SELECT s.quantity INTO v_before
        FROM public.book_stock s WHERE s.book_id = v_l.book_id FOR UPDATE;

        IF FOUND AND v_before IS NOT NULL THEN
            v_after := v_before + v_l.quantity_supplied;

            UPDATE public.book_stock
            SET quantity = v_after, updated_at = now()
            WHERE book_id = v_l.book_id;

            INSERT INTO public.stock_movements (
                book_id, book_title, movement_type, quantity_before, quantity_after,
                quantity_change, reason, receipt_id, performed_by
            )
            VALUES (
                v_l.book_id, v_l.title, 'supply_reversed', v_before, v_after,
                v_after - v_before, 'Receipt ' || v_r.receipt_number || ' voided',
                p_receipt_id, (SELECT auth.uid())
            );
        END IF;
    END LOOP;

    UPDATE public.payment_links
    SET status = 'cancelled'
    WHERE receipt_id = p_receipt_id AND status = 'pending';

    PERFORM public.refresh_order_status(v_r.enquiry_id, v_r.sales_order_id);
END;
$$;

-- ---------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------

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

    IF p_method NOT IN ('cash', 'pos', 'bank_transfer', 'other') THEN
        RAISE EXCEPTION 'Choose how the payment was made.';
    END IF;

    IF p_amount IS NULL OR p_amount <= 0 OR p_amount <> round(p_amount, 2) THEN
        RAISE EXCEPTION 'Enter a payment amount with no more than two decimal places.';
    END IF;

    v_balance := v_r.total - public.receipt_amount_paid(p_receipt_id);
    IF p_amount > v_balance THEN
        RAISE EXCEPTION 'That is more than the balance still owed (₦%).', to_char(v_balance, 'FM999,999,999,990.00');
    END IF;

    IF p_method IN ('pos', 'bank_transfer') AND (v_reference IS NULL OR char_length(v_reference) < 3) THEN
        RAISE EXCEPTION 'Enter the POS slip or transfer reference so this payment can be traced.';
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
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_register_payment_link(
    p_receipt_id uuid,
    p_reference text,
    p_amount numeric,
    p_email text,
    p_url text,
    p_access_code text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_r public.receipts%ROWTYPE;
    v_balance numeric;
    v_id uuid;
BEGIN
    PERFORM public.assert_mebp_admin();

    SELECT * INTO v_r FROM public.receipts WHERE id = p_receipt_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That receipt no longer exists.';
    END IF;
    IF v_r.status <> 'issued' THEN
        RAISE EXCEPTION 'Payment links can only be made for issued receipts.';
    END IF;

    v_balance := v_r.total - public.receipt_amount_paid(p_receipt_id);
    IF p_amount IS NULL OR p_amount <= 0 OR p_amount > v_balance THEN
        RAISE EXCEPTION 'The payment link amount must be more than zero and no more than the balance.';
    END IF;

    INSERT INTO public.payment_links (
        receipt_id, reference, amount, customer_email, authorization_url, access_code, created_by
    )
    VALUES (
        p_receipt_id, p_reference, round(p_amount, 2), p_email, p_url, p_access_code, (SELECT auth.uid())
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$$;

-- Called only by the server when Paystack confirms a payment. Returns the
-- new payment id, or NULL when nothing was recorded (already recorded,
-- unknown reference, or the amount did not match).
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

    RETURN v_id;
END;
$$;

DO $$
DECLARE
    f text;
BEGIN
    FOREACH f IN ARRAY ARRAY[
        'admin_create_receipt_draft(text, text)',
        'admin_update_receipt_draft(uuid, numeric, text, text, jsonb)',
        'admin_discard_receipt_draft(uuid)',
        'admin_issue_receipt(uuid)',
        'admin_void_receipt(uuid, text)',
        'admin_record_payment(uuid, numeric, text, text, text, timestamptz)',
        'admin_reverse_payment(uuid, text)',
        'admin_register_payment_link(uuid, text, numeric, text, text, text)'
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
