type Job = { id: number; picture: ImageBitmap; quality: number }
const worker = self as unknown as { onmessage: (e: MessageEvent<Job>) => void; postMessage(m: unknown): void }

worker.onmessage = async ({ data: { id, picture, quality } }) => {
  try {
    const c = new OffscreenCanvas(picture.width, picture.height)
    c.getContext('2d')!.drawImage(picture, 0, 0)
    picture.close()
    worker.postMessage({ id, blob: await c.convertToBlob({ type: 'image/jpeg', quality }) })
  } catch (e) { worker.postMessage({ id, error: String(e) }) }
}
export {}
