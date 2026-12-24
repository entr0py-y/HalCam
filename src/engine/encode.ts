import type { Sheet } from './canvas'

// JPEG encoding runs in a worker. On the main thread Chrome leaves it for idle time, and when nothing
// on screen is moving that took 4 seconds per picture on a OnePlus, against 20 ms here.
let worker: Worker | undefined
const waiting = new Map<number, { ok: (b: Blob) => void; no: (e: Error) => void }>()
let last = 0

function start() {
  const w = new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' })
  w.onmessage = ({ data }: MessageEvent<{ id: number; blob?: Blob; error?: string }>) => {
    const job = waiting.get(data.id)
    waiting.delete(data.id)
    if (data.blob) job?.ok(data.blob)
    else job?.no(new Error(data.error))
  }
  w.onerror = e => { waiting.forEach(j => j.no(new Error(e.message))); waiting.clear() }
  return w
}

/** Encodes the canvas as a JPEG. This empties the canvas. */
export function toJpeg(c: Sheet, quality: number) {
  return new Promise<Blob>((ok, no) => {
    if (c instanceof HTMLCanvasElement) {
      return c.toBlob(b => {
        c.width = c.height = 0 // iPhones have little memory for canvases, so hand it back at once
        if (b) ok(b)
        else no(new Error('The photo could not be encoded'))
      }, 'image/jpeg', quality)
    }
    const picture = c.transferToImageBitmap(), id = ++last
    waiting.set(id, { ok, no });
    (worker ??= start()).postMessage({ id, picture, quality }, [picture])
  })
}
