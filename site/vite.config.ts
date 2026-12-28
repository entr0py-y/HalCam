import react from '@vitejs/plugin-react'
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import QRCode from 'qrcode'
import { defineConfig } from 'vite'
import { versions } from '../versions.ts'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))

// The page runs the real app. Only its camera and recorder are swapped, for ones that work on a website.
const stand_ins: Record<string, string> = { './camera/camera': here('./demo/camera.ts'), './camera/recorder': here('./demo/recorder.ts') }

const apk = here('./static/HalCam.apk')
const fill = async (html: string) => html
  .replaceAll('%APK_SIZE%', existsSync(apk) ? `${Math.round(statSync(apk).size / 1e6)}&nbsp;MB` : 'small')
  .replaceAll('%ANDROID%', versions().android)
  .replaceAll('%IPHONE%', versions().iphone)
  .replace('%QR%', (await QRCode.toString('https://halcam.sylk.monster', { type: 'svg', margin: 0, color: { dark: '#3b0b24', light: '#ffffff' } })).replace('<svg', '<svg role="img" aria-label="QR code for halcam.sylk.monster"'))

export default defineConfig({
  root: here('.'),
  publicDir: here('./static'),
  plugins: [
    react(),
    { name: 'stand-ins', enforce: 'pre', resolveId: (id, from) => (from?.split('?')[0].endsWith('/src/Shoot.tsx') ? stand_ins[id] : undefined) },
    { name: 'fill', transformIndexHtml: { order: 'pre', handler: fill } },
    // what the apps look at to know if there is a newer one
    { name: 'version', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(versions()) }) } },
  ],
  define: { __VERSION__: JSON.stringify(versions().android) },
  server: { fs: { allow: [here('..')] } },
  build: { outDir: here('./dist'), emptyOutDir: true, rolldownOptions: { input: { index: here('./index.html'), camera: here('./camera.html') } } },
})
