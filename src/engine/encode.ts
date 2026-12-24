// JPEG encoding runs in a worker. On the main thread Chrome leaves it for idle time, and when nothing
// on screen is moving that took 4 seconds per picture on a OnePlus, against 20 ms here.
const worker = new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' })
const waiting = new Map<number, { ok: (b: Blob) => void; no: (e: Error) => void }>()
let last = 0

worker.onmessage = ({ data }: MessageEvent<{ id: number; blob?: Blob; error?: string }>) => {
  const job = waiting.get(data.id)
  waiting.delete(data.id)
  if (data.blob) job?.ok(data.blob)
  else job?.no(new Error(data.error))
}
worker.onerror = e => { waiting.forEach(j => j.no(new Error(e.message))); waiting.clear() }

/** Encodes the canvas as a JPEG. This empties the canvas. */
export function toJpeg(c: OffscreenCanvas, quality: number) {
  return new Promise<Blob>((ok, no) => {
    const picture = c.transferToImageBitmap(), id = ++last
    waiting.set(id, { ok, no })
    worker.postMessage({ id, picture, quality }, [picture])
  })
}
