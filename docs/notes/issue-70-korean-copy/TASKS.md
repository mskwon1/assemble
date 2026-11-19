# TASKS — 웹과 Discord의 한국어 문구

## 개요

진행: 2/3

## 태스크

- [x] T1 웹 문구를 검토하고 중복 안내를 덜어낸다 (R1, A1).
- [x] T2 Discord·서버 문구와 디자인 기준을 정리한다 (R2–R3, A2).
- [ ] T3 스킬 검증과 회귀 시험을 실행하고 PR로 반영한다 (A1–A3).

## 검증 (Task List가 TDD를 완전히 덮는가)

T1과 T2의 결과를 T3에서 함께 검증한다.

T1은 제목과 설명의 중복 제거 사례, 조건 보존 사례를 VERIFICATION.md 전후 표에 남기면 끝난다. T2는 Discord 명령·DM·채널 렌더링 표본을 대조하고 `python3 scripts/sync_design.py --check`를 통과하면 끝난다. T3는 정적 문구 추출 → 스킬 진단·윤문 → `verify_gates.py` → diff 대조 → `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `pnpm verify:production`, `pnpm test:e2e` 순서로 결과와 미검증 범위를 VERIFICATION.md에 기록한다.
