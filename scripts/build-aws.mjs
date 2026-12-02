import { spawnSync } from 'node:child_process'
import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
const output = '.artifacts/aws'
await rm(output, { recursive: true, force: true })
await mkdir(output, { recursive: true })
const revision = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim()
if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error('Cannot identify the deployment revision')
const vite = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], {
  cwd: root, stdio: 'inherit', env: { ...process.env, NITRO_PRESET: 'aws-lambda', VITE_ASSEMBLE_RELEASE: revision },
})
if (vite.status !== 0) throw new Error('Nitro Lambda build failed')
const assets = output + '/nitro/public/assets'
if (process.env.FARO_API_KEY) {
  const files = await readdir(assets)
  const maps = files.filter(file => file.endsWith('.js.map'))
  if (!maps.length || files.filter(file => file.endsWith('.js')).some(js => !maps.includes(js + '.map'))) {
    throw new Error('A client source map is missing')
  }
  const privateDir = output + '/private-maps'
  await mkdir(privateDir)
  for (const file of maps) await rename(assets + '/' + file, privateDir + '/' + file)
  const endpoint = 'https://faro-api-prod-ap-northeast-1.aws-ap-northeast-2-0.grafana.net/faro/api/v1/app/4/sourcemaps/' + revision
  for (const file of maps) {
    const map = JSON.parse(await readFile(privateDir + '/' + file, 'utf8'))
    // The collector needs mappings and source paths only.
    delete map.sourcesContent
    map.file = '/assets/' + file.slice(0, -4)
    const result = await fetch(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer 1947580:' + process.env.FARO_API_KEY },
      body: JSON.stringify(map) })
    if (!result.ok) throw new Error('Faro rejected source map ' + file + ' (HTTP ' + result.status + ')')
  }
  console.log('Faro accepted ' + maps.length + ' client source maps for ' + revision)
}
const filenames = await readdir(assets)
if (filenames.some(file => file.endsWith('.map'))) throw new Error('Public source maps remain after build')
const jsAssets = filenames.filter(file => file.endsWith('.js')).map(file => '/assets/' + file)
await writeFile(assets + '/error-assets-' + revision + '.json', JSON.stringify(jsAssets))
await cp(output + '/nitro/server', output + '/web/server', { recursive: true, dereference: true })
for (const [entry, target] of [['web', 'web/handler'], ['discord', 'web/discord'], ['worker', 'worker/handler']]) {
  await build({
    entryPoints: ['infra/runtime/' + entry + '.mjs'], outfile: output + '/' + target + '.mjs',
    define: { 'process.env.ASSEMBLE_RELEASE': JSON.stringify(revision) },
    platform: 'node', target: 'node22', format: 'esm', bundle: true, minify: false,
    external: ['./server/index.mjs', './discord.mjs', 'pg-native'],
    banner: { js: "import { createRequire as nodeRequire } from 'node:module'; const require = nodeRequire(import.meta.url);" },
  })
}
console.log('Built Lambda packages and CloudFront assets in ' + output)
