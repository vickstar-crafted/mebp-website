-- =====================================================================
-- Offline invoice clerk
--
-- The clerk can keep working when there is no power or internet.
--
--   1. Online, in the morning, the clerk "gets today's work"
--      (clerk_offline_pack): the office's issued invoices of the last 21
--      days, the locked book list with prices, and a block of invoice
--      numbers that only this clerk may use.
--   2. Offline, the clerk prints office invoices, or creates a counter
--      invoice by choosing books and quantities and, if needed, typing a
--      discount percentage with a short reason. Prices, totals and
--      numbers can not be typed in. A discount above the limit set in
--      offline_max_discount_percent() is flagged for the admin.
--   3. Online again, at the end of the day, the clerk sends everything
--      (clerk_offline_sync). The server re-checks every price, title and
--      number, and flags anything odd for the admin.
--
-- The device is not trusted. The server decides what is true:
--   * invoice numbers are allocated by the server, one block per clerk
--   * numbers must be used in order; a skipped number becomes "missing"
--     and stops new numbers until the admin has looked at it
--   * prices must be prices the server really gave this clerk
--   * book titles always come from the server, never from the device
--
-- The clerk still sees no payments, balances, reports or notes.
-- Additive: nothing existing is changed.
-- =====================================================================

-- 1. Numbers ---------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.offline_invoice_seq
    START WITH 1 INCREMENT BY 1 NO MINVALUE MAXVALUE 9999999999999999 CACHE 1;
REVOKE ALL ON SEQUENCE public.offline_invoice_seq FROM PUBLIC, anon, authenticated;

-- 2. Tables ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.offline_syncs (
    id uuid NOT NULL,
    clerk_id uuid NOT NULL,
    clerk_name text,
    synced_at timestamptz NOT NULL DEFAULT now(),
    device_label text,
    invoices_count integer NOT NULL DEFAULT 0,
    voided_count integer NOT NULL DEFAULT 0,
    prints_count integer NOT NULL DEFAULT 0,
    flagged_count integer NOT NULL DEFAULT 0,
    missing_count integer NOT NULL DEFAULT 0,
    rejected_count integer NOT NULL DEFAULT 0,
    CONSTRAINT offline_syncs_pkey PRIMARY KEY (id),
    CONSTRAINT offline_syncs_clerk_fkey FOREIGN KEY (clerk_id) REFERENCES public.profiles (id)
);
CREATE INDEX IF NOT EXISTS offline_syncs_clerk_idx ON public.offline_syncs (clerk_id, synced_at DESC);

CREATE TABLE IF NOT EXISTS public.offline_invoices (
    number text NOT NULL,
    seq bigint NOT NULL,
    clerk_id uuid NOT NULL,
    allocated_at timestamptz NOT NULL DEFAULT now(),
    status text NOT NULL DEFAULT 'allocated',
    customer_name text,
    printed_at_claimed timestamptz,
    print_count integer NOT NULL DEFAULT 0,
    void_reason text,
    synced_at timestamptz,
    sync_id uuid,
    subtotal numeric(14,2),
    discount_percent numeric(5,2) NOT NULL DEFAULT 0,
    discount_amount numeric(14,2) NOT NULL DEFAULT 0,
    discount_reason text,
    total numeric(14,2),
    flags text[] NOT NULL DEFAULT '{}',
    review_status text NOT NULL DEFAULT 'pending',
    reviewed_by uuid,
    reviewed_at timestamptz,
    review_note text,
    CONSTRAINT offline_invoices_pkey PRIMARY KEY (number),
    CONSTRAINT offline_invoices_seq_key UNIQUE (seq),
    CONSTRAINT offline_invoices_clerk_fkey FOREIGN KEY (clerk_id) REFERENCES public.profiles (id),
    CONSTRAINT offline_invoices_sync_fkey FOREIGN KEY (sync_id) REFERENCES public.offline_syncs (id),
    CONSTRAINT offline_invoices_status_check CHECK (status IN ('allocated', 'used', 'voided', 'missing')),
    CONSTRAINT offline_invoices_review_check CHECK (review_status IN ('pending', 'accepted', 'rejected'))
);
CREATE INDEX IF NOT EXISTS offline_invoices_clerk_idx ON public.offline_invoices (clerk_id, seq);
CREATE INDEX IF NOT EXISTS offline_invoices_review_idx ON public.offline_invoices (review_status, status);

