


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE OR REPLACE FUNCTION "public"."activate_mebp_invited_profile"() RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  authenticated_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  authenticated_email :=
    lower(COALESCE(auth.jwt() ->> 'email', ''));

  IF authenticated_email = '' THEN
    RETURN false;
  END IF;

  UPDATE public.profiles
  SET
    is_active = true,
    invitation_status = 'accepted',
    updated_at = now()
  WHERE
    id = auth.uid()
    AND lower(email) = authenticated_email
    AND role IN ('staff', 'agent')
    AND is_active = false
    AND invitation_status = 'pending';

  RETURN FOUND;
END;
$$;


ALTER FUNCTION "public"."activate_mebp_invited_profile"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_approve_school_registration_request"("p_request_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    v_admin_id UUID;
    v_request public.school_registration_requests%ROWTYPE;
    v_school_id UUID;
    v_assignment_id UUID;
BEGIN
    -- 1. Validate the authenticated Admin.
    v_admin_id := (SELECT auth.uid());

    IF v_admin_id IS NULL
       OR NOT (SELECT public.is_mebp_admin()) THEN
        RAISE EXCEPTION
            'Only active, accepted administrators can approve requests.';
    END IF;

    -- 2. Lock the request against concurrent decisions.
    SELECT *
    INTO v_request
    FROM public.school_registration_requests
    WHERE id = p_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'School registration request was not found.';
    END IF;

    IF v_request.status <> 'pending' THEN
        RAISE EXCEPTION
            'This request has already been reviewed. Current status: %.',
            v_request.status;
    END IF;

    -- 3. Check for an existing school code.
    IF v_request.school_code IS NOT NULL
       AND EXISTS (
           SELECT 1
           FROM public.schools s
           WHERE lower(s.school_code) = lower(v_request.school_code)
       ) THEN
        RAISE EXCEPTION
            'This school code is already registered. Review the existing school before approving this request.';
    END IF;

    -- 4. Create the official school.
    BEGIN
        INSERT INTO public.schools (
            name,
            school_code,
            contact_person,
            address,
            city,
            state,
            phone,
            email,
            is_active,
            created_by
        )
        VALUES (
            v_request.name,
            v_request.school_code,
            v_request.contact_person,
            v_request.address,
            v_request.city,
            v_request.state,
            v_request.phone,
            v_request.email,
            true,
            v_admin_id
        )
        RETURNING id INTO v_school_id;

    EXCEPTION
        WHEN unique_violation THEN
            RAISE EXCEPTION
                'The school could not be created because its school code conflicts with an existing record. Please review the school registry.';
    END;

    -- 5. Automatically assign the submitting Staff member.
    -- Reuses the existing assignment validation and history mechanism.
    v_assignment_id := public.assign_school_to_staff(
        v_school_id,
        v_request.submitted_by,
        'Automatic assignment following approval of school registration request '
            || p_request_id::TEXT || '.'
    );

    -- 6. Mark the request as approved.
    UPDATE public.school_registration_requests
    SET
        status = 'approved',
        reviewed_by = v_admin_id,
        reviewed_at = NOW(),
        approved_school_id = v_school_id,
        rejection_reason = NULL,
        updated_at = NOW()
    WHERE id = p_request_id;

    -- 7. Return the official school ID.
    RETURN v_school_id;
END;
$$;


