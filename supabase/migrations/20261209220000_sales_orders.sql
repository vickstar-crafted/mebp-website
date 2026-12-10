-- =====================================================================
-- Staff and agent book orders
--
-- Staff and agents record orders for books only (no prices, discounts or
-- payments). Admin reviews every order and manages its status.
--
-- Additive migration: creates new objects only. Existing tables, data and
-- policies are not touched.
-- =====================================================================

CREATE SEQUENCE IF NOT EXISTS public.sales_orders_reference_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    MAXVALUE 999999999999
    CACHE 1;

CREATE TABLE IF NOT EXISTS public.sales_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_reference text NOT NULL,
    created_by uuid NOT NULL,
    created_by_role text NOT NULL,
    school_name text NOT NULL,
    phone text,
    location text,
    notes text,
    status text DEFAULT 'Pending' NOT NULL,
    total_books integer DEFAULT 0 NOT NULL,
    total_copies integer DEFAULT 0 NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    CONSTRAINT sales_orders_pkey PRIMARY KEY (id),
    CONSTRAINT sales_orders_reference_key UNIQUE (order_reference),
    CONSTRAINT sales_orders_created_by_fkey
        FOREIGN KEY (created_by) REFERENCES public.profiles (id),
    CONSTRAINT sales_orders_role_check
        CHECK (created_by_role IN ('staff', 'agent')),
    CONSTRAINT sales_orders_status_check
        CHECK (status IN ('Pending', 'Processing', 'Completed', 'Cancelled')),
    CONSTRAINT sales_orders_school_name_length
        CHECK (char_length(btrim(school_name)) BETWEEN 2 AND 200),
    CONSTRAINT sales_orders_phone_length
        CHECK (phone IS NULL OR char_length(phone) <= 30),
    CONSTRAINT sales_orders_location_length
        CHECK (location IS NULL OR char_length(location) <= 200),
    CONSTRAINT sales_orders_notes_length
        CHECK (notes IS NULL OR char_length(notes) <= 1000)
);

CREATE TABLE IF NOT EXISTS public.sales_order_items (
    id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    order_id uuid NOT NULL,
    book_id bigint NOT NULL,
    quantity integer NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    CONSTRAINT sales_order_items_pkey PRIMARY KEY (id),
    CONSTRAINT sales_order_items_order_fkey
        FOREIGN KEY (order_id) REFERENCES public.sales_orders (id) ON DELETE RESTRICT,
    CONSTRAINT sales_order_items_book_fkey
        FOREIGN KEY (book_id) REFERENCES public.books (id),
    CONSTRAINT sales_order_items_quantity_check
        CHECK (quantity BETWEEN 1 AND 100000),
    CONSTRAINT sales_order_items_unique_book UNIQUE (order_id, book_id)
);

CREATE INDEX IF NOT EXISTS sales_orders_created_by_idx
    ON public.sales_orders (created_by, created_at DESC);
CREATE INDEX IF NOT EXISTS sales_orders_created_at_idx
    ON public.sales_orders (created_at DESC);
CREATE INDEX IF NOT EXISTS sales_order_items_order_idx
    ON public.sales_order_items (order_id);

-- ---------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------

ALTER TABLE public.sales_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_order_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.sales_orders FROM anon, authenticated;
REVOKE ALL ON public.sales_order_items FROM anon, authenticated;

GRANT SELECT ON public.sales_orders TO authenticated;
GRANT UPDATE (status, updated_at) ON public.sales_orders TO authenticated;
GRANT SELECT ON public.sales_order_items TO authenticated;

-- Admin sees every order; staff and agents see only the orders they created.
CREATE POLICY "sales_orders_select_own_or_admin"
    ON public.sales_orders FOR SELECT TO authenticated
    USING (
        (SELECT public.is_mebp_admin())
        OR (
            created_by = (SELECT auth.uid())
            AND (
                (SELECT public.is_mebp_accepted_staff())
                OR (SELECT public.is_mebp_accepted_agent())
            )
        )
    );

-- Only the admin can change an order (status). Creation goes through
-- create_sales_order() below, so staff and agents have no insert policy.
CREATE POLICY "sales_orders_admin_update"
    ON public.sales_orders FOR UPDATE TO authenticated
    USING ((SELECT public.is_mebp_admin()))
    WITH CHECK ((SELECT public.is_mebp_admin()));

CREATE POLICY "sales_order_items_select_own_or_admin"
    ON public.sales_order_items FOR SELECT TO authenticated
    USING (
        (SELECT public.is_mebp_admin())
        OR EXISTS (
            SELECT 1
            FROM public.sales_orders o
            WHERE o.id = sales_order_items.order_id
              AND o.created_by = (SELECT auth.uid())
              AND (
                  (SELECT public.is_mebp_accepted_staff())
                  OR (SELECT public.is_mebp_accepted_agent())
              )
        )
    );

-- ---------------------------------------------------------------------
-- create_sales_order(): the only way staff and agents can create orders.
-- Validates the caller, the books and the quantities, and calculates the
-- totals on the server so they cannot be falsified from the browser.
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_sales_order(
    p_school_name text,
    p_phone text,
    p_location text,
    p_notes text,
    p_items jsonb
)
RETURNS TABLE (id uuid, order_reference text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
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

    v_reference :=
        'MEBP-SO-'
        || pg_catalog.to_char(pg_catalog.now(), 'YYYYMMDD')
        || '-'
        || pg_catalog.lpad(
            pg_catalog.nextval('public.sales_orders_reference_seq'::regclass)::text,
            6,
            '0'
        );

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

        -- A book listed twice is merged into one line.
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
$$;

ALTER FUNCTION public.create_sales_order(text, text, text, text, jsonb)
    OWNER TO postgres;

REVOKE ALL ON FUNCTION public.create_sales_order(text, text, text, text, jsonb)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_sales_order(text, text, text, text, jsonb)
    TO authenticated;
