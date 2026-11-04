# issue-6-notification-worker — 저장형 DM 발송 작업자

- **상태**: 완료
- **갱신일**: 2026-11-05
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-6-notification-worker` (base `main`) · **커밋**: [ab4e2f5](https://github.com/mskwon1/game-schedule-arrange/commit/ab4e2f5d3c38c650039d2857e7fe8e0ebb3f90c2) · **PR**: [#31](https://github.com/mskwon1/game-schedule-arrange/pull/31)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

업무 변경과 함께 저장된 알림을 재시작 후에도 안전하게 처리한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T06 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [API-RESEARCH.md](API-RESEARCH.md) | Discord nonce·호출 제한·오류 코드의 공식 근거 |
| [ADR-0002-delivery-boundaries.md](ADR-0002-delivery-boundaries.md) | 과거 연결 세대 계약 (Superseded; 전달 원칙은 ADR-0003에서 유지) |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 업무 변경과 알림 예약을 한 트랜잭션으로 저장한다 |

## 핵심 결정 (요약)

- **ADR-0003** — 단일 신원과 수신 동의 세대로 전환하며 이전 전달 원칙을 유지한다. T06은 공통 runner를 시험용 handler로 검증하고 실제 kind는 첫 사용 이슈에서 등록한다. 현재 수신자는 발송 직전에 해석하고 T04 직접 확인 DM도 제공자 제어를 공유한다.

- **ADR-0001** — DB outbox와 별도 작업자로 알림을 보존한다. 발송 유효성은 사건 종류별로 검사하고 HTTP는 DB 트랜잭션 밖에서 수행한다.

## 진행 / 다음 할 일

- [GitHub #6](https://github.com/mskwon1/game-schedule-arrange/issues/6) · T06 · 선행 이슈 #1, #4, #5.
- 이전 계약의 문서 검토는 PASS였다. 현재 전환 검토 결과는 #20 VERIFICATION을 따른다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- 로컬 수용기준은 독립 verifier 1라운드 PASS와 코드 리뷰 APPROVE를 받았다. 전체 PostgreSQL/단위 75개·브라우저 25개, 빌드·프로덕션 시작·CLI·종료를 확인했다. 정확한 head의 CI를 통과해 PR #31로 main에 병합했다. T07에서 제품 알림 종류를 연결한다. 실제 제공자 검증은 관련 작업의 b 단계에 남긴다.
- T04a, 인증 복귀 수정과 T05a PR #30은 main에 반영됐다. 저장형 알림·공유 제공자 제어·독립 worker loop를 별도 작업 공간에서 구현하고 검증했다. 공개 전 main 위로 이력을 정리해 트리 동일성을 확인했다. 기존 원본의 미커밋 작업과 실제 localhost 로그인 서버는 보존한다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.

- [ADR-0003-delivery-consent-generation.md](ADR-0003-delivery-consent-generation.md) — 단일 신원 전환 후 현재 동의 세대와 worker 유효성.

- [계획 변경 #20](../issue-20-discord-first-plan/README.md)과 [표면별 계약](../../surfaces.md)을 따른다. 이 기능의 웹 UI는 해당 작업에서 완성하고 W01에서 전체 흐름을 종합 검증한다. Discord adapter는 공통 업무 명령을 사용한다.

- 구현 근거: [서버·작업자](findings/notification-implementation.md), [실패 안내 화면](findings/notification-ui.md), [회귀와 실제 HTTP 통합 범위](findings/notification-regressions.md).
