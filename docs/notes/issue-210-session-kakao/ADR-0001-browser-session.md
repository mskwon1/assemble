# ADR-0001 세션 갱신과 브라우저 선택

상태: Accepted

## 맥락 (Context)

기존 세션을 읽을 때 갱신을 막고 있다. 로그인·가입 의도와 Discord 인증 상태는 브라우저 쿠키로 연결된다.

## 결정 (Decision)

SDK가 DB 세션과 서명 쿠키를 함께 갱신한다. 카카오톡에서는 인증 시작 전 같은 출처의 검증된 화면만 외부로 연다. 한 번 시도한 뒤 버튼과 기존 로그인 수단을 유지한다.

## 고려한 대안 (Alternatives)

고정 만료는 정기 재인증이 필요하다. 매 요청 갱신은 쓰기가 늘어난다. 모든 링크의 일괄 이동은 이미 로그인한 사용자와 진행 중인 인증에 불리하다.

## 근거 · 증거 (Rationale & Evidence)

[Better Auth 세션 정책](https://better-auth.com/docs/concepts/session-management), [카카오 데브톡의 외부 이동 논의](https://devtalk.kakao.com/t/topic/131149). 후자는 호환성을 보장하지 않는다.

## 결과 (Consequences)

DB 변경은 없다. 이전 웹 버전으로 되돌리면 이미 발급된 30일 만료는 남는다. 즉시 해제가 필요하면 해당 세션을 폐기한다.
