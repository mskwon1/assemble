# 계획 변경 검증

대상은 계획 문서다. 앱 구현·실제 OAuth/DM/명령·배포는 이번에 수행하지 않았다.

## 독립 문서 검토

| 라운드 | 검토자 | 판정 | 근거/수정 |
| --- | --- | --- | --- |
| 1 | `discord_plan_verifier_round1` | FAIL | master의 15개/0·15 검증을 과거 이력으로 분리하고 현재 19개/2·19·T03 재개 대기를 명시해야 함. master TASKS의 현재 입력/작업 참조를 ADR-0002로 변경해야 함. |
| 2 | `discord_plan_verifier_round2` (새 검토자) | PASS | 1라운드 두 수정, 전체 PRD↔TDD↔TASKS·템플릿·웹 범위·Discord 경계·실제 연동 조건을 다시 검토했다. |

메인이 수정했다. 추가 자체 점검에서 T03 TDD의 보존 폴더 키, T06의 현재 ADR-0003 참조, master TDD AC14 표 연결을 정리했다. 기존 Accepted ADR 본문은 변경하지 않았다.

## 메인 정적 검사

- 기존 Accepted/Superseded ADR 19개: 상태 줄을 제외한 본문 동일.
- 원 작업 공간의 소스·테스트·마이그레이션·설정 등 보호 파일 60개: 계획 전 SHA-256과 동일.
- README/INDEX의 상태·요약·갱신일 일치.
- 상대 Markdown 링크 504개 존재 확인 (수정 후 재검사).
- `python3 scripts/sync_design.py --check`: 2 artifacts, 18 color tokens.
- `git diff --check`: PASS.

## 독립 PASS의 근거

- master VERIFICATION의 과거/현재 구분과 TASKS의 ADR-0002 입력·19개 의존성을 직접 확인했다.
- `docs/surfaces.md`와 W01 PRD/TDD/TASKS의 전체 웹 흐름·반응형/접근성/오류 복구·브라우저/PG/SSR/클라이언트 이동 조건을 대조했다.
- D01 TDD의 서명/inbox/ACK/worker/업무+receipt 원자성과 D03의 수신자/제안/동의 세대/기한·실제 b 시험을 확인했다. T03/T04/T06의 단일 신원과 수신 동의 세대도 대조했다.
- 검토자가 직접 diff check·디자인 생성·19 ADR 본문·60 보호 파일·504 링크·17개 이슈 DAG·신규 PRD/TDD 11개 섹션을 검사했다. README/INDEX 20개 메타 정합은 메인 검사 결과를 참고했다.
- 마지막 두 디자인 프로필 표시 치환도 검토했으며 판정 유지. 새 ADR 9개를 Accepted로 전환했다. 이전 문서/앱의 PASS를 현재 변경의 검증으로 재사용하지 않았다.

## GitHub 이슈 동기화

#3–#13과 #21–#24의 제목·범위·완료 조건·실행 단위·선행 이슈·기준 문서 링크를 현재 계획으로 갱신했다. API 응답의 본문/제목 일치를 확인했고 15개 구현 이슈는 모두 open이다. #3의 과거 PR #19/CI 근거와 폐기한 Kakao b를 분리했다.

커밋 전 새 파일의 줄 끝 공백 네 곳을 정리했다. 최종 상대 링크는 검증 기록 연결을 포함해 519개다. staged 변경은 README·DESIGN·docs에만 한정하고 diff check와 비밀키/회사 호스트 패턴을 검사한다. CI·PR 병합 증거는 후속 기록에 남긴다.

## 문서 PR·CI·병합 근거

- [PR #25](https://github.com/mskwon1/game-schedule-arrange/pull/25), head `d670ed06dcd63eef7b9450e302b9fb12473f3bd8`, main merge `439297925fc0f3b4033732e5c99909551f769632`. API의 `merged: true`와 `git merge-base --is-ancestor <merge> origin/main`을 확인했다.
- [CI 실행](https://github.com/mskwon1/game-schedule-arrange/actions/runs/41840022607): 위 head의 `success`. 타입·lint·테스트·build·production smoke·브라우저 E2E를 기존 CI에서 통과했다. 이는 기존 앱에 문서 변경이 추가된 커밋의 회귀 검사이며 Discord 전환 기능 구현의 증거가 아니다.
- 변경 범위는 README·DESIGN·docs 111개 파일이다. staged diff 검사와 비밀키/회사 호스트 패턴 검사에 통과했다. 기존 19 ADR 본문·60 보호 파일의 보존도 확인했다.
- 계획 이슈 #20만 완료 처리하고 #3–#13/#21–#24의 실제 구현은 open으로 유지한다. 이 완료 기록은 병합 확인 이후의 문서 후속 PR에 담는다.
