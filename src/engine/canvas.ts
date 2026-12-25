import { ios } from '../ios'

/** A canvas that is not on the page. iPhones before iOS 16.4 have no OffscreenCanvas, so iPhones use the ordinary kind. */
export type Sheet = OffscreenCanvas | HTMLCanvasElement
export type Pen = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D

export const canvas = (w: number, h: number): Pen =>
  ios ? Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d')! : new OffscreenCanvas(w, h).getContext('2d')!

/** Paints with the middle of the canvas as 0, 0, turned clockwise. */
export function turned(c: Pen, turn: number, paint: () => void) {
  c.save()
  c.translate(c.canvas.width / 2, c.canvas.height / 2)
  c.rotate((turn * Math.PI) / 180)
  paint()
  c.restore()
}
