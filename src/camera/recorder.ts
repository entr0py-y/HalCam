import { video } from '../native'

// In Chrome and Android's web view, but not yet in TypeScript's own types.
declare const MediaStreamTrackProcessor: new (o: { track: MediaStreamTrack }) => { readable: ReadableStream<AudioData> }

type Sample = { data: Uint8Array; time: number; key: boolean; sound: boolean }
type Size = { width: number; height: number; bitrate: number }
const START = [0, 0, 0, 1]

/**
 * Records a canvas and the microphone by driving the encoders directly.
 * The browser's own MediaRecorder silently drops frames until Android's encoder has woken up, which took
 * seconds after launch and lost the start of clips. Here the encoder is woken by prepare(), before the
 * button is pressed, and frames wait in its queue instead of being dropped.
 */
export class Recorder {
  silent = false
  private encoder?: VideoEncoder
  private size?: Size
  private ready: Promise<void> = Promise.resolve()
  private head?: { sps: Uint8Array; pps: Uint8Array }

  private live = false
  private began = 0
  private frames = 0
  private lastTime = 0
  private turn = 0
  private failed?: Error
  private waiting: Sample[] = []
  private opened = false
  private sending: Promise<unknown> = Promise.resolve()

  private audio?: { ctx: AudioContext; mic: MediaStream; reader: ReadableStreamDefaultReader<AudioData>; encoder?: AudioEncoder; config?: Uint8Array; rate: number; channels: number; done: Promise<void> }

  /** Set the encoder up and prove it works by pushing one frame through. Cheap to call again. */
  prepare(size: Size) {
    const same = this.size && this.size.width === size.width && this.size.height === size.height && this.size.bitrate === size.bitrate
    if (this.live || (same && this.encoder?.state === 'configured')) return this.ready
    this.size = size
    this.ready = this.ready.catch(() => {}).then(async () => {
      if (this.encoder && this.encoder.state !== 'closed') this.encoder.close()
      this.head = undefined
      const encoder = (this.encoder = new VideoEncoder({ output: (c, m) => this.picture(c, m), error: e => { this.failed = e } }))
      // 'quality' because 'realtime' is allowed to skip frames when it is busy
      encoder.configure({ codec: 'avc1.640028', ...size, framerate: 30, latencyMode: 'quality', avc: { format: 'avc' } })
      const c = new OffscreenCanvas(size.width, size.height)
      c.getContext('2d')!.fillRect(0, 0, size.width, size.height)
      const f = new VideoFrame(c, { timestamp: 0 })
      encoder.encode(f, { keyFrame: true })
      f.close()
      await encoder.flush()
      if (!this.head) throw new Error('The video encoder did not start')
    })
    this.ready.catch(() => { this.size = undefined })
    return this.ready
  }

  async start(size: Size, turn: number) {
    this.failed = undefined
    await this.prepare(size)
    this.audio = await this.oldMic().catch(e => { console.warn(e); return undefined })
    this.silent = !this.audio
    this.turn = turn
    this.waiting = []; this.opened = false; this.frames = 0; this.lastTime = 0; this.sending = Promise.resolve()
    // Go once sound is really arriving, or the clip would open with half a second of silence.
    if (this.audio) await Promise.race([this.audio.reader.read().then(r => r.value?.close()), new Promise(r => setTimeout(r, 1500))])
    this.began = performance.now()
    this.live = true
    if (this.audio) this.audio.done = this.listen(this.audio)
  }

  get recording() { return this.live }
  get seconds() { return this.live ? Math.floor((performance.now() - this.began) / 1000) : 0 }

  /** Call after drawing each frame. */
  frame(canvas: HTMLCanvasElement) {
    if (!this.live || !this.encoder || this.encoder.state !== 'configured' || this.encoder.encodeQueueSize > 60) return
    const timestamp = Math.max(this.lastTime + 1000, Math.round((performance.now() - this.began) * 1000))
    const f = new VideoFrame(canvas, { timestamp })
    this.encoder.encode(f, { keyFrame: this.frames++ % 60 === 0 })
    f.close()
    this.lastTime = timestamp
  }

  async stop() {
    if (!this.live) throw new Error('Not recording')
    this.live = false
    try {
      await this.audio?.reader.cancel().catch(() => {})
      await this.audio?.done
      await this.encoder!.flush()
      if (this.failed) throw this.failed
      this.send(true)
      await this.sending
      if (!this.opened) throw new Error('No picture was recorded')
      return { seconds: Math.max(1, Math.round(this.lastTime / 1e6)), uri: await video.finish() }
    } catch (e) { await video.cancel().catch(() => {}); throw e } finally { this.release() }
  }

  close() {
    if (this.encoder && this.encoder.state !== 'closed') this.encoder.close()
    this.size = undefined
  }

