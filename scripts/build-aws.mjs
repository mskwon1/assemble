import { spawnSync } from 'node:child_process'
import { cp, mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
const output = '.artifacts/aws'
await rm(output, { recursive: true, force: true })
await mkdir(output, { recursive: true })
const vite = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], {
  cwd: root, stdio: 'inherit', env: { ...process.env, NITRO_PRESET: 'aws-lambda' },
})
if (vite.status !== 0) throw new Error('Nitro Lambda build failed')
await cp(output + '/nitro/server', output + '/web/server', { recursive: true, dereference: true })
for (const [entry, target] of [['web', 'web/handler'], ['discord', 'web/discord'], ['worker', 'worker/handler']]) {
  await build({
    entryPoints: ['infra/runtime/' + entry + '.mjs'], outfile: output + '/' + target + '.mjs',
    platform: 'node', target: 'node22', format: 'esm', bundle: true, minify: false,
    external: ['./server/index.mjs', './discord.mjs', 'pg-native'],
    banner: { js: "import { createRequire as nodeRequire } from 'node:module'; const require = nodeRequire(import.meta.url);" },
  })
}
console.log('Built Lambda packages and CloudFront assets in ' + output)
