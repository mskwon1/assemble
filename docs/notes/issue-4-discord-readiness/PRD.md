# PRD — Discord 수신 동의·DM 확인

- **작업**: issue-4-discord-readiness
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-4-discord-delivery` · 커밋 — · PR — · Dooray 업무 — · [GitHub #4](https://github.com/mskwon1/assemble/issues/4)

## 1. 문제 (Problem)

Discord 로그인 회원이 수신 동의와 본인 DM 확인을 마쳐 모집·참가를 준비하도록 한다.

## 2. 배경 / 현재 동작 (Context)

계획 변경 #20에서 현재 목표를 전환했다. 이전 Kakao/별도 연결 계약은 history/에 보존하고 기존 구현·검증 결과는 과거 근거로만 사용한다. 이번 갱신은 구현 완료를 뜻하지 않는다.

## 3. 목표 (Goals)

Discord 로그인 회원이 수신 동의와 본인 DM 확인을 마쳐 모집·참가를 준비하도록 한다.

## 4. 비목표 (Non-goals)

Kakao 로그인, 다른 로그인 계정 연결·자동 병합·이메일 인증/복구. 모집/일정 업무 기능은 해당 후속 작업이 소유한다.

## 5. 대상 사용자 / 페르소나 (Target / Personas)

- 초대된 친구와 방장, 개인 운영자. T01/T02의 직접 검증자는 개발자다.

## 6. 제약 (Constraints)

- 개인 github.com 저장소, 관리자 초대 전용, 한국 시간 표시. [현재 요구사항](../../requirements.md)을 따른다.
- 외부 자격 증명·실기기·실발송 확인은 로컬 대역 시험으로 완료 처리하지 않는다.

## 7. 요구사항 / UX (Requirements · Before → After)

| Before | After |
| --- | --- |
| Kakao 로그인과 별도 Discord 연결 | Discord 로그인 회원이 수신 동의와 본인 DM 확인을 마쳐 모집·참가를 준비하도록 한다. |

## 8. 수용 기준 (Acceptance)

- [ ] AC1: Discord 로그인 회원이 웹에서 수신 동의·테스트 DM·본인 확인을 마친 뒤에만 ready가 된다. API 수락이나 slash 명령 성공만으로 ready가 되지 않는다.
- [ ] AC2: 동의 상태 변경은 generation을 증가시키고 이전 확인과 미소비 challenge를 무효화한다. 동일 값 재요청은 멱등이다. 별도 Discord 계정 연결/재연결 화면과 endpoint를 제공하지 않는다.
- [ ] AC3: 확인 token은 hash-only·30분·본인·현재 generation·1회 사용에 묶는다. 다른 회원·이전 세대·만료·중복 확인과 늦은 이전 전송 결과가 새 상태를 바꾸지 않는다.
- [ ] AC4: 설정 누락·429·DM 차단·timeout을 웹에서 구분하고 동의 철회/재동의·테스트 재시도를 제공한다. 실제 승인된 시험 계정에서 DM 수신 후 확인까지 검증한다.

## 9. 성공 지표 (Success Metrics)

- AC1–AC4 각각에 재현 가능한 검증 근거를 남긴다. 미실행 항목은 별도로 표시한다.

## 10. 미해결 / 후속 (Open questions / Follow-ups)

사용자가 Discord 자격증명을 준비했고 실제 본인 로그인까지 확인했다. 봇 설치·본인 DM 확인은 T04b에서 이어간다. 기존 실사용자 행이 있다면 Discord ID 소유 확인 없는 자동 이전/삭제를 하지 않는다. 사용자 재개 요청에 따라 T04a를 구현한다.

## 11. 결정 로그 (Decisions)

- [ADR-0003-consent-generation.md](ADR-0003-consent-generation.md): 현재 계약.
- 이전 ADR와 history/는 과거 결정/검증의 추적용이다.

## 2026-12-04 · 모집 직후 선택적 DM
- N1. 서버 회원은 DM 수신 설정과 관계없이 웹과 Discord에서 모집 생성·참가·확정 일정 참가를 완료하고, 웹에서 후속 모집도 만들 수 있다. 초대, 정원, 역할 및 회원 확인은 기존 계약을 따른다.
- N2. 그 서버에서 처음 성공한 생성/참가를 마친 본인에게만 완료 메시지 뒤에 인라인/ephemeral 질문과 ‘이 서버의 DM 알림 켜기’, ‘나중에’를 표시한다. 실패, 단순 열람, 자동 포함된 다른 구성원에게는 표시하지 않는다.
- N3. 동의 한 번으로 그 서버의 초대와 일정 DM이 활성화된다. 기존 동의·철회를 존중하고, ‘나중에’ 이후 재촉하지 않는다. 내 약속 및 설정에서 직접 바꾸며 테스트 DM은 선택적 수신 진단이다.
