# PRD — 관리자 초대·Discord 단일 로그인

- **작업**: issue-3-invited-kakao-members
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-3-discord-members` · 커밋 — · PR — · Dooray 업무 — · [GitHub #3](https://github.com/mskwon1/assemble/issues/3)

## 1. 문제 (Problem)

관리자가 초대한 사람만 Discord로 가입하고 동일한 프로필로 식별되도록 한다.

## 2. 배경 / 현재 동작 (Context)

계획 변경 #20에서 현재 목표를 전환했다. 이전 Kakao/별도 연결 계약은 history/에 보존하고 기존 구현·검증 결과는 과거 근거로만 사용한다. 이번 갱신은 구현 완료를 뜻하지 않는다.

## 3. 목표 (Goals)

관리자가 초대한 사람만 Discord로 가입하고 동일한 프로필로 식별되도록 한다.

## 4. 비목표 (Non-goals)

Kakao 로그인, 다른 로그인 계정 연결·자동 병합·이메일 인증/복구. 모집/일정 업무 기능은 해당 후속 작업이 소유한다.

## 5. 대상 사용자 / 페르소나 (Target / Personas)

- 초대된 친구와 방장, 개인 운영자. T01/T02의 직접 검증자는 개발자다.

## 6. 제약 (Constraints)

- 개인 github.com 저장소, 관리자 초대 전용, 한국 시간 표시. [현재 요구사항](../../requirements.md)을 따른다.
- 외부 자격 증명·실기기·실발송 확인은 로컬 대역 시험으로 완료 처리하지 않는다.

## 7. 요구사항 / UX (Requirements · Before → After)

| Before | After |
| --- | --- |
| Kakao 로그인과 별도 Discord 연결 | 관리자가 초대한 사람만 Discord로 가입하고 동일한 프로필로 식별되도록 한다. |

## 8. 수용 기준 (Acceptance)

- [ ] AC1: 유효 초대로 Discord identify-only 가입/로그인하며 provider ID와 Discord 사용자 ID로 같은 회원을 재식별한다. 이메일 권한 없이 callback·SSR·클라이언트 이동과 취소/실패 복귀를 검증한다.
- [ ] AC2: 만료·회수·일회 사용·동시 초대 소비를 실제 PostgreSQL로 검증하며 신규/pending은 유효 초대가 필요하고 기존 active 회원은 새 초대 없이 재로그인한다.
- [ ] AC3: 비초대·비로그인·비활성 회원의 직접 서버 호출을 거부하고 최초 관리자는 명시한 Discord subject만 승격한다. Discord 서버 역할로 서비스 가입/관리 권한을 부여하지 않는다.
- [ ] AC4: Discord 표시 이름·아바타와 대체 표시를 제공한다. Kakao/다른 제공자 로그인·계정 연결·이메일 인증/복구 경로를 닫고 기존 데이터 전환을 명시적으로 검증한다.

## 9. 성공 지표 (Success Metrics)

- AC1–AC4 각각에 재현 가능한 검증 근거를 남긴다. 미실행 항목은 별도로 표시한다.

## 10. 미해결 / 후속 (Open questions / Follow-ups)

실제 Discord 앱/시험 계정·승인된 DM 수신자는 설정 후 확인한다. 기존 실사용자 행이 있다면 Discord ID 소유 확인 없는 자동 이전/삭제를 하지 않는다. 계획 조정 이후 사용자가 구현 재개를 요청했다. 실제 제공자 검증은 설정이 준비되면 진행한다.

## 11. 결정 로그 (Decisions)

- [ADR-0002-discord-only-identity.md](ADR-0002-discord-only-identity.md): 현재 계약.
- 이전 ADR와 history/는 과거 결정/검증의 추적용이다.

## 서버별 Discord 표시 프로필 · 2026-12-04

- P1. 가입 즉시 해당 서버의 닉네임과 사진을 사용한다. 서버 전용 값이 없으면 Discord 전체 표시 이름·사진으로, 그마저 없으면 사용자 이름·Discord 기본 아바타로 돌아간다.
- P2. 기존 회원의 서버 프로필은 하루 한 번 확인하며 다시 로그인하지 않고 변경 사항이 모집·참가자·계정 표시와 초대 검색에 일관되게 반영된다. 회원 수와 제공자 상태에 따라 동기화가 지연될 수 있다.
- P3. 같은 계정의 서버별 프로필과 권한은 독립적이다. 조회 실패·탈퇴·서버 해제 때 마지막으로 확인한 표시 및 접근 상태를 보존한다.
