-- Fix for clerk_offline_sync: adding a flag to the flags list needed an
-- explicit text type (error 22P02 "malformed array literal").
-- Run this ONCE, after 20261228000100_offline_invoices.sql.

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

REVOKE ALL ON FUNCTION public.clerk_offline_sync(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clerk_offline_sync(jsonb) TO authenticated;
