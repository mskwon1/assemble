# PRD — 앱 실행·DB·검증 기반

- **작업**: issue-1-runtime-foundation
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-1-runtime-foundation` · 커밋 — · PR — · Dooray 업무 — · [GitHub #1](https://github.com/mskwon1/game-schedule-arrange/issues/1)

## 1. 문제 (Problem)

다음 기능을 같은 환경에서 만들고 확인할 수 있는 최소 실행 기반을 만든다.

## 2. 배경 / 현재 동작 (Context)

[검토된 MVP 계획](../20261104-mvp-delivery/TASKS.md)의 T01를 독립 이슈로 실행한다. 문서 작성 시점에는 앱 구현 전이며 선행 작업은 없음다. 선행 작업의 구현 근거는 해당 이슈 노트에서 확인한다.

## 3. 목표 (Goals)

- 다음 기능을 같은 환경에서 만들고 확인할 수 있는 최소 실행 기반을 만든다.

## 4. 비목표 (Non-goals)

- 업무 전체 스키마·인증·알림 로직·유료 배포.

## 5. 대상 사용자 / 페르소나 (Target / Personas)

- 초대된 친구와 방장, 개인 운영자. T01/T02의 직접 검증자는 개발자다.

## 6. 제약 (Constraints)

- 개인 github.com 저장소, 관리자 초대 전용, 한국 시간 표시. [현재 요구사항](../../requirements.md)을 따른다.
- 외부 자격 증명·실기기·실발송 확인은 로컬 대역 시험으로 완료 처리하지 않는다.

## 7. 요구사항 / UX (Requirements · Before → After)

| 구분 | Before | After |
| --- | --- | --- |
| T01 | 해당 기능과 검증 근거가 없음 | 다음 기능을 같은 환경에서 만들고 확인할 수 있는 최소 실행 기반을 만든다. |

## 8. 수용 기준 (Acceptance)

- [ ] AC1: 새 체크아웃에서 문서의 설치·로컬 실행·프로덕션 빌드/시작 명령이 통과한다. 선택한 Start·Nitro·Node 조합과 공식 근거를 기록한다.
- [ ] AC2: 빈 PostgreSQL에 마이그레이션이 적용되고 재실행이 안전하다. 테스트 전용 DB를 운영 DB와 구분한다.
- [ ] AC3: 타입 검사·린트·테스트·빌드를 실행하는 최소 자동 검증이 있으며 비밀값이 없는 환경 예제를 제공한다. 웹 요청과 무관하게 작업자를 별도 시작·종료할 수 있다.

## 9. 성공 지표 (Success Metrics)

- AC1–AC3 각각에 재현 가능한 검증 근거를 남긴다. 미실행 항목은 별도로 표시한다.

## 10. 미해결 / 후속 (Open questions / Follow-ups)

- 후속 범위는 [전체 계획](../20261104-mvp-delivery/TASKS.md)에서 추적한다. 이번 실행 요청은 T13까지다.
- T03/T04/T05/T10의 실제 제공자 연동은 개인 앱 설정 확보 후 검증한다. 설정값을 Git에 저장하지 않는다.

## 11. 결정 로그 (Decisions)

- [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md): 재현 가능한 웹·작업자 실행을 먼저 검증한다.
