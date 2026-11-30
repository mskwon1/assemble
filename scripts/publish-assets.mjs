import { spawnSync } from 'node:child_process'
import { readdir } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const mime = { js: 'application/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml',
  png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff: 'font/woff', woff2: 'font/woff2', ico: 'image/x-icon' }

export async function publishAssets(directory, bucket, upload = args => {
  const command = spawnSync('aws', args, { stdio: 'inherit' })
  if (command.error || command.status !== 0) throw new Error('S3 asset upload failed')
}) {
  const files = (await readdir(directory, { recursive: true, withFileTypes: true })).filter(file => file.isFile())
  if (!bucket || !files.length) throw new Error('Missing asset bucket or build output')
  for (const ext of new Set(files.map(file => extname(file.name).slice(1)))) {
    if (!/^[a-z0-9]+$/i.test(ext)) throw new Error('Unexpected asset extension')
    // Content-addressed URLs may still be used by tabs opened before the deploy.
    await upload(['s3', 'sync', directory, 's3://' + bucket + '/assets/', '--region', 'ap-northeast-2',
      '--exclude', '*', '--include', '*.' + ext, '--content-type', mime[ext] ?? 'application/octet-stream',
      '--cache-control', 'public, max-age=31536000, immutable', '--only-show-errors'])
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await publishAssets(process.env.ASSET_DIRECTORY, process.env.ASSET_BUCKET)
}
