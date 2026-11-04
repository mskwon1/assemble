# TDD — Discord 모집 조회·생성·참가·마감

- **작업**: issue-22-discord-recruitment-actions
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-22-discord-recruitment-actions` · 커밋 — · PR —
- **입력 문서**: PRD.md · ADR-0001-surface-boundary.md

## 1. 개요 / 범위 (Overview)

웹 모집 기능을 Discord 명령과 본인에게만 보이는 버튼에서도 사용한다.

## 2. 기술 목표 (Goals)

공통 업무 규칙을 재사용하며 이 진입점의 권한·상태·실패 경계를 검증한다.

## 3. 배경 / 제약 (Context)

선행 D01, T07, T11. 아래 경로와 인터페이스는 구현 예정이며 설치 버전의 실제 타입/소스는 착수 시 대조한다. 기존 앱의 실행 기반·DB·UI는 재사용한다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

지정 서버의 /약속 명령 → active actor → 게임/모집 DB 조회 또는 공통 업무 명령 → 본인 전용 카드/결과와 canonical 웹 링크.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

`src/modules/discord/commands/` (예정 명령 등록/입력/표시 adapter), `src/modules/events/` (T07/T11 공통 명령 재사용), `src/modules/games/` (T05 캐시 검색 재사용).

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

웹과 별도 모집 사본을 저장하지 않는다. 버튼 action binding은 대상 actor, event, action, 표시한 현재 proposal/participation 및 만료에 묶는다. DB는 항상 최신 상태의 기준이다.

## 7. API / 상호작용 (API & Interaction)

첫 명령은 `/약속 목록`, `/약속 내일정`, `/약속 만들기`, `/약속 마감`이다. 만들기는 Steam 게임 자동완성과 주/월 기준 날짜·희망 최소/최대·30분 배수 플레이 시간을 받는다. 목록/내일정은 페이지 단위로 제한하고 해당 카드에 참가·참가 취소·방장 마감 버튼을 제공한다. 생성/참가는 T04 ready를 다시 확인하며 탈퇴는 ready를 잃었어도 원래 규칙대로 허용한다.

모든 초기 응답과 follow-up은 ephemeral이다. actor별 action binding을 검증하고 T07/T11의 공통 명령을 실행한다. 확정 충원 카드에는 날짜·시작/종료·KST와 “이 시간에 참가”를 표시하고 proposal ID를 함께 검증한다. 정원이 차거나 제안이 바뀌면 성공으로 표시하지 않고 최신 조회/웹 링크를 안내한다. 전체 취소·재오픈·기간/기한 변경·양도는 첫 명령 범위에서 제외하며 웹 상세로 연결한다.

등록 CLI는 앱/guild에 이 서비스가 관리하는 명령만 생성/갱신/해제한다. 같은 앱의 다른 명령을 bulk delete하지 않는다. 실제 등록은 승인된 앱/시험 서버 설정 후 수행한다. 웹 응답과 비로그인 unfurl은 모집/회원 개인정보를 노출하지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)

[표면별 계약](../../surfaces.md)을 적용한다. 권한과 현재 버전은 서버에서 재검사하며 공급자 HTTP는 업무 DB transaction 밖에서 호출한다. 원문 token·cookie·DM 내용은 로그나 클라이언트 데이터에 넣지 않는다. UI는 현재 서버 결과를 보여 주고 미완료를 성공으로 바꾸지 않는다.

## 9. 테스트 전략 (Testing)

실제 PG에서 웹/Discord 마지막 자리 동시 참가, 중복 interaction, host 변경 후 이전 마감 버튼, 수신 미준비, 이전 proposal의 확정 충원, 잘못된 게임/기간을 검사한다. Discord를 쓰지 않는 웹 기본 흐름도 회귀 검사한다. 초기/후속 응답의 ephemeral과 generic unfurl을 확인한다.

PRD AC1–AC4를 TASKS의 같은 기준과 대조한다. 실제 업무 DB/서버 경계를 사용하고 외부 HTTP만 대역 처리한다. 독립 verifier와 구현자가 다른 리뷰를 거친다.

실제 제공자 b: 승인된 시험 서버에서 본인만 보는 목록·모집 생성·참가/취소·마감과 최신 웹 결과가 일치하는지 확인한다. 실제 명령 등록·3초 접수·follow-up 및 잘못된 위치/비회원 거부를 D01b와 함께 확인한다.

## 10. 범위 밖 (Out of Scope)

공용 채널 자동 모집 게시, 채널 권한 동기화, 양도/재조율 전체를 봇으로 복제, 일반 메시지 읽기.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 최종 판단으로 사용** — 현재 DB 권한·기한·버전과 다를 수 있어 거절한다.
2. **실패를 숨기고 다음 단계 진행** — 현재 결과·재시도/웹 복귀 경로를 명시한다.
