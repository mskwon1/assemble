# 과거 일시정지 지점 — 2026-11-04

> 이 문서는 전환 전 중단 지점의 이력이다. 재개 시 [계획 변경 HANDOFF](../issue-20-discord-first-plan/HANDOFF.md)와 현재 T03/T04 계약을 우선한다. 기존 link/relink 구현을 그대로 계속하지 않는다.

사용자가 작업 일시정지를 요청했다. 재개 요청 전에는 구현·시험·커밋·PR 작업을 계속하지 않는다.

## 확인된 상태

- T01/T02는 main 병합 완료다. T03a는 PR #19, merge `2125710124292352a29ae8d95653d648d2bdc3db`, CI run `41797066735` 성공. T03b 실제 카카오 설정 검증은 남아 #3을 열어 두었다.
- 현재 브랜치 `feature/issue-4-discord-readiness`, 최신 커밋 `c74e6e9`는 T04 문서 구체화다. 이전 `be973fc`는 T03 병합 기록이다. T04 구현은 아직 미커밋이며 독립 구현 검증/코드 리뷰/PR을 수행하지 않았다.
- T04 backend/frontend/OAuth executor를 모두 중단했다. 이 저장소 cwd의 Node 프로세스가 남지 않은 것을 확인했다. DB 컨테이너와 다른 저장소 프로세스는 변경하지 않았다.
- 실제 제공자 설정·실제 Discord DM 검증은 미실행이다. `.env.local` 비밀값을 읽거나 생성하지 않았다.

## 재개 시 확인할 것

1. 현재 diff와 T04 TDD/TASKS를 먼저 읽는다. 미커밋 코드·테스트를 버리거나 다시 생성하지 않는다.
2. executor 보고상 typecheck/lint/build와 migration integration이 통과했으나, 최종 구현 게이트는 아니다. 새 service invariant suite와 OAuth/E2E의 최종 결과를 확인해야 한다.
3. OAuth 테스트의 첫 실패는 auth hook에서 consumed Request를 다시 읽은 오류였다. backend가 수정했다. 이후 link-state mismatch는 테스트 cookie 병합이 같은 이름의 expired/fresh 쿠키를 함께 전송한 원인이었으며 OAuth fixture가 browser replacement 방식으로 수정됐다. 수정 후 전체 흐름은 아직 최종 판정 전이다.
4. 테스트는 전용 PostgreSQL 하나를 공유하므로 backend → OAuth → E2E를 직렬 실행한다. `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm exec vitest run tests/discord.oauth.test.ts`처럼 명시한다. `pnpm test -- 파일`은 전체 suite가 실행될 수 있었다.
5. T04 구현 완료 후 별도 verifier/code-reviewer를 배정한다. API 대역은 외부 제공자만 사용하며 실제 앱 인증·서버 함수·DB 경계를 검사한다. 최종 확인/실패/재연결 경합, 서버 전용 번들 경계, fresh CI=true 브라우저 검증을 포함한다.
6. T04a PR은 Refs #4로 연결하고 실제 설정 검증 b가 남으면 이슈를 닫지 않는다. 이후 T05–T13을 순서대로 계속한다.

## 미커밋 문서의 범위

- issue5/issue6는 API·실행 경계 구체화를 독립 문서 gate 2라운드 PASS 받은 상태다. 각 이슈 구현 커밋에 포함한다.
- issue7/issue8 TDD는 이번 대기 시간에 구체화했고 새 독립 문서 검토 대기다. issue8 API-RESEARCH는 이전 researcher의 FullCalendar v7 근거를 보존했다. 구현 전에 검토한다.
- issue1/2/6/8/9/11/12/13 TASKS에서 잘못 복제된 T07의 PR 분할 문장만 제거했다. 각 문서의 실제 수용기준은 유지한다.
- docs/development.md는 현재 인증 경계에 맞춰 서버 시간 확인 URL을 /status로 고쳤다.
- 루트 findings/가 새로 생겼다. 재개 후 내용을 확인해 해당 T04 노트 하위로 정리할지 결정한다. 현재는 보존한다.
- T04 PR에 미래 이슈5–13의 미커밋 설계 변경을 섞지 않도록 명시적 경로만 stage한다.
