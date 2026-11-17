# issue-64-undated-recruitment — 미정 모집과 설명

- **상태**: 완료
- **갱신일**: 2026-11-17
- **대상 레포**: game-schedule-arrange (개인 github.com)
- **브랜치**: `feature/issue-64-undated-recruitment` (base `main`) · **커밋**: 계획 `fd50149`, 구현 `4fbff20`, main `81a73a0` · **PR**: [#65](https://github.com/mskwon1/game-schedule-arrange/pull/65)
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#64](https://github.com/mskwon1/game-schedule-arrange/issues/64)

## 한 줄 요약
날짜 미정으로 먼저 모집하고 짧은 설명을 적으며, 방장이 기간을 정한 뒤 시간 조율을 시작한다.

## 문서
- [PRD](PRD.md): 사용자 요구와 수용기준
- [ADR-0001](ADR-0001-undecided-period.md): 미정 상태와 조율 시작 경계
- [TDD](TDD.md): 저장·명령·화면·검증 설계
- [TASKS](TASKS.md): 구현 단위와 확인 조건

## 핵심 결정 (요약)
- 미정 모집은 마감해도 기간을 정할 때까지 시간 입력 요청을 보내지 않는다(사용자 확정).
- 방장이 지정한 주·월은 참가자의 가능 시간 입력 범위이며 최종 약속 시간이 아니다(사용자 확인).
- 설명 500자·일반 텍스트·줄바꿈·생성 시 선택 입력, 미정을 생성 기본값으로 두는 것은 구현 기본안이다.

## 진행 / 다음 할 일
- 작성자 검증 완료: 서버421개, Chromium139개, 프로덕션 WebKit3개와 타입·린트·빌드·디자인 검사 통과. 독립 구현 검토 1차 PASS(별도 서버58개·브라우저3개). PR #65 CI 통과·main `81a73a0` 병합과 로컬 반영 완료. CI의 기존 채널 관리 시험1개는 재시도 통과한 제약을 기록했다.
- 실제 개발 DB migration0017 적용 후 기존 모집2개의 모든 필드 보존을 확인했다. 로컬 /status HTTP200, 비로그인 새 모집 HTTP307을 확인했다.
- 후속: 실제 Discord 검증은 중단 유지. 재개할 때 새 선택 옵션을 등록하고 실제 명령·전송을 확인한다.

## 부속 산출물 (선택)
- [VERIFICATION.md](VERIFICATION.md): 계획 독립 검토 PASS와 구현 후 검토 근거.

- [검증 기록](findings/validation.md): 중간 결과·최종 게이트·작업 사본 복구 근거.