ALTER FUNCTION "public"."admin_approve_school_registration_request"("p_request_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_change_school_status"("p_school_id" "uuid", "p_is_active" boolean, "p_reason" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    current_status boolean;
    admin_id uuid;
BEGIN
    -- Authenticate the Admin.
    IF NOT public.is_mebp_admin() THEN
        RAISE EXCEPTION
            'Only an active Admin with an accepted invitation can change school status.';
    END IF;

    admin_id := auth.uid();

    -- Validate inputs.
    IF p_school_id IS NULL THEN
        RAISE EXCEPTION 'A valid school ID is required.';
    END IF;

    IF p_is_active IS NULL THEN
        RAISE EXCEPTION 'A target school status is required.';
    END IF;

    IF p_reason IS NULL
       OR char_length(trim(p_reason)) < 5
       OR char_length(trim(p_reason)) > 1000 THEN
        RAISE EXCEPTION
            'The reason must contain between 5 and 1000 characters.';
    END IF;

    -- Lock the school row before checking assignments.
    SELECT s.is_active
    INTO current_status
    FROM public.schools s
    WHERE s.id = p_school_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'School not found.';
    END IF;

    -- Avoid unnecessary audit records.
    IF current_status = p_is_active THEN
        RETURN jsonb_build_object(
            'success', true,
            'changed', false,
            'message', 'The school already has the requested status.'
        );
    END IF;

    -- Block deactivation when active Staff assignments exist.
    IF p_is_active = false
       AND EXISTS (
           SELECT 1
           FROM public.staff_schools ss
           WHERE ss.school_id = p_school_id
             AND ss.is_active = true
       ) THEN
        RAISE EXCEPTION
            'This school cannot be deactivated because it has active Staff assignments. End or reassign those assignments first.';
    END IF;

    -- Update the school.
    UPDATE public.schools
    SET
        is_active = p_is_active,
        updated_at = now()
    WHERE id = p_school_id;

    -- Record the status transition.
    INSERT INTO public.school_status_history (
        school_id,
        previous_is_active,
        new_is_active,
        reason,
        changed_by
    )
    VALUES (
        p_school_id,
        current_status,
        p_is_active,
        trim(p_reason),
        admin_id
    );

    RETURN jsonb_build_object(
        'success', true,
        'changed', true,
        'previous_status', current_status,
        'new_status', p_is_active,
        'message', CASE
            WHEN p_is_active = true
                THEN 'School successfully reactivated.'
            ELSE 'School successfully deactivated.'
        END
    );
END;
$$;


ALTER FUNCTION "public"."admin_change_school_status"("p_school_id" "uuid", "p_is_active" boolean, "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_reject_school_registration_request"("p_request_id" "uuid", "p_rejection_reason" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    v_admin_id UUID;
BEGIN
    v_admin_id := (SELECT auth.uid());

    IF v_admin_id IS NULL
       OR NOT (SELECT public.is_mebp_admin()) THEN
        RAISE EXCEPTION 'Only active, accepted administrators can reject requests.';
    END IF;

    IF p_rejection_reason IS NULL
       OR char_length(btrim(p_rejection_reason)) NOT BETWEEN 1 AND 1000 THEN
        RAISE EXCEPTION 'A rejection reason is required and cannot exceed 1000 characters.';
    END IF;

    -- Update only pending requests.
    UPDATE public.school_registration_requests
    SET
        status = 'rejected',
        reviewed_by = v_admin_id,
        reviewed_at = NOW(),
        rejection_reason = btrim(p_rejection_reason),
        approved_school_id = NULL,
        updated_at = NOW()
    WHERE id = p_request_id
      AND status = 'pending';

    IF NOT FOUND THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.school_registration_requests
            WHERE id = p_request_id
        ) THEN
            RAISE EXCEPTION 'School registration request was not found.';
        ELSE
            RAISE EXCEPTION 'This request has already been reviewed and cannot be rejected again.';
        END IF;
    END IF;

    RETURN p_request_id;
END;
$$;


ALTER FUNCTION "public"."admin_reject_school_registration_request"("p_request_id" "uuid", "p_rejection_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_set_book_price"("p_book_id" bigint, "p_new_price" numeric, "p_change_reason" "text") RETURNS TABLE("book_id" bigint, "standard_price" numeric, "previous_price" numeric)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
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
    FROM public.books
    WHERE id = p_book_id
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

        UPDATE public.book_prices
        SET
            standard_price = v_new_price,
            updated_at = pg_catalog.now(),
            updated_by = v_admin_id
        WHERE book_id = p_book_id;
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


ALTER FUNCTION "public"."admin_set_book_price"("p_book_id" bigint, "p_new_price" numeric, "p_change_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."assign_school_to_staff"("p_school_id" "uuid", "p_new_staff_id" "uuid", "p_reason" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    v_admin_id uuid;
    v_admin_role text;
    v_admin_active boolean;
    v_admin_invitation_status text;

    v_school_active boolean;

    v_staff_role text;
    v_staff_active boolean;
    v_staff_invitation_status text;

    v_previous_assignment_id uuid;
    v_previous_staff_id uuid;

    v_new_assignment_id uuid;
    v_action text;
BEGIN
    -- 1. Require authentication.
    v_admin_id := (SELECT auth.uid());

    IF v_admin_id IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.';
    END IF;

    -- 2. Validate the acting Admin.
    SELECT
        p.role,
        p.is_active,
        p.invitation_status
    INTO
        v_admin_role,
        v_admin_active,
        v_admin_invitation_status
    FROM public.profiles p
    WHERE p.id = v_admin_id
    FOR SHARE;

    IF NOT FOUND
       OR v_admin_role IS DISTINCT FROM 'admin'
       OR v_admin_active IS DISTINCT FROM true
       OR v_admin_invitation_status IS DISTINCT FROM 'accepted'
       OR NOT public.is_mebp_admin() THEN
        RAISE EXCEPTION
            'Only an active Admin with an accepted invitation can assign schools.';
    END IF;

    -- 3. Validate the reason.
    IF p_reason IS NULL
       OR length(btrim(p_reason)) < 5
       OR length(btrim(p_reason)) > 1000 THEN
        RAISE EXCEPTION
            'Reason must contain between 5 and 1000 characters.';
    END IF;

    -- 4. Lock and validate the school.
    SELECT s.is_active
    INTO v_school_active
    FROM public.schools s
    WHERE s.id = p_school_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'School does not exist.';
    END IF;

    IF v_school_active IS DISTINCT FROM true THEN
        RAISE EXCEPTION
            'Cannot assign an inactive school.';
    END IF;

    -- 5. Lock and validate the target Staff profile.
    SELECT
        p.role,
        p.is_active,
        p.invitation_status
    INTO
        v_staff_role,
        v_staff_active,
        v_staff_invitation_status
    FROM public.profiles p
    WHERE p.id = p_new_staff_id
    FOR SHARE;

    IF NOT FOUND
       OR v_staff_role IS DISTINCT FROM 'staff'
       OR v_staff_active IS DISTINCT FROM true
       OR v_staff_invitation_status IS DISTINCT FROM 'accepted' THEN
        RAISE EXCEPTION
            'Target must be an active Staff member with an accepted invitation.';
    END IF;

    -- 6. Find and lock the current active assignment.
    SELECT
        ss.id,
        ss.profile_id
    INTO
        v_previous_assignment_id,
        v_previous_staff_id
    FROM public.staff_schools ss
    WHERE ss.school_id = p_school_id
      AND ss.is_active = true
    FOR UPDATE;

    IF FOUND THEN
        IF v_previous_staff_id = p_new_staff_id THEN
            RAISE EXCEPTION
                'This Staff member is already assigned to this school.';
        END IF;

        v_action := 'reassignment';

        -- 7. End the previous assignment.
        UPDATE public.staff_schools
        SET is_active = false
        WHERE id = v_previous_assignment_id;
    ELSE
        v_action := 'initial_assignment';
    END IF;

    -- 8. Create the new assignment.
    INSERT INTO public.staff_schools (
        profile_id,
        school_id,
        assigned_by,
        is_active
    )
    VALUES (
        p_new_staff_id,
        p_school_id,
        v_admin_id,
        true
    )
    RETURNING id INTO v_new_assignment_id;

    -- 9. Record permanent assignment history.
    INSERT INTO public.staff_school_assignment_history (
        school_id,
        previous_assignment_id,
        new_assignment_id,
        previous_staff_id,
        new_staff_id,
        action,
        changed_by,
        reason
    )
    VALUES (
        p_school_id,
        v_previous_assignment_id,
        v_new_assignment_id,
        v_previous_staff_id,
        p_new_staff_id,
        v_action,
        v_admin_id,
        btrim(p_reason)
    );

    -- 10. Return the new assignment ID.
    RETURN v_new_assignment_id;
END;
$$;


ALTER FUNCTION "public"."assign_school_to_staff"("p_school_id" "uuid", "p_new_staff_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_complete_order"("p_customer_name" "text", "p_phone" "text", "p_school_name" "text", "p_location" "text", "p_total_books" integer, "p_total_copies" integer) RETURNS bigint
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    new_order_id bigint;
BEGIN

    INSERT INTO enquiries (
        customer_name,
        phone,
        school_name,
        location,
        total_books,
        total_copies,
        status
    )
    VALUES (
        p_customer_name,
        p_phone,
        p_school_name,
        p_location,
        p_total_books,
        p_total_copies,
        'Pending'
    )
    RETURNING id
    INTO new_order_id;

    RETURN new_order_id;

END;
$$;


ALTER FUNCTION "public"."create_complete_order"("p_customer_name" "text", "p_phone" "text", "p_school_name" "text", "p_location" "text", "p_total_books" integer, "p_total_copies" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_complete_order"("p_customer_name" "text", "p_phone" "text", "p_school_name" "text", "p_location" "text", "p_total_books" integer, "p_total_copies" integer, "p_items" "jsonb") RETURNS TABLE("id" bigint, "order_reference" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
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
    -- Validate customer information.
    IF p_customer_name IS NULL
       OR length(trim(p_customer_name)) < 2 THEN
        RAISE EXCEPTION 'Please provide a valid customer name.';
    END IF;

    IF p_phone IS NULL
       OR length(trim(p_phone)) < 7 THEN
        RAISE EXCEPTION 'Please provide a valid phone number.';
    END IF;

    -- Validate submitted totals.
    IF p_total_books IS NULL OR p_total_books < 1 THEN
        RAISE EXCEPTION 'An order must contain at least one book.';
    END IF;

    IF p_total_copies IS NULL OR p_total_copies < 1 THEN
        RAISE EXCEPTION 'Total copies must be greater than zero.';
    END IF;

    -- Validate the JSON array in separate steps.
    IF p_items IS NULL THEN
        RAISE EXCEPTION 'Order items are required.';
    END IF;

    IF pg_catalog.jsonb_typeof(p_items) <> 'array' THEN
        RAISE EXCEPTION 'Order items must be an array.';
    END IF;

    IF pg_catalog.jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'An order must contain at least one item.';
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
           OR (item->>'id') !~ '^[0-9]+$' THEN
            RAISE EXCEPTION 'Invalid book ID.';
        END IF;

        IF pg_catalog.jsonb_typeof(item->'quantity') <> 'number'
           OR (item->>'quantity') !~ '^[0-9]+$' THEN
            RAISE EXCEPTION 'Invalid book quantity.';
        END IF;

        -- Safely parse and check numeric ranges before casting.
        BEGIN
            v_book_id_numeric := (item->>'id')::numeric;
            v_quantity_numeric := (item->>'quantity')::numeric;
        EXCEPTION
            WHEN numeric_value_out_of_range
              OR invalid_text_representation THEN
                RAISE EXCEPTION 'Book ID or quantity is outside the supported range.';
        END;

        IF v_book_id_numeric < 1
           OR v_book_id_numeric > 9223372036854775807 THEN
            RAISE EXCEPTION 'Book ID is outside the supported range.';
        END IF;

        IF v_quantity_numeric < 1
           OR v_quantity_numeric > 2147483647 THEN
            RAISE EXCEPTION 'Book quantity is outside the supported range.';
        END IF;

        v_book_id := v_book_id_numeric::bigint;
        v_quantity := v_quantity_numeric::integer;

        -- Prevent duplicate book entries.
        IF v_book_id = ANY(v_book_ids) THEN
            RAISE EXCEPTION 'Duplicate books are not allowed in an order.';
        END IF;

        v_book_ids := pg_catalog.array_append(v_book_ids, v_book_id);

        -- Lock the book row while checking availability.
        SELECT b.in_stock
        INTO v_in_stock
        FROM public.books AS b
        WHERE b.id = v_book_id
        FOR SHARE;

        IF NOT FOUND OR v_in_stock IS DISTINCT FROM true THEN
            RAISE EXCEPTION
                'Book ID % is unavailable for ordering.',
                v_book_id;
        END IF;

        v_book_count := v_book_count + 1;
        v_copy_count := v_copy_count + v_quantity;
    END LOOP;

    -- Validate submitted totals against actual items.
    IF v_book_count <> p_total_books THEN
        RAISE EXCEPTION 'The submitted book total does not match the order items.';
    END IF;

    IF v_copy_count <> p_total_copies THEN
        RAISE EXCEPTION 'The submitted copy total does not match the order items.';
    END IF;

    -- Create the enquiry only after all validation succeeds.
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
        trim(p_customer_name),
        trim(p_phone),
        NULLIF(trim(p_school_name), ''),
        NULLIF(trim(p_location), ''),
        p_total_books,
        p_total_copies,
        'Pending'
    )
    RETURNING
        enquiries.id,
        enquiries.order_reference
    INTO
        new_order_id,
        new_reference;

    -- Insert validated book items.
    FOR item IN
        SELECT value
        FROM pg_catalog.jsonb_array_elements(p_items)
    LOOP
        INSERT INTO public.enquiry_items (
            enquiry_id,
            book_id,
            quantity
        )
        VALUES (
            new_order_id,
            (item->>'id')::bigint,
            (item->>'quantity')::integer
        );
    END LOOP;

    RETURN QUERY
    SELECT new_order_id, new_reference;

END;
$_$;


ALTER FUNCTION "public"."create_complete_order"("p_customer_name" "text", "p_phone" "text", "p_school_name" "text", "p_location" "text", "p_total_books" integer, "p_total_copies" integer, "p_items" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."end_school_staff_assignment"("p_school_id" "uuid", "p_reason" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    v_admin_id uuid;
    v_admin_role text;
    v_admin_active boolean;
    v_admin_invitation_status text;

    v_assignment_id uuid;
    v_staff_id uuid;
BEGIN
    -- 1. Require authentication.
    v_admin_id := (SELECT auth.uid());

    IF v_admin_id IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.';
    END IF;

    -- 2. Validate the acting Admin.
    SELECT
        p.role,
        p.is_active,
        p.invitation_status
    INTO
        v_admin_role,
        v_admin_active,
        v_admin_invitation_status
    FROM public.profiles p
    WHERE p.id = v_admin_id
    FOR SHARE;

    IF NOT FOUND
       OR v_admin_role IS DISTINCT FROM 'admin'
       OR v_admin_active IS DISTINCT FROM true
       OR v_admin_invitation_status IS DISTINCT FROM 'accepted'
       OR NOT public.is_mebp_admin() THEN
        RAISE EXCEPTION
            'Only an active Admin with an accepted invitation can end school assignments.';
    END IF;

    -- 3. Validate the reason.
    IF p_reason IS NULL
       OR length(btrim(p_reason)) < 5
       OR length(btrim(p_reason)) > 1000 THEN
        RAISE EXCEPTION
            'Reason must contain between 5 and 1000 characters.';
    END IF;

    -- 4. Lock the school.
    PERFORM 1
    FROM public.schools s
    WHERE s.id = p_school_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'School does not exist.';
    END IF;

    -- 5. Lock the active assignment.
    SELECT
        ss.id,
        ss.profile_id
    INTO
        v_assignment_id,
        v_staff_id
    FROM public.staff_schools ss
    WHERE ss.school_id = p_school_id
      AND ss.is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'This school has no active Staff assignment.';
    END IF;

    -- 6. End the assignment.
    UPDATE public.staff_schools
    SET is_active = false
    WHERE id = v_assignment_id;

    -- The existing trigger automatically populates ended_at.

    -- 7. Record permanent assignment history.
    INSERT INTO public.staff_school_assignment_history (
        school_id,
        previous_assignment_id,
        new_assignment_id,
        previous_staff_id,
        new_staff_id,
        action,
        changed_by,
        reason
    )
    VALUES (
        p_school_id,
        v_assignment_id,
        NULL,
        v_staff_id,
        NULL,
        'assignment_ended',
        v_admin_id,
        btrim(p_reason)
    );

    -- 8. Return the ended assignment ID.
    RETURN v_assignment_id;
END;
$$;


ALTER FUNCTION "public"."end_school_staff_assignment"("p_school_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_order_reference"() RETURNS "text"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
    v_sequence bigint;
BEGIN
    v_sequence := pg_catalog.nextval(
        'public.enquiries_order_reference_seq'::regclass
    );

    RETURN
        'MEBP-'
        || pg_catalog.to_char(
            pg_catalog.now(),
            'YYYYMMDD'
        )
        || '-'
        || pg_catalog.lpad(
            v_sequence::text,
            12,
            '0'
        );
END;
$$;


ALTER FUNCTION "public"."generate_order_reference"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_mebp_accepted_agent"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = (SELECT auth.uid())
          AND p.role = 'agent'
          AND p.is_active = true
          AND p.invitation_status = 'accepted'
    );
$$;


ALTER FUNCTION "public"."is_mebp_accepted_agent"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_mebp_accepted_staff"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = (SELECT auth.uid())
          AND p.role = 'staff'
          AND p.is_active = true
          AND p.invitation_status = 'accepted'
    );
$$;


ALTER FUNCTION "public"."is_mebp_accepted_staff"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_mebp_active_user"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = (SELECT auth.uid())
          AND p.is_active = true
    );
$$;


ALTER FUNCTION "public"."is_mebp_active_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_mebp_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = (SELECT auth.uid())
          AND p.role = 'admin'
          AND p.is_active = true
          AND p.invitation_status = 'accepted'
    );
$$;


ALTER FUNCTION "public"."is_mebp_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."prevent_book_price_history_mutation"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
    RAISE EXCEPTION
        'Book price history is immutable. Existing records cannot be modified or deleted.';
END;
$$;


ALTER FUNCTION "public"."prevent_book_price_history_mutation"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."prevent_school_status_history_mutation"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
    RAISE EXCEPTION
        'School status history is immutable. Records cannot be updated or deleted.';
END;
$$;


ALTER FUNCTION "public"."prevent_school_status_history_mutation"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."prevent_staff_school_assignment_history_mutation"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
    RAISE EXCEPTION
        'Assignment history is immutable. UPDATE and DELETE are not permitted.';
END;
$$;


ALTER FUNCTION "public"."prevent_staff_school_assignment_history_mutation"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."submit_school_registration_request"("p_name" "text", "p_school_code" "text" DEFAULT NULL::"text", "p_contact_person" "text" DEFAULT NULL::"text", "p_address" "text" DEFAULT NULL::"text", "p_city" "text" DEFAULT NULL::"text", "p_state" "text" DEFAULT NULL::"text", "p_phone" "text" DEFAULT NULL::"text", "p_email" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    v_user_id UUID;
    v_request_id UUID;
BEGIN
    v_user_id := (SELECT auth.uid());

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = v_user_id
          AND p.role = 'staff'
          AND p.is_active = true
          AND p.invitation_status = 'accepted'
    ) THEN
        RAISE EXCEPTION 'Only active, accepted staff members can submit school registration requests.';
    END IF;

    IF p_name IS NULL
       OR char_length(btrim(p_name)) NOT BETWEEN 2 AND 200 THEN
        RAISE EXCEPTION 'School name must contain between 2 and 200 characters.';
    END IF;

    IF p_school_code IS NOT NULL
       AND char_length(btrim(p_school_code)) > 50 THEN
        RAISE EXCEPTION 'School code cannot exceed 50 characters.';
    END IF;

    INSERT INTO public.school_registration_requests (
        submitted_by,
        name,
        school_code,
        contact_person,
        address,
        city,
        state,
        phone,
        email
    )
    VALUES (
        v_user_id,
        btrim(p_name),
        NULLIF(btrim(p_school_code), ''),
        NULLIF(btrim(p_contact_person), ''),
        NULLIF(btrim(p_address), ''),
        NULLIF(btrim(p_city), ''),
        NULLIF(btrim(p_state), ''),
        NULLIF(btrim(p_phone), ''),
        NULLIF(btrim(p_email), '')
    )
    RETURNING id INTO v_request_id;

    RETURN v_request_id;
END;
$$;


ALTER FUNCTION "public"."submit_school_registration_request"("p_name" "text", "p_school_code" "text", "p_contact_person" "text", "p_address" "text", "p_city" "text", "p_state" "text", "p_phone" "text", "p_email" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validate_school_assignment"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    expected_role text;
    actual_role text;
    profile_active boolean;
    profile_invitation_status text;
    school_active boolean;
    assigner_role text;
    assigner_active boolean;
    assigner_invitation_status text;
BEGIN
    -- Determine the required representative role.
    IF TG_TABLE_NAME = 'staff_schools' THEN
        expected_role := 'staff';
    ELSIF TG_TABLE_NAME = 'agent_schools' THEN
        expected_role := 'agent';
    ELSE
        RAISE EXCEPTION 'Unsupported assignment table.';
    END IF;

    -- New assignment records must always start active.
    IF TG_OP = 'INSERT' THEN
        IF NEW.is_active IS DISTINCT FROM true THEN
            RAISE EXCEPTION
                'New assignments must be created as active.';
        END IF;
    END IF;

    -- Existing assignment records can only be ended.
    IF TG_OP = 'UPDATE' THEN

        IF OLD.is_active IS DISTINCT FROM true THEN
            RAISE EXCEPTION
                'Ended assignments are immutable.';
        END IF;

        IF NEW.id IS DISTINCT FROM OLD.id
           OR NEW.profile_id IS DISTINCT FROM OLD.profile_id
           OR NEW.school_id IS DISTINCT FROM OLD.school_id
           OR NEW.assigned_by IS DISTINCT FROM OLD.assigned_by
           OR NEW.assigned_at IS DISTINCT FROM OLD.assigned_at THEN
            RAISE EXCEPTION
                'Assignment identity and original assignment date cannot be changed.';
        END IF;

        IF NEW.is_active IS DISTINCT FROM false THEN
            RAISE EXCEPTION
                'Existing assignments can only be ended.';
        END IF;

        -- Preserve the original assignment details and record its end.
        NEW.ended_at := now();

        RETURN NEW;
    END IF;

    -- Lock the school row to coordinate with deactivation.
    SELECT s.is_active
    INTO school_active
    FROM public.schools s
    WHERE s.id = NEW.school_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'School does not exist.';
    END IF;

    IF school_active IS DISTINCT FROM true THEN
        RAISE EXCEPTION
            'Cannot create an assignment for an inactive school.';
    END IF;

    -- Validate the representative.
    SELECT
        p.role,
        p.is_active,
        p.invitation_status
    INTO
        actual_role,
        profile_active,
        profile_invitation_status
    FROM public.profiles p
    WHERE p.id = NEW.profile_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Representative profile does not exist.';
    END IF;

    IF actual_role IS DISTINCT FROM expected_role THEN
        RAISE EXCEPTION
            'This assignment requires a % profile.',
            expected_role;
    END IF;

    IF profile_active IS DISTINCT FROM true
       OR profile_invitation_status IS DISTINCT FROM 'accepted' THEN
        RAISE EXCEPTION
            'Representative must be active and have an accepted invitation.';
    END IF;

    -- Validate the assigning Admin.
    SELECT
        p.role,
        p.is_active,
        p.invitation_status
    INTO
        assigner_role,
        assigner_active,
        assigner_invitation_status
    FROM public.profiles p
    WHERE p.id = NEW.assigned_by;

    IF NOT FOUND
       OR assigner_role IS DISTINCT FROM 'admin'
       OR assigner_active IS DISTINCT FROM true
       OR assigner_invitation_status IS DISTINCT FROM 'accepted' THEN
        RAISE EXCEPTION
            'Only an active Admin with an accepted invitation can create assignments.';
    END IF;

    NEW.ended_at := NULL;

    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."validate_school_assignment"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."agent_schools" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "profile_id" "uuid" NOT NULL,
    "school_id" "uuid" NOT NULL,
    "assigned_by" "uuid" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "assigned_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "ended_at" timestamp with time zone,
    CONSTRAINT "agent_schools_active_ended_at_check" CHECK (((("is_active" = true) AND ("ended_at" IS NULL)) OR (("is_active" = false) AND ("ended_at" IS NOT NULL))))
);


ALTER TABLE "public"."agent_schools" OWNER TO "postgres";


COMMENT ON TABLE "public"."agent_schools" IS 'Historical and active school assignments for MEBP agents.';



CREATE TABLE IF NOT EXISTS "public"."book_price_history" (
    "id" bigint NOT NULL,
    "book_id" bigint NOT NULL,
    "previous_price" numeric(14,2),
    "new_price" numeric(14,2) NOT NULL,
    "currency" "text" DEFAULT 'NGN'::"text" NOT NULL,
    "change_reason" "text" NOT NULL,
    "changed_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "book_price_history_change_reason_check" CHECK (("length"(TRIM(BOTH FROM "change_reason")) > 0)),
    CONSTRAINT "book_price_history_currency_check" CHECK (("currency" = 'NGN'::"text")),
    CONSTRAINT "book_price_history_new_price_check" CHECK (("new_price" > (0)::numeric)),
    CONSTRAINT "book_price_history_previous_price_check" CHECK ((("previous_price" IS NULL) OR ("previous_price" > (0)::numeric)))
);


ALTER TABLE "public"."book_price_history" OWNER TO "postgres";


ALTER TABLE "public"."book_price_history" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."book_price_history_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."book_prices" (
    "id" bigint NOT NULL,
    "book_id" bigint NOT NULL,
    "standard_price" numeric(14,2) NOT NULL,
    "currency" "text" DEFAULT 'NGN'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_by" "uuid" NOT NULL,
    CONSTRAINT "book_prices_currency_check" CHECK (("currency" = 'NGN'::"text")),
    CONSTRAINT "book_prices_standard_price_check" CHECK (("standard_price" > (0)::numeric))
);


ALTER TABLE "public"."book_prices" OWNER TO "postgres";


ALTER TABLE "public"."book_prices" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."book_prices_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."books" (
    "id" bigint NOT NULL,
    "title" "text" NOT NULL,
    "category_id" bigint,
    "cover_image" "text",
    "description" "text",
    "in_stock" boolean DEFAULT true,
    "featured" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "category_name" "text",
    "slug" "text",
    "display_order" integer,
    "cover_path" "text"
);


ALTER TABLE "public"."books" OWNER TO "postgres";


ALTER TABLE "public"."books" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."books_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."categories" (
    "id" bigint NOT NULL,
    "name" "text" NOT NULL,
    "slug" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."categories" OWNER TO "postgres";


ALTER TABLE "public"."categories" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."categories_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."enquiries" (
    "id" bigint NOT NULL,
    "customer_name" "text" NOT NULL,
    "phone" "text" NOT NULL,
    "school_name" "text",
    "location" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "order_reference" "text" DEFAULT "public"."generate_order_reference"(),
    "status" "text" DEFAULT 'Pending'::"text" NOT NULL,
    "total_books" bigint,
    "total_copies" bigint
);


ALTER TABLE "public"."enquiries" OWNER TO "postgres";


ALTER TABLE "public"."enquiries" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."enquiries_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE SEQUENCE IF NOT EXISTS "public"."enquiries_order_reference_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    MAXVALUE 999999999999
    CACHE 1;


ALTER SEQUENCE "public"."enquiries_order_reference_seq" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."enquiry_items" (
    "id" bigint NOT NULL,
    "enquiry_id" bigint,
    "book_id" bigint,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "quantity" integer DEFAULT 1 NOT NULL
);


ALTER TABLE "public"."enquiry_items" OWNER TO "postgres";


ALTER TABLE "public"."enquiry_items" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."enquiry_items_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "email" "text" NOT NULL,
    "full_name" "text",
    "phone" "text",
    "role" "text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "invitation_status" "text" DEFAULT 'accepted'::"text" NOT NULL,
    CONSTRAINT "profiles_invitation_status_check" CHECK (("invitation_status" = ANY (ARRAY['pending'::"text", 'accepted'::"text", 'revoked'::"text"]))),
    CONSTRAINT "profiles_role_check" CHECK (("role" = ANY (ARRAY['admin'::"text", 'staff'::"text", 'agent'::"text"])))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


COMMENT ON TABLE "public"."profiles" IS 'MEBP individual user profiles and admin-controlled roles.';



COMMENT ON COLUMN "public"."profiles"."role" IS 'Admin-controlled role: admin, staff or agent.';



COMMENT ON COLUMN "public"."profiles"."is_active" IS 'Inactive accounts must not access MEBP operational data.';



CREATE TABLE IF NOT EXISTS "public"."school_registration_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "submitted_by" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "school_code" "text",
    "contact_person" "text",
    "address" "text",
    "city" "text",
    "state" "text",
    "phone" "text",
    "email" "text",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "reviewed_by" "uuid",
    "reviewed_at" timestamp with time zone,
    "rejection_reason" "text",
    "approved_school_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "school_registration_requests_address_length" CHECK ((("address" IS NULL) OR ("char_length"("address") <= 500))),
    CONSTRAINT "school_registration_requests_approved_school" CHECK (((("status" = 'approved'::"text") AND ("approved_school_id" IS NOT NULL)) OR (("status" <> 'approved'::"text") AND ("approved_school_id" IS NULL)))),
    CONSTRAINT "school_registration_requests_city_length" CHECK ((("city" IS NULL) OR ("char_length"("city") <= 100))),
    CONSTRAINT "school_registration_requests_contact_person_length" CHECK ((("contact_person" IS NULL) OR ("char_length"("contact_person") <= 150))),
    CONSTRAINT "school_registration_requests_email_length" CHECK ((("email" IS NULL) OR ("char_length"("email") <= 254))),
    CONSTRAINT "school_registration_requests_name_length" CHECK ((("char_length"(TRIM(BOTH FROM "name")) >= 2) AND ("char_length"(TRIM(BOTH FROM "name")) <= 200))),
    CONSTRAINT "school_registration_requests_phone_length" CHECK ((("phone" IS NULL) OR ("char_length"("phone") <= 30))),
    CONSTRAINT "school_registration_requests_rejection_reason" CHECK (((("status" = 'rejected'::"text") AND ("rejection_reason" IS NOT NULL) AND ("char_length"(TRIM(BOTH FROM "rejection_reason")) > 0)) OR (("status" <> 'rejected'::"text") AND ("rejection_reason" IS NULL)))),
    CONSTRAINT "school_registration_requests_review_fields" CHECK (((("status" = 'pending'::"text") AND ("reviewed_by" IS NULL) AND ("reviewed_at" IS NULL)) OR (("status" = ANY (ARRAY['approved'::"text", 'rejected'::"text"])) AND ("reviewed_by" IS NOT NULL) AND ("reviewed_at" IS NOT NULL)))),
    CONSTRAINT "school_registration_requests_school_code_length" CHECK ((("school_code" IS NULL) OR (("char_length"(TRIM(BOTH FROM "school_code")) >= 1) AND ("char_length"(TRIM(BOTH FROM "school_code")) <= 50)))),
    CONSTRAINT "school_registration_requests_state_length" CHECK ((("state" IS NULL) OR ("char_length"("state") <= 100))),
    CONSTRAINT "school_registration_requests_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'approved'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."school_registration_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."school_status_history" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "school_id" "uuid" NOT NULL,
    "previous_is_active" boolean NOT NULL,
    "new_is_active" boolean NOT NULL,
    "reason" "text" NOT NULL,
    "changed_by" "uuid" NOT NULL,
    "changed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "school_status_history_reason_length" CHECK ((("char_length"(TRIM(BOTH FROM "reason")) >= 5) AND ("char_length"(TRIM(BOTH FROM "reason")) <= 1000))),
    CONSTRAINT "school_status_history_valid_transition" CHECK (("previous_is_active" <> "new_is_active"))
);


ALTER TABLE "public"."school_status_history" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."schools" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "school_code" "text",
    "address" "text",
    "city" "text",
    "state" "text",
    "phone" "text",
    "email" "text",
    "contact_person" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."schools" OWNER TO "postgres";


COMMENT ON TABLE "public"."schools" IS 'MEBP school directory. Schools are deactivated rather than deleted.';



CREATE TABLE IF NOT EXISTS "public"."staff_school_assignment_history" (
    "id" bigint NOT NULL,
    "school_id" "uuid" NOT NULL,
    "previous_assignment_id" "uuid",
    "new_assignment_id" "uuid",
    "previous_staff_id" "uuid",
    "new_staff_id" "uuid",
    "action" "text" NOT NULL,
    "changed_by" "uuid" NOT NULL,
    "reason" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "staff_school_assignment_history_action_check" CHECK (("action" = ANY (ARRAY['initial_assignment'::"text", 'reassignment'::"text", 'assignment_ended'::"text"]))),
    CONSTRAINT "staff_school_assignment_history_reason_check" CHECK (("length"("btrim"("reason")) > 0)),
    CONSTRAINT "staff_school_history_action_check" CHECK (((("action" = 'initial_assignment'::"text") AND ("previous_assignment_id" IS NULL) AND ("previous_staff_id" IS NULL) AND ("new_assignment_id" IS NOT NULL) AND ("new_staff_id" IS NOT NULL)) OR (("action" = 'reassignment'::"text") AND ("previous_assignment_id" IS NOT NULL) AND ("previous_staff_id" IS NOT NULL) AND ("new_assignment_id" IS NOT NULL) AND ("new_staff_id" IS NOT NULL)) OR (("action" = 'assignment_ended'::"text") AND ("previous_assignment_id" IS NOT NULL) AND ("previous_staff_id" IS NOT NULL) AND ("new_assignment_id" IS NULL) AND ("new_staff_id" IS NULL))))
);


ALTER TABLE "public"."staff_school_assignment_history" OWNER TO "postgres";


ALTER TABLE "public"."staff_school_assignment_history" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."staff_school_assignment_history_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."staff_schools" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "profile_id" "uuid" NOT NULL,
    "school_id" "uuid" NOT NULL,
    "assigned_by" "uuid" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "assigned_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "ended_at" timestamp with time zone,
    CONSTRAINT "staff_schools_active_ended_at_check" CHECK (((("is_active" = true) AND ("ended_at" IS NULL)) OR (("is_active" = false) AND ("ended_at" IS NOT NULL))))
);


