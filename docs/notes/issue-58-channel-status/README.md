# issue-58-channel-status — Discord 채널 응답 현황

- **상태**: 구현중
- **갱신일**: 2026-11-16
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange)
- **브랜치**: `feature/issue-58-channel-status` (base `c14a5f1`) · **커밋**: `299a383` · **PR**: [#59](https://github.com/mskwon1/game-schedule-arrange/pull/59) (merge `6fcc405`)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

Discord 채널의 모집별 메시지에 참가자 멘션과 시간 입력 응답 여부를 표시하고 자동 갱신한다.

## 문서

[PRD](PRD.md) · [ADR-0001](ADR-0001-channel-snapshot.md) · [TDD](TDD.md) · [TASKS](TASKS.md) · [VERIFICATION](VERIFICATION.md)

## 핵심 결정 (요약)

공고별 하나의 메시지를 현재 DB 상태로 갱신한다. 최초 생성에만 참가자 호출을 허용하고 수정은 무음이다. 개인별 시간은 조회·게시하지 않는다. 관리자 opt-in과 활성화 이후 새 조율만 자동 게시한다.

## 진행 / 다음 할 일

[이슈 #58](https://github.com/mskwon1/game-schedule-arrange/issues/58). DB·전송·관리자 화면 구현 및 PR #59 병합 완료. 서버 398개·브라우저 125개·타입·린트·빌드·production·디자인 동기화 통과, 독립 구현 검토 PASS(별도 33개), GitHub CI PASS.

T1–T4는 완료했고 T5 실제 Discord 검증은 남아 있어 작업 상태는 `구현중`으로 유지한다. 채널 게시 기본값은 꺼짐이다. 기존 개발용 HTTPS 주소가 더 이상 해석되지 않으므로 새 주소를 설정하고 worker를 실행한 뒤 최초 태그·동일 메시지 수정·입력 링크를 확인해야 한다. 실제 시험 없이 이슈를 닫지 않는다.

## 부속 산출물 (선택)

VERIFICATION.md: 독립 계획 검토·자동 검사·실제 제공자 검증의 근거와 남은 제약.

`screenshots/`: 대역 회원으로 확인한 관리자 화면의 데스크톱·모바일 캡처.
