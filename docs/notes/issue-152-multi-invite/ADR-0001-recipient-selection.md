# ADR-0001 — 수신자별 초대 호출

상태: Accepted

## 맥락 (Context)
친구는 회원 ID로 DM을 요청하고 서버 검색은 Discord ID로 DM 또는 가입 링크를 결정한다.
## 결정 (Decision)
웹에서 Discord 계정 ID로 중복을 제거하고 수신자별 명령 ID를 부여한다. 선택한 순서대로 기존 명령을 호출한다.
## 고려한 대안 (Alternatives)
일괄 트랜잭션은 한 명의 권한 변경으로 다른 사람의 초대를 막으며 Discord 조회가 길어질 수 있다.
## 근거 · 증거 (Rationale & Evidence)
[기존 초대](../../../src/modules/events/invitations.server.ts)와 길드 초대는 수신자별 권한 및 중복을 검증한다.
## 결과 (Consequences)
부분 성공을 화면에서 보여주고 재시도 때 완료한 수신자는 건너뛴다. 스키마 변경은 없다.
