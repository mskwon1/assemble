import { spawnSync } from 'node:child_process'
import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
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
