# Task List — 앱 실행·DB·검증 기반

- **작업**: issue-1-runtime-foundation
- **작성일**: 2026-11-04
- **입력 문서**: TDD.md · PRD.md · ADR-0001-implementation-boundary.md
- **진행**: 0/1 완료

## 개요

[GitHub #1](https://github.com/mskwon1/game-schedule-arrange/issues/1) 단위로 구현·검증·PR을 추적한다. 선행 이슈: 없음. 계획의 수용기준을 줄이지 않는다. T07은 두 PR로 나누며 전체 기준 통과 후 1/1이 된다.

## 태스크

### T01 — 앱 실행·DB·검증 기반
- **상태**: [ ] 예정
- **설명(Overview)**: 다음 기능을 같은 환경에서 만들고 확인할 수 있는 최소 실행 기반을 만든다.
- **산출물(Deliverable)**: TanStack Start 프로젝트, 버전/lockfile, 웹·작업자 실행 명령, PostgreSQL 마이그레이션, 환경 예제와 최소 CI.
- **의존(Dependencies)**: 없음.
- **수용기준(Acceptance)**:
  - [ ] 새 체크아웃에서 문서의 설치·로컬 실행·프로덕션 빌드/시작 명령이 통과한다. 선택한 Start·Nitro·Node 조합과 공식 근거를 기록한다.
  - [ ] 빈 PostgreSQL에 마이그레이션이 적용되고 재실행이 안전하다. 테스트 전용 DB를 운영 DB와 구분한다.
  - [ ] 타입 검사·린트·테스트·빌드를 실행하는 최소 자동 검증이 있으며 비밀값이 없는 환경 예제를 제공한다. 웹 요청과 무관하게 작업자를 별도 시작·종료할 수 있다.
- **참조(References)**: 이 폴더 TDD §1–11 · PRD AC1–AC3 · ADR-0001. 원래 소유 범위는 전체 계획의 T01.
- **범위 밖(Out of scope)**: 업무 전체 스키마·인증·알림 로직·유료 배포.
- **팁(Tips)**: 미래 테이블을 모두 만들지 않는다. 외부 SDK 버전은 이 작업에서 확인하며 실패한 프로덕션 시작을 개발 서버 성공으로 대신하지 않는다.

## 검증 (Task List가 TDD를 완전히 덮는가)

- [ ] TDD §1–11과 PRD AC 전체가 이 작업의 구현·독립 검증에 포함된다.
