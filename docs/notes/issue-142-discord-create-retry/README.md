# issue-142-discord-create-retry — Discord 모집 입력 복구

- **상태**: 구현중
- **갱신일**: 2026-12-02
- **대상 레포**: assemble (개인 github.com)
- **브랜치**: `feature/issue-142-discord-create-retry` · **커밋**: — · **PR**: —
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#142](https://github.com/mskwon1/assemble/issues/142)

## 한 줄 요약

Discord 모집 입력을 보존해 수정하고 한 칸에서 모집 기간을 선택한다.

## 문서

[PRD](PRD.md) · [ADR](ADR-0001-modal.md) · [TDD](TDD.md) · [태스크](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

서버 측 초안과 한국 시간 기준 기간 자동완성을 사용한다.

## 진행 / 다음 할 일

설계 검토와 로컬 구현·회귀를 마쳤다. 운영 명령 등록과 Discord 클라이언트 실측을 진행한다.
