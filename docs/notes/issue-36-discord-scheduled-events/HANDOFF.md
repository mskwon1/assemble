# D04 구현 인계 — 2026-11-06

D04a의 **로컬 구현·독립 검증 R2를 완료**했다. D04b 실제 Discord 시험은 미실행이다. 앱 커밋·PR의 최신 참조는 README에서 확인한다.

## 작업 위치와 보존 범위

- 작업 checkout: `/private/tmp/game-schedule-discord-events`, branch `feature/issue-36-discord-events`.
- base main `5380985`는 T13 PR #43 병합이다. 계획 보강 커밋은 `bcc2e95`, 검증한 앱 소스는 `a71ca793ff0bfca3c89ee162dfc8a90e8c7e9841`이며 PR은 [#44](https://github.com/mskwon1/game-schedule-arrange/pull/44)다. 이후 인계 메타 갱신은 문서만 변경한다.
- 원래 `/Users/nhn/Desktop/git/game-schedule-arrange`의 미완성 변경과 실제 `.env.local`은 별도로 보존한다. 현재 checkout으로 덮거나 reset하지 않는다.
- 실제 localhost:3000 미리보기의 최신 코드 반영은 이 작업에서 확인하지 않았다.

## 검증 환경과 승인

- 시험 DB는 `postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test`를 명시한다. IPv4 55433이나 실제 55432로 대체하지 않는다.
- 대상 컨테이너는 이번 작업에서 만든 `game-schedule-t13-isolated-test`, ID `0fe0d75cc1a2…`, tmpfs이며 최초 빈 상태를 확인했다.
- 자동 승인 검토가 스키마 초기화를 거절한 뒤 사용자가 **이 컨테이너의 이 DB에 한해서** 시험 데이터·스키마 초기화와 전체 마이그레이션 검증을 명시적으로 허용했다. 이후 빈 스키마에서 12개 migration과 0011 열을 확인했다. 다른 DB의 삭제 권한으로 확대하지 않는다.
- 최초 적용한 0010의 원본 SHA-256은 `ddccb247a6b7085e25f459fbe358f935f9d26f6be33e48bc5e68bd02e5eae924`다. 이를 보존하고 관리자 요청 이력 열을 0011로 분리했다. 두 migration과 schema를 함께 유지한다.
- DB·브라우저 3100은 담당 하나씩만 사용한다. 다른 담당은 소스·시험 작성만 병렬로 진행한다.

## 현재 검증과 다음 작업

- 독립 구현 R1에서 전체 252/92와 정적/빌드 게이트를 통과했지만 AC03의 실제 binding 보존 시험이 부족해 FAIL로 정정했다. 세 인원 변경 경로와 이전 방장 취소를 실제 명령으로 실행하는 회귀를 보강한 뒤 새 verifier R2가 PASS로 판정했다.
- 최종 PostgreSQL **253/253**, state **11/11**, 타입·린트·디자인·diff 검사는 R2가 새로 실행했다. 앱/브라우저/config가 R1과 byte-identical이므로 R1의 브라우저 **92/92**, build/production/client-boundary 검증은 그대로 유효하다. 상세는 [VERIFICATION.md](VERIFICATION.md)와 두 verifier 보고서를 따른다.
- 관리 화면 5장과 회원 상세 360px 1장을 실제 브라우저에서 확인했다. 새 앱 소스와 시험의 최종 manifest는 `dd9736d3f0b56fc33dbb63280c44c9ef9417f6a52af1e4a83caf72b021d5d832`다.
- D04a는 로컬 구현·검증 완료이며 PR의 최종 head CI를 통과한 뒤 병합한다. D04b 실제 시험 전에는 #36을 닫지 않는다. [LIVE-VERIFICATION.md](LIVE-VERIFICATION.md)는 아직 실행하지 않은 시험 순서다.

실제 봇 권한·guild 게시 설정·원격 이벤트·개발 DB는 이 작업에서 변경하지 않았다. 외부 준비는 [연동 안내](../../integrations.md)를 따른다.
