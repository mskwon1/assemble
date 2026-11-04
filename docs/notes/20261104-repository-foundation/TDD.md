# TDD — 개인 저장소와 작업 기록 기반 마련

- **작업**: 20261104-repository-foundation
- **작성일**: 2026-11-04
- **관련**: 브랜치 `main` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-repository-artifacts.md)

## 1. 개요 / 범위 (Overview)

기존 문서와 시안을 보존한 채 Git을 초기화하고 개인 private 원격과 연결한다. 작업 문서 관리 계약과 첫 작업 기록을 마련한다. 앱 코드·DB·인증 구현은 포함하지 않는다.

## 2. 기술 목표 (Goals)

- 로컬 `main`과 개인 원격 `main`의 HEAD가 일치한다.
- 기존 제품 기준 문서의 본문을 변경하지 않고 작업 기록 경로를 추가한다.
- 문서 생성·독립 검토·커밋·원격 검증·상태 갱신을 추적 가능한 순서로 수행한다.

## 3. 배경 / 제약 (Context)

작업 시작 시 `git rev-parse --show-toplevel`은 `not a git repository`를 반환했다. 인증된 github.com 사용자 조회는 개인 `User` 계정임을 확인했다. 기존 `docs/requirements.md`, `docs/architecture.md`, `DESIGN.md`, 디자인 시안은 유지한다. 원격 연결은 회사 Git 설정과 분리한다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

제품 기준 문서 → 작업 PRD → ADR → TDD → TASKS → 별도 verifier → README/INDEX 확정 → 로컬 초기 커밋 → private 원격 생성·push → 원격 비공개/HEAD 확인 → 작업 완료 근거와 상태 갱신 커밋.

기록의 위치는 [ADR-0001](ADR-0001-repository-artifacts.md)을 따른다. 제품 구현의 기술 결정은 [현재 아키텍처](../../architecture.md)에 남아 있으며 이번 작업에서 재승인하지 않는다.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `AGENTS.md:1` | 후속 에이전트의 읽기 순서·기록·검토 규칙 | 이번 작업에서 추가 |
| `CONTRIBUTING.md:1` | 사람이 읽는 작업 절차와 상태 계약 | 이번 작업에서 추가 |
| `.gitignore:1` | 환경값·생성물·도구 실행 상태 제외 | 디자인 원본·시안은 보존 |
| `README.md:1` | 제품 개요와 기준 문서·작업 색인 진입점 | 기존 본문 유지·링크 추가 |
| `docs/notes/INDEX.md` | 작업 README 상태·요약·날짜 미러 | 검토 PASS 후 생성 예정 |
| 이 폴더의 PRD·ADR·TDD·TASKS | 저장소 기반 작업 계약 | 이 문서 자체 포함 |
| 이 폴더의 README·VERIFICATION | 상태·근거·후속 | 검토 PASS 후 생성 예정 |
| `scripts/sync_design.py:1` | 디자인 기준과 파생 파일 일치 확인 | 기존 검증 재사용 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

앱 상태·캐시는 추가하지 않는다. 작업 상태의 기준은 작업 README의 메타 6줄 중 상태 줄이다. INDEX는 동일 요약·상태·날짜를 반영하며 TASKS의 완료 개수와 함께 갱신한다.

문서 검토 후 초기 커밋을 만들고 기본 브랜치에 push한다. 원격 포함 확인 후 작업을 `완료`로 바꾼다. 완료 메타에는 이미 존재하는 초기 커밋 SHA를 적고, 상태 갱신 커밋 자신의 SHA를 본문에 넣으려는 순환 갱신은 하지 않는다. 최종 HEAD는 명령으로 확인한다. 상태 동기화는 같은 후속 커밋으로 보존한다.

ADR은 Accepted 본문을 고치지 않는다. 번호는 작업 폴더 안에서 유일하며 다른 폴더의 ADR은 경로로 구별한다.

## 7. API / 상호작용 (API & Interaction)

GitHub CLI를 사용하며 모든 API에 `--hostname github.com`을 지정한다. `GET /user`로 개인 계정을 확인하고 `GET /repos/{owner}/{name}`으로 동명 저장소를 확인한다. 신규 저장소는 `POST /user/repos`의 `private=true`, `auto_init=false`로 생성한다. 동명 저장소가 이미 있으면 자동 덮어쓰기·force push하지 않는다.

로컬은 `git init -b main`으로 시작하고 저장소 범위의 `user.name`과 GitHub noreply `user.email`을 설정한다. 전역 설정을 수정하지 않는다. 원격 URL은 확인한 개인 저장소의 HTTPS URL로 연결한다. push 후 API의 `private`, `owner.type`, `default_branch`와 `git ls-remote origin refs/heads/main`을 확인한다.

## 8. 보안 · 성능 고려 (Security / Performance)

git credential은 기존 gh 인증을 사용하며 토큰을 출력하거나 URL·문서에 넣지 않는다. 회사 작성자 정보가 전역에 있어도 저장소 로컬 설정으로 분리한다. 비밀값 패턴·회사 호스트·사용자 절대 경로를 검토하고 staged diff를 읽은 뒤 push한다. 초기 커밋에 앱 실행 비밀값은 없다.

저장소는 문서·시안 규모이므로 새 저장소 도구 의존성이나 이미지용 LFS를 도입하지 않는다. private 설정은 GitHub API로 실제 확인한다.

## 9. 테스트 전략 (Testing)

| PRD 수용기준 | 검증 | 담당 태스크 |
| --- | --- | --- |
| AC1 | GitHub API의 개인 소유자·private·기본 브랜치 조회 | T3 |
| AC2 | 초기 추적 파일, 기존 기준 문서 보존, 로컬/원격 SHA 일치 | T2, T3 |
| AC3 | 별도 verifier의 근거 확인·템플릿·양방향 커버 PASS | T1 |
| AC4 | 로컬 링크, README/INDEX 문자열·날짜·상태, TASKS 개수 | T1, T4 |
| AC5 | 로컬 작성자 설정·실제 커밋 작성자, ignore 동작·staged 검사 | T2, T3 |

공통 검사: `python3 scripts/sync_design.py --check`, `git diff --cached --check`, 로컬 Markdown 링크와 placeholder 확인. 앱이 없으므로 앱 테스트·타입 검사·린트 통과를 주장하지 않는다. 실제 실행 결과를 VERIFICATION에 기록한다.

## 10. 범위 밖 (Out of Scope)

- 앱 스캐폴딩, OAuth·Discord·Steam 연동, 배포·운영, CI 실행 구성.
- private 저장소 공개 전환·멤버 초대, 전역 Git 인증·작성자 변경.

## 11. 기각한 접근 (Alternatives Considered)

1. **기존 제품 문서 전부 작업 폴더로 이동/복제** — 기존 링크와 시안 출처를 유지하기 위해 현재 경로를 보존하고 새 작업 문서에서 참조한다.
2. **원격의 자동 README·라이선스 초기화** — 로컬 문서가 이미 있으므로 독립 초기 이력과 병합 문제를 만들지 않도록 빈 원격으로 시작한다.
