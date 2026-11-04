# Task List — Discord 중심 계획 전환

- **작업**: issue-20-discord-first-plan
- **작성일**: 2026-11-04
- **입력 문서**: PRD.md · TDD.md · ADR-0001
- **진행**: 1/2 완료

## 개요

계획 산출물만 갱신하고 독립 검증 후 문서 PR로 병합한다.

## 태스크

### P1 — 요구사항·작업 계약 조정
- **상태**: [x] 완료
- **설명(Overview)**: Discord 단일 신원과 완성형 웹의 범위·의존성을 명시한다.
- **산출물(Deliverable)**: 현재 문서, 변경 ADR, #3–#13 갱신과 #21–#24 이슈·dev-notes.
- **의존(Dependencies)**: 사용자 방향 승인.
- **수용기준(Acceptance)**:
  - [x] PRD AC1–AC4에 대응하는 문서·이슈·검증 소유자가 있다.
  - [x] 과거 Kakao/연결 구현 근거와 새 목표를 구분하고 Accepted ADR 본문을 보존한다.
- **참조(References)**: PRD AC1–AC4 · TDD §1–7 · ADR-0001.
- **범위 밖(Out of scope)**: 앱 구현 재개.
- **팁(Tips)**: 웹 기능을 Discord의 웹 링크 몇 개로 축소하지 않는다.

### P2 — 독립 검토와 문서 병합
- **상태**: [ ] 진행중
- **설명(Overview)**: 다른 세션이 계획만 읽어 안전하게 이어갈 수 있도록 검토·기록한다.
- **산출물(Deliverable)**: 검증 기록, 문서 전용 PR, 재개 기록.
- **의존(Dependencies)**: P1.
- **수용기준(Acceptance)**:
  - [x] PRD AC5의 독립 PASS, 링크·디자인 생성·문서 범위·소스 보존 검사 근거가 있다.
  - [ ] GitHub 이슈와 README/INDEX/TASKS 상태가 맞고 문서 PR 병합을 확인한다.
- **참조(References)**: PRD AC5 · TDD §8–11 · HANDOFF.md.
- **범위 밖(Out of scope)**: 실제 제공자 성공 주장.
- **팁(Tips)**: 앱 구현이 멈춘 상태를 명확히 남긴다.

## 검증 (Task List가 TDD를 완전히 덮는가)

- [x] P1은 제품/작업 계약, P2는 검증/보존/병합을 소유한다.
