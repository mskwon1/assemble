# 계획 독립 검토 — 미정 모집과 설명

- **검토일**: 2026-11-17
- **라운드**: 1/2
- **대상**: 구현 전 계획 문서와 현재 `main` 기준 코드

## Verdict

- **PASS** — 구현을 시작해도 되는 수준으로 요구사항, 설계, 태스크 및 현재 코드 경계가 정합하다. 앱 코드는 아직 변경하지 않았다.

## Evidence

- `README.md`, `docs/notes/INDEX.md`, `docs/notes/issue-64-undated-recruitment/README.md` — 상태 SSOT가 `계획`이고 INDEX의 상태·요약·날짜가 README와 일치한다. README의 메타 6줄과 PRD/ADR/TDD/TASKS 링크도 존재한다.
- `PRD.md §7–8` ↔ `TDD.md §4–9` ↔ `TASKS.md T1–T5` — 미정 기본 생성, 설명(일반 텍스트·줄바꿈·500자), 미정 마감 대기, 열린/마감 후 최초 기간 지정, 기존 concrete 모집 유지, 웹/Discord, 회귀의 AC1–AC6이 각각 구현과 검증 태스크에 연결된다.
- `ADR-0001-undecided-period.md` — `undecided`와 NULL bounds, `closed + uncoordinated` 대기, 이벤트 행 잠금 후 마감된 모집에만 회차·outbox를 같은 트랜잭션에서 만드는 경계가 사용자 결정과 일치한다. 가짜 날짜·새 phase·미정 마감 금지 대안도 명시적으로 기각했다.
- `src/db/schema.ts:165-189`, `drizzle/0006_pink_raza.sql:40-61`, `TDD.md §5–6` — 현행 DB가 concrete 기간의 NOT NULL bounds와 `week/month` check만 강제함을 확인했다. 계획은 nullable bounds, `undecided` check, concrete `start < end`, 미정의 round/proposal 금지 및 기존 행 보존 migration을 요구하므로 스키마 전환 경계가 빠지지 않았다.
- `src/modules/events/service.ts:42-92, 93-120`, `TDD.md §4–7, §9` — 현행 create/join/close가 즉시 `beginAvailabilityRound`로 결합되고 reopen/DTO가 concrete 종료일을 전제함을 확인했다. 계획은 close와 round 시작 분리, null-safe reopen/DTO, legacy concrete create receipt payload의 바이트 호환, 동일 event-row lock의 set-period/마지막 join 경합과 host transfer를 모두 테스트 대상으로 둔다.
- `src/modules/events/availability.ts:174-178`, `TDD.md §5, §9` — 실제 함수명은 `getAvailability`이며, 현행 round/deadline 조기 반환 뒤 concrete summary를 만든다. TDD는 이 실제 지점에 nullable kind/bounds guard를 추가해 날짜 역참조 전에 미정/회차 없음 응답을 반환하도록 요구한다.
- `src/cli/discord-commands.ts:3`, `src/modules/discord/commands/production.server.ts:61-91`, `src/modules/discord/interactions.server.ts:439`, `TDD.md §5, §8–9` — 현행 Discord 생성은 기간 필수이고 목록은 concrete 기간을 표시한다. 계획은 required 옵션을 optional 옵션보다 앞에 둔 채 기간을 optional/미정으로 바꾸고, 설명 500자 재검증·markdown escape·길이 제한을 요구한다. 상호작용 webhook은 이미 `allowed_mentions: { parse: [] }`를 적용하므로 계획의 멘션 비실행 조건과 맞는다.
- `docs/requirements.md`, `docs/architecture.md`, `DESIGN.md`, `docs/design/components.md` — 제품/아키텍처/디자인 계약도 미정 대기, 기간이 availability 입력 범위라는 뜻, 선택 설명, `TextareaField`와 `SetPeriodDialog`의 책임으로 함께 갱신되어 task 문서와 충돌하지 않는다.
- `git diff --check` — 계획 문서 변경에 공백 오류가 없다. `python3 scripts/sync_design.py --check` — `Checked 2 artifacts; 19 color tokens.`로 디자인 파생물 동기화도 통과했다.