CREATE TABLE IF NOT EXISTS public.offline_invoice_lines (
    id bigint GENERATED ALWAYS AS IDENTITY,
    invoice_number text NOT NULL,
    position integer NOT NULL,
    book_id bigint NOT NULL,
    title text NOT NULL,
    quantity integer NOT NULL,
    unit_price numeric(14,2) NOT NULL,
    line_total numeric(14,2) NOT NULL,
    CONSTRAINT offline_invoice_lines_pkey PRIMARY KEY (id),
    CONSTRAINT offline_invoice_lines_invoice_fkey FOREIGN KEY (invoice_number) REFERENCES public.offline_invoices (number),
    CONSTRAINT offline_invoice_lines_qty_check CHECK (quantity BETWEEN 1 AND 100000)
);
CREATE INDEX IF NOT EXISTS offline_invoice_lines_invoice_idx ON public.offline_invoice_lines (invoice_number, position);

-- What prices the server handed out, so a changed price can be spotted later.
CREATE TABLE IF NOT EXISTS public.offline_pack_downloads (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    clerk_id uuid NOT NULL,
    downloaded_at timestamptz NOT NULL DEFAULT now(),
    prices jsonb NOT NULL,
    CONSTRAINT offline_pack_downloads_pkey PRIMARY KEY (id),
    CONSTRAINT offline_pack_downloads_clerk_fkey FOREIGN KEY (clerk_id) REFERENCES public.profiles (id)
);
CREATE INDEX IF NOT EXISTS offline_pack_downloads_idx ON public.offline_pack_downloads (clerk_id, downloaded_at DESC);

-- 3. Access: nobody writes directly; only the admin can read ----------------
ALTER TABLE public.offline_syncs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offline_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offline_invoice_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offline_pack_downloads ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.offline_syncs, public.offline_invoices,
              public.offline_invoice_lines, public.offline_pack_downloads
    FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.offline_syncs, public.offline_invoices, public.offline_invoice_lines
    TO authenticated;

CREATE POLICY "offline_syncs_admin_select" ON public.offline_syncs
    FOR SELECT TO authenticated USING ((SELECT public.is_mebp_admin()));
CREATE POLICY "offline_invoices_admin_select" ON public.offline_invoices
    FOR SELECT TO authenticated USING ((SELECT public.is_mebp_admin()));
CREATE POLICY "offline_invoice_lines_admin_select" ON public.offline_invoice_lines
    FOR SELECT TO authenticated USING ((SELECT public.is_mebp_admin()));

-- 4. Records can not be rewritten -------------------------------------------
CREATE OR REPLACE FUNCTION public.offline_invoice_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Offline invoices cannot be deleted.' USING ERRCODE = '42501';
    END IF;
    -- Once reported, only the admin's review fields may change.
    IF OLD.status IN ('used', 'voided') AND (
           NEW.number IS DISTINCT FROM OLD.number
        OR NEW.seq IS DISTINCT FROM OLD.seq
        OR NEW.clerk_id IS DISTINCT FROM OLD.clerk_id
        OR NEW.status IS DISTINCT FROM OLD.status
        OR NEW.customer_name IS DISTINCT FROM OLD.customer_name
        OR NEW.total IS DISTINCT FROM OLD.total
        OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
        OR NEW.discount_percent IS DISTINCT FROM OLD.discount_percent
        OR NEW.discount_amount IS DISTINCT FROM OLD.discount_amount
        OR NEW.discount_reason IS DISTINCT FROM OLD.discount_reason
        OR NEW.print_count IS DISTINCT FROM OLD.print_count
        OR NEW.void_reason IS DISTINCT FROM OLD.void_reason
        OR NEW.flags IS DISTINCT FROM OLD.flags
    ) THEN
        RAISE EXCEPTION 'A reported invoice cannot be changed.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.offline_invoice_guard() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER offline_invoices_guard
    BEFORE UPDATE OR DELETE ON public.offline_invoices
    FOR EACH ROW EXECUTE FUNCTION public.offline_invoice_guard();

CREATE OR REPLACE TRIGGER offline_invoice_lines_immutable
    BEFORE UPDATE OR DELETE ON public.offline_invoice_lines
    FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_row_change();

