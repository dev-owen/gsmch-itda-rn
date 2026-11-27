-- Used by the local-only setup script after the event and retreat schemas.
WITH examples(id, title, category, description, days_ahead, accepts_registration) AS (
  VALUES
    ('f68923cd-51aa-4730-88aa-000000000001'::uuid, '[테스트] 잇다 신청·취소 체험', 'event',
      '테스트 DB에서 신청과 취소를 확인하는 가상 행사입니다.', 1, true),
    ('f68923cd-51aa-4730-88aa-000000000002'::uuid, '[테스트] 주중 모임 안내', 'event',
      '행사 목록과 상세 보기를 확인하는 가상 일정입니다.', 3, false),
    ('f68923cd-51aa-4730-88aa-000000000003'::uuid, '[테스트] 주말 섬김 모집', 'recruitment',
      '모집 분류와 검색을 확인하는 가상 일정입니다.', 6, false)
), dated AS (
  SELECT *, (((now() AT TIME ZONE 'Asia/Seoul')::date + days_ahead) + time '19:00') AT TIME ZONE 'Asia/Seoul' AS start_time
  FROM examples
)
INSERT INTO events (id, title, category, description, location, starts_at, ends_at,
  publication_status, registration_enabled, registration_opens_at, registration_closes_at,
  cancellation_closes_at, is_demo)
SELECT id, title, category, description, '테스트용 가상 장소', start_time, start_time + interval '1 hour',
  'published', accepts_registration, CASE WHEN accepts_registration THEN now() END,
  CASE WHEN accepts_registration THEN start_time - interval '1 hour' END,
  CASE WHEN accepts_registration THEN start_time - interval '1 hour' END, true
FROM dated
ON CONFLICT (id) DO NOTHING;