ALTER TABLE "public"."staff_schools" OWNER TO "postgres";


COMMENT ON TABLE "public"."staff_schools" IS 'Historical and active school assignments for MEBP staff.';



ALTER TABLE ONLY "public"."agent_schools"
    ADD CONSTRAINT "agent_schools_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."book_price_history"
    ADD CONSTRAINT "book_price_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."book_prices"
    ADD CONSTRAINT "book_prices_book_id_key" UNIQUE ("book_id");



ALTER TABLE ONLY "public"."book_prices"
    ADD CONSTRAINT "book_prices_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."books"
    ADD CONSTRAINT "books_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_slug_key" UNIQUE ("slug");



ALTER TABLE ONLY "public"."enquiries"
    ADD CONSTRAINT "enquiries_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."enquiry_items"
    ADD CONSTRAINT "enquiry_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."school_registration_requests"
    ADD CONSTRAINT "school_registration_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."school_status_history"
    ADD CONSTRAINT "school_status_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."schools"
    ADD CONSTRAINT "schools_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."staff_school_assignment_history"
    ADD CONSTRAINT "staff_school_assignment_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."staff_schools"
    ADD CONSTRAINT "staff_schools_pkey" PRIMARY KEY ("id");



CREATE UNIQUE INDEX "agent_schools_active_assignment_uidx" ON "public"."agent_schools" USING "btree" ("profile_id", "school_id") WHERE ("is_active" = true);



