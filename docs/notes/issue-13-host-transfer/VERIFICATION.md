# 검증 기록 — T13 / #13

## 문서 검토

- 2026-11-04, 독립 verifier `issue2_13_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T13의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
- 템플릿 섹션, README 메타, INDEX 상태·요약·날짜, 링크, ADR 대안·되돌리기를 확인했다. 미래 코드 경로는 구현 예정으로 구분했다.
- `git diff --check` 통과. 디자인 기준 생성 검사도 부모 세션에서 통과했다.

## 구현 검증

초기 문서 PASS는 계획만 검토한 결과다. 아래 재개 후 구현 시험과 독립 검증을 따로 기록하며, 실제 제공자 연동·PR 병합은 해당 근거가 있어야 완료로 판정한다.

## 현재 계획 전환

#20의 Discord 단일 신원·완성형 웹 계약과 현재 문서 변경을 독립 검토 대상으로 추가한다. 이전 문서 PASS를 이번 변경의 검증으로 간주하지 않는다. 앱 구현은 재개하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## 2026-11-05 구체화 문서 독립 검토

- 독립 verifier `t13_plan_verifier_r1`, 1라운드 **PASS (착수 조건 있음)**. PRD AC1–AC4 ↔ TDD §9 ↔ TASKS ↔ WEB-CONTRACT의 권한 전환·stale/탈퇴 경합·이전 방장 불참·5개 상태의 일정 보존·현재 수신자/세대·rollback/lease fence·웹 재시도를 확인했다.
- README 6줄 메타와 INDEX 상태/요약/날짜/링크 일치, ADR-0001 원문 불변, scoped `git diff --check`가 통과했다. T09 event 잠금·host leave 차단·exact receipt·current-host resolver와 recipient generation 저장을 소스에서 대조했다.
- ADR-0002 상태 줄만 Accepted로 변경했다. 새 테이블/API는 아직 구현 예정이다.
- **남은 착수 조건**: T10a/T11/T12 최종 병합 소스 대조. 앱·DB·브라우저·실제 제공자 시험을 이번 문서 검토에서 실행한 것은 아니다.

## 보강 계약·소스 경계 검토 — PASS

별도 `t13_source_contract_verifier`가 [소스/계약 검토](findings/source-contract-verification.md)를 PASS로 판정했다. PRD AC1–AC4와 DTO의 현재 방장/정확한 대상 접근, 현재 participation, 기존 leave/reminder 취소 보존, current-host generation 경계·템플릿·Accepted ADR 무변경을 확인했다. T12 `30385db` 구현의 main 병합과 최종 소스 일치가 남은 착수 조건이다. 이후 실제 proposal route의 root 직속 파일 관례를 추가 조회해 transfer의 물리 파일을 같은 `parties_.$eventId...` 형태로 바로잡았다. URL/요구/권한 계약은 바뀌지 않았다.

## 착수 조건 충족

T12 PR #42는 최종 head `8618c60308e1ffa273c0400ca87ab930de483701`의 CI 42013001649 SUCCESS 후 2026-11-05T10:50:23Z에 main `9bdb22d4d59ddb6ea1d4fde6a5eabd2c80124ff5`로 squash 병합됐다. 따라서 원 커밋 ancestry 대신 검증 head와 landed src/tests/drizzle/package/lockfile의 `git diff --exit-code` 0으로 실제 소스 일치를 확인했다. T10/T11 service/reminder/notification/schema도 이전 main `3ea8e66`과 diff 0이다. T13 착수에 필요한 독립 계약 PASS와 실제 선행 소스 대조를 모두 마쳤다. T13 자체 앱/DB/웹 검증은 이제 시작한다.

## 재개 확인 — 2026-11-06

- 개인 GitHub 조회로 #13 OPEN과 선행 PR #42 MERGED/main `9bdb22d`를 다시 확인했다.
- 원본 작업 공간의 보존 대상 60개 파일을 중단 전 SHA256 목록과 대조해 60/60 일치를 확인했다. T13은 별도 `/private/tmp/game-schedule-host-transfer`에서 이어간다.
- 재개 직후 `git diff --check`와 `python3 scripts/sync_design.py --check`가 통과했다. 이는 작성 중 파일의 예비 검사이며 최종 앱 검증을 대신하지 않는다.
- 테스트 DB 55433은 서버 smoke → 전체 서버 시험 → 브라우저 순서로 한 담당자만 사용한다. 실제 개발 DB 55432는 이 검증에 사용하지 않는다.

## 기존 데이터 보존과 별도 DB

- 최초 smoke 실행은 자동 승인 검토가 거절했다. 기존 IPv4 테스트 DB에 회원 1행이 있어 광범위한 TRUNCATE가 기존 행을 삭제할 수 있다는 이유다. 해당 시험은 실행하지 않았다.
- 별도 `game-schedule-t13-isolated-test` 컨테이너를 IPv6 loopback에 새로 생성했고, 읽기 전용 확인에서 public 테이블 0개인 빈 DB임을 확인했다. 기존 IPv4 DB는 보존했다.
- 새 DB의 migration과 `tests/host-transfer-smoke.integration.test.ts` 2개가 exit 0으로 통과했다. 전체 시험·독립 검증은 별도 기록한다.

## 구현 담당의 회귀 시험과 소스 검토

- 새 IPv6 테스트 DB에서 T13 matrix 3파일/18개, 기본 smoke 1파일/2개, 전체 서버 회귀 **29파일/202개**가 모두 exit 0으로 통과했다. 전체 로그는 `/private/tmp/t13-backend-full-isolated-r2.log`다.
- 최초 전체 실행의 migration fixture 누락은 새 테이블 초기화·정확한 journal 10행·테이블 목록 기대값을 추가해 수정했다. 기존 데이터 보존 재실행 검증은 유지했다. [시험 근거](findings/backend-tests.md).
- 독립 code-reviewer의 [소스 검토](findings/source-review.md)에서 수정이 필요한 결함은 발견되지 않았다. 검토자가 직접 typecheck/lint/diff 검사를 통과했다. 이는 독립 구현 수용기준 검증을 대신하지 않는다.
- 메인 실행: `pnpm build` exit 0 (`/private/tmp/t13-build.log`), `pnpm verify:production` exit 0 (`/private/tmp/t13-production.log`). 후자는 sandbox IPC 제한으로 첫 실행이 막혀 로컬 서버 실행 권한을 받아 다시 검사했다. `.output/public`의 Node/pg·서버 비밀값 이름 검색은 일치 없음, design 생성 검사도 통과했다.
- 브라우저 기본 4개는 통과했고 추가 수용기준·전체 회귀를 진행한다. 독립 구현 verifier는 아직 요청하지 않았다.

## 웹 구현 담당의 최종 시험

- T13 집중 브라우저 **8/8**, 전체 브라우저 **85/85**가 exit 0으로 통과했다. 최종 로그는 `/private/tmp/t13-web-focused-e2e.log`, `/private/tmp/t13-web-full-e2e.log`다. [웹 근거](findings/web.md).
- 실제 세션/PG/server function으로 요청·홈 발견·키보드 수락·거절·이전 방장 불참, 교체·탈퇴 후 재참가·타인 조회 차단·전체 취소 후 정확한 요청 링크의 응답 차단을 확인했다. 요청·응답 유실 뒤 같은 payload 재시도와 대상 변경 시 새 command도 확인했다.
- 360px 요청/응답/오류 화면을 직접 확인했다. 발견한 내부 enum 노출은 공통 한국어 상태 표시로 수정했고 제목 줄바꿈과 요청자 라벨을 보완했다. 최종 screenshot은 hydration 완료 뒤 촬영했다. 독립 소스 검토도 이 변경을 다시 확인했다.
- 기존 availability 브라우저 시험의 고정 날짜를 미래 KST 주차와 일치시켰다. 제품 시간 범위 검사와 원래 편집·저장·제출·삭제 검증은 유지했다.
- 독립 구현 verifier R1을 요청한다. 실제 Discord DM 수신·배포 성공을 이 자동 시험으로 주장하지 않는다.

## 독립 구현 검증 R1 — PASS

2026-11-06 별도 verifier가 [원본 보고서](findings/implementation-verification-r1.md)에서 AC1–AC4와 웹 계약을 **PASS**로 판정했다. 직접 실행한 서버 **29파일/202개**, 새 서버를 사용하는 CI 모드 브라우저 **85개**가 모두 통과했다. typecheck/lint/build/프로덕션 SSR/design 생성/diff와 client bundle 경계 검사도 통과했다. 구현 검증은 1라운드다.

검증 중 앱·시험·migration·설정 소스 150개의 SHA256이 바뀌지 않았음을 메인이 대조했다. 보고서의 문서 정리 의견은 backend findings의 초기 미실행 문구를 과거 인계 시점으로 표시하고 후속 전체 결과를 연결해 반영했다. 실제 DM 수신·배포·원격 Discord 이벤트는 이 검증 범위가 아니다. PR/CI/main 병합 결과는 이후 추가한다.

## PR 제출

검증한 소스를 개인 작성자 정보로 `084f685473b7b303466bbf8ca03c8e5791642c27`에 커밋하고 [PR #43](https://github.com/mskwon1/game-schedule-arrange/pull/43)을 생성했다. 기록 메타 갱신 뒤 최종 head의 CI 결과를 확인하고 병합한다. 아직 main 완료로 표시하지 않는다.

## 병합 완료

최종 head `e9cb5c9abdfd478492f7b964593b40c84e52af6a`의 CI 42144757432가 2026-11-06T01:39:40Z에 SUCCESS로 끝났다. PR #43은 같은 head를 지정해 01:40:30Z에 main `53809855181c5a47e032724754e6f79a49af9c05`로 squash 병합됐고 #13은 01:40:31Z CLOSED다. 검증 source `084f685`→최종 head→landed main의 앱/시험/migration/의존성/브라우저 설정 diff는 모두 0이다. 이 완료 기록은 다음 작업 브랜치에서 함께 보존한다.
