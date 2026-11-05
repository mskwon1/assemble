# 재모집·확정 빈자리 충원 화면 계약

2026-11-05 독립 문서 PASS 뒤 main `1dfd7a5`의 T09/T10a 병합 소스와 대조한 구현 계약이다. 상세는 finalSchedule {proposalId,startsAt,endsAt}, canReopen, canAcceptFinalTime을 사용한다.

- 기존 모집 상세/AppShell/PartyStatusPair/ConfirmAction을 확장한다. 닫힌 모집에 빈자리가 있으면 방장에게 “빈자리 모집 열기”를 표시한다. 미참가자와 참가자에게는 현재 모집 open/closed와 정확한 일정 상태를 구분한다.
- 확정 전 재오픈 확인은 “모집을 다시 열고 이전 시간 요청을 닫아요. 모집이 마감되면 전원이 가능한 시간을 다시 제출해야 해요”를 표시한다. 기존 입력은 초안으로 남고 재오픈만으로 DM 요청을 보내지 않는다.
- 확정 후 재오픈 확인은 유지될 날짜·요일·시작/종료·플레이 시간을 보여 준다. “이미 확정한 시간은 유지되고 새 참가자만 이 시간에 동의해요”를 표시한다. 방장의 수동 재마감과 정원 자동 마감도 기존 시간을 유지한다.
- 활성 초대 미참가자는 final/open 상세에서 같은 ScheduleSummary로 정확한 KST 시각을 보고 “이 시간에 동의하고 참가”를 선택한다. 확인 dialog에도 같은 시각과 모집 인원을 표시한다. 사용자에게 보여 준 proposalId를 명령에 바인딩하고 실패 후 새 proposalId로 자동 치환해 재시도하지 않는다.
- 시간 변경·마지막 자리 선점·취소·권한 변경 오류는 참가 완료처럼 보이지 않는다. 최신 상태를 읽어 새 시간과 상태를 확인할 수 있게 한다. 네트워크 실패는 dialog와 선택을 유지하고 동일 payload/command ID로 재시도한다. pending·hydration 전에는 관련 변경 행동 전체를 잠근다.
- 기존 참가자에게는 final 충원 동의 버튼을 보이지 않는다. 참가 취소와 방장 알림은 유지한다. 화면은 탈퇴 후 자동으로 모집이 열린다고 안내하지 않는다.
- actual PG/session/Server Functions로 prefinal 재오픈→참가→재마감→새 24h 회차와 draft-only 상태, final 재오픈→정확한 시간 확인→신규 참가/동의→정원 마감을 시험한다. 기존 시간·동의·캘린더 유지와 신규 알림 대상은 DB로 대조한다.
- 서로 다른 두 브라우저의 마지막 자리 경합, 오래된 상세의 현재 proposal 불일치, 새 참여와 옛 participation 분리, 실패 재시도와 중복 클릭을 시험한다. 실제 제품 성공 응답을 mock하지 않는다.
- SSR 직접 접근·새로고침·client navigation, UTC/미국 브라우저의 같은 KST 표시, 360px 가로 넘침·키보드 dialog 진입/취소/포커스 복귀와 주요 상태 문구를 확인한다. public bundle에 DB/Node 모듈이 포함되지 않아야 한다.
