# ADR-0002: 생성 시도 receipt와 서버 게시 설정의 구체화

- **상태**: Accepted
- **날짜**: 2026-11-06
- **작업**: issue-36-discord-scheduled-events · 브랜치 `feature/issue-36-discord-events`
- **관련**: 커밋 — · PR —

## 맥락 (Context)

T13이 main에 병합돼 실제 확정/변경 경계가 준비됐다. ADR-0001은 원격 응답 유실을 무조건 재전송하지 않고 조정하도록 정했다. lease가 바뀐 뒤 원격 ID가 도착해도 보존할 기록과, 설정 중지/확정 경합을 구현 가능한 저장 계약으로 구체화해야 한다.

## 결정 (Decision)

설정·binding·job과 별도로 immutable 요청 정보 및 관찰 결과를 담는 attempt receipt를 저장한다. POST 시작을 먼저 commit하고, 늦은 결과는 현재 lease의 업무 상태를 덮지 않고 receipt에 남긴다. 현재 worker가 이를 채택하거나 정리한다. 이전 미확인 생성이 있으면 다음 binding 생성을 막고 관리자가 위험을 확인한 경우에만 재생성 예외를 허용한다. 원격 대상별 cleanup operation key로 추가 ID도 추적한다.

업무/worker는 event→settings FOR SHARE→binding→job/attempt 순서를 지킨다. 설정 중지는 settings FOR UPDATE→binding/job이며 event를 역순으로 잠그지 않는다. KEY SHARE는 일반 enabled UPDATE를 막지 않으므로 쓰지 않는다.

단일 DISCORD_GUILD_ID와 서버 소유 공개 origin을 설정 revision에 저장한다. 공개 origin은 DISCORD_EVENTS_PUBLIC_ORIGIN 또는 BETTER_AUTH_URL의 검증된 HTTPS origin이다. 환경 변경은 재확인 대상으로 취급하고 기존 binding cleanup은 유지한다. 봇 신원은 실제 token 응답으로 검증한 뒤 원격 쓰기에 사용한다. 게시 활성화와 실제 연결 성공을 구분한다.

기존 provider control의 공개 API를 그대로 재사용한다. non-global 이벤트 rate limit은 이벤트 호출만 보수적으로 늦춘다. 새 SDK/상시 서비스와 불필요한 DM 리팩터링은 추가하지 않는다.

## 고려한 대안 (Alternatives)

1. job의 create_started boolean만 사용: lease 교체 뒤 늦은 결과와 새 시도를 구분하기 어려워 기각한다.
2. 모든 오류 뒤 POST 재시도: 기존 ADR-0001의 중복 방지 의미를 깨므로 기각한다.
3. 요청 Host로 공개 URL 생성: 배포/프록시/요청에 따라 게시 링크가 달라질 수 있어 서버 설정을 사용한다.
4. DM provider control 전체 재구성: 이미 필요한 공개 API가 있어 현재 범위에는 불필요하다.

## 근거 · 증거 (Rationale & Evidence)

main 5380985의 공통 finalizer와 provider control exports, worker 병렬 루프를 읽었다. 독립 architect의 읽기 전용 자문에서 attempt 분리와 predecessor gate를 권고했고, 후속 확인으로 FOR SHARE 및 공개 origin snapshot을 구체화했다. API-RESEARCH의 2026-11-06 공식 문서 확인은 생성 idempotency가 문서화되지 않았고 SCHEDULED/ACTIVE 종료 전이가 다름을 재확인했다. 실제 API 성공을 뜻하지 않는다.

## 결과 (Consequences)

- **좋은 점**: crash·lease 회수·늦은 응답을 감사하고 자동 중복 생성을 억제한다. 기존 DM 동작을 유지한다.
- **트레이드오프 / 위험**: 저장 표와 복구 상태가 늘며, 원격 결과가 불명확하면 관리자 확인이 필요하다. 설정 활성화만으로 권한/게시 성공을 보장하지 않는다.
- **되돌리는 법 (rollback)**: 게시를 중지해 새 의도를 막고 모든 확인된 ID와 미확인 attempt를 조정·정리한다. 정리 전에는 표/receipt/토큰 접근을 제거하지 않는다. 앱 약속과 DM은 유지한다.
