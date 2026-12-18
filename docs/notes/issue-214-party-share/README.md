# 모집 링크 공유 미리보기

- **상태**: 리뷰
- **갱신일**: 2026-12-18
- **대상 레포**: assemble
- **브랜치**: `feature/issue-214-poster-speed`
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#214](https://github.com/mskwon1/assemble/issues/214)

## 한 줄 요약

공유한 모집 링크에 게임 표지, 서버 프로필, 상태와 인원을 표시하고 자유 모집에만 일정을 표시한다.

## 문서

[요구사항](PRD.md) · [결정](ADR-0001-party-share.md) · [설계](TDD.md) · [태스크](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

동일한 모집 주소에서 비회원에게 기존 인증 카드를 렌더링한다. 공개 필드만 별도 조회한다.

## 진행 / 다음 할 일

[PR #215](https://github.com/mskwon1/assemble/pull/215) 운영 반영 후 샘플의 HTML과 실제 이미지를 확인했다. 첫 이미지 생성 지연을 줄이고 다시 측정한다.
