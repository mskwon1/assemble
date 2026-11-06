# ADR-0002: 현재 참여에 묶인 양도 요청을 수락할 때 방장을 교체한다

- **상태**: Accepted
- **날짜**: 2026-11-05
- **작업**: issue-13-host-transfer · 브랜치 `feature/issue-13-host-transfer`
- **관련**: 커밋 — · PR — · [GitHub #13](https://github.com/mskwon1/game-schedule-arrange/issues/13)

## 맥락 (Context)

T09의 event 잠금·명령 receipt와 T10–T12의 현재 제안·충원 규칙 위에 양도를 추가한다. T09 PR #38은 병합됐고 T10a–T12는 순서대로 구현 중이다. 이번 문서는 원래 AC1–AC4의 권한 전환과 오래된 요청 처리를 구체화한다. 독립 문서 PASS와 선행 병합 소스 대조 뒤 구현한다.

## 결정 (Decision)

1. `event_host_transfers`에 event, 요청한 방장 member, 대상의 정확한 participation, 상태와 생성/응답 시각을 저장한다. 상태는 pending/accepted/rejected/superseded/cancelled이며 event별 pending은 하나다. 요청한 member와 대상 participation의 event 연결은 명령에서 검사한다.
2. `requestHostTransfer({commandId,eventId,targetParticipationId})`는 event 잠금 → 활성 actor/exact receipt → 현재 방장·취소되지 않은 event → 자신 아닌 활성 회원의 현재 participation 순서로 검사한다. 기존 pending을 superseded로 바꾸고 대상의 새 요청을 저장한다. 동의한 시각/응답/기한/모집 상태는 바꾸지 않는다.
3. `respondHostTransfer({commandId,eventId,transferId,answer})`는 같은 event 잠금과 receipt 뒤 정확한 요청·현재 방장 일치·대상 member/현재 participation·pending을 검사한다. accepted는 host_member_id 하나를 교체하며 이전 방장은 일반 참가자로 남긴다. rejected는 요청만 종료한다. 수신 준비가 잠시 해제돼도 웹 수락/거절은 가능하다. 가입 때의 DM 준비 조건과 혼동하지 않는다.
4. 같은 command와 같은 입력의 완료 receipt는 이후 상태에도 원래 결과를 반환한다. 다른 command의 오래된 요청은 거절하며, 재참가자는 같은 member여도 이전 participation의 요청을 수락할 수 없다. UI가 최신 transfer ID로 몰래 치환해 응답하지 않는다.
5. 대상 탈퇴와 전체 취소는 pending을 cancelled로 바꾸고 해당 recoverable 요청 알림의 lease를 무효화한다. request 교체/거절/수락도 이전 요청 알림을 종료한다. delivered/failed_terminal 이력은 보존한다. 수락과 탈퇴는 같은 event 잠금으로 직렬화한다. 수락 선행이면 새 방장의 leave는 거절되고, leave 선행이면 수락이 거절된다.
6. 작성자 기본안으로 양도 요청 자체에 자동 만료 시간을 추가하지 않는다. 시간 입력·제안에 대한 24시간 기한은 양도 기한이 아니다. 다른 대상에게 다시 요청하면 이전 요청은 대체된다. 요청 DM의 발송 유효 기간은 기존 업무 안내의 24시간이며, DM 만료가 웹 요청을 지우지 않는다. 별도 철회 버튼은 이번 범위에 넣지 않는다.
7. 요청과 같은 transaction에서 대상에게 `host-transfer-request.v1`, 수락 시 당시 현재 참여자에게 `host-changed.v1`을 기록한다. semantic key는 transfer+participation이며 수신 준비 generation을 기록한다. worker는 정확한 요청/대상/현재 참여/현재 방장을 재검사한다. 과거 방장 변경 DM이 이후 양도를 덮어쓰지 않게 current host가 해당 transfer의 새 방장일 때만 안내한다. HTTP는 transaction 밖에서 실행한다.
8. `participant-left.v1`의 current-host resolver를 재사용한다. 새 방장의 readiness와 generation으로 현재 수신 대상을 다시 정하며 옛 방장의 delivery generation을 재사용하지 않는다. 이미 시작한 HTTP의 취소를 보장하지 않는다.
9. 양도는 모집·시간 입력·잠정·확정·추가 모집 어느 단계에서도 같은 권한 규칙을 쓴다. 새 방장이 잠정 제안에 미응답이었다면 수락만으로 agree를 추가하지 않는다. 모집/phase/current round/current proposal/시각/votes/deadline/리마인더 예약은 보존한다. 방장이 한 명뿐이면 양도 UI 대신 전체 취소를 안내한다.

## 고려한 대안 (Alternatives)

1. **요청 즉시 host 필드 변경** — 대상자가 동의하지 않은 권한을 받으므로 기각한다.
2. **member만 대상으로 저장** — 탈퇴 후 재참가가 옛 요청을 되살리므로 participation에 묶는다.
3. **양도에 24시간 자동 만료 도입** — 확정한 시간 응답 정책과 다른 추가 규칙이어서 첫 버전에서는 제외한다.
4. **양도 때 새 일정 제안 또는 방장 agree 생성** — 관리 권한과 시간 동의를 혼동하므로 기각한다.

## 근거 · 증거 (Rationale & Evidence)

- [PRD AC1–AC4](PRD.md), [요구사항의 방장 양도](../../requirements.md).
- T09 main `16af3b4`의 `service.ts` event 잠금/host leave 차단, `internal/command.server.ts` exact receipt, `notifications.ts` current-host resolver를 확인했다.
- `notifications/service.ts`는 resolved recipient/generation을 발송 시 다시 저장한다. 실제 양도 후 동작은 구현 시험으로 증명해야 한다.
- T10a/T11/T12의 최종 소스 대조는 미완료다. 이 문서의 API/테이블은 구현 예정이다.

## 결과 (Consequences)

- **좋은 점**: 명시적 수락과 현재 참여를 함께 검사하고 시간 동의를 유지한다.
- **트레이드오프 / 위험**: 미응답 요청은 남아 있으므로 홈/상세에서 찾아볼 수 있어야 한다. 발송이 실패해도 웹으로 응답할 수 있다.
- **되돌리는 법 (rollback)**: 새 revert PR로 기능을 되돌린다. 이미 수락한 방장과 요청 이력은 임의로 되돌리거나 삭제하지 않는다. 현재 방장 필드는 기존 업무 명령과 호환된다.
