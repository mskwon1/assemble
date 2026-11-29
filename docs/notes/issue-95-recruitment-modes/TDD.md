# TDD — 모집 방식

## 1. 개요 / 범위 (Overview)

대상은 모집 생성과 일반 참가·확정 충원, 웹과 Discord의 목록·상세다.

## 2. 기술 목표 (Goals)

A1 호환 기본, A2 열람, A3·A4 서버 재검사. [PRD](PRD.md)

## 3. 배경 / 제약 (Context)

기존 inviteRecruitmentMember와 알림 outbox는 동일 트랜잭션으로 실행된다. 기존 참가 명령은 모집 행을 잠근다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

방장 초대 → 모집·계정 초대 행과 DM 발송 작업 저장 → 조회 시 참가 가능 여부 계산 → 쓰기 시 다시 검사.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

src/modules/events/service.ts, invitations.server.ts, src/server/events.functions.ts, 웹 모집 폼·목록·상세, Discord 명령과 등록 정의.

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

events에 NOT NULL 모집 방식과 기본값을 둔다. 초대 자격은 모집·계정 복합키로 저장한다. 기존 모집은 자유이므로 권한 백필이 필요하지 않다. 방장이 바뀌어도 발급된 초대는 해당 모집에서 유효하다.

## 7. API / 상호작용 (API & Interaction)

생성 시 생략한 방식과 명시적 자유는 같은 명령으로 재시도 가능하다. 자유 모집의 기존 command payload와 호환한다. invited 회원은 기존 준비·정원·시간 검사도 통과해야 한다.

## 8. 보안 · 성능 고려 (Security / Performance)

목록 SQL에서 현재 계정의 초대를 인덱스로 조회한다. joinEvent와 acceptFinalTime의 모집 잠금 안에서 초대 자격을 검사한다. Discord 버튼 식별자나 링크는 자격 증명이 아니다.

## 9. 테스트 전략 (Testing)

A1–A4를 DB·브라우저에서 확인한다. 일반/초대, 비초대/초대, 확정 후 충원, 참여 읽기 모델, 두 사용자, 명령 재시도와 Discord UI를 대조한다.

## 10. 범위 밖 (Out of Scope)

초대 모집도 서버 공유 여부는 기존 채널·예약 이벤트 설정을 따른다.

## 11. 기각한 접근 (Alternatives Considered)

권한을 DM 발송 결과나 링크 소지 여부로 판정하면 전달 실패와 공유 링크가 참가 자격을 바꾼다.
