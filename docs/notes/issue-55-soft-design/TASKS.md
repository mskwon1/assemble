# Task List — 부드러운 디자인과 일관된 여백

- **작업**: issue-55-soft-design
- **작성일**: 2026-11-16
- **입력 문서**: TDD.md · PRD.md · ADR-0001-soft-design-system.md · ADR-0002-discord-dark.md
- **진행**: 2/3 완료

## 개요
전후 증거/정본 → 공통 구현 → 실제 검증 순서. CSS와 마크업 담당 소유권을 분리한다.

## 태스크

### T1 — 기준과 시안
- **상태**: [x] 완료
- **설명**: 현재 실제 앱과 사용자 요청을 바탕으로 디자인 기준을 정한다. 밝은 안의 검토 근거를 보존하고 다크 변경안의 독립 검토를 추가한다.
- **산출물**: DESIGN.md·components·Stitch provenance·전 화면 전후 캡처 기준.
- **의존**: 없음.
- **수용기준**: [x] 가상 화면 baseline, 시안 수용/제외 이유, 밝은 계획 및 다크 변경안 독립 계획 PASS.
- **참조**: PRD AC1/AC5 · TDD §1–5 · ADR-0001.
- **범위 밖**: 제품 기능 확장.
- **팁**: 기존 시안 metadata 이력 보존.

### T2 — 공통 시각 구현
- **상태**: [x] 완료
- **설명**: 어두운 공통 토큰·CSS와 헤더/카드 정보 계층을 개선한다. native input/달력/위험 행동 대비를 함께 정리한다.
- **산출물**: 생성 토큰, styles.css, AppShell/Icon/PartyCard/home 표시 변경, GameCover CDN 파생/실패 복구.
- **의존**: T1 계획 PASS.
- **수용기준**: [x] 4px 간격, 대비/터치, 관리/동의/초안 동작 유지, 가짜 제어 없음.
- **참조**: PRD AC1–AC4/AC6 · TDD §4–8.
- **범위 밖**: 서버/DB/의존성/업무 로직.
- **팁**: CSS와 TSX class contract를 협의; 실제 역할/요청 링크는 보존.

### T3 — 검증과 병합
- **상태**: [ ] 리뷰 (서버365·브라우저120·정적 검사 PASS, 독립 검토/PR CI 대기)
- **설명**: 전후 육안 검토와 기능 회귀를 확인한다.
- **산출물**: 실제 화면 캡처·검증 로그 요약·독립 리뷰·PR.
- **의존**: T2.
- **수용기준**: [ ] 대표 화면/4 viewport 확인, server/E2E/typecheck/lint/build/production/design/diff 통과, 독립 검증과 PR CI 후 병합.
- **참조**: PRD AC2–AC6 · TDD §9–11.
- **범위 밖**: 실제 Discord 내장 브라우저 검증.
- **팁**: 격리 DB 단독 실행, 테스트 screenshot 자동 변경은 필요한 evidence만 채택.

## 검증 (Task List가 TDD를 완전히 덮는가)
- [ ] T1 기준·T2 구현/상호작용·T3 전체 AC 검증으로 TDD를 덮는다.
