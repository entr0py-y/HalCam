import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import type { Turn } from './engine/develop'

// The Java side is android/app/src/main/java/com/halcam/app/HalPlugin.java
type Hal = {
  save(o: { data: string; name: string; uri?: string }): Promise<{ uri: string }>
  remove(o: { uri: string }): Promise<void>
  share(o: { uri: string; type: string }): Promise<void>
  videoOpen(o: { width: number; height: number; turn: number; sps: string; pps: string; aac?: string; rate?: number; channels?: number }): Promise<void>
  videoAppend(o: { data: string; sizes: number[]; times: number[]; kinds: number[] }): Promise<void>
  videoFinish(o: { name: string }): Promise<{ uri: string }>
  videoCancel(): Promise<void>
  screenLight(o: { on: boolean }): Promise<void>
  buzz(o: { times: number[]; force: number[] }): Promise<void>
  openUrl(o: { url: string }): Promise<void>
  lenses(): Promise<{ lenses: { id: string; mm: number }[] }>
  catchBack(o: { on: boolean }): Promise<void>
  addListener(e: 'shutter' | 'back', f: () => void): Promise<PluginListenerHandle>
}
const hal = registerPlugin<Hal>('Hal')
export const native = Capacitor.isNativePlatform()

export const base64 = (b: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader()
  r.onload = () => ok((r.result as string).split(';base64,')[1] ?? '') // the type itself can contain commas
  r.onerror = () => no(r.error)
  r.readAsDataURL(b)
})

const fileName = (ext: string) => `HAL_${new Date().toISOString().replace(/\D/g, '').slice(0, 17)}.${ext}`

/** Save into Pictures/HalCam. Pass the old `uri` to replace that photo instead of adding one. */
export async function saveToGallery(photo: Blob, uri?: string) {
  if (!native) {
    // on the website the camera runs in a frame, and the page around it collects the prints
    if (parent !== window) parent.postMessage({ halcam: 'photo', photo }, location.origin)
    return URL.createObjectURL(photo)
  }
  return (await hal.save({ data: await base64(photo), name: fileName('jpg'), uri: uri || undefined })).uri
}
export const removeFromGallery = (uri: string) => (native && uri ? hal.remove({ uri }) : Promise.resolve())
export async function share(uri: string, type: string) {
  if (native) return hal.share({ uri, type })
  Object.assign(document.createElement('a'), { href: uri, download: fileName('jpg') }).click()
}
/** An address the app's own <video> can play. */
export const playable = (uri: string) => (native ? Capacitor.convertFileSrc(uri) : uri)

const bytes64 = (b: Uint8Array) => base64(new Blob([b as Uint8Array<ArrayBuffer>]))
type Clip = { width: number; height: number; turn: number; sps: Uint8Array; pps: Uint8Array; sound: { config: Uint8Array; rate: number; channels: number } | null }

/** Android writes the MP4, one batch of encoded samples at a time. */
export const video = {
  open: async (c: Clip) => {
    if (!native) return
    const sound = c.sound ? { aac: await bytes64(c.sound.config), rate: c.sound.rate, channels: c.sound.channels } : {}
    await hal.videoOpen({ width: c.width, height: c.height, turn: (c.turn + 360) % 360, sps: await bytes64(c.sps), pps: await bytes64(c.pps), ...sound })
  },
  append: async (batch: { data: Uint8Array; time: number; key: boolean; sound: boolean }[]) => {
    if (!native) return
    const data = await base64(new Blob(batch.map(s => s.data as Uint8Array<ArrayBuffer>)))
    // kinds: 0 picture, 1 full picture others build on, 2 sound
    await hal.videoAppend({ data, sizes: batch.map(s => s.data.length), times: batch.map(s => s.time), kinds: batch.map(s => (s.sound ? 2 : s.key ? 1 : 0)) })
  },
  finish: async () => (native ? (await hal.videoFinish({ name: fileName('mp4') })).uri : ''),
  cancel: async () => { if (native) await hal.videoCancel() },
}
export const REPO = 'https://github.com/entr0py-y/HalCam'
/** Opens in the phone's browser. */
export const openLink = (url: string) => (native ? hal.openUrl({ url }) : Promise.resolve(window.open(url, '_blank')))
export const buzz = (times: number[], force: number[]) => { if (native) void hal.buzz({ times, force }).catch(() => {}) }
export const screenLight = (on: boolean) => (native ? hal.screenLight({ on }) : Promise.resolve())

export type Lens = { deviceId: string; name: string }

/** Real back lenses, main one first. Phones often list the same lens twice, those are dropped. */
export async function backLenses(): Promise<Lens[]> {
  const found = (await navigator.mediaDevices.enumerateDevices())
    .filter(d => d.kind === 'videoinput' && /back/i.test(d.label))
    .map(d => ({ deviceId: d.deviceId, id: /camera2? (\d+)/.exec(d.label)?.[1] ?? '' }))
    .sort((a, b) => Number(a.id) - Number(b.id))
  const specs = native ? (await hal.lenses().catch(() => ({ lenses: [] }))).lenses : []
  const mm = (id: string) => specs.find(s => s.id === id)?.mm
  const main = found[0] && mm(found[0].id)
  if (!main) return found.slice(0, 1).map(f => ({ deviceId: f.deviceId, name: 'NORMAL' }))
  const seen = new Set<string>()
  return found.flatMap(f => {
    const ratio = (mm(f.id) ?? main) / main, name = ratio < 0.85 ? 'WIDE' : ratio > 1.4 ? 'TELE' : 'NORMAL'
    if (seen.has(name)) return []
    seen.add(name)
    return [{ deviceId: f.deviceId, name }]
  })
}

function listen(e: 'shutter' | 'back', f: () => void) {
  if (!native) return () => {}
  const h = hal.addListener(e, f)
  return () => { h.then(x => x.remove()) }
}
export const onVolumeKey = (f: () => void) => listen('shutter', f)

/** While mounted, the phone's back button calls `f` instead of leaving the app. */
export function catchBack(f: () => void) {
  const off = listen('back', f)
  if (native) void hal.catchBack({ on: true })
  return () => { off(); if (native) void hal.catchBack({ on: false }) }
}

/** Which way is up, as seen on the screen, whichever of the two landscape ways round the phone is. */
export function screenGravity(e: DeviceMotionEvent) {
  const g = e.accelerationIncludingGravity
  if (g?.x == null || g.y == null || g.z == null) return null
  const angle = screen.orientation?.angle ?? 0
  const [right, up] = angle === 90 ? [-g.y, g.x] : angle === 270 ? [g.y, -g.x] : [g.x, g.y]
  return { right, up, out: g.z }
}

// The app is always landscape. If the phone is held upright anyway, the photo is still saved the right way up.
let turn: Turn = 0
addEventListener('devicemotion', e => {
  const g = screenGravity(e)
  if (!g) return
  if (Math.abs(g.right) > 6.5 && Math.abs(g.right) > Math.abs(g.up)) turn = g.right > 0 ? -90 : 90
  else if (Math.abs(g.up) > 5) turn = 0
})
export const heldTurn = () => turn
