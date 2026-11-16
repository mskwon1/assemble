# TDD — Discord 채널 응답 현황

- **작업**: issue-58-channel-status
- **작성일**: 2026-11-16
- **관련**: 브랜치 `feature/issue-58-channel-status` · 커밋 — · PR —
- **입력 문서**: PRD.md · 관련 ADR ([ADR-0001](ADR-0001-channel-snapshot.md))

## 1. 개요 / 범위 (Overview)

PRD AC1–AC7을 기존 웹·DM 흐름을 유지하며 구현한다. 아래 파일·테이블을 구현했다.

## 2. 기술 목표 (Goals)

한 event당 메시지 하나, 변경 시에만 PATCH, 재시작 중복 POST 방지, 현재 회차 응답만 집계, 시간 범위 조회 0회.

## 3. 배경 / 제약 (Context)

Node worker·PostgreSQL·TanStack Start를 유지하며 의존성을 추가하지 않는다. server-only 경계와 공통 UI를 재사용한다. source DB의 모집·참여·응답이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

관리자 활성화 → 설정 revision과 활성화 시각 저장 → worker가 활성화 후 회차가 생긴 event를 발견 → event별 유일 binding 생성 → 현재 event/round/participations/responses 조인 → 순수 renderer → fingerprint 비교 → lease 획득 → Bot REST create/PATCH → 결과 저장.

한 번 생긴 binding은 현재 회차·단계를 따라간다. 초기 발견은 availability 단계만 보지 않아 짧은 시간 안에 proposed/final로 바뀐 공고도 놓치지 않는다. 생성 단계가 availability가 아니거나 기한이 지났으면 초기 호출도 하지 않는다. 중지된 설정은 알려진 기존 메시지에 중지 본문과 빈 components를 PATCH한다. 생성 결과 불명으로 ID가 없는 binding은 정리 완료로 표시하지 않고 확인 필요를 유지한다. 같은 대상으로의 재활성화는 알려진 메시지의 정리가 끝난 뒤 허용하되 이 불명확 binding은 계속 보류하며 자동 생성하지 않는다. 관리자가 채널을 확인한 후 별도 중복 위험 승인 재게시를 선택한다.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 경로 | 책임 |
| --- | --- |
| src/modules/discord-channel-status/types.ts, render.ts | 브라우저 안전 DTO·순수 렌더러·한도·호출 제어 |
| src/modules/discord-channel-status/client.server.ts | channel 검증·Bot create/edit·오류 분류·timeout |
| src/modules/discord-channel-status/service.server.ts | 관리자 설정·복구·DB projection·binding |
| src/modules/discord-channel-status/worker.server.ts | reconcile·lease·POST 불확실성·retry |
| src/server/discord-channel-status.functions.ts | 인증 server functions |
| src/routes/admin/discord-channel-status.tsx | 설정·실패·재게시 UI |
| src/db/schema.ts, drizzle/ | 설정·binding 마이그레이션 |
| src/worker/index.ts | 독립 5초 poll loop |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

`discord_channel_status_settings`: singleton, enabled=false, revision, enabled_at, guild_id, channel_id, public_origin, rate_limited_until. `discord_channel_status_bindings`: event_id unique FK, 저장 대상 guild/channel/origin, message_id, applied_fingerprint, lease_token/expires_at, next_attempt_at, error_code, state, create_nonce, create_started_at, attempt_count. 생성 시도 불명은 message_id 없는 create_started_at/상태로 영속 판별한다. 명시적 재게시만 새 nonce로 초기화하며 중복 위험 승인 기록 시각·관리자를 보존한다.

현재 round의 responses를 현재 participation에 LEFT JOIN한다. submitted_at 유무만 읽는다. 정렬 joined_at/id. 탈퇴 제외, host 포함. 빈 제출은 완료. 개별 날짜·시간·범위 컬럼은 projection에 없다. game name은 길이 제한과 Discord 마크다운/멘션 escaping을 적용한다. 태그 ID는 Discord snowflake 검증을 통과한 DB identity만 쓴다.

기한이 지난 availability는 마감 문구와 상세 링크, proposed/final/cancelled/open은 각각 단계 문구와 상세 링크(취소·중지는 입력 불가). 최초 생성 외 새 회차는 알림 없이 같은 메시지 수정. 순수 payload에 현재 회차 식별도 fingerprint에 반영할 수 있으나 개인 시간을 포함하지 않는다.

