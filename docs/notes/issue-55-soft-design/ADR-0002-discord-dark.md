# ADR-0002: Discord를 연상시키는 어두운 기본 테마로 변경한다

- **상태**: Accepted
- **날짜**: 2026-11-16
- **작업**: issue-55-soft-design · 브랜치 `feature/issue-55-soft-design`
- **관련**: ADR-0001-soft-design-system.md · 사용자 후속 요청

## 맥락 (Context)
사용자가 밝은 작업본을 본 뒤 Discord 같은 어두운 계열을 요청했고, 별도 미리보기 승인 없이 구현하도록 지시했다. 부드러운 형태와 일관된 여백이라는 원래 목표는 유지한다.

## 결정 (Decision)
차콜 페이지/카드의 명도 차이와 블루 바이올렛 행동 색을 사용한다. 둥근 카드와 4px 간격 체계는 유지하며 색상 전환 설정은 추가하지 않는다. DESIGN.md를 정본으로 생성 토큰과 FullCalendar 색을 함께 바꾼다. 위험 행동은 어두운 표면 위의 밝은 오류 텍스트와 버튼 위의 어두운 글자를 분리한다. 브라우저 기본 입력도 color-scheme: dark를 사용한다. 헤더의 잘린 브랜드·이름과 작은 카드 커버를 수정한다. 기존 밝은 캡처와 Stitch 참고 시안은 과거 시각 근거로 보존하고 다크 구현과 동일한 시안으로 표시하지 않는다.

## 고려한 대안 (Alternatives)
1. 순수 검정과 네온: 장시간 일정 확인과 부드러운 분위기에 맞지 않아 제외.
2. 밝음/어두움 선택 기능: 사용자 요청보다 범위가 넓고 관리할 상태가 늘어 제외.
3. Discord 화면 구조 전체 복제: 채팅 서비스와 다른 일정 조율 흐름이므로 제외.

## 근거 · 증거 (Rationale & Evidence)
2026-11-16 사용자 지시, 기존 밝은 실제 앱 캡처, 현재 AppShell/공통 CSS/FullCalendar 설치 패키지 palette.css. Steam 공식 IStoreService 문서에는 이미지 반환 필드가 없다. 기존 코드는 선택적 image_url만 저장/표시하여 실제 목록 동기화만으로는 커버를 얻지 못한다. GameCover에서 유효한 앱 ID로 공개 스토어 CDN header 이미지를 파생하고 기존 명시적 imageUrl을 우선한다. CDN 경로는 보장된 Web API 계약이 아니므로 404/네트워크 실패는 같은 크기의 대체 UI로 처리하며 API/DB/동기화는 바꾸지 않는다. 출처: https://partner.steamgames.com/doc/webapi/IStoreService 및 https://partner.steamgames.com/doc/store/assets

## 결과 (Consequences)
- **좋은 점**: Discord에서 진입하는 사용자에게 익숙한 분위기와 일정 도구의 명확성을 함께 제공한다.
- **트레이드오프 / 위험**: 오류·배지·달력·native input 대비 회귀 가능. 본문4.5:1, 조작 경계3:1, 화면/기능 회귀를 확인한다.
- **되돌리는 법 (rollback)**: 이 변경의 정본 토큰과 CSS를 되돌리고 생성한다. DB·업무 상태는 변경하지 않는다.
