# ADR-0001-interests — 게임 단위 관심과 태그 캐시

- 상태: Accepted
- 날짜: 2026-11-24

## 맥락 (Context)

게임에 관심을 보이는 행동은 모집의 참가·시간 동의와 수명이 다르다.

## 결정 (Decision)

관심은 회원·게임 관계로 저장하고 커뮤니티 태그는 Steam 게임 단위의 한국어 스냅샷으로 저장한다.

## 고려한 대안 (Alternatives)

모집별 반응은 모집이 없는 게임을 표현하지 못한다. 회원별 태그 복제는 같은 게임에서 중복 조회를 만든다.

## 근거 · 증거 (Rationale & Evidence)

기존 웹 검색과 모집 선택기는 Steam app ID를 공유한다. Steam은 게임 페이지에 커뮤니티 태그를 표시한다. [Steam 태그](https://partner.steamgames.com/doc/store/tags)

## 결과 (Consequences)

태그를 가져오기 전에도 게임을 찾고 관심을 표시할 수 있다.
