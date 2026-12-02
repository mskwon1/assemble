import { ErrorsInstrumentation, initializeFaro, TransportItemType, VERSION, type ExceptionEvent, type TransportItem } from '@grafana/faro-web-sdk'

const origin = 'https://assemble.mskwon.in'
const types = new Set(['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError', 'Error'])
export function sanitizeException(item: TransportItem, assets: ReadonlySet<string>, release: string, sessionId: string): TransportItem | null {
  if (item.type !== TransportItemType.EXCEPTION) return null
  const exception = item.payload as ExceptionEvent
  const type = types.has(exception.type) ? exception.type : 'Error'
  const frames = (exception.stacktrace?.frames ?? []).slice(0, 40).flatMap(frame => {
    try {
      const url = new URL(frame.filename)
      if (url.origin !== origin || !assets.has(url.pathname)) return []
      const position = (n?: number) => Number.isSafeInteger(n) && n! > 0 ? n : undefined
      return [{ filename: origin + url.pathname, function: '?', lineno: position(frame.lineno), colno: position(frame.colno) }]
    } catch { return [] }
  })
  return {
    type: TransportItemType.EXCEPTION,
    meta: { sdk: { name: 'faro-web', version: VERSION }, app: { name: 'assemble', environment: 'production', version: release, bundleId: release, gitHash: release }, session: { id: sessionId } },
    payload: { type, value: type, timestamp: new Date().toISOString(), stacktrace: { frames } },
  }
}

export function startErrorCollection() {
  const release = import.meta.env.VITE_ASSEMBLE_RELEASE
  if (window.location.origin !== origin || !release || !/^[a-f0-9]{40}$/.test(release)) return
  const assets = new Set<string>()
  // Keep unknown filenames out even if an exception arrives before the manifest.
  void fetch('/assets/error-assets-' + release + '.json', { credentials: 'omit', referrerPolicy: 'no-referrer' })
    .then(async response => {
      if (!response.ok) return
      const files: unknown = await response.json()
      if (Array.isArray(files)) for (const file of files) {
        if (typeof file === 'string' && /^\/assets\/[\w.-]+\.js$/.test(file)) assets.add(file)
      }
    }).catch(() => {})
  // The hosted collector requires an opaque session ID. Its lifetime is this document.
  const sessionId = crypto.randomUUID()
  initializeFaro({
    url: 'https://faro-collector-prod-ap-northeast-1.aws-ap-northeast-2-0.grafana.net/collect/02ac2f3cb7c6dae39e83560d55b992a2',
    app: { name: 'assemble', version: release, environment: 'production' },
    instrumentations: [new ErrorsInstrumentation()], metas: [], sessionTracking: { enabled: false },
    beforeSend: item => sanitizeException(item, assets, release, sessionId),
  })
}
