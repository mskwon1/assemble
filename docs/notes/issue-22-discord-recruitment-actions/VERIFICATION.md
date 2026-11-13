# 검증 기록

계획 변경 #20의 독립 문서 검토 대상이다. 아직 현재 변경본의 판정은 없으며 앱 구현·실제 제공자 검증은 수행하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## 2026-11-13 구체 구현 계약 R1 — FAIL

[독립 기록](findings/contract-verification-r1.md). handler source context, webhook message ID와 binding 활성화 transaction, 페이지 변경 후 이전 버튼 처리, 안전한 웹 origin 규칙을 보완한다. component의 type5 응답을 원 메시지 수정으로 간주한 부분은 공식 API로 다시 확인한 뒤 응답 모드를 명시한다. 실제 앱 구현은 아직 시작하지 않았으며 D01a 최종 검증·머지 후 진행한다.

## 구체 구현 계약 R2 — FAIL / 구현 보류

[독립 기록](findings/contract-verification-r2.md). R1의 context·메시지 ID·페이지 전이·origin은 보완했지만 DB purpose를 inbox/handler까지 전달하고 worker에서 다시 대조하는 필드·거절 규칙이 충분히 명시되지 않았다. 정식 검토 두 라운드 한도에 따라 D02a 구현을 시작하지 않는다. 다음에는 authoritative purpose/actionBindingId 전달, unknown/NULL 거절, duplicate/변조 검증을 포함해 계획을 다시 수립해야 한다. D01a와 W01 진행은 별개다.

## 후속 상태 기록

선행 D01a는 PR #46 / main `8d9b61a`로 병합됐다. 이는 D02 계약 R2의 purpose 전달 누락을 해소하지 않으므로 D02a 보류를 유지한다. 이번 문서 저장은 세 번째 계획 검증이나 구현 승인이 아니다.
