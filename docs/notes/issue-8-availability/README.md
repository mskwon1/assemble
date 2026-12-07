# issue-8-availability — 가능한 시간 입력·공통 구간·기한 관리

- **상태**: 운영
- **갱신일**: 2026-12-07
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/assemble) (이 저장소 루트)
- **브랜치**: `feature/issue-8-duration-validation` (base `main` `a8fcf7f`) · **커밋**: 후속 수정 `db45058`, 병합 `f80f420` · **PR**: [#53](https://github.com/mskwon1/assemble/pull/53); 기존 서버 [#34](https://github.com/mskwon1/assemble/pull/34), 웹 [#35](https://github.com/mskwon1/assemble/pull/35)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

홈에서 게임명·플레이 기간·방장을 보고 시간 입력 요청을 구분한다. 방장은 참가자별 제출 여부를 확인한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [ADR-0003-submission-duration.md](ADR-0003-submission-duration.md) | 후속 제출 길이 검증·초안/빈 응답 보존 |\n| [PRD.md](PRD.md) | T08 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [ADR-0002-response-storage-and-commands.md](ADR-0002-response-storage-and-commands.md) | 초안/제출 저장과 회차 명령의 경계 |
| [API-RESEARCH.md](API-RESEARCH.md) | FullCalendar v7 API·시간대·초안 편집 근거 |
| [WEB-CONTRACT.md](WEB-CONTRACT.md) | 집중 입력 화면·초안/제출·공통 시간의 표현과 브라우저 검증 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 가능 시간 초안과 제출을 회차별로 구분한다 |

## 핵심 결정 (요약)

- **ADR-0002** — 회차별 초안/제출 저장과 기존 명령 helper 재사용, 기한 변경·기간 변경의 원자성 경계를 구체화했다. 독립 문서 검토 2라운드 PASS 뒤 서버 구현을 시작했다.

- **ADR-0001** — 30분 구간을 서버에서 정규화하고 모든 현재 참가자의 제출 후 연속 공통 구간만 계산한다.

## 진행 / 다음 할 일

시간 입력과 공통 시간표에서 현재 방장이 참가자별 제출 현황을 확인한다. [역할별 검증과 PC·모바일 화면](VERIFICATION.md#방장의-참가자별-제출-현황)을 기록했다.

- T08b 웹과 실제 수용시험 구현을 마쳤다. 독립 소스 리뷰 [APPROVE](findings/web-source-review.md), 새 [구현 verifier PASS](findings/web-verification.md)다. main과 verifier가 각각 전체 단위/PG **117개**, Chromium **49개** 및 타입·린트·빌드·production/migration·bundle 경계를 통과했다. PR #35의 정확한 head `72f1aa3` CI가 성공했고 main `0a4c4bba1a67c975bc9e1691583d70960c71b1c7`에 병합됐다. T08과 이슈 #8을 완료 처리하고 T09로 이어간다.
- [GitHub #8](https://github.com/mskwon1/assemble/issues/8) · T08 · 선행 이슈 #7.
- 최초 계획의 문서 검토는 1라운드 PASS였다. T07 구현에 맞춘 새 ADR-0002는 1라운드 FAIL의 추적 링크·회귀 검증 기준을 보완하고 새 verifier의 2라운드 PASS를 받았다. T07b PR #33 병합 뒤 저장 모델과 명령 구현에 착수했다. 별도 담당이 실제 PG 수용시험을 작성하며 전체 서버·웹 AC를 확인하기 전에는 이슈를 닫지 않는다.
- 실제 연동이 필요한 작업은 개인 설정과 승인된 시험 계정을 확보하고 검증한다.
- 사용자가 추가 문서 검토 1회를 허용했고 새 verifier의 [3라운드](findings/web-contract-verification-r3.md)가 PASS다. 시간대 변환 규칙은 준비됐으며 정확한 서버 직렬화와 UTC/미국 브라우저 입력 결과는 구현 시험으로 검증한다. T08b 웹 구현을 재개한다.
- T08a 서버는 소스 재리뷰 APPROVE와 새 구현 verifier의 2라운드 PASS를 받았고 PR #34에 연결했다. 실제 PG 표적 18/18, 전체 114/114, Chromium 32/32와 타입·린트·빌드·migration·bundle 경계를 확인했다. 이 판정은 웹 편집 화면이나 실제 제공자 발송 성공을 포함하지 않는다.

## 부속 산출물 (선택)

- [웹 소스 리뷰](findings/web-source-review.md) — 최초 두 지적과 수정본 재검토, hydration 경계 보완.
- [웹 구현 검증](findings/web-verification.md) — 별도 verifier의 실제 전체 실행과 최종 소스 대조.
- [웹 계약 3라운드](findings/web-contract-verification-r3.md) — 사용자 허용 범위와 보완 문서의 독립 판정.

- [ADR-0002-response-storage-and-commands.md](ADR-0002-response-storage-and-commands.md) — T07 구현에 맞춘 저장·명령 계약.

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.

- [계획 변경 #20](../issue-20-discord-first-plan/README.md)과 [표면별 계약](../../surfaces.md)을 따른다. 이 기능의 웹 UI는 해당 작업에서 완성하고 W01에서 전체 흐름을 종합 검증한다. Discord adapter는 공통 업무 명령을 사용한다.

## 2026-11-14 후속 보완

사용자 실제 시험에서 플레이 시간보다 짧은 구간만 제출되는 문제가 확인돼 이슈 #8을 다시 열었다. 비어 있지 않은 제출에 연속 플레이 시간 이상인 미래 구간을 요구하며 초안과 명시적 없음 응답은 유지한다. [ADR-0003](ADR-0003-submission-duration.md)은 Accepted로 확정됐다. 브랜치 `feature/issue-8-duration-validation`, base main `a8fcf7f`. 계획 R1 지적을 보완한 새 verifier의 R2 PASS 후 구현했다. 작성자 검증은 서버 365개·브라우저 118개와 타입/린트/빌드/production/design 검사를 통과했다. 별도 구현 verifier도 같은 전체 검증을 재실행해 PASS를 판정했다. PR #53 CI 통과와 main `f80f420` 병합을 확인해 완료했다. 검토 근거는 VERIFICATION.md에 둔다.

## PC 주간 시간 입력

2026-12-03에 PC 주간 시간표를 운영에 배포했다. 여러 요일의 30분 칸을 한 번에 칠할 수 있고, 저녁 보기에서는 자정을 지나 다음 날 새벽까지 같은 열에서 입력할 수 있다. 운영 QA 모집에서 금요일 밤부터 토요일 새벽까지의 선택과 실행 취소를 확인했다. [PR #155](https://github.com/mskwon1/assemble/pull/155) · [검증 기록](VERIFICATION.md#pc-주간-시간-칠하기)

같은 날 캘린더 아래의 목록과 폼을 상단 ‘직접 입력’으로 옮기고 시간대 문구의 잘림을 수정했다. PC·모바일 회귀 시험과 운영 QA 모집의 패널 열기·닫기를 확인했다. [PR #156](https://github.com/mskwon1/assemble/pull/156) · [검증 화면](screenshots/week-paint-night.png)

2026-12-04에 드래그 중 커서 옆의 시간 안내를 운영에 배포했다. 금요일 밤부터 다음 날 새벽까지의 드래그와 실행 취소를 운영 QA 모집에서 확인했다. [PR #157](https://github.com/mskwon1/assemble/pull/157) · [검증 화면](screenshots/drag-hint.png)

PC 시간표의 기본 표시 구간을 한국 시간 정오부터 자정까지로 바꿨다. 연속된 선택은 구간 시작 칸에만 체크를 표시한다. 운영 QA 모집에서 금·토의 각 두 시간을 드래그하고 실행 취소로 복원했다. [PR #158](https://github.com/mskwon1/assemble/pull/158) · [기본 화면](screenshots/week-noon.png)

## 개인 시간 입력 화면

[Stitch 시안](https://stitch.google.com/projects/9723984342428622658)을 바탕으로 개인 입력 화면을 재구성했다. [PR #160](https://github.com/mskwon1/assemble/pull/160)을 12월 4일 운영에 배포했다. 5명 중 4명이 제출한 로컬 모집과 5명 전원이 제출한 운영 QA 모집에서 PC·모바일 배치를 확인했다. [실제 화면 비교](VERIFICATION.md#개인-시간-입력-화면)

## 시간 구간 상세 · 후속 변경

칠한 구간을 누르면 날짜·시각을 확인하고 그 구간만 삭제할 수 있다. 별도 직접 입력 화면 없이 주간 칠하기, 달력과 키보드에서 조작한다.

[검증 기록과 실제 화면](VERIFICATION.md#2026-12-04-후속-화면-설계)

## 홈의 시간 입력 요청

게임명에서 모집 상세를 열고, 시간 입력 버튼에서 해당 회차를 연다. 방장과 플레이 기간이 같은 동명 모집에는 짧은 모집 번호를 함께 표시한다. [PC 검증 화면](screenshots/request-cards-1280.png) · [모바일 검증 화면](screenshots/request-cards-360.png)
