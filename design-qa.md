# 잇다 모바일 리디자인 QA

검증일은 2026년 12월 3일입니다. 참고 이미지의 환영 화면, 정보 카드와 선택 화면을 잇다의 로그인, 행사 상세, 느동수 신청에 적용했습니다. 홈은 행사 탐색을 위한 화면으로 구성했습니다.

## 비교 자료

- [사용자 참고 이미지](/Users/wonjong/Downloads/original-a11d6088bf2ca132ce2df03c3ccfe398.png)의 원본은 752 × 564px입니다. 화면 세 개를 각각 195 × 421px로 잘랐습니다.
- [전체 비교](/Users/wonjong/.codex/visualizations/2026/12/02/01a23758-01c9-7cf1-902a-d406d458c2f4/itda-design-comparison.jpg)는 참고 화면을 위에, 비로그인 잇다의 로그인·상세·신청 선택을 아래에 배치했습니다. 잇다 화면은 CSS 390 × 844, 기기 픽셀 비율 1에서 390 × 844px로 캡처하고 비교 시 195 × 422px로 축소했습니다.
- [선택 행과 주요 버튼 확대 비교](/Users/wonjong/.codex/visualizations/2026/12/02/01a23758-01c9-7cf1-902a-d406d458c2f4/itda-control-comparison.jpg)는 선택 전후 표시, 모서리, 버튼 대비를 확인하는 데 사용했습니다.
- [홈·상세·신청 검토](/Users/wonjong/.codex/visualizations/2026/12/02/01a23758-01c9-7cf1-902a-d406d458c2f4/itda-redesign-preview.jpg), [320 × 700 홈](/Users/wonjong/.codex/visualizations/2026/12/02/01a23758-01c9-7cf1-902a-d406d458c2f4/itda-home-320.jpg), [1024 × 900 홈](/Users/wonjong/.codex/visualizations/2026/12/02/01a23758-01c9-7cf1-902a-d406d458c2f4/itda-home-wide.jpg)에서 탐색 화면과 고정 탭의 배치를 확인했습니다.

## 검토 결과

- **글꼴과 문구** — 한국어 시스템 산세리프를 사용하고 화면 제목, 카드 제목, 일정·장소를 굵기와 간격으로 구분했습니다. 참고 이미지의 짧은 화면 제목과 선택 문구를 잇다의 실제 메뉴와 행사 정보에 맞게 적용했습니다.
- **배치와 간격** — 모바일 기준 20px 좌우 여백을 두고, 넓은 화면에서는 행과 하단 탭을 가운데 정렬했습니다. 상세에서는 행사 정보 카드 아래에 안내를 배치하고, 신청 버튼을 하단에 고정했습니다.
- **색상과 상태** — 밝은 초록 계열 배경에 연두색 선택 표시를 더했습니다. 흰색 버튼 글자와 진녹색 그라데이션 양 끝의 대비는 각각 6.48:1과 5.61:1입니다. 출발 방식과 동의 상태는 체크 표시로도 구분합니다.
- **이미지** — 잇다 심볼과 ImageGen으로 만든 양 일러스트를 사용했습니다. 확대 비교에서 일러스트의 비율과 투명 경계를 확인했습니다.

## 수정 후 재확인

- 320px 홈에서 제목의 조사와 버튼 글자가 다음 줄에 넘어갔습니다. 좁은 화면용 제목 크기와 일러스트 폭을 적용하고 버튼을 ‘일정 보기’로 줄였습니다. [작은 화면 재확인](/Users/wonjong/.codex/visualizations/2026/12/02/01a23758-01c9-7cf1-902a-d406d458c2f4/itda-home-320.jpg)
- 느동수 검토 화면이 입력 화면의 스크롤 위치에서 열렸고, 웹 접근성 트리에 진행 값이 빠졌습니다. 단계마다 화면을 새로 표시하고 진행 값에 ARIA 속성을 추가했습니다. 검토가 화면 상단에서 열리며, 작성 화면으로 돌아오면 입력이 유지됩니다. 시작과 종료 시각을 각각 한 줄에 표시해 ‘오후’가 잘리던 문제도 해결했습니다. [검토 화면 재확인](/Users/wonjong/.codex/visualizations/2026/12/02/01a23758-01c9-7cf1-902a-d406d458c2f4/itda-retreat-review.jpg)

## 동작 확인

- Expo 웹에서 가상 행사로 홈 바로가기, 행사 카드 넘기기, 검색·기간·분류 필터, 결과 없음과 초기화, 상세에서 로그인으로 이동, 개인정보 동의 전후 버튼 상태를 확인했습니다.
- 느동수의 필수 입력 확인, 출발 방식별 추가 입력, 검토와 수정 사이의 작성 내용 유지, 검토 확인란에 따른 계속 버튼 상태를 확인했습니다. 브라우저 콘솔에 오류 항목이 없었습니다.
- Lint, TypeScript 검사, 모바일 테스트 17개, iOS·Android·웹 번들 생성이 통과했습니다. 실기기 및 실제 카카오·Apple 로그인과 최종 접수는 미검증입니다.

## 일러스트 제작 기록

[투명 PNG](/Users/wonjong/Desktop/2026/개발/gsmch-itda-rn/apps/mobile/assets/images/itda-welcome-lamb.png)는 내장 ImageGen으로 만들었습니다.

```text
Use case: stylized-concept. Create one original transparent PNG hero illustration for the Korean church community events mobile app 잇다. One friendly small ivory toy-like lamb with organically scalloped wool, tiny round glossy forest eyes, subtle peach inner ears and a vivid fresh-green bandana, leaning next to a miniature rounded pale lime calendar with only a single bold raised green checkmark, no numerals or lettering. One or two tiny mint leaves near the base. An approachable, highly polished, soft matte 3D clay / vinyl render with gentle studio light from upper left. Isolated true alpha background including all four corners, no background plane, no drop shadow outside the composition except tiny soft contact shadow. Compact balanced square composition, facing slightly left toward accompanying UI text, all elements visible and take up 88% of canvas. Main palette ivory, pine green #246536, punchy fresh leaf #92CE46, warm peach only in ears. Expressive like a friendly mobile mascot, original character silhouette. No owl, bird, text, logos, app frame, mountains, or grass ground.
```

final result: passed

## iOS 시뮬레이터 추가 검증

- iPhone 15 Pro와 iOS 17.2의 Expo Go에서 화면을 실행했습니다. 소식 카드 이동, 장소 검색, 행사 상세, 비로그인 신청의 로그인 화면 이동, 로그인 상태의 행사 신청서 진입을 확인했습니다.
- 네이티브에서 하단 탭 배경이 화면 가장자리에 닿았습니다. 탭 라이브러리의 논리 방향 속성에 맞춰 좌우 간격을 지정하고 시뮬레이터에서 다시 확인했습니다.
- 느동수에서 개별 출발 메모의 필수 입력 안내, 검토와 수정 사이의 입력 유지, 확인란에 따른 접수 버튼 활성화, 가상 접수 완료와 내 신청 목록 표시를 확인했습니다. [시뮬레이터 화면](/Users/wonjong/.codex/visualizations/2026/12/02/01a23758-01c9-7cf1-902a-d406d458c2f4/itda-ios-verification.jpg)
- 원격 main의 활동 배지 변경을 포함한 브랜치에서 Lint, TypeScript와 모바일 테스트 22개를 통과했습니다. Xcode가 요구하는 iOS 26.5 구성 요소가 설치되어 있지 않아 별도 Release 앱의 설치 검증은 남아 있습니다. 실제 카카오·Apple 로그인과 운영 접수는 검증 범위에 포함하지 않았습니다.
