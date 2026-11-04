# 검증 근거 — 저장소 기반 마련

## 문서 게이트

- 날짜: 2026-11-04.
- 작성: 메인 에이전트. 검토: 별도 `verifier` (`repository_notes_verifier`).
- 결과: **PASS, 1라운드**.
- 범위: PRD·ADR·TDD·TASKS, AGENTS·CONTRIBUTING·ignore 규칙, 인용한 기존 문서와 스킬 템플릿.
- 확인: 실제 근거 파일, 템플릿 섹션·placeholder 0개, PRD AC1–AC5 ↔ TDD §9 ↔ T1–T4 연결, ADR 대안·rollback, 태스크 수용기준, 개인 프로젝트 분리.
- `python3 scripts/sync_design.py --check`: `Checked 2 artifacts; 18 color tokens.`
- 기존 docs 스냅샷 대조: 새 notes 디렉터리 외 기존 문서 본문 동일.
- 게이트 후 README·INDEX를 생성하고 아래 실행 확인을 수행했다.
- 동일 verifier의 완료 메타 보충 검토도 PASS: README 6줄, INDEX 동일 요약·상태·날짜, TASKS 4/4, ADR 불변, 개인 작성자·origin/main 추적을 확인했다. 남은 절차는 이 완료 기록의 커밋·push와 최종 HEAD 비교다.

## 실행 확인

- `gh api --hostname github.com user`: 개인 User 계정 확인.
- `GET /repos/{개인 계정}/game-schedule-arrange`: 초기 조회 404, 동명 기존 저장소 없음.
- `git init -b main`: 로컬 main 초기화.
- 작성자/커미터: 개인 GitHub 이름과 GitHub noreply 이메일을 저장소 로컬 설정에 적용했다. 초기 커밋의 실제 author/committer가 모두 해당 설정과 일치한다. 전역 설정은 변경하지 않았다.
- GitHub 생성 응답: `full_name=mskwon1/game-schedule-arrange`, `private=true`, `owner_type=User`, `default_branch=main`.
- 초기 커밋: `7d01cdc71e9c2110d10775a2878b4bad8e615b14`, 35개 파일. Git 초기 이력을 갖고 있지 않던 기존 요구사항·아키텍처·디자인·시안과 새 기록을 함께 보존했다.
- `git push -u origin main`: 성공, upstream `origin/main` 연결.
- `git ls-remote origin refs/heads/main`: 위 초기 커밋과 동일한 SHA 확인.
- `git check-ignore`: `.env`, `.env.local`, `node_modules/example.js`, `.omx/state/session.json` 제외 확인.
- 문서 15개의 로컬 링크·placeholder, README/INDEX 요약·상태·날짜, TASKS 진행 개수를 검사했다.
- `git diff --cached --check`: 초기 커밋 전 통과. 추적 대상 텍스트에서 인증 토큰·개인키·회사 GitHub/메일 호스트·개인 절대 경로 패턴을 찾지 못했다. 이는 선택한 패턴의 검사 결과이며 모든 종류의 비밀값을 자동 판별한다는 뜻은 아니다.

완료 상태 기록은 초기 커밋 뒤의 후속 커밋으로 보존한다. 그 커밋 자신의 SHA를 파일에 넣는 순환 갱신을 피하고 최종 로컬/원격 HEAD 일치는 실행 보고에서 확인한다.

## 미검증 범위

서비스 구현·배포, OAuth·Discord DM·Steam API 실제 연결, 패키지 호환 버전, 월 운영비는 이번 작업에서 검증하지 않았다. 관련 기술 선택은 [아키텍처](../../architecture.md)의 추천안과 연동 시험 항목을 따른다.

## 빈 메타 필드

회사 FE/기획 업무·마일스톤은 개인 프로젝트에 적용되지 않아 `—`다. 초기 저장소 설정은 PR 없이 main에 커밋하며 실제 커밋은 작업 README에서 참조한다.