## Gaps

- 구현·migration·DB/E2E·Discord 실제 전송은 아직 실행하지 않았다. 이는 현재 단계가 계획 검토이기 때문이며, TDD §9 및 TASKS T1–T5의 구현 후 게이트로 남는다.
- Discord 명령 등록과 실제 Discord 검증은 사용자 지정 중단 범위다. 등록 명령은 실행하지 않는다.

## Risks

- migration 적용 후에는 구 서버가 `undecided`/NULL bounds를 읽을 수 없으므로 TDD의 순서대로 migration을 먼저 적용하고 새 쓰기는 호환 코드 배포 뒤에만 연다.
- DB check는 concrete cancelled 이벤트의 기존 round/proposal 참조를 불필요하게 무효화하지 않도록, TDD에 적힌 미정 분기에만 `round/proposal NULL` 제약을 적용해야 한다. 이는 T1 migration 통합 시험으로 검증한다.

## 계획 검토 후 명세 보완 — 작성자 기록

- 기존 공개 범위를 유지하기 위해 설명은 웹·본인 전용 Discord 명령 응답에만 표시하고, 공용 채널/예약 이벤트로 내보내지 않는 점을 PRD/TDD에 명시했다.
- 기존 주/월 기간이 허용하는 최대 길이에서 도출한 31일(44,640분) 상한을 미정 모집에도 적용한다. 그보다 긴 플레이 시간은 이후 어느 주/월에도 들어갈 수 없어 거절한다. TDD §7과 경계 시험에 반영한다.
- 새 외부 발송이나 별도 사용자 정책을 추가한 것은 아니며 최종 구현 검토에서 실제 코드·검증과 함께 재확인한다.

## 독립 구현 검토 — 1차 PASS (2026-11-17)

구현에 참여하지 않은 `undated_final_verify` verifier가 최종 코드와 PRD/TDD/TASKS·작성자 회귀 근거를 읽고 별도로 실행했다.

- 표적 서버 5파일58개 PASS: 미정 lifecycle, migration 데이터 보존/제약, 방장·동시성·receipt, Discord 설명·메시지 총 길이.
- 표적 브라우저3개 PASS: 생성→마감 대기→기간 지정→서버 처리 후 응답 유실/동일 명령 재시도, 참가자 권한, Unicode500/501.
- 타입·린트·디자인 동기화·diff 검사 PASS.
- 설명 모듈의 브라우저 안전성과 createServerOnlyFn 경계, Discord ephemeral flag64·공용 채널/예약 이벤트 설명 미포함, availability 회차 이전 요청 없음 확인.
- 판정: 수용기준 충족, PR/CI 진행 가능. 실제 개발 DB migration과 PR CI는 다음 단계이며, 실제 Discord 등록·전송 검증은 중단 범위로 남는다.
- 기존 `CopyPartyLink` SSR hydration 경고가 관찰됐다. 컴포넌트는 main과 동일하고 이 변경에서 발생시킨 차이가 아니므로 기존 제약으로 기록한다.

## 작성자 후속 완료 근거

독립 PASS 이후 PR #65의 CI가 success로 종료됐고 main `81a73a0`에 병합했다. CI는 서버421개 통과, 브라우저138개 첫 실행 + 기존 채널 관리1개 재시도 통과이며 로컬139개는 재시도 없이 통과했다. 실제 개발 DB의 기존 모집2개를 삭제하지 않고 migration0017 적용 전후 모든 기존 필드를 비교해 보존을 확인했다. 로컬 main 반영·정상 응답도 확인했다. 상세 링크와 남은 기존 제약은 findings/validation.md에 둔다.
