# 검증 기록 — #55

## 관찰과 시안
사용자 요청: 더 부드럽고 귀여운 디자인, 일관된 여백/spacing.
소스 관찰: 단일 styles.css, 공통 컴포넌트 존재, 분리된 헤더/탐색, 카드/메타/행동의 약한 위계. baseline 실제 캡처는 별도 진행 중이며 관찰 전에 개선 완료를 주장하지 않는다.
Stitch 생성 화면6cf5d4d7cf32481e8291bf2b33675448, DS assets/6133656537519461345. create는 성공, update는 invalid argument. 화면 생성 시 해당 DS를 직접 지정했다.
수용: 밝은 따뜻한 바탕/라벤더, 둥근 형태, 작은 게임 심볼, 요청→모집 위계와 균일한 카드 내부 공간.
제외: 가짜 필터/통계/아바타·실제 데이터 없는 다음 약속, 회원수, 초대 링크 복사, 문의/클럽규칙 링크. 일정 입력·모집·상세 추가 시안 제안은 이번 범위에서 생성하지 않는다.
시안 자체는 제품 기능 검증이 아니다.

## 계획 검토
예정.

새 verifier soft_design_plan_r2: PASS. R1 문서 개행/상태 정합 수정, PRD/TDD/TASKS 범위·실재 경로·기능/접근성 보존과 격리 검증 전략 확인. ADR Accepted 후 구현을 시작한다.

## 다크 테마 변경안 검토
2026-11-16 사용자가 Discord 같은 어두운 계열을 요청하고 미리보기 승인 없이 작업을 지시했다. 밝은 초안 캡처와 Stitch 참조는 역사적 근거로 보존한다. 공식 IStoreService 목록 API에는 image_url 반환 계약이 없으므로 기존 선택적 표시만으로는 커버 연결이 완성되지 않았음을 확인했다.
독립 verifier dark_plan_review R1: 문서 정합성 FAIL. ADR-0001 상태만 Superseded by ADR-0002로 갱신(본문 보존), TDD 입력에 ADR-0002 추가, README/INDEX 요약을 다크/Steam 커버로 동기화, 본 기록 추가. 승인 후 생성 파일을 갱신하고 대비/이미지 실패 및 변경 복구/기능 회귀를 검증한다. 새 verifier로 R2 검토한다.

독립 verifier dark_plan_r2: PASS. 문서 상태·ADR 본문 보존·PRD AC6 ↔ TDD ↔ TASKS 및 README/INDEX 정합 확인. 생성 파일은 승인 이후 갱신한다.

## 구현 및 1차 검증
- 차콜 배경/카드, 블루 바이올렛 주색, 밝은 본문/상태색을 공통 토큰에 적용했다. 버튼·입력창·브라우저 theme-color와 color-scheme·FullCalendar classic의 실제 버튼/neutral 변수까지 연결했다. 원래 공개 페이지·인증·서버 경계·요청 상태 동작은 변경하지 않았다.
- 헤더의 브랜드/프로필 잘림을 제거하고 모바일 계정 조작을 2열로 정리했다. 모집 카드에 Steam 가로 커버, 메타 정보, 방장/열기 영역을 분리했다. 상세/생성/설정 읽기 폭을 제한했다.
- GameCover는 기존 imageUrl 우선, 없으면 유효한 appId의 Steam CDN header를 표시한다. URL별 실패 상태와 hydration 이전 실패 확인을 포함하며, 실패 시 같은 크기의 게임 아이콘/이미지 없음 표시로 전환한다. API/DB/외부 패키지 변경은 없다.
- 실제 공개 Steam CDN의 413150/header.jpg에서 HTTP200 및 JPEG 58,853 bytes를 확인했다. API 키/회원 데이터 없이 검증했으며 CDN 경로는 보장된 Web API 계약이 아니다. 목록 API 공식 문서: https://partner.steamgames.com/doc/webapi/IStoreService
- 실제 앱 15장 캡처: findings/after. 가상 회원/시험 약속을 사용했다. Stardew Valley는 실제 공개 커버를 로컬 캐시로 가로채고, 나머지 가상 앱은 404로 고정해 대체 표시를 확인했다. 캡처는 함수 동작 검증과 별개이며 FullCalendar의 기존 ResizeObserver 경고가 간헐적으로 남는다. 임시 캡처 도구는 CI에 추가하지 않았다.
- targeted 37개 중 최초 35 PASS, 게임 2개 FAIL: 이전 임시 캡처의 게임 목록이 남아 검색 결과가 중복됐다. 게임 시험의 beforeEach에서 기존 identity/event 초기화 후 Steam catalog도 초기화해 수정했고 games.spec 6/6 PASS. strict locator/성공 조건을 약화하지 않았다. 후속 전체 회귀는 365개 서버 및 120개 브라우저 PASS.
- typecheck/lint PASS, build PASS, production smoke PASS, design sync 19색/2산출물 PASS. root meta 변경 후 최종 빌드와 smoke를 다시 확인한다.

