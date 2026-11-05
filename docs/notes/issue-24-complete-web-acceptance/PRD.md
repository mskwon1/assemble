# PRD — 웹 전체 흐름·반응형·접근성 완성도 검증

- **작업**: issue-24-complete-web-acceptance
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-24-complete-web-acceptance` · 커밋 — · PR — · Dooray 업무 — · [GitHub #24](https://github.com/mskwon1/game-schedule-arrange/issues/24)

## 1. 문제 (Problem)

Discord 명령이나 버튼 없이 웹에서 모든 약속 흐름을 완결하고 품질을 검증한다.

## 2. 배경 / 현재 동작 (Context)

[계획 변경 #20](../issue-20-discord-first-plan/README.md)에 따라 추가한 구현 예정 작업이다. 현재 이 기능의 구현·실제 사용 성공을 주장하지 않는다.

## 3. 목표 (Goals)

Discord 명령이나 버튼 없이 웹에서 모든 약속 흐름을 완결하고 품질을 검증한다.

## 4. 비목표 (Non-goals)

새 테마·새 기능 추가, Discord 명령 실연동 시험 대체, T14 실제 기기/배포·T15 운영 관찰 대체.

## 5. 대상 사용자 / 페르소나 (Target / Personas)

초대된 친구와 현재 방장. 웹만 사용하는 회원도 모든 핵심 기능을 사용할 수 있다.

## 6. 제약 (Constraints)

관리자 초대·현재 권한·전원 동의·KST와 [표면별 기능 계약](../../surfaces.md)을 따른다. 공급자 실제 시험과 로컬 대역 시험은 별개다.

## 7. 요구사항 / UX (Requirements · Before → After)

| Before | After |
| --- | --- |
| 해당 사용 경로의 검증 근거 없음 | Discord 명령이나 버튼 없이 웹에서 모든 약속 흐름을 완결하고 품질을 검증한다. |

## 8. 수용 기준 (Acceptance)

- [ ] AC1. 초대/로그인·관리·설정·모집·참가·시간 입력·제안/동의·캘린더·재모집·변경·양도와 D04 게시 설정·동기화 상태·실패 복구를 웹만으로 완주한다.
- [ ] AC2. 360/390/430px·데스크톱·키보드에서 필수 행동이 보이고 작동하며 시간 입력의 수동 대안을 제공한다.
- [ ] AC3. 로딩·빈 결과·실패·만료·권한 거부·정원 소진·이전 제안·재시도와 초안 보존을 검증한다.
- [ ] AC4. 기능 화면에 비활성 준비중 대체 UI가 없고 디자인 기준·공통 컴포넌트·실제 브라우저/프로덕션 검증 근거가 있다.

## 9. 성공 지표 (Success Metrics)

AC1–AC4별 재현 가능한 결과를 남기며 미실행 항목은 완료로 표시하지 않는다.

## 10. 미해결 / 후속 (Open questions / Follow-ups)

실제 휴대폰·Discord 내장 브라우저 확인은 T14가 소유한다. 자동 브라우저 결과로 실기기 확인을 대체하지 않는다.

## 11. 결정 로그 (Decisions)

- [ADR-0001](ADR-0001-surface-boundary.md): 웹 전체 흐름·반응형·접근성 완성도 검증의 역할과 검증 경계.

- [전체 ADR-0003](../20261104-mvp-delivery/ADR-0003-scheduled-events-delivery.md): D04a 웹 검증 범위 추가. 기존 ADR-0001 본문은 보존한다.
