# 잇다 모바일 앱

선한목자 젊은이교회 행사 앱입니다. Expo SDK 58 / React Native / Expo Router를 사용합니다.

```sh
npm ci
cp .env.example .env.local
npm start
```

Node.js 22.13 이상을 사용하세요. API·DB·OAuth 설정 및 전체 실행 순서는 작업공간 루트의 `README.md`에 있습니다.

```sh
npm run lint
npm run typecheck
npm run export
```

공개 소식과 수련회 안내에서 외부 신청 링크를 열 수 있습니다. 팀 사역 탭에서 열 팀을 둘러보고 팀별 단답형 퀴즈를 풀 수 있습니다. 소식 확인, 팀 소개, 퀴즈 활동 기록은 기기 또는 브라우저에 저장되며, 첫 출석 배지는 로그인한 계정의 행사 출석 기록으로 확인합니다. 계정 관리는 카카오 또는 iOS Apple 로그인을 사용합니다. 행사 링크와 기존 접수·출석 기록은 Google로 로그인한 웹 관리자 대시보드에서 관리합니다.

카카오 브라우저 로그인은 `itda://` scheme을 사용하는 네이티브 빌드에서 확인합니다. Apple 로그인은 iOS 앱 ID의 Sign in with Apple 활성화와 갱신된 서명이 필요합니다. 기존 이용자가 아직 동의하지 않았거나 방침 버전이 바뀌면 앱에서 다시 확인합니다. 탈퇴는 **내 계정 → 계정 삭제**에서 현재 로그인 수단으로 본인을 확인한 뒤 진행합니다. 앱에 OAuth 비밀키를 넣지 마세요.

가입할 때 만 14세 이상인지 확인합니다. 카카오 최초 가입은 이름, 성별과 또래 선택 또는 비성도 확인을 저장해야 끝납니다. 성도 정보 수집·이용은 별도로 동의받으며, 또래를 선택하면 관리자 웹의 성도 인증 요청에 표시됩니다. 운영 반영 전에 `event-schema.sql`의 `signup_completed_at`과 `member_information_consented_at` 컬럼을 적용하고, 최신 방침 버전을 제공하는 API와 앱에서 동의 절차를 검증합니다.

## iOS 시뮬레이터 연결 오류

로컬 API를 사용하는 빌드에서는 API 서버와 PostgreSQL이 실행 중이어야 합니다. 기본 주소는 `http://localhost:8787`입니다. 별도 포트로 빌드했다면 그 포트의 API를 실행한 뒤 같은 주소의 `/v1/health`가 HTTP 200을 반환하는지 확인하세요. 서버가 복구되면 앱에서 **다시 불러오기**를 누릅니다.

운영 API를 확인하는 시뮬레이터 빌드는 `EXPO_PUBLIC_API_URL=https://itda-api.gsmch-youth-dev.workers.dev`를 지정해 만듭니다. 이미 설치한 Release 빌드는 API 주소가 번들에 포함되므로, 주소를 바꾸려면 빌드하고 다시 설치해야 합니다.

## Android 내부 테스트

`preview`로 빌드한 테스트 APK는 EAS 빌드 페이지의 **Install** 링크로 설치합니다. Play Console의 Android 테스트 트랙에 올릴 AAB는 `android-alpha` 프로필을 사용합니다. 설치 이름은 `잇다-alpha`이며, 기존 잇다 썸네일과 동일한 패키지 이름을 사용해 내부 테스트 앱을 업데이트합니다. 공개 출시용 AAB는 `production` 프로필로 빌드합니다.

```sh
npx eas-cli@latest build --platform android --profile preview
npx eas-cli@latest build --platform android --profile android-alpha
adb logcat -v time 'ReactNativeJS:I' '*:S'
```

로그를 볼 때 USB 디버깅 기기에서 앱의 행사 화면을 새로고침하고 `[잇다] api.response`의 `requestId`를 확인하세요. Cloudflare의 **Workers & Pages → itda-api → Observability → Logs**에서 같은 값의 `itda_api_request`를 찾을 수 있습니다. `[잇다] oauth.start`, `oauth.complete`, `oauth.incomplete`로 앱에서 로그인 진행 상태를 확인합니다.