CREATE INDEX "agent_schools_profile_idx" ON "public"."agent_schools" USING "btree" ("profile_id");



CREATE INDEX "agent_schools_school_idx" ON "public"."agent_schools" USING "btree" ("school_id");



CREATE INDEX "book_price_history_book_date_idx" ON "public"."book_price_history" USING "btree" ("book_id", "created_at" DESC);



CREATE UNIQUE INDEX "enquiries_order_reference_uidx" ON "public"."enquiries" USING "btree" ("order_reference") WHERE ("order_reference" IS NOT NULL);



CREATE UNIQUE INDEX "profiles_email_lower_uidx" ON "public"."profiles" USING "btree" ("lower"("email"));



CREATE UNIQUE INDEX "school_registration_requests_approved_school_uidx" ON "public"."school_registration_requests" USING "btree" ("approved_school_id") WHERE ("approved_school_id" IS NOT NULL);



CREATE INDEX "school_registration_requests_status_idx" ON "public"."school_registration_requests" USING "btree" ("status", "created_at" DESC);



CREATE INDEX "school_registration_requests_submitter_idx" ON "public"."school_registration_requests" USING "btree" ("submitted_by", "created_at" DESC);



CREATE INDEX "school_status_history_changed_by_idx" ON "public"."school_status_history" USING "btree" ("changed_by");