설정/복구는 singleton 설정 행을 먼저 잠그고 대상 binding을 잠근다. 활성 lease가 있으면 변경을 거부한다. worker도 같은 잠금 순서로 lease를 획득하며 REST 호출 직전에 enabled·revision·저장된 guild/channel/origin을 다시 확인한다. 결과 저장은 lease token으로 fence한다. 만료 lease의 unresolved create는 attention으로 전환하고 자동 재생성하지 않는다. PATCH는 완전한 최신 본문·components로 멱등 재시도한다. PATCH 결과 불명이면 applied fingerprint를 지워 업무 상태가 예전 값으로 돌아와도 반드시 최신 본문을 다시 전송한다. 다른 대상으로 변경할 때는 불명확 생성도 남아 있지 않아야 한다. batch를 제한하고 next_attempt_at 순서로 공정하게 스캔한다.

## 7. API / 상호작용 (API & Interaction)

GET 관리자 설정/최근 binding 상태, POST expectedRevision 포함 활성화/중지, POST binding 복구(retry/recreate). 설정값은 현재 DISCORD_GUILD_ID·DISCORD_COMMAND_CHANNEL_ID·DISCORD_EVENTS_PUBLIC_ORIGIN(기존 fallback BETTER_AUTH_URL)을 사용하며 HTTPS origin만 허용한다. 활성화 시 GET channel이 같은 guild의 일반 text(type0)인지 확인한다. 봇 권한은 VIEW_CHANNEL·SEND_MESSAGES가 필요하다. 메시지는 embeds 없이 content와 link button을 사용한다.

POST message는 안정 nonce+enforce_nonce와 `allowed_mentions: {parse: [], users: participantDiscordIds}`를 명시한다. 최초 요청 당시 아직 제출하지 않은 참가자 ID만 users에 넣고 역할·@everyone·@here 호출은 금지한다. PATCH는 항상 allowed_mentions={parse:[]}이다. time-input 버튼은 기존 `/parties/:id/availability` 경로를 사용한다. 웹의 인증·참여 권한이 최종 기준이다.

오류: 429 retry_after(전역 pause 포함); PATCH network/5xx 제한 재시도; create timeout/network/5xx/malformed는 결과불명 attention; 401/403은 조치필요; PATCH404 삭제됨 자동 재생성 금지. 생성 결과 불명 또는 삭제는 중복 가능성을 확인한 관리자 재게시만 허용한다. provider raw body·토큰은 UI/로그에 출력하지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)

신원 노출을 관리자 화면에 안내한다. unknown name/게임 문자열로 호출이 생기지 않도록 escape+explicit allowed_mentions를 적용한다. 40명·본문 2,000자·Discord link/component 제한을 검증한다. DM·업무 transaction은 외부 API를 기다리지 않는다. 매 루프의 제한된 DB 조회와 fingerprint 비교 뒤 필요한 HTTP만 수행한다. 테스트 서버는 실제 bot token 없이 구동한다.

## 9. 테스트 전략 (Testing)

| AC | 검사 |
| --- | --- |
| 1 | 기본off·비관리자거부·revision·대상검증·활성화이전제외 DB/웹 |
| 2 | 수동/정원마감 발견·중복worker·같은messageID·create/PATCH 모두 parse=[] 및 create users 제한·역할/everyone 호출 금지 |
| 3 | draft/empty/currentround/leave projection·range 비조회·payload 비노출 |
| 4 | 단계/기한/회차/설정중지 변화 및 동일fingerprint skip |
| 5 | create 결과불명 재시작·삭제·401/403/429·PATCH retry·관리자 복구·설정/lease 경합과 REST 직전 revision/대상 확인·token fencing |
| 6 | 인원/길이/invalid identity·기존 웹 권한 |
| 7 | 단위/격리DB/E2E/typecheck/lint/build/production/design·독립 검토·실제제공자 분리 |

격리 DB는 사용자 승인된 `[::1]:55433/game_schedule_test`만 사용한다. 기존 migrate integration의 reset table 목록·journal 수를 갱신한다. 실제 provider 시험은 별도 기록하고 자동 시험 통과로 대체하지 않는다.

## 10. 범위 밖 (Out of Scope)

상세 가용 시간, 메시지 모달/버튼 업무 mutation, 대규모 pagination, 원격 메시지 adopt, 채널 자동 생성, 기존 예약 이벤트 정책 변경.

## 11. 기각한 접근 (Alternatives Considered)

ADR-0001의 enqueue 훅·회차별 게시·DM outbox 재사용·무조건 POST 재시도를 참조한다.
