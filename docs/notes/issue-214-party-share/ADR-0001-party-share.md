# ADR-0001 모집 링크의 공개 응답

상태: Accepted

## 맥락 (Context)

[모집 가입](../issue-210-session-kakao/ADR-0003-party-entry.md)의 확인 절차를 유지하면서 미리보기 봇이 첫 응답만으로 카드를 읽어야 한다.

## 결정 (Decision)

비회원의 모집 상세에 기존 로그인 카드를 서버 렌더링한다. 공개 정보만 조회해 메타데이터와 서버 전용 PNG에 사용한다. 별도 테이블이나 이미지 인프라는 추가하지 않는다.

## 고려한 대안 (Alternatives)

봇 이름에만 의존하는 분기와 별도 공유 URL은 기존 주소의 동작 일관성을 해친다. 상세 API 재사용은 개인정보가 섞일 위험이 크다.

## 근거 · 증거 (Rationale & Evidence)

[기존 초대](../../../src/routes/invite/$token.tsx), [모집 상세](../../../src/routes/parties/$eventId.tsx), [공유 이미지](../../../src/modules/discord/share-image.server.ts), [공개 범위](PRD.md).

## 결과 (Consequences)

새 조회는 상태를 반영하지만 외부 서비스의 과거 캐시는 남을 수 있다. 장애 시 일반 카드로 대체한다. 이전 릴리스를 복원하면 기존 리다이렉트와 초대 이미지로 돌아간다.