CREATE INDEX "school_status_history_school_date_idx" ON "public"."school_status_history" USING "btree" ("school_id", "changed_at" DESC);



CREATE INDEX "schools_active_name_idx" ON "public"."schools" USING "btree" ("is_active", "name");



CREATE UNIQUE INDEX "schools_school_code_lower_uidx" ON "public"."schools" USING "btree" ("lower"("school_code")) WHERE ("school_code" IS NOT NULL);



CREATE INDEX "staff_school_history_changed_by_idx" ON "public"."staff_school_assignment_history" USING "btree" ("changed_by", "created_at" DESC);



CREATE INDEX "staff_school_history_new_staff_idx" ON "public"."staff_school_assignment_history" USING "btree" ("new_staff_id", "created_at" DESC);



CREATE INDEX "staff_school_history_previous_staff_idx" ON "public"."staff_school_assignment_history" USING "btree" ("previous_staff_id", "created_at" DESC);



CREATE INDEX "staff_school_history_school_created_idx" ON "public"."staff_school_assignment_history" USING "btree" ("school_id", "created_at" DESC);



CREATE UNIQUE INDEX "staff_schools_active_assignment_uidx" ON "public"."staff_schools" USING "btree" ("profile_id", "school_id") WHERE ("is_active" = true);



CREATE UNIQUE INDEX "staff_schools_one_active_staff_per_school_uidx" ON "public"."staff_schools" USING "btree" ("school_id") WHERE ("is_active" = true);



