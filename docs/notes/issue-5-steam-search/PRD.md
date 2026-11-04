# PRD — Steam 게임 검색·선택

- **작업**: issue-5-steam-search
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-5-steam-search` · 커밋 — · PR — · Dooray 업무 — · [GitHub #5](https://github.com/mskwon1/game-schedule-arrange/issues/5)

## 1. 문제 (Problem)

공고에 사용할 게임을 실제 Steam 목록에서 찾는다.

## 2. 배경 / 현재 동작 (Context)

[검토된 MVP 계획](../20261104-mvp-delivery/TASKS.md)의 T05를 독립 이슈로 실행한다. 문서 작성 시점에는 앱 구현 전이며 선행 작업은 #3다. 선행 작업의 구현 근거는 해당 이슈 노트에서 확인한다.

## 3. 목표 (Goals)

- 공고에 사용할 게임을 실제 Steam 목록에서 찾는다.

## 4. 비목표 (Non-goals)

- Steam 로그인·보유 게임·추천·한국어 번역 데이터 추가.

## 5. 대상 사용자 / 페르소나 (Target / Personas)

- 초대된 친구와 방장, 개인 운영자. T01/T02의 직접 검증자는 개발자다.

## 6. 제약 (Constraints)

- 개인 github.com 저장소, 관리자 초대 전용, 한국 시간 표시. [현재 요구사항](../../requirements.md)을 따른다.
- 외부 자격 증명·실기기·실발송 확인은 로컬 대역 시험으로 완료 처리하지 않는다.

## 7. 요구사항 / UX (Requirements · Before → After)

| 구분 | Before | After |
| --- | --- | --- |
| T05 | 해당 기능과 검증 근거가 없음 | 공고에 사용할 게임을 실제 Steam 목록에서 찾는다. |

## 8. 수용 기준 (Acceptance)

- [ ] AC1: 실제 목록 응답을 확인하고 부분 실패 뒤 재개해 같은 게임이 중복되지 않는다. 캐시 갱신과 검색을 분리한다.
- [ ] AC2: 설정한 주기에 갱신 작업이 실행되며 페이지 사이에 중단·재개할 수 있다. 느린 페이지 응답을 주입해도 같은 런타임의 독립 시험 작업이 실행되는 것을 확인한다. 실제 DM 처리 지연의 통합 검증은 T06이 소유한다.
- [ ] AC3: 초대 회원만 검색할 수 있고 키 입력마다 Steam을 호출하지 않는다. 영문·한글 검색의 실제 제공 범위와 결과 없음을 확인한다.
- [ ] AC4: 키보드 선택·로딩·실패·빈 결과를 제공하며 선택 결과는 Steam 게임 ID를 포함한다. 게임 인원·플레이 시간을 외부 목록에서 추정하지 않는다.

## 9. 성공 지표 (Success Metrics)

- AC1–AC4 각각에 재현 가능한 검증 근거를 남긴다. 미실행 항목은 별도로 표시한다.

## 10. 미해결 / 후속 (Open questions / Follow-ups)

- 후속 범위는 [전체 계획](../20261104-mvp-delivery/TASKS.md)에서 추적한다. 이번 실행 요청은 T13까지다.
- T03/T04/T05/T10의 실제 제공자 연동은 개인 앱 설정 확보 후 검증한다. 설정값을 Git에 저장하지 않는다.

## 11. 결정 로그 (Decisions)

- [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md): Steam 원격 호출과 사용자 검색을 분리한다.
