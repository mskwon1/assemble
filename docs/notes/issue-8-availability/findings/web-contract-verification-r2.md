# T08b 웹 계약 독립 검토 2라운드

## 판정

**FAIL** — R1이 지적한 방장 기한·기간 폼과 독립 route 선택은 보완됐다. 다만 기한 `datetime-local` 값을 서버 명령의 offset 포함 ISO instant로 어떻게 바꾸는지 정하지 않아, 사용자의 기기 시간대가 한국 시간이 아닐 때 표시한 KST 기한과 저장할 instant가 달라질 수 있다.

## 확인한 내용

- `WEB-CONTRACT.md`의 방장 관리 폼은 기한 변경의 현재/새 기한 확인, 미래 시각 검증, 필드/요청 오류 구분, 실패한 값 보존과 취소 무변경을 정한다. 기간 변경도 T07 주/월 입력, 새 24시간 회차, 초안만 승계, 성공 이동·실패 값 보존을 정해 R1의 두 UI 누락을 해소했다.
- 같은 문서는 `src/routes/parties_.$eventId.availability.tsx`, route ID `/parties_/$eventId/availability`, 공개 URL `/parties/$eventId/availability`를 명시한다. 분리 fixture의 생성 tree에도 root parent, underscore 포함 ID, underscore 없는 path가 직접 확인된다. 현재 `src/routes/parties/$eventId.tsx`가 Outlet 없이 상세 본문을 렌더링하므로 이 선택은 실제 route 구조와 맞는다.
- 개인 초안/제출본 구분, 빈 제출 확인, 공통 후보의 서버 계산·원본 비노출, 기한 초과 입력 보존, 360px·키보드·SSR/client navigation 검증은 PRD AC1–AC5, TDD §6–§9, DESIGN과 일치한다. T09 제안 행동도 활성화하지 않도록 분리했다.

## 필요한 수정

1. `datetime-local`은 시간대를 포함하지 않으므로, 화면이 입력을 `Asia/Seoul` 벽시계로 해석해 `+09:00`을 포함한 ISO instant로 변환해 `setAvailabilityDeadline`에 보낸다고 명시한다. 브라우저의 로컬 시간대나 `Date`의 기본 해석을 사용하지 않는다는 규칙과, 현재 기한 표시도 같은 KST 변환을 사용한다는 규칙이 필요하다. TDD는 offset 포함 ISO를 서버 경계로 정하고 있으므로 이 연결이 없으면 계약이 완결되지 않는다.

## 범위 밖

- FullCalendar 설치, 실제 앱 route 생성, PG 명령, 브라우저 상호작용은 구현 뒤 별도 검증해야 한다. 이 판정은 문서 계약만 다룬다.
