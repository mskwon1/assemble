# 검증 기록 — T01 / #1

## 문서 검토

- 2026-11-04, 독립 verifier `issue1_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T01의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
- 템플릿 섹션, README 메타, INDEX 상태·요약·날짜, 링크, ADR 대안·되돌리기를 확인했다. 미래 코드 경로는 구현 예정으로 구분했다.
- `git diff --check` 통과. 디자인 기준 생성 검사도 부모 세션에서 통과했다.

## 구현 검증

### 1라운드 — FAIL

2026-11-04, 독립 verifier `t01_verifier`와 별도 코드 리뷰 `t01_code_review`.

- `pnpm typecheck`, `pnpm lint`, `pnpm build`, 정상 경로의 `pnpm verify:production`, 별도 작업자의 지속 실행·SIGTERM 종료, 개발 DB migration 2회와 worker once는 통과했다.
- 테스트 5개가 통과했지만 실제 테스트 DB에 `drizzle.__drizzle_migrations`만 남고 `public.runtime_schema_version`이 없어도 통과하는 결함을 발견했다. fixture가 이전 자체 journal 이름을 지우고 실제 Drizzle journal을 남겼으며 SQL의 생성 결과를 검사하지 않았다.
- 코드 리뷰는 production smoke의 고정 포트·이미 종료한 자식 프로세스의 exit 대기 문제도 지적했다.
- 수정 대상: 실제 Drizzle journal을 포함한 전용 테스트 DB 초기화, 생성 테이블·journal·사용자 데이터의 재실행 보존 assertion, 별도 포트와 자식 프로세스 조기 종료·timeout 처리.

아래 2라운드에서 수정본을 새 verifier가 확인했다. 1차 테스트의 false-positive는 성공 근거로 재사용하지 않는다.

### 2라운드 — PASS

2026-11-04, 새 독립 verifier `t01_verifier_2`가 세 수용기준을 모두 확인했다. 별도 코드 리뷰 재검토도 **APPROVE, 지적 0건**이다.

- 실제 PostgreSQL에서 `runtime_schema_version` 테이블과 `id`, `applied_at` 열을 확인했다. 수정한 테스트 5/5와 migration 추가 재실행 2회가 통과했다. 첫 실행의 테이블·journal 생성과 재실행의 데이터·journal 보존을 assertion으로 검사한다.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm verify:production` 통과. 프로덕션 검사는 조기 종료 음성 시험과 독립 loopback 포트의 SSR·CSS·직접 URL·재시작 2회를 포함한다.
- 문서의 `pnpm dev`, `pnpm start`에서 홈의 서버 함수 결과와 `/status` 응답을 확인했다. 작업자는 DB 연결 후 웹과 별도로 살아 있고 SIGTERM으로 종료했다.
- 새 임시 복사본에서 `.env.example` 적용, frozen install, typecheck, lint, 실제 PG 테스트, build, production smoke를 다시 통과했다.
- 테스트 URL의 DB/포트/호스트/query/hash 거부, dev/test 분리, 비밀 환경 파일 미추적, `git diff --check`, 디자인 생성 일치를 확인했다.

GitHub Actions 원격 결과와 병합 근거는 아래 절에 기록했다. Nitro RC의 향후 버전 변경에는 같은 빌드·실행 검증이 필요하다. 실제 OAuth·DM·Steam 및 배포는 T01 범위 밖이다.

## PR·원격 CI·병합

- [PR #17](https://github.com/mskwon1/game-schedule-arrange/pull/17), main 병합 `c5465fdfe018ae55adc874f3db005aa9b8e7ad05`.
- [GitHub Actions run 41780813170](https://github.com/mskwon1/game-schedule-arrange/actions/runs/41780813170): completed / success.
- `origin/main`으로 fetch한 병합 커밋을 기반으로 T02 브랜치를 시작했다.
