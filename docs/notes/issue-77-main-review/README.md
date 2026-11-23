# issue-77-main-review — main 코드 리뷰

- **상태**: 리뷰
- **갱신일**: 2026-11-23
- **대상 레포**: game-schedule-arrange (개인 github.com)
- **브랜치**: `fix/issue-77-main-review` · **커밋**: — · **PR**: —
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#77](https://github.com/mskwon1/game-schedule-arrange/issues/77)

## 한 줄 요약

Discord 워커가 처리할 작업만 선점하고 배포 빌드에서 회원의 화면 이동과 변경 요청을 검증한다.

## 문서

[PRD](PRD.md) · [ADR](ADR-0001-worker-leases.md) · [TDD](TDD.md) · [TASKS](TASKS.md) · [검증 기록](VERIFICATION.md)

## 핵심 결정 (요약)

단건 선점과 Nitro 브라우저 검사를 도입한다. Steam 목록 응답 대기를 제한하고, 폴링 실패는 루프 이름과 안전한 분류로 기록한다.

## 진행 / 다음 할 일

서버 테스트 451개와 빌드된 Nitro의 회원 이동·쓰기 검사를 통과했다. 전체 브라우저 회귀와 병합 결과는 검증 기록에 남긴다.
