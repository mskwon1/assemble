import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'
import { defineConfig, type Plugin } from 'vite'
import faroUploader from '@grafana/faro-rollup-plugin'
import react from '@vitejs/plugin-react'

const uploadKey = process.env.FARO_API_KEY
const release = process.env.VITE_ASSEMBLE_RELEASE
const uploadMaps = Boolean(release && uploadKey && process.env.NITRO_PRESET === 'aws-lambda')
const sourceMaps: Plugin[] = uploadMaps ? [{
  ...faroUploader({
    endpoint: 'https://faro-api-prod-ap-northeast-1.aws-ap-northeast-2-0.grafana.net/faro/api/v1',
    appId: '4', stackId: '1947580', appName: 'assemble', apiKey: uploadKey!,
    bundleId: release!, gitHash: release!, gzipContents: true, keepSourcemaps: false,
  }) as Plugin,
  applyToEnvironment: env => env.name === 'client',
}] : []

export default defineConfig({
  environments: { client: { build: { sourcemap: uploadMaps ? 'hidden' : false,
    rolldownOptions: { output: { sourcemapExcludeSources: true } },
  } } },
  plugins: [tanstackStart(), nitro(process.env.NITRO_PRESET === 'aws-lambda' ? { output: { dir: '.artifacts/aws/nitro' } } : {}), react(), tailwindcss(), ...sourceMaps],
})
