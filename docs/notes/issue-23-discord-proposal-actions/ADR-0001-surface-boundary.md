# ADR-0001: Discord 잠정 일정 동의·거절 버튼의 책임을 분리한다

- **상태**: Accepted
- **날짜**: 2026-11-04
- **작업**: issue-23-discord-proposal-actions · 브랜치 `docs/discord-first-plan`
- **관련**: [계획 변경 #20](https://github.com/mskwon1/game-schedule-arrange/issues/20)

## 맥락 (Context)

Discord 중심으로 전환하면서 웹의 완결성과 서비스 회원 권한·업무 상태를 유지해야 한다.

## 결정 (Decision)

T09 제안 사건 → T06 개인 DM + action binding → 서명된 클릭 → 수신자/현재 제안 검사 → 동일 answerProposal 명령 → 웹·응답 결과. D01의 저장형 inbox와 같은 업무 명령을 사용한다.

## 고려한 대안 (Alternatives)

1. **화면/명령마다 업무 규칙 복제** — 정원·전원 동의·과거 응답 검사에 차이가 생기므로 공통 명령을 사용한다.
2. **정적 화면이나 제공자 대역만으로 완료** — 실제 상호작용 또는 실연동을 입증하지 못하므로 기준별 검증을 분리한다.

## 근거 · 증거 (Rationale & Evidence)

- 사용자 확정과 [표면별 계약](../../surfaces.md).
- [공식 API 근거](../issue-20-discord-first-plan/API-RESEARCH.md).
- 기존 앱의 업무 규칙은 [요구사항](../../requirements.md)을 따른다.

## 결과 (Consequences)

- **좋은 점**: 웹과 Discord의 결과와 검증 책임이 일치한다.
- **트레이드오프 / 위험**: 별도 진입점/실패 경계 시험이 필요하다.
- **되돌리는 법 (rollback)**: 해당 PR을 후속 revert PR로 되돌린다. Discord 명령/버튼만 비활성화해도 웹 업무 기능을 유지하고, 저장된 작업/결과를 일괄 성공 처리하거나 삭제하지 않는다.
