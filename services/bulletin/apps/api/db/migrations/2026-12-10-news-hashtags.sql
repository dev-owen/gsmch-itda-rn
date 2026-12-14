-- The published announcements verified against the production feed on December 10.
UPDATE events AS event
SET hashtags = seed.hashtags, version = event.version + 1, updated_at = now()
FROM (VALUES
  ('27c64a05-5499-4a75-82f9-7be0260714fd'::uuid, '2027 모험원 대모집', ARRAY['믿음의 모험']::text[]),
  ('c572dc6e-97a4-4012-8211-330d639c8030'::uuid, '성탄 프로젝트 참여 안내', ARRAY[]::text[]),
  ('3dcce3bd-c319-4791-aa8e-19595142ebfe'::uuid, '젊은이교회 셀 OT', ARRAY['셀']::text[])
) AS seed(id, title, hashtags)
WHERE event.id = seed.id AND event.title = seed.title AND event.deleted_at IS NULL
  AND event.hashtags IS DISTINCT FROM seed.hashtags;
