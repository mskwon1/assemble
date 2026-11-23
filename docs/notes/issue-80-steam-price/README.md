# issue-80-steam-price — Steam 모집 가격

- **상태**: 완료
- **갱신일**: 2026-11-23
- **대상 레포**: game-schedule-arrange (개인 github.com)
- **브랜치**: `feature/issue-80-steam-price` · **커밋**: `947bdad` · **PR**: [#81](https://github.com/mskwon1/game-schedule-arrange/pull/81)
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#80](https://github.com/mskwon1/game-schedule-arrange/issues/80)

## 한 줄 요약

웹과 Discord 모집 정보에 Steam 한국 현재가를 표시하고 할인 중에는 정가와 할인율을 함께 보여준다.

## 문서

[PRD](PRD.md) · [ADR](ADR-0001-kr-price.md) · [TDD](TDD.md) · [TASKS](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

한국 기본 게임의 원화 가격을 모집 단위로 보여준다. 같은 게임을 고른 모집들은 한 가격을 공유한다.

## 진행 / 다음 할 일

기능과 검증이 main에 반영됐다. 운영 반영 시 마이그레이션 0019를 적용하고 웹과 워커를 함께 갱신한다.
