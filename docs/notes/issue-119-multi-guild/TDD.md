# 다중 서버 설계

## 1. 개요 / 범위 (Overview)
A1–A5를 하나의 배포로 제공한다. 사용자용 경로, 비동기 작업, 관리자·CLI를 모두 포함한다.
## 2. 기술 목표 (Goals)
기존 ID와 이력 보존, 원자적 서버 설정, 서버별 독립 권한, 다른 서버 식별자로 접근해도 공통 거부.
## 3. 배경 / 제약 (Context)
Supabase 런타임은 6543 transaction pooler, 마이그레이션은 direct/session. 전역 프로세스 환경의 변경이나 session SET에 의존하지 않는다. Interaction ACK 제한과 기존 서명·재시도·기한을 보존한다.
## 4. 상위 설계 / 데이터 흐름 (High-Level Design)
A1 전역 guild-install/guild-context 관리 명령 /어셈블설정은 일반 /약속과 분리한다. Discord 검증 서명·앱 ID·guild_id·호출자의 MANAGE_GUILD/ADMINISTRATOR, 선택 채널=명령 실행 채널, 텍스트 타입 및 해당 채널에서 봇의 실효 조회·발송·embed 권한을 확인한다. 다른 채널을 골랐으면 그곳에서 다시 실행하도록 비공개 안내. 초기 설정은 등록 전에서도 작동한다. 설정 결과 및 최초 관리자용 계정 전용 초대는 호출자에게만 보인다. 설치 관리자는 다른 서버의 권한을 얻지 않는다. 채널 변경은 기존 전송 중/현황판이 남았으면 안전한 종료 후 변경하게 하고 변경 즉시 과거 버튼·새 발송을 차단한다. 디렉터리 이름은 Discord에서 확인하고 접근 실패 때 서버 ID를 표시한다.
## 5. 핵심 모듈 / 컴포넌트 (Key Modules)
A2 Better Auth의 user/account/session은 전역. URL token → invitations.workspace_id → intent → OAuth subject 대조 → 가입 직전 봇 REST GET member(404 거절, 403/429/5xx 가용성 오류로 처리, 초대 미소모) → 트랜잭션에서 잠금·재검증. 일반·모집·관리자 초대 및 이미 다른 서버에 가입한 계정을 같은 경로로 처리. 기존 계정에 웹 관리자 role 자동 복제 금지. 생성한 관리자가 이미 해당 서버 회원이면 명시적 해당 서버만 승격. 웹에서 로그인 세션 기준 서버 목록을 가져와 검증한 서버 선택 값을 쿠키에 저장한다. 잘못된 선택·비활성 회원은 접근 불가. 첫 방문은 본인 소속 중 기본 서버 선택, 직접 링크에서 다른 서버 소속 정보 공개 금지. 계정 전환·서버 변경은 새 탐색으로 캐시를 비운다. 인증된 웹에서 변경 전에 대상 모집·회원과 서버를 다시 확인한다.
## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)
A3 guild_workspaces(id integer identity primary key, guild_id text unique, channel_id text, name text); 초기 row id=1, 실서버 ID는 기존 승인 설정과 대조한 일회성 seed. members, events, invitations에 workspace_id 도입, 기존 rows=1. members의 unique는 (workspace_id,auth_user_id)/(workspace_id,discord_subject). 이벤트 생성은 host의 서버를 상속. 부모와 회원을 함께 가진 참여·초대 및 이전 이벤트에 DB 복합 외래키/트리거로 같은 서버 보장, 단일 부모의 나머지 행은 소유권 상속. 서버별 관리자 설정 두 테이블은 id=workspace_id로 singleton 체크 제거. 개인 DM 동의와 관심은 서버별 member_id 유지. Steam 원천/가격·봇 전체 rate limit은 공통. 모든 운영 쿼리는 actor member 또는 신뢰된 부모로 서버를 도출. 목록/상세/캘린더/게임 관심자/멤버 후보와 모든 쓰기까지 확인. 토큰·신원 없는 관리 작업은 명시적 workspace 필수.
## 7. API / 상호작용 (API & Interaction)
A4 길드 명령과 자동완성, 후속 워커에 guild/channel 저장값과 member 소속을 대조한다. DM에는 guild_id가 없으므로 기존 활성 binding의 action key+original message/channel+수신자의 Discord subject로 서버별 member를 복원하고 서버명을 표시한다. 알림 outbox는 서버별 recipient와 원본 이벤트를 대조. 현황판/예약 이벤트 설정·관리자 조회·재시도 및 worker claim/발신은 binding의 workspace와 일치할 때만. 전역 Steam sweep은 한 번 실행한다. 다른 서버의 예약 이벤트나 게시물에 cleanup/retry가 전달되지 않도록 origin, lease 및 revision을 확인한다.
## 8. 보안 · 성능 고려 (Security / Performance)
첫 설정과 최초 관리자 토큰은 한 트랜잭션에서 서버별 잠금·subject 바인딩·만료. 예전 멤버의 대기 초대가 새 서버로 연결되지 않게 한다. 세션은 자격을 담지 않고 매 요청 해당 서버의 활성 membership을 확인한다. 승격은 서버별. DB 쿼리는 parameterized. 기존 서버 외 타 서버 설정은 호환 배포·검증 전에 개방하지 않는다. 테스트용 mock/테넌트 fallback은 운영 사용 불가.
## 9. 테스트 전략 (Testing)
A1–A5 수용기준별 로컬/운영 표에 실행 결과·환경·증거를 기록한다. 로컬 두 guild에서 같은 사용자·다른 역할, 외부인, 대상 member/event/초대 ID 교차 조회와 정상 흐름, 잘못된 채널·중복 호출·재시도·기존 DM, 관리자 설정과 공개 작업 격리를 실행. 데이터 백업을 암호화하여 저장하고 격리된 빈 DB에 복구한 뒤 이관을 리허설한다. 구버전과 호환되는 확장 후 B 등록을 닫은 상태에서 웹/워커 교체, 기존 in-flight drain과 A의 데이터/행 수/관계 대조 뒤 개방한다. 복원·리스/작업·외부 발송 이력을 대조하지 않은 운영 DB 덮어쓰기는 금지한다. 운영 전체 목록은 기존 유즈케이스 목록 및 신규 가입·설정·전환·격리와 이전 카드/채널 전환까지 포함한다. 실제 발송은 허용 계정·채널만.
### 독립 검토 후 확정한 경계

