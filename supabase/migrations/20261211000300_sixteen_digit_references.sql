-- =====================================================================
-- 16-digit references for website orders, staff/agent orders and receipts.
--
-- Format (always exactly 16 digits, digits only):
--   digit 1      : type  (1 = website order, 2 = staff/agent order, 3 = receipt)
--   digits 2-7   : the date in Lagos time, YYMMDD
--   digits 8-16  : nine random digits
--
-- Only NEW records get the new format. Records that already exist keep
-- their old numbers (an issued receipt can never be changed).
-- Nothing here is a secret: who can see an order or receipt is decided by
-- the row rules, never by knowing its number.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.generate_reference(p_kind integer)
RETURNS text
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
    v_date text := pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'Africa/Lagos', 'YYMMDD');
    v_ref text;
    v_tries integer := 0;
BEGIN
    IF p_kind IS NULL OR p_kind NOT IN (1, 2, 3) THEN
        RAISE EXCEPTION 'Unknown reference type.';
    END IF;

    LOOP
        v_tries := v_tries + 1;
        v_ref := p_kind::text
              || v_date
              || pg_catalog.lpad(pg_catalog.floor(pg_catalog.random() * 1000000000)::bigint::text, 9, '0');

        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.enquiries e WHERE e.order_reference = v_ref)
              AND NOT EXISTS (SELECT 1 FROM public.sales_orders s WHERE s.order_reference = v_ref)
              AND NOT EXISTS (SELECT 1 FROM public.receipts r WHERE r.receipt_number = v_ref);

        IF v_tries >= 20 THEN
            RAISE EXCEPTION 'Could not create a reference. Please try again.';
        END IF;
    END LOOP;

    RETURN v_ref;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_reference(integer) FROM PUBLIC, anon, authenticated;

-- Website orders (this is the column default on public.enquiries).
CREATE OR REPLACE FUNCTION public.generate_order_reference()
RETURNS text
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
    RETURN public.generate_reference(1);
END;
$$;

-- Staff and agent orders.
CREATE OR REPLACE FUNCTION public.create_sales_order(p_school_name text, p_phone text, p_location text, p_notes text, p_items jsonb)
 RETURNS TABLE(id uuid, order_reference text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_user_id uuid := auth.uid();
    v_role text;
    v_order_id uuid;
    v_reference text;
    v_item jsonb;
    v_book_id bigint;
    v_quantity integer;
    v_in_stock boolean;
    v_found boolean;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.';
    END IF;

    SELECT p.role
    INTO v_role
    FROM public.profiles p
    WHERE p.id = v_user_id
      AND p.is_active = true
      AND p.invitation_status = 'accepted'
      AND p.role IN ('staff', 'agent');

    IF v_role IS NULL THEN
        RAISE EXCEPTION 'Only active, accepted staff or agents can create orders.';
    END IF;

    IF p_school_name IS NULL
       OR char_length(btrim(p_school_name)) < 2
       OR char_length(btrim(p_school_name)) > 200 THEN
        RAISE EXCEPTION 'Please enter the school or customer name (2 to 200 characters).';
    END IF;

    IF p_phone IS NOT NULL AND char_length(btrim(p_phone)) > 30 THEN
        RAISE EXCEPTION 'Phone number cannot exceed 30 characters.';
    END IF;

    IF p_location IS NOT NULL AND char_length(btrim(p_location)) > 200 THEN
        RAISE EXCEPTION 'Location cannot exceed 200 characters.';
    END IF;

    IF p_notes IS NOT NULL AND char_length(btrim(p_notes)) > 1000 THEN
        RAISE EXCEPTION 'Notes cannot exceed 1000 characters.';
    END IF;

    IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items) <> 'array' THEN
        RAISE EXCEPTION 'Order items must be a list.';
    END IF;

    IF pg_catalog.jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'An order must contain at least one book.';
    END IF;

    IF pg_catalog.jsonb_array_length(p_items) > 200 THEN
        RAISE EXCEPTION 'An order cannot contain more than 200 different books.';
    END IF;

    v_reference := public.generate_reference(2);

    INSERT INTO public.sales_orders (
        order_reference,
        created_by,
        created_by_role,
        school_name,
        phone,
        location,
        notes
    )
    VALUES (
        v_reference,
        v_user_id,
        v_role,
        btrim(p_school_name),
        NULLIF(btrim(COALESCE(p_phone, '')), ''),
        NULLIF(btrim(COALESCE(p_location, '')), ''),
        NULLIF(btrim(COALESCE(p_notes, '')), '')
    )
    RETURNING public.sales_orders.id INTO v_order_id;

    FOR v_item IN
        SELECT value FROM pg_catalog.jsonb_array_elements(p_items)
    LOOP
        IF pg_catalog.jsonb_typeof(v_item) <> 'object'
           OR NOT (v_item ? 'id')
           OR NOT (v_item ? 'quantity')
           OR pg_catalog.jsonb_typeof(v_item -> 'id') <> 'number'
           OR pg_catalog.jsonb_typeof(v_item -> 'quantity') <> 'number'
           OR (v_item ->> 'id') !~ '^[0-9]{1,18}$'
           OR (v_item ->> 'quantity') !~ '^[0-9]{1,6}$' THEN
            RAISE EXCEPTION 'Each item needs a valid book and quantity.';
        END IF;

        v_book_id := (v_item ->> 'id')::bigint;
        v_quantity := (v_item ->> 'quantity')::integer;

        IF v_quantity < 1 OR v_quantity > 100000 THEN
            RAISE EXCEPTION 'Quantity must be between 1 and 100,000.';
        END IF;

        SELECT true, COALESCE(b.in_stock, true)
        INTO v_found, v_in_stock
        FROM public.books b
        WHERE b.id = v_book_id;

        IF v_found IS NOT TRUE THEN
            RAISE EXCEPTION 'One of the selected books no longer exists.';
        END IF;

        IF v_in_stock = false THEN
            RAISE EXCEPTION 'One of the selected books is currently out of stock.';
        END IF;

        INSERT INTO public.sales_order_items (order_id, book_id, quantity)
        VALUES (v_order_id, v_book_id, v_quantity)
        ON CONFLICT (order_id, book_id)
        DO UPDATE SET quantity = public.sales_order_items.quantity + EXCLUDED.quantity;
    END LOOP;

    UPDATE public.sales_orders o
    SET
        total_books = t.books,
        total_copies = t.copies
    FROM (
        SELECT count(*)::integer AS books, sum(i.quantity)::integer AS copies
        FROM public.sales_order_items i
        WHERE i.order_id = v_order_id
    ) t
    WHERE o.id = v_order_id;

    RETURN QUERY
    SELECT v_order_id, v_reference;
END;
$function$;

-- Receipts (the number is created at the moment a receipt is issued).
CREATE OR REPLACE FUNCTION public.admin_issue_receipt(p_receipt_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

    v_number := public.generate_reference(3);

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
$function$;

-- Keep exactly the access the functions already had.
REVOKE ALL ON FUNCTION public.generate_order_reference() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_sales_order(text, text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_sales_order(text, text, text, text, jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_issue_receipt(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_issue_receipt(uuid) TO authenticated;
