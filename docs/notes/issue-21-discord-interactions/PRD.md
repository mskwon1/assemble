# PRD — Discord 명령 수신·인증·중복 처리

- **작업**: issue-21-discord-interactions
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-21-discord-interactions` · 커밋 — · PR — · Dooray 업무 — · [GitHub #21](https://github.com/mskwon1/game-schedule-arrange/issues/21)

## 1. 문제 (Problem)

서명된 Discord 요청을 같은 서비스 회원과 업무 명령으로 안전하게 연결한다.

## 2. 배경 / 현재 동작 (Context)

[계획 변경 #20](../issue-20-discord-first-plan/README.md)에 따라 추가한 구현 예정 작업이다. 현재 이 기능의 구현·실제 사용 성공을 주장하지 않는다.

## 3. 목표 (Goals)

서명된 Discord 요청을 같은 서비스 회원과 업무 명령으로 안전하게 연결한다.

## 4. 비목표 (Non-goals)

제품 모집 명령 전체, 일반 메시지/Gateway/개인 설치, 공개 채널 게시, 유료 운영 배포.

## 5. 대상 사용자 / 페르소나 (Target / Personas)

초대된 친구와 현재 방장. 웹만 사용하는 회원도 모든 핵심 기능을 사용할 수 있다.

## 6. 제약 (Constraints)

관리자 초대·현재 권한·전원 동의·KST와 [표면별 기능 계약](../../surfaces.md)을 따른다. 공급자 실제 시험과 로컬 대역 시험은 별개다.

## 7. 요구사항 / UX (Requirements · Before → After)

| Before | After |
| --- | --- |
| 해당 사용 경로의 검증 근거 없음 | 서명된 Discord 요청을 같은 서비스 회원과 업무 명령으로 안전하게 연결한다. |

## 8. 수용 기준 (Acceptance)

- [ ] AC1. 원문 서명·application/guild/channel·활성 초대 회원을 검사하고 잘못된 요청은 업무 변경 없이 거절한다.
- [ ] AC2. 3초 응답 기한과 저장형 처리·중복 interaction·작업자 재시작을 검증한다.
- [ ] AC3. DM 버튼은 수신자 바인딩을 별도로 검사하며 공개 채널 자동 게시나 일반 채팅 수집은 하지 않는다.
- [ ] AC4. 로컬 서명·실제 PostgreSQL 시험과 승인된 시험 서버의 실제 HTTPS interaction 검증을 분리해 기록한다.

## 9. 성공 지표 (Success Metrics)

AC1–AC4별 재현 가능한 결과를 남기며 미실행 항목은 완료로 표시하지 않는다.

## 10. 미해결 / 후속 (Open questions / Follow-ups)

실제 개인 앱/시험 서버·수신자와 개발 HTTPS 주소는 설정 후 확보한다. 로컬 구현은 선행 a 검증을 이용할 수 있으며 실제 b는 출시 전 모두 통과해야 한다.

## 11. 결정 로그 (Decisions)

- [ADR-0001](ADR-0001-surface-boundary.md): Discord 명령 수신·인증·중복 처리의 역할과 검증 경계.
