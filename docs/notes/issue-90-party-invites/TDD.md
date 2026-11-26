# TDD — 모집 초대 DM

## 1. 개요 / 범위 (Overview)

방장용 웹 입력, 서버 명령, Discord 개인 초대 메시지.

## 2. 기술 목표 (Goals)

R1–R3/A1–A4를 기존 모집과 알림 저장 구조에서 구현한다.

## 3. 배경 / 제약 (Context)

event_participations.left_at IS NULL은 현재 참가, discord_delivery_preferences의 consent_at·confirmed_at은 수신 준비를 나타낸다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

모집 상세 → 인증된 서버 함수 → 현재 방장과 대상 확인 → outbox → 기존 Discord 워커 → 해당 수신자의 DM → 기존 모집 상세.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

예정 모듈 events/invitations.server.ts는 후보 조회와 요청, events/notifications.ts는 전용 핸들러 등록, parties/$eventId.tsx는 방장 UI를 담당한다.

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

kind recruitment-invitation.v1, semanticKey event:<eventId>, recipientKey member:<targetMemberId>, payload {eventId,hostMemberId,targetMemberId}. 기존 outbox 고유키로 여러 탭·다른 요청 ID도 하나로 합친다. 준비 세대와 만료(24시간)를 저장한다. 별도 스키마 변경은 없다.

## 7. API / 상호작용 (API & Interaction)

listRecruitmentInvites(eventId,context), inviteRecruitmentMember({commandId,eventId,targetMemberId},context) 예정. 요청 시 세션에서 actor를 구하고 event 행 잠금 후 현재 방장과 모집 가능 상태를 확인한다. 변경 명령은 같은 트랜잭션의 existingCommand / saveResult를 사용한다. 같은 actor·commandId·입력이면 이전 {eventId,targetMemberId}를 돌려주며 다른 입력 재사용은 오류다. 새 commandId로 같은 회원을 다시 요청해도 outbox는 한 행이고 기존 접수 결과를 돌려준다. 권한은 재시도에서도 확인한다. 후보는 활성·수신준비·미참가·미초대 회원이다. 조회 DTO는 {candidates: {memberId,displayName}[], invitations: {memberId,displayName,state}[]}이다. 이름·회원 ID 순으로 정렬한다. 초대한 회원은 기록으로만 표시한다. 마감 뒤에도 방장은 초대 내역을 볼 수 있고 후보 목록은 빈 배열이 된다. state는 scheduled/leased/retry_wait를 pending(발송 대기), paused_readiness/paused_provider/blocked_unsupported_kind를 paused(발송 보류), delivered를 delivered(발송 완료), failed_terminal을 failed(발송 실패), cancelled를 cancelled(초대 종료)로 매핑한다. Discord 내부 오류 원문은 보내지 않는다. 재오픈된 final 모집은 시작 전만 허용한다.

## 8. 보안 · 성능 고려 (Security / Performance)

발송 시 현재 방장이 payload의 방장인지, 열린 모집·잔여 좌석·수신자 미참가와 대상 일치를 검사한다. 교체·마감·이미 참가한 경우 취소하며 기존 워커가 수신 준비·세대·재시도·만료를 처리한다. 현재 DB의 방장 Discord 숫자 ID만 <@ID>로 넣고 17~20자리 십진 숫자가 아니면 발송 취소한다. 게임명의 <와 >는 전각 문자로 바꾸고 @ 뒤에 U+200B를 넣어 게임 안의 사용자, 역할, 전체 멘션 형식을 깨뜨린다. DM 마지막 줄에 모집 보기와 기존 모집 상세 절대 URL을 평문으로 제공한다. 로그인 시 returnTo로 복귀한다. DM 전송은 allowed_mentions.parse 빈 배열을 유지한다. 수신자와 방장의 Discord ID는 웹 DTO에서 제외한다.

## 9. 테스트 전략 (Testing)

T1 PostgreSQL 테스트로 방장 권한, 대상 자격, 중복, 참가 인원 불변, 재오픈 상태 검증(A1,A3). T2 핸들러 및 전송 payload에서 수신자, 멘션, 같거나 다른 최소·최대 인원, 링크, 악성 게임명, 잘못된 방장 ID 취소, 최종 HTTP allowed_mentions.parse 빈 배열, stale 취소 검증(A2,A3). T3 웹에서 선택·전송 결과·비방장 제어 부재 및 기존 참가 진입을 검사한다(A1,A4).

## 10. 범위 밖 (Out of Scope)

DM 안에서 즉시 참가 처리, 추가 멘션 알림, 배포는 범위 밖이다.

## 11. 기각한 접근 (Alternatives Considered)

별도 Discord 클라이언트나 참가 명령을 추가하지 않고 기존 재시도 및 참가 검사를 재사용한다.

## 초대 DM 일정 표시 보완 (2026-11-26)

발송 시 기존 모집 조회에서 period_kind, period_starts_at, period_ends_at과 현재 final 제안의 starts_at, ends_at을 읽는다. 한국 시간으로 월은 연·월, 주는 시작일부터 배타적 종료 직전 날짜까지 표시한다. 확정 후 재모집은 한국 시간 시작·종료 일시를 우선하고 미정은 줄을 생략한다. 워커의 가짜 Discord HTTP 요청에서 주·월·미정과 자정을 넘기는 확정 일정을 검증한다. 스키마와 outbox payload는 그대로 사용한다.
