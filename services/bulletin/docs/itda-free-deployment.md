# 잇다 무료 Worker와 TestFlight

잇다 API와 관리자 웹은 `https://itda-api.gsmch-youth-dev.workers.dev`에서 제공한다. 관리자 웹은 `/admin`, 공개 개인정보 처리방침은 `/privacy`, 계정 삭제 요청은 `/account-deletion`에 있다. 기존 주보는 별도 Worker에 있고 잇다는 공개 주보 데이터를 가져와 자체 DB에 저장한다.

배포한 Neon Free 프로젝트는 `itda` (`odd-firefly-01304551`), 리전은 AWS 싱가포르다. Hyperdrive `itda-postgres`는 이 프로젝트의 `itda` DB에 TLS로 연결한다. 마이그레이션과 공개 주보 최초 가져오기를 완료했다. OAuth, 운영자 이름과 이메일을 등록한 후 실계정으로 검증한다.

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