-- The highest discount (percent) a clerk may give without being flagged.
-- To change it later, replace this one function.
CREATE OR REPLACE FUNCTION public.offline_max_discount_percent()
RETURNS numeric
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $$ SELECT 30::numeric $$;
REVOKE ALL ON FUNCTION public.offline_max_discount_percent() FROM PUBLIC, anon, authenticated;

-- 5. Get today's work (online) ------------------------------------------------
CREATE OR REPLACE FUNCTION public.clerk_offline_pack()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_user uuid := auth.uid();
    v_open integer;
    v_need integer;
    v_blocked text := NULL;
    v_pending_missing integer;
    v_date text := to_char(now() AT TIME ZONE 'Africa/Lagos', 'YYYYMMDD');
    v_prices jsonb;
    v_books jsonb;
    v_invoices jsonb;
    v_numbers jsonb;
BEGIN
    PERFORM public.assert_mebp_clerk();
    PERFORM pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text, 0));

    IF (SELECT count(*) FROM public.offline_pack_downloads d
        WHERE d.clerk_id = v_user AND d.downloaded_at > now() - interval '1 hour') >= 20 THEN
        RAISE EXCEPTION 'Too many downloads. Please wait a few minutes.';
    END IF;

    -- Numbers that were skipped must be explained by the admin first.
    SELECT count(*) INTO v_pending_missing
    FROM public.offline_invoices i
    WHERE i.clerk_id = v_user AND i.status = 'missing' AND i.review_status = 'pending';

    SELECT count(*) INTO v_open
    FROM public.offline_invoices i
    WHERE i.clerk_id = v_user AND i.status = 'allocated';

    IF v_pending_missing > 0 THEN
        v_blocked := 'Some invoice numbers are missing. The administrator must check them before you can get new numbers.';
    ELSIF v_open < 15 THEN
        v_need := 30 - v_open;
        INSERT INTO public.offline_invoices (number, seq, clerk_id)
        SELECT 'MEBP-CI-' || v_date || '-' || lpad(x.s::text, 16, '0'), x.s, v_user
        FROM (SELECT nextval('public.offline_invoice_seq') AS s FROM generate_series(1, v_need)) x;
    END IF;

    SELECT coalesce(jsonb_agg(i.number ORDER BY i.seq), '[]'::jsonb) INTO v_numbers
    FROM public.offline_invoices i
    WHERE i.clerk_id = v_user AND i.status = 'allocated';

    SELECT coalesce(jsonb_object_agg(b.id::text, bp.standard_price), '{}'::jsonb),
           coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'price', bp.standard_price)
                              ORDER BY b.title), '[]'::jsonb)
      INTO v_prices, v_books
    FROM public.books b
    JOIN public.book_prices bp ON bp.book_id = b.id;

    SELECT coalesce(jsonb_agg(t.inv ORDER BY t.issued_at DESC), '[]'::jsonb) INTO v_invoices
    FROM (
        SELECT r.issued_at,
               jsonb_build_object(
                   'id', r.id,
                   'invoice_number', r.receipt_number,
                   'issued_at', r.issued_at,
                   'order_reference', r.order_reference,
                   'school_name', r.school_name,
                   'customer_name', r.customer_name,
                   'phone', r.phone,
                   'location', r.location,
                   'kind', CASE WHEN coalesce((SELECT sum(pm.amount) FROM public.payments pm
                                               WHERE pm.receipt_id = r.id AND pm.reversed_at IS NULL), 0) >= r.total
                                THEN 'cash' ELSE 'credit' END,
                   'due_date', CASE WHEN coalesce((SELECT sum(pm.amount) FROM public.payments pm
                                                   WHERE pm.receipt_id = r.id AND pm.reversed_at IS NULL), 0) >= r.total
                                    THEN NULL ELSE r.payment_due_date END,
                   'lines', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                                 'title', l.title, 'quantity', l.quantity_supplied,
                                 'unit_price', l.unit_price, 'amount', l.line_total)
                                 ORDER BY l.position, l.id), '[]'::jsonb)
                             FROM public.receipt_lines l
                             WHERE l.receipt_id = r.id AND l.quantity_supplied > 0),
                   'subtotal', r.subtotal,
                   'discount_percent', r.discount_percent,
                   'discount_amount', r.discount_amount,
                   'total', r.total,
                   'currency', r.currency,
                   'print_count', (SELECT count(*) FROM public.invoice_prints ip WHERE ip.receipt_id = r.id)
               ) AS inv
        FROM public.receipts r
        WHERE r.status = 'issued' AND r.issued_at > now() - interval '21 days'
        ORDER BY r.issued_at DESC
        LIMIT 200
    ) t;

    INSERT INTO public.offline_pack_downloads (clerk_id, prices) VALUES (v_user, v_prices);

    RETURN jsonb_build_object(
        'server_time', now(),
        'numbers', v_numbers,
        'books', v_books,
        'invoices', v_invoices,
        'blocked_reason', v_blocked,
        'max_discount_percent', public.offline_max_discount_percent()
    );
