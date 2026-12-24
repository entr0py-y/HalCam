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
const BACK = ['falls', 'iced', 'cafe', 'brunch'], FRONT = 'blossom'

/** The app's own camera, pointed at a picture until the visitor turns on theirs. */
export class Camera extends PhoneCamera {
  private real = false
  private scene = 0
  private lit = false
  private seen = true
  private timer = 0
  private stage = Object.assign(document.createElement('canvas'), { width: 1440, height: 1080 })

  constructor() {
    super()
    addEventListener('message', async e => {
      if (e.origin !== location.origin) return
      const m = e.data as { halcam?: string; on?: boolean }
      if (m.halcam === 'seen') this.seen = !!m.on
      if (m.halcam === 'next') { this.scene = (this.scene + 1) % BACK.length; if (this.real) { this.real = false; await this.open() } }
      if (m.halcam === 'webcam') {
        this.real = true
        try { await this.open('user') } catch { this.real = false; await this.open('environment'); parent.postMessage({ halcam: 'no-webcam' }, location.origin) }
      }
    })
    // the spirit level follows the mouse, since a desk doesn't tilt
    let tilt = 3
    addEventListener('pointermove', e => { tilt = (e.clientX / innerWidth - 0.5) * 14 })
    setInterval(() => {
      const a = ((still ? 0 : tilt) * Math.PI) / 180
      if (this.seen) dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x: 9.8 * Math.sin(a), y: 9.8 * Math.cos(a), z: 0 } }))
    }, 40)
  }

  override get hasLight() { return true }
  override async light(on: boolean) { this.lit = on }

  protected override async request(facing: Facing) {
    clearInterval(this.timer)
    if (this.real) return super.request(facing)
    const c = this.stage.getContext('2d', { alpha: false })!
    const paint = () => {
      const picture = load(facing === 'user' ? FRONT : BACK[this.scene])
      if (!this.seen || !picture.naturalWidth) return
      // a small drift, as if someone is holding it
      const t = still ? 0 : performance.now() / 1000, x = Math.sin(t * 0.7) * 9 + Math.sin(t * 1.9) * 3, y = Math.cos(t * 0.9) * 7
      c.drawImage(picture, -22 + x, -16 + y, 1484, 1113)
      if (this.lit) {
        const g = c.createRadialGradient(720, 520, 80, 720, 520, 900)
        g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(0.5, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(0,0,0,.65)')
        c.fillStyle = g; c.fillRect(0, 0, 1440, 1080)
      }
      c.fillStyle = `rgb(0,0,${Math.random() * 3})`; c.fillRect(0, 0, 1, 1) // keeps frames coming while the picture is still
    }
    await load(facing === 'user' ? FRONT : BACK[this.scene]).decode().catch(() => {})
    paint()
    this.timer = window.setInterval(paint, 33)
    this.stream = this.stage.captureStream(30)
    this.video.srcObject = this.stream
    await this.video.play()
  }
}
