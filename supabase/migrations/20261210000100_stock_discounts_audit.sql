-- =====================================================================
-- Stock counts, availability control, discounts and the audit log
--
-- * audit_logs: permanent record of important actions, written by
--   database triggers so it cannot be skipped from the browser.
-- * book_stock / stock_movements: optional stock counts. A book with no
--   count is "Not counted". Counts are never assumed.
-- * discount_rules / discount_overrides: staff 20%, agent 25% by default.
-- * admin_* functions: the only way books, stock and discounts change.
--
-- Additive. Existing tables only gain audit triggers.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.assert_mebp_admin()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
    IF NOT (SELECT public.is_mebp_admin()) THEN
        RAISE EXCEPTION 'Administrator access required.'
            USING ERRCODE = '42501';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_mebp_admin() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    actor_id uuid,
    actor_label text DEFAULT 'System' NOT NULL,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id text,
    summary text NOT NULL,
    details jsonb,
    CONSTRAINT audit_logs_pkey PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS audit_logs_created_at_idx
    ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_entity_idx
    ON public.audit_logs (entity_type, entity_id);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_logs FROM anon, authenticated;
GRANT SELECT ON public.audit_logs TO authenticated;

CREATE POLICY "audit_logs_admin_select"
    ON public.audit_logs FOR SELECT TO authenticated
    USING ((SELECT public.is_mebp_admin()));

CREATE OR REPLACE FUNCTION public.prevent_immutable_row_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
    RAISE EXCEPTION '% records cannot be changed or deleted.', TG_TABLE_NAME
        USING ERRCODE = '42501';
END;
$$;

CREATE OR REPLACE TRIGGER audit_logs_immutable
    BEFORE UPDATE OR DELETE ON public.audit_logs
    FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_row_change();

