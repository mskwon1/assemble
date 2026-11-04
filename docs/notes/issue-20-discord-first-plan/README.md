# issue-20-discord-first-plan — Discord 중심 인증과 완성형 웹 계획

- **상태**: 완료
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `docs/discord-first-plan` (base `main`) · **커밋**: `439297925fc0f3b4033732e5c99909551f769632` (merge) · **PR**: [#25](https://github.com/mskwon1/game-schedule-arrange/pull/25)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

Discord 로그인과 빠른 명령을 도입하되 모든 핵심 흐름을 웹에서 완결하도록 개발 계획을 조정한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | 변경 목표와 계획 산출물 수용기준 |
| [TDD.md](TDD.md) | 문서·이슈·기존 구현 이력의 전환 방법 |
| [TASKS.md](TASKS.md) | 계획 조정과 독립 검증 단위 |
| [ADR-0001-discord-and-complete-web.md](ADR-0001-discord-and-complete-web.md) | Discord 단일 신원, 완성형 웹과 선택적 빠른 행동 |

## 핵심 결정 (요약)

- **ADR-0001** — 웹의 모든 사용자 흐름을 완성하고 Discord 명령·버튼은 같은 업무 규칙을 사용하는 추가 진입점으로 제공한다.

## 진행 / 다음 할 일

- [GitHub #20](https://github.com/mskwon1/game-schedule-arrange/issues/20)의 범위는 계획 문서와 이슈 갱신이다. 앱 구현의 일시정지는 해제하지 않는다.
- T01/T02와 과거 T03a의 병합 이력은 보존한다. 현재 Discord 로그인 목표의 T03 완료 근거로 과거 Kakao 시험을 사용하지 않는다.
- 새 verifier의 2라운드 문서 PASS, 이슈 15개 동기화와 정확한 PR 커밋의 CI 성공을 확인하고 문서 전용 PR을 병합했다. 후속 구현은 사용자의 재개 요청 후 진행한다.

## 부속 산출물 (선택)

- [API-RESEARCH.md](API-RESEARCH.md) — 공식 Discord 문서와 Better Auth 1.7.16 소스 근거.
- [HANDOFF.md](HANDOFF.md) — 중단된 구현의 보존·전환과 후속 실행 순서.
- [VERIFICATION.md](VERIFICATION.md) — 독립 검토·문서 검사·코드 보존·병합 증거.
