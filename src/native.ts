import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import type { Turn } from './engine/develop'
import { ios, iosPlugin } from './ios'

// The Java side is android/app/src/main/java/com/halcam/app/HalPlugin.java, the Swift side ios/HalCam/Hal.swift
export type InGallery = { uri: string; /** When it was taken */ at: number }
/** `kept` are the ones the person decided not to delete after all. `locked` means the phone would not let HalCam delete something. */
type Removed = { kept: string[]; locked: boolean }
type Hal = {
  save(o: { data: string; name: string; uri?: string }): Promise<{ uri: string }>
  remove(o: { things: InGallery[] }): Promise<Removed>
  share(o: { uri: string; type: string }): Promise<void>
  videoOpen(o: { width: number; height: number; turn: number; sps: string; pps: string; aac?: string; rate?: number; channels?: number }): Promise<void>
  videoAppend(o: { data: string; sizes: number[]; times: number[]; kinds: number[] }): Promise<void>
  videoFinish(o: { name: string }): Promise<{ uri: string }>
  videoCancel(): Promise<void>
  screenLight(o: { on: boolean }): Promise<void>
  buzz(o: { times: number[]; force: number[] }): Promise<void>
  openUrl(o: { url: string }): Promise<void>
  shareText(o: { text: string }): Promise<void>
  paste(): Promise<{ text: string }>
  lenses(): Promise<{ lenses: { id: string; mm: number }[] }>
  catchBack(o: { on: boolean }): Promise<void>
  // iPhone only
  clipOpen(): Promise<void>
  clipAppend(o: { data: string }): Promise<void>
  clipFinish(o: { name: string; turn: number }): Promise<{ uri: string }>
  clipCancel(): Promise<void>
  shareData(o: { data: string; name: string }): Promise<void>
  phone(): Promise<{ torch: boolean; battery: number }>
  torch(o: { on: boolean }): Promise<void>
  focus(o: { x: number; y: number }): Promise<void>
  addListener<T = void>(e: 'shutter' | 'back' | 'gravity' | 'battery', f: (data: T) => void): Promise<PluginListenerHandle>
}
const hal = ios ? (iosPlugin() as Hal) : registerPlugin<Hal>('Hal')
export const native = ios || Capacitor.isNativePlatform()

export const base64 = (b: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader()
  r.onload = () => ok((r.result as string).split(';base64,')[1] ?? '') // the type itself can contain commas
  r.onerror = () => no(r.error)
  r.readAsDataURL(b)
})

const fileName = (ext: string) => `HAL_${new Date().toISOString().replace(/\D/g, '').slice(0, 17)}.${ext}`

/** Save into Pictures/HalCam. Pass the old `uri` to replace that photo instead of adding one. On iPhone it always adds one, so there `uri` grows into a list of all of them, and is empty if Photos is not allowed. */
export async function saveToGallery(photo: Blob, uri?: string) {
  if (!native) {
    // on the website the camera runs in a frame, and the page around it collects the prints
    if (parent !== window) parent.postMessage({ halcam: 'photo', photo }, location.origin)
    return URL.createObjectURL(photo)
  }
  const saved = (await hal.save({ data: await base64(photo), name: fileName('jpg'), uri: uri || undefined })).uri
  return ios ? [uri, saved].filter(Boolean).join(' ') : saved
}
/** Deletes them from the phone itself. All in one go, because an iPhone asks once per go. */
export async function removeFromGallery(list: InGallery[]): Promise<Removed> {
  const things = list.filter(t => t.uri).map(({ uri, at }) => ({ uri, at }))
  return native && things.length ? hal.remove({ things }) : { kept: [], locked: false }
}
/** `photo` reads the picture itself, which is what an iPhone shares. */
export async function share(uri: string, type: string, photo?: () => Promise<Blob | undefined>) {
  if (ios && photo) {
    const b = await photo()
    if (!b) throw new Error('The photo is missing')
    return hal.shareData({ data: await base64(b), name: fileName('jpg') })
  }
  if (native) return hal.share({ uri, type })
  Object.assign(document.createElement('a'), { href: uri, download: fileName('jpg') }).click()
}
/** An address the app's own <video> can play. */
export const playable = (uri: string) => (native && !ios ? Capacitor.convertFileSrc(uri) : uri)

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
/** The iPhone's version: the browser makes the MP4, and Swift files the pieces and saves it. */
export const tape = {
  open: () => hal.clipOpen(),
  append: async (piece: Blob) => hal.clipAppend({ data: await base64(piece) }),
  finish: async (turn: number) => (await hal.clipFinish({ name: fileName('mp4'), turn: (turn + 360) % 360 })).uri,
  cancel: () => hal.clipCancel(),
}
export const REPO = 'https://github.com/entr0py-y/HalCam'
/** Opens in the phone's browser. */
export const openLink = (url: string) => (native ? hal.openUrl({ url }) : Promise.resolve(window.open(url, '_blank')))
/** Hands text to another app, or to the clipboard on a computer. True if it was copied instead of shared. */
export async function shareText(text: string) {
  if (native) { await hal.shareText({ text }); return false }
  await navigator.clipboard.writeText(text)
  return true
}
/** What was last copied. Empty if the phone won't say. */
export const paste = async () => (native ? (await hal.paste()).text : await navigator.clipboard.readText().catch(() => prompt('Paste the film code here') ?? ''))
/** Asks an iPhone's back camera to focus there. Browsers on iPhones can't. */
export const focusAt = (x: number, y: number) => hal.focus({ x, y }).catch(console.warn)
export const buzz = (times: number[], force: number[]) => { if (native) void hal.buzz({ times, force }).catch(() => {}) }
export const screenLight = (on: boolean) => (native ? hal.screenLight({ on }) : Promise.resolve())

