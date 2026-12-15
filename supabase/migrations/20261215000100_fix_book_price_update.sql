-- =====================================================================
-- Fix: changing the price of a book that ALREADY has a price failed with
--   ERROR 42702: column reference "book_id" is ambiguous
--
-- admin_set_book_price() returns a table with columns named book_id and
-- standard_price. Inside the function those names are also variables, so
-- the UPDATE's "WHERE book_id = ..." could not tell the column from the
-- variable. Setting the FIRST price of a book (an INSERT) worked, but
-- editing an existing price did not.
--
-- The fix gives the table an alias so every column is named explicitly.
-- Nothing else in the function changes.
-- =====================================================================
CREATE OR REPLACE FUNCTION public.admin_set_book_price(
    p_book_id bigint,
    p_new_price numeric,
    p_change_reason text
)
RETURNS TABLE(book_id bigint, standard_price numeric, previous_price numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_admin_id uuid;
    v_previous_price numeric(14,2);
    v_new_price numeric(14,2);
BEGIN
    IF NOT public.is_mebp_admin() THEN
        RAISE EXCEPTION 'Only an active, accepted Admin can manage book prices.';
    END IF;

    v_admin_id := auth.uid();

    IF p_book_id IS NULL OR p_book_id < 1 THEN
        RAISE EXCEPTION 'Invalid book ID.';
    END IF;

    IF p_new_price IS NULL
       OR p_new_price <= 0
       OR p_new_price > 999999999999.99 THEN
        RAISE EXCEPTION 'Enter a valid price greater than zero.';
    END IF;

    IF p_new_price <> round(p_new_price, 2) THEN
        RAISE EXCEPTION 'Book prices cannot have more than two decimal places.';
    END IF;

    v_new_price := p_new_price::numeric(14,2);

    IF p_change_reason IS NULL
       OR length(trim(p_change_reason)) < 3
       OR length(trim(p_change_reason)) > 500 THEN
        RAISE EXCEPTION 'Provide a price change reason between 3 and 500 characters.';
    END IF;

    -- Serialize price changes for the same book.
    PERFORM 1
    FROM public.books AS b
    WHERE b.id = p_book_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'The selected book does not exist.';
    END IF;

    SELECT bp.standard_price
    INTO v_previous_price
    FROM public.book_prices AS bp
    WHERE bp.book_id = p_book_id
    FOR UPDATE;

    IF NOT FOUND THEN
        v_previous_price := NULL;

        INSERT INTO public.book_prices (
            book_id,
            standard_price,
            currency,
            updated_by
        )
        VALUES (
            p_book_id,
            v_new_price,
            'NGN',
            v_admin_id
        );
    ELSE
        IF v_previous_price = v_new_price THEN
            RAISE EXCEPTION 'The new price is identical to the current standard price.';
        END IF;

        UPDATE public.book_prices AS bp
        SET
            standard_price = v_new_price,
            updated_at = pg_catalog.now(),
            updated_by = v_admin_id
        WHERE bp.book_id = p_book_id;
    END IF;

    INSERT INTO public.book_price_history (
        book_id,
        previous_price,
        new_price,
        currency,
        change_reason,
        changed_by
    )
    VALUES (
        p_book_id,
        v_previous_price,
        v_new_price,
        'NGN',
        trim(p_change_reason),
        v_admin_id
    );

    RETURN QUERY
    SELECT p_book_id, v_new_price, v_previous_price;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_book_price(bigint, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_book_price(bigint, numeric, text) TO authenticated;
