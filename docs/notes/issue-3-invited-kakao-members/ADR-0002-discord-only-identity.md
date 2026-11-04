# ADR-0002: Discord 단일 신원으로 초대 회원을 인증한다

- **상태**: Accepted
- **날짜**: 2026-11-04
- **작업**: issue-3-invited-kakao-members · 브랜치 `docs/discord-first-plan`
- **관련**: [계획 변경 #20](https://github.com/mskwon1/game-schedule-arrange/issues/20)

## 맥락 (Context)

Kakao 기반 T03a는 PR #19로 병합됐지만 사용자가 Discord 단일 로그인으로 방향을 바꿨다. 실제 Kakao b 검증은 아직 없었다.

## 결정 (Decision)

Discord identify-only OAuth와 provider/account ID를 유일한 신원 기준으로 사용한다. 초대 소비·active member·명시적 초기 관리자·서버 세션 검증은 유지한다. 다른 계정 연결과 이메일 인증/복구는 닫는다. 기존 Kakao 자료는 history와 기존 PR로 보존한다. 새 Discord 기준은 별도 검증하며 과거 PASS로 대체하지 않는다.

## 고려한 대안 (Alternatives)

1. **두 제공자를 계속 지원** — 유지/이전 경로가 늘고 사용자 요청과 맞지 않는다.
2. **이메일/닉네임으로 자동 이전** — 소유권 증거가 아니므로 기각한다.
3. **기존 DB를 일괄 삭제** — 실사용자 존재 여부를 확인하지 않은 파괴적 전환이므로 기각한다.

## 근거 · 증거 (Rationale & Evidence)

- [사용자 결정과 공식 근거](../issue-20-discord-first-plan/API-RESEARCH.md).
- [과거 PR #19](https://github.com/mskwon1/game-schedule-arrange/pull/19), history/의 변경 전 계약.

## 결과 (Consequences)

- **좋은 점**: 로그인과 알림 대상이 같은 신원이라 연결 절차가 사라진다.
- **트레이드오프 / 위험**: 스키마와 인증 시험을 전환해야 한다. 기존 실사용자가 있으면 명시적인 ID 대응 확인이 필요하다.
- **되돌리는 법 (rollback)**: 새 로그인을 닫고 기존 계정/초대 데이터를 보존한다. 과거 로그인 정책 복원은 새 ADR과 검증된 이전 절차로 수행한다.
