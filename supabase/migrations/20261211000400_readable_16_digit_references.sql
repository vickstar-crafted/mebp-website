-- =====================================================================
-- References keep their readable form, with a 16-digit running number:
--
--   website order      MEBP-20261211-0000000000000051
--   staff/agent order  MEBP-SO-20261211-0000000000000051
--   receipt            MEBP-RCPT-20261211-0000000000000051
--
-- The date is the Lagos date. The 16-digit number comes from the same
-- counters as before, so it keeps counting up from where each one is now.
-- This replaces the random format from the previous migration. Records that
-- already exist are never changed.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.generate_reference(p_kind integer)
RETURNS text
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
    v_date text := pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'Africa/Lagos', 'YYYYMMDD');
    v_prefix text;
    v_seq bigint;
BEGIN
    IF p_kind = 1 THEN
        v_prefix := 'MEBP-';
        v_seq := pg_catalog.nextval('public.enquiries_order_reference_seq'::regclass);
    ELSIF p_kind = 2 THEN
        v_prefix := 'MEBP-SO-';
        v_seq := pg_catalog.nextval('public.sales_orders_reference_seq'::regclass);
    ELSIF p_kind = 3 THEN
        v_prefix := 'MEBP-RCPT-';
        v_seq := pg_catalog.nextval('public.receipt_number_seq'::regclass);
    ELSE
        RAISE EXCEPTION 'Unknown reference type.';
    END IF;

    RETURN v_prefix || v_date || '-' || pg_catalog.lpad(v_seq::text, 16, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.generate_reference(integer) FROM PUBLIC, anon, authenticated;
