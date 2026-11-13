# 검증 기록

계획 변경 #20의 독립 문서 검토 대상이다. 아직 현재 변경본의 판정은 없으며 앱 구현·실제 제공자 검증은 수행하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## 2026-11-13 D03a 상세 구현 계획

D02a main422dd9f를 기준으로 상세 구현 계약·시험 매트릭스·Proposed ADR-0002를 작성했다. Architect의 읽기 전용 조언을 참고했지만 별도 계획 승인으로 사용하지 않는다. 공통 reject에도 기한을 강제하자는 조언은 T09 Accepted ADR와 requirements112의 명시적 재조율 정책에 반하므로 채택하지 않았다. 대신 만료 DM의 status 경로와 웹 재조율 링크를 명시했다. 불필요한 알림 모듈 대규모 이동도 제외했다.

Fresh plan verifier R1 판정 전에는 앱 구현을 시작하지 않는다. 실제 DM/HTTPS 시험은 D03b다.

## 2026-11-13 상세 계획 R1 PASS와 구현 착수

새 verifier가 [상세 계약 검증](findings/contract-verification-r1.md)을 PASS로 판정했다. 전달 완료 시 consent·confirmation·generation을 함께 확인하고, 저장된 component_mode를 입구/worker에서 유지하며, preference→outbox→binding 잠금 순서를 구현 체크포인트로 남겼다. ADR-0002 상태만 Accepted로 전환했다. 알림 전달·응답 처리·통합 시험을 독립 파일 소유권으로 배정하고 실제 제공자 호출 없이 D03a를 진행한다.
