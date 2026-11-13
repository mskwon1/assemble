# W01 로컬 완성도 검증 계획 — 2026-11-13

기존 PRD/TDD/Accepted ADR의 구현·검증 계획이다. 새 테마나 업무 기능을 추가하지 않는다. 실제 Discord와 기기·배포 검증은 각 b/T14에 남긴다. 캘린더 시험 수정은 PR #45이며 이 작업은 그 후속이다.

## 기준과 현재 근거

기존 feature E2E는 초대/로그인, DM 준비, 모집, 시간 입력, 제안, 캘린더, 재모집, 시간 변경, 양도, 예약 이벤트 관리 흐름을 검사한다. 전체 실행 결과와 각 수용기준을 연결해야 하며 개별 파일 존재만으로 완료 처리하지 않는다. 기존 `ui.spec.ts`의 360/390/430/1280 검사 범위는 홈 중심이고, 나머지 화면은 주로 360px 검증이다. 작은 화면의 필수 행동과 44px 목표 크기를 화면별로 보완한다.

## 실행 순서

1. 기존 테스트를 수용기준에 연결하는 `findings/web-coverage.md`를 작성한다. 각 기능별 파일·시험 이름과 실제 실행 여부를 구분한다. 새 시험으로 기존 업무 시나리오를 불필요하게 복제하지 않는다.
2. 아래 화면/상태 표의 모든 필수 웹 진입점을 360/390/430/1280px에서 실제 PG fixture와 브라우저로 연다. 가로 넘침·필수 행동 가시성·44px 터치 영역·하단 탐색/행동 중첩·긴 게임명/프로필 이미지 실패를 검증한다. 키보드로 필수 폼/수동 시간 입력/모달 동작과 focus 복귀를 확인한다. 기존 시험의 충분한 증거는 재사용한다.
3. 발견한 결함은 구체적인 재현 시험으로 고정하고 해당 공통 컴포넌트/기능의 최소 수정으로 해결한다. 스타일/시각 계약 변경이 필요하면 main에 먼저 보고해 DESIGN.md와 공통 컴포넌트 계약을 갱신한다. 임의 CSS 테마/새 의존성은 추가하지 않는다.
4. 전체 backend/E2E와 타입·린트·build·production·design 생성 검사를 실행한다. `CI=true`, fresh server, retries=0을 기준으로 하고 실패를 분류/수정한다. 명령 registry/실제 Discord HTTP 없이 웹 전체 흐름이 작동해야 한다. 외부 제공자는 대역이다.
5. 최종 화면 증거와 정확한 실행 명령·결과를 기록하고 별도 verifier가 수용기준·실행 근거를 확인한다. 미검증 항목은 숨기지 않고 전체 W01 완료를 보류한다.

## 수용기준 연결

| 기준 | 기존 근거 영역 | 추가 확인 |
| --- | --- | --- |
| AC1 웹 전체 흐름 | identity, discord-delivery, notifications, games, recruitment, availability/availability-calendar/availability-resilience/availability-acceptance, proposals, calendar, recruitment-reopen, reschedule, host-transfer, discord-events E2E | 실제 시험명과 fresh 전체 통과를 연결; 필수 경로 누락 시 추가 |
| AC2 반응형·키보드·수동 입력 | ui, availability, proposals, calendar, reschedule, host-transfer, discord-events | 표의 모든 화면 × 4폭, 필수 행동44px와 중첩·가로넘침, 키보드/focus 근거 |
| AC3 실패·초안·권한·오래된 상태 | 각 기능의 실패/재시도 시험 | 게임 로딩/빈 결과, 프로필 실패, 느린 저장, 세션/권한, 정원, 기한, 이전 제안, DM 실패가 각각 실행됐는지 연결 |
| AC4 실제 기능과 디자인 근거 | 구현 routes/components, 기존 화면 증거 | 필수 기능 준비중 대체 없음, 생성물 일치, 프로덕션 SSR/클라이언트 이동, 대표 스크린샷 |

## 격리와 소유

- 작업 트리 `/private/tmp/game-schedule-web-resumed-20261113`, 브랜치 `feature/issue-24-web-acceptance`.
- 테스트 DB는 사용자 승인된 `game-schedule-t13-isolated-test`의 `[::1]:55433/game_schedule_test`뿐이다. main이 DB/3100 서버 사용 순서를 조정한다. 권한을 넘겨받기 전에는 DB·브라우저 실행을 하지 않는다.
- executor는 W01 새 E2E/fixture와 확인된 UI 결함의 최소 수정, 자신의 findings/화면 증거를 담당한다. main은 정본 문서·DESIGN 계약·git, 별도 verifier는 검증을 담당한다. 다른 작업자의 수정은 되돌리지 않는다.

## 화면/상태별 추가 증거 목록