T1. 일반 /약속과 /어셈블설정 모두 guild-install/guild-context 전역 명령으로 개별 upsert한다. 기존 서버의 동명 guild command는 전역 목록과 실제 제공을 대조한 뒤 같은 앱이 소유한 /약속만 이전한다. 기존 관련 없는 명령은 보존한다. 등록 재실행은 같은 정의를 복원한다. 신규 서버가 생기기 전 전역 등록과 운영 코드가 일치해야 한다.

T1. 설정 경로는 원문 서명/앱/최대 바디/ACK 검증 뒤 회원 inbox 앞에서 전용 트랜잭션을 사용한다. 서명된 member.permissions, app_permissions, guild 채널 옵션 resolved와 실행 channel_id 일치로 권한을 증명한다. 외부 GET을 ACK 임계 경로에 두지 않는다. 서버 최초 설정의 관리자 Discord subject를 기록하고, 비공개 초대에 해당 subject와 admin 목적을 바인딩한다. 같은 interaction ID의 재전달은 부작용 없이 동일 성공 또는 재발급 안내를 반환한다. 응답 유실 시 같은 관리자가 새 interaction으로 재실행하여 미사용 이전 관리 초대를 회수하고 새 초대를 얻는다. 타 관리자의 동시 최초 설정은 행 잠금과 저장 subject를 대조하여 최초 초대를 가로채지 못하게 한다. 기존 admin이 있는 첫 서버는 초대 재승격 대상에서 제외한다.

