# ADR-0001: Discord 단일 신원과 완성형 웹을 함께 제공한다

- **상태**: Accepted
- **날짜**: 2026-11-04
- **작업**: issue-20-discord-first-plan · 브랜치 `docs/discord-first-plan`
- **관련**: [계획 변경 #20](https://github.com/mskwon1/game-schedule-arrange/issues/20)

## 맥락 (Context)

사용자는 Kakao를 제거하고 Discord 중심의 간단한 명령을 원하며, 웹도 모든 기능을 갖춘 완성도 있는 서비스여야 한다고 명시했다.

## 결정 (Decision)

Discord OAuth identify로 신원을 통일한다. 웹은 모든 약속·관리 흐름의 완결된 클라이언트다. Discord는 한 친구 서버/허용 채널의 슬래시 명령과 본인 전용 응답, 수신자에게 보낸 제안 DM 버튼을 추가한다. 공용 채널 자동 게시와 일반 채팅 읽기는 제외한다. 웹·Discord는 동일한 업무 명령과 DB 상태를 사용한다.

## 고려한 대안 (Alternatives)

1. **Kakao와 Discord 연결 유지** — 기존 코드를 보존하기 쉽지만 사용자 요청과 가입 단순화에 맞지 않는다.
2. **봇만 구현하고 웹은 시간표로 축소** — 사용자의 완성형 웹 요구를 충족하지 않는다.
3. **모집 공고를 채널에 자동 게시** — 서비스 비회원에게 내용이 보일 수 있고 채널 ACL·공개 메시지 갱신 범위가 늘어난다. 초기 명령 응답은 본인 전용으로 제한한다.

## 근거 · 증거 (Rationale & Evidence)

- 사용자 확정: Discord 중심 전환 승인, 웹 완성도 요구, 이번 범위는 계획 조정.
- [공식 API/SDK 근거](API-RESEARCH.md), [웹·Discord 기능 계약](../../surfaces.md).
- 독립 architect `discord_plan_advice`는 본인 전용 응답, 앱 회원 권한, 별도 DM 수신자 바인딩과 저장형 interaction 처리의 경계를 권고했다.

## 결과 (Consequences)

- **좋은 점**: 두 계정 연결을 제거하고 어디서 행동해도 일관된 결과를 얻는다.
- **트레이드오프 / 위험**: Discord 빠른 행동의 별도 입력·응답·실연동 시험이 추가된다. DM 성공과 웹 사용성을 각각 검증해야 한다.
- **되돌리는 법 (rollback)**: 명령 등록과 DM 버튼을 중단해도 웹 전체 흐름은 유지한다. 인증 방식을 되돌릴 때는 새 ADR과 명시적 계정 이전을 사용하며 과거 회원을 이메일로 자동 병합하지 않는다.
