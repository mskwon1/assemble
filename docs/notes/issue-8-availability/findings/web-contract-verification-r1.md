# T08b 웹 계약 독립 검토 1라운드

## Verdict

**FAIL** — 개인 시간 편집, 제출 상태, 공통 후보, 접근성·반응형 검증은 기존 요구사항·ADR-0002와 일치한다. 그러나 방장 기한 변경과 기간 변경의 화면 입력 계약이 빠져 T08b가 AC3·AC4를 임의의 UI로 구현하게 된다.

## Evidence

- `WEB-CONTRACT.md`의 화면·개인 초안·공통 시간 계약은 PRD AC1·AC2·AC5와 TDD §6–§9의 30분 구간, 빈 제출/미응답 구분, 제출본만의 교집합, 다른 참여자의 원본 구간 비노출, 종료 회차 차단에 일치한다.
- 같은 문서의 모바일 일 보기, 1024px 이상 주 보기, 직접 입력, 360px·키보드·SSR/client navigation 검증은 `DESIGN.md`의 반응형·접근성 정책과 `docs/surfaces.md`의 웹 완결성 기준에 일치한다.
- `src/routes/parties/$eventId.tsx`와 `src/routeTree.gen.ts`는 현재 공고 상세가 독립 route이고 하위 `Outlet`이 없음을 보인다. 계약은 이 충돌을 인지해 route 구조 확인을 요구하므로, 구현자는 nested child를 추가해 화면이 렌더링되지 않는 오류를 피해야 한다.
- `docs/design/components.md`의 `AvailabilityEditor`, `TimeRangeField`, `CommonWindowList` 계약은 새 문서의 초안/제출 구분, 자정 통과 입력, T09 제안 분리와 충돌하지 않는다.

## Required corrections

1. `WEB-CONTRACT.md`에 방장 기한 변경 UI를 명시한다. 한국 시간 날짜·시간 입력, 미래 시각 검증/필드 오류, 제출 전 현재 deadline·연장 영향, 성공 후 갱신, 실패 시 작성값 보존과 기존 T07 `ConfirmAction` 재사용 여부를 정한다. 이 항목은 PRD AC3과 TDD의 `setAvailabilityDeadline` 입력 계약을 화면까지 연결해야 한다.
2. 같은 문서에 기간 변경 UI를 명시한다. 주/월 유형을 선택하고 T07과 같은 period 값을 입력하거나 선택하는 방식, 새 기간의 30분·KST 경계 검증, 전원 재요청·새 24시간 기한·초안만 승계/제출 초기화의 확인 문구, 실패 시 선택값 보존을 정한다. 이 항목은 PRD AC4와 TDD의 `changeAvailabilityPeriod` 입력 계약을 화면까지 연결해야 한다.
3. route 구조 검증을 구현 전 선택으로 바꾼다. 예를 들어 standalone file route로 `/parties/$eventId/availability`를 구현할지, 상세 route를 layout+index로 바꿔 `Outlet`으로 child를 렌더링할지를 명시한다. 현재 문서의 “확인한다”만으로는 실제 rendering contract가 결정되지 않는다.

## Gaps

- 요청 범위가 문서 계약 검토이므로 FullCalendar 설치, PG 명령, browser interaction은 실행하지 않았다. 문서가 요구한 뒤 T08b 구현과 독립 브라우저 검증에서 증명해야 한다.

## Risks

- 위 세 항목을 정하지 않으면 구현자는 T08b에서 period/deadline form과 route 구조를 새로 설계하게 되어, 이미 Accepted인 서버 명령과 화면이 어긋날 가능성이 있다.
