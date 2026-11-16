# issue-58-channel-status — Discord 채널 응답 현황

- **상태**: 구현중
- **갱신일**: 2026-11-16
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange)
- **브랜치**: `feature/issue-58-channel-status` (base `c14a5f1`) · **커밋**: `6360de6` (계획) · **PR**: —
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

Discord 채널의 모집별 메시지에 참가자 멘션과 시간 입력 응답 여부를 표시하고 자동 갱신한다.

## 문서

[PRD](PRD.md) · [ADR-0001](ADR-0001-channel-snapshot.md) · [TDD](TDD.md) · [TASKS](TASKS.md) · [VERIFICATION](VERIFICATION.md)

## 핵심 결정 (요약)

공고별 하나의 메시지를 현재 DB 상태로 갱신한다. 최초 생성에만 참가자 호출을 허용하고 수정은 무음이다. 개인별 시간은 조회·게시하지 않는다. 관리자 opt-in과 활성화 이후 새 조율만 자동 게시한다.

## 진행 / 다음 할 일

[이슈 #58](https://github.com/mskwon1/game-schedule-arrange/issues/58). 독립 계획 검토 2차 PASS 후 DB·전송·관리자 화면 구현을 마쳤다. 서버 398개·타입·린트·빌드·production 검사 통과. 전체 브라우저 재검증과 독립 구현 검토·PR 진행 중이다. 실제 Discord 제공자 시험은 자동 검증과 분리하며 아직 실행하지 않았다.

## 부속 산출물 (선택)

VERIFICATION.md: 독립 계획 검토·자동 검사·실제 제공자 검증의 근거와 남은 제약.

`screenshots/`: 대역 회원으로 확인한 관리자 화면의 데스크톱·모바일 캡처.
