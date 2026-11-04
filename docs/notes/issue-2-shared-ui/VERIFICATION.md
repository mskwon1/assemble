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