배포 앱의 크래시와 진단 로그는 Sentry에서 확인할 수 있습니다. 앱과 Worker의 프로젝트 설정 및 `requestId` 검색 방법은 [Sentry 운영 로그 안내](../../services/bulletin/docs/itda-free-deployment.md#sentry-운영-로그)를 참고하세요.

본문·입력창·탭은 플랫폼 시스템 산세리프를 사용합니다. 브랜드 등 선택한 텍스트는 `AppText`의 `tone="display"`로 명조를 사용합니다. 한글은 나눔명조를 포함하고, Tiempos Text 앱용 파일은 아직 제공되지 않아 영문 디스플레이 텍스트에 기본 셰리프를 사용합니다. 파일 추가 방법은 [글꼴 안내](assets/fonts/README.md)를 참고하세요.

## 디자인

현재 모바일 디자인은 [Apple이 공개한 Headspace iOS 화면과 디자인 소개](https://developer.apple.com/news/?id=fkfnhq8u), [Meetup의 공개 앱 소개](https://www.meetup.com/apps/)를 참고합니다. Headspace의 밝은 색면·간결한 콘텐츠 위계와 Meetup의 날짜·장소 중심 탐색 방식을 교회 소식에 맞춰 적용했습니다. 원본 화면이나 브랜드 이미지는 앱 자산으로 복사하지 않았습니다.

[UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)의 디자인 시스템·React Native 검색 지침을 검토해 시스템 본문 글꼴, 주요 탐색·공통 컨트롤의 44pt 이상 터치 영역, 명시적인 선택·누름·입력 포커스 상태, 안전영역 여백을 적용했습니다. 검색이 제안한 일반 웹 랜딩 구성과 보라색 팔레트는 이 앱에 맞지 않아 채택하지 않았으며, 기존 브랜드를 기반으로 크림·세이지·살구와 테라코타 강조색을 직접 조정했습니다. 공통 팔레트는 `src/theme/tokens.ts`, 본문/디스플레이 글꼴은 `src/components/app-text.tsx`, 버튼·카드·입력창은 `src/components/ui.tsx`에서 관리합니다.

Mobbin 공식 MCP는 연결·인증했지만 계정의 유료 플랜 제한으로 검색 결과를 가져오지 못했습니다. 이번 변경은 사용자가 승인한 공개 웹 레퍼런스를 바탕으로 구현했습니다.

이전 구성의 출처: [사용자가 지정한 KitCraft 소개 글](https://payhip.com/KitCraftkosmu/blog/news/open-figma-with-a-head-start-find-your-next-free-ui-kit)의 [SkillSnap — Microlearning Mobile App UI](https://www.creativefabrica.com/product/skillsnap-microlearning-mobile-app-ui/)를 참고했습니다. 편집 중심의 콘텐츠 카드, 대표 소식, 분류 탐색, 둥근 하단 메뉴를 교회 소식과 수련회 신청 흐름에 맞춰 구현했습니다. 공통 색상은 `src/theme/tokens.ts`, 버튼·카드·입력창은 `src/components/ui.tsx`에 있습니다.

원본 키트는 구독/무료 체험 상품입니다. 가입·결제·체험 시작 없이 공개 미리보기의 일반적인 구성 방식을 참고했으며, 원본 Figma 파일·사진·유료 폰트는 포함하지 않았습니다. 화면 내 공통 아이콘과 공동체·수련회·섬김 일러스트는 이 앱에서 직접 작성한 SVG 컴포넌트입니다. 실제 교회 건물이나 행사장을 나타내지 않습니다.

하단 탭에는 [Flaticon Uicons](https://www.flaticon.com/uicons)의 Regular Rounded 아이콘(신문·캠핑·사용자)을 사용합니다. 원본 폰트와 추출 JSON은 저장소에 포함하지 않습니다. `npm ci`가 고정된 공식 배포본 3.3.1을 설치한 뒤, 폰트 SHA-256을 확인하고 윤곽선을 로컬에서 생성합니다. 팀 사역 탭에는 앱 공통 팀 아이콘을 사용합니다. 시작·내보내기 및 `npm run prebuild` 전에 같은 생성기를 실행합니다. 설치 스크립트를 생략했다면 `npm run generate:icons`를 먼저 실행하세요. 생성한 아이콘은 `react-native-svg`로 표시하므로 실행 중에는 네트워크가 필요하지 않습니다. 내 계정 화면에 `Uicons by Flaticon` 출처 링크를 표시합니다. 버전과 라이선스는 [아이콘 안내](assets/icons/flaticon/README.md)에 기록했습니다.
