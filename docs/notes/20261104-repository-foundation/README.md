# 20261104-repository-foundation — 개인 저장소와 작업 기록 기반 마련

- **상태**: 완료
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `main` (base `main`) · **커밋**: [7d01cdc](https://github.com/mskwon1/game-schedule-arrange/commit/7d01cdc71e9c2110d10775a2878b4bad8e615b14) · **PR**: —
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

개인 private 저장소에 기존 설계·시안을 보존하고, 작업별 PRD·ADR·TDD·TASKS와 독립 검토를 이력으로 관리한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | 무엇/왜 — 개인 저장소와 추적 가능한 기록의 수용기준 |
| [TDD.md](TDD.md) | 어떻게 — 문서 역할·Git 초기화·원격 확인 절차 |
| [TASKS.md](TASKS.md) | 기록 계약, 로컬 초기화, 원격 보존, 완료 인계 |
| [ADR-0001-repository-artifacts.md](ADR-0001-repository-artifacts.md) | 기록을 코드와 같은 저장소에 두는 결정 |
| [ADR-0002-issue-keyed-records.md](ADR-0002-issue-keyed-records.md) | 기존 기록을 보존하고 신규 구현은 GitHub 이슈 번호로 식별 |

## 핵심 결정 (요약)

- **ADR-0001** — 작업 기록은 `docs/notes/`에 쌓고 기존 제품 기준 문서를 참조한다. dev-notes의 불변 ADR·별도 verifier 검토는 유지한다.
- **ADR-0002** — 신규 작업은 `issue-<번호>-<task>`로 식별한다. ADR-0001의 날짜 키 규칙을 대체한다.

## 진행 / 다음 할 일

- 문서 독립 검토 1라운드 PASS. 개인 작성자 설정, private 원격 생성, 초기 커밋 push와 원격 main 포함을 확인했다. 여기의 커밋 링크는 초기 산출물의 근거이며 이후 상태 기록 커밋은 Git 이력에서 확인한다.
- 이후 제품 구현은 별도 작업으로 시작한다. 첫 대상은 초대 → 카카오 로그인 → Discord 연결 → 테스트 DM 흐름의 연동 검증이다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 게이트 판정, Git·원격·추적 파일의 확인 근거와 미검증 범위.
