ALTER TABLE events ADD COLUMN IF NOT EXISTS deleted_at timestamptz
  CONSTRAINT events_deleted_hidden CHECK (deleted_at IS NULL OR publication_status = 'hidden');
