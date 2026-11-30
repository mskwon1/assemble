# issue-117-serverless — Lambda와 Supabase 배포 기반

- **상태**: 리뷰
- **갱신일**: 2026-11-30
- **대상 레포**: game-schedule-arrange (개인 github.com)
- **브랜치**: `feature/issue-117-serverless` · **커밋**: `eca5232` · **PR**: [#118](https://github.com/mskwon1/game-schedule-arrange/pull/118)
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [배포 기반 #117](https://github.com/mskwon1/game-schedule-arrange/issues/117)

## 한 줄 요약

웹과 Discord 작업을 AWS Lambda에서 실행하고 1분 주기로 예약 작업을 복구한다.

## 문서

[PRD](PRD.md) · [기본 결정](ADR-0001-serverless.md) · [응답·배포 경계](ADR-0002-rollout.md) · [TDD](TDD.md) · [태스크](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

서울 Lambda와 Supabase PostgreSQL을 사용한다. 웹 서비스와 Discord 앱·봇의 표시 이름은 **하면하지**다. AWS 리소스 접두사와 Supabase 프로젝트 이름에는 `hamyeonhaji`를 쓴다. 로컬 DB와 기존 상시 워커로도 개발할 수 있다.

## 진행 / 다음 할 일

[첫 배포 도메인 결정](ADR-0003-site-domain.md)과 [배포 절차](../../../infra/aws/README.md)를 따라 공개 HTTPS, 실제 Discord 응답·취소 알림·비용을 확인한다.
