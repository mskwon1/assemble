# Task List — 관리자 초대·Discord 단일 로그인

- **작업**: issue-3-invited-kakao-members
- **작성일**: 2026-11-04
- **입력 문서**: PRD.md · TDD.md · ADR-0002-discord-only-identity.md
- **진행**: 1/2 완료

## 개요

계획 변경 #20의 현재 Discord 단일 신원 계약이다. 이전 Kakao/연결 계약과 체크 결과는 history/에 보존한다. a는 로컬 구현·자동 검증, b는 실제 제공자 확인이며 b 전에는 이슈를 닫지 않는다. 사용자의 재개 요청에 따라 T03a를 진행한다.

## 태스크

### T03a — 로컬 구현과 자동 검증
- **상태**: [x] 완료 — 취소 복귀·로그아웃 및 Chromium/WebKit 추가 회귀 검증 통과
- **설명(Overview)**: 관리자가 초대한 사람만 Discord로 가입하고 동일한 프로필로 식별되도록 한다.
- **산출물(Deliverable)**: PRD의 화면·서버 명령·스키마 전환과 실제 PostgreSQL/외부 HTTP 대역 검증.
- **의존(Dependencies)**: T01/T02.
- **수용기준(Acceptance)**:
  - [x] 유효 초대로 Discord identify-only 가입/로그인하며 provider ID와 Discord 사용자 ID로 같은 회원을 재식별한다. 이메일 권한 없이 callback·SSR·클라이언트 이동과 취소/실패 복귀를 검증한다. 소비/만료된 state의 안전한 앱 복귀와 로그아웃 뒤 보호 경로 거부를 포함한다. (이 단계는 로컬 검증 범위)
  - [x] 만료·회수·일회 사용·동시 초대 소비를 실제 PostgreSQL로 검증하며 신규/pending은 유효 초대가 필요하고 기존 active 회원은 새 초대 없이 재로그인한다. (이 단계는 로컬 검증 범위)
  - [x] 비초대·비로그인·비활성 회원의 직접 서버 호출을 거부하고 최초 관리자는 명시한 Discord subject만 승격한다. Discord 서버 역할로 서비스 가입/관리 권한을 부여하지 않는다. (이 단계는 로컬 검증 범위)
  - [x] Discord 표시 이름·아바타와 대체 표시를 제공한다. Kakao/다른 제공자 로그인·계정 연결·이메일 인증/복구 경로를 닫고 기존 데이터 전환을 명시적으로 검증한다. (이 단계는 로컬 검증 범위)
- **참조(References)**: PRD AC1–AC4 · TDD §1–11 · ADR-0002-discord-only-identity.md.
- **범위 밖(Out of scope)**: 실제 제공자 성공 주장, 앱 외부 공개/운영 배포.
- **팁(Tips)**: 인증/업무 API는 실제 handler/DB로 검사하고 외부 공급자 HTTP만 대역 처리한다. 과거 완료 체크를 승계하지 않는다.

### T03b — 실제 Discord 검증
- **상태**: [ ] 진행중 — 실제 가입·세션 유지·로그아웃 및 취소 복귀 확인, 동일 계정 재로그인 확인 남음
- **설명(Overview)**: 로컬 대역이 입증하지 못하는 실제 개인 앱 동작을 확인한다.
- **산출물(Deliverable)**: 민감값을 제외한 승인된 시험 계정 결과.
- **의존(Dependencies)**: T03a, 개인 Discord 앱/봇과 승인된 시험 계정.
- **수용기준(Acceptance)**:
  - [ ] 실제 identify-only 동의 화면·이메일 없는 callback·초대 활성화·동일 계정 재로그인·SSR/클라이언트 세션·취소/실패 복귀를 확인한다.
- **참조(References)**: PRD 실제 조건 · TDD §9 · ../../integrations.md.
- **범위 밖(Out of scope)**: 비승인 수신자 발송·T14 유료 배포.
- **팁(Tips)**: 비밀값을 Git/대화에 넣지 않고 미실행을 성공으로 기록하지 않는다.

## 검증 (Task List가 TDD를 완전히 덮는가)

- [ ] 현재 PRD의 전체 기준을 a+b로 충족했다.

## 서버 프로필 갱신 · 2026-12-04

- [x] P1 · 가입 및 초대 디렉터리의 서버 프로필 정규화
- [x] P2 · 일일 예약 처리 및 DB 회귀 검증
- [ ] P2 · 배포 후 운영 QA 서버와 Discord 대조
- [x] P3 · 서버 격리, 실패·중복 작업 복구, 인증 회귀 검증
