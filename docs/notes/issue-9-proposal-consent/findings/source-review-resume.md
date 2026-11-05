# T09 재개 구현의 독립 소스 검토

2026-11-05, 검토자 `t09_source_review` (`code-reviewer`), 기준 main `de1c488` 이후 작성 중인 소스 18개. 읽기 전용 검토이며 DB·브라우저·앱·제공자 시험은 실행하지 않았다.

## 1차 판정: REQUEST CHANGES

- MEDIUM: `getProposal`의 event/member/roster 조회가 하나의 repeatable-read snapshot이 아니어서 경합 중 상태와 인원이 다른 시점에서 합쳐질 수 있다. 기존 availability snapshot 패턴과 event에 제한된 proposal join을 적용하고 검증한다.
- MEDIUM: proposal/deadline의 `Date.parse` 기반 입력이 2월 30일 같은 잘못된 달력 값을 정규화해 허용할 수 있다. 기존 strict ISO 파서의 형식·날짜·offset 검증을 공유하고 직접 호출 회귀를 추가한다.
- 검토 도중 해결된 HIGH: 전체 취소 뒤 보존된 current proposal 포인터를 current 화면으로 잘못 해석했다. event/proposal 상태 조합을 검사해 terminal DTO를 반환하고 웹은 취소 이유·공고 복귀만 표시하도록 수정됐다. pending/final 취소의 실행 검증은 별도 시험에서 확인한다.

## 근거와 남은 확인

mutations의 event lock·공통 finalizer 연결·outbox-only enqueue·현재 참여자 검사·재시도 command ID 구조는 계약과 맞는 것으로 검토됐다. 신규 통합·E2E 시험은 작성 중이며 이 검토가 실행 PASS를 뜻하지 않는다. 두 미해결 사항은 backend 담당에게 전달했고 수정 뒤 소스 재검토와 별도 verifier의 실제 게이트를 수행한다.

## 수정 후 재검토: APPROVE (source-only)

같은 검토자가 수정본을 읽어 세 지적의 해결을 확인했다. `getProposal`은 read-only repeatable-read transaction에서 event에 속한 proposal을 조회한다. 제안과 기한 입력은 기존 strict offset ISO parser를 공유한다. 취소된 event의 proposal은 terminal DTO로 반환하고 응답 UI를 숨긴다. 새 소스 결함은 발견하지 않았다.

이 판정은 실행 게이트의 대체가 아니다. 별도 acceptance 담당이 실제 PostgreSQL 19개 파일/132개 시험을 통과했고, 최종 독립 verifier가 웹과 배포 빌드를 포함한 수용기준을 확인한다.
