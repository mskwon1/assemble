# T12 웹 구현 메모

## 구현됨

- 현재 방장에게만 확정 시간 변경 대화상자를 표시한다.
- 변경 전/후 일정은 한국 시간의 날짜·요일·시작·종료와 고정 플레이 시간으로 보여 준다.
- 클라이언트는 새 시작의 실제 날짜, 미래 시각, 30분 단위, 기존 시각과의 차이, 기간 내 종료를 먼저 확인한다. 서버 명령은 최종 권한·상태·입력을 다시 검증한다.
- 요청 중 상세의 다른 변경 동작을 잠그고, 실패 시 대화상자와 입력값 및 같은 command ID를 보존한다. 서버가 돌려준 proposal ID로만 이동한다.
- 초기 두 브라우저 시나리오는 실제 PG/session/server function 경로를 대상으로 추가했다.
- source review의 command ID 지적을 반영해 opaque UUID와 `{oldProposalId,startAt}` payload fingerprint를 함께 보관한다. 같은 입력의 네트워크 재시도는 같은 ID를 쓰고, 입력 변경만 새 ID를 만든다.
- 변경할 일정의 예상 응답 기한은 `min(제출 시점+24시간, 새 시작)`을 한국 시간으로 표시한다. 서버의 잠금 뒤 단일 `now` 계산이 최종 값이다.
- 다이얼로그의 취소와 ESC는 pending 중 상태를 바꾸지 않으며, 버튼도 disabled다. 서버 오류에는 상세 페이지 새로고침 링크를 계속 제공해 stale 응답 뒤 ID 치환 없이 최신 상태를 확인할 수 있다.
- stale 재제안은 서버에서 `Proposal is no longer current.`로 구분하고 “현재 확정 일정이 바뀌었어요”로 표시한다. T12 재제안의 형식·시간 오류는 별도 `Reschedule time is invalid.` 경로로 바꿔 공통 가능 시간 교집합 문구가 노출되지 않는다.

## Source review 수정 근거

- **HIGH — command ID 문법**: ISO 문자열을 command ID에 넣던 구현을 제거했다. UUID는 서버의 `[A-Za-z0-9_:-]{1,128}` 검증을 통과하며, payload fingerprint가 같은 재시도에서 같은 UUID를 보장한다.
- **MEDIUM — stale 분류·복구**: current final proposal 불일치는 시간 입력 검증보다 먼저 `Final schedule is no longer current.`로 분리한다. 기존 pending proposal의 `Proposal is no longer current.`와 한국어 안내는 유지한다. 웹은 명시적 한국어 안내와 `최신 상태 새로고침` 링크를 보이며, 새 proposal ID로 요청을 대체·재실행하지 않는다.
- **MEDIUM — 응답 기한**: 변경할 시간 아래에 제출 시점 기준의 예상 기한을 KST로 표시한다. 실제 기한은 서버 transaction이 캡처한 `now`로 계산한 값이 기준이다.

## 정적 확인

- `pnpm typecheck` — 통과 (2026-11-05)
- `pnpm lint` — 통과, 0 warnings / 0 errors (2026-11-05)
- `git diff --check` — 통과 (2026-11-05)

## 미실행 / 후속 검증

- 이 작업 시점에는 테스트 DB `55433`이 별도 verifier가 독점하고 있어 E2E 실행은 의도적으로 보류했다.
- 남은 T12 웹 매트릭스(네트워크 응답 유실 재시도, stale 링크, 360px/키보드, UTC/LA 동일 instant, 추가 모집 경합)는 후속 전담 테스트 범위다.
