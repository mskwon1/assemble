# T08b 독립 구현 검증 — PASS

- 날짜: 2026-11-05
- 검증자: 새 `t08_web_verifier` (`verifier`, 구현·소스 리뷰와 별도)
- 대상: main `136b857` 기반 T08b 최종 소스. 검증자는 앱/시험 파일을 수정하지 않았다.

## 직접 실행한 검사

| 검사 | 결과 |
| --- | --- |
| `pnpm typecheck`, `pnpm lint` | PASS |
| `TEST_DATABASE_URL=… pnpm test` | 실제 분리 PG, 17개 파일 **117/117**, 10.19초 |
| `python3 scripts/sync_design.py --check`, `git diff --check` | PASS |
| `pnpm build`, `pnpm verify:production` | PASS, production 서버 2회 정상 시작·smoke·종료 |
| `TEST_DATABASE_URL=… pnpm db:migrate:test` | migration 재적용 PASS |
| `CI=true pnpm exec playwright test --retries=0` | Chromium **49/49**, 36.0초, 재시도 없음 |
| public bundle 검사 | JS 30개, pg protocol/connection string, Node fs/net/tls, auth/Discord 비밀 환경 표식 없음 |

## 수용기준과 실행 근거

- AC1: 실제 달력 pointer 선택/이동/resize 뒤 PG 저장값, 직접 입력과 키보드 수정/삭제/빈 제출, 30분·기간 경계는 calendar/availability 시험으로 확인했다.
- AC2: 현재 참가자의 제출과 교집합, 제출 전 초안 변경의 영향 분리, 개인/공통 겹침 표시와 pointer 투과를 확인했다.
- AC3: 기한 초과 입력 차단, 방장 연장·취소와 관리 폼의 오류/진행 잠금을 확인했다.
- AC4: 새 회차 URL/초안 승계, 오래된 회차·취소 공고·비참가 접근, 입력 보존·동일 요청 재시도·저장 성공 뒤 조회 실패 구분을 확인했다.
- AC5: 홈 요청 오류 복구와 실제 요청 링크·상세/client 이동·직접 SSR, UTC/Los Angeles에서 동일 KST 구간·기한 저장을 확인했다. 360px 넘침과 키보드 흐름을 포함한다.

## 최종 소스 대조

검증 후 해시 앞 12자리: editor `6b8497602017`, availability route `659312a6f753`, home `89e65d635663`, server wrapper `11331a721dca`, availability service `391803f3bead`, acceptance E2E `de5b0524b442`, calendar E2E `45a7f331be61`, integration `8b938c4aa3ca`. main이 이 8개를 최종 소스와 대조해 모두 일치함을 확인했다.

개발 서버의 ResizeObserver/not-found 안내와 의도적 요청 중단의 ECONNRESET 로그 외에 동작 실패는 없었다. 3100 listener가 없음을 확인하고 공유 시험 자원을 반환했다. 원래 작업 폴더·실제 개발 DB·3000 미리보기와 실제 제공자에는 접근/발송하지 않았다. 실제 Discord/Steam 제공자 검증은 해당 이슈의 미완료 항목으로 유지한다.