### 색상 대비 (WCAG 상대 휘도 계산)
| 조합 | 비율 | 기준 |
| --- | --- | --- |
| 본문 / 카드 | 12.42 | 4.5 |
| 보조 글자 / 카드 | 7.07 | 4.5 |
| 보조 글자 / 보조 표면 | 6.10 | 4.5 |
| 주 버튼 흰 글자 / 배경 | 4.55 | 4.5 |
| 선택 글자 / 선택 표면 | 7.15 | 4.5 |
| 성공 / 성공 표면 | 7.08 | 4.5 |
| 경고 / 경고 표면 | 7.12 | 4.5 |
| 오류 / 오류 표면 | 6.37 | 4.5 |
| 위험 버튼 글자 / 배경 | 8.85 | 4.5 |
| 입력 경계 / 카드 | 3.68 | 3 |
| 주 버튼 / 카드 | 3.03 | 3 |
| 포커스 / 카드 | 9.04 | 3 |

비활성 요소 대비는 일반 활성 텍스트/조작 기준과 구별한다. 이 표는 토큰 조합 계산이며 전체 접근성 적합성 선언이 아니다.

## 전체 회귀 및 달력 좌표 보완
- 서버 전체: 365/365 PASS (44 files, 40.52s).
- 최초 브라우저 전체: 119/120 PASS. 달력 드래그 시작 시 이전 레이아웃의 scrollIntoViewIfNeeded 가정 때문에 17시 셀 y=683이 고정 행동 영역 y=647–720 뒤에 놓여 hit-test가 실패했다. debugger가 실제 스크롤로 셀 접근 가능함을 확인했다. 테스트에서 좌표 측정 전 문서 스크롤을 추가했으며 hit-test, 선택/이동/크기 변경/저장/초안 검증을 모두 유지했다. 해당 드래그 시험 재실행 PASS. 최종 전체 브라우저 재실행 120/120 PASS (1.5m).
- 최종 소스 typecheck/lint/build/production smoke PASS. sync_design.py가 생성 Stitch frontmatter의 on-error도 새 위험 버튼 글자 토큰으로 연결하도록 보완했다.

## 독립 구현 검증
verifier dark_impl_verify: PASS. staged diff/문서/캡처/대비와 전체 로그를 검토하고 design sync·typecheck·lint를 독립 실행했다. 격리 DB에서 games/UI/availability-calendar 등 Playwright 22개를 재실행해 모두 통과했다. 필수 보완 없음. 남은 제한은 Steam CDN 비보장 경로와 FullCalendar의 간헐적 ResizeObserver 경고이며, 실제 시간표 조작과 전체 E2E는 통과했다.

## 병합 및 실행 반영
구현 커밋49acd66, PR #56 GitHub CI verify PASS 후 main merge 828f2646. 로컬3000 웹만 새 production 빌드로 교체했고 실제 로그인 공개 화면에서 dark background/theme-color 및 client hydration/dialog 확인 PASS. 기존 DB·알림 작업자·OAuth 설정은 변경하지 않았다. 원본 작업 폴더의 이전 CSS 초안은 Git stash(메시지 Preserve pre-dark CSS draft before issue 55 sync)에 보존했다.
