import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { versions } from './versions.ts'

// `--mode ios` writes the pages for the iPhone app, in code that iOS 15 understands.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: { __VERSION__: JSON.stringify(versions()[mode === 'ios' ? 'iphone' : 'android']) },
  build: mode === 'ios' ? { outDir: 'ios/web', emptyOutDir: true, target: 'safari15', cssTarget: 'safari15' } : {},
}))
