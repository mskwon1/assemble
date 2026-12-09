# issue-140-error-collection — 운영 오류 수집

- **상태**: 리뷰
- **갱신일**: 2026-12-10
- **대상 레포**: assemble (개인 github.com)
- **브랜치**: `feature/issue-140-error-causes` · **커밋**: — · **PR**: —
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#140](https://github.com/mskwon1/assemble/issues/140)

## 한 줄 요약

모집 참가 거절, 서버 예외, Steam 작업 실패와 Discord 403의 원인을 구분한다.

## 문서

[PRD](PRD.md) · [ADR](ADR-0001-telemetry.md) · [TDD](TDD.md) · [태스크](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

AWS 로그는 7일간 보존하고 브라우저에서 허용한 예외 필드만 Faro로 보낸다.

## 진행 / 다음 할 일

API·Discord·브라우저 오류 수집을 운영에 적용했다. 두 운영 경보를 운영자 이메일에 연결했고 테스트 메일의 받은편지함 도착을 확인했다.

기존 [#141](https://github.com/mskwon1/assemble/pull/141) 이후 점검에서 분류가 부족했던 네 경로를 보완했다. [운영 조회 방법](../../../infra/observability/README.md)에 따라 다음 발생 시 원인을 확인한다.
