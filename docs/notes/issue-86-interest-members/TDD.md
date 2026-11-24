# TDD — 관심 회원 공개

## 1. 개요 / 범위 (Overview)

웹 선택 카드와 관심 게임 목록, 서버 조회와 관심 설정 응답.

## 2. 기술 목표 (Goals)

A1–A3를 기존 PostgreSQL 관계로 충족한다.

## 3. 배경 / 제약 (Context)

game_interests(member_id,app_id) 복합 기본키 및 members.status/display_name/profile_image_url을 사용한다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

활성 관심 행 → 게임별 정렬 JSON 집계 → InterestGame → InterestCard.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

interests.server.ts의 목록·단건·쓰기 후 조회, interests.ts의 DTO, routes/games.tsx와 기존 Avatar.

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

스키마 변경 없음. 같은 이름을 중복 제거하지 않고 회원 ID로 동률 순서를 안정화한다. 응답은 interestedMembers: {displayName,profileImageUrl}[]이며 interestCount는 명단 길이로 만든다.

## 7. API / 상호작용 (API & Interaction)

기존 게임 서버 함수의 세션 검사를 통과해야 한다. 동일 SQL 집계에서 현재 회원의 선택도 계산한다. 취소·비활성화 후 재조회 시 명단에서 즉시 제외한다.

## 8. 보안 · 성능 고려 (Security / Performance)

회원 ID와 Discord ID, 이메일은 명단 응답에서 제외한다. 게임 단위 그룹 집계로 N+1을 방지한다.

## 9. 테스트 전략 (Testing)

T1 DB에서 두 명·동명이인·취소·비활성·과거 행과 응답 필드를 검사한다(A1–A3). T2 웹에서 선택 카드·목록 및 취소 전후, 비회원 차단을 검사한다(A1–A3).

## 10. 범위 밖 (Out of Scope)

초대 DM 전송은 별도 기능.

## 11. 기각한 접근 (Alternatives Considered)

공개 명단용 테이블을 복제하면 취소나 프로필 변경 때 불일치할 수 있다.
