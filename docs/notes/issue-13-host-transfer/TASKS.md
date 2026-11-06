# Task List — 방장 양도·수락·이전 방장 불참

- **작업**: issue-13-host-transfer
- **작성일**: 2026-11-04
- **입력 문서**: TDD.md · PRD.md · ADR-0001-implementation-boundary.md · ADR-0002-current-participation-transfer.md · WEB-CONTRACT.md
- **진행**: 1/1 완료

## 개요

[GitHub #13](https://github.com/mskwon1/game-schedule-arrange/issues/13) 단위로 구현·검증·PR을 추적한다. 선행 이슈: #10. 계획의 수용기준을 줄이지 않는다.

## 태스크

### T13 — 방장 양도·수락·이전 방장 불참
- **상태**: [x] 완료 — 독립 검증·최종 head CI PASS · PR #43 병합
- **설명(Overview)**: 방장이 불참해도 다른 참가자가 약속을 이어갈 수 있다.
- **산출물(Deliverable)**: 양도 요청/수락/거절 UI·서버 명령, 양도 DM·방장 변경 안내, 현재 방장 수신 대상 검사.
- **의존(Dependencies)**: T10a, T11, T12.
- **착수 조건**: 구체화 문서 독립 PASS는 확보했다. T10a/T11/T12 최종 병합 소스를 대조한 후 구현한다.
- **직접 검증 계약**: TDD §6/§9의 phase 보존·강제 잠금 순서·exact receipt·rollback/HTTP0·current-host 발송 및 WEB-CONTRACT 전체.
- **수용기준(Acceptance)**:
  - [x] 현재 참가자에게 요청하고 수락 전까지 기존 방장만 관리 권한을 가진다. 수락하면 새 방장 한 명으로 바뀌고 이전 방장은 일반 참가자로 남는다.
  - [x] 거절·오래된 요청·대상 참가 취소에는 방장이 바뀌지 않는다. 수락/탈퇴 경합과 중복 수락 후에도 유일한 활성 방장 조건을 만족한다.
  - [x] 이전 방장은 양도 완료 뒤 자유롭게 불참할 수 있다. 양도 대상이 없으면 전체 취소로 안내하며 활성 약속을 방장 없이 남기지 않는다.
  - [x] 모집·시간 입력·잠정·확정·재모집에서 시간/동의/기한이 유지된다. 이후 방장 대상 DM은 현재 방장에게 보내고 양도 요청의 유효성을 재검사한다.
- **참조(References)**: 이 폴더 TDD §1–11 · PRD AC1–AC4 · ADR-0001. 원래 소유 범위는 전체 계획의 T13.
- **범위 밖(Out of scope)**: 관리자 강제 양도·공동 방장·역할 체계 확대.
- **팁(Tips)**: 다음 방장을 단순 필드 대입으로 바꾸지 않는다. T11/T12와 변경 파일이 겹치면 순차 실행한다.

## 검증 (Task List가 TDD를 완전히 덮는가)

- [x] TDD §1–11과 PRD AC 전체가 이 작업의 구현·독립 검증에 포함된다.

- 착수 근거: source-contract-verification.md의 독립 PASS 이후 T12 병합 `9bdb22d`의 src/tests/drizzle/package/lockfile을 최종 검증 head `8618c60`과 대조해 일치를 확인했다. T10/T11 공유 경계도 유지됐다.