CREATE INDEX "staff_schools_profile_idx" ON "public"."staff_schools" USING "btree" ("profile_id");



CREATE INDEX "staff_schools_school_idx" ON "public"."staff_schools" USING "btree" ("school_id");



CREATE OR REPLACE TRIGGER "prevent_book_price_history_truncate" BEFORE TRUNCATE ON "public"."book_price_history" FOR EACH STATEMENT EXECUTE FUNCTION "public"."prevent_book_price_history_mutation"();



CREATE OR REPLACE TRIGGER "prevent_book_price_history_update_delete" BEFORE DELETE OR UPDATE ON "public"."book_price_history" FOR EACH ROW EXECUTE FUNCTION "public"."prevent_book_price_history_mutation"();



CREATE OR REPLACE TRIGGER "prevent_school_status_history_mutation" BEFORE DELETE OR UPDATE ON "public"."school_status_history" FOR EACH ROW EXECUTE FUNCTION "public"."prevent_school_status_history_mutation"();



CREATE OR REPLACE TRIGGER "prevent_staff_school_assignment_history_mutation" BEFORE DELETE OR UPDATE ON "public"."staff_school_assignment_history" FOR EACH ROW EXECUTE FUNCTION "public"."prevent_staff_school_assignment_history_mutation"();



CREATE OR REPLACE TRIGGER "validate_agent_school_assignment" BEFORE INSERT OR UPDATE ON "public"."agent_schools" FOR EACH ROW EXECUTE FUNCTION "public"."validate_school_assignment"();



