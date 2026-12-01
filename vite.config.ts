import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [tanstackStart(), nitro(process.env.NITRO_PRESET === 'aws-lambda' ? { output: { dir: '.artifacts/aws/nitro' } } : {}), react(), tailwindcss()],
})
