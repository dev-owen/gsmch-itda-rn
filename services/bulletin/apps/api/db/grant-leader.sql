-- Apply team-news-schema.sql and have the leader sign in with Google once.
-- psql -v ON_ERROR_STOP=1 -v leader_email='person@example.com' -f db/grant-leader.sql
WITH approved AS (
  SELECT u.id, left(btrim(COALESCE(u.name, '')), 50) AS name
  FROM "user" u
  WHERE u.email = :'leader_email'
    AND EXISTS (SELECT 1 FROM "account" a WHERE a."userId" = u.id AND a."providerId" = 'google')
), members AS (
  INSERT INTO app_users (user_id, name, role)
  SELECT id, name, 'leader' FROM approved WHERE true
  ON CONFLICT (user_id) DO UPDATE SET
    role = 'leader',
    version = app_users.version + CASE WHEN app_users.role <> 'leader' THEN 1 ELSE 0 END,
    updated_at = CASE WHEN app_users.role <> 'leader' THEN now() ELSE app_users.updated_at END
  WHERE app_users.status = 'active'
  RETURNING user_id
), revoked AS (
  DELETE FROM admin_users WHERE user_id IN (SELECT user_id FROM members)
  RETURNING user_id
)
SELECT user_id, 'leader' AS role FROM members;
