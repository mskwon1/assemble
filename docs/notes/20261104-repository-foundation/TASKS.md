# Task List — 개인 저장소와 작업 기록 기반 마련

- **작업**: 20261104-repository-foundation
- **작성일**: 2026-11-04
- **입력 문서**: [TDD.md](TDD.md) · [PRD.md](PRD.md) · [ADR-0001](ADR-0001-repository-artifacts.md)
- **진행**: 4/4 완료

## 개요

문서 계약·별도 검토를 먼저 끝내고, 로컬 초기화 → 원격 보존 → 상태·근거 기록 순서로 진행한다. 실제 앱 구현은 별도 후속 작업이다.

## 태스크

### T1 — 기록 구조와 계약 검토
- **상태**: [x] 완료
- **설명(Overview)**: 기존 기준 문서를 유지하고 저장소 내부 기록 절차를 세운다.
- **산출물(Deliverable)**: 네 아티팩트, AGENTS.md, CONTRIBUTING.md, 검토 판정.
- **의존(Dependencies)**: 없음.
- **수용기준(Acceptance)**:
  - [x] 별도 verifier가 근거·템플릿·계층 연결을 검토해 PASS를 반환한다.
  - [x] PRD AC1–AC5가 TDD 검증표와 태스크에 모두 연결되고 의도하지 않은 앱 구현 태스크가 없다.
- **참조(References)**: TDD §1–5, §9–11 · PRD AC3–AC4 · ADR-0001.
- **범위 밖(Out of scope)**: 제품 정책·아키텍처 변경.
- **팁(Tips)**: 기존 문서는 이동하지 않고 링크한다. README·INDEX는 PASS 후 확정한다.

### T2 — 개인 작성자로 로컬 Git 초기화
- **상태**: [x] 완료
- **설명(Overview)**: 기존 자료와 검토된 기록을 첫 커밋에 넣는다.
- **산출물(Deliverable)**: main 브랜치·개인 로컬 작성자 설정·.gitignore·초기 커밋.
- **의존(Dependencies)**: T1.
- **수용기준(Acceptance)**:
  - [x] 기본 브랜치가 main이며 실제 첫 커밋의 작성자와 커미터가 개인 식별자다.
  - [x] 기존 기준 문서·시안이 추적되고 .env·node_modules·.omx 같은 로컬 생성물은 제외된다.
  - [x] 디자인 동기화 검사와 staged diff 공백 검사가 통과한다.
- **참조(References)**: TDD §3, §5–9 · PRD AC2, AC5 · ADR-0001.
- **범위 밖(Out of scope)**: 전역 Git 설정 변경·기존 파일 삭제.
- **팁(Tips)**: 실제 커밋 전에 git config --local과 staged diff를 읽는다.

### T3 — 개인 private 원격 생성과 push
- **상태**: [x] 완료
- **설명(Overview)**: 인증된 개인 소유자의 github.com에 초기 이력을 보존한다.
- **산출물(Deliverable)**: private 원격, origin, main의 upstream.
- **의존(Dependencies)**: T2.
- **수용기준(Acceptance)**:
  - [x] 원격 소유자 유형이 User이고 private=true다.
  - [x] 원격 URL의 호스트가 github.com이고 기본 브랜치가 main이다.
  - [x] 로컬 HEAD와 원격 refs/heads/main SHA가 일치한다.
- **참조(References)**: TDD §6–9 · PRD AC1–AC2, AC5.
- **범위 밖(Out of scope)**: 공개 전환·협업자 초대·배포.
- **팁(Tips)**: 원격 자동 초기화를 끄고 같은 이름의 기존 저장소는 덮어쓰지 않는다.

### T4 — 완료 근거와 다음 작업 기록
- **상태**: [x] 완료
- **설명(Overview)**: 저장소 준비 완료와 앱 구현 전 상태를 구분해 인계한다.
- **산출물(Deliverable)**: 작업 README·INDEX·VERIFICATION·root README 진입점, 상태 갱신 커밋.
- **의존(Dependencies)**: T3.
- **수용기준(Acceptance)**:
  - [x] README/INDEX의 상태·요약·날짜가 같고 TASKS는 실제 완료 개수와 일치한다.
  - [x] README 메타에는 원격 기본 브랜치에 존재하는 초기 커밋을 근거로 남긴다.
  - [x] 로컬 문서 링크가 유효하고 최종 상태 갱신 push 후에도 로컬/원격 HEAD가 일치한다.
  - [x] 앱 구현·OAuth·DM·운영비가 미검증임을 기록하고 다음 작업을 안내한다.
- **참조(References)**: TDD §4–6, §9–10 · PRD AC2, AC4 · ADR-0001.
- **범위 밖(Out of scope)**: 후속 앱 구현의 자동 착수.
- **팁(Tips)**: 상태 갱신 커밋의 자신의 SHA를 다시 파일에 기록하지 않는다.

## 검증 (Task List가 TDD를 완전히 덮는가)

- [x] TDD §1–5·§10–11 → T1, §3·§5–9 → T2, §6–9 → T3, §4–6·§9–10 → T4. 모든 섹션과 PRD AC1–AC5를 커버한다.
