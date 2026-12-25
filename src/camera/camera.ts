import { canvas } from '../engine/canvas'
import { ios } from '../ios'
import { backLenses, focusAt, phoneLight, type Lens } from '../native'

export type Facing = 'environment' | 'user'
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

/** One camera stream at a time, feeding a hidden <video>. */
export class Camera {
  readonly video = Object.assign(document.createElement('video'), { playsInline: true, muted: true })
  facing: Facing = 'environment'
  lens = 0
  lenses: Lens[] = []
  protected stream?: MediaStream
  private opened = false
  private job: Promise<unknown> = Promise.resolve()

  get track() { return this.stream?.getVideoTracks()[0] }
  /** Shown on the screen until pictures arrive. */
  get waiting() { return 'STARTING' }
  get live() { return this.track?.readyState === 'live' && this.video.readyState >= 2 }
  private get webLight() { return !!(this.track?.getCapabilities() as { torch?: boolean } | undefined)?.torch }
  get hasLight() { return this.webLight || (phoneLight.there && this.facing === 'environment') }

  /** Calls queue up, so quick taps can't open two streams at once. */
  open(facing = this.facing, lens = this.lens) {
    const run = this.job.catch(() => {}).then(() => this.start(facing, lens))
    this.job = run
    return run
  }

  private async start(facing: Facing, lens: number) {
    this.stop()
    await this.request(facing, facing === 'environment' ? this.lenses[lens]?.deviceId : undefined)
    if (facing === 'environment' && !this.lenses.length) {
      // Android's automatic choice can be the ultrawide. The main back camera is number 0, and names
      // are only readable once the camera is allowed, so look them up now and switch if needed.
      this.lenses = await backLenses()
      const want = (this.lenses[lens] ?? this.lenses[(lens = 0)])?.deviceId
      if (want && this.track?.getSettings().deviceId !== want) { this.stop(); await this.request(facing, want) }
    }
    this.facing = facing
    this.lens = lens
  }

  protected async request(facing: Facing, deviceId?: string) {
    const opening = navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: facing } }),
        width: { ideal: 1920 }, height: { ideal: 1440 }, frameRate: { ideal: 30 },
      },
    })
    // The first time, the permission question can sit there for a while. After that, a slow camera is a stuck one.
    let late = false
    const giveUp = this.opened ? wait(6000).then(() => { late = true; throw new Error('The camera took too long to open') }) : new Promise<never>(() => {})
    opening.then(s => { if (late) s.getTracks().forEach(t => t.stop()) }, () => {})
    this.stream = await Promise.race([opening, giveUp])
    giveUp.catch(() => {})
    this.opened = true
    this.video.srcObject = this.stream
    // iPhones may not decode a video that is not on the page
    if (ios) { this.video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none'; document.body.append(this.video) }
    await this.video.play()
  }

  stop() {
    this.stream?.getTracks().forEach(t => t.stop())
    this.stream = undefined
    this.video.remove()
    this.cropZoom = 1
    this.orders = {}
  }

  async light(on: boolean) {
    if (!this.webLight && phoneLight.there) return void (await phoneLight.set(on))
    if (this.webLight) await this.track!.applyConstraints({ advanced: [{ ...this.orders, torch: on } as MediaTrackConstraintSet] }).catch(() => {})
  }

  /** Runs `grab` with the light on, once the exposure has settled. */
  async withLight<T>(grab: () => Promise<T>) {
    try { await this.light(true); await wait(650); return await grab() } finally { await this.light(false) }
  }

  // Android fills this in a moment after the camera opens, so ask each time instead of remembering.
  private get lensZoom() { return Math.min(8, (this.track?.getCapabilities() as { zoom?: { max: number } } | undefined)?.zoom?.max ?? 1) }
  /** Cameras without zoom of their own are cropped instead, up to 4x. */
  get maxZoom() { return this.lensZoom > 1 ? this.lensZoom : 4 }
  /** How much of the zoom has to be done by cropping. */
  cropZoom = 1

  async zoom(value: number) {
    if (this.lensZoom <= 1) { this.cropZoom = value; return }
    this.cropZoom = 1
    await this.tell({ zoom: value })
  }

  private orders: Record<string, unknown> = {}
  private fresh = false
  private telling = false
  /** Newest values win, so a fast roll doesn't pile up behind the camera. Each message repeats the earlier ones, or some phones forget them. */
  private async tell(what: Record<string, unknown>) {
    Object.assign(this.orders, what)
    this.fresh = true
    if (this.telling) return
    this.telling = true
    while (this.fresh && this.track) {
      this.fresh = false
      await this.track.applyConstraints({ advanced: [{ ...this.orders } as MediaTrackConstraintSet] }).catch(() => {})
    }
    this.telling = false
  }

  /** Brightness in stops. Returns how much of it the camera could not do, for the engine to add. */
  expose(ev: number) {
    const can = (this.track?.getCapabilities?.() as { exposureCompensation?: { min: number; max: number } } | undefined)?.exposureCompensation
    if (!can || can.max <= can.min) return ev
    const real = Math.min(can.max, Math.max(can.min, ev))
    void this.tell({ exposureCompensation: real })
    return ev - real
  }

  /**
   * Focus on a spot, given from 0 to 1 across the whole frame, and see how bright it is.
   * Returns the brightness change that would suit it. Where the camera meters the spot itself, that comes out near 0.
   */
  async aim(x: number, y: number) {
    const can = this.track?.getCapabilities?.() as { focusMode?: string[] } | undefined
    if (ios) { if (this.facing === 'environment') void focusAt(x, y) }
    else if (can?.focusMode?.includes('continuous')) {
      // phones count from the sensor's own corner, which is the opposite one when held the other way round
      const flip = screen.orientation?.angle === 270
      await this.tell({ focusMode: 'continuous', pointsOfInterest: [{ x: flip ? 1 - x : x, y: flip ? 1 - y : y }] })
      await wait(500)
    }
    if (!this.live) return 0
    const { videoWidth: w, videoHeight: h } = this.video, side = h * 0.12, c = canvas(8, 8)
    c.drawImage(this.video, Math.min(w - side, Math.max(0, x * w - side / 2)), Math.min(h - side, Math.max(0, y * h - side / 2)), side, side, 0, 0, 8, 8)
    const { data } = c.getImageData(0, 0, 8, 8)
    let sum = 0
    for (let i = 0; i < data.length; i += 4) sum += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114
    c.canvas.width = 0
    const seen = Math.min(0.97, Math.max(0.03, sum / 64 / 255))
    // only part of the way, so snow stays white and a black cat stays black
    return Math.min(2, Math.max(-2, 0.6 * Math.log2((1 - seen) / seen)))
  }

  /** Freeze the current frame, zoomed as shown. */
  freeze() {
    const { videoWidth: w, videoHeight: h } = this.video, cw = Math.round(w / this.cropZoom), ch = Math.round(h / this.cropZoom)
    const x = Math.round((w - cw) / 2), y = Math.round((h - ch) / 2)
    if (!ios) return createImageBitmap(this.video, x, y, cw, ch)
    // drawn first, because old iPhones can't be trusted to cut a picture straight out of a video
    const c = canvas(cw, ch)
    c.drawImage(this.video, x, y, cw, ch, 0, 0, cw, ch)
    const still = createImageBitmap(c.canvas)
    void still.finally(() => { c.canvas.width = 0 }).catch(() => {})
    return still
  }
}
