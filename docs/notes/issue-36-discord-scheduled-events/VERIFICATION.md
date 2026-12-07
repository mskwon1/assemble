# D04 계획 검증

## 참가자 멘션 검증

설계 검토 1차에서 과거 참가자 공개 금지 문구와 관리자 안내 검증 누락을 발견했다. PRD·TDD·구현 계약·TASKS 수정 후 독립 2차 검토를 통과했다. 로컬 격리 DB와 실제 QA 서버에서 정원 도달, 시간 제출, 전원 동의, 워커 게시를 실행했다. Discord 조회 결과에 방장 Mageek과 두 번째 좌석에 사용한 QA 봇의 멘션, 원래 모집 설명과 상세 링크가 있었다. 검증 후 이벤트를 삭제했다.

## 검증 범위

2026-11-05: 문서와 계획만 검토한다. 앱 소스·DB·Discord 이벤트 변경 없이 D04 범위, AC01–AC07 ↔ TDD ↔ TASKS, 전체 작업 의존성, 웹 필수 계약, 템플릿/링크/상태/ADR 보존을 확인한다. 사용자 구현 일시정지는 유지한다.

## 독립 검토

- R1: `d04_plan_verifier_r1` — FAIL. 핵심 계획·AC 대응·DM 분리·응답 유실/취소 경합·상태/권한/관리 경계·DAG·문서 전용 diff는 PASS. 전체 README의 D04 → 기존 ADR-0002 오귀속과 전체 VERIFICATION의 과거 19개/2-of-19 현재 표기가 차단 사항이었다.
- 메인 수정: D04 귀속을 새 ADR-0003으로 정리하고 전체 현재 검증 문구를 20개/5-of-20/구현 일시정지로 갱신했다. T09 README의 초기 활동도 일시정지 전 이력으로 명확히 했다. 기존 Accepted ADR 본문은 수정하지 않았다.
- R2: `d04_plan_verifier_r2` — PASS. 두 차단 사항 수정, 20개/5-of-20/일시정지 정합성, AC01–AC07 양방향 대응, 응답 유실/취소 경합·DM 분리·공개 범위·권한 경계, D04a → W01 / D04b → T14 DAG를 독립 확인했다.
- R2 독립 도구 근거: Markdown 상대 링크 632개 검사/깨진 링크 0, diff/신규 문서 비밀 패턴 검사 PASS, 기존 Accepted ADR의 `3ea50fe` 대비 SHA-256 변경 0, 변경 경로는 README/docs뿐이다. 앱 시험이나 원격 제공자 성공 근거가 아니다.
- PASS 후 메인은 새 D04 ADR-0001과 전체 ADR-0003의 상태만 Accepted로 전환했다. 검토한 결정 본문은 유지한다.
- GitHub #9/#24/#36 본문 갱신은 메인의 도구 성공 응답으로 확인했다. read-only verifier가 실제 서버 연동을 확인한 것으로 보고하지 않는다.

## 정적 검증

- 메인 검사: main `0a4c4bb` 대비 README/docs만 변경, 상대 링크 212개(초기 검사) 오류 없음, INDEX 21행의 상태/날짜/요약 일치, 필수 템플릿/README 메타 순서 PASS.
- 전체 작업 ID 20개/중복 0개, 완료 체크 5개 확인. 기존 Accepted ADR 25개는 `3ea50fe`와 완전 동일. 비밀값 패턴과 `git diff --check` PASS.
- 원 사용자 작업 폴더의 기존 기준 해시 60/60 동일. T09 미커밋 schema/migration/UI·T10 문서 초안은 별도 작업 공간에 보존했다.
- 앱 시험·migration·실제 제공자 시험: 실행하지 않음. 문서 PASS를 기능 성공으로 보고하지 않는다.

## 저장소 인계

