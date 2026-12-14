# 잇다 어드민

기존 React 관리자 웹에서 잇다 앱과 같은 API·PostgreSQL 데이터를 관리합니다. 별도 서비스나 회원 DB를 만들지 않습니다.

## 실행과 접속

Node.js 22.13 이상이 필요합니다. 처음 준비하는 환경은 저장소 루트 README의 의존성 설치와 `npm run setup:itda` 절차를 따릅니다. 두 터미널에서 각각 실행합니다.

```sh
cd services/bulletin
npm run dev:itda
```

```sh
cd services/bulletin
npm run dev:web
```

`http://localhost:5173/admin`으로 접속합니다. Google OAuth 콜백은 API 주소인 `http://localhost:8787/api/auth/callback/google`에 등록합니다. 관리자 웹 주소는 서버의 `WEB_ORIGIN` 또는 `EXTRA_TRUSTED_ORIGINS`에 포함되어야 합니다. 배포 시 웹의 `VITE_API_BASE_URL`에 잇다 API 주소를 지정합니다. 같은 호스트에서 서비스하면 빈 값으로 둡니다.

Google 로그인 후 운영자가 DB에서 승인한 활성 계정만 관리 기능을 사용할 수 있습니다. 기본 승인 범위 `content`는 콘텐츠 관리용이며, 회원 정보·출석·통합 승인에는 별도로 `members` 범위가 필요합니다. 팀 소식을 작성하는 리더 권한은 `apps/api/db/grant-leader.sql`로 부여합니다. 리더는 **팀 소식 관리** 메뉴만 이용하고 본인이 작성한 소식만 수정하거나 삭제할 수 있습니다. [관리자 승인 절차](api-authentication.md#관리자-등록과-마이그레이션)

## 메뉴

| 주소 | 기능 |
| --- | --- |
| `/admin`, `/admin/news` | 앱 소식 검색·편집·공개 상태 관리 |
| `/admin/users` | 로그인 회원 관리 |
| `/admin/team-news` | 앱에 공개할 팀 소식 작성·수정·삭제 (리더는 이 메뉴만 이용) |
| `/admin/bulletins` | 기존 주보 목록·작성 |
| `/admin/site-info` | 기존 교회 안내 편집 |

### 소식 관리

- 등록된 소식의 제목·본문·장소를 검색하고 공개·숨김·초안 상태로 필터링합니다.
- 소식의 **수정**에서 제목·본문·일정과 외부 링크를 편집합니다. 일정은 한국 시간으로 입력하며, 종일 일정에는 날짜를 입력합니다.
- 공개 상태를 선택한 뒤 **저장**하면 앱 표시 여부에 반영됩니다. 성도 전용 소식은 인증된 성도에게 표시됩니다.
- 소식 목록에서 **삭제**를 선택하고 확인하면 앱과 관리자 소식 목록에서 사라집니다. 기존 신청과 주보 반영 이력은 보존합니다.
- 주보에서 가져온 소식의 제목·본문·일정을 수정하면 해당 소식은 수동 동기화로 전환됩니다.
- 이전 접수 관리 주소인 `/admin/retreats`는 소식 목록으로 이동합니다.

### 회원 관리

- 앱 회원의 이름·이메일·연락처를 검색하고 성도 인증 요청·인증 완료·미인증 상태를 필터링합니다. 목록은 페이지당 최대 50명입니다.
- 회원 상세에서 이름·또래·성별·연락처를 수정하고 성도 인증 승인·해제를 처리합니다. 인증 해제는 재확인을 거칩니다.
- 이메일·로그인 수단·관리자 역할은 읽기 전용입니다. 공급자 이름만 표시하며 로그인 토큰·세션·연결 계정 식별자는 노출하지 않습니다.
- 앱 등록일은 `app_users.created_at`, 마지막 정보 변경은 `app_users.updated_at`입니다. 실제 마지막 로그인 시각을 의미하지 않습니다.
- 신청 내역에서 회원의 기존 신청 및 출석 상태를 조회할 수 있습니다. 기본 정보 수정은 회원 계정에 적용합니다.

### 앱 소식과 리더 권한

- Google로 로그인한 리더는 `/admin/team-news`에서 소식을 작성하고 본인이 작성한 소식을 수정하거나 삭제합니다. 관리자는 모든 팀 소식을 관리할 수 있습니다.
- 이름·팀·설명·문의가 필요합니다. 신청 링크, 기간, 이미지 한 장은 선택입니다. 문의를 포함해 저장한 내용은 앱에 공개됩니다.
- 기간은 한국 시간으로 표시합니다. 하루 소식은 시작일만 입력하면 됩니다. 기간이 지난 소식은 앱의 ‘지난 소식’에 표시됩니다. 홈의 다가오는 소식과 소식 목록에서 진행 중이거나 예정된 소식, 기간 없는 소식을 볼 수 있고 제목·팀·설명·문의로 검색할 수 있습니다.

리더로 지정할 계정으로 Google 로그인을 한 번 완료한 뒤 잇다 DB에서 아래 명령을 실행합니다.

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v leader_email='person@example.com' -f apps/api/db/grant-leader.sql
```

관리자로 등록된 이메일을 지정하면 리더로 변경됩니다. 권한을 회수할 때는 승인 모드에서 해당 계정의 `app_users.role`을 `user`로 바꾸고 `version`을 증가시킵니다.

## 권한과 데이터 처리

관리자 API는 서버에서 Better Auth 세션과 활성 상태의 `app_users.role`을 확인하고 `Cache-Control: no-store`로 응답합니다. 수정 시에는 트랜잭션 안에서 관리자 권한을 재확인하고 `expectedVersion`으로 동시 수정을 검사합니다. 다른 변경이 먼저 저장되면 최신 정보를 불러온 뒤 다시 처리합니다.

관리자 데이터는 공개 주보의 오프라인 캐시와 분리되어 있습니다.

기존 잇다 이벤트 스키마와 외부 링크 스키마가 적용된 환경에서 소식 관리를 사용할 수 있습니다. 기존 DB에 소식 삭제를 배포할 때는 `apps/api/db/migrations/event-news-deletion.sql`을 적용합니다.

팀 소식 관리를 쓰려면 API와 웹 배포 전에 잇다 DB에 `team-news-schema.sql`을 적용합니다. 기존 역할 제약을 갱신하고 팀 소식과 이미지를 저장할 테이블을 추가합니다.

```sh
psql "$DATABASE_URL" --single-transaction -v ON_ERROR_STOP=1 -f apps/api/db/team-news-schema.sql
```

## 관리자 API

- `GET /v1/admin/events?search=&publicationStatus=published|hidden|draft&limit=25&cursor=`는 소식을 검색하고 상태별로 필터링합니다.
- `PATCH /v1/admin/events/:id`는 `expectedVersion`과 함께 전달한 소식 필드를 저장합니다.
- `GET /v1/admin/users?search=&verification=verified|pending|unverified&limit=50&cursor=`: 기본 프로필·이메일·공급자 이름·앱 등록일·정보 변경일 목록.
- `GET /v1/admin/users/:id`: 활성 회원 상세.
- `PATCH /v1/admin/users/:id/profile`: `expectedVersion`과 변경할 `name`, `peerGroup`, `gender`, `phoneNumber` 중 하나 이상. 이름 이외의 값은 `null`로 비울 수 있습니다.
- `GET /v1/admin/users/:id/registrations?limit=50&cursor=`: 해당 회원의 신청 이력. 행사 상세와 신청 시점의 답변을 포함합니다.

기존 `PATCH /v1/admin/users/:id`와 `POST /v1/admin/users/:id/member-verification`의 성도 인증 계약은 유지합니다.
