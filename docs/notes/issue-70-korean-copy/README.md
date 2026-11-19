# issue-70-korean-copy — 웹과 Discord의 한국어 문구

- **상태**: 완료
- **갱신일**: 2026-11-19
- **대상 레포**: game-schedule-arrange (개인 github.com)
- **브랜치**: `feature/issue-70-korean-copy` · **커밋**: 구현 `29f845d`, main `af1afdb` · **PR**: [#71](https://github.com/mskwon1/game-schedule-arrange/pull/71)
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#70](https://github.com/mskwon1/game-schedule-arrange/issues/70)

## 한 줄 요약
웹과 Discord에서 겹치는 안내를 덜고 다음 행동을 쉽게 알아볼 수 있도록 문구를 다듬는다.

## 문서
[PRD](PRD.md) · [ADR](ADR-0001-local-copy-review.md) · [TDD](TDD.md) · [TASKS](TASKS.md)

## 핵심 결정 (요약)
중복 여부는 화면에서 판단한다. 실패 이유, 제약, 시한과 확인 결과는 보존한다.

## 진행 / 다음 할 일
PR #71을 main에 병합했다. 서버 테스트 445개, Chromium 테스트 142개와 GitHub CI가 통과했다. 실제 Discord 전송은 중단 상태다. [문구 전후와 독립 검토 기록](VERIFICATION.md)
