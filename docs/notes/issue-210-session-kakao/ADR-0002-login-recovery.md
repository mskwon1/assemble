# ADR-0002 Discord 인증 이후 가입과 복귀

상태: Accepted

## 맥락 (Context)

Discord 인증을 마친 미가입자가 모집 보기에서 로그인만 반복한다. 기존 302 응답에서는 원인을 확인할 수 없었다.

## 결정 (Decision)

서버에서 확인한 거절만 고정된 코드로 전달한다. 가입은 사용자 선택과 대상 서버의 Discord 회원 검증을 거친다. 모집 주소나 쿼리의 오류 표시는 권한 증명이 될 수 없다.

## 고려한 대안 (Alternatives)

모든 거절에서 로그인 재시도를 권하면 가입이 필요한 상황을 해결하지 못한다. 기존 초대 링크를 모집에 노출하면 회수와 대상 바인딩이 무력화될 수 있다.

## 근거 · 증거 (Rationale & Evidence)

`src/modules/identity/auth.ts`의 validateUserInfo가 사용자 생성을 막는다. 설치된 Better Auth 1.7.16의 validate-user-info와 callback 구현에서 반환한 오류 코드와 예외의 전달 경로가 다르다. [설계 4·8절](TDD.md)을 따른다.

## 결과 (Consequences)

회원 자격과 참가 자격은 별도로 검사한다. 새 권한을 오류 쿼리로 부여하지 않는다. 이전 웹 배포로 되돌려도 정상적으로 가입을 마친 회원과 유효한 세션은 유지한다.