  private picture(chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) {
    const d = meta?.decoderConfig?.description
    if (d) this.head = readHeader(ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d as ArrayBuffer))
    if (!this.began || (!this.live && !this.frames)) return // the frame from prepare()
    const data = new Uint8Array(chunk.byteLength)
    chunk.copyTo(data)
    // swap each length prefix for a start code, which is what Android's file writer reads
    for (let i = 0; i + 4 <= data.length;) {
      const n = ((data[i] << 24) | (data[i + 1] << 16) | (data[i + 2] << 8) | data[i + 3]) >>> 0
      data.set(START, i)
      i += 4 + n
    }
    this.push({ data, time: chunk.timestamp, key: chunk.type === 'key', sound: false })
  }

  private push(s: Sample) {
    this.waiting.push(s)
    if (this.waiting.length >= 40) this.send()
  }

  /** Hands finished samples to Android in batches, once both tracks are known. */
  private send(last = false) {
    const { head, size, audio } = this
    if (!head || !size || !this.waiting.some(s => !s.sound) && !this.opened) return
    if (audio && !audio.config && !last) return
    if (!this.opened) {
      this.opened = true
      const sound = audio?.config ? { config: audio.config, rate: audio.rate, channels: audio.channels } : null
      if (!sound) this.waiting = this.waiting.filter(s => !s.sound)
      const open = { width: size.width, height: size.height, turn: this.turn, ...head, sound }
      this.sending = this.sending.then(() => video.open(open))
    }
    const batch = this.waiting
    this.waiting = []
    if (batch.length) this.sending = this.sending.then(() => video.append(batch))
    this.sending.catch(e => { this.failed = e })
  }

  /** Mono and narrow, like the pinhole mic on an old digicam. */
  private async oldMic() {
    const asking = navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false } })
    // Long enough to answer the permission question. After that, record without sound instead of locking up.
    let late = false
    asking.then(s => { if (late) s.getTracks().forEach(t => t.stop()) }, () => {})
    const mic = await Promise.race([asking, new Promise<never>((_, no) => setTimeout(() => { late = true; no(new Error('The microphone did not answer')) }, 15000))])
    const ctx = new AudioContext(), out = new MediaStreamAudioDestinationNode(ctx, { channelCount: 1 })
    const cut = (type: BiquadFilterType, frequency: number) => new BiquadFilterNode(ctx, { type, frequency })
    ctx.createMediaStreamSource(mic).connect(cut('highpass', 250)).connect(cut('lowpass', 3800)).connect(new DynamicsCompressorNode(ctx, { threshold: -30, ratio: 6 })).connect(out)
    void ctx.resume() // never wait for this: without a recent tap it can stay paused
    const reader = new MediaStreamTrackProcessor({ track: out.stream.getAudioTracks()[0] }).readable.getReader()
    return { ctx, mic, reader, rate: 48000, channels: 1, done: Promise.resolve() } as NonNullable<Recorder['audio']>
  }

  private async listen(a: NonNullable<Recorder['audio']>) {
    let shift: number | undefined, last = -1
    try {
      for (;;) {
        const { value: heard, done } = await a.reader.read()
        if (done) break
        if (!a.encoder) {
          a.rate = heard.sampleRate; a.channels = heard.numberOfChannels
          a.encoder = new AudioEncoder({
            output: (c, m) => {
              const d = m?.decoderConfig?.description
              if (d) a.config = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d as ArrayBuffer).slice()
              // line the sound up with the picture's clock
              const time = Math.round(c.timestamp + shift!)
              if (time <= last) return
              last = time
              const data = new Uint8Array(c.byteLength)
              c.copyTo(data)
              this.push({ data, time, key: true, sound: true })
            },
            error: e => console.warn('sound', e),
          })
          a.encoder.configure({ codec: 'mp4a.40.2', sampleRate: a.rate, numberOfChannels: a.channels, bitrate: 64_000, aac: { format: 'aac' } } as AudioEncoderConfig)
        }
        shift ??= Math.max(0, (performance.now() - this.began) * 1000 - heard.duration) - heard.timestamp
        if (a.encoder.state === 'configured') a.encoder.encode(heard)
        heard.close()
      }
      if (a.encoder?.state === 'configured') await a.encoder.flush()
    } catch (e) { console.warn('sound', e) }
  }

  private release() {
    const a = this.audio
    this.audio = undefined
    a?.mic.getTracks().forEach(t => t.stop())
    if (a?.encoder && a.encoder.state !== 'closed') a.encoder.close()
    void a?.ctx.close()
    this.began = this.frames = 0
    this.waiting = []
  }
}

/** Pulls the two header blocks (SPS and PPS) out of an avcC record. */
function readHeader(d: Uint8Array) {
  const n = (d[6] << 8) | d[7], p = 8 + n + 1, m = (d[p] << 8) | d[p + 1]
  return { sps: Uint8Array.from([...START, ...d.subarray(8, 8 + n)]), pps: Uint8Array.from([...START, ...d.subarray(p + 2, p + 2 + m)]) }
}
