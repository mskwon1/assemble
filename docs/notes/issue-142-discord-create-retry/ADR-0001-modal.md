# ADR-0001 — 비공개 수정 모달과 기간 자동완성

상태: Accepted

## 맥락 (Context)

기존 Steam 자동완성 ID는 Discord 기록 재호출에서 빠질 수 있다.

## 결정 (Decision)

버튼과 모달의 서버 측 액션 바인딩에 입력을 보관한다. 모집기간은 한 자동완성 문자열에서 KST 주·월·미정으로 해석한다.

## 고려한 대안 (Alternatives)

웹으로 이동하거나 명령을 다시 실행하면 Discord 흐름에서 벗어나거나 재입력이 발생한다.

## 근거 · 증거 (Rationale & Evidence)

기존 수신기에는 공개키 검증, 회원별 바인딩, 작업 단위 잠금과 비공개 응답 갱신이 있다. [Discord 상호작용](https://docs.discord.com/developers/interactions/receiving-and-responding)

## 결과 (Consequences)

재시도 유효시간은 15분이며 구 명령 수신을 유지한 채 서버를 먼저 배포하고 명령 등록을 전환한다.
