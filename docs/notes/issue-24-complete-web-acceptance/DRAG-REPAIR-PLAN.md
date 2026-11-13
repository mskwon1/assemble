# W01 드래그 실패 원인 확인과 보완 — 사용자 재개 요청

이전 두 검증 FAIL은 그대로 보존한다. 이번 수정 주기는 실패한 `availability-calendar.spec.ts`의 드래그 이동 후 저장 구간 검증을 해결하고, 보존한 W01 변경을 전체 기준으로 다시 검증하는 범위다.

1. 동일 브라우저·fixture·DB 조건으로 main 기준과 W01 수정안을 각각 실행한다. 지정한 테스트 DB/3100을 순서대로 사용하고 JSON/log를 남긴다.
2. 실제 이벤트/시간 칸과 pointer 좌표·스크롤·header geometry·이벤트 callback·저장 결과 중 실패를 구분할 최소 근거를 관찰한다. 과거 CI 성공이나 한 번의 retry 성공만으로 원인을 단정하지 않는다.
3. 원인이 시험 입력이면 실제 사용자가 볼 수 있는 시간 칸/이벤트와 그 readiness를 기준으로 gesture를 보완한다. 앱 원인이면 첫 잘못된 상태/변환/저장 경계만 수정한다. 기존 정확한 저장 구간·이동·resize assertion은 유지한다. timeout/retry 확대와 성공 assertion 삭제는 허용하지 않는다.
4. 변경된 동작을 반복 대상 실행으로 확인하고 기존 전체 backend/E2E·타입·lint·build·production·design 검사를 수행한다. 새 결과는 실행한 소스 버전과 묶어 보존한다.
5. 별도 verifier가 최종 소스의 W01 수용기준과 실패 회귀를 직접 검증한다. 통과한 변경만 개인 GitHub PR/CI/merge로 전달한다. 실제 provider·기기·배포 조건을 대신하지 않는다.

제품 요구/Accepted ADR/새 패키지는 변경하지 않는다. 진단 파일은 findings/drag-diagnosis-v2.md이며, main이 근거와 최종 수정 결정을 정본에 반영한다. 원인 판단이나 수정 범위가 이 계약을 벗어나면 구현 전에 보고한다.

## 진단 이후 보완 범위

동일 fixture 비교에서 전체 button에 적용한 44px 규칙이 드래그 실패를 유발했다. 내부 hit 계산의 정확한 원인은 미확정이다. 먼저 실제 DOM에서 toolbar와 event control을 구분하고, toolbar만 44px로 제한하는 가장 작은 수정이 이동/resize 저장과 네 화면폭 접근성을 함께 만족하는지 검증한다. 불가능하면 FullCalendar의 지원되는 component layout 설정을 검토한다. 별도 custom toolbar로 교체해야 하는 경우에는 추가 설계 근거를 먼저 검토한다. 기존 테스트의 DB 저장·이동·resize·44px assertion은 보존한다.

## 채택한 수정 후보와 확인 범위

툴바 전용 `headerToolbarClass`만 적용한 후보는 동일 드래그 시험에서 실패했다. FullCalendar의 실제 `height` prop을520→528로 바꾸고 툴바만44px로 제한한 후보는 드래그1/1·관련28/28을 재시도 없이 통과했다. 8px는 기존36px 툴바 버튼을44px로 늘린 차이다. 전체 높이를 함께 늘려 기존 time-grid 영역을 유지한다. CSS 사후 높이 덮어쓰기와 다르게 component가 실제 크기를 계산한다. 정확한 라이브러리 내부 hit 계산 원인까지 입증한 것으로 확대하지 않는다. 전체 회귀·독립 검증은 별도로 수행한다.