END;
$$;

-- 6. Send everything back (online) ---------------------------------------------
CREATE OR REPLACE FUNCTION public.clerk_offline_sync(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_user uuid := auth.uid();
    v_name text;
    v_sync uuid;
    v_label text;
    inv jsonb;
    ln jsonb;
    pr jsonb;
    i public.offline_invoices%ROWTYPE;
    v_num text;
    v_flags text[];
    v_pos integer;
    v_subtotal numeric;
    v_total numeric;
    v_qty numeric;
    v_price numeric;
    v_book bigint;
    v_title text;
    v_time timestamptz;
    v_pc integer;
    v_cust text;
    v_reason text;
    v_disc numeric;
    v_disc_amt numeric;
    v_disc_reason text;
    v_max bigint;
    v_rejected jsonb := '[]'::jsonb;
    n_used integer := 0; n_void integer := 0; n_prints integer := 0;
    n_flagged integer := 0; n_missing integer := 0; n_rej integer := 0;
    v_receipt uuid;
    v_cnt integer;
    v_last timestamptz;
BEGIN
    PERFORM public.assert_mebp_clerk();
    PERFORM pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text, 1));

    IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object'
       OR octet_length(p_payload::text) > 600000 THEN
        RAISE EXCEPTION 'The data sent was not valid.';
    END IF;
    IF jsonb_typeof(coalesce(p_payload -> 'invoices', '[]'::jsonb)) <> 'array'
       OR jsonb_typeof(coalesce(p_payload -> 'prints', '[]'::jsonb)) <> 'array' THEN
        RAISE EXCEPTION 'The data sent was not valid.';
    END IF;
    IF jsonb_array_length(coalesce(p_payload -> 'invoices', '[]'::jsonb)) > 100
       OR jsonb_array_length(coalesce(p_payload -> 'prints', '[]'::jsonb)) > 300 THEN
        RAISE EXCEPTION 'Too many items in one send. Send again after this one.';
    END IF;

    BEGIN
        v_sync := (p_payload ->> 'batch_id')::uuid;
    EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'The data sent was not valid.';
    END;
    IF v_sync IS NULL THEN
        RAISE EXCEPTION 'The data sent was not valid.';
    END IF;

    -- The same batch sent twice (a lost reply) is answered, not repeated.
    IF EXISTS (SELECT 1 FROM public.offline_syncs s WHERE s.id = v_sync) THEN
        IF NOT EXISTS (SELECT 1 FROM public.offline_syncs s WHERE s.id = v_sync AND s.clerk_id = v_user) THEN
            RAISE EXCEPTION 'The data sent was not valid.';
        END IF;
        RETURN jsonb_build_object('sync_id', v_sync, 'already_received', true);
    END IF;

    IF (SELECT count(*) FROM public.offline_syncs s
        WHERE s.clerk_id = v_user AND s.synced_at > now() - interval '1 hour') >= 20 THEN
        RAISE EXCEPTION 'Too many sends. Please wait a few minutes.';
    END IF;

    SELECT coalesce(nullif(btrim(p.full_name), ''), p.email) INTO v_name
    FROM public.profiles p WHERE p.id = v_user;
    v_label := left(btrim(coalesce(p_payload ->> 'device_label', '')), 60);

    INSERT INTO public.offline_syncs (id, clerk_id, clerk_name, device_label)
    VALUES (v_sync, v_user, v_name, nullif(v_label, ''));

    -- A. Counter invoices created offline ------------------------------------
    FOR inv IN SELECT value FROM jsonb_array_elements(coalesce(p_payload -> 'invoices', '[]'::jsonb))
    LOOP
        v_num := NULL;
        BEGIN
            IF jsonb_typeof(inv) <> 'object' THEN
                RAISE EXCEPTION 'Not a valid invoice.';
            END IF;
            v_num := left(btrim(coalesce(inv ->> 'number', '')), 40);

            SELECT * INTO i FROM public.offline_invoices x
            WHERE x.number = v_num AND x.clerk_id = v_user FOR UPDATE;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'This number was not given to you.';
            END IF;
            IF i.status IN ('used', 'voided') THEN
                RAISE EXCEPTION 'This number was already reported.';
            END IF;

            v_flags := coalesce(i.flags, ARRAY[]::text[]);
            IF i.status = 'missing' THEN
                v_flags := v_flags || 'reported_late'::text;
            END IF;

            v_time := NULL;
            IF inv ? 'printed_at' AND jsonb_typeof(inv -> 'printed_at') = 'string' THEN
                v_time := (inv ->> 'printed_at')::timestamptz;
            END IF;
            IF v_time IS NOT NULL THEN
                IF v_time < i.allocated_at - interval '5 minutes' THEN
                    v_flags := v_flags || 'time_before_number_was_given'::text;
                END IF;
                IF v_time > now() + interval '10 minutes' THEN
                    v_flags := v_flags || 'time_in_future'::text;
                END IF;
                IF now() - v_time > interval '36 hours' THEN
                    v_flags := v_flags || 'late_sync'::text;
                END IF;
            END IF;

            IF coalesce((inv ->> 'voided')::boolean, false) THEN
                v_reason := left(btrim(coalesce(inv ->> 'void_reason', '')), 200);
                IF length(v_reason) < 3 THEN
                    RAISE EXCEPTION 'Give a reason for cancelling this invoice.';
                END IF;
                UPDATE public.offline_invoices
                SET status = 'voided', void_reason = v_reason, synced_at = now(), sync_id = v_sync,
                    printed_at_claimed = v_time, flags = v_flags,
                    print_count = least(greatest(coalesce((inv ->> 'print_count')::integer, 0), 0), 50)
                WHERE number = v_num;
                n_void := n_void + 1;
                IF array_length(v_flags, 1) IS NOT NULL THEN n_flagged := n_flagged + 1; END IF;
                CONTINUE;
            END IF;

            v_cust := left(btrim(coalesce(inv ->> 'customer_name', '')), 120);
            IF length(v_cust) < 2 THEN
                RAISE EXCEPTION 'A customer name is needed.';
            END IF;
            IF coalesce(jsonb_typeof(inv -> 'lines'), '') <> 'array'
               OR coalesce(jsonb_array_length(inv -> 'lines'), 0) NOT BETWEEN 1 AND 40 THEN
                RAISE EXCEPTION 'An invoice needs between 1 and 40 books.';
            END IF;
            v_pc := least(greatest(coalesce((inv ->> 'print_count')::integer, 1), 0), 50);
            IF v_pc >= 3 THEN
                v_flags := v_flags || 'printed_many_times'::text;
            END IF;

            v_disc := 0;
            IF inv ? 'discount_percent' AND jsonb_typeof(inv -> 'discount_percent') <> 'null' THEN
                IF jsonb_typeof(inv -> 'discount_percent') <> 'number' THEN
                    RAISE EXCEPTION 'The discount was not valid.';
                END IF;
                v_disc := (inv ->> 'discount_percent')::numeric;
                IF v_disc < 0 OR v_disc > 100 OR v_disc <> round(v_disc, 2) THEN
                    RAISE EXCEPTION 'The discount was not valid.';
                END IF;
            END IF;
            v_disc_reason := nullif(left(btrim(coalesce(inv ->> 'discount_reason', '')), 120), '');

            v_pos := 0; v_subtotal := 0;
            -- Save the header first (lines refer to it); the status becomes 'used' only at the end
            UPDATE public.offline_invoices
            SET customer_name = v_cust, synced_at = now(), sync_id = v_sync,
                printed_at_claimed = v_time, print_count = v_pc
            WHERE number = v_num;

            FOR ln IN SELECT value FROM jsonb_array_elements(inv -> 'lines')
            LOOP
                IF jsonb_typeof(ln) <> 'object'
                   OR jsonb_typeof(ln -> 'quantity') <> 'number'
                   OR jsonb_typeof(ln -> 'unit_price') <> 'number'
                   OR jsonb_typeof(ln -> 'book_id') <> 'number' THEN
                    RAISE EXCEPTION 'A book line was not valid.';
                END IF;
                v_qty := (ln ->> 'quantity')::numeric;
                v_price := (ln ->> 'unit_price')::numeric;
                v_book := (ln ->> 'book_id')::bigint;
                IF v_qty <> trunc(v_qty) OR v_qty < 1 OR v_qty > 100000 THEN
                    RAISE EXCEPTION 'A quantity was not valid.';
                END IF;
                IF v_price <> round(v_price, 2) OR v_price <= 0 OR v_price >= 100000000 THEN
                    RAISE EXCEPTION 'A price was not valid.';
                END IF;
                SELECT b.title INTO v_title FROM public.books b WHERE b.id = v_book;
                IF v_title IS NULL THEN
                    RAISE EXCEPTION 'A book was not found.';
                END IF;

                -- Was this a price the server gave this clerk lately?
                IF NOT EXISTS (
                    SELECT 1 FROM public.offline_pack_downloads d
                    WHERE d.clerk_id = v_user
                      AND d.downloaded_at > now() - interval '14 days'
                      AND (d.prices ->> v_book::text) IS NOT NULL
                      AND (d.prices ->> v_book::text)::numeric = v_price
                ) THEN
                    IF NOT ('price_not_from_pack' = ANY (v_flags)) THEN
                        v_flags := v_flags || 'price_not_from_pack'::text;
                    END IF;
                END IF;

                v_pos := v_pos + 1;
                v_subtotal := v_subtotal + v_qty * v_price;
                INSERT INTO public.offline_invoice_lines
                    (invoice_number, position, book_id, title, quantity, unit_price, line_total)
                VALUES (v_num, v_pos, v_book, v_title, v_qty::integer, v_price, v_qty * v_price);
            END LOOP;

            v_disc_amt := round(v_subtotal * v_disc / 100, 2);
            v_total := v_subtotal - v_disc_amt;
            IF v_disc > public.offline_max_discount_percent() THEN
                v_flags := v_flags || 'discount_over_limit'::text;
            END IF;
            IF v_disc > 0 AND (v_disc_reason IS NULL OR length(v_disc_reason) < 3) THEN
                v_flags := v_flags || 'discount_without_reason'::text;
            END IF;
            UPDATE public.offline_invoices
            SET status = 'used', subtotal = v_subtotal, discount_percent = v_disc, discount_amount = v_disc_amt,
                discount_reason = CASE WHEN v_disc > 0 THEN v_disc_reason ELSE NULL END,
                total = v_total, flags = v_flags
            WHERE number = v_num;
            n_used := n_used + 1;
            IF array_length(v_flags, 1) IS NOT NULL THEN n_flagged := n_flagged + 1; END IF;
        EXCEPTION
            WHEN raise_exception THEN
                n_rej := n_rej + 1;
                v_rejected := v_rejected || jsonb_build_object('number', v_num, 'reason', left(SQLERRM, 120));
            WHEN OTHERS THEN
                n_rej := n_rej + 1;
                v_rejected := v_rejected || jsonb_build_object('number', v_num, 'reason', 'This invoice could not be read.');
        END;
    END LOOP;

    -- B. Skipped numbers: any number lower than the highest reported one
    SELECT max(x.seq) INTO v_max FROM public.offline_invoices x
    WHERE x.clerk_id = v_user AND x.status IN ('used', 'voided');
    IF v_max IS NOT NULL THEN
        UPDATE public.offline_invoices x
        SET status = 'missing', flags = x.flags || 'skipped_number'::text, sync_id = v_sync
        WHERE x.clerk_id = v_user AND x.status = 'allocated' AND x.seq < v_max;
        GET DIAGNOSTICS n_missing = ROW_COUNT;
    END IF;

    -- C. Office invoices printed offline: count the prints
    FOR pr IN SELECT value FROM jsonb_array_elements(coalesce(p_payload -> 'prints', '[]'::jsonb))
    LOOP
        BEGIN
            IF jsonb_typeof(pr) <> 'object' THEN
                RAISE EXCEPTION 'Not a valid print record.';
            END IF;
            v_receipt := (pr ->> 'receipt_id')::uuid;
            v_cnt := (pr ->> 'count')::integer;
            IF v_cnt IS NULL OR v_cnt < 1 OR v_cnt > 50 THEN
                RAISE EXCEPTION 'A print count was not valid.';
            END IF;
            IF NOT EXISTS (SELECT 1 FROM public.receipts r WHERE r.id = v_receipt AND r.status = 'issued') THEN
                RAISE EXCEPTION 'An invoice was not found.';
            END IF;
            v_last := now();
            IF pr ? 'last_printed_at' AND jsonb_typeof(pr -> 'last_printed_at') = 'string' THEN
                v_last := least(greatest((pr ->> 'last_printed_at')::timestamptz, now() - interval '7 days'), now());
            END IF;
            INSERT INTO public.invoice_prints (receipt_id, printed_by, printed_by_name, printed_at)
            SELECT v_receipt, v_user, v_name, v_last FROM generate_series(1, v_cnt);
            n_prints := n_prints + v_cnt;
        EXCEPTION
            WHEN raise_exception THEN
                n_rej := n_rej + 1;
                v_rejected := v_rejected || jsonb_build_object('number', coalesce(pr ->> 'receipt_id', ''), 'reason', left(SQLERRM, 120));
            WHEN OTHERS THEN
                n_rej := n_rej + 1;
                v_rejected := v_rejected || jsonb_build_object('number', coalesce(pr ->> 'receipt_id', ''), 'reason', 'This print record could not be read.');
        END;
    END LOOP;

    UPDATE public.offline_syncs
    SET invoices_count = n_used, voided_count = n_void, prints_count = n_prints,
        flagged_count = n_flagged, missing_count = n_missing, rejected_count = n_rej
    WHERE id = v_sync;

    PERFORM public.write_audit_log(
        'offline_sync', 'offline_sync', v_sync::text,
        'Clerk sent offline work: ' || n_used || ' invoices, ' || n_void || ' cancelled, '
            || n_prints || ' prints, ' || n_flagged || ' flagged, ' || n_missing || ' missing numbers',
        jsonb_build_object('device', v_label, 'rejected', n_rej)
    );

    RETURN jsonb_build_object(
        'sync_id', v_sync,
        'invoices', n_used, 'cancelled', n_void, 'prints', n_prints,
        'flagged', n_flagged, 'missing', n_missing,
        'rejected', v_rejected
    );
