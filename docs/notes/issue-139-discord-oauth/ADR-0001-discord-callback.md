# ADR-0001 Discord 코드 교환 보강

상태: Accepted

## 맥락 (Context)

현재 Better Auth 버전의 Discord 어댑터는 내부에서 제공하는 PKCE 검증값을 사용하지 않는다. Discord의 공식 [메타데이터](https://discord.com/.well-known/openid-configuration)는 S256과 인증 응답의 iss를 제공한다.

## 결정 (Decision)

Discord 어댑터의 인증 URL과 토큰 교환을 Better Auth의 공개 플러그인·OAuth 헬퍼로 보강한다. Discord의 계정 식별·프로필·갱신 구현, state 수명 및 초대 쿠키는 유지한다. 코드가 있는 콜백은 유일한 발급자 https://discord.com만 허용한다. HTTP 경로 정책에서 응답 헤더를 적용한다.

## 고려한 대안 (Alternatives)

별도 인증 라이브러리나 계정 키로 이전하면 기존 회원 및 초대의 호환성 검증 범위가 커진다.

## 근거 · 증거 (Rationale & Evidence)

[OAuth 보안 권고](https://www.rfc-editor.org/rfc/rfc9700.html), [issuer 응답 표준](https://www.rfc-editor.org/rfc/rfc9207.html).

## 결과 (Consequences)

DB 마이그레이션은 없다. 전환 중인 구버전 로그인은 필요시 새 로그인으로 재시도한다. 배포 실패 시 이전 웹 번들을 복구한다.