CREATE OR REPLACE TRIGGER "validate_staff_school_assignment" BEFORE INSERT OR UPDATE ON "public"."staff_schools" FOR EACH ROW EXECUTE FUNCTION "public"."validate_school_assignment"();



ALTER TABLE ONLY "public"."agent_schools"
    ADD CONSTRAINT "agent_schools_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."agent_schools"
    ADD CONSTRAINT "agent_schools_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."agent_schools"
    ADD CONSTRAINT "agent_schools_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."book_price_history"
    ADD CONSTRAINT "book_price_history_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."book_price_history"
    ADD CONSTRAINT "book_price_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."book_prices"
    ADD CONSTRAINT "book_prices_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."book_prices"
    ADD CONSTRAINT "book_prices_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."books"
    ADD CONSTRAINT "books_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id");



ALTER TABLE ONLY "public"."enquiry_items"
    ADD CONSTRAINT "enquiry_items_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id");



ALTER TABLE ONLY "public"."enquiry_items"
    ADD CONSTRAINT "enquiry_items_enquiry_id_fkey" FOREIGN KEY ("enquiry_id") REFERENCES "public"."enquiries"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."school_registration_requests"
    ADD CONSTRAINT "school_registration_requests_approved_school_id_fkey" FOREIGN KEY ("approved_school_id") REFERENCES "public"."schools"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."school_registration_requests"
    ADD CONSTRAINT "school_registration_requests_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."school_registration_requests"
    ADD CONSTRAINT "school_registration_requests_submitted_by_fkey" FOREIGN KEY ("submitted_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."school_status_history"
    ADD CONSTRAINT "school_status_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."school_status_history"
    ADD CONSTRAINT "school_status_history_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."schools"
    ADD CONSTRAINT "schools_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."staff_school_assignment_history"
    ADD CONSTRAINT "staff_school_assignment_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."staff_school_assignment_history"
    ADD CONSTRAINT "staff_school_assignment_history_new_assignment_id_fkey" FOREIGN KEY ("new_assignment_id") REFERENCES "public"."staff_schools"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."staff_school_assignment_history"
    ADD CONSTRAINT "staff_school_assignment_history_new_staff_id_fkey" FOREIGN KEY ("new_staff_id") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."staff_school_assignment_history"
    ADD CONSTRAINT "staff_school_assignment_history_previous_assignment_id_fkey" FOREIGN KEY ("previous_assignment_id") REFERENCES "public"."staff_schools"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."staff_school_assignment_history"
    ADD CONSTRAINT "staff_school_assignment_history_previous_staff_id_fkey" FOREIGN KEY ("previous_staff_id") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."staff_school_assignment_history"
    ADD CONSTRAINT "staff_school_assignment_history_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."staff_schools"
    ADD CONSTRAINT "staff_schools_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."staff_schools"
    ADD CONSTRAINT "staff_schools_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."staff_schools"
    ADD CONSTRAINT "staff_schools_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE RESTRICT;



CREATE POLICY "Allow authenticated read books" ON "public"."books" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Allow public read access to books" ON "public"."books" FOR SELECT TO "anon" USING (true);



CREATE POLICY "Allow public read access to categories" ON "public"."categories" FOR SELECT TO "anon" USING (true);



ALTER TABLE "public"."agent_schools" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "agent_schools_admin_insert" ON "public"."agent_schools" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_mebp_admin"());



CREATE POLICY "agent_schools_admin_update" ON "public"."agent_schools" FOR UPDATE TO "authenticated" USING ("public"."is_mebp_admin"()) WITH CHECK ("public"."is_mebp_admin"());



CREATE POLICY "agent_schools_select_own_or_admin" ON "public"."agent_schools" FOR SELECT TO "authenticated" USING (("public"."is_mebp_admin"() OR ("public"."is_mebp_accepted_agent"() AND ("profile_id" = ( SELECT "auth"."uid"() AS "uid")))));



ALTER TABLE "public"."book_price_history" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "book_price_history_admin_select" ON "public"."book_price_history" FOR SELECT TO "authenticated" USING ("public"."is_mebp_admin"());



ALTER TABLE "public"."book_prices" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "book_prices_admin_select" ON "public"."book_prices" FOR SELECT TO "authenticated" USING ("public"."is_mebp_admin"());



ALTER TABLE "public"."books" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."categories" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."enquiries" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."enquiry_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "mebp_admin_read_enquiry_items" ON "public"."enquiry_items" FOR SELECT TO "authenticated" USING ("public"."is_mebp_admin"());



CREATE POLICY "mebp_admin_read_orders" ON "public"."enquiries" FOR SELECT TO "authenticated" USING ("public"."is_mebp_admin"());



CREATE POLICY "mebp_admin_update_orders" ON "public"."enquiries" FOR UPDATE TO "authenticated" USING ("public"."is_mebp_admin"()) WITH CHECK ("public"."is_mebp_admin"());



ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "profiles_admin_insert" ON "public"."profiles" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_mebp_admin"());



CREATE POLICY "profiles_admin_update" ON "public"."profiles" FOR UPDATE TO "authenticated" USING ("public"."is_mebp_admin"()) WITH CHECK ("public"."is_mebp_admin"());



CREATE POLICY "profiles_select_self_or_admin" ON "public"."profiles" FOR SELECT TO "authenticated" USING ((("id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."is_mebp_admin"()));



ALTER TABLE "public"."school_registration_requests" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "school_registration_requests_admin_select" ON "public"."school_registration_requests" FOR SELECT TO "authenticated" USING (( SELECT "public"."is_mebp_admin"() AS "is_mebp_admin"));



CREATE POLICY "school_registration_requests_staff_select" ON "public"."school_registration_requests" FOR SELECT TO "authenticated" USING ((("submitted_by" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."profiles" "p"
  WHERE (("p"."id" = ( SELECT "auth"."uid"() AS "uid")) AND ("p"."role" = 'staff'::"text") AND ("p"."is_active" = true) AND ("p"."invitation_status" = 'accepted'::"text"))))));



ALTER TABLE "public"."school_status_history" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "school_status_history_admin_select" ON "public"."school_status_history" FOR SELECT TO "authenticated" USING ("public"."is_mebp_admin"());



ALTER TABLE "public"."schools" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "schools_admin_insert" ON "public"."schools" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_mebp_admin"());



CREATE POLICY "schools_admin_update" ON "public"."schools" FOR UPDATE TO "authenticated" USING ("public"."is_mebp_admin"()) WITH CHECK ("public"."is_mebp_admin"());



CREATE POLICY "schools_select_admin_agent_or_assigned_staff" ON "public"."schools" FOR SELECT TO "authenticated" USING (("public"."is_mebp_admin"() OR ("public"."is_mebp_accepted_agent"() AND ("is_active" = true)) OR ("public"."is_mebp_accepted_staff"() AND ("is_active" = true) AND (EXISTS ( SELECT 1
   FROM "public"."staff_schools" "ss"
  WHERE (("ss"."school_id" = "schools"."id") AND ("ss"."profile_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("ss"."is_active" = true)))))));



ALTER TABLE "public"."staff_school_assignment_history" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "staff_school_assignment_history_admin_select" ON "public"."staff_school_assignment_history" FOR SELECT TO "authenticated" USING ("public"."is_mebp_admin"());



ALTER TABLE "public"."staff_schools" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "staff_schools_admin_insert" ON "public"."staff_schools" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_mebp_admin"());



CREATE POLICY "staff_schools_admin_update" ON "public"."staff_schools" FOR UPDATE TO "authenticated" USING ("public"."is_mebp_admin"()) WITH CHECK ("public"."is_mebp_admin"());



CREATE POLICY "staff_schools_select_own_or_admin" ON "public"."staff_schools" FOR SELECT TO "authenticated" USING (("public"."is_mebp_admin"() OR ("public"."is_mebp_accepted_staff"() AND ("profile_id" = ( SELECT "auth"."uid"() AS "uid")))));





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";






















































































































































REVOKE ALL ON FUNCTION "public"."activate_mebp_invited_profile"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."activate_mebp_invited_profile"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."activate_mebp_invited_profile"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_approve_school_registration_request"("p_request_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_approve_school_registration_request"("p_request_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_approve_school_registration_request"("p_request_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_change_school_status"("p_school_id" "uuid", "p_is_active" boolean, "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_change_school_status"("p_school_id" "uuid", "p_is_active" boolean, "p_reason" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_change_school_status"("p_school_id" "uuid", "p_is_active" boolean, "p_reason" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_reject_school_registration_request"("p_request_id" "uuid", "p_rejection_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_reject_school_registration_request"("p_request_id" "uuid", "p_rejection_reason" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_reject_school_registration_request"("p_request_id" "uuid", "p_rejection_reason" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_set_book_price"("p_book_id" bigint, "p_new_price" numeric, "p_change_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_set_book_price"("p_book_id" bigint, "p_new_price" numeric, "p_change_reason" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."assign_school_to_staff"("p_school_id" "uuid", "p_new_staff_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."assign_school_to_staff"("p_school_id" "uuid", "p_new_staff_id" "uuid", "p_reason" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."create_complete_order"("p_customer_name" "text", "p_phone" "text", "p_school_name" "text", "p_location" "text", "p_total_books" integer, "p_total_copies" integer) FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."create_complete_order"("p_customer_name" "text", "p_phone" "text", "p_school_name" "text", "p_location" "text", "p_total_books" integer, "p_total_copies" integer, "p_items" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_complete_order"("p_customer_name" "text", "p_phone" "text", "p_school_name" "text", "p_location" "text", "p_total_books" integer, "p_total_copies" integer, "p_items" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."create_complete_order"("p_customer_name" "text", "p_phone" "text", "p_school_name" "text", "p_location" "text", "p_total_books" integer, "p_total_copies" integer, "p_items" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_complete_order"("p_customer_name" "text", "p_phone" "text", "p_school_name" "text", "p_location" "text", "p_total_books" integer, "p_total_copies" integer, "p_items" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."end_school_staff_assignment"("p_school_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."end_school_staff_assignment"("p_school_id" "uuid", "p_reason" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."generate_order_reference"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."is_mebp_accepted_agent"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_mebp_accepted_agent"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."is_mebp_accepted_staff"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_mebp_accepted_staff"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."is_mebp_active_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_mebp_active_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_mebp_active_user"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_mebp_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_mebp_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_mebp_admin"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."prevent_book_price_history_mutation"() FROM PUBLIC;



GRANT ALL ON FUNCTION "public"."prevent_school_status_history_mutation"() TO "anon";
GRANT ALL ON FUNCTION "public"."prevent_school_status_history_mutation"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."prevent_school_status_history_mutation"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."prevent_staff_school_assignment_history_mutation"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."prevent_staff_school_assignment_history_mutation"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."submit_school_registration_request"("p_name" "text", "p_school_code" "text", "p_contact_person" "text", "p_address" "text", "p_city" "text", "p_state" "text", "p_phone" "text", "p_email" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."submit_school_registration_request"("p_name" "text", "p_school_code" "text", "p_contact_person" "text", "p_address" "text", "p_city" "text", "p_state" "text", "p_phone" "text", "p_email" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."submit_school_registration_request"("p_name" "text", "p_school_code" "text", "p_contact_person" "text", "p_address" "text", "p_city" "text", "p_state" "text", "p_phone" "text", "p_email" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."validate_school_assignment"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."validate_school_assignment"() TO "service_role";


















GRANT ALL ON TABLE "public"."agent_schools" TO "authenticated";
GRANT ALL ON TABLE "public"."agent_schools" TO "service_role";



GRANT SELECT ON TABLE "public"."book_price_history" TO "authenticated";



GRANT SELECT ON TABLE "public"."book_prices" TO "authenticated";



GRANT SELECT,MAINTAIN ON TABLE "public"."books" TO "anon";
GRANT SELECT,MAINTAIN ON TABLE "public"."books" TO "authenticated";
GRANT ALL ON TABLE "public"."books" TO "service_role";



GRANT ALL ON SEQUENCE "public"."books_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."books_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."books_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."categories" TO "anon";
GRANT ALL ON TABLE "public"."categories" TO "authenticated";
GRANT ALL ON TABLE "public"."categories" TO "service_role";



GRANT ALL ON SEQUENCE "public"."categories_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."categories_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."categories_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."enquiries" TO "service_role";
GRANT SELECT,UPDATE ON TABLE "public"."enquiries" TO "authenticated";



GRANT ALL ON SEQUENCE "public"."enquiries_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."enquiries_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."enquiries_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."enquiry_items" TO "service_role";
GRANT SELECT ON TABLE "public"."enquiry_items" TO "authenticated";



GRANT ALL ON SEQUENCE "public"."enquiry_items_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."enquiry_items_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."enquiry_items_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



GRANT ALL ON TABLE "public"."school_registration_requests" TO "service_role";
GRANT SELECT ON TABLE "public"."school_registration_requests" TO "authenticated";



GRANT ALL ON TABLE "public"."school_status_history" TO "service_role";
GRANT SELECT ON TABLE "public"."school_status_history" TO "authenticated";



GRANT SELECT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."schools" TO "authenticated";
GRANT ALL ON TABLE "public"."schools" TO "service_role";



GRANT INSERT("name"),UPDATE("name") ON TABLE "public"."schools" TO "authenticated";



GRANT INSERT("school_code"),UPDATE("school_code") ON TABLE "public"."schools" TO "authenticated";



GRANT INSERT("address"),UPDATE("address") ON TABLE "public"."schools" TO "authenticated";



GRANT INSERT("city"),UPDATE("city") ON TABLE "public"."schools" TO "authenticated";



GRANT INSERT("state"),UPDATE("state") ON TABLE "public"."schools" TO "authenticated";



GRANT INSERT("phone"),UPDATE("phone") ON TABLE "public"."schools" TO "authenticated";



GRANT INSERT("email"),UPDATE("email") ON TABLE "public"."schools" TO "authenticated";



GRANT INSERT("contact_person"),UPDATE("contact_person") ON TABLE "public"."schools" TO "authenticated";



GRANT UPDATE("updated_at") ON TABLE "public"."schools" TO "authenticated";



GRANT SELECT ON TABLE "public"."staff_school_assignment_history" TO "authenticated";



GRANT ALL ON TABLE "public"."staff_schools" TO "authenticated";
GRANT ALL ON TABLE "public"."staff_schools" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";































