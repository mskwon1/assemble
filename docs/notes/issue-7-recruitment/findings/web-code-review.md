# T07b 웹 코드 리뷰

- **검토일**: 2026-11-05
- **대상**: T07b의 server function, 모집 목록·생성·상세 UI, 공통 party 조합, 브라우저 fixture/검증 코드
- **현재 판정**: APPROVE

## 차단 항목

1. `src/routes/parties/new.tsx`의 주 단위 기본값은 사용자 로컬 시간과 UTC ISO 문자열을 섞어 한국 시간 월요일 초반에 전날 일요일을 만든다. 또한 `min`을 다음 월요일로 두어 아직 끝나지 않은 현재 주를 선택할 수 없게 한다. TDD의 한국 시간·현재 주 허용 계약과 맞지 않는다. 명시적인 `Asia/Seoul` 달력 날짜 계산으로 현재 월요일을 만들고, 현재 주가 남았으면 허용해야 한다. KST 월요일 경계의 회귀를 추가한다.
2. `src/routes/parties/$eventId.tsx`가 안전한 상세 조회 실패 결과를 throw하여 라우터 기본 오류 화면으로 보낸다. TDD의 상세 조회 실패·재시도 상태를 제공하지 못한다. null만 notFound로 처리하고, 오류 결과는 한국어 설명과 최신 상태 새로고침·목록 이동을 가진 상세 화면 상태로 표현해야 한다.
3. 생성 폼의 클라이언트 입력 오류는 일반 alert 한 곳에만 표시된다. `Field`가 제공하는 error 연결을 쓰지 않아 잘못된 인원·플레이 시간·기간을 해당 필드와 연결한다는 TDD 계약을 충족하지 못한다. 필드별 오류와 폼 요약을 함께 제공해야 한다.
4. 화면·서버 오류 문구가 "다음 작업", "기능이 준비된 뒤"처럼 개발 순서를 노출한다. 사용자가 지금 할 수 있는 행동과 현재 상태만 설명하도록 고친다. 시간 입력 화면을 가짜 CTA로 만들지 않는 경계는 유지한다.
5. 상세 명령의 readiness 및 경합 오류는 문구만 남기며 설정/최신 상태로 갈 행동이 없다. readiness에는 설정 링크, 정원·마감·권한 변화에는 최신 상태를 다시 확인할 수 있는 행동을 제공해야 한다.

## 보완 확인

- 한국 시간 날짜 helper가 `Asia/Seoul` 날짜 부분만으로 현재 월요일·월·연도를 계산한다. 현재 주를 기본값/최소값으로 유지하며 UTC 일요일과 연도 경계, 한국 시간 월요일을 unit test로 확인했다.
- 생성 폼은 게임·기간·인원·플레이 시간 오류를 각 필드와 연결하고 요약 alert도 보인다. 생성/검색 버튼은 hydration 전 실행되지 않는다.
- 상세 route는 UUID가 아닌 링크를 RPC 전에 notFound로 처리한다. 안전한 조회 오류는 재시도·목록 이동 카드로 렌더링하며, 성공 본문을 별도 component로 분리해 loader 오류 상태에서 성공 상태로 바뀌어도 Hook 순서가 변하지 않는다.
- 상태 문구는 outbox 발송을 단정하지 않고 현재 `availability` phase만 설명한다. 오류에는 Discord 설정 또는 최신 상태 확인 경로가 있다.
- 변경 파일 대상 oxlint은 경고·오류 0, `git diff --check` 통과다. 비밀값·환경값 노출과 browser bundle 경계를 깨는 static import는 찾지 못했다.

## 현재 확인한 점

- 이벤트 서비스는 `createServerOnlyFn` 동적 import 뒤에 남아 있어 browser import가 pg·Node 경계를 넘지 않는다. 서버 actor·권한·readiness 재확인은 브라우저 입력을 신뢰하지 않는다.
- command ID는 생성 폼의 입력 변경과 상세 명령 종류마다 새로 만들고, 네트워크 재시도는 유지한다. 제품 오류 변환도 SQL·자격 증명을 노출하지 않는다.
- 상세의 참여/마감/취소 확인 dialog, 읽기 전용 공유 링크와 clipboard 실패 안내, 상태 쌍과 참가자 표시의 구성은 계약 방향과 맞다.
- 변경 파일 대상 oxlint은 경고·오류 0, `git diff --check` 통과다. 비밀값·환경값 노출은 찾지 못했다. 이 정적 결과는 위 동작 결함을 해소하지 않는다.

## 최종 보완 확인

- 상세 본문은 hydration이 끝나기 전 `참가`, `참가 취소`, `모집 마감`, `전체 취소`, 공유 동작을 실행하지 않는다. 세 `ConfirmAction` 호출 모두 `disabled={!hydrated || Boolean(pending)}`를 전달하므로 한 명령이 대기 중이면 다른 destructive 명령 dialog도 열 수 없다.
- `party-ui.tsx`의 `ConfirmAction`은 그 disabled 값을 실제 trigger button에 적용한다. 따라서 hydration guard를 우회하거나 leave 처리 중 close/cancel 명령을 중첩 실행하는 회귀는 이번 정적 검토 범위에서 발견되지 않았다.
