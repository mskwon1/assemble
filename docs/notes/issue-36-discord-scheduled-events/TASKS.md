# Task List — Discord 예약 이벤트 연동

- **작업**: issue-36-discord-scheduled-events
- **작성일**: 2026-11-05
- **입력 문서**: [PRD.md](PRD.md) · [TDD.md](TDD.md) · [ADR-0001](ADR-0001-one-way-events.md) · [ADR-0002](ADR-0002-durable-attempts-and-server-settings.md) · [실행 계약](IMPLEMENTATION-CONTRACT.md)
- **진행**: 1/2 완료

## 개요

T10·T11·T12·T13의 실제 상태 전이와 완성된 웹을 선행으로 한다. 사용자 구현 재개 요청 후 D04a → D04b 순서다. D01 명령/interaction 구현에 의존하지 않는다. W01은 D04a 웹을 검증하며 T14 출시는 D04b까지 통과해야 한다. D04b는 시험 주소를 사용할 수 있어 T14를 선행으로 요구하지 않는다.

## 태스크

### D04a — 저장형 이벤트 동기화와 웹 관리
- **상태**: [x] 로컬 구현·검증 완료 — 독립 구현 R2 PASS
- **설명(Overview)**: 앱의 현재 확정 상태를 별도 원격 리소스로 반영하고 사용자가 실패/복구 상태를 웹에서 확인한다.
- **산출물(Deliverable)**: 게시 설정·binding·job migration, 최종 확정/변경 hooks, REST adapter·worker batch, 상세/관리 UI, 실제 PG·HTTP 대역·브라우저 검증.
- **의존(Dependencies)**: T10a/T11/T12/T13의 로컬 구현과 검증(main `5380985`). 사용자 구현 재개 요청은 충족. 보강 소스/계약 독립 PASS 후 착수.
- **수용기준(Acceptance)**:
  - [x] AC01–AC03: 최종 확정만 생성, 변경/취소 정리, 새 제안 새 ID, 충원/탈퇴/양도 ID 보존, 미게시/지난 시작·rollback 시험.
  - [x] AC04: 중복/lease 회수/응답 유실/늦은 결과/생성 중 취소·재확정·marker 조회 0/1/복수 결과·관리 복구를 실제 PG와 제어된 HTTP로 시험. 결과 불명확 POST를 무조건 재전송하지 않음.
  - [x] AC05: 권한/429/401/5xx·원격 수정/삭제·상태 전이 경합·시작 뒤 재시도를 검증. 실패해도 앱 확정/DM 유지, 이벤트 처리 중 만기 DM의 정상 1분 내 시도 목표 검증.
  - [x] AC05–AC06: 공통 UI로 상세 상태/링크·조회 실패/재시도·게시 설정/중지/관리 복구 구현. 360/390/430px·PC·키보드·SSR/client navigation·직접 비회원/일반 회원 요청 검증.
  - [x] AC06: 서버 전체 노출 안내와 관리자 활성화, 설정 revision·guild 교체 차단·중지 후 cleanup·민감정보 비게시·최소 봇 권한 계약 검사.
  - [x] 전체 회귀·lint/typecheck·build·server boundary·design 생성 검사와 독립 소스/구현 검증 통과. W01에 웹 증거 전달.
- **참조(References)**: PRD AC01–AC06 · TDD §1–11 · IMPLEMENTATION-CONTRACT §1–8 · ADR-0001/0002 · API-RESEARCH.
- **범위 밖(Out of scope)**: 실제 제공자 성공 주장, Voice/Stage·다중 서버·역동기화·상시 Gateway.
- **팁(Tips)**: 기존 DM outbox에 가짜 recipient를 추가하지 않는다. IMPLEMENTATION-CONTRACT에 대조한 실제 T09–T13 명령과 공통 finalizer를 사용한다.

### D04b — 실제 시험 서버 검증과 운영 인계
- **상태**: [ ] 예정
- **설명(Overview)**: 공식 문서/대역과 실제 Discord의 권한·게시·취소·가시성이 일치하는지 확인한다.
- **산출물(Deliverable)**: 실행 기록·화면 확인·설정/복구 안내, 시험 이벤트 정리 결과. 비밀값/참가자 개인정보 제외.
- **의존(Dependencies)**: D04a, 한 시험 guild와 봇 Create Events 권한, 접근 가능한 HTTPS 앱 주소, 게시 범위를 확인한 관리자 설정과 시험 계정.
- **수용기준(Acceptance)**:
  - [ ] AC07/AC01–AC03: 미래 약속 최종 확정 → 생성·시간/웹 링크 확인 → 재조율·취소 → 새 제안 확정·새 ID 확인 → 전체 취소와 정리.
  - [ ] AC05–AC06: 시험용 봇 권한 변경·원격 수동 수정/삭제 후 실패/복구, 회원/비회원·서버 구성원별 실제 노출 범위 확인.
  - [ ] AC03/AC07: Interested를 바꿔도 앱 참가·동의가 변하지 않으며 기존 DM 준비/하루 전·1시간 전 예약 규칙이 유지되는지 확인. 네이티브 알림을 커스텀 DM의 증거로 쓰지 않음.
  - [ ] 실제로 시험한 결과와 대역만 검증한 응답 유실/경합을 구분하고 남은 차단 사항이 없을 때만 이슈를 닫음. W01/T14에 링크·권한·실패 복구 근거 전달.
- **참조(References)**: PRD AC07 및 AC01–AC06의 실제 제공자 경계 · TDD §7–9 · API-RESEARCH.
- **범위 밖(Out of scope)**: T14 배포/실기기·T15 운영 관찰 대체, 다른 서버/타인 이벤트 조작.
- **팁(Tips)**: 기존 개인 앱·봇을 사용한다. token을 문서나 PR에 붙이지 않는다. 설정이 없으면 실제 완료로 표시하지 않는다.

## 검증 (Task List가 TDD를 완전히 덮는가)

- 계획 연결: TDD §1–6/§10–11은 D04a, §7–9는 D04a와 D04b로 배분했다. AC01–AC07의 소유는 TDD §9와 위 체크리스트에 대응한다.
- [ ] D04a의 자동 검증 근거와 D04b의 실제 검증 근거를 모두 확보했다.

문서 작성·문서 검토만으로 구현 체크박스를 변경하지 않는다. 현재 1/2는 D04a의 실제 구현·독립 실행 검증 근거다. D04b는 미실행이다.

## 2026-11-06 착수 확인

- T13 landed 소스 대조와 현재 API/worker 경계 확인 완료. source-contract 독립 검토 R1 PASS를 받았다. ADR-0002를 채택하고 D04a 구현에 착수한다.
- 상태/서버, transport/worker, 웹의 파일 소유와 직접 검증은 IMPLEMENTATION-CONTRACT §8을 따른다. 별도 DB/브라우저 lease를 사용한다.
- D04b 실제 조건은 아직 충족하지 않았으며 #36을 자동으로 닫지 않는다.
- [x] 새 게시 작업에서 설명 보존, 긴 이모지·멘션·줄바꿈과 링크, 빈 설명·기존 작업 호환성, 공개 범위 안내를 검증한다.
