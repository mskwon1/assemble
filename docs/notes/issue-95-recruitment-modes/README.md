# issue-95-recruitment-modes — 모집 방식

- **상태**: 완료
- **갱신일**: 2026-11-30
- **대상 레포**: game-schedule-arrange (개인 github.com)
- **브랜치**: `feature/issue-95-recruitment-modes` · **커밋**: `372cb06` · **PR**: [#105](https://github.com/mskwon1/game-schedule-arrange/pull/105)
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#95](https://github.com/mskwon1/game-schedule-arrange/issues/95)

## 한 줄 요약

모든 회원이 모집을 보고, 초대 모집에는 해당 모집에 초대된 계정만 참가한다.

## 문서

[PRD](PRD.md) · [ADR](ADR-0001-admission.md) · [TDD](TDD.md) · [TASKS](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

기존 모집과 기본 선택은 자유 모집이다. 모집 링크는 해당 계정의 참가 자격을 바꾸지 않는다.

## 진행 / 다음 할 일

웹·Discord 참가 규칙과 실연동 결함 9건, 독립 검증에서 추가 발견한 [취소 직후 이동 #106](https://github.com/mskwon1/game-schedule-arrange/issues/106)을 수정했다. 공개 HTTPS 두 계정 시험, 실제 예약 게시·교체·정리, 미가입 명령 안내, 독립 검토와 GitHub CI를 통과했다. PR #105가 main에 병합됐다. [이슈별 재검증·화면 증거](VERIFICATION.md)를 참고한다.