END;
$$;

-- 7. Admin decision on a flagged or missing number ------------------------------
CREATE OR REPLACE FUNCTION public.admin_review_offline_invoice(
    p_number text, p_decision text, p_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_admin uuid := auth.uid();
    v_note text := left(btrim(coalesce(p_note, '')), 300);
    i public.offline_invoices%ROWTYPE;
BEGIN
    PERFORM public.assert_mebp_admin();
    IF p_decision NOT IN ('accepted', 'rejected') THEN
        RAISE EXCEPTION 'Choose accept or reject.';
    END IF;
    IF length(v_note) < 3 THEN
        RAISE EXCEPTION 'Write a short note explaining your decision.';
    END IF;
    SELECT * INTO i FROM public.offline_invoices x WHERE x.number = left(btrim(coalesce(p_number, '')), 40) FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That invoice number was not found.';
    END IF;
    IF i.review_status <> 'pending' THEN
        RAISE EXCEPTION 'This one has already been reviewed.';
    END IF;
    UPDATE public.offline_invoices
    SET review_status = p_decision, reviewed_by = v_admin, reviewed_at = now(), review_note = v_note
    WHERE number = i.number;
    PERFORM public.write_audit_log(
        'offline_review', 'offline_invoice', i.number,
        'Offline invoice ' || i.number || ' ' || p_decision, jsonb_build_object('note', v_note)
    );
END;
$$;

-- 8. Who may call what ------------------------------------------------------------
REVOKE ALL ON FUNCTION public.clerk_offline_pack() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.clerk_offline_sync(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_review_offline_invoice(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clerk_offline_pack() TO authenticated;
GRANT EXECUTE ON FUNCTION public.clerk_offline_sync(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_offline_invoice(text, text, text) TO authenticated;
