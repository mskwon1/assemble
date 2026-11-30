# ADR-0001 — 계정 지정 초대와 원본 갱신

상태: Accepted · 2026-11-30
## 맥락 (Context)
앱은 Discord ID로 가입하며 현재 개발 봇은 지정 서버 검색에 성공했다. 전체 목록 API는 403이었다.
## 결정 (Decision)
지정 서버의 검색·개별 조회를 사용한다. 앱 가입 초대를 서버와 대상 Discord ID 및 모집에 묶고 OAuth에서 검증한다. 수신 동의가 없는 친구에게는 방장이 직접 전달하는 링크를 제공한다. 일반 DM은 봇 권한으로 수정하고 임시 메시지는 서명된 새 버튼 상호작용으로 수정한다.
## 고려한 대안 (Alternatives)
전체 멤버 주기적 복제는 필요 권한과 개인정보 저장을 늘린다. 모든 멤버에게 봇 DM을 보내면 수신 동의를 반영할 수 없다.
## 근거 · 증거 (Rationale & Evidence)
[서버 멤버 검색](https://docs.discord.com/developers/resources/guild#search-guild-members) · [정책](https://discord.com/developers/docs/policies-and-agreements/developer-policy) · [상호작용 응답](https://docs.discord.com/developers/interactions/receiving-and-responding#interaction-response-object-interaction-callback-type)
## 결과 (Consequences)
앱 가입, 모집 초대, 실제 참가를 구분한다. 오래된 개인 카드는 다시 누른 시점에 최신 상태를 읽는다.
