import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const uploadMaps = Boolean(process.env.FARO_API_KEY && process.env.NITRO_PRESET === 'aws-lambda')

export default defineConfig({
  environments: { client: { build: { sourcemap: uploadMaps ? 'hidden' : false,
    rolldownOptions: { output: { sourcemapExcludeSources: true } },
  } } },
  plugins: [tanstackStart(), nitro(process.env.NITRO_PRESET === 'aws-lambda' ? { output: { dir: '.artifacts/aws/nitro' } } : {}), react(), tailwindcss()],
})
