-- Apply after event-schema.sql.
ALTER TABLE events ADD COLUMN IF NOT EXISTS external_links jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(external_links) = 'array' AND jsonb_array_length(external_links) <= 10);

CREATE TABLE IF NOT EXISTS event_bulletin_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bulletin_date date NOT NULL,
  source_item text NOT NULL CHECK (char_length(source_item) BETWEEN 1 AND 240),
  item_key text NOT NULL CHECK (char_length(item_key) BETWEEN 1 AND 240),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  UNIQUE (bulletin_date,item_key)
);

CREATE TABLE IF NOT EXISTS event_bulletin_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id uuid NOT NULL REFERENCES event_bulletin_imports(id) ON DELETE RESTRICT,
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  operation text NOT NULL CHECK (operation IN ('create','update')),
  approved_by text NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  event_version integer NOT NULL CHECK (event_version > 0),
  UNIQUE (import_id,request_hash)
);
