-- Apply in one transaction after event-schema.sql. This also upgrades existing member roles.
ALTER TABLE app_users DROP CONSTRAINT IF EXISTS app_users_role_check;
ALTER TABLE app_users ADD CONSTRAINT app_users_role_check CHECK (role IN ('admin','leader','user'));

CREATE TABLE IF NOT EXISTS team_news (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  author_id text REFERENCES app_users(user_id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  category text NOT NULL CHECK (category IN ('예배','제자','국내선교','해외선교','중보기도','셀','새가족','봉사','미디어','믿음의 모험','재정')),
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 5000),
  contact text NOT NULL CHECK (char_length(btrim(contact)) BETWEEN 1 AND 200),
  application_url text,
  starts_on date,
  ends_on date,
  image_id uuid UNIQUE,
  image_type text CHECK (image_type IN ('image/jpeg','image/png','image/webp')),
  image_bytes bytea CHECK (octet_length(image_bytes) BETWEEN 1 AND 524288),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  CHECK ((starts_on IS NULL AND ends_on IS NULL)
    OR (starts_on IS NOT NULL AND ends_on IS NOT NULL AND starts_on <= ends_on)),
  CHECK ((image_id IS NULL AND image_type IS NULL AND image_bytes IS NULL)
    OR (image_id IS NOT NULL AND image_type IS NOT NULL AND image_bytes IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS team_news_author_sequence_idx ON team_news (author_id, sequence DESC);