CREATE OR REPLACE FUNCTION public.write_audit_log(
    p_action text,
    p_entity_type text,
    p_entity_id text,
    p_summary text,
    p_details jsonb DEFAULT NULL,
    p_actor uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_actor uuid := coalesce(p_actor, (SELECT auth.uid()));
    v_label text;
BEGIN
    IF v_actor IS NOT NULL THEN
        SELECT coalesce(nullif(btrim(p.full_name), ''), p.email) || ' (' || p.role || ')'
        INTO v_label
        FROM public.profiles p
        WHERE p.id = v_actor;
    END IF;

    INSERT INTO public.audit_logs (
        actor_id, actor_label, action, entity_type, entity_id, summary, details
    )
    VALUES (
        v_actor,
        coalesce(
            v_label,
            CASE WHEN v_actor IS NULL THEN 'System' ELSE 'Unknown user' END
        ),
        p_action,
        p_entity_type,
        p_entity_id,
        p_summary,
        p_details
    );
END;
$$;

REVOKE ALL ON FUNCTION public.write_audit_log(text, text, text, text, jsonb, uuid)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.write_audit_log(text, text, text, text, jsonb, uuid)
    TO service_role;

-- One trigger function records inserts, updates (with before/after values)
-- and deletes for every table it is attached to.
CREATE OR REPLACE FUNCTION public.audit_row_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_new jsonb;
    v_old jsonb;
    v_row jsonb;
    v_changes jsonb := '{}'::jsonb;
    v_key text;
    v_id text;
    v_label text;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_row := to_jsonb(OLD);
    ELSE
        v_row := to_jsonb(NEW);
    END IF;

    v_id := coalesce(v_row->>'id', v_row->>'role', v_row->>'profile_id', v_row->>'book_id');
    v_label := coalesce(
        v_row->>'title', v_row->>'order_reference', v_row->>'receipt_number',
        v_row->>'email', v_row->>'name', v_row->>'role', v_id
    );

    IF TG_OP = 'INSERT' THEN
        PERFORM public.write_audit_log(
            'created', TG_TABLE_NAME, v_id,
            TG_TABLE_NAME || ' created: ' || coalesce(v_label, ''), v_row
        );
        RETURN NEW;
    END IF;

    IF TG_OP = 'DELETE' THEN
        PERFORM public.write_audit_log(
            'deleted', TG_TABLE_NAME, v_id,
            TG_TABLE_NAME || ' deleted: ' || coalesce(v_label, ''), v_row
        );
        RETURN OLD;
    END IF;

    v_old := to_jsonb(OLD);
    v_new := v_row;

    FOR v_key IN SELECT jsonb_object_keys(v_new) LOOP
        IF v_key <> 'updated_at'
           AND (v_new -> v_key) IS DISTINCT FROM (v_old -> v_key) THEN
            v_changes := v_changes || jsonb_build_object(
                v_key,
                jsonb_build_object('from', v_old -> v_key, 'to', v_new -> v_key)
            );
        END IF;
    END LOOP;

    IF v_changes = '{}'::jsonb THEN
        RETURN NEW;
    END IF;

    PERFORM public.write_audit_log(
        'updated', TG_TABLE_NAME, v_id,
        TG_TABLE_NAME || ' ' || coalesce(v_label, '') || ' changed: ' ||
            (SELECT string_agg(k, ', ') FROM jsonb_object_keys(v_changes) AS k),
        v_changes
    );
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.audit_row_change() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER audit_books
    AFTER INSERT OR UPDATE OR DELETE ON public.books
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

CREATE OR REPLACE TRIGGER audit_profiles
    AFTER INSERT OR UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

CREATE OR REPLACE TRIGGER audit_enquiries
    AFTER UPDATE ON public.enquiries
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

CREATE OR REPLACE TRIGGER audit_sales_orders
    AFTER UPDATE ON public.sales_orders
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

CREATE OR REPLACE TRIGGER audit_agent_schools
    AFTER INSERT OR UPDATE ON public.agent_schools
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

-- ---------------------------------------------------------------------
-- Stock counts (optional, never assumed)
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.book_stock (
    book_id bigint NOT NULL,
    quantity integer,
    low_stock_threshold integer DEFAULT 10 NOT NULL,
    counted_at timestamptz,
    counted_by uuid,
    updated_at timestamptz DEFAULT now() NOT NULL,
    CONSTRAINT book_stock_pkey PRIMARY KEY (book_id),
    CONSTRAINT book_stock_book_fkey
        FOREIGN KEY (book_id) REFERENCES public.books (id) ON DELETE CASCADE,
    CONSTRAINT book_stock_quantity_check CHECK (quantity IS NULL OR quantity >= 0),
    CONSTRAINT book_stock_threshold_check CHECK (low_stock_threshold >= 0)
);

CREATE TABLE IF NOT EXISTS public.stock_movements (
    id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    book_id bigint NOT NULL,
    book_title text NOT NULL,
    movement_type text NOT NULL,
    quantity_before integer,
    quantity_after integer NOT NULL,
    quantity_change integer,
    reason text,
    receipt_id uuid,
    performed_by uuid NOT NULL,
    CONSTRAINT stock_movements_pkey PRIMARY KEY (id),
    CONSTRAINT stock_movements_type_check
        CHECK (movement_type IN ('count', 'adjustment', 'supply', 'supply_reversed'))
);

CREATE INDEX IF NOT EXISTS stock_movements_book_idx
    ON public.stock_movements (book_id, created_at DESC);

CREATE OR REPLACE TRIGGER stock_movements_immutable
    BEFORE UPDATE OR DELETE ON public.stock_movements
    FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_row_change();

ALTER TABLE public.book_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.book_stock FROM anon, authenticated;
REVOKE ALL ON public.stock_movements FROM anon, authenticated;
GRANT SELECT ON public.book_stock TO authenticated;
GRANT SELECT ON public.stock_movements TO authenticated;

CREATE POLICY "book_stock_admin_select"
    ON public.book_stock FOR SELECT TO authenticated
    USING ((SELECT public.is_mebp_admin()));
CREATE POLICY "stock_movements_admin_select"
    ON public.stock_movements FOR SELECT TO authenticated
    USING ((SELECT public.is_mebp_admin()));

-- ---------------------------------------------------------------------
-- Discounts
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.discount_rules (
    role text NOT NULL,
    default_percent numeric(5,2) NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    updated_by uuid,
    CONSTRAINT discount_rules_pkey PRIMARY KEY (role),
    CONSTRAINT discount_rules_role_check CHECK (role IN ('staff', 'agent', 'website')),
    CONSTRAINT discount_rules_percent_check
        CHECK (default_percent >= 0 AND default_percent <= 100)
);

INSERT INTO public.discount_rules (role, default_percent) VALUES
    ('staff', 20),
    ('agent', 25),
    ('website', 0)
ON CONFLICT (role) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.discount_overrides (
    profile_id uuid NOT NULL,
    percent numeric(5,2) NOT NULL,
    note text,
    updated_at timestamptz DEFAULT now() NOT NULL,
    updated_by uuid,
    CONSTRAINT discount_overrides_pkey PRIMARY KEY (profile_id),
    CONSTRAINT discount_overrides_profile_fkey
        FOREIGN KEY (profile_id) REFERENCES public.profiles (id) ON DELETE CASCADE,
    CONSTRAINT discount_overrides_percent_check
        CHECK (percent >= 0 AND percent <= 100)
);

ALTER TABLE public.discount_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discount_overrides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.discount_rules FROM anon, authenticated;
REVOKE ALL ON public.discount_overrides FROM anon, authenticated;
GRANT SELECT ON public.discount_rules TO authenticated;
GRANT SELECT ON public.discount_overrides TO authenticated;

CREATE POLICY "discount_rules_admin_select"
    ON public.discount_rules FOR SELECT TO authenticated
    USING ((SELECT public.is_mebp_admin()));
CREATE POLICY "discount_overrides_admin_select"
    ON public.discount_overrides FOR SELECT TO authenticated
    USING ((SELECT public.is_mebp_admin()));

CREATE OR REPLACE TRIGGER audit_discount_rules
    AFTER INSERT OR UPDATE OR DELETE ON public.discount_rules
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

CREATE OR REPLACE TRIGGER audit_discount_overrides
    AFTER INSERT OR UPDATE OR DELETE ON public.discount_overrides
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

-- The discount that applies by default: a personal override first, then the
-- role's standard rate, then nothing.
CREATE OR REPLACE FUNCTION public.resolve_discount_percent(
    p_profile_id uuid,
    p_role text
)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
    SELECT coalesce(
        (SELECT o.percent FROM public.discount_overrides o WHERE o.profile_id = p_profile_id),
        (SELECT r.default_percent FROM public.discount_rules r WHERE r.role = p_role),
        0
    );
$$;

REVOKE ALL ON FUNCTION public.resolve_discount_percent(uuid, text)
    FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_discount_rule(
    p_role text,
    p_percent numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
    PERFORM public.assert_mebp_admin();

    IF p_role NOT IN ('staff', 'agent', 'website') THEN
        RAISE EXCEPTION 'Unknown discount group.';
    END IF;

    IF p_percent IS NULL OR p_percent < 0 OR p_percent > 100 THEN
        RAISE EXCEPTION 'A discount must be between 0 and 100 percent.';
    END IF;

    UPDATE public.discount_rules
    SET default_percent = round(p_percent, 2),
        updated_at = now(),
        updated_by = (SELECT auth.uid())
    WHERE role = p_role;
END;
$$;

-- p_percent NULL removes the personal override.
CREATE OR REPLACE FUNCTION public.admin_set_discount_override(
    p_profile_id uuid,
    p_percent numeric,
    p_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
    PERFORM public.assert_mebp_admin();

    IF NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = p_profile_id AND p.role IN ('staff', 'agent')
    ) THEN
        RAISE EXCEPTION 'Choose a staff member or agent.';
    END IF;

    IF p_percent IS NULL THEN
        DELETE FROM public.discount_overrides WHERE profile_id = p_profile_id;
        RETURN;
    END IF;

    IF p_percent < 0 OR p_percent > 100 THEN
        RAISE EXCEPTION 'A discount must be between 0 and 100 percent.';
    END IF;

    INSERT INTO public.discount_overrides (profile_id, percent, note, updated_by)
    VALUES (p_profile_id, round(p_percent, 2), nullif(btrim(coalesce(p_note, '')), ''), (SELECT auth.uid()))
    ON CONFLICT (profile_id) DO UPDATE
    SET percent = EXCLUDED.percent,
        note = EXCLUDED.note,
        updated_at = now(),
        updated_by = EXCLUDED.updated_by;
END;
$$;

-- ---------------------------------------------------------------------
-- Book management (books have no direct write access for anyone)
-- ---------------------------------------------------------------------

CREATE SEQUENCE IF NOT EXISTS public.books_new_id_seq;
SELECT setval(
    'public.books_new_id_seq',
    (SELECT coalesce(max(id), 0) + 1 FROM public.books),
    false
);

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

CREATE OR REPLACE FUNCTION public.admin_update_book(
    p_book_id bigint,
    p_title text,
    p_category_id bigint,
    p_description text,
    p_featured boolean,
    p_display_order integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_title text := btrim(coalesce(p_title, ''));
    v_category text;
BEGIN
    PERFORM public.assert_mebp_admin();

    IF char_length(v_title) < 3 OR char_length(v_title) > 200 THEN
        RAISE EXCEPTION 'Enter a book title between 3 and 200 characters.';
    END IF;

    SELECT c.name INTO v_category FROM public.categories c WHERE c.id = p_category_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Choose a valid category.';
    END IF;

    UPDATE public.books
    SET title = v_title,
        category_id = p_category_id,
        category_name = v_category,
        description = nullif(btrim(coalesce(p_description, '')), ''),
        featured = coalesce(p_featured, false),
        display_order = coalesce(p_display_order, display_order)
    WHERE id = p_book_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'That book no longer exists.';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_book_availability(
    p_book_id bigint,
    p_in_stock boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
    PERFORM public.assert_mebp_admin();

    IF p_in_stock IS NULL THEN
        RAISE EXCEPTION 'Choose in stock or out of stock.';
    END IF;

    UPDATE public.books SET in_stock = p_in_stock WHERE id = p_book_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'That book no longer exists.';
    END IF;
END;
$$;

-- Returns the slug so the app can remove the cover image too.
CREATE OR REPLACE FUNCTION public.admin_delete_book(p_book_id bigint)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_slug text;
BEGIN
    PERFORM public.assert_mebp_admin();

    SELECT b.slug INTO v_slug FROM public.books b WHERE b.id = p_book_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That book no longer exists.';
    END IF;

    IF EXISTS (SELECT 1 FROM public.enquiry_items i WHERE i.book_id = p_book_id)
       OR EXISTS (SELECT 1 FROM public.sales_order_items i WHERE i.book_id = p_book_id) THEN
        RAISE EXCEPTION 'This book has been ordered, so it cannot be deleted. Mark it out of stock instead.';
    END IF;

    IF EXISTS (SELECT 1 FROM public.book_prices p WHERE p.book_id = p_book_id)
       OR EXISTS (SELECT 1 FROM public.book_price_history h WHERE h.book_id = p_book_id) THEN
        RAISE EXCEPTION 'This book has a price history, so it cannot be deleted. Mark it out of stock instead.';
    END IF;

    DELETE FROM public.books WHERE id = p_book_id;
    RETURN v_slug;
END;
$$;

-- Records a stock count or an adjustment. A count of zero also marks the
-- book out of stock on the website.
CREATE OR REPLACE FUNCTION public.admin_set_stock(
    p_book_id bigint,
    p_quantity integer,
    p_type text,
    p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_title text;
    v_before integer;
    v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
BEGIN
    PERFORM public.assert_mebp_admin();

    IF p_quantity IS NULL OR p_quantity < 0 OR p_quantity > 10000000 THEN
        RAISE EXCEPTION 'Enter a quantity of zero or more.';
    END IF;

    IF p_type NOT IN ('count', 'adjustment') THEN
        RAISE EXCEPTION 'Unknown stock change.';
    END IF;

    SELECT b.title INTO v_title FROM public.books b WHERE b.id = p_book_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That book no longer exists.';
    END IF;

    SELECT s.quantity INTO v_before
    FROM public.book_stock s WHERE s.book_id = p_book_id FOR UPDATE;

    IF p_type = 'adjustment' THEN
        IF v_before IS NULL THEN
            RAISE EXCEPTION 'Count this book first, then adjustments can be recorded.';
        END IF;
        IF v_reason IS NULL OR char_length(v_reason) < 3 THEN
            RAISE EXCEPTION 'Give a reason for the adjustment.';
        END IF;
    END IF;

    INSERT INTO public.book_stock (book_id, quantity, counted_at, counted_by, updated_at)
    VALUES (p_book_id, p_quantity, now(), (SELECT auth.uid()), now())
    ON CONFLICT (book_id) DO UPDATE
    SET quantity = EXCLUDED.quantity,
        counted_at = CASE WHEN p_type = 'count' THEN now() ELSE public.book_stock.counted_at END,
        counted_by = CASE WHEN p_type = 'count' THEN (SELECT auth.uid()) ELSE public.book_stock.counted_by END,
        updated_at = now();

    INSERT INTO public.stock_movements (
        book_id, book_title, movement_type, quantity_before,
        quantity_after, quantity_change, reason, performed_by
    )
    VALUES (
        p_book_id, v_title, p_type, v_before, p_quantity,
        CASE WHEN v_before IS NULL THEN NULL ELSE p_quantity - v_before END,
        coalesce(v_reason, 'Stock count'), (SELECT auth.uid())
    );

    IF p_quantity = 0 THEN
        UPDATE public.books SET in_stock = false
        WHERE id = p_book_id AND in_stock IS DISTINCT FROM false;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_stock_threshold(
    p_book_id bigint,
    p_threshold integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
    PERFORM public.assert_mebp_admin();

    IF p_threshold IS NULL OR p_threshold < 0 OR p_threshold > 1000000 THEN
        RAISE EXCEPTION 'Enter a warning level of zero or more.';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.books b WHERE b.id = p_book_id) THEN
        RAISE EXCEPTION 'That book no longer exists.';
    END IF;

    INSERT INTO public.book_stock (book_id, low_stock_threshold)
    VALUES (p_book_id, p_threshold)
    ON CONFLICT (book_id) DO UPDATE
    SET low_stock_threshold = EXCLUDED.low_stock_threshold, updated_at = now();
END;
$$;

DO $$
DECLARE
    f text;
BEGIN
    FOREACH f IN ARRAY ARRAY[
        'admin_set_discount_rule(text, numeric)',
        'admin_set_discount_override(uuid, numeric, text)',
        'admin_create_book(text, bigint, text, boolean, integer)',
        'admin_update_book(bigint, text, bigint, text, boolean, integer)',
        'admin_set_book_availability(bigint, boolean)',
        'admin_delete_book(bigint)',
        'admin_set_stock(bigint, integer, text, text)',
        'admin_set_stock_threshold(bigint, integer)'
    ] LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
    END LOOP;
END;
$$;
