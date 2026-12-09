# issue-117-serverless — Lambda와 Supabase 배포 기반

- **상태**: 리뷰
- **갱신일**: 2026-12-09
- **대상 레포**: game-schedule-arrange (개인 github.com)
- **브랜치**: `feature/issue-117-serverless` · **커밋**: `eca5232` · **PR**: [#118](https://github.com/mskwon1/assemble/pull/118)
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [배포 기반 #117](https://github.com/mskwon1/assemble/issues/117)

## 한 줄 요약

Discord 최종 응답의 대기 기준을 300ms로 줄이고 1분 주기로 작업을 복구한다.

## 문서

[PRD](PRD.md) · [기본 결정](ADR-0001-serverless.md) · [응답·배포 경계](ADR-0002-rollout.md) · [TDD](TDD.md) · [태스크](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

서울 Lambda와 Supabase PostgreSQL을 사용한다. 웹 서비스와 Discord 앱·봇의 표시 이름은 **하면하지**다. AWS 리소스 접두사와 Supabase 프로젝트 이름에는 `hamyeonhaji`를 쓴다. 로컬 DB와 기존 상시 워커로도 개발할 수 있다.

## 진행 / 다음 할 일

12월 9일 [최종 응답 대기 조정](ADR-0004-discord-response-delay.md)을 [PR #208](https://github.com/mskwon1/assemble/pull/208)에서 검증한다. 배포 후 실제 명령별 대기와 초기 404 발생 여부는 Worker 로그에서 확인한다.

[첫 배포 검증](FIRST-RELEASE.md)에서 운영 도메인, Discord 로그인과 목록 명령, 예약 작업 가동을 확인했다. [배포 절차](../../../infra/aws/README.md)로 후속 릴리스를 적용하고 유휴 후 지연·예약 알림·첫 주 비용을 확인한다.
