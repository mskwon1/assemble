# ADR-0001-local-copy-review — 웹과 Discord의 한국어 문구

- 상태: Accepted
- 날짜: 2026-11-19

## 맥락 (Context)

웹과 Discord에서 같은 행동을 안내한다.

## 결정 (Decision)

Codex용 humanize-korean을 로컬 편집 도구로 사용하고 문구 기준을 DESIGN.md에 기록한다.

## 고려한 대안 (Alternatives)

고정 문구를 위해 런타임 생성 API를 추가하는 방식은 제외했다.

## 근거 · 증거 (Rationale & Evidence)

[Codex 스킬 원본](https://github.com/epoko77-ai/im-not-ai/tree/c07df14d9f68da482ff5183591808a7d132d4a71/codex/skills/humanize-korean)과 실제 화면의 버튼·상태를 함께 확인한다.

## 결과 (Consequences)

새 런타임 권한이 필요하지 않으며 커밋에서 문구를 되돌릴 수 있다.
