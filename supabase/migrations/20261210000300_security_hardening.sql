-- =============================================================================
-- Security hardening (December 2026 audit)
--
-- 1. Least-privilege table grants for the public (anon) and signed-in roles.
-- 2. Internal trigger functions are no longer callable through the API.
-- 3. The public checkout function gets input limits and abuse limits.
-- 4. The database itself enforces "only one administrator".
-- 5. Storage buckets only accept images of a sensible size.
--
-- Safe to run once. Nothing here deletes data.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Table privileges
--    Row-level security already blocks these actions, but a privilege that is
--    never needed should not exist. TRUNCATE in particular is not covered by
--    row-level security at all.
-- ---------------------------------------------------------------------------
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE DELETE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

-- The public website only ever reads categories.
REVOKE INSERT, UPDATE ON public.categories FROM anon, authenticated;

-- New tables start with no access for anon / authenticated. Every future
-- migration must grant exactly what it needs.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    REVOKE ALL ON SEQUENCES FROM anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Trigger functions are internal. Triggers keep working; only direct calls
--    through the API are removed.
-- ---------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.guard_payment_change()                    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_receipt_change()                    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_receipt_line_change()               FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.prevent_immutable_row_change()            FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.prevent_school_status_history_mutation()  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Public checkout
-- ---------------------------------------------------------------------------

-- An old, unused overload with a mutable search_path.
DROP FUNCTION IF EXISTS public.create_complete_order(text, text, text, text, integer, integer);

CREATE INDEX IF NOT EXISTS enquiries_created_at_idx
    ON public.enquiries (created_at);
CREATE INDEX IF NOT EXISTS enquiries_phone_created_at_idx
    ON public.enquiries (phone, created_at);

