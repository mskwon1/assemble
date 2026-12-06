# 새 컴퓨터에서 작업 이어가기

2026-11-30 기준 자유·초대 모집의 최초 구현은 [PR #105](https://github.com/mskwon1/assemble/pull/105)에, 이어진 서버 멤버 가입·모집 통합 초대와 Discord 카드 갱신은 [PR #110](https://github.com/mskwon1/assemble/pull/110)에 기록했다. 검증 근거와 이후 작업 상태는 [작업 색인](notes/INDEX.md)에서 확인한다.

## 12월 1일 운영 환경

공개 웹과 Discord 로그인 주소는 https://assemble.mskwon.in 이다. Discord Interactions Endpoint는 `https://fin3s0o22l.execute-api.ap-northeast-2.amazonaws.com/api/discord/interactions`이다. 운영 Lambda 3개는 SSM SecureString `/assemble/prod/runtime`의 버전 1을 사용한다. 로컬 개발·테스트는 Docker의 `assemble`과 `assemble_test`를 사용하고 운영은 서울 Supabase에 연결한다. [전환 검증 기록](notes/assemble-cutover/README.md)

## AWS 첫 배포

2026년 12월 1일부터 서버별 운영 버전이 배포됐다. 신규 설치는 https://assemble.mskwon.in/install 에서 시작한다. 서버 관리 권한이 있는 사람이 사용할 텍스트 채널에서 `/어셈블설정`을 실행한다. 기존 한판하자 서버와 테스트채널은 워크스페이스 1로 유지한다. 운영 코드의 기준 브랜치는 `main`이며 Terraform의 `enable_workspace_registration` 값은 운영에서 `true`다. [PR #120](https://github.com/mskwon1/assemble/pull/120) · [PR #118](https://github.com/mskwon1/assemble/pull/118) · [운영 검증표](notes/issue-119-multi-guild/ACCEPTANCE.md)

운영 주소는 https://assemble.mskwon.in 이다. AWS 서울 Lambda와 Supabase 서울 DB로 첫 배포를 완료했다. [실제 배포 결과](notes/issue-117-serverless/FIRST-RELEASE.md) · [후속 배포 절차](../infra/aws/README.md)

## 11월 30일 결정과 구현

최종 확정된 이전 약속 상세에서 방장이 **같은 멤버로 다음 약속 만들기**를 선택할 수 있다. 새 회차의 기간을 정하면 기존 참가자와 새 시간을 조율한다. [후속 약속 작업 기록](notes/issue-111-follow-up/README.md)

모집 방장은 지정 Discord 서버 멤버를 검색하고, 미가입자에게 계정 전용 가입·모집 링크를 전달한다. 발송된 초대 DM의 원본은 모집 상태와 인원을 따라간다. [초대·카드 검증 기록](notes/issue-108-guild-recruitment/VERIFICATION.md)

방장은 자유 모집과 초대 모집을 선택한다. 모든 활성 회원이 두 유형의 모집을 볼 수 있고, 초대 모집의 일반 참가와 확정 후 충원은 해당 모집에 초대된 계정만 가능하다. 기존 모집과 유형을 생략한 새 모집은 자유 모집이다. 웹과 Discord에서 같은 규칙을 사용한다. [모집 방식 작업 기록](notes/issue-95-recruitment-modes/README.md)

실연동 점검에서 발견한 예약 이벤트, 명령 등록·응답, 초대 DM, Steam 동기화 문제는 별도 이슈 #96–104로 추적한다. 수정 후의 검사 결과는 [실연동 재검증](notes/issue-95-recruitment-modes/VERIFICATION.md)에 기록한다.

## 이미 정해진 제품 동작

- **회원과 게임.** 친구들끼리 쓰는 개인 서비스다. 관리자 또는 모집 방장의 초대를 받아 Discord로 로그인한다. 웹에서 핵심 흐름을 끝낼 수 있고 Discord 명령과 DM으로도 일부 작업을 할 수 있다. Steam 게임 검색은 주요 게임의 한글명·별칭과 Steam 동시접속자 수를 활용한다. 서비스 내 모집 빈도는 정렬에 쓰지 않는다. 웹에서는 확보한 한국 가격·할인·커뮤니티 태그를 표시한다. 관심 회원의 이름과 프로필은 로그인한 활성 회원끼리 볼 수 있고, 관심 표시는 참가나 DM 발송을 일으키지 않는다. [제품 요구사항](requirements.md) · [관심 회원 공개](notes/issue-86-interest-members/README.md)
- **모집과 일정.** 방장이 게임, 플레이 시간, 방장 포함 최소·최대 인원을 정한다. 설명을 쓸 수 있고 예정 날짜·주·월은 미정으로 둘 수 있다. 선착순으로 받고 정원이 차면 자동 마감한다. 방장은 최소 인원 미달이어도 마감할 수 있다. 기간 미정이면 마감 뒤 방장이 기간을 정할 때까지 시간 입력을 기다린다. [모집과 미정 일정](notes/issue-64-undated-recruitment/README.md)
- **시간 조율.** 참가자는 30분 단위로 가능한 시간을 제출한다. 공고의 플레이 시간만큼 연속된 구간이 필요하고, 가능한 시간이 없다고 응답할 수도 있다. 시간 입력 기한은 기본 24시간이며 방장이 바꿀 수 있다. 기한이 지나도 미응답은 미응답으로 남는다. 방장의 제안은 본인 동의로 기록되고 나머지 현재 참가자가 모두 동의하면 확정된다. 거절하면 시간을 다시 받고 제안한다. 확정 뒤 빈자리를 채울 때는 새 참가자가 확정 시간에 동의한다. 방장은 다른 참가자에게 역할을 양도할 수 있다. [시간 입력](notes/issue-8-availability/README.md) · [전원 동의](notes/issue-9-proposal-consent/README.md) · [충원](notes/issue-11-recruitment-reopen/README.md) · [방장 양도](notes/issue-13-host-transfer/README.md)
- **직접 초대.** 방장만 DM 수신 준비를 마친 친구를 골라 초대한다. 같은 모집에서 같은 친구에게는 한 번만 보내고 자리는 실제 참가할 때 배정한다. DM에는 방장 멘션·게임·최소/최대 인원·모집 링크가 들어간다. 예정 날짜·주·월이 있으면 그 기간을, 확정 후 충원이면 한국 시간 시작·종료를 싣는다. 미정이면 일정 줄을 생략한다. [초대 설계와 검증](notes/issue-90-party-invites/VERIFICATION.md)

## 11월 29일 인계 당시의 검증 범위

이 표는 첫 실연동 점검 전의 기록이다. 11월 30일에 다시 실행한 흐름과 잔여 제약은 [최신 검증 기록](notes/issue-95-recruitment-modes/VERIFICATION.md)을 기준으로 한다.

| 확인한 내용 | 남은 확인 |
|---|---|
| 실제 Discord 로그인, 로그아웃 후 승인 취소 복귀, 최초 테스트 DM 수신과 확인을 마쳤다. 실제 두 참가자의 제안 DM 동의와 최종 확정도 기록돼 있다. | 수신 동의 철회·재동의 뒤 새 링크의 확인 상태가 최종 저장됐는지, 제안 거절 후 재조율과 만료 버튼이 실제 Discord에서 어떻게 동작하는지는 해당 이슈 기록에서 이어간다. [로그인](notes/issue-3-invited-kakao-members/README.md) · [DM 수신](notes/issue-4-discord-readiness/README.md) · [Discord 제안 버튼](notes/issue-23-discord-proposal-actions/VERIFICATION.md) |
| 확정 일정과 하루 전·1시간 전 알림의 예약을 검증했다. 채널 현황은 참가자별 제출 여부를 한 메시지에 갱신하도록 구현했다. | 예약된 DM의 실제 수신, 채널 메시지의 최초 태그·갱신, Discord 예약 이벤트의 실제 게시·변경·취소는 별도 확인 대상이다. 채널·포털 실기 검증은 사용자가 미뤄 둔 상태다. [예약 알림](notes/issue-10-calendar-reminders/README.md) · [채널 현황](notes/issue-58-channel-status/README.md) · [예약 이벤트](notes/issue-36-discord-scheduled-events/README.md) |
| PR #93에서 서버 테스트 488개, 초대 DM 전용 시험 9개, 타입 검사·린트·빌드와 GitHub CI가 통과했다. | 실제 Discord 앱에서 새 초대 DM의 멘션·일정 표시는 미확인이다. 운영 배포도 남아 있다. [검증 기록](notes/issue-90-party-invites/VERIFICATION.md) |

## 새 컴퓨터로 옮길 것

1. 개인 GitHub 계정으로 저장소를 clone한다. 코드, DB 마이그레이션, 디자인, 테스트, 이슈별 결정 기록은 Git으로 받는다. Node 22.18.0과 pnpm 10.17.1이 CI 기준이다. Docker Compose에는 개발 DB(55432)와 테스트 전용 DB(55433)가 있다. 설치·실행 순서는 [로컬 개발 안내](development.md)에 있다.
2. 자동 테스트는 실제 Discord·Steam 자격 증명 없이 실행할 수 있다. 실제 연동에는 저장소에서 제외한 `.env.local`을 안전하게 옮기거나 새 컴퓨터에서 설정한다. 새 Compose에서는 두 DB 주소를 [.env.example](../.env.example)의 포트와 맞춘다. 기존 컴퓨터의 IPv6 전용 테스트 주소나 임시 터널 주소를 그대로 쓰지 않는다.
3. 기존 회원·모집·DM 수신 확인 상태까지 이어가려면 **개발 DB**를 별도로 백업·복원한다. 빈 개발 DB로 시작하면 최초 관리자 초대 절차부터 진행한다. 웹은 `pnpm dev`, DM 발송 등 백그라운드 작업은 별도 터미널에서 `pnpm worker:dev`로 실행한다. 새 공개 HTTPS 주소를 쓸 때는 앱의 기준 주소, Discord OAuth 콜백과 Interactions Endpoint를 함께 맞춘다. [외부 연동과 최초 관리자](integrations.md) · [개발용 HTTPS](development-https.md)
4. 새 Codex 세션에서는 이 저장소를 작업 폴더로 연다. 대화 원문, 기존 세션의 실행 상태, 컴퓨터에 개인 설치한 스킬·플러그인은 Git에 포함되지 않는다. 이 문서와 [저장소 작업 규칙](../AGENTS.md)이 대화를 이어가기 위한 출발점이다.

## 작업 방식과 설계 기준

개인 github.com 이슈 → 저장소 안의 이슈별 dev-notes(PRD·ADR·TDD·TASKS) → 독립 설계 검토 → 작업 브랜치 구현·검증 → PR·CI·병합 순서로 작업해 왔다. 이슈별 상태의 기준은 해당 작업 README다. 웹은 TanStack Start, 인증은 Better Auth·Discord, 저장소는 PostgreSQL, 비동기 알림은 별도 워커를 사용한다. 운영비 목표는 월 1만~2만 원이고 배포 설계는 Railway의 웹·워커·DB 구성이다. 화면은 Discord풍 다크 테마, 공통 컴포넌트, DESIGN.md의 여백·색상 기준을 따른다. [개발 절차](../CONTRIBUTING.md) · [아키텍처](architecture.md) · [디자인 기준](../DESIGN.md) · [공통 UI](design/components.md)

기획 초기에 비교한 한국 일정 서비스는 [요구사항의 유사 서비스 조사](requirements.md), Sesh를 포함해 비교한 해외 Discord 봇은 [Discord 봇 비교 기록](notes/issue-36-discord-scheduled-events/BOT-COMPARISON.md)에서 확인한다.
