# issue-3-invited-kakao-members — 관리자 초대·Discord 단일 로그인

- **상태**: 구현중
- **갱신일**: 2026-12-08
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/assemble) (이 저장소 루트)
- **브랜치**: `feature/issue-3-discord-profile-sync` (base `main`)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

서버 관리자가 회원·초대 현황을 조회한다. 가입 링크 관리와 Discord 설정 조회 시 서버별 관리자 권한을 확인한다. 로그인과 서버별 프로필 갱신을 지원한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T03 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 과거 계약 (Superseded) |
| [ADR-0002-discord-only-identity.md](ADR-0002-discord-only-identity.md) | 현재 단일 Discord 계약 |
| [ADR-0003](ADR-0003-guild-display-profile.md) | 서버별 표시 프로필과 예약 갱신 |

## 핵심 결정 (요약)

- **ADR-0002** — Discord 단일 identify 신원과 초대 회원 경계를 사용하며 과거 Kakao 구현은 별도 이력으로 남긴다.

## 진행 / 다음 할 일

- 가입 링크 관리와 Discord 관리자 설정 조회가 권한을 데이터 접근과 같은 트랜잭션에서 확인한다. 로컬에서 일반 회원·비활성 관리자·다른 서버 관리자와, 관리자 화면을 열어 둔 상태에서 일반 회원으로 변경한 경우를 검증했다.

- 2026-12-04 · 독립 설계 검증을 거쳐 매일 한국 시간 04:00 서버 프로필 동기화를 구현했다. OAuth·회원 분리·속도 제한·KST 경계와 기존 워커 관련 테스트 76건이 통과했다. 운영 배포 후 QA 서버의 실제 표시 값을 대조한다.

- [계획 변경 #20](https://github.com/mskwon1/assemble/issues/20)에 따라 새 목표를 정의했고, 사용자 재개 요청에 따라 T03a 로컬 구현을 시작했다.
- T03a는 독립 검증 1라운드 PASS·코드 리뷰 APPROVE·CI 성공 후 PR #27로 병합했다. 실제 초대 가입·identify-only callback·프로필·세션 및 SSR/클라이언트 이동도 확인했다. PR #29의 복귀 보완 이후 실제 로그아웃·Discord 승인 취소 복귀도 사용자가 확인했다. T03b의 동일 계정 재로그인 확인은 남아 있어 전체 이슈를 열어 둔다.
- 초기 초대를 소비한 본인 계정을 확인해 정확한 Discord subject를 지정한 CLI로 관리자 승격했다. 별도 작업 공간 `/private/tmp/game-schedule-implementation`에서 T04를 진행하고 원 T04 소스는 보존한다.
- 2026-11-05 보고된 `state_mismatch` 기본 오류 화면과 로그아웃 의심 증상에 대해 안전한 로그인 복귀·버튼 준비를 보완했다. 취소·뒤로 가기의 Chromium/WebKit 회귀와 CI를 통과해 PR #29로 병합했고, 수정본의 실제 Safari에서도 Discord 권한 승인 화면 취소 후 로그아웃 화면이 보인다고 사용자가 확인했다. 이 결과로 최초 증상의 단일 원인을 확정하지는 않는다.
- Kakao T03a는 PR #19로 병합됐다. Kakao b 실제 검증은 방향 변경으로 폐기했으며 완료로 세지 않는다.
- [전환 지침](../issue-20-discord-first-plan/HANDOFF.md)을 먼저 읽는다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.
- [AUTH-RESEARCH.md](AUTH-RESEARCH.md) — 과거 Kakao·별도 연결 구현의 근거. 현재 전환은 [새 공식 근거](../issue-20-discord-first-plan/API-RESEARCH.md)를 따른다.
- 구현 근거: [초기 구현](findings/executor.md), [서버 보완](findings/backend.md), [화면 보완](findings/frontend.md), [OAuth 회귀 시험](findings/oauth-tests.md). 초기 구현의 누락과 독립 판정은 VERIFICATION에 함께 보존한다.
- 현재 Discord 구현 근거: [인증·DB](findings/discord-backend.md), [화면·복귀 경로](findings/discord-frontend.md). 독립 판정은 VERIFICATION에 추가한다.

- [변경 전 PRD](history/before-discord-first-PRD.txt), [TDD](history/before-discord-first-TDD.txt), [TASKS](history/before-discord-first-TASKS.txt), [README](history/before-discord-first-README.txt) — 과거 계약의 원문 snapshot. 원문 상대 경로는 상위 작업 폴더 기준이며 현재 구현 지시가 아니다.
