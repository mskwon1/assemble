# Task List — Discord 수신 동의·DM 확인

- **작업**: issue-4-discord-readiness
- **작성일**: 2026-11-04
- **입력 문서**: PRD.md · TDD.md · ADR-0003-consent-generation.md
- **진행**: 1/2 완료

## 개요

계획 변경 #20의 현재 Discord 단일 신원 계약이다. 이전 Kakao/연결 계약과 체크 결과는 history/에 보존한다. a는 로컬 구현·자동 검증, b는 실제 제공자 확인이며 b 전에는 이슈를 닫지 않는다. 사용자 재개 요청과 T03a 병합 후 구현한다.

## 태스크

### T04a — 로컬 구현과 자동 검증
- **상태**: [x] 완료
- **설명(Overview)**: Discord 로그인 회원이 수신 동의와 본인 DM 확인을 마쳐 모집·참가를 준비하도록 한다.
- **산출물(Deliverable)**: PRD의 화면·서버 명령·스키마 전환과 실제 PostgreSQL/외부 HTTP 대역 검증.
- **의존(Dependencies)**: 현재 Discord 기준의 T03a.
- **수용기준(Acceptance)**:
  - [x] Discord 로그인 회원이 웹에서 수신 동의·테스트 DM·본인 확인을 마친 뒤에만 ready가 된다. API 수락이나 slash 명령 성공만으로 ready가 되지 않는다. (이 단계는 로컬 검증 범위)
  - [x] 동의 상태 변경은 generation을 증가시키고 이전 확인과 미소비 challenge를 무효화한다. 동일 값 재요청은 멱등이다. 별도 Discord 계정 연결/재연결 화면과 endpoint를 제공하지 않는다. (이 단계는 로컬 검증 범위)
  - [x] 확인 token은 hash-only·30분·본인·현재 generation·1회 사용에 묶는다. 다른 회원·이전 세대·만료·중복 확인과 늦은 이전 전송 결과가 새 상태를 바꾸지 않는다. (이 단계는 로컬 검증 범위)
  - [x] 설정 누락·429·DM 차단·timeout을 웹에서 구분하고 동의 철회/재동의·테스트 재시도를 제공한다. 실제 승인된 시험 계정에서 DM 수신 후 확인까지 검증한다. (이 단계는 로컬 검증 범위)
- **참조(References)**: PRD AC1–AC4 · TDD §1–11 · ADR-0003-consent-generation.md.
- **범위 밖(Out of scope)**: 실제 제공자 성공 주장, 앱 외부 공개/운영 배포.
- **팁(Tips)**: 인증/업무 API는 실제 handler/DB로 검사하고 외부 공급자 HTTP만 대역 처리한다. 과거 완료 체크를 승계하지 않는다.

### T04b — 실제 Discord 검증
- **상태**: [ ] 진행중 — 실제 본인 DM·철회/재동의 후 새 확인 저장 성공, 실제 차단 안내 확인 남음
- **설명(Overview)**: 로컬 대역이 입증하지 못하는 실제 개인 앱 동작을 확인한다.
- **산출물(Deliverable)**: 민감값을 제외한 승인된 시험 계정 결과.
- **의존(Dependencies)**: T04a, 개인 Discord 앱/봇과 승인된 시험 계정.
- **수용기준(Acceptance)**:
  - [ ] 실제 DM을 받은 로그인 본인만 확인해 ready가 되는지, 동의 철회/재확인과 DM 차단 안내를 확인한다.
- **참조(References)**: PRD 실제 조건 · TDD §9 · ../../integrations.md.
- **범위 밖(Out of scope)**: 비승인 수신자 발송·T14 유료 배포.
- **팁(Tips)**: 비밀값을 Git/대화에 넣지 않고 미실행을 성공으로 기록하지 않는다.

## 검증 (Task List가 TDD를 완전히 덮는가)

- [ ] 현재 PRD의 전체 기준을 a+b로 충족했다.
