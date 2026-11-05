# 웹 구현 발견

## 2026-11-05

- 상세 화면의 기존 `ConfirmAction`은 네트워크 오류 또는 업무 거절 뒤에도 dialog를 닫았다. action이 `false`를 반환하면 dialog를 유지하도록 확장했고, 기존 action의 `void` 반환은 기존처럼 닫힌다.
- 확정 일정은 `Asia/Seoul` formatter로 날짜·요일·시작/종료와 공고의 플레이 시간을 함께 표시한다. 미참가자에게는 상세의 일정 요약과 전용 수락 action만 보이며, participant-only proposal 경로 링크는 표시하지 않는다.
- API wrapper와 DTO는 백엔드 lane의 `reopenRecruitmentEvent`, `acceptRecruitmentFinalTime`, `canReopen`, `canAcceptFinalTime`, `finalSchedule` 계약을 사용한다. 정적 typecheck와 lint는 통과했고, DB lease가 해제된 뒤 실제 E2E를 실행해야 한다.

## 360px 시각 보정

- 실제 360px 캡처에서 공용 일정 요약의 두 열과 dialog action의 가로 배치가 읽기 어렵게 줄바꿈되는 것을 확인했다. 480px 이하에서만 일정 요약을 한 열, dialog action을 한 열로 전환했다. 각 action은 기존 touch-min 높이를 유지하고 “돌아가기”는 한 줄로 유지한다. 넓은 화면의 두 열 요약과 가로 action 배치는 변경하지 않았다.
- 이 수정은 CSS 범위 변경이다. 캡처는 hydration 전 상태였으므로 버튼 활성화의 증거로 사용하지 않았고, DB·브라우저 검증은 다른 lane의 현재 실행 범위다.
