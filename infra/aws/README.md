# 서울 Lambda와 Supabase로 시험 배포하기

운영 웹 주소는 https://assemble.mskwon.in 이다. Terraform으로 AWS 서울 리전의 API·Lambda·작업 큐와 스케줄, CloudFront, ACM 인증서, Route 53 레코드를 관리한다. 운영 DB는 서울 Supabase 프로젝트 `assemble`이며 스키마는 저장소의 Drizzle 마이그레이션으로 관리한다. [운영 전환 기록](../../docs/notes/assemble-cutover/README.md)

## 계정 없이 준비하기

저장소 루트에서 Node 22.18, pnpm 10.17.1, Terraform 1.9 이상(1.x)을 사용한다. 아래 명령은 AWS에 배포하지 않는다. Terraform init의 공급자 다운로드에는 인터넷이 필요하다. 이 Windows 작업 PC에서 프로젝트용 Terraform을 사용하려면 저장소 루트에서 `Set-Alias terraform (Resolve-Path .artifacts/tools/terraform.exe).Path`를 실행한다.

```powershell
pnpm install --frozen-lockfile
pnpm build:aws
pnpm verify:aws
terraform -chdir=infra/aws init
terraform -chdir=infra/aws fmt -check -recursive
terraform -chdir=infra/aws validate
terraform -chdir=infra/aws test
```

정적 파일의 연속 배포를 별도로 재검증하려면 AWS CLI v2와 Python 가상환경의 `moto[server]`를 준비하고 `python scripts/verify-aws-assets.py`를 실행한다. 테스트는 로컬 S3 대역을 사용한다.

## 계정 연결과 데이터베이스 준비

