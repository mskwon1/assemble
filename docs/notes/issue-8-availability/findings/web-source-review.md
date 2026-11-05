# T08b 독립 소스 리뷰

- 날짜: 2026-11-05
- 검토자: `t08_source_review` (`code-reviewer`, 구현 작성자와 별도)
- 범위: T08b 실제 웹·Server Functions·홈/상세 연결과 관련 availability 조회 경계. T09 기능과 실제 제공자 수신은 포함하지 않는다.

## 최초 검토 — REQUEST CHANGES

1. **MEDIUM** — 홈이 시간 입력 요청 조회 실패를 빈 배열로 표시해 요청이 없는 것처럼 보이고 복구 행동이 없었다.
2. **MEDIUM** — `getAvailability`가 phase/closedAt보다 오래된 round를 먼저 판별해 취소된 공고에 새 회차 링크를 안내했다.

홈은 모집 목록과 요청의 결과·오류를 별도로 유지하고 요청 영역에 재시도를 추가했다. 재시도는 실제 네트워크 예외에도 pending을 해제한다. 서버는 종료 상태를 먼저 확인하며 교체 뒤 취소된 공고의 과거/현재 링크를 기존 실제 PG 시험에 추가했다. 기존 서버·시험의 형식 변경은 제외하고 각각 1줄 위치 이동과 4줄 회귀만 남겼다.

## 수정본 재검토 — APPROVE (소스 범위)

- 9개 파일의 요청 검증, server-only 경계, route의 실패/재시도·회차 이동·초안 보존과 달력 모델을 읽었다. 최초 두 지적이 해결됐고 추가 actionable finding은 없었다.
- 같은 실패 요청의 ID 유지, 새 초안의 새 ID, 반환된 새 round로 이동, 이전 초안의 자동 제출 차단을 확인했다.
- 개인·공통 구간은 같은 달력 모델을 사용하며 공통 표시는 읽기 전용·pointer-transparent다. 브라우저 일정 코드에 자격 증명과 DB/Node import가 없었다.
- 검토 범위의 `oxlint --deny-warnings`와 `git diff --check`를 직접 통과했다.

소스 승인은 전체 실행 검증을 대신하지 않는다. 당시 달력 pointer 실행은 진행 중이었으며, 이후 담당자의 실제 3개 시험 통과와 main의 전체 회귀·별도 verifier 판정은 VERIFICATION에 분리해 기록한다.

## 최종 작은 변경의 재검토

main의 새 홈 시험에서 SSR 직후 hydration 전 재시도 버튼을 누르면 handler가 아직 연결되지 않은 경계를 확인했다. 기존 effect에서 hydration을 기록하고 그 전에는 client-only 재시도 버튼을 잠갔다. 같은 독립 검토자가 이 변경과 실제 RPC 차단·재시도 시험을 재검토해 지적 없음, 소스 승인을 유지했다. scoped lint와 diff check도 통과했다.
