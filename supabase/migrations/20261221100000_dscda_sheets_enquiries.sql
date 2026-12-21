-- The digest is provisioned independently from the Hostinger server credential.
BEGIN;

CREATE SCHEMA IF NOT EXISTS dscda_sheets_private;
REVOKE ALL ON SCHEMA dscda_sheets_private FROM PUBLIC;
GRANT USAGE ON SCHEMA dscda_sheets_private TO anon;

CREATE TABLE IF NOT EXISTS dscda_sheets_private.export_credential (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    key_digest bytea NOT NULL CHECK (octet_length(key_digest) = 32)
);

REVOKE ALL ON dscda_sheets_private.export_credential FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION dscda_sheets_private.read_enquiries(sync_key text, after_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    expected_digest bytea;
    results jsonb;
BEGIN
    IF sync_key IS NULL OR sync_key !~ '^[0-9a-f]{64}$' THEN
        RAISE insufficient_privilege USING MESSAGE = 'Invalid export credential';
    END IF;

    SELECT c.key_digest INTO expected_digest
    FROM dscda_sheets_private.export_credential AS c
    WHERE c.singleton;

    IF expected_digest IS DISTINCT FROM pg_catalog.sha256(pg_catalog.convert_to(sync_key, 'UTF8')) THEN
        RAISE insufficient_privilege USING MESSAGE = 'Invalid export credential';
    END IF;

    SELECT coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(export_rows) ORDER BY export_rows.id), '[]'::jsonb)
    INTO results
    FROM (
        SELECT
            e.id,
            pg_catalog.to_char(e.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') AS created_at,
            e.source_type,
            e.name,
            e.company,
            e.email,
            e.phone,
            e.product_interest,
            e.message,
            e.status,
            nullif(pg_catalog.btrim(p.full_name), '') AS salesperson,
            pg_catalog.to_char(e.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') AS updated_at
        FROM public.enquiries AS e
        LEFT JOIN public.profiles AS p ON p.user_id = e.assigned_to
        WHERE e.id > coalesce(after_id, '00000000-0000-0000-0000-000000000000'::uuid)
        ORDER BY e.id
        LIMIT 101
    ) AS export_rows;

    RETURN results;
END;
$$;

REVOKE ALL ON FUNCTION dscda_sheets_private.read_enquiries(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION dscda_sheets_private.read_enquiries(text, uuid) TO anon;

CREATE OR REPLACE FUNCTION public.dscda_sheets_enquiries(sync_key text, after_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT dscda_sheets_private.read_enquiries(sync_key, after_id);
$$;

REVOKE ALL ON FUNCTION public.dscda_sheets_enquiries(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dscda_sheets_enquiries(text, uuid) TO anon;

NOTIFY pgrst, 'reload schema';
COMMIT;
