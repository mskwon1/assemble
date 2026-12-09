# 어셈블 운영 오류 수집

API Gateway와 Lambda 로그는 서울 CloudWatch에 7일간 보관한다. 어셈블 운영 대시보드의 오류 표에서 요청 ID, 작업, 상태, 배포 커밋을 조회한다. Discord 작업은 DB에 반영된 재시도와 운영 조치 필요 상태를 구분한다.

CloudWatch Logs Insights에서 `/aws/lambda/assemble-web`과 `/aws/lambda/assemble-steam`을 함께 선택하면 아래 쿼리로 원인별 건수를 확인할 수 있다.

```
filter event in ["api_error", "steam_work"]
| stats count(*) as occurrences by event, operation, cause
| sort occurrences desc
```

웹의 `category=rejection`은 확인된 업무상 거절이다. 예를 들어 `join_closed`는 이미 마감된 모집이고 `join_already_participating`은 이미 참가한 회원이다. 참가 결과는 HTTP 200에도 실패할 수 있어 `category=system`을 별도로 확인한다. Discord 자동완성의 `discord_autocomplete_scope`는 등록된 서버·채널 조합이 없을 때, `discord_autocomplete_member`는 활성 회원을 찾지 못했을 때 기록한다. `server_function_unknown`은 배포된 함수 목록에 해당 요청의 함수가 없다는 뜻이다. 원인이 불명확하면 `unclassified`로 남긴다.

Steam은 실패한 작업마다 `operation`에 가격(`price`), 카탈로그(`catalog`), 동접자(`popularity`)를 기록한다. 여러 작업이 실패할 수 있으므로 작업 건수와 Lambda 실패 횟수는 다를 수 있다.

Grafana CloudWatch 데이터 소스 역할의 CloudFormation 원본은 [grafana-cloudwatch.yaml](grafana-cloudwatch.yaml)이다. 기존 스택 이름은 `assemble-grafana-metrics`이며 스택 갱신 때 기존 GrafanaAccountId와 GrafanaExternalId 파라미터를 유지한다.

## 배포

AWS 패키지를 빌드할 때 `FARO_API_KEY`에 Grafana 운영 스택의 `sourcemaps:write` 토큰을 제공한다. 키를 `VITE_` 환경 변수에 넣지 않는다. Windows 운영 작업공간에서는 사용자 DPAPI로 암호화한 파일에서 프로세스 환경으로만 읽는다.

```powershell
$upload = Get-Content .artifacts/faro-upload.dpapi -Raw | ConvertTo-SecureString
$env:FARO_API_KEY = [Net.NetworkCredential]::new('', $upload).Password
try { pnpm build:aws } finally { Remove-Item Env:FARO_API_KEY }
pnpm verify:aws
```

빌드는 클라이언트 소스맵만 Grafana에 업로드한다. 공개 자산에는 자바스크립트와 파일명 목록이 들어간다. 배포 후 Frontend Observability의 assemble 앱에서 오류와 소스맵 번들 ID를 같은 커밋과 대조한다. 수집기 허용 origin은 `https://assemble.mskwon.in`이다.

## Grafana 설정 복원

기존 대시보드 `assemble-production`과 CloudWatch 데이터 소스, 서울 운영 AWS 계정이 필요하다. `GRAFANA_TOKEN`에 대시보드 편집·알림 프로비저닝 권한, `ASSEMBLE_AWS_ACCOUNT_ID`에 계정 번호를 설정하고 `node scripts/configure-error-observability.mjs`를 실행한다. `GRAFANA_ALERT_RECEIVER`로 운영자 연락처를 지정할 수 있다. 기존 두 규칙과 오류 표만 갱신한다.

알림 조건은 최근 5분간 API 5xx 3건 이상 또는 조치 필요 Discord 작업 1건 이상이다. API 4xx와 사용자의 DM 차단은 표에서 확인한다. API 접근 로그의 수집량, 로그 조회 스캔 용량, Discord 작업용 CloudWatch 사용자 정의 지표 하나와 Faro 사용량이 과금 산정 대상이다.
