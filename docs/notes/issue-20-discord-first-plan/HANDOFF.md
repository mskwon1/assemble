# 계획 변경 후 재개 지침

> 최신 지침: 2026-11-05 사용자가 다시 구현 재개를 요청했다. [T09 인계](../issue-9-proposal-consent/HANDOFF.md)의 새 작업 공간에서 이어간다.

> 2026-11-05 현재 실행 지침: 사용자 요청으로 T09 초기 구현을 일시정지했다. 이후 D04는 계획만 추가했다. 아래 재개 이력보다 [T09 일시정지 인계](../issue-9-proposal-consent/HANDOFF.md)를 우선한다.

계획 변경을 마친 뒤 사용자가 구현 재개를 요청했다. 현재 실행은 [T03 기록](../issue-3-invited-kakao-members/README.md)과 전체 계획 README를 따른다. 아래 중단 보존 지침은 유지하며 “일시정지”는 계획 작성 당시의 상태다.

- 원 작업 공간 `/Users/nhn/Desktop/git/game-schedule-arrange`의 T04 미커밋 소스·테스트·0002 migration과 findings는 보존한다. 문서 전용 worktree는 `/private/tmp/game-schedule-discord-plan`이다.
- T03a PR #19의 Kakao 구현/시험은 과거 근거다. 현재 T03은 Discord 단일 로그인 기준을 새로 통과해야 한다. 원래 Kakao b 시험은 방향 변경으로 폐기하며 성공으로 체크하지 않는다.
- 기존 issue3/4 폴더 이름은 링크/이력 보존을 위해 유지한다. 새 README·PRD·TDD·TASKS와 최신 ADR가 현재 계약이며 history/의 snapshot은 현재 지시가 아니다.
- 미완성 T04 secondary linking 코드·link intent·기존 0002를 그대로 병합하지 않는다. 재개 시 새 main 기반 전환 브랜치에서 계정 연결 부분과 재사용 가능한 DM client/challenge/UI를 구분하고 변경 범위·마이그레이션을 다시 검증한다. 원 작업 공간의 변경을 통째로 버리거나 자동 rebase/reset하지 않는다.
- 기존 DB 사용자 존재 여부를 먼저 확인한다. 실사용자가 있으면 소유자가 확인한 Discord ID 대응 없이 자동 합치거나 삭제하지 않는다. 명시적 이전이 필요한 행은 전환을 중단하고 확인 대상으로 남긴다. 이메일/닉네임 일치로 연결하지 않는다.
- 기본 순서: T03 → T04/T05 → T06 → T07 → T08 → T09 → T10 → T11 → T12 → T13 → W01. D01은 T03/T06 뒤, D02는 T07/T11 뒤, D03는 T09/T12 뒤에 해당 웹 흐름을 재사용한다. 같은 events 파일의 변경은 기본 순차다.
- T14 배포 조건에는 전체 T03–T13, W01, D01–D03의 로컬·실제 연동 증거가 필요하다. 실제 Discord 시험은 별도 개발 HTTPS 주소/승인된 서버로 먼저 가능하며 T14 유료 운영 배포를 선행조건으로 두지 않는다. T15는 이후 1주 관찰이다.
- 제공자 설정이 없을 때 a 구현/대역 검증을 진행할 수 있으나 b 실제 동의·DM·명령 검증은 미완료로 남긴다. 문서/PR 병합을 실연동 성공으로 표시하지 않는다.

## 병합된 계획 기준

[계획 PR #25](https://github.com/mskwon1/game-schedule-arrange/pull/25)는 main `439297925fc0f3b4033732e5c99909551f769632`에 병합됐다. 계획 병합 당시 실제 구현은 일시정지였으며, 이후 사용자 요청으로 T03부터 재개했다. 현재 단계는 각 이슈의 README와 INDEX를 읽는다. 원 작업 공간은 중단 당시 `feature/issue-4-discord-readiness`와 미커밋 앱 변경을 보존하며, 문서만 최신 계획으로 동기화한다. 원 브랜치를 그대로 계속하거나 미완성 소스를 문서 기록과 함께 커밋하지 않는다.
