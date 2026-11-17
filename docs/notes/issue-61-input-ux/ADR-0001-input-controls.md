# ADR-0001: React Aria 날짜 선택과 도메인 공통 입력

- **상태**: Accepted
- **날짜**: 2026-11-17
- **작업**: issue-61-input-ux · 브랜치 `feature/issue-61-input-ux`
- **관련**: 커밋 — · PR —

## 맥락 (Context)
브라우저별 날짜 UI를 통일하면서 기존 KST 문자열과 서버 검증을 보존해야 한다. 사용자에게 대안을 설명한 뒤 React Aria 구성을 승인받았다.

## 결정 (Decision)
react-aria-components와 직접 쓰는 @internationalized/date만 추가한다. CalendarDate 기반 DatePicker는 ko-KR Gregorian으로 고정하고 서버·클라이언트의 초기 값을 일치시킨다. 시간은 30분 옵션을 가진 접근 가능한 콤보박스와 직접 HH:mm 입력, 인원은 공통 스테퍼, 기간/기한/플레이 시간은 프리셋 조합으로 구현한다. 공통 UI가 지역 날짜 문자열을 받고 KST/ISO 변환은 기존 함수를 재사용한다. 입력 중 불완전한 값은 표시하되 제출 시 기존 검증으로 거부한다.

## 고려한 대안 (Alternatives)
- 네이티브만 유지: 적은 의존성이지만 요청한 날짜 UX 일관성이 부족하다.
- DayPicker: 날짜 달력에는 적합하나 날짜 세그먼트/포커스 처리를 추가 조합해야 한다.
- 전체 UI 프레임워크 교체: 기존 디자인과 불필요한 변경 범위를 늘린다.

## 근거 · 증거 (Rationale & Evidence)
- 공식 DatePicker: https://react-aria.adobe.com/DatePicker (세그먼트 입력·달력·팝오버)
- 공식 TimeField: https://react-aria.adobe.com/TimeField (30분 드롭다운 자체를 제공하는 컴포넌트는 아님)
- 공식 ComboBox: https://react-aria.adobe.com/ComboBox (입력·선택 제어)
- 탐색으로 현재 AvailabilityRange/startAt callback과 KST helper를 확인했다. 실제 SSR·터치 검증은 TDD §9의 구현 게이트다.

## 결과 (Consequences)
- **좋은 점**: 공통 접근성 기반 위에 기간/시간 업무 규칙을 일관되게 표현한다.
- **트레이드오프 / 위험**: 의존성과 날짜 세그먼트 테스트 비용이 추가된다. 사용자 로컬 시간대로 변환하거나 종료를 자동 축소하지 않도록 회귀로 확인한다.
- **되돌리는 법 (rollback)**: 이 PR의 UI/의존성 변경을 되돌린다. DB와 API 변경이 없어 데이터 변환은 필요 없다.