1. AWS CLI/SDK에 사용할 개인 개발 계정 프로필로 로그인한다. `$env:AWS_PROFILE='개인프로필명'`을 지정하고 `aws sts get-caller-identity`로 계정을 확인한다. 배포용 신원은 S3, CloudFront, HTTP API, IAM 역할과 PassRole, Lambda, SQS, Scheduler, 로그 그룹을 관리해야 한다. 비밀 등록에는 서울 리전 SSM PutParameter가 필요하다. Lambda 실행 역할은 Terraform이 따로 만든다.
2. Supabase에서 `mskwon` 조직에 `assemble` 프로젝트를 서울 리전으로 만들고 **Data API를 끈 뒤** 기존 스키마를 이관한다. 앱은 Drizzle로 DB에 직접 연결하고 공개 스키마에 회원·초대·작업 테이블을 만든다. Data API를 다른 앱이 쓰는 기존 프로젝트라면 전용 프로젝트를 사용한다. [Data API 접근 제어](https://supabase.com/docs/guides/api/securing-your-api)
3. 프로젝트의 Connect 화면에서 **마이그레이션용 direct** 연결을 복사한다. IPv4만 가능한 PC에서는 **Session pooler, 포트 5432**를 쓴다. 런타임에는 **Transaction pooler, 포트 6543** 연결을 사용한다. 비밀번호는 URL 인코딩하고 모두 `sslmode=verify-full`을 사용한다. 프로젝트 CA가 필요하면 대시보드의 인증서를 받아 마이그레이션 URL의 `sslrootcert`에 로컬 경로를 지정한다. [Supabase 연결 안내](https://supabase.com/docs/guides/database/connecting-to-postgres)
4. 아래 예시의 두 파일은 저장소 밖에 만들고 현재 Windows 계정만 읽게 한다. `$migrationEnv`에는 마이그레이션용 `DATABASE_URL`, `$runtimeEnv`에는 트랜잭션 풀러용 `DATABASE_URL`을 넣는다. 여러 줄 PEM이 필요하면 런타임 파일에 따옴표로 감싼 `DATABASE_CA_PEM`을 추가한다. 운영용 Discord·Better Auth 값이 기존 개발 앱과 다르면 런타임 파일에서 덮어쓴다. `.env.local`의 테스트 DB와 localhost origin은 배포 설정에 쓰지 않는다.

```powershell
$migrationEnv = Read-Host '마이그레이션용 dotenv 파일 경로'
$runtimeEnv = Read-Host '런타임용 dotenv 파일 경로'
node scripts/configure-aws.mjs .env.local $runtimeEnv --check
node --env-file="$migrationEnv" --import=tsx src/db/migrate.ts
node scripts/configure-aws.mjs .env.local $runtimeEnv
```

`DATABASE_URL`이 셸에 이미 설정돼 있으면 Node가 파일보다 셸 값을 우선한다. 마이그레이션 전 새 PowerShell에서 실행하고 대상 프로젝트를 확인한다. 기존 데이터가 있는 DB는 먼저 백업한다. 위 이관은 스키마를 생성하며 개발 회원·Discord 작업은 복사하지 않는다. 첫 관리자의 가입과 승격은 아래 클라우드 주소·DB 절차로 진행한다.

SSM Standard SecureString `/assemble/prod/runtime`에는 TLS DB URL, Better Auth 비밀, Discord 인증·봇·허용 guild/channel·공개키·상호작용 암호화 키, 선택 Steam 키만 저장한다. 기본 SSM 암호화 키를 사용한다. 설정 스크립트는 값을 출력하지 않고 기존 파라미터 덮어쓰기를 기본적으로 거부한다. 등록 명령이 출력하는 실제 SSM 버전을 첫 plan 전부터 `infra/aws/terraform.tfvars`의 `config_version`에 적는다. 함수는 이 버전만 읽는다. 교체 시 `--overwrite`로 새 버전을 만들고 그 버전 번호로 다시 배포한다. 롤백 시 이전 버전이 SSM에 남아 있고 해당 자격증명이 유효해야 한다. `DISCORD_INTERACTION_ENCRYPTION_KEY`와 `BETTER_AUTH_SECRET`은 기존 암호문과 연결되어 있다. 일반 설정 교체 시 두 키는 유지한다. 별도 키 교체가 필요하면 새 수신을 중지하고 DB 대기 작업을 소진한 뒤 기존 OAuth 토큰의 재암호화 또는 재로그인·재연결을 먼저 계획한다.

## 사용자 도메인

이번 배포는 `assemble.mskwon.in`을 사용한다. 기존 공개 호스팅 영역의 위임 NS와 등록기관 NS가 일치하고 대상 호스트에 별칭이나 자식 영역 위임이 없는지 먼저 확인한다. `terraform.tfvars`에 `site_domain = { hostname = "assemble.mskwon.in", hosted_zone_id = "실제_공개_영역_ID" }`를 넣는다. Terraform은 us-east-1 ACM 인증서를 검증하고 CloudFront에 연결한 뒤 IPv4·IPv6 별칭을 만든다. 기존 인증서 검증 레코드를 발견하면 소유권과 갱신 사용처를 확인한 뒤 처리한다. 기본 CloudFront 호스트를 쓰려면 이 입력을 생략한다.

## 첫 배포와 가동

```powershell
terraform -chdir=infra/aws plan -out=first.tfplan
terraform -chdir=infra/aws apply first.tfplan
terraform -chdir=infra/aws output
```

CloudFront 전파 뒤 브라우저의 자산 URL은 200, 동일 객체의 S3 직접 URL은 접근 거부인지 확인한다. 기본 배포는 큐 소비와 스케줄 두 개를 끈다. S3는 비공개이고 CloudFront만 정적 파일을 읽을 수 있다. 해시가 붙은 새 자산은 Terraform이 같은 AWS 프로필의 AWS CLI로 먼저 업로드한다. 이전 해시도 S3에 남아 열린 탭과 롤백에서 사용할 수 있다. 저장료가 문제가 되면 사용 중인 릴리스와 복원 범위를 확인한 뒤 따로 정리한다. 공개 웹의 쿠키·쿼리·본문은 HTTP API에 전달한다. 웹·작업·Steam 함수는 서울의 공용 풀러 및 외부 API에 TLS로 연결한다. Terraform state와 plan은 로컬에 보관하며 접근을 제한하고 백업한다. 팀에서 공동 배포할 때는 잠금 가능한 원격 상태를 먼저 구성한다.

1. `public_url/login`과 CSS/JS 응답을 확인한다. Discord Developer Portal의 Redirects에 출력된 **oauth_callback**을 등록하고 새 브라우저에서 로그인한다. **discord_interactions_url**은 API Gateway 직접 HTTPS 경로로 지정하며, 저장 시 Discord가 PING 서명을 검증한다. 엔드포인트를 교체하기 전에 기존 주소를 기록한다.
2. 빈 프로젝트의 첫 관리자는 마이그레이션 파일 경로를 설정한 PowerShell에서 아래 명령으로 **같은 Supabase DB**에 초대를 만든다. 출력된 HTTPS 초대 주소를 방장 브라우저에서 본인 계정으로 열고 Discord 로그인 후 본인 Discord ID를 확인해 승격한다. 초대 토큰은 개인 화면에서만 사용한다.

```powershell
$publicUrl = terraform -chdir=infra/aws output -raw public_url
$inviteToken = node --env-file="$migrationEnv" --import=tsx src/cli/identity.ts bootstrap-invite 1
if ($LASTEXITCODE -ne 0) { throw '초대 생성 실패' }
"$publicUrl/invite/$inviteToken"
node --env-file="$migrationEnv" --import=tsx src/cli/identity.ts list-members 1
$discordId = Read-Host '가입된 방장 Discord ID'
node --env-file="$migrationEnv" --import=tsx src/cli/identity.ts promote 1 $discordId
```

3. `infra/aws/terraform.tfvars`에 아래 내용을 저장하고 다시 `plan -out=enable.tfplan`, `apply enable.tfplan`을 실행한다. 다음 배포에서도 같은 설정 파일을 사용한다. 동일 DB의 기존 상시 워커는 먼저 중지한다.

```hcl
enable_processing = true
config_version    = 1 # 등록 명령이 출력한 실제 버전으로 변경
```

4. 지정된 테스트 채널·두 계정 DM·허용된 테스트 서버 예약 이벤트 범위에서 첫 슬래시 명령의 3초 응답과 후속 응답, 웹 모집 마감 뒤 카드 갱신, 예약 알림 및 취소 후 미발송을 확인한다. 오래 쉬었다 처음 누른 명령과 자동완성도 별도로 기록한다. 인증 응답·토큰·DB URL은 로그나 캡처에 남기지 않는다.
5. CloudWatch의 함수별 Errors·Throttles·Duration과 SQS의 가장 오래된 메시지·DLQ 깊이를 확인한다. 로그 보관은 7일이다. 큐에는 고정 문자열만 들어가며 DB에 남은 작업은 다음 점검에서 복구된다. Steam은 5분마다 최대 카탈로그 500건, 인기도·가격은 각각 최대 8건을 시도한다. 후보가 없으면 즉시 끝내고, 밀려 있으면 5초 간격과 API backoff를 지킨다. 잔여 수량과 최신 가격 갱신 시각으로 주기를 조정한다.

## 복구와 비용 확인

새 서버 설치는 공개 주소의 `/install`에서 시작한다. 최초 전환에는 복구 가능한 백업을 만들고 복원본에서 `pnpm db:migrate`, `node --env-file=<migration-env> scripts/bind-legacy-workspace.mjs <서버ID> <채널ID> <이름>` 순으로 리허설한다. 기존 설정과 실제 Discord 채널 소속이 일치해야 한다. 운영에서도 같은 절차를 적용하고 모든 기존 회원 UUID와 모집·초대·발송 정보를 대조한다.

Terraform의 `enable_workspace_registration=false` 상태에서 웹·워커를 교체하고 첫 서버에서 동작을 확인한다. 운영 Discord 앱 자격증명으로 `pnpm discord:commands --apply`를 실행해 일반 명령과 관리자 설정 명령을 전역 등록한다. 실제 클라이언트의 전역 명령 제공을 확인한 뒤 `pnpm discord:commands --apply --retire-legacy --confirmed-available`로 지정한 원래 서버의 중복 명령을 정리한다. 이후 `enable_workspace_registration=true`를 운영 tfvars에 보존하고 plan과 apply를 실행한다. 새 길드가 데이터를 쓴 뒤 생기는 장애는 신규 등록을 먼저 닫고 서버 격리를 유지하는 버전으로 복구한다.

- 백그라운드 전송을 멈출 때는 `enable_processing = false`를 적용한다. 이미 실행 중인 호출은 종료까지 기다린다. 큐 소비와 분당/Steam 스케줄, 웹의 새 큐 신호가 중지된다. 웹은 DB에 계속 기록하며 사용자가 직접 누르는 테스트 DM도 발송할 수 있다. 전체 전송을 중단할 때는 웹 유입도 차단한다. 이전 릴리스로 돌아갈 때는 그 버전에서 다시 빌드·plan·apply한다. 필요하면 이전 외부 URL 설정을 복구하고 동일 DB의 상시 워커를 재개한다. DB를 이전 시점으로 복원할 때에는 외부에 이미 보낸 DM과 이벤트를 먼저 대조한다.
- 30일 기준 예약 점검은 43,200회, Steam 점검은 8,640회, 서버 프로필 갱신은 매일 한국 시간 04:00에 월 30회다. 월 16만 회 예시에서는 웹 100,000회와 세 스케줄을 제외하면 8,130회가 즉시 작업자 호출에 해당한다. 512MB·평균 0.5초의 분당 점검은 AWS 무료 혜택 전 약 $0.19다. 밀린 Steam 작업으로 모든 호출이 35초씩 실행되면 512MB 기준 Steam 실행료만 월 약 $2.52다. 실제 실행 시간, SQS 수신, 자산·로그·전송 비용을 첫 주에 Cost Explorer에서 대조한다. [Lambda 요금](https://aws.amazon.com/lambda/pricing/) · [Scheduler 요금](https://aws.amazon.com/eventbridge/pricing/)
- Supabase Free의 저활동 정지와 자동 백업 조건을 확인한다. 첫 운영 데이터 이전에는 direct/session 연결로 `pg_dump -Fc`를 실행하고 별도 빈 DB에 `pg_restore`로 복구해 확인한다. 회원 데이터가 담긴 덤프는 암호화해 저장소 밖에 보관한다. [Supabase 백업](https://supabase.com/docs/guides/platform/backups)
