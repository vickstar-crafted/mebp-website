-- Fix for admin_create_book: books.id is a GENERATED ALWAYS identity column,
-- so the insert needs OVERRIDING SYSTEM VALUE.
-- Run this once in the Supabase SQL Editor. It only replaces one function.

CREATE OR REPLACE FUNCTION public.admin_create_book(
    p_title text,
    p_category_id bigint,
    p_description text,
    p_featured boolean,
    p_display_order integer
)
RETURNS TABLE (book_id bigint, book_slug text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_title text := btrim(coalesce(p_title, ''));
    v_category text;
    v_base text;
    v_slug text;
    v_n integer := 1;
    v_id bigint;
    v_order integer;
BEGIN
    PERFORM public.assert_mebp_admin();

    IF char_length(v_title) < 3 OR char_length(v_title) > 200 THEN
        RAISE EXCEPTION 'Enter a book title between 3 and 200 characters.';
    END IF;

    SELECT c.name INTO v_category FROM public.categories c WHERE c.id = p_category_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Choose a valid category.';
    END IF;

    v_base := btrim(regexp_replace(lower(v_title), '[^a-z0-9]+', '-', 'g'), '-');
    IF v_base = '' THEN
        v_base := 'book';
    END IF;

    v_slug := v_base;
    WHILE EXISTS (SELECT 1 FROM public.books b WHERE b.slug = v_slug) LOOP
        v_n := v_n + 1;
        v_slug := v_base || '-' || v_n;
    END LOOP;

    v_order := coalesce(
        p_display_order,
        (SELECT coalesce(max(b.display_order), 0) + 1 FROM public.books b)
    );
    v_id := nextval('public.books_new_id_seq');

    -- books.id is a GENERATED ALWAYS identity column, so an explicit id needs
    -- OVERRIDING SYSTEM VALUE. The id comes from books_new_id_seq, which was
    -- set above the highest existing id.
    INSERT INTO public.books (
        id, title, category_id, category_name, description,
        in_stock, featured, slug, display_order
    )
    OVERRIDING SYSTEM VALUE
    VALUES (
        v_id, v_title, p_category_id, v_category,
        nullif(btrim(coalesce(p_description, '')), ''),
        true, coalesce(p_featured, false), v_slug, v_order
    );

    RETURN QUERY SELECT v_id, v_slug;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_book(text, bigint, text, boolean, integer)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_book(text, bigint, text, boolean, integer)
    TO authenticated;
