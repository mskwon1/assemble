# TDD — 서비스 이용 가이드

## 1. 개요 / 범위 (Overview)

회원용 TanStack Start 파일 라우트와 홈·설정 진입점.

## 2. 기술 목표 (Goals)

R1–R3을 기존 AppShell, Card, Link로 제공한다.

## 3. 배경 / 제약 (Context)

기존 가드와 공개 범위를 따르고 개인별 실시간 상태를 섞지 않는다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

/guide loader에서 getViewer를 확인하고 본문은 고정 콘텐츠를 렌더링한다.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

예정: src/routes/guide.tsx, src/routes/index.tsx, src/routes/settings.tsx, src/styles.css, tests/e2e/guide.spec.ts.

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

DB 변경 없음. FAQ는 기본 HTML details/summary로 펼친다.

## 7. API / 상호작용 (API & Interaction)

일반 링크로 실제 /settings, /, /parties/new, /calendar로 이동한다. 로그인 리다이렉트 returnTo=/guide.

## 8. 보안 · 성능 고려 (Security / Performance)

로그인이나 개인 DM 토큰을 사용한 실서비스 호출 없이 테스트 회원으로 검증한다.

## 9. 테스트 전략 (Testing)

A1 직접/새로고침, A2 홈·설정에서 이동과 링크 검증, 키보드로 FAQ 열기, A3 모바일 가로 넘침·데스크톱 및 정책 비교. pnpm typecheck, lint, build, 디자인 동기화, 전체 서버·브라우저 시험.

A1은 비회원의 returnTo 값과 로그인 세션을 얻은 뒤 그 주소로 복귀하고 새로고침하는 경로를 시험한다. 방장과 일반 참가자는 같은 회원 권한으로 읽는다. A2는 PRD의 네 링크 라벨·목적지, 홈/설정 진입, 접힌 FAQ의 질문 이름과 Enter 열기·닫기를 검사한다. A3는 360px 및 데스크톱 화면 너비와 제품 정책을 대조한다.
A4는 테스트 회원으로 실제 앱에서 촬영한 화면을 단계 설명 옆에 배치한다. 액션이 보이는 영역만 캡처하고 짧은 한국어 설명과 대체 텍스트를 제공한다. 작은 화면에서는 한 열로 표시하고 이미지의 로드와 가로 넘침을 검증한다.
A5는 웹에서 HTML/CSS로 조율 순서와 한 명 거절·전원 동의 결과를 표시한다. Discord의 기존 길드 명령 등록과 회원 전용 ephemeral 응답을 사용하고, 설정된 공개 주소에 `/guide`를 붙인다. 등록·응답·공개 주소가 없는 경우·모바일 UI를 검사한다.

A6는 등록된 명령 옵션과 개인 목록 버튼·조건을 구현과 대조한다. 가입, 생성, 공개 공지, 목록에서 참가, 내 일정 확인의 순서를 안내하고 촬영된 실제 테스트 채널 화면에서 필요한 조작 영역만 발췌한다. 웹·Discord 안내를 구분하고 기존 이미지 원본 보기와 대체 텍스트를 재사용한다. PC와 모바일에서 이미지 로딩·가로 넘침·안내 접근을 검사한다.

A7은 기본 웹 탭과 `/guide?tab=discord`를 SSR 링크로 제공한다. 선택 표시와 키보드 이동, 모바일 터치 영역, 명령어 줄바꿈과 대비를 확인한다. 로그인과 뒤로 가기, 웹 단계의 기존 앵커, Discord 도움말의 직접 링크를 유지한다. Discord에서 웹 시간표로 넘어가는 경계와 DM 동의·거절을 설명한다.

## 10. 범위 밖 (Out of Scope)

운영 알림 송신, 별도 튜토리얼 진행률.

## 11. 기각한 접근 (Alternatives Considered)

주요 탐색 탭 추가는 매번 쓰는 참가·캘린더 탐색 공간을 차지한다.
