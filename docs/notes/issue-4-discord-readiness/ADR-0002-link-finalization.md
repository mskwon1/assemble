# ADR-0002: Discord 연결은 인증 계정 기록 후 앱 트랜잭션으로 확정

- **상태**: Superseded by ADR-0003
- **날짜**: 2026-11-04
- **작업**: issue-4-discord-readiness · 브랜치 `feature/issue-4-discord-readiness`
- **관련**: [GitHub #4](https://github.com/mskwon1/game-schedule-arrange/issues/4), [TDD.md](TDD.md)

## 맥락 (Context)

Better Auth 1.7.16은 최초 연결에는 account create, 같은 계정의 재연결에는 account update를 사용한다. 인증 계정 기록과 앱의 Discord 수신 준비 상태는 자동으로 같은 트랜잭션에 포함되지 않는다. 중간 실패 뒤에도 재시도할 수 있어야 한다.

## 결정 (Decision)

OAuth 시도마다 활성 회원과 기존 로그인 세션에 묶인 새 link intent를 만든다. 새 시도는 이전 미완료 intent를 무효화한다. `/link-social` before hook은 `created → started`를 한 번만 허용하고 서버 OAuth context에 intent ID를 넣는다. callback validation은 원본 Discord ID를 한 번 기록하며 다른 ID로 덮지 않는다.

Discord account create/update의 after hook이 같은 멱등 확정 명령을 호출한다. 앱 트랜잭션에서 현재 회원·세션·intent·인증 계정 대응을 재검사하고 binding revision 갱신, 동의·수신 확인 초기화, intent 완료를 함께 커밋한다. 성공 시 같은 회원의 이전 Discord 인증 계정만 정리하며 Kakao 계정은 보존한다. 검증 단계나 OAuth 시작만으로 연결 완료나 ready를 만들지 않는다.

## 고려한 대안 (Alternatives)

1. **account create hook만 사용** — 같은 계정 재연결과 부분 실패 복구는 update 경로이므로 누락된다.
2. **validation에서 binding까지 갱신** — 이후 인증 계정 저장이 실패하면 앱 binding이 없는 인증 계정을 가리킬 수 있다.
3. **여러 OAuth 시도에서 하나의 intent 재사용** — 서로 다른 callback이 검증된 Discord ID를 덮을 수 있다. 새 시도마다 intent를 나눈다.

## 근거 · 증거 (Rationale & Evidence)

- 독립 architect `t04_link_boundary_advice`가 배포 소스의 create/update 분기, after hook 순서, 세션 검사와 최종 intent 상태안을 확인하고 CLEAR로 판단했다.
- 패키지 경로와 HTTP API 근거는 [API-RESEARCH.md](API-RESEARCH.md)에 기록한다. 실제 개인 앱과 DM 검증은 T04b로 남긴다.

## 결과 (Consequences)

- **좋은 점**: 최초 연결과 재연결이 같은 앱 규칙을 사용하고 실패 후 새 시도로 복구할 수 있다. 인증 계정만 남아도 앱 ready가 되지 않는다.
- **트레이드오프 / 위험**: 인증 테이블의 Discord 행 정리는 앱이 책임진다. user/provider/account 조건을 모두 제한하고 Kakao 보존을 시험한다. 실패한 OAuth 시도는 새 intent로 시작한다.
- **되돌리는 법 (rollback)**: Discord 연결을 닫고 기존 binding을 읽기 전용으로 둔다. 연결 시도 기록과 기존 계정을 일괄 삭제하지 않고, 대체 절차를 새 ADR로 정의한다.
