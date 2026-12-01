# ADR-0001 — 서버별 회원과 공유 데이터베이스

상태: Accepted

## 맥락 (Context)
Discord 계정은 여러 서버에서 역할과 참가 이력이 다르다. 기존 서비스는 ORM과 직접 SQL을 함께 쓴다.
## 결정 (Decision)
서버 디렉터리 guild_workspaces, 내부 정수 workspace_id, 기존 첫 서버 id 1. 회원 UUID는 서버별 회원권이다. 인증 계정과 Steam 카탈로그를 공유한다. 인증된 계정과 서버별 회원 UUID를 함께 확인한다. PostgreSQL 제약과 서버 코드가 접근 경계를 형성한다.
## 고려한 대안 (Alternatives)
서버별 스키마는 public을 명시한 외래키와 transaction pooler, 단일 journal로 인해 별도 운영이 필요하다. 서버별 AWS 복제는 사용자 전환과 공통 카탈로그를 복잡하게 한다.
## 근거 · 증거 (Rationale & Evidence)
src/db/schema.ts, src/modules/identity/service.ts, src/modules/events/service.ts, src/modules/discord/interactions.server.ts 및 drizzle/0016_discord_channel_status.sql의 단일 서버 가정을 확인했다.
## 결과 (Consequences)
기존 UUID를 유지한다. 서버 B 쓰기가 시작된 후 기존 단일 서버 바이너리를 사용하면 안 된다. 실패 시 등록/유입·발송을 차단하고 격리를 유지하는 호환 버전으로 복구한다.
