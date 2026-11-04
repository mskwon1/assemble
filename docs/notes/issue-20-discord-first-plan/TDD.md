# TDD — Discord 중심 계획 전환

- **작업**: issue-20-discord-first-plan
- **작성일**: 2026-11-04
- **관련**: 브랜치 `docs/discord-first-plan` · 커밋 — · PR —
- **입력 문서**: PRD.md · ADR-0001-discord-and-complete-web.md

## 1. 개요 / 범위 (Overview)

현재 제품 문서, T03/T04/T06의 변경 ADR, 전체 작업 순서, 신규 D01–D03/W01 이슈와 기록을 갱신한다. 앱 소스는 변경하지 않는다.

## 2. 기술 목표 (Goals)

동일 신원·공통 업무 명령·웹 독립 완결성·확인 가능한 마이그레이션/실연동 조건을 계획 수준에서 연결한다.

## 3. 배경 / 제약 (Context)

기준 main은 T03a PR #19의 `2125710124292352a29ae8d95653d648d2bdc3db`다. 기존 작업 공간의 T04 코드·테스트·마이그레이션은 일시정지한 그대로 둔다. 문서 전용 worktree에서 현재 문서 초안을 가져와 정리하며 Accepted ADR 본문은 상태 줄 외에 고치지 않는다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

사용자 결정 → 요구사항/설계 → 새 ADR → 기존 작업 전환/신규 작업 → 독립 검토 → GitHub 이슈 및 문서 PR. 구현 재개는 별도 요청 이후다.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 문서 | 책임 | 비고 |
| --- | --- | --- |
| `docs/requirements.md`, `docs/surfaces.md` | 제품 규칙과 표면별 기능·완료 조건 | 현재 계약 |
| `docs/architecture.md`, `docs/integrations.md`, `DESIGN.md` | 구현 경계·설정·웹 품질 | 목표와 현행 구현 구분 |
| `docs/notes/issue-3-invited-kakao-members/`, `issue-4-discord-readiness/`, `issue-6-notification-worker/` | 변경 ADR와 실행 계약 | 기존 폴더 이름은 이력 보존 |
| `docs/notes/DELIVERY.md`, `DELIVERY.json`, 전체 계획 | 이슈·의존·순서 | T14/T15 번호 유지 |
| 신규 #21–#24 노트 | D01–D03/W01 구현 계약 | 구현 예정 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

과거 Kakao a-검증은 snapshot과 PR 링크로 남긴다. 현재 T03/T04의 목표 체크박스는 새 Discord 기준으로 미완료다. 폐기된 Kakao b-검증을 새 목표의 성공으로 표시하지 않는다. 수신 준비 revision은 별도 계정 연결 대신 현재 Discord 회원의 동의 세대다.

## 7. API / 상호작용 (API & Interaction)

공식 근거는 API-RESEARCH, 표면별 계약은 docs/surfaces, D01의 저장형 처리와 D02/D03 명령은 해당 이슈 TDD를 따른다. GitHub 이슈는 각 PRD/TASKS와 연결하고 실제 공급자 검증 미완료를 명시한다.

## 8. 보안 · 성능 고려 (Security / Performance)

비밀값과 앱 코드를 문서 PR에 넣지 않는다. 원 작업 공간의 소스 hash 목록과 계획 작업 전후를 비교한다. 링크와 그림의 개인정보 노출도 실제 구현 검증 조건으로 배분한다.

## 9. 테스트 전략 (Testing)

PRD AC1–AC5 ↔ TASKS P1–P2의 양방향 커버, 링크·템플릿·README/INDEX 정합, Accepted ADR 불변, 디자인 생성 검사, staged 문서 범위, 원 코드 보존을 확인한다. 별도 verifier가 읽기 전용으로 판정하며 실패 수정 후 새 verifier로 최대 2라운드다.

## 10. 범위 밖 (Out of Scope)

앱 구현·실제 명령 등록·실제 DM·OAuth·Steam 검증·유료 배포.

## 11. 기각한 접근 (Alternatives Considered)

1. **기존 ADR 덮어쓰기** — 과거 결정과 검증 근거가 사라지므로 상태 변경과 새 ADR로 대체한다.
2. **T04 미완성 코드와 계획을 같은 PR로 병합** — 구현 검증이 완료되지 않았으므로 문서 전용 공간을 사용한다.