새 `tests/e2e/web-acceptance.spec.ts`와 필요한 동일 폴더 fixture를 사용한다. 아래 각 행은 360/390/430/1280에서 실제로 실행한 결과를 `findings/web-coverage.md`에 기록한다. 공통 컴포넌트를 사용한다는 이유만으로 해당 화면 실행을 생략하지 않는다. 기존 시험을 재사용할 경우 시험명·실행 viewport가 같다는 근거를 연결한다.

| 화면/상태 | 필수 조작·반응형 증거 | 기존 업무/실패 증거 파일 |
| --- | --- | --- |
| `/login`, `/invite/:token` | 로그인·초대 시작/거절 안내, 만료 초대, 키보드 | identity.spec.ts |
| `/admin/invitations` | 초대 생성/관리·권한 안내 | identity.spec.ts |
| `/`, `/me/parties` | 모집/내 약속 목록·필터·상세 이동, 긴 게임명 | recruitment.spec.ts, ui.spec.ts |
| `/games`, `/parties/new` | 게임 검색·선택·생성 입력/제출, 최소/최대/시간 오류 | games.spec.ts, recruitment.spec.ts |
| `/parties/:event` 모집중·조율중 | 참가·취소·방장 마감/전체 취소·기한/기간 변경 | recruitment.spec.ts, availability.spec.ts |
| `/parties/:event/availability` | 직접 시간 입력·추가/삭제·제출·공통 시간 조회 | availability.spec.ts, availability-calendar.spec.ts, availability-resilience.spec.ts, availability-acceptance.spec.ts |
| `/parties/:event/proposals/:proposal` | 동의/거절·상태/기한·방장 제안/연장 | proposals.spec.ts |
| `/calendar` | 이전/다음·뷰 전환·상세 이동 | calendar.spec.ts |
| `/settings`, `/notifications/confirm` | 수신 동의·철회·시험/확인·실패 안내 | discord-delivery.spec.ts, notifications.spec.ts |
| `/parties/:event` 확정·빈자리 | 재오픈·시간 확인 참가·시간 변경 modal | recruitment-reopen.spec.ts, reschedule.spec.ts |
| `/parties/:event/transfers/:transfer`와 양도 modal | 요청·수락/거절·방장 변경·불참 | host-transfer.spec.ts |
| `/admin/discord-events`와 상세의 게시 상태 | 활성화 범위 확인·중지/복구 modal·권한 안내 | discord-events.spec.ts |

로딩/빈 검색/검색 실패는 games, 느린 저장/초안 유지·복구는 recruitment와 availability-resilience, 프로필 이미지 실패는 새 web-acceptance의 긴 이름 fixture에서 image request를 실패시켜 fallback을 확인한다. 세션/권한 거부는 identity·proposals·discord-events, 정원 소진/이전 제안은 recruitment-reopen·proposals, 기한/연장/재입력은 availability-acceptance·proposals, DM 실패는 notifications·discord-delivery의 실제 시험명에 대응시킨다. 대응하는 시험이 없으면 새 시험을 작성하고 실행한다.

## 측정 규칙과 시각 산출물

- 각 화면 fixture는 필요한 상태/actor를 만들고, 그 상태의 필수 행동을 `getByRole`/`getByLabel`로 명시한 목록으로 제공한다. 화면의 main/nav 및 열린 dialog 안의 사용자 조작 요소와 목록을 대조해 빠진 행동을 기록한다. 보이지 않거나 disabled인 준비중 대체 UI는 통과시키지 않는다.
- 필수 button/link/input/select와 checkbox/radio의 클릭 가능한 label 영역은 boundingBox로 가로·세로 44px 이상을 측정한다. 텍스트 본문 속 비행동 링크는 별도로 분류하고 클릭 가능한 주요 행동을 제외하는 예외로 남용하지 않는다. 스크롤이 필요한 행동은 화면 안으로 이동한 뒤 바닥 고정 navigation/overlay에 가리지 않는지 hit test로 확인한다.
- 페이지 document scrollWidth <= clientWidth를 확인하며 dialog에도 별도 넘침/화면 내 경계를 확인한다. 키보드 Tab으로 도달·Enter/Space 동작·Escape 닫기·focus 복귀를 기존 또는 추가 시험에 연결한다. 직접 시간 입력은 달력 drag 없이 수행한다.
- 스크린샷은 `docs/notes/issue-24-complete-web-acceptance/render-preview/`에 `<route-state>-<width>.png`로 남긴다. 최소 모집 상세(긴 게임명/아바타 실패), 시간 직접 입력, 제안 동의, 캘린더, 설정, 초대 관리, 생성, 양도, 게시 관리 상태를 360px와1280px로 캡처한다. 개인 데이터 대신 fixture만 사용한다. 390/430 증거는 자동 측정 결과로 연결한다.
- 생성물 검사와 화면 캡처는 기능 검증과 별도 근거다. 수용기준별 누락/실패가 있으면 W01 전체 완료 판정을 하지 않는다.
