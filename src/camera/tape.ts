import { tape } from '../native'
import { digicamMic } from './mic'

type Size = { width: number; height: number; bitrate: number }

/**
 * The iPhone's recorder, with the same buttons as Recorder. Old iPhones can't drive the encoders directly,
 * so the browser records, and Swift writes the pieces to a file as they come in and tidies it at the end.
 */
export class TapeRecorder {
  silent = false
  private film?: HTMLCanvasElement
  private live = false
  private began = 0
  private run?: { rec: MediaRecorder; asking: number; /** Set while a piece is on its way */ piece?: Promise<void>; mic?: Awaited<ReturnType<typeof digicamMic>>; picture: MediaStreamTrack; sending: Promise<unknown>; stopped: Promise<void>; turn: number }

  async prepare(_: Size) {}

  get recording() { return this.live }
  get seconds() { return this.live ? Math.floor((performance.now() - this.began) / 1000) : 0 }

  /** Called with every frame, from before recording starts, so the film is always known. */
  frame(film: HTMLCanvasElement) { this.film = film }

  async start(size: Size, turn: number) {
    if (!this.film) throw new Error('No picture yet')
    const mic = await digicamMic().catch(e => { console.warn(e); return undefined })
    this.silent = !mic
    const picture = this.film.captureStream().getVideoTracks()[0]
    try {
      await tape.open()
      const rec = new MediaRecorder(new MediaStream([picture, ...(mic ? mic.out.getAudioTracks() : [])]), { mimeType: 'video/mp4', videoBitsPerSecond: size.bitrate, audioBitsPerSecond: 64_000 })
      const run: NonNullable<TapeRecorder['run']> = { rec, mic, picture, turn, asking: 0, sending: Promise.resolve(), stopped: new Promise((ok, no) => { rec.onstop = () => ok(); rec.onerror = () => no(new Error('The recorder stopped')) }) }
      run.stopped.catch(() => {}) // stop() hears about it
      let arrived = () => {}
      rec.ondataavailable = e => {
        arrived()
        run.piece = undefined
        if (!e.data.size) return
        run.sending = run.sending.then(() => tape.append(e.data))
        run.sending.catch(() => {})
      }
      rec.start()
      // Taken in pieces, so a long video never has to fit in memory. start(1000) would do the same, but Safari
      // throws a piece away if it is stopped while handing one over, which cut the last second off some videos.
      run.asking = window.setInterval(() => {
        if (run.piece || rec.state !== 'recording') return
        run.piece = new Promise(ok => { arrived = ok })
        rec.requestData()
      }, 1000)
      this.run = run
    } catch (e) {
      picture.stop(); mic?.close()
      throw e
    }
    this.began = performance.now()
    this.live = true
  }

  async stop() {
    const { run } = this
    if (!this.live || !run) throw new Error('Not recording')
    const seconds = Math.max(1, Math.round((performance.now() - this.began) / 1000))
    this.live = false
    this.run = undefined
    try {
      clearInterval(run.asking)
      await Promise.race([run.piece, new Promise(ok => setTimeout(ok, 1500))])
      if (run.rec.state !== 'inactive') run.rec.stop()
      await run.stopped
      await run.sending
      return { seconds, uri: await tape.finish(run.turn) }
    } catch (e) { await tape.cancel().catch(() => {}); throw e } finally { run.picture.stop(); run.mic?.close() }
  }

  close() {}
}