CREATE OR REPLACE FUNCTION public.create_complete_order(
    p_customer_name text,
    p_phone text,
    p_school_name text,
    p_location text,
    p_total_books integer,
    p_total_copies integer,
    p_items jsonb
)
RETURNS TABLE(id bigint, order_reference text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    new_order_id bigint;
    new_reference text;
    item jsonb;

    v_book_id bigint;
    v_quantity integer;
    v_in_stock boolean;

    v_book_id_numeric numeric;
    v_quantity_numeric numeric;

    v_book_ids bigint[] := ARRAY[]::bigint[];
    v_book_count bigint := 0;
    v_copy_count numeric := 0;
BEGIN
    -- Customer details, with sensible limits so the table cannot be filled
    -- with huge values.
    IF p_customer_name IS NULL
       OR char_length(btrim(p_customer_name)) NOT BETWEEN 2 AND 120 THEN
        RAISE EXCEPTION 'Please provide a valid customer name.';
    END IF;

    IF p_phone IS NULL
       OR char_length(btrim(p_phone)) NOT BETWEEN 7 AND 40
       OR char_length(pg_catalog.regexp_replace(p_phone, '\D', '', 'g')) < 7 THEN
        RAISE EXCEPTION 'Please provide a valid phone number.';
    END IF;

    IF p_school_name IS NOT NULL
       AND char_length(btrim(p_school_name)) > 200 THEN
        RAISE EXCEPTION 'The school name is too long.';
    END IF;

    IF p_location IS NOT NULL
       AND char_length(btrim(p_location)) > 500 THEN
        RAISE EXCEPTION 'The delivery address is too long.';
    END IF;

    -- Submitted totals.
    IF p_total_books IS NULL OR p_total_books < 1 THEN
        RAISE EXCEPTION 'An order must contain at least one book.';
    END IF;

    IF p_total_copies IS NULL OR p_total_copies < 1 THEN
        RAISE EXCEPTION 'Total copies must be greater than zero.';
    END IF;

    -- The items array.
    IF p_items IS NULL THEN
        RAISE EXCEPTION 'Order items are required.';
    END IF;

    IF pg_catalog.jsonb_typeof(p_items) <> 'array' THEN
        RAISE EXCEPTION 'Order items must be an array.';
    END IF;

    IF pg_catalog.jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'An order must contain at least one item.';
    END IF;

    IF pg_catalog.jsonb_array_length(p_items) > 200 THEN
        RAISE EXCEPTION 'An order cannot contain more than 200 different books.';
    END IF;

    -- Abuse limits. Public checkout has no sign-in, so these are the guard
    -- against a bot flooding the order list.
    IF (
        SELECT count(*)
        FROM public.enquiries AS e
        WHERE e.phone = btrim(p_phone)
          AND e.created_at > pg_catalog.now() - interval '1 hour'
    ) >= 5 THEN
        RAISE EXCEPTION 'Too many orders were sent from this phone number. Please wait a while, or contact MEBP on WhatsApp.';
    END IF;

    IF (
        SELECT count(*)
        FROM public.enquiries AS e
        WHERE e.created_at > pg_catalog.now() - interval '10 minutes'
    ) >= 100 THEN
        RAISE EXCEPTION 'We are receiving a lot of orders right now. Please try again in a few minutes.';
    END IF;

    -- Validate every item before creating the enquiry.
    FOR item IN
        SELECT value
        FROM pg_catalog.jsonb_array_elements(p_items)
    LOOP
        IF pg_catalog.jsonb_typeof(item) <> 'object' THEN
            RAISE EXCEPTION 'Each order item must be an object.';
        END IF;

        IF NOT (item ? 'id') OR NOT (item ? 'quantity') THEN
            RAISE EXCEPTION 'Each item must contain a book ID and quantity.';
        END IF;

        IF pg_catalog.jsonb_typeof(item->'id') <> 'number'
           OR (item->>'id') !~ '^[0-9]{1,18}$' THEN
            RAISE EXCEPTION 'Invalid book ID.';
        END IF;

        IF pg_catalog.jsonb_typeof(item->'quantity') <> 'number'
           OR (item->>'quantity') !~ '^[0-9]{1,9}$' THEN
            RAISE EXCEPTION 'Invalid book quantity.';
        END IF;

        v_book_id_numeric := (item->>'id')::numeric;
        v_quantity_numeric := (item->>'quantity')::numeric;

        IF v_book_id_numeric < 1 THEN
            RAISE EXCEPTION 'Book ID is outside the supported range.';
        END IF;

        IF v_quantity_numeric < 1 OR v_quantity_numeric > 10000 THEN
            RAISE EXCEPTION 'The quantity for one book must be between 1 and 10,000.';
        END IF;

        v_book_id := v_book_id_numeric::bigint;
        v_quantity := v_quantity_numeric::integer;

        IF v_book_id = ANY(v_book_ids) THEN
            RAISE EXCEPTION 'Duplicate books are not allowed in an order.';
        END IF;

        v_book_ids := pg_catalog.array_append(v_book_ids, v_book_id);

        SELECT b.in_stock
        INTO v_in_stock
        FROM public.books AS b
        WHERE b.id = v_book_id
        FOR SHARE;

        IF NOT FOUND OR v_in_stock IS DISTINCT FROM true THEN
            RAISE EXCEPTION 'Book ID % is unavailable for ordering.', v_book_id;
        END IF;

        v_book_count := v_book_count + 1;
        v_copy_count := v_copy_count + v_quantity;
    END LOOP;

    IF v_book_count <> p_total_books THEN
        RAISE EXCEPTION 'The submitted book total does not match the order items.';
    END IF;

    IF v_copy_count <> p_total_copies THEN
        RAISE EXCEPTION 'The submitted copy total does not match the order items.';
    END IF;

    INSERT INTO public.enquiries (
        customer_name,
        phone,
        school_name,
        location,
        total_books,
        total_copies,
        status
    )
    VALUES (
        btrim(p_customer_name),
        btrim(p_phone),
        NULLIF(btrim(p_school_name), ''),
        NULLIF(btrim(p_location), ''),
        p_total_books,
        p_total_copies,
        'Pending'
    )
    RETURNING
        public.enquiries.id,
        public.enquiries.order_reference
    INTO
        new_order_id,
        new_reference;

    FOR item IN
        SELECT value
        FROM pg_catalog.jsonb_array_elements(p_items)
    LOOP
        INSERT INTO public.enquiry_items (enquiry_id, book_id, quantity)
        VALUES (
            new_order_id,
            (item->>'id')::bigint,
            (item->>'quantity')::integer
        );
    END LOOP;

    RETURN QUERY
    SELECT new_order_id, new_reference;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_complete_order(text, text, text, text, integer, integer, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_complete_order(text, text, text, text, integer, integer, jsonb) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. One administrator, enforced by the database
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS profiles_single_admin_uidx
    ON public.profiles ((role))
    WHERE role = 'admin';

-- ---------------------------------------------------------------------------
-- 5. Storage: images only, with a size limit
-- ---------------------------------------------------------------------------
UPDATE storage.buckets
SET file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id = 'book-covers';

UPDATE storage.buckets
SET file_size_limit = 52428800,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id = 'book-covers-originals';
