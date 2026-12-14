-- =====================================================================
-- Invoice clerk
--
-- A new, very limited "clerk" role. A clerk can find an issued invoice and
-- print it for the customer to collect. A clerk can NOT see payments,
-- balances, debtors, reports, discount rules, notes, reasons, stock,
-- prices history or any other table.
--
-- The clerk works only through three narrow SECURITY DEFINER functions:
--   clerk_list_invoices   find invoices (search + pages)
--   clerk_get_invoice     one invoice, exactly what is printed on paper
--   clerk_record_print    count a print (who and when)
--
-- An invoice is an ISSUED receipt (void and draft ones are never shown).
-- It is called a Cash Sales Invoice when it is fully paid and a Credit
-- Invoice when something is still owed. Only that one word reaches the
-- clerk: never the amount paid, the balance or any payment detail.
-- =====================================================================

-- 1. The new role -------------------------------------------------------
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_role_check
    CHECK (role = ANY (ARRAY['admin'::text, 'staff'::text, 'agent'::text, 'clerk'::text]));

COMMENT ON COLUMN public.profiles.role IS
    'Admin-controlled role: admin, staff, agent or clerk (invoice printing only).';

-- Invitations: a clerk accepts an invitation the same way staff and agents do.
CREATE OR REPLACE FUNCTION public.activate_mebp_invited_profile()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    authenticated_email text;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN false;
    END IF;

    authenticated_email := lower(COALESCE(auth.jwt() ->> 'email', ''));
    IF authenticated_email = '' THEN
        RETURN false;
    END IF;

    UPDATE public.profiles
    SET is_active = true,
        invitation_status = 'accepted',
        updated_at = now()
    WHERE id = auth.uid()
      AND lower(email) = authenticated_email
      AND role IN ('staff', 'agent', 'clerk')
      AND is_active = false
      AND invitation_status = 'pending';

    RETURN FOUND;
END;
$$;

-- 2. Who is an active clerk? -------------------------------------------
CREATE OR REPLACE FUNCTION public.assert_mebp_clerk()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.role = 'clerk'
          AND p.is_active = true
          AND p.invitation_status = 'accepted'
    ) THEN
        RAISE EXCEPTION 'Invoice clerk access required.' USING ERRCODE = '42501';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_mebp_clerk() FROM PUBLIC, anon, authenticated;

-- 3. Record of every print (append only) ----------------------------------
CREATE TABLE IF NOT EXISTS public.invoice_prints (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    receipt_id uuid NOT NULL,
    printed_by uuid NOT NULL,
    printed_by_name text,
    printed_at timestamptz DEFAULT now() NOT NULL,
    CONSTRAINT invoice_prints_pkey PRIMARY KEY (id),
    CONSTRAINT invoice_prints_receipt_fkey
        FOREIGN KEY (receipt_id) REFERENCES public.receipts (id)
);

CREATE INDEX IF NOT EXISTS invoice_prints_receipt_idx
    ON public.invoice_prints (receipt_id, printed_at DESC);
CREATE INDEX IF NOT EXISTS invoice_prints_user_idx
    ON public.invoice_prints (printed_by, printed_at DESC);

ALTER TABLE public.invoice_prints ENABLE ROW LEVEL SECURITY;

CREATE POLICY invoice_prints_admin_select ON public.invoice_prints
    FOR SELECT TO authenticated
    USING (public.is_mebp_admin());

REVOKE ALL ON TABLE public.invoice_prints FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.invoice_prints TO authenticated;

CREATE OR REPLACE FUNCTION public.prevent_invoice_print_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
    RAISE EXCEPTION 'Invoice print records cannot be changed or deleted.';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_invoice_print_mutation() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER invoice_prints_no_change
    BEFORE UPDATE OR DELETE ON public.invoice_prints
    FOR EACH ROW EXECUTE FUNCTION public.prevent_invoice_print_mutation();

