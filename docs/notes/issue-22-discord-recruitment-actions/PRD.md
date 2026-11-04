# PRD — Discord 모집 조회·생성·참가·마감

- **작업**: issue-22-discord-recruitment-actions
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-22-discord-recruitment-actions` · 커밋 — · PR — · Dooray 업무 — · [GitHub #22](https://github.com/mskwon1/game-schedule-arrange/issues/22)

## 1. 문제 (Problem)

웹 모집 기능을 Discord 명령과 본인에게만 보이는 버튼에서도 사용한다.

## 2. 배경 / 현재 동작 (Context)

[계획 변경 #20](../issue-20-discord-first-plan/README.md)에 따라 추가한 구현 예정 작업이다. 현재 이 기능의 구현·실제 사용 성공을 주장하지 않는다.

## 3. 목표 (Goals)

웹 모집 기능을 Discord 명령과 본인에게만 보이는 버튼에서도 사용한다.

## 4. 비목표 (Non-goals)

공용 채널 자동 모집 게시, 채널 권한 동기화, 양도/재조율 전체를 봇으로 복제, 일반 메시지 읽기.

## 5. 대상 사용자 / 페르소나 (Target / Personas)

초대된 친구와 현재 방장. 웹만 사용하는 회원도 모든 핵심 기능을 사용할 수 있다.

## 6. 제약 (Constraints)

관리자 초대·현재 권한·전원 동의·KST와 [표면별 기능 계약](../../surfaces.md)을 따른다. 공급자 실제 시험과 로컬 대역 시험은 별개다.

## 7. 요구사항 / UX (Requirements · Before → After)

| Before | After |
| --- | --- |
| 해당 사용 경로의 검증 근거 없음 | 웹 모집 기능을 Discord 명령과 본인에게만 보이는 버튼에서도 사용한다. |

## 8. 수용 기준 (Acceptance)

- [ ] AC1. 목록·내 약속·생성·참가·참가 취소·방장 마감을 같은 서버 명령으로 처리한다.
- [ ] AC2. 웹과 같은 게임·기간·인원·시간·수신 준비 검사와 마지막 자리 경합을 통과한다.
- [ ] AC3. 확정 빈자리 참가에는 표시한 현재 제안에 대한 동의를 함께 기록하며 오래된 카드로 참가하지 못한다.
- [ ] AC4. 모든 명령 응답은 본인에게만 보이고 성공·실패·최신 웹 링크를 제공한다. 실제 시험 서버 검증은 로컬 대역과 구분한다.

## 9. 성공 지표 (Success Metrics)

AC1–AC4별 재현 가능한 결과를 남기며 미실행 항목은 완료로 표시하지 않는다.

## 10. 미해결 / 후속 (Open questions / Follow-ups)

실제 개인 앱/시험 서버·수신자와 개발 HTTPS 주소는 설정 후 확보한다. 로컬 구현은 선행 a 검증을 이용할 수 있으며 실제 b는 출시 전 모두 통과해야 한다.

## 11. 결정 로그 (Decisions)

- [ADR-0001](ADR-0001-surface-boundary.md): Discord 모집 조회·생성·참가·마감의 역할과 검증 경계.
