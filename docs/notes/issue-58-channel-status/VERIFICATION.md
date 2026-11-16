# 검증 근거 — issue-58-channel-status

## 계획 검토

1차 독립 verifier FAIL: 생성에도 parse=[] 명시, 설정 변경/worker 경합 규칙의 선택지 제거 요구. TDD §6·7·9에 생성 허용 사용자 제한과 잠금 순서·활성 lease 거부·REST 직전 revision/대상 확인·token fencing을 명시했다. 2차 새 verifier PASS: 수정된 호출 제한·경합 계약과 실제 근거를 재검증. 나머지 템플릿·근거·커버리지·상태·민감정보는 충족.

## 구현 검증

최종 서버 전체 398개 통과(48 files). 전송/렌더러 19개, 핵심 DB 2개, 상태 전이·장애 DB 12개를 포함한다. 타입·전체 린트·빌드·production 시작/종료·디자인 동기화·diff 검사 통과. 최종 전체 브라우저 125개 통과(관리자 기능 5개 포함).

이전 재실행에서 기존 calendar 시험의 setup TRUNCATE가 deadlock으로 1회 실패(124개 통과)했으며 해당 시험 단독 및 최종 전체 125개 재실행은 통과했다. 이 결과를 숨기거나 기존 시험의 성공 조건을 약화하지 않았다.

기존 worker orchestration 시험 두 곳에서 새 poller 대역 누락을 발견해 주입했다. 게시 중지 후 권한 복구 재시도, 대상 변경 중 기존 binding 보호, PATCH 응답 불명 후 fingerprint 무효화 회귀를 추가했다.

관리자 화면 [데스크톱](screenshots/admin-desktop.png)·[모바일](screenshots/admin-mobile.png)을 실제 브라우저에서 캡처하고 확인했다. 공통 다크 토큰을 사용하고 가로 잘림 없이 설정·복구 항목에 접근한다. 캡처는 시험용 회원이다.

## 독립 구현 검토와 CI

독립 verifier PASS. 소스·PRD/TDD·마이그레이션·권한·멘션·복구를 대조하고 별도로 관련 4개 파일 33개 테스트를 승인된 격리 DB에서 실행해 통과했다. 개인 시간 비조회, 초기 미응답자만 호출, PATCH 무호출, 생성 결과 불명 보존, lease/target 검사, 서버 경계를 확인했다. 실제 제공자 검증 미완은 별도 항목으로 유지했다.

[GitHub CI](https://github.com/mskwon1/game-schedule-arrange/actions/runs/43853903129) PASS(7m). [PR #59](https://github.com/mskwon1/game-schedule-arrange/pull/59) main 병합 `6fcc405ea4dace21fe4cd60a1090647de48ba51f` 확인. 원본 소스 커밋 `299a383`, 계획 커밋 `6360de6`.

E2E가 자동 재생성한 기존 #36 스크린샷 6개는 작업용 worktree에서 복원해 이번 변경에 포함하지 않았다. 새 #58 캡처만 보존했다. 이 저장소의 기존 수동 migration journal 관례를 유지하며 과거 snapshot 재생성은 범위에 포함하지 않았다.

## 로컬 반영

canonical main을 `6fcc405`로 fast-forward하고 기존 개발 DB에 추가 마이그레이션만 적용했다(초기화 없음). 새 production 빌드를 localhost:3000에서 실행해 `/status` 200, 비로그인 관리자 경로 307을 확인했다. DB 조회로 채널 게시 기본값 false를 확인했다. 실제 발송 worker는 새로 시작하지 않았다.

## 실제 제공자

미실행. 메시지 생성·동일 메시지 갱신·태그 호출·중지의 실제 동작은 아직 확인하지 않았다. 기존 개발용 Quick Tunnel 공개 주소는 2026-11-16 DNS 해석 실패(curl exit 6)를 확인했다. 실제 링크 검증에는 새 HTTPS 주소가 필요하다.
