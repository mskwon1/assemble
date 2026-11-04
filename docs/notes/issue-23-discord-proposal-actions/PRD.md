# PRD — Discord 잠정 일정 동의·거절 버튼

- **작업**: issue-23-discord-proposal-actions
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-23-discord-proposal-actions` · 커밋 — · PR — · Dooray 업무 — · [GitHub #23](https://github.com/mskwon1/game-schedule-arrange/issues/23)

## 1. 문제 (Problem)

본인에게 온 DM에서 현재 제안에 동의하거나 거절하고 웹과 같은 결과를 얻는다.

## 2. 배경 / 현재 동작 (Context)

[계획 변경 #20](../issue-20-discord-first-plan/README.md)에 따라 추가한 구현 예정 작업이다. 현재 이 기능의 구현·실제 사용 성공을 주장하지 않는다.

## 3. 목표 (Goals)

본인에게 온 DM에서 현재 제안에 동의하거나 거절하고 웹과 같은 결과를 얻는다.

## 4. 비목표 (Non-goals)

DM에서 30분 시간표 편집, 채팅 문장 해석, 방장 제안·양도 UI의 봇 복제.

## 5. 대상 사용자 / 페르소나 (Target / Personas)

초대된 친구와 현재 방장. 웹만 사용하는 회원도 모든 핵심 기능을 사용할 수 있다.

## 6. 제약 (Constraints)

관리자 초대·현재 권한·전원 동의·KST와 [표면별 기능 계약](../../surfaces.md)을 따른다. 공급자 실제 시험과 로컬 대역 시험은 별개다.

## 7. 요구사항 / UX (Requirements · Before → After)

| Before | After |
| --- | --- |
| 해당 사용 경로의 검증 근거 없음 | 본인에게 온 DM에서 현재 제안에 동의하거나 거절하고 웹과 같은 결과를 얻는다. |

## 8. 수용 기준 (Acceptance)

- [ ] AC1. 일정 DM에 정확한 날짜·시작/종료·한국 시간과 동의/거절·웹 링크를 제공한다.
- [ ] AC2. 서명된 클릭 actor·수신자·현재 참여·제안·기한·수신 동의 세대를 검사한다.
- [ ] AC3. 이전 메시지·재제안·일정 변경·탈퇴·동의 철회·중복 클릭과 웹 동시 응답이 잘못된 확정을 만들지 않는다.
- [ ] AC4. 메시지 전송·수정 실패와 무관하게 웹에서 동의/거절할 수 있으며 실제 시험 DM 검증을 별도로 기록한다.

## 9. 성공 지표 (Success Metrics)

AC1–AC4별 재현 가능한 결과를 남기며 미실행 항목은 완료로 표시하지 않는다.

## 10. 미해결 / 후속 (Open questions / Follow-ups)

실제 개인 앱/시험 서버·수신자와 개발 HTTPS 주소는 설정 후 확보한다. 로컬 구현은 선행 a 검증을 이용할 수 있으며 실제 b는 출시 전 모두 통과해야 한다.

## 11. 결정 로그 (Decisions)

- [ADR-0001](ADR-0001-surface-boundary.md): Discord 잠정 일정 동의·거절 버튼의 역할과 검증 경계.