T2–T3. 서버별 웹 RPC는 현재 화면에 바인딩한 workspace ID를 전송하고 로그인 사용자가 그대로 해당 workspace의 활성 회원인지 확인한다. 선택 쿠키는 최초 화면 기본값 또는 비교용이다. 특히 대상 없는 POST(새 모집, 관심, 초대, 관리 설정)는 다른 탭에서 쿠키가 바뀌었어도 A에서 B에 쓸 수 없다. 헤더/컨텍스트가 없는 멀티 서버 쓰기는 재선택을 요구한다. 서버 선택 자체는 해당 사용자 소속에 한해 허용. 과거 /parties/:id 링크는 인증 계정 소속과 대상 서버를 함께 확인한 뒤 원래 서버로 진입/명시 전환을 제공한다. 비회원에게 존재 여부를 노출하지 않는다. 초대 대상 workspace로 인증이 완료된 뒤 선택을 맞춘다. auth.ts의 세션 생성 조건은 전역 COUNT=1에서 EXISTS로 교체. A와 B 모두 가입한 사용자의 로그아웃·재로그인, 동일 브라우저 두 탭으로 신규 모집/관심/초대/관리 토글, B에서 열어 본 기존 A DM 링크와 외부인 경로를 시험한다.

T3–T5. 기존 서버 외부 ID/채널은 권한 있는 배포자가 지정한 값과 기존 설정·바인딩을 비교해 실제 소속을 초기화한다. 기존 인덱스/UUID와 새 ID 시퀀스 및 첫 신규 서버의 ID 충돌도 리허설로 대조한다. 새로운 서버 개방 전 기존 Lambda·상시 worker와 관리 CLI 구버전을 배제한다. 일반 앱은 유효한 서버 바인딩 없이 legacy row를 다른 길드에 적용하지 않는다.

T2 검증 보완. 초대별 로그인 화면은 가입 요청 ID의 SHA-256 지문을 OAuth 시작 요청에 보낸다. 서버는 해당 지문의 HttpOnly 쿠키, 요청 ID와 초대의 유효 기간을 확인해 Better Auth의 서버 측 state에 저장한다. 일반 로그인은 남아 있는 초대 쿠키를 사용하지 않는다. 두 탭이 동시에 OAuth를 시작하면 브라우저는 SDK가 서명한 state 쿠키를 state별로 보관한다. 콜백 시 해당 쿠키를 SDK에 전달하여 서명, DB state와 일회성 검증을 거친다.

## 10. 범위 밖 (Out of Scope)
임의의 기존 서버에 무단 설치, 자동 탈퇴 감지용 상시 Gateway 운영. 가입 시점 및 인가된 사용자 진입점에서 검증하고 API 오류를 회원 부재로 기록하지 않는다.
## 11. 기각한 접근 (Alternatives Considered)
전역 env 교체, 인증 후 클라이언트 측 필터, 글로벌 관리자를 모든 서버에 전파하는 방식은 분리 요구를 충족하지 못한다.

### Discord 상호작용의 배포 직후 응답

운영에서 배포 직후 첫 명령을 발급하고 Lambda가 처리를 마치기까지 2,978ms가 걸렸다(#129). HTTP API v2의 정확한 POST /api/discord/interactions만 별도 지연 로딩 번들에서 처리한다. 로컬 웹 라우트와 같은 서명 검증·등록 명령·원본 메시지 처리를 공유한다. 일반 웹 요청은 기존 SSR로 전달한다. 전용 번들은 Nitro 렌더러를 가져오지 않는다. 외부 요청 헤더로 ACK 시한을 지정할 수 없으며 AWS가 계산한 절대 시한은 SDK 호출과 모듈 로딩 후에도 유지한다.

기존 512MiB 설정에서 버퍼 원본과 서명, 용량 한도, DB 커밋 후 ACK와 예약 복구를 검증한다. 신규 실행 환경에 들어간 첫 Discord 명령의 화면 응답, INIT·처리 시간, inbox 처리를 함께 대조한다. 설계 독립 검토 두 건에서 이 조건으로 PASS를 받았다.
## 설정 명령 이름 전환

운영 앱과 봇은 같은 Discord ID를 사용한다. 전역 설정 명령은 `/어셈블설정` 단일 이름으로 등록하고 동일 명령 ID를 유지한다. 지정 채널·권한 검사, 가이드 이미지 8장, 운영 명령과 비공개 설치 상태를 확인한다. 쿠키·헤더·도메인 전환 절차는 [단일 이름 전환 설계](../assemble-cutover/TDD.md)에 기록한다.