- 계획 커밋 [0a96fb7](https://github.com/mskwon1/assemble/commit/0a96fb7), 문서 PR [#37](https://github.com/mskwon1/assemble/pull/37). 기존 검토된 T09 계획과 T08 완료 기록을 포함하며 앱 diff는 없다. CI/병합 여부는 PR의 최종 head와 상태를 기준으로 확인한다. 기능 구현은 계속 일시정지다.

## 구현 재개 전 소스/계약 보강 — 2026-11-06

T13 PR #43/main `5380985`와 검증 head `e9cb5c9`의 앱/시험/migration/의존성/브라우저 설정 diff 0을 확인했다. 읽기 전용 explore·architect 자문으로 실제 공통 finalizer/취소/provider control/worker 경계를 대조하고 researcher가 공식 API를 재확인했다. FOR KEY SHARE 대신 FOR SHARE와 기존 provider API 재사용을 확정했다. 이는 자문이며 독립 소스 계약 gate를 대체하지 않는다.

새 IMPLEMENTATION-CONTRACT와 Proposed ADR-0002를 별도 verifier에게 검토 요청한다. 앱·DB·원격 Discord 변경은 아직 없다. 초기 계획 R2 PASS를 보강 계약이나 실제 구현의 PASS로 재사용하지 않는다.

## 보강 소스/계약 R1 — PASS

별도 `d04_source_contract_verifier_r1`이 [소스 계약 검토](findings/source-contract-verification-r1.md)를 PASS로 판정했다. AC01–AC07 연결, 실제 source hook/provider/worker, schema/잠금/늦은 receipt/복구/웹·실제 검증 분리와 템플릿을 대조했다. diff/design 생성 검사와 Accepted ADR-0001 불변을 확인했다. ADR-0002는 상태 줄만 Accepted로 바꾼다. D04a 구현에 착수하며 이 PASS를 앱 기능의 성공으로 간주하지 않는다.

## 구현 중 시험 환경과 마이그레이션

- 사용 대상은 이번 작업에서 빈 상태로 만든 `game-schedule-t13-isolated-test` 컨테이너의 `[::1]:55433/game_schedule_test`다. 컨테이너 ID는 `0fe0d75cc1a2…`, 생성 시각은 `2026-11-06T00:59:27Z`이며 데이터 디렉터리는 tmpfs다. 실제 55432와 기존 IPv4 55433은 이 작업의 시험 대상이 아니다.
- 자동 승인 검토가 `DROP SCHEMA`를 거절한 뒤 우회 초기화를 하지 않았다. 이후 사용자가 이 컨테이너/DB만 시험 데이터·스키마 초기화하고 전체 마이그레이션을 검증하도록 명시적으로 허용했다. 이 허용 범위에서 순차 DB lease로 검증한다.
- 이미 시험 적용한 0010은 원본 SHA-256 `ddccb247a6b7085e25f459fbe358f935f9d26f6be33e48bc5e68bd02e5eae924`와 DB journal이 일치하도록 보존했다. 관리자 요청 actor/확인 시각 등의 추가 열은 additive 0011로 분리한다. migration ledger를 임의로 고쳐 적용한 것으로 표시하지 않는다.
- [TEST-MATRIX.md](TEST-MATRIX.md)는 기존 구현 계약의 증거 대응표다. 최종 구현의 독립 검증은 아직 시작하지 않았다.

## 구현 담당 중간 실행 근거

- 웹 담당: 새 서버 기준 D04 7/7, 전체 Playwright 92/92. 직접 SSR·hydration 뒤 client 이동, 비회원/일반 회원 RPC·네트워크 실패·stale revision·키보드/focus·360/390/430 화면을 확인했다. `findings/web.md`와 screenshots에 근거를 남겼다. 이후 문구 보완은 최종 소스 검증 대상이다.
- 상태/경합 시험 담당: 실제 PostgreSQL 2개 파일 14/14. 전원 동의↔게시 중지의 양쪽 잠금 순서, 생성 중 취소와 늦은 ID, 이전 정리 대기, lease 만료 후 같은 ID의 늦은 응답, 관리자 복구 기록을 확인했다. `findings/causal-tests.md`를 따른다.
- 별도 정적 [엔진 리뷰](findings/engine-review.md)는 HIGH 6건과 MEDIUM 1건을 보고했다. 소스 수정과 해당 복구 회귀를 진행하며, 아직 독립 구현 검증을 시작하거나 완료로 판정하지 않았다.
- 메인 화면 검토: 관리자 설정/관리 확인 필요 desktop과 게시됨 360px을 직접 확인했다. 게시 완료 설명과 봇 계정 확인 문구를 보완했으며 API/worker 용어는 사용자 화면에서 제거했다. Markdown 로컬 링크 724개 중 누락 0, 디자인 생성 검사 2개/18 token 일치(중간 검사).


## 메인 전체 실행 — 독립 검증 전

- 승인된 IPv6 격리 DB를 명시한 `pnpm test`: **33개 파일, 252/252 PASS**, 24.88초. 첫 전체 실행에서 migration journal 기대 개수 11이 새 0011을 포함하지 않아 실패했고, 12로 수정한 뒤 전체를 재실행한 결과다.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm verify:production`: PASS. 프로덕션 실행 검사는 실제 DB/Discord 없이 임시 로컬 포트에서 보호 경로와 로그인 안내/정적 자원을 확인했다.
- `python3 scripts/sync_design.py --check`, `git diff --check`: PASS.
- 엔진 리뷰 7건과 추가 identity 5xx 예산 결함은 소스에 반영하고 복구 시험 22/22로 확인했다. [worker 인계](findings/worker.md)와 [복구 시험](findings/recovery-regressions.md)에 원인·실행 주체·실제 제공자 미검증 범위를 구분했다.
- 서버 시험에 pg의 같은 client 동시 query 관련 deprecation 경고가 있었지만 실패는 없었다. 외부 제공자 실제 응답이나 향후 pg 9 호환성의 증거는 아니다.
- 위 결과는 독립 구현 verifier의 판정을 대신하지 않는다. D04b 실제 시험은 수행하지 않았다.


## 독립 구현 R1 — 실행 증거 보완 필요

- [R1 보고서](findings/implementation-verification-r1.md)는 새 실행으로 backend 252/252, Playwright 92/92, 타입·린트·빌드·프로덕션·디자인 검사를 통과했다.
- AC03의 충원·개인 취소·방장 양도는 코드상 보존 경로와 기존 명령 시험만 확인했으며, Discord binding이 있는 모집을 실제 명령으로 변경한 뒤 시간/원격 ID를 비교하는 증거가 없었다. 메인이 TEST-MATRIX의 필요한 관찰과 대조해 이 공백을 지적했고 verifier는 초기 PASS를 **FAIL**로 정정했다. 기능 실패가 재현된 것은 아니지만 계약의 실행 근거가 부족하므로 커밋하지 않는다.
- 해당 세 경로의 실제 PostgreSQL 회귀를 보강하고 전체 검사를 마친 뒤 새 verifier R2에 검증을 맡긴다. 다른 통과 근거와 D04b 실제 제공자 미검증 범위는 유지한다.


## 독립 구현 R2 — PASS

- 새 [R2 verifier 보고서](findings/implementation-verification-r2.md)가 AC01–AC06을 PASS로 판정했다. 실제 충원·개인 취소·양도 수락·이전 방장 취소 직후 전체 binding/provider ID/desired payload, 현재 proposal/start/end, event 전체 create/cleanup 수를 비교해 R1의 AC03 공백을 해소했다.
- 새 실행: PostgreSQL **33개 파일 253/253**(29.76초), state **11/11**, typecheck/lint/design/diffcheck PASS. 원격 Discord나 실제 개발 DB는 사용하지 않았다.
- 고정 소스 manifest SHA-256은 `dd9736d3f0b56fc33dbb63280c44c9ef9417f6a52af1e4a83caf72b021d5d832`(162개)다. R1 뒤 변경은 state 시험 파일 하나뿐이며 앱/브라우저/build/config는 동일하다. 따라서 R1이 직접 실행한 Playwright **92/92**, build/production/client-boundary 근거를 유지한다. 이를 R2가 재실행했다고 표현하지 않는다.
- D04a는 로컬 구현·검증 완료, D04b는 미실행이다. #36은 열린 상태로 유지한다. 앱 커밋·PR의 최종 head CI와 병합 여부는 해당 PR을 기준으로 확인한다.


## 커밋과 PR 인계

- 검증한 앱 소스는 [a71ca79](https://github.com/mskwon1/assemble/commit/a71ca793ff0bfca3c89ee162dfc8a90e8c7e9841), 제출 PR은 [#44](https://github.com/mskwon1/assemble/pull/44)다. 최종 PR head에서 CI 통과와 병합을 확인한다. D04b 미실행으로 #36은 닫지 않는다.
- 커밋 직전 staged source manifest 162/162 일치, 상대 Markdown 링크 726개 누락 0, 비밀 패턴 0, diffcheck PASS를 확인했다. 인계 메타 후속 커밋은 문서만 변경한다.


## PR CI 관찰과 웹 품질 후속

- PR #44 head `7b4c12d884f160960e85752902e0b6de4ce81493`의 [CI 42159356650](https://github.com/mskwon1/assemble/actions/runs/42159356650)은 SUCCESS다. 서버 253개 및 타입·린트·빌드·프로덕션 단계가 통과했다. 브라우저는 **91 passed / 1 flaky(재시도 통과)**였으며 로컬 92/92 결과와 구분한다.
- `tests/e2e/reschedule.spec.ts:56`이 첫 시도에서 게임 텍스트를 5초 안에 찾지 못했다. 해당 시험 파일은 base `5380985`와 동일하다. 바로 앞의 loading-hidden/요소 개수/다음 달 클릭 분기는 원인 후보지만, CI 로그만으로 달 선택·렌더 타이밍 중 원인을 확정할 수 없다.
- 독립 verifier의 후속 읽기 자문은 D04a 결함을 입증하는 직접 증거가 없어 기존 PASS와 병합 판단을 유지하되 [W01](../issue-24-complete-web-acceptance/TASKS.md)에서 재현·원인 분리·안정화를 추적하도록 했다. 새 AC03 서버 시험 통과를 이 브라우저 불안정성의 해결 증거로 쓰지 않는다.
- 이 관찰을 기록하는 후속 변경은 문서뿐이며 최종 head의 CI를 다시 확인한다.

2026-12-06 신규 예약 이벤트 설명의 설계 검토 PASS. 확정 시점의 설명 스냅샷, 기존 작업 본문 호환성, 주소 대조, 링크·식별 줄 보존 및 생성·복원 간 본문 일치를 독립 검토했다.
확정 시점의 설명을 보존하고 이후 원본 변경에도 같은 본문으로 게시·상태 대조에 성공함을 로컬 PostgreSQL과 Discord 대역에서 확인했다. 일반 텍스트·빈 설명·500개 이모지, 줄바꿈·멘션, 긴 본문의 링크와 식별 줄, 본문에 다른 서버 주소가 포함된 경우를 검증했다.
