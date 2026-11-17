# 계획 독립 검토 — 입력 UX 개선

- **판정**: FAIL
- **검토일**: 2026-11-17
- **검토 범위**: README.md · PRD.md · ADR-0001-input-controls.md · TDD.md · TASKS.md와 현재 입력 소비 지점

## 확인한 근거

- `git status --short`와 문서 원문: 계획 문서만 새로 추가되었고 README의 여섯 메타데이터 줄, PRD/TDD/TASKS 템플릿 섹션, ADR의 상태·대안·되돌리기 항목은 존재한다.
- `src/components/scheduling/availability-editor.tsx`: `AvailabilityRange[]`와 `onChange` 및 KST 변환 계약이 실제로 존재하며 TDD가 이를 보존 대상으로 적었다.
- `src/routes/parties/new.tsx`: 현재 제출이 `FormData`의 `monday`, `year`, `month`, `minimum`, `capacity`, `durationMinutes`를 읽는다.

## 2차 검토 — PASS

- **검토일**: 2026-11-17
- **검토 범위**: README.md · PRD.md · ADR-0001-input-controls.md · TDD.md · TASKS.md와 현재 입력 소비 지점

### 확인한 근거

- `README.md`: 상태·갱신일·대상 레포·브랜치/커밋/PR·FE 업무/마일스톤·기획 업무의 여섯 메타데이터 줄과 문서 연결이 존재한다. `docs/notes/INDEX.md`도 같은 요약·날짜·상태로 색인한다.
- `PRD.md §7–8` ↔ `TDD.md §5–9` ↔ `TASKS.md T1–T5`: 기간·가능 시간·인원/플레이 시간·기한·제안·게임 검색·모바일 및 AC1–6이 각각 구현 및 검증 태스크로 양방향 연결돼 있다. Discord 실제 검증을 범위 밖으로 명시했다.
- `src/routes/parties/new.tsx`: 현재 `FormData`에서 `monday/year/month`를 읽고 선택된 `periodKind`를 payload로 만든다. `TDD.md §6`은 새 controlled `weekValue/monthValue`와 선택 종류만 직렬화하는 어댑터, 종류 전환 시 commandId 초기화를 구체적으로 정의해 이전 값 혼입 위험을 해소한다.
- `src/routes/parties_.$eventId.availability.tsx`: `validDeadline`의 KST 파싱·미래 검사, 두 단계 확인과 `updateAvailabilityDeadline` 호출이 실제로 존재한다. `TDD.md §5`와 `TASKS.md T3`은 이 화면의 DeadlinePicker 적용 및 해당 제약 보존을 명시한다.
- `src/routes/parties_.$eventId.proposals.$proposalId.tsx`: `changeDeadline`가 KST 파싱 및 `deadlineAt <= view.startsAt` 상한을 검사한다. `TDD.md §5`와 `TASKS.md T3`은 이 별도 화면과 상한 보존을 명시한다.
- `src/components/ui/dialog.tsx`: native modal dialog를 실제 사용한다. `TDD.md §5`는 React Aria 팝오버를 modal 내부에 portal하고 Escape 우선순위·포커스 복원을 검증 대상으로 명시한다.
- `src/components/scheduling/availability-editor.tsx`: `AvailabilityRange[]`, `onChange`, KST 변환, 30분 단위/기간 검증이 존재한다. TDD는 이 외부 계약을 유지하고, 필요한 플레이 시간을 가능 시간의 상한으로 사용하지 않으며 자정/월말·여러 날 범위를 회귀 검증하도록 정했다.

### 판정 근거

계획은 구현 전에 필요한 값 어댑터, 두 기한 변경 진입점, native dialog 팝오버 경계, 기존 상태/API 계약 및 테스트 게이트를 모두 명시한다. 문서의 미검증 항목은 구현 후 AC5/AC6으로 남겨 두었고, 이를 이미 완료한 것으로 주장하지 않는다. 이번 변경은 문서와 INDEX만이며 앱 구현은 아직 시작하지 않았다.

### 다음 검증 조건

구현 시작 가능. 완료 판정에는 TDD §9의 실제 행동/E2E·SSR·모바일 증거, 타입·린트·빌드·디자인 동기화, 그리고 별도 최종 구현 검토가 필요하다.
- `src/routes/parties_.$eventId.availability.tsx`와 `src/routes/parties_.$eventId.proposals.$proposalId.tsx`: 응답 기한 변경 입력이 각각 존재한다.

## FAIL 사유

1. TDD §5는 `PeriodPicker`가 `value`/`onChange`만 가진다고 정의하지만, 모집 생성은 여전히 `FormData`로 `monday`, `year`, `month`를 읽는다. 어떤 컴포넌트가 어떤 hidden-free form control 또는 state-to-payload adapter로 이 세 값을 제출하는지, 주·월 전환 시 사용하지 않는 값이 어떻게 배제되는지가 없다. 이 상태로 구현하면 새 접근 가능한 입력이 화면상으로만 바뀌거나, 제출 payload가 비어 있을 위험이 있다.
2. TDD §5의 “availability/proposal route”는 실제로 서로 다른 두 응답기한 편집 화면을 정확히 식별하지 않는다. `src/routes/parties_.$eventId.availability.tsx`와 `src/routes/parties_.$eventId.proposals.$proposalId.tsx` 모두를 `DeadlinePicker` 적용 대상으로 명시하고, 각각의 최소/최대·기존 기한/제안 시작 시각 제약을 기존 검증 함수와 함께 보존한다고 적어야 AC3의 양방향 추적이 가능하다.

## 보완 후 재검토 조건

- TDD §5–7과 TASKS T2/T3에 위 두 adapter/route 계약과 해당 행동 테스트를 명시한다.
- README의 부속 산출물 설명을 이 검토 결과로 갱신한 뒤 새 verifier가 문서만 재검토한다. 앱 구현은 PASS 전까지 시작하지 않는다.
