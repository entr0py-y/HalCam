import { ios } from '../ios'

/** A canvas that is not on the page. iPhones before iOS 16.4 have no OffscreenCanvas, so iPhones use the ordinary kind. */
export type Sheet = OffscreenCanvas | HTMLCanvasElement
export type Pen = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D

export const canvas = (w: number, h: number): Pen =>
  ios ? Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d')! : new OffscreenCanvas(w, h).getContext('2d')!