-- 4. Find invoices -----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.clerk_list_invoices(
    p_search text DEFAULT NULL,
    p_limit integer DEFAULT 20,
    p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_s text;
    v_pat text;
    v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
    v_offset integer := least(greatest(coalesce(p_offset, 0), 0), 100000);
    v_total integer;
    v_rows jsonb;
BEGIN
    PERFORM public.assert_mebp_clerk();

    v_s := left(btrim(coalesce(p_search, '')), 60);
    v_pat := '%' || replace(replace(replace(v_s, '\', '\\'), '%', '\%'), '_', '\_') || '%';

    SELECT count(*) INTO v_total
    FROM public.receipts r
    WHERE r.status = 'issued'
      AND (v_s = ''
           OR r.receipt_number ILIKE v_pat ESCAPE '\'
           OR r.school_name ILIKE v_pat ESCAPE '\'
           OR r.customer_name ILIKE v_pat ESCAPE '\'
           OR r.order_reference ILIKE v_pat ESCAPE '\');

    SELECT coalesce(jsonb_agg(x.j ORDER BY x.ord DESC, x.rid), '[]'::jsonb) INTO v_rows
    FROM (
        SELECT r.issued_at AS ord, r.id AS rid,
               jsonb_build_object(
                   'id', r.id,
                   'invoice_number', r.receipt_number,
                   'issued_at', r.issued_at,
                   'order_reference', r.order_reference,
                   'school_name', r.school_name,
                   'customer_name', r.customer_name,
                   'total', r.total,
                   'kind', CASE WHEN coalesce((
                                SELECT sum(pm.amount) FROM public.payments pm
                                WHERE pm.receipt_id = r.id AND pm.reversed_at IS NULL), 0) >= r.total
                                THEN 'cash' ELSE 'credit' END,
                   'print_count', (SELECT count(*) FROM public.invoice_prints ip WHERE ip.receipt_id = r.id),
                   'last_printed_at', (SELECT max(ip.printed_at) FROM public.invoice_prints ip WHERE ip.receipt_id = r.id)
               ) AS j
        FROM public.receipts r
        WHERE r.status = 'issued'
          AND (v_s = ''
               OR r.receipt_number ILIKE v_pat ESCAPE '\'
               OR r.school_name ILIKE v_pat ESCAPE '\'
               OR r.customer_name ILIKE v_pat ESCAPE '\'
               OR r.order_reference ILIKE v_pat ESCAPE '\')
        ORDER BY r.issued_at DESC NULLS LAST, r.id
        LIMIT v_limit OFFSET v_offset
    ) x;

    RETURN jsonb_build_object('total', v_total, 'rows', v_rows);
END;
$$;

-- 5. One invoice, exactly what is printed ----------------------------------
CREATE OR REPLACE FUNCTION public.clerk_get_invoice(p_receipt_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    r public.receipts%ROWTYPE;
    v_paid numeric;
    v_lines jsonb;
    v_prints integer;
BEGIN
    PERFORM public.assert_mebp_clerk();

    SELECT * INTO r FROM public.receipts WHERE id = p_receipt_id AND status = 'issued';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That invoice was not found.';
    END IF;

    SELECT coalesce(sum(pm.amount), 0) INTO v_paid
    FROM public.payments pm
    WHERE pm.receipt_id = r.id AND pm.reversed_at IS NULL;

    SELECT coalesce(jsonb_agg(jsonb_build_object(
               'title', l.title,
               'quantity', l.quantity_supplied,
               'unit_price', l.unit_price,
               'amount', l.line_total) ORDER BY l.position, l.id), '[]'::jsonb)
      INTO v_lines
    FROM public.receipt_lines l
    WHERE l.receipt_id = r.id AND l.quantity_supplied > 0;

    SELECT count(*) INTO v_prints FROM public.invoice_prints ip WHERE ip.receipt_id = r.id;

    RETURN jsonb_build_object(
        'id', r.id,
        'invoice_number', r.receipt_number,
        'issued_at', r.issued_at,
        'order_reference', r.order_reference,
        'school_name', r.school_name,
        'customer_name', r.customer_name,
        'phone', r.phone,
        'location', r.location,
        'kind', CASE WHEN v_paid >= r.total THEN 'cash' ELSE 'credit' END,
        'due_date', CASE WHEN v_paid >= r.total THEN NULL ELSE r.payment_due_date END,
        'lines', v_lines,
        'subtotal', r.subtotal,
        'discount_percent', r.discount_percent,
        'discount_amount', r.discount_amount,
        'total', r.total,
        'currency', r.currency,
        'print_count', v_prints
    );
END;
$$;

-- 6. Count a print ----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.clerk_record_print(p_receipt_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_user uuid := auth.uid();
    v_name text;
    v_recent integer;
    v_count integer;
BEGIN
    PERFORM public.assert_mebp_clerk();

    IF NOT EXISTS (SELECT 1 FROM public.receipts r WHERE r.id = p_receipt_id AND r.status = 'issued') THEN
        RAISE EXCEPTION 'That invoice was not found.';
    END IF;

    SELECT count(*) INTO v_recent
    FROM public.invoice_prints ip
    WHERE ip.printed_by = v_user AND ip.printed_at > now() - interval '1 minute';
    IF v_recent >= 30 THEN
        RAISE EXCEPTION 'Too many prints in a short time. Please wait a minute.';
    END IF;

    SELECT coalesce(p.full_name, p.email) INTO v_name FROM public.profiles p WHERE p.id = v_user;

    INSERT INTO public.invoice_prints (receipt_id, printed_by, printed_by_name)
    VALUES (p_receipt_id, v_user, v_name);

    SELECT count(*) INTO v_count FROM public.invoice_prints ip WHERE ip.receipt_id = p_receipt_id;
    RETURN v_count;
END;
$$;

-- 7. Who may call them ---------------------------------------------------------
REVOKE ALL ON FUNCTION public.clerk_list_invoices(text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.clerk_get_invoice(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.clerk_record_print(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clerk_list_invoices(text, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clerk_get_invoice(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clerk_record_print(uuid) TO authenticated;
