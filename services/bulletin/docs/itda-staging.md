# 잇다 로그인 검증 환경

검증 Worker는 `itda-api-staging`, 앱 빌드·제출 프로필은 `staging`이다. Play 내부 테스트와 TestFlight 모두 기존 스토어 항목 `com.gsmchyouth.itda`를 사용한다. 설치하면 기존 앱을 대체할 수 있다. 앱 이름은 **잇다 검증**이고 로그인 쿠키·계정 작업 키는 별도 저장한다. 검증 빌드를 일반 사용자에게 승격할 때는 운영 프로필로 새 빌드를 만든다.

## 서버

검증 Worker에는 전용 Neon 프로젝트의 `itda_staging` DB, 쿼리 캐시를 끈 Hyperdrive `itda-staging-postgres`, R2 버킷 `itda-staging-media`가 연결된다. 검증 계정을 새로 만들며 주간 자동 동기화는 꺼 둔다. 관리자 권한도 검증 DB에서 별도로 승인한다. [검증 헬스](https://itda-api-staging.gsmch-youth-dev.workers.dev/v1/health)

저장소 루트에서 아래 명령으로 검증용 Wrangler 설정을 생성한다. 이후 이 문서의 Worker 명령은 `services/bulletin/apps/api`에서 실행한다.

```sh
cd services/bulletin
npm run prepare:itda:staging
cd apps/api
```

배포 설정은 `deployment/config.itda.staging.local.json`을 읽는다. 팀원이 환경을 다시 구성할 때는 같은 폴더의 `config.itda.staging.example.json`을 복사해 검증 프로젝트·Hyperdrive 정보를 입력한다. 검증 스키마를 설치하는 `npm run setup:itda:staging`은 `deployment/neon.itda.staging.connection.local`의 DB 이름과 연결 후 얻은 프로젝트 ID를 대조한다. 일반 재배포 명령은 서비스 루트의 `npm run deploy:itda:staging`이다. `BETTER_AUTH_SECRET`과 `APPLE_REVOCATION_SECRET`은 검증 환경 전용이며 재배포 시 유지한다.

아래 CLI 명령과 같은 바인딩은 Cloudflare 대시보드의 **Workers & Pages → itda-api-staging → Settings → Variables and Secrets → Add → Secret**에서도 등록할 수 있다. 비밀을 저장할 때마다 검증 Worker에 적용된다.

## Google Play 앱 서명 지문

1. Play Console에서 **잇다 → Play 앱 서명** 페이지를 연다. 콘솔에 따라 **Protected with Play → Play Store distribution → Go to Play app signing**, 또는 **앱 무결성 → 앱 서명**에서 접근한다.
2. **앱 서명 키 인증서(App signing key certificate)**의 **SHA-256** 값을 복사한다. Play 내부 테스트 트랙 설치본은 Google Play가 서명한다. 업로드 키와 내부 앱 공유용 인증서는 별도다. [Google Play 안내](https://support.google.com/googleplay/android-developer/answer/9842756)
3. 아래 명령의 입력란에 콜론으로 구분된 지문을 붙여넣는다. 서명 키 업그레이드로 배포 중인 인증서가 여러 개면 쉼표로 구분한다. 공개 지문이지만 재배포 때 보존되도록 Worker의 Secret 바인딩에 저장한다.

```sh
npx wrangler secret put ANDROID_APP_CERT_SHA256 --config wrangler.itda-staging.jsonc
```

응답에서 패키지 `com.gsmchyouth.itda`와 등록한 지문을 확인한다. [검증용 Android 연결 파일](https://itda-api-staging.gsmch-youth-dev.workers.dev/.well-known/assetlinks.json)

## Apple 로그인과 iOS 앱 복귀

1. Apple Developer 계정의 **Membership details**에서 **Team ID**를 확인한다. **Certificates, Identifiers & Profiles → Identifiers**에서 `com.gsmchyouth.itda`의 **Sign in with Apple**과 **Associated Domains** 기능을 확인한다. 이 권한이 포함된 프로비저닝 프로파일로 TestFlight 앱을 빌드한다. [Team ID 확인](https://developer.apple.com/help/glossary/team-id) · [Associated Domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains)
2. **Keys**에서 해당 앱의 Sign in with Apple용 키를 선택해 **Key ID**를 확인한다. 보관 중인 해당 키의 `.p8` 파일을 사용한다. 새 키가 필요하면 **Keys → + → Sign in with Apple → Configure**에서 해당 Primary App ID를 연결하고 등록한 뒤 파일을 내려받는다. Apple은 개인 키를 한 번만 다운로드하게 한다. 앱 로그인용 키와 App Store Connect 빌드 제출용 API 키는 용도가 다르다. [Apple 로그인 키 생성](https://developer.apple.com/help/account/capabilities/create-a-sign-in-with-apple-private-key/) · [개인 키 보관](https://developer.apple.com/help/account/keys/create-a-private-key/)
3. 아래 첫 두 명령에는 각 ID를 입력한다. 마지막 명령에서는 실제 파일 경로로 바꿔 개인 키 전체를 표준입력으로 전달한다. 개인 키는 채팅·Git·모바일 환경변수에 넣지 않는다.

```sh
npx wrangler secret put APPLE_TEAM_ID --config wrangler.itda-staging.jsonc
npx wrangler secret put APPLE_KEY_ID --config wrangler.itda-staging.jsonc
npx wrangler secret put APPLE_PRIVATE_KEY --config wrangler.itda-staging.jsonc < "/absolute/path/AuthKey_KEYID.p8"
```

`APPLE_BUNDLE_ID`는 검증 Worker에 이미 `com.gsmchyouth.itda`로 설정되어 있다. iOS 도메인 연결 응답의 앱 식별자가 서명한 앱의 `application-identifier`와 같고 `/auth/callback`, `/auth/proof`가 포함되는지 확인한다. [검증용 iOS 연결 파일](https://itda-api-staging.gsmch-youth-dev.workers.dev/.well-known/apple-app-site-association)

## 카카오와 관리자 Google 로그인

카카오는 검증 전용 앱에서 카카오 로그인을 활성화하고 서버 리다이렉트 URI에 `https://itda-api-staging.gsmch-youth-dev.workers.dev/api/auth/callback/kakao`를 등록한다. 해당 앱의 REST API 키·Client Secret·어드민 키를 순서대로 입력한다. 어드민 키는 탈퇴 시 카카오 연결 해제에 사용한다. [카카오 로그인 설정](https://developers.kakao.com/docs/ko/kakaologin/prerequisite)

```sh
npx wrangler secret put KAKAO_CLIENT_ID --config wrangler.itda-staging.jsonc
npx wrangler secret put KAKAO_CLIENT_SECRET --config wrangler.itda-staging.jsonc
npx wrangler secret put KAKAO_ADMIN_KEY --config wrangler.itda-staging.jsonc
```

관리자까지 검증할 때는 검증용 Google OAuth 웹 클라이언트에 `https://itda-api-staging.gsmch-youth-dev.workers.dev/api/auth/callback/google`을 등록하고 같은 명령으로 `GOOGLE_CLIENT_ID`와 `GOOGLE_CLIENT_SECRET`을 입력한다.

## 빌드와 설치 후 확인

`apps/mobile`에서 실행한다. Android는 Play 스토어 배포용 AAB, iOS는 TestFlight용 스토어 빌드다. 두 빌드 모두 검증 Worker의 HTTPS 주소를 포함한다.

```sh
npx eas-cli build --platform android --profile staging
npx eas-cli build --platform ios --profile staging
```

빌드 완료 후 수동 업로드하거나 해당 **검증 빌드 ID**로 제출한다. Android 제출 프로필은 Play `internal` 트랙을 지정한다. 신규 Play 앱은 EAS Submit 전에 Play Console에서 한 번 수동 업로드해야 한다. iOS 제출 후에는 App Store Connect의 TestFlight에서 테스터 그룹에 빌드를 추가한다. [Expo Android 제출](https://docs.expo.dev/submit/android/) · [Expo iOS 제출](https://docs.expo.dev/submit/ios/)

```sh
npx eas-cli submit --platform android --profile staging --id <ANDROID_BUILD_ID>
npx eas-cli submit --platform ios --profile staging --id <IOS_BUILD_ID>
```

Play 내부 테스트와 TestFlight에서 설치한 뒤 카카오 신규 로그인·재로그인, iOS Apple 로그인, 앱 종료 후 프로필 조회를 확인한다. 탈퇴·재가입은 전용 테스트 계정으로 진행한다. 특히 TestFlight와 운영 앱은 Apple 앱 식별자를 공유하므로 실제 사용자가 쓰는 Apple 계정으로 연결 해제를 시험하지 않는다.
