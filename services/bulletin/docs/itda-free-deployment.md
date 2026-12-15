# 잇다 무료 Worker와 TestFlight

잇다 API와 관리자 웹은 `https://itda-api.gsmch-youth-dev.workers.dev`에서 제공한다. 관리자 웹은 `/admin`, 공개 개인정보 처리방침은 `/privacy`, 계정 삭제 요청은 `/account-deletion`, 고객 지원은 `/support`에 있다. 기존 주보는 별도 Worker에 있고 잇다는 공개 주보 데이터를 가져와 자체 DB에 저장한다.

배포한 Neon Free 프로젝트는 `itda` (`odd-firefly-01304551`), 리전은 AWS 싱가포르다. Hyperdrive `itda-postgres`는 이 프로젝트의 `itda` DB에 TLS로 연결한다. 마이그레이션과 공개 주보 최초 가져오기를 완료했다. OAuth, 운영자 이름과 이메일을 등록한 후 실계정으로 검증한다.

Play 내부 테스트 및 TestFlight 로그인 검증은 [검증 전용 환경 안내](itda-staging.md)를 따른다.

## 인증 보안 패치 적용 순서

1. 점검 시간에 기존 Worker의 인증·계정 쓰기를 중지하고 잇다 DB를 백업한다. 이전 서명 키를 안전하게 확보하고 로그인 승인 명단을 확인한다.
2. `apps/api/db/event-schema.sql`과 `apps/api/db/account-schema.sql`을 순서대로 적용한다. 승인 범위가 비어 있는 기존 계정의 관리자 접근이 종료된다. 실제 담당자만 [관리자 승인 절차](api-authentication.md#관리자-등록과-마이그레이션)로 다시 승인한다.
3. 서명 키와 별개인 32자 이상의 무작위 `APPLE_REVOCATION_SECRET`을 생성해 Worker와 마이그레이션 환경에 같은 값으로 설정한다. 서비스 루트에서 잇다 전용 `DATABASE_URL`, **기존** `BETTER_AUTH_SECRET`을 지정한 환경으로 `node deployment/rotate-credentials.mjs`를 실행한다. 실패하면 트랜잭션이 취소된다. 같은 키로 재실행해 이전 및 정리 건수가 모두 0인지 확인한다.
4. 새 무작위 `BETTER_AUTH_SECRET`을 Worker에 설정하고 기존 DB 세션을 폐기한다. 앞으로 서명 키를 교체할 때도 Apple 전용 키는 유지한다. Google Play 앱 서명 인증서의 SHA-256 지문을 Worker의 `ANDROID_APP_CERT_SHA256`에 설정하고 iOS의 `APPLE_TEAM_ID` 및 `APPLE_BUNDLE_ID`를 배포 앱 식별자와 대조한다.
5. `node deployment/prepare-free.mjs itda`로 설정을 다시 생성하고 패치된 Worker를 배포한다. 동일한 HTTPS API 주소를 사용해 Android와 iOS 앱을 **새 네이티브 빌드**로 배포한다. 기존 앱의 쿠키 기반 카카오 복귀는 업데이트가 필요하다. 도메인의 `/.well-known/assetlinks.json`과 `/.well-known/apple-app-site-association`에서 배포 인증서 및 앱 식별자를 확인한다.
6. 점검용 계정으로 Play 내부 테스트와 TestFlight에서 카카오 로그인 복귀, iOS Apple 로그인, 각 공급자의 탈퇴 및 재가입을 확인한다. 미승인 Google 계정, 콘텐츠 관리자, 회원 관리자로 각각 로그인해 권한 범위를 확인하고 서비스를 재개한다.

## 한국 공개 출시 체크리스트

### 공통 준비

- [x] 운영 Worker의 공개 개인정보 처리자와 문의 이메일을 설정했다. `/privacy`에서 처리자 표시를, `/privacy`와 `/account-deletion`에서 비로그인 접근과 이메일 링크를 확인했다.
- [ ] 웹 탈퇴 접수 담당자가 테스트 계정으로 본인 확인, 삭제 처리, 결과 안내까지 검증한다.
- [x] 첫 출시 신청 화면과 API 신규 저장에서 기도제목 수집을 제외했다.
- [x] 스토어 지원 URL용 `/support`를 운영 Worker에 배포했다. 비로그인 상태에서 문의 이메일과 계정 삭제 링크를 확인했다.
- [x] 첫 출시 가입·신청은 만 14세 이상으로 정했다. 카카오 가입 시 성도 여부와 성별을 계속 확인하며, 성도 정보는 별도 동의받도록 앱과 API를 준비했다. [개인정보 보호법](https://www.law.go.kr/법령/개인정보보호법)
- [ ] `event-schema.sql`의 성도 정보 동의 컬럼이 운영 DB에 있는지 확인하고, 개인정보 방침 버전 3 API와 최신 앱으로 연령 확인·재동의·성도 정보 별도 동의·탈퇴 경로를 검증한다.
- [ ] Cloudflare와 싱가포르 Neon DB의 처리 범위, 국외 이전 근거·고지, 계정·신청·출석·CSV의 보유 및 파기 기준을 확정하고 방침과 앱 동의를 맞춘다.
- [ ] 교회 이름·로고·주보·사진 사용 권한과 스토어 판매자 명의를 확인한다. 심사용 일반 계정과 관련 링크가 있는 공개 행사를 준비하고, 성도 전용 행사도 출시한다면 승인된 테스트 계정으로 접근을 검증한다.

### iOS · App Store

- [ ] 제출 주체(개인 또는 조직)를 확정한다. App Store Connect의 약관, 앱 레코드, 한국 연락처 인증과 Apple 로그인 권한을 확인한다. [Apple 심사 지침](https://developer.apple.com/app-store/review/guidelines/) · [한국 규정 정보](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-korea-compliance-information)
- [x] Expo와 React Native 의존성의 필수 사유 API를 앱 Privacy Manifest 설정에 반영했다. TestFlight와 `production` 프로필에서 같은 `sdk-58` iOS 빌드 이미지를 사용한다.
- [ ] EAS 비대화형 TestFlight 빌드가 배포 인증서 확인 단계에서 멈췄다. 제출 주체가 사용할 Apple Developer 팀을 확인하고 기존 배포 인증서와 프로비저닝 프로파일을 대화형으로 검증한다.
  `apps/mobile`에서 `npx eas-cli@latest credentials --platform ios`를 실행한다. `testflight`를 선택하고 Apple 로그인·2단계 인증을 완료한 뒤 제출 팀의 **Build Credentials → All**에서 `com.gsmchyouth.itda`에 연결된 배포 인증서와 App Store 프로비저닝 프로파일을 확인한다. 나열된 인증서 중 유효한 인증서를 재사용하고 프로파일이 만료되었거나 Apple 로그인 권한이 빠져 있으면 갱신한다. [Expo 서명 권한](https://docs.expo.dev/app-signing/apple-developer-program-roles-and-permissions/) · [Apple App Store 프로파일](https://developer.apple.com/help/account/provisioning-profiles/create-an-app-store-provisioning-profile/)
- [ ] 최종 iOS 빌드의 SDK 버전, Apple 로그인 권한과 `PrivacyInfo.xcprivacy`를 확인하고, 암호화 수출 규정 질문을 답한다. [최소 요구사항](https://developer.apple.com/support/upcoming-requirements/) · [Privacy Manifest](https://docs.expo.dev/guides/apple-privacy/)
- [ ] TestFlight에서 비로그인 조회와 행사 상세의 외부 신청 안내 링크, 카카오·Apple 가입, 인앱 탈퇴, 로그인 제공자 연결 해제, 탈퇴 후 재가입을 확인한다.
- [ ] App Store Connect에 [앱 설명, 공개 URL, 심사 계정과 이용 순서](#app-store-connect-제출-문안)를 입력하고 App Privacy, 연령 등급, 출시 화면의 스크린샷을 등록한다.
- [ ] 위 항목을 확인한 빌드로 App Review에 제출하고 공개 시점을 설정한다.

### Android · Google Play

- [ ] Play Console 계정 유형·생성일과 신원·한국 연락처 인증을 확인한다. 2023년 11월 13일 이후 생성한 개인 계정이면 Android 기기 인증과 12명 이상·14일 연속 비공개 테스트 및 프로덕션 액세스 신청을 일정에 반영한다. [비공개 테스트 요건](https://support.google.com/googleplay/android-developer/answer/14151465) · [한국 배포 요건](https://support.google.com/googleplay/android-developer/answer/6223646)
- [x] `production` 프로필의 AAB 설정을 확인했다. Expo SDK 58의 기본 `targetSdkVersion`은 36이다. 이미지 관련 라이브러리가 추가하는 레거시 외부 저장소 읽기·쓰기 권한은 앱 설정에서 차단했다. [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/) · [Expo 권한 설정](https://docs.expo.dev/guides/permissions/)
- [x] 출시 후보 `versionCode 7` 빌드를 완료했다. `bundletool validate`를 통과했고 `com.gsmchyouth.itda` 버전 `1.0.0 (7)`, target API 36·min API 24와 Expo 기본 업로드 인증서의 SHA-256 일치를 확인했다. AAB SHA-256은 `8830c993e84706e7902d2fdf6a6608d0a97382e0d0bb8996bc51e345b32c4db4`다. [EAS Android 출시 후보](https://expo.dev/accounts/gsmch.youth/projects/itda/builds/3f6b7b36-236b-4e2a-8203-ba1fb7410fb6) · [타깃 API](https://support.google.com/googleplay/android-developer/answer/11926878)
- [x] `PAGE_ALIGNMENT_16K`를 확인했다. arm64·x86_64 네이티브 라이브러리 56개의 ELF LOAD·RELRO 정렬과 AAB에서 생성한 APK 258개의 `zipalign -P 16` 검사를 통과했다. 레거시 외부 저장소 읽기·쓰기 권한 제거도 최종 매니페스트에서 확인했다. [16KB 페이지 검증](https://developer.android.com/guide/practices/page-sizes)
- [ ] 후보 AAB에 Expo 템플릿의 `SYSTEM_ALERT_WINDOW` 선언이 남아 있다. 다른 앱 위에 표시하는 기능이 필요한지 확인하고, 필요하지 않으면 제출용 빌드에서 권한 선언을 제거한다. [Expo 기본 매니페스트](https://github.com/expo/expo/blob/main/templates/expo-template-bare-minimum/android/app/src/main/AndroidManifest.xml) · [권한 설정](https://docs.expo.dev/guides/permissions/)
- [ ] Play App Signing의 업로드 인증서와 AAB 서명을 대조하고 내부 테스트 트랙에서 설치한 빌드로 비로그인 조회, 카카오 가입, 행사 신청·취소, 인앱 탈퇴·재가입과 16KB 기기 실행을 검증한다.
- [ ] Play Console에 데이터 보안, 앱 액세스, 광고 여부, IARC 콘텐츠 등급과 대상 연령을 신고한다. 처리방침과 웹 탈퇴 URL, 심사 계정, 지원 이메일, 아이콘·기능 그래픽·스크린샷을 등록한다. [앱 콘텐츠 작성](https://support.google.com/googleplay/android-developer/answer/9859455) · [계정 삭제 요건](https://support.google.com/googleplay/android-developer/answer/13327111)
- [ ] 필요한 비공개 테스트와 프로덕션 액세스 승인을 완료하고 공개 출시를 제출한다.

### App Store Connect 제출 문안

#### 앱 설명 (한국어)

```text
잇다는 선한목자 젊은이교회의 공개 소식, 행사와 모집 일정을 모아 보는 앱입니다. 달력에서 날짜별 일정을 살펴보고, 목록에서 제목이나 장소로 관심 있는 소식을 찾아보세요.

행사 상세에서 일정과 장소, 참여 대상을 확인할 수 있습니다. 신청 안내가 있는 행사는 ‘관련 링크’를 열어 해당 안내 페이지로 이동할 수 있습니다. 공개 소식과 관련 링크는 로그인 없이 이용할 수 있습니다.

‘동수’ 탭에서는 느헤미야 동계수련회 안내를 볼 수 있습니다. ‘팀 사역’에서는 각 팀이 하는 일을 알아보고, 팀별 퀴즈를 풀며 활동 배지를 모을 수 있습니다.

카카오 또는 Apple로 로그인하면 ‘내 계정’에서 내 정보와 성도 인증 상태를 확인하고 관리할 수 있습니다.
```

#### App Review Notes (영문)

```text
Itda is a Korean-language app for news and events from the Good Shepherd Church young adults community.

1. Browse as a guest. Open “소식” (News) and tap an event to see its dates and location. To find an example, select “전체” (All) and search for “백서”. Open “젊은이교회 20주년 기념 백서 열람 안내” (20th anniversary publication). Events with an external link show it under “관련 링크” (Related links). Tap “달력” (Calendar) beside “소식 모아보기” to browse by date. The “팀 사역” (Team Ministries) tab shows team photos, and “동수” shows the winter retreat timetable.

2. Test sign-in. Tap the profile icon in the upper-right corner of “소식” (News), accept the privacy notice, and confirm that you are 14 or older. Tap “카카오로 계속하기” (Continue with Kakao) and enter the dedicated Kakao review credentials provided in the Sign-In Information section. If Kakao asks for two-factor authentication on the review device, please call the phone number in App Review Contact Information. The listed contact can help complete verification for this demo account by phone. To test Sign in with Apple on an iPhone, choose the Apple sign-in button on the same screen and follow the system prompts.

3. If Kakao asks you to complete a new profile, enter a test name, select a gender, select “젊은이교회 성도가 아닙니다.” (I am not a member of this church community), and confirm the separate consent. Tap “회원가입 완료” (Complete signup), then “계속하기” (Continue). Kakao returns to “소식” (News). Open “내 계정” (My Account) to check the profile and sign-in methods. Church membership verification is optional for this check.

4. Account deletion is at “내 계정” (My Account) → “계정 삭제” (Delete account). Completing the final confirmation permanently deletes the Itda account. Please use a separate test account to complete the deletion flow.
```

심사용 카카오 계정을 준비하고 새 기기에서 로그인할 수 있는지 확인한 뒤 위 메모를 등록한다. 계정 아이디와 비밀번호는 App Review Information의 로그인 정보에 입력한다. 심사 중 이용할 수 있는 공개 행사의 제목과 링크 확인 경로를 메모에 추가한다. Apple 로그인은 제출용으로 서명한 TestFlight 빌드에서 확인한다. [Apple 심사 정보 작성](https://developer.apple.com/help/app-review/before-submitting-for-review/complete-review/)

#### 개인정보 처리방침과 지원 URL

| App Store Connect 항목 | URL |
| --- | --- |
| Privacy Policy URL | [잇다 개인정보 처리방침](https://itda-api.gsmch-youth-dev.workers.dev/privacy) |
| Support URL | [잇다 고객 지원](https://itda-api.gsmch-youth-dev.workers.dev/support) |
| User Privacy Choices URL (선택) | [계정 및 개인정보 삭제 요청](https://itda-api.gsmch-youth-dev.workers.dev/account-deletion) |

2026-12-08에 방침 버전 3을 배포했다. `/v1/privacy`의 버전과 세 운영 URL의 비로그인 HTTP 200 응답을 확인했다. 운영 DB의 `registrations`를 읽기 전용으로 집계한 결과 신청·취소·출석 기록과 수련회 답변은 모두 0건이었다. 방침 변경 후 기존 계정의 재동의는 로컬 API 통합 테스트로 검증했다. [Apple App Privacy 항목](https://developer.apple.com/help/app-store-connect/reference/app-information/app-privacy/)

**개인정보 신고 검토 항목** · 계정 식별자, 이름, 카카오에서 전달하는 이메일·프로필 사진, 연락처, 또래·성별, 성도 인증, 운영 로그와 Sentry 진단 정보입니다. 외부 신청 양식의 제출 정보와 처리 결과는 잇다 앱으로 돌아오지 않습니다. 2026-12-08 기준 Expo 프로젝트의 `preview`와 `production`에 앱 DSN이 등록되어 있고, 운영 앱 DSN은 Sentry 미국 수신처를 가리킵니다. Cloudflare 운영 Worker에도 Sentry DSN이 등록되어 있습니다. 출시 빌드의 실제 진단 전송 항목과 프로젝트별 로그·오류 보관 기간을 확인한 뒤 각 콘솔의 수집·사용·공유 항목에 반영합니다. [Apple App Privacy](https://developer.apple.com/app-store/app-privacy-details/) · [Google Play 데이터 보안](https://support.google.com/googleplay/android-developer/answer/10787469)

**국외 이전 사실 확인** · 계정·신청·출석 DB는 Neon의 AWS 싱가포르 리전에 있다. 요청과 DB 연결은 Cloudflare Workers·Hyperdrive를 경유하며 `workers.dev` 구성에는 Workers 실행 지역을 고정하는 Regional Services 설정이 없다. 운영자가 공급자별 처리 목적, 이전 국가와 방식, 연락처, 보유 기간과 적용 근거를 확인한 뒤 공개 방침에 반영한다. [Cloudflare Workers 지역 설정](https://developers.cloudflare.com/data-localization/how-to/workers/) · [Hyperdrive 처리 방식](https://developers.cloudflare.com/hyperdrive/concepts/how-hyperdrive-works/)

## Worker와 DB

Neon Free에 데이터베이스 이름 `itda`를 지정해 전용 프로젝트를 만든다. 풀링을 끈 직접 연결 URL은 `deployment/neon.itda.connection.local`에 파일 권한 `0600`으로 저장한다. Cloudflare Hyperdrive는 같은 직접 연결 주소를 사용하고 인증·행사 데이터의 쿼리 캐시를 끈다. R2는 Standard 저장 클래스의 `itda-media` 버킷을 사용한다.

`services/bulletin`에서 실행한다.

```sh
cp deployment/config.itda.free.example.json deployment/config.itda.free.local.json
# config.itda.free.local.json에 잇다 전용 Hyperdrive ID를 입력한다.
npm run setup:itda:neon
npm run prepare:itda:free
npm run build:itda:free
npm run deploy:itda:free -- --secrets-file ../../deployment/secrets.itda.free.local.json
```

기존 잇다 환경에 Good News를 배포할 때도 DB를 백업하고 `apps/api/db/event-bulletin-import-schema.sql`을 먼저 적용한다. 이 스키마는 소식의 외부 링크와 주보 반영·승인 기록 테이블을 추가한다. QR 링크 버튼은 새 앱 버전의 소식 상세에서 확인할 수 있다.

최초 배포에는 충분히 긴 무작위 `BETTER_AUTH_SECRET`이 필요하다. 런타임 키는 Cloudflare의 **Workers & Pages → itda-api → Settings → Variables and Secrets**에서 Secret으로 설정할 수 있다. 또는 파일 권한 `0600`의 `deployment/secrets.itda.free.local.json`으로 전달한다. 앱 배포나 재배포에서 같은 세션 비밀값을 사용한다.

| 설정 | 값 또는 용도 |
| --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | 관리자용 Google OAuth 웹 클라이언트. 승인된 리디렉션 URI는 `https://itda-api.gsmch-youth-dev.workers.dev/api/auth/callback/google` |
| `KAKAO_CLIENT_ID`, `KAKAO_CLIENT_SECRET` | 잇다 카카오 앱의 REST API 키와 Client Secret. `https://itda-api.gsmch-youth-dev.workers.dev/api/auth/callback/kakao` 등록 |
| `KAKAO_ADMIN_KEY` | 같은 카카오 앱의 Admin 키. 사용 가능 API에 카카오 로그인을 허용해 탈퇴 시 연결을 해제한다. |
| `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | Apple Developer 팀 ID, Sign in with Apple 키 ID와 `.p8` 파일 내용 |
| `PRIVACY_OPERATOR_NAME`, `PRIVACY_CONTACT_EMAIL` | 정책 페이지에 표시할 공개 처리자 이름과 실제 문의 이메일 |

관리자 등록은 승인제다. 승인할 Google 계정으로 `/admin`에 한 번 로그인한 뒤, 잇다 전용 DB에 연결한 `psql` 세션에서 `apps/api/db/grant-admin.sql`을 실행한다. 기존 주보의 계정·DB는 이 절차의 대상에서 제외한다. 승인한 관리자로 로그인 후 ‘지금 가져오기’를 실행한다. 이후 주간 동기화는 월요일 오전 9시 한국 시간에 실행된다.

배포 확인은 `/v1/health`, `/v1/events`, `/admin`, `/privacy`, `/account-deletion` 순으로 한다. Worker와 Hyperdrive는 Free 플랜 한도를 사용한다. R2 Standard 무료 사용량은 Cloudflare 계정 단위로 공유되므로 계정 사용량을 확인한다. [Workers 한도](https://developers.cloudflare.com/workers/platform/limits/) · [Hyperdrive 한도](https://developers.cloudflare.com/hyperdrive/platform/pricing/) · [R2 요금](https://developers.cloudflare.com/r2/pricing/) · [Neon Free](https://neon.com/docs/introduction/plans)

## Sentry 운영 로그

Sentry Developer 조직 하나에 React Native용 `itda-mobile`과 Cloudflare Workers용 `itda-api` 프로젝트를 만든다. 두 프로젝트의 **SDK Setup → Client Keys (DSN)**에서 각 DSN을 확인한다. [Sentry 요금제](https://sentry.io/pricing/)

- **Expo**의 `preview`와 `production` 환경에 `EXPO_PUBLIC_SENTRY_DSN`(모바일 프로젝트 DSN), `SENTRY_ORG`(조직 슬러그), `SENTRY_PROJECT`(모바일 프로젝트 슬러그)를 등록한다. 소스맵과 네이티브 디버그 심볼을 자동 업로드하려면 `SENTRY_AUTH_TOKEN`을 EAS의 민감 변수로 등록한다. 개발 기기에서 시험하려면 `.env.local`에 DSN과 환경 이름을 설정한다. DSN을 등록한 뒤 새 iOS·Android 네이티브 빌드를 만든다. [Expo Sentry 연동](https://docs.expo.dev/guides/using-sentry/)
- **Cloudflare**의 `itda-api` Worker에 Worker 프로젝트의 DSN을 `SENTRY_DSN` Secret으로 저장하고 이 변경을 배포한다. Worker는 HTTP 오류(4xx·5xx)와 예약 동기화 결과를 Sentry Logs로, 예상하지 못한 Worker 예외를 Sentry Issues로 보낸다. Cloudflare Workers Logs에는 기존 API 요청 로그가 계속 남는다. [Worker SDK 설정](https://docs.sentry.io/platforms/javascript/guides/cloudflare/install/wrangler/)

Sentry **Explore → Logs**에서 두 프로젝트를 선택하고 환경 필터는 전체로 둔다. 앱의 `api.request_failed` 또는 `oauth.api_request_failed`에 표시되는 값을 복사해 `requestId:"<UUID>"`로 검색하면 같은 ID를 가진 Worker의 `itda_api_request`를 함께 볼 수 있다. Cloudflare **Workers & Pages → itda-api → Observability → Logs**에서도 같은 ID를 검색한다. 타임아웃과 네트워크 오류는 서버 응답이 없어 요청 ID 없이 기록될 수 있다. 새 테스트 빌드에서 실패 응답 한 건을 재현해 두 프로젝트와 Cloudflare 로그의 ID가 일치하는지 확인한다. Developer 플랜은 최근 7일의 구조화 로그를 조회할 수 있다. [Sentry Logs](https://docs.sentry.io/product/logs/)

전송하는 API 로그는 경로 분류, HTTP 상태, 소요 시간, 요청 ID 등 진단 속성으로 구성한다. 운영 DSN을 활성화하기 전에 실제 테스트 이벤트와 Sentry 프로젝트의 데이터 스크러빙 설정을 확인하고, 진단 데이터 처리 범위를 개인정보 처리방침과 스토어 신고 항목에 반영한다.

## 개인 Apple Developer 계정

1. [Apple Developer 계정](https://developer.apple.com/account/)에서 개인 멤버십을 활성화한다. [App Store Connect](https://appstoreconnect.apple.com/)에 표시되는 최신 계약이 있으면 Account Holder가 확인한다.
2. **Certificates, Identifiers & Profiles → Identifiers**에서 iOS용 Explicit App ID `com.gsmchyouth.itda`를 등록한다. **Sign in with Apple**을 켜고 **Primary App ID**로 저장한다. [Apple 기능 설정](https://developer.apple.com/help/account/identifiers/enable-app-capabilities)
3. **Keys → +**에서 **Sign in with Apple** 키를 만들고 앞의 App ID를 연결한다. `.p8`을 받아 보관하고 Team ID·Key ID와 함께 Worker의 Apple Secret 세 개를 등록한다. 네이티브 Apple 로그인은 App ID를 클라이언트 ID로 사용한다. [Apple 로그인 키 발급](https://developer.apple.com/help/account/capabilities/create-a-sign-in-with-apple-private-key/)
4. **App Store Connect → Apps → + → New App**에서 플랫폼 iOS, 이름 `잇다` 또는 사용 가능한 이름, 주 언어 한국어, 위 Bundle ID, SKU `itda-ios-001`을 입력한다. **App Information**의 숫자 Apple ID를 확인한다. [App Store Connect 앱 생성](https://developer.apple.com/help/app-store-connect/create-an-app-record/add-a-new-app/)
5. 이 저장소의 Expo 프로젝트는 `@gsmch.youth/itda`로 연결되어 있다. `apps/mobile`에서 첫 EAS 빌드를 실행한 뒤 Apple 로그인·2단계 인증을 진행하고 위 App ID로 배포 서명을 설정한다. 업로드 인증은 EAS Submit의 App Store Connect 안내를 따른다. [Expo 프로젝트](https://expo.dev/accounts/gsmch.youth/projects/itda) · [Expo TestFlight 배포](https://docs.expo.dev/submit/testflight/)

```sh
npx eas-cli@latest build --platform ios --profile testflight
npx eas-cli@latest submit --platform ios --profile testflight --id <EAS_BUILD_ID>
```

6. App Store Connect의 **TestFlight → Internal Testing**에서 내부 테스트 그룹을 만들고 본인 계정과 업로드한 빌드를 추가한다. 수출 규정 질문이 표시되면 답변하고, 아이폰의 TestFlight로 설치한다. [Apple 내부 테스트](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/)
7. 테스트용 Apple 계정과 카카오 계정으로 각각 개인정보 동의 → 첫 로그인 → 앱 재실행 후 세션 확인 → **내 계정 → 계정 삭제**까지 진행한다. 삭제한 계정으로 재로그인할 때 이전 프로필·신청과 연결되지 않는지 확인한다. 카카오 앱에서 이메일 동의 항목 제공 여부와 테스트 앱의 멤버 권한도 확인한다. [카카오 로그인 설정](https://developers.kakao.com/docs/ko/kakaologin/prerequisite)
