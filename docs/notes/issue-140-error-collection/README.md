# issue-140-error-collection — 운영 오류 수집

- **상태**: 운영
- **갱신일**: 2026-12-02
- **대상 레포**: assemble (개인 github.com)
- **브랜치**: `feature/issue-140-error-collection` · **커밋**: `08b4ade` · **PR**: [#141](https://github.com/mskwon1/assemble/pull/141)
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#140](https://github.com/mskwon1/assemble/issues/140)

## 한 줄 요약

어셈블 API·Discord 작업·브라우저의 실패 원인을 Grafana에서 확인한다.

## 문서

[PRD](PRD.md) · [ADR](ADR-0001-telemetry.md) · [TDD](TDD.md) · [태스크](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

AWS 로그는 7일간 보존하고 브라우저에서 허용한 예외 필드만 Faro로 보낸다.

## 진행 / 다음 할 일

API·Discord·브라우저 오류 수집을 운영에 적용했다. 두 운영 경보를 운영자 이메일에 연결했고 테스트 메일의 받은편지함 도착을 확인했다.
