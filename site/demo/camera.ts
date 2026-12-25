import { Camera as PhoneCamera, type Facing } from '../../src/camera/camera'

export type { Facing }
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
// Each picture is fetched the first time it's needed, so the first one isn't stuck in a queue behind the rest.
const pictures = new Map<string, HTMLImageElement>()
const load = (name: string) => {
  let i = pictures.get(name)
  if (!i) { i = new Image(); i.fetchPriority = 'high'; i.src = `/scenes/${name}.webp`; pictures.set(name, i) }
  return i
}
const BACK = ['house', 'falls', 'iced', 'cafe', 'brunch'], FRONT = 'blossom'
const W = 1440, H = 1080

// Kept outside the class, because the app makes a new camera each time someone comes back from the roll.
const now = {
  /** Asleep until the visitor asks for it. Nothing is requested and the blades stay shut. */
  from: 'nothing' as 'nothing' | 'pictures' | 'lens',
  facing: 'environment' as Facing,
  scene: -1,
  seen: true,
  /** The page has turned the camera on its side to fit an upright phone. */
  turned: false,
}
/** The app starts its camera whenever it comes into view, so this is how to ask it to (re)start. */
const restart = () => document.dispatchEvent(new Event('visibilitychange'))

addEventListener('message', e => {
  if (e.origin !== location.origin) return
  const m = e.data as { halcam?: string; on?: boolean; front?: boolean; x?: number; y?: number; z?: number }
  if (m.halcam === 'seen') now.seen = !!m.on
  if (m.halcam === 'turned') now.turned = !!m.on
  if (m.halcam === 'tilt') { felt = performance.now(); lean(m.x!, m.y!, m.z!) }
  if (m.halcam === 'next') { now.from = 'pictures'; now.facing = 'environment'; now.scene = (now.scene + 1) % BACK.length; restart() }
  if (m.halcam === 'webcam') { now.from = 'lens'; now.facing = m.front ? 'user' : 'environment'; restart() }
})

// The page passes on how a phone is really tilted. On a desk, which doesn't tilt, the spirit level follows the mouse.
let tilt = 3
addEventListener('pointermove', e => { tilt = (e.clientX / innerWidth - 0.5) * 14 })
let felt = 0
const lean = (x: number, y: number, z: number) => dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x, y, z } }))
setInterval(() => {
  if (!now.seen || performance.now() - felt < 600) return
  const a = ((still ? 0 : tilt) * Math.PI) / 180
  lean(9.8 * Math.sin(a), 9.8 * Math.cos(a), 0)
}, 40)

/** The app's own camera. It sleeps, then shows either a picture or the visitor's real camera, always as a level 4:3 frame. */
export class Camera extends PhoneCamera {
  private lit = false
  private timer = 0
  private source?: MediaStream
  private raw = Object.assign(document.createElement('video'), { playsInline: true, muted: true })
  private stage = Object.assign(document.createElement('canvas'), { width: W, height: H })

  override get waiting() { return now.from === 'nothing' ? 'ZZZ' : 'STARTING' }

  override open(facing?: Facing, lens?: number) {
    if (now.from === 'nothing') return new Promise<void>(() => {}) // still asleep
    // after a restart the app asks for the side it last used, which may not be the one just asked for
    const side = this.asked === now.facing ? (facing ?? now.facing) : now.facing
    this.asked = now.facing = side
    return super.open(side, lens)
  }
  private asked?: Facing

  override get hasLight() { return true }
  override async light(on: boolean) {
    this.lit = on
    const track = this.source?.getVideoTracks()[0]
    if ((track?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) await track!.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).catch(() => {})
  }

  override stop() {
    super.stop()
    clearInterval(this.timer)
    this.source?.getTracks().forEach(t => t.stop())
    this.source = undefined
  }

  protected override async request(facing: Facing, deviceId?: string) {
    if (now.from === 'lens') {
      try {
        this.source = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: facing } }), width: { ideal: 1920 }, height: { ideal: 1440 }, frameRate: { ideal: 30 } } })
        this.raw.srcObject = this.source
        await this.raw.play()
      } catch {
        now.from = 'pictures'; now.scene = Math.max(0, now.scene)
        parent.postMessage({ halcam: 'no-webcam' }, location.origin)
      }
    }
    const paint = now.from === 'lens' ? () => this.real(facing) : () => this.picture(facing)
    if (now.from === 'pictures') await load(facing === 'user' ? FRONT : BACK[Math.max(0, now.scene)]).decode().catch(() => {})
    paint()
    // lying on a phone's page the camera is tiny, so half the frames will do until it is picked up
    let beat = 0
    this.timer = window.setInterval(() => { if (innerWidth > 480 || beat++ % 2) paint() }, 33)
    this.stream = this.stage.captureStream(30)
    this.video.srcObject = this.stream
    await this.video.play()
  }

  /**
   * A phone held upright sends an upright picture, but the camera on the page is lying on its side.
   * Turn the picture back by the same quarter, so what is up in the room is up on the phone.
   */
  private real(facing: Facing) {
    const v = this.raw, c = this.stage.getContext('2d', { alpha: false })!
    if (!now.seen || !v.videoWidth) return
    const quarter = now.turned, w = quarter ? v.videoHeight : v.videoWidth, h = quarter ? v.videoWidth : v.videoHeight, fill = Math.max(W / w, H / h)
    c.save()
    c.translate(W / 2, H / 2)
    // The app mirrors selfies left to right as it sees them. On its side that would be top to bottom, so start from the other quarter.
    if (quarter) c.rotate(facing === 'user' ? Math.PI / 2 : -Math.PI / 2)
    c.drawImage(v, (-v.videoWidth * fill) / 2, (-v.videoHeight * fill) / 2, v.videoWidth * fill, v.videoHeight * fill)
    c.restore()
  }

  private picture(facing: Facing) {
    const picture = load(facing === 'user' ? FRONT : BACK[Math.max(0, now.scene)]), c = this.stage.getContext('2d', { alpha: false })!
    if (!now.seen || !picture.naturalWidth) return
    // a small drift, as if someone is holding it
    const t = still ? 0 : performance.now() / 1000, x = Math.sin(t * 0.7) * 9 + Math.sin(t * 1.9) * 3, y = Math.cos(t * 0.9) * 7
    c.drawImage(picture, -22 + x, -16 + y, 1484, 1113)
    if (this.lit) {
      const g = c.createRadialGradient(720, 520, 80, 720, 520, 900)
      g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(0.5, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(0,0,0,.65)')
      c.fillStyle = g; c.fillRect(0, 0, W, H)
    }
    c.fillStyle = `rgb(0,0,${Math.random() * 3})`; c.fillRect(0, 0, 1, 1) // keeps frames coming while the picture is still
  }
}
