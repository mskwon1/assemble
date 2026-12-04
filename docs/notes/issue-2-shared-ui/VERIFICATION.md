# 검증 기록 — T02 / #2

## 문서 검토

- 2026-11-04, 독립 verifier `issue2_13_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T02의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
- 템플릿 섹션, README 메타, INDEX 상태·요약·날짜, 링크, ADR 대안·되돌리기를 확인했다. 미래 코드 경로는 구현 예정으로 구분했다.
- `git diff --check` 통과. 디자인 기준 생성 검사도 부모 세션에서 통과했다.

## 구현 검증

### 1라운드 — 수정 필요

- 독립 verifier `t02_verifier`: 기존 7개 Chromium E2E, PostgreSQL 통합 5개, typecheck/lint/build/production smoke/design sync/diff 검사는 통과했다.
- 추가 실제 브라우저 검증에서 Dialog의 마지막 버튼 이후 Tab이 BODY로 이동했다. 한 번의 Tab만 검사하던 기존 시험으로는 포커스 격리를 입증할 수 없었다. 양방향 경계 회귀 시험과 공통 Dialog 보완 전에는 통과로 판정하지 않는다.
- 독립 code-reviewer `t02_code_review`: REQUEST CHANGES. Field의 소비자 속성이 공통 스타일·접근성 연결을 덮는 문제, 홈의 미연결 활성 버튼, Avatar 오류 대체 표시를 구분하지 못하는 시험을 지적했다. 실패한 이미지 URL이 바뀐 뒤 재시도하지 않는 문제도 수정한다.
- 모바일·PC 화면 캡처는 최신 상태로 다시 촬영한다. 실제 브라우저 검증과 시각 자료를 별도로 기록한다.

### 수정 후 코드 리뷰

- `t02_code_review` 재검토 **APPROVE**, 남은 지적 0개. Field의 클래스·설명 병합, 비활성 홈 행동, 실제 이미지 대체·새 URL 시험, Dialog 양방향 순환과 포커스 대상 없는 경우의 처리를 확인했다.
- 변경 파일 lint와 `git diff --check`는 통과했다. 전체 브라우저·실행 검증 판정은 별도 verifier의 결과를 따른다.
- 실제 기기와 카카오 내부 브라우저 검증은 T14 범위다. Noto Sans KR은 fallback 목록에 선언했으며 웹 폰트를 번들에 포함하지 않았다.

### 2라운드 — PASS

- 새 독립 verifier `t02_verifier_2`가 AC1–AC3을 모두 **PASS**로 판정했다. 미해결 T02 범위 지적은 없다.
- `pnpm test:e2e`: 실제 Chromium 9/9 통과. 360·390·430·1280px 가로 넘침, 상태 갤러리, Field 클래스·설명·오류 연결, Avatar 이미지 오류 후 이니셜 전환·새 URL 재시도, 미구현 행동의 비활성 표시를 확인했다.
- Dialog는 접근 가능한 이름·설명, 양방향 Tab 경계 순환, 포커스 가능한 자식이 없을 때의 처리, Escape와 호출 버튼 포커스 복귀를 확인했다.
- `pnpm typecheck`, `pnpm lint`(경고·오류 0), 전용 PostgreSQL `pnpm test`(5/5), `pnpm build`, `pnpm verify:production`(두 번의 실제 프로덕션 서버 실행), 디자인 생성 검사, `git diff --check` 모두 통과했다.
- 최신 세 화면 캡처에서 모바일·PC 배치와 Dialog 중앙 위치·배경 처리를 확인했다. 집중 입력 셸은 주요 탐색을 숨기고 행동 영역의 공간을 확보한다.

### 원격 CI — 브라우저 서버 준비 실패

- [PR #18](https://github.com/mskwon1/assemble/pull/18)의 [첫 CI](https://github.com/mskwon1/assemble/actions/runs/41785486648)는 마지막 `pnpm test:e2e` 단계에서 실패했다. 앞선 타입·린트·DB·빌드·프로덕션 실행 검사는 통과했다.
- 로그는 `Timed out waiting 120000ms from config.webServer`다. 브라우저 테스트 본문이 실행되기 전 준비 확인이 실패했다. 기존 로컬 PASS만으로 원격 성공을 주장하지 않으며, 기존 서버를 재사용하지 않는 조건에서 수정·재검증한다.
- 로컬에서 같은 실패를 재현했다. 기본 Vite는 `[::1]:3000`에만 바인딩했고 Playwright의 `127.0.0.1:3000/status` 요청은 연결을 거부당했다. E2E 전용 명령에 `--host 127.0.0.1 --port 3100 --strictPort`를 지정하고 접속·준비 확인 주소도 일치시켰다. 일반 개발 포트와 분리했다.
- executor의 `CI=true DEBUG=pw:webserver pnpm test:e2e`는 새 서버 시작 → 준비 확인 HTTP 200 → 9/9 통과를 확인했다. 이 수정은 서버 실행 설정에 한정하며 앱 소스와 기존 테스트 행동은 변경하지 않았다.
- 독립 `t02_ci_verifier` **PASS**: 실행 전 포트 미사용, 새 IPv4 서버의 준비 확인 200, 9/9 통과, 종료 후 listener 없음까지 직접 확인했다. `t02_code_review`도 좁은 설정 수정에 **APPROVE**했다. 원격 CI는 수정된 커밋으로 다시 확인한다.

## PR 병합과 원격 검증

- [PR #18](https://github.com/mskwon1/assemble/pull/18) 병합 완료. main 병합 커밋은 `b96e8facc56f89242ffdd4df588426699c0f80d2`다.
- 수정된 head `cf4c8ff0d6fa66f4649b1773182619b64e442636`의 [GitHub CI](https://github.com/mskwon1/assemble/actions/runs/41786461228)가 전체 성공했다. 앞선 실패와 원인을 위에 보존했다.
- 원래 이슈 #2의 모든 수용기준과 코드 PR을 완료했다. 인증·모집 기능을 완료했다는 뜻은 아니다.

## 2026-12-04 단일 상단 탐색

독립 사전 검토 PASS. PC와 모바일, 관리자 전용 기능, 서버 전환, 집중 화면의 복귀 경로를 현재 코드와 대조했다. [Stitch 프로젝트](https://stitch.google.com/projects/9723984342428622658)에서 열린 프로필 드롭다운을 포함한 데스크톱·모바일 시안 두 개를 생성했다. 짧은 한글 탭 이름, 활성 표시, 개인/관리 구분과 44px 터치 영역을 채택했다.

실행 화면에서 360·390·430·1280px의 한 줄 배치와 44px 클릭 영역, 현재 위치 표시, 프로필 드롭다운의 키보드·마우스 동작을 확인했다. 로컬 Playwright 103개가 통과했다. 멤버별 관리자 메뉴 표시, 서버 전환 및 로그아웃 실패 후 재시도, 집중 화면의 복귀와 서버 범위 유지를 포함한다.

[모바일 360px](findings/gnb-360.png) · [데스크톱 1280px](findings/gnb-1280.png) · [여러 서버에 속한 관리자](findings/gnb-server-menu.png)