/** Safari only learned to work the light in iOS 17.5, so Swift does it on iPhones that can't. */
let torch = false
export const phoneLight = { get there() { return torch }, set: (on: boolean) => hal.torch({ on }).catch(console.warn) }
if (ios) void hal.phone().then(p => { torch = p.torch })

/** Calls `f` now and on every change, with 0 to 1. Returns a function that stops it. */
export function onBattery(f: (level: number) => void) {
  if (ios) {
    const told = (level: number) => { if (level >= 0) f(level) }
    void hal.phone().then(p => told(p.battery))
    return listen<number>('battery', told)
  }
  let b: (EventTarget & { level: number }) | undefined
  const read = () => b && f(b.level)
  void (navigator as { getBattery?: () => Promise<NonNullable<typeof b>> }).getBattery?.().then(x => { b = x; read(); b.addEventListener('levelchange', read) })
  return () => b?.removeEventListener('levelchange', read)
}

export type Lens = { deviceId: string; name: string }

/** Real back lenses, main one first. Phones often list the same lens twice, those are dropped. */
export async function backLenses(): Promise<Lens[]> {
  if (ios) {
    const all = await navigator.mediaDevices.enumerateDevices()
    const kinds = [['Back Camera', 'NORMAL'], ['Back Ultra Wide Camera', 'WIDE'], ['Back Telephoto Camera', 'TELE']]
    // these names are translated on phones in other languages, which then just get the main lens
    const found = kinds.flatMap(([label, name]) => all.filter(d => d.label === label).map(d => ({ deviceId: d.deviceId, name })))
    return found[0]?.name === 'NORMAL' ? found : []
  }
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

function listen<T = void>(e: 'shutter' | 'back' | 'gravity' | 'battery', f: (data: T) => void) {
  if (!native) return () => {}
  const h = hal.addListener<T>(e, f)
  return () => { h.then(x => x.remove()) }
}
export const onVolumeKey = (f: () => void) => listen('shutter', f)

/** While mounted, the phone's back button calls `f` instead of leaving the app. */
export function catchBack(f: () => void) {
  const off = listen('back', f)
  if (native && !ios) void hal.catchBack({ on: true })
  return () => { off(); if (native && !ios) void hal.catchBack({ on: false }) }
}

/** Which way is up, as seen on the screen, whichever of the two landscape ways round the phone is. */
export type Gravity = { right: number; up: number; out: number }
function screenGravity(e: DeviceMotionEvent): Gravity | null {
  const g = e.accelerationIncludingGravity
  if (g?.x == null || g.y == null || g.z == null) return null
  const angle = screen.orientation?.angle ?? 0
  const [right, up] = angle === 90 ? [-g.y, g.x] : angle === 270 ? [g.y, -g.x] : [g.x, g.y]
  return { right, up, out: g.z }
}

export function onGravity(f: (g: Gravity) => void) {
  if (ios) return listen<Gravity>('gravity', f)
  const hear = (e: DeviceMotionEvent) => { const g = screenGravity(e); if (g) f(g) }
  addEventListener('devicemotion', hear)
  return () => removeEventListener('devicemotion', hear)
}

// The app is always landscape. If the phone is held upright anyway, the photo is still saved the right way up.
let turn: Turn = 0
onGravity(g => {
  if (Math.abs(g.right) > 6.5 && Math.abs(g.right) > Math.abs(g.up)) turn = g.right > 0 ? -90 : 90
  else if (Math.abs(g.up) > 5) turn = 0
})
export const heldTurn = () => turn
