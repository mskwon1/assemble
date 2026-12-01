# 팟모집 (Party Assemble)

영문 식별 표기는 `party-assemble`입니다.

**새 컴퓨터에서 이어서 작업할 때는 [프로젝트 인계 문서](docs/HANDOFF.md)부터 읽으세요.** 최근 결정, 다음에 확인할 질문, 실제 Discord 검증과 환경 이전 절차를 모았습니다.

관리자가 초대한 친구들이 Steam 게임을 정하고, 가능한 시간을 모아 전원 동의로 약속을 확정하는 개인 프로젝트입니다. T09의 제안·전원 동의와 T10a의 캘린더·예약 알림을 병합했으며, T11 재모집·빈자리 충원과 실제 Steam 연동 검증을 완료했고 T12 확정 시간 변경과 T13 방장 양도까지 완료했습니다. Discord 예약 이벤트 연동과 명령 수신 기반은 로컬 구현·자동 검증을 마쳤으며, 실제 서버 연동 검증은 남아 있습니다. 웹 전체 흐름·반응형 검증은 PR #48로 완료했고, Discord 모집 명령도 PR #49로 로컬 구현·자동 검증을 마쳤습니다. DM 일정 동의·거절도 로컬 구현·독립 검증을 마쳤으며 실제 Discord 화면·HTTPS 검증은 남아 있습니다. 실제 예약 DM 수신 검증은 남아 있습니다. Discord 초대 로그인과 첫 DM 수신·확인은 실제 환경에서 확인했으며, 알림 예외 흐름·배포 검증은 남아 있습니다.

[개인 GitHub private 저장소](https://github.com/mskwon1/game-schedule-arrange)에서 코드와 기록을 함께 관리합니다. 회사 업무 시스템과는 연결하지 않습니다.

- [Discord 전환 계획](docs/notes/issue-20-discord-first-plan/README.md): 단일 로그인·빠른 명령·완성형 웹과 재개 순서
- [Discord 예약 이벤트 연동](docs/notes/issue-36-discord-scheduled-events/README.md): 확정 일정 게시·변경/취소 동기화, 로컬 구현·검증 완료와 실제 시험 준비
- [채널 응답 현황](docs/notes/issue-58-channel-status/README.md): 참가자 태그·제출 여부 공유와 자동 갱신 (구현·자동 검증 완료, 실제 채널 확인 대기)
- [웹과 Discord의 기능 계약](docs/surfaces.md): 웹 필수 기능과 품질·검증 기준
- [작업 기록 색인](docs/notes/INDEX.md): 작업별 PRD·ADR·TDD·TASKS와 진행 상태
- [MVP 작업 계획](docs/notes/20261104-mvp-delivery/README.md): T01–T15와 D01–D04/W01, 총 20개 작업의 의존성·완료 조건
- [구현 이슈 연결표](docs/notes/DELIVERY.md): 이슈 번호와 dev-notes·의존 관계
- [외부 연동 설정 안내](docs/integrations.md): 개인 Discord 앱·Discord 봇·Steam API 준비
- [로컬 실행과 검증](docs/development.md): 설치, 개발 DB, 웹·작업자 실행과 프로덕션 검사
- [기록·개발 절차](CONTRIBUTING.md): 문서 역할, 별도 검토, 상태 갱신과 커밋 규칙
- [에이전트 작업 규칙](AGENTS.md): 다음 세션의 읽기 순서와 준수할 계약

- [한글 검색과 Steam 인기도](docs/notes/issue-67-steam-search/README.md): 한글명·별칭과 동시접속자 기반 게임 검색 개선
- [미정 모집과 설명](docs/notes/issue-64-undated-recruitment/README.md): 날짜 없이 먼저 모집하고 방장이 주·월 입력 범위를 정한 뒤 조율 시작
- [입력 UX 개선](docs/notes/issue-61-input-ux/README.md): 공통 날짜·시간 선택기, 기간·인원·기한 빠른 선택과 키보드 검색
- [다크 테마·Steam 커버 개선](docs/notes/issue-55-soft-design/README.md): 공통 디자인·여백·반응형 정리 및 검증 완료
- [DESIGN.md](DESIGN.md): 시각 토큰, 화면 구성, 상태와 공통화 원칙의 기준
- [공통 컴포넌트 명세](docs/design/components.md): 재사용할 UI의 책임과 상태
- [세 화면 시안 모아보기](.stitch/designs/index.html): 모집 홈, 시간 입력, 일정 동의
- [디자인 검토 기록](docs/design/review.md): 검증 결과와 구현 시 보완점
- [제품 요구사항](docs/requirements.md): 모집·시간 조율·알림 규칙
- [아키텍처](docs/architecture.md): TanStack Start, PostgreSQL, Discord 알림 구성
- [.stitch/](.stitch/): 생성한 디자인 설명, 시안, 프로젝트 연결 정보

디자인 토큰을 변경한 뒤 다음 명령으로 파생 파일을 갱신·확인합니다.

```sh
python3 scripts/sync_design.py
python3 scripts/sync_design.py --check
```

`design/tokens.css`와 `.stitch/DESIGN.md`는 직접 수정하지 않습니다. 화면 구현 시 이 토큰과 공통 컴포넌트를 사용합니다. Stitch HTML은 시각 참고 자료이며 실제 React 기능 구현과 구분합니다.

시안 모아보기는 `.stitch/designs/index.html`을 브라우저로 열어 확인할 수 있습니다. PNG는 로컬에 보관하므로 외부 리소스 없이 볼 수 있습니다. Stitch 원본 HTML은 외부 폰트·이미지·스타일 로딩이 필요할 수 있습니다.

현재 검토 기준은 로컬 모아보기입니다. Stitch 원격 수정본이 게임·인원·일정을 임의로 변경해 채택하지 않았고, 초기 HTML의 문구·토큰을 직접 보완한 뒤 다시 촬영했습니다. 원본과 검토용 파일은 `.stitch/metadata.json`에서 구분합니다.

공통화는 기본 UI → 서비스 UI → 일정 UI의 세 층으로 관리합니다. 같은 의미와 상태를 가진 요소부터 재사용하고, 화면 특수 로직은 페이지에 둡니다. 실제 React 컴포넌트 구현은 이 계약을 기준으로 진행합니다.
