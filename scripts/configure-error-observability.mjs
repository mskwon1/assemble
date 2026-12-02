// Reconcile the two alert rules and log panels in the existing production Grafana stack.
const base = 'https://crimsongopher1037.grafana.net'
const token = process.env.GRAFANA_TOKEN
if (!token) throw new Error('GRAFANA_TOKEN is required')
async function api(path, method = 'GET', body) {
  const response = await fetch(base + path, {
    method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}))
    throw Object.assign(new Error(method + ' ' + path + ' returned ' + response.status + ' ' + (detail.message ?? '')), { status: response.status })
  }
  return response.status === 204 ? undefined : response.json()
}

const folderUID = 'assemble-operations'
try { await api('/api/folders/' + folderUID) } catch (error) {
  if (error.status !== 404) throw error
  await api('/api/folders', 'POST', { uid: folderUID, title: '어셈블 운영 경보' })
}
const current = await api('/api/dashboards/uid/assemble-production')
const dashboard = current.dashboard
const metric = dashboard.panels.flatMap(panel => panel.targets ?? []).find(target => target.namespace === 'AWS/ApiGateway')
if (!metric) throw new Error('The production API Gateway metric is missing')
const datasource = metric.datasource
const region = metric.region
const group = 'assemble-errors'
const provisioned = await api('/api/v1/provisioning/alert-rules')
const receiver = process.env.GRAFANA_ALERT_RECEIVER
if (receiver && !(await api('/api/v1/provisioning/contact-points')).some(contact => contact.name === receiver)) {
  throw new Error('Unknown Grafana contact point')
}

for (const rule of [
  { uid: 'assemble-api-5xx', title: '어셈블 API 5xx 반복', namespace: metric.namespace, name: '5xx', dimensions: metric.dimensions,
    minimum: 3, summary: '최근 5분간 운영 API가 5xx를 3건 이상 반환했습니다.' },
  { uid: 'assemble-discord-attention', title: '어셈블 Discord 작업 조치 필요', namespace: 'Assemble/Operations', name: 'DiscordAttention', dimensions: {},
    minimum: 1, summary: '최근 5분간 운영자가 확인해야 할 Discord 작업 실패가 발생했습니다.' },
]) {
  const old = provisioned.find(item => item.uid === rule.uid)
  const expr = { type: '__expr__', uid: '__expr__' }
  const expression = (refId, model) => ({ refId, datasourceUid: expr.uid, relativeTimeRange: { from: 0, to: 0 }, model: { refId, datasource: expr, ...model } })
  const spec = {
    orgID: 1, uid: rule.uid, title: rule.title, folderUID, ruleGroup: group, condition: 'C', for: '0s',
    noDataState: 'OK', execErrState: 'Error', annotations: { summary: rule.summary, __dashboardUid__: dashboard.uid,
      __panelId__: rule.uid === 'assemble-api-5xx' ? '1410' : '1411' }, labels: { service: 'assemble', environment: 'production' },
    data: [
      { refId: 'A', datasourceUid: datasource.uid, relativeTimeRange: { from: 300, to: 0 },
        model: { ...metric, refId: 'A', id: 'a', queryMode: 'Metrics', namespace: rule.namespace, metricName: rule.name,
          dimensions: rule.dimensions, label: rule.name, statistic: 'Sum', period: '60' } },
      expression('B', { type: 'reduce', expression: 'A', reducer: 'sum', settings: { mode: 'dropNN' } }),
      expression('C', { type: 'threshold', expression: 'B',
        conditions: [{ type: 'query', evaluator: { type: 'gt', params: [rule.minimum - 1] }, operator: { type: 'and' },
          query: { params: ['C'] }, reducer: { type: 'last', params: [] } }] }),
    ],
    ...(receiver ? { notification_settings: { receiver } } : old?.notification_settings ? { notification_settings: old.notification_settings } : {}),
  }
  await api('/api/v1/provisioning/alert-rules' + (old ? '/' + rule.uid : ''), old ? 'PUT' : 'POST', spec)
}
const awsAccount = process.env.ASSEMBLE_AWS_ACCOUNT_ID
if (!/^\d{12}$/.test(awsAccount ?? '')) throw new Error('ASSEMBLE_AWS_ACCOUNT_ID must identify the production account')
const panels = [
  [1410, 'API 실패 원인', '/aws/lambda/assemble-web', 'filter event = "api_error" | fields @timestamp, operation, status, cause, requestId, release | sort @timestamp desc | limit 100'],
  [1411, 'Discord 작업 실패와 재시도', '/aws/lambda/assemble-worker', 'filter event = "discord_work" | fields @timestamp, operation, outcome, cause, release | sort @timestamp desc | limit 100'],
  [1412, 'API Gateway 응답 상태', '/aws/apigateway/assemble', 'stats count(*) as requests by status | sort requests desc'],
]
const ids = new Set(panels.map(([id]) => id))
const existing = dashboard.panels.filter(panel => !ids.has(panel.id))
const y = Math.max(0, ...existing.map(panel => panel.gridPos.y + panel.gridPos.h))
dashboard.panels = [...existing, ...panels.map(([id, title, name, expression], index) => ({
  id, type: 'table', title, datasource, timeFrom: '1h', gridPos: { x: 0, y: y + index * 7, w: 24, h: 7 },
  targets: [{ refId: 'A', datasource, region, queryMode: 'Logs', queryLanguage: 'CWLI', expression,
    logGroups: [{ arn: 'arn:aws:logs:' + region + ':' + awsAccount + ':log-group:' + name + ':*', name }] }],
}))]
await api('/api/dashboards/db', 'POST', { dashboard, folderUid: current.meta.folderUid, overwrite: true, message: '어셈블 오류 진단 패널을 동기화했습니다.' })
console.log('Reconciled two alert rules and three production log panels.')
