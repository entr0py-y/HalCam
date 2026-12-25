import { canvas, turned, type Pen, type Sheet } from './canvas'

// What can go on and around a finished picture. Two switches kept in one number: 1 is the camcorder's writing, 2 is the border.
export const CAMCORDER = 1, BORDER = 2
export const FRAMES = ['OFF', 'CAMCORDER', 'BORDER', 'BOTH'] as const
export const ORANGE = '#eda24c'

const two = (n: number) => String(n).padStart(2, '0')
const day = (d: Date, dot: string) => [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join(dot)
const time = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`

type Writing = { film: string; quality: string; date: number | null; /** Only in a video: how long it has run */ seconds?: number }

/** The writing a camcorder puts in the corners of its picture. */
export function camcorder(c: Pen, w: number, h: number, { film, quality, date, seconds }: Writing) {
  const u = Math.min(w, h) / 100, edge = 6.5 * u, size = Math.round(5.6 * u), mid = edge + size / 2, low = h - edge - size / 2
  c.save()
  c.font = `${size}px DotGothic16, monospace`; c.textBaseline = 'middle'; c.lineJoin = 'round'
  const write = (text: string, x: number, y: number, align: CanvasTextAlign = 'left') => {
    c.textAlign = align
    c.lineWidth = u * 0.9; c.strokeStyle = 'rgba(0,0,0,.55)'; c.strokeText(text, x, y)
    c.fillStyle = '#fff'; c.fillText(text, x, y)
  }
  // black box first, white on top of it, so it can be read on snow
  const box = (x: number, y: number, bw: number, bh: number, colour: string) => { c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(x - u * 0.45, y - u * 0.45, bw + u * 0.9, bh + u * 0.9); c.fillStyle = colour; c.fillRect(x, y, bw, bh) }

  // battery
  const bw = 9 * u, bh = 4.6 * u, by = mid - bh / 2
  box(edge + bw, mid - u, u, 2 * u, '#fff'); box(edge, by, bw, bh, '#fff')
  c.fillStyle = '#101310'; c.fillRect(edge + u * 0.55, by + u * 0.55, bw - u * 1.1, bh - u * 1.1)
  c.fillStyle = '#35e05a'
  for (let i = 0; i < 3; i++) c.fillRect(edge + u * (1.15 + i * 2.35), by + u * 1.1, u * 1.95, bh - u * 2.2)

  if (seconds === undefined) write('PHOTO', w / 2, mid, 'center')
  else {
    const text = `REC ${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`, half = c.measureText(text).width / 2
    write(text, w / 2 + 2 * u, mid, 'center')
    c.fillStyle = '#ff3b2f'; c.beginPath(); c.arc(w / 2 - half - 1.6 * u, mid, 1.7 * u, 0, 7); c.fill()
  }
  write(quality, w - edge, mid, 'right')
  if (date !== null) {
    const d = new Date(date + (seconds ?? 0) * 1000)
    write(time(d), edge, low - size * 1.3); write(day(d, '-'), edge, low)
  }
  const wide = c.measureText(film).width + 2.4 * u
  box(w - edge - wide, low - size * 0.6, wide, size * 1.2, '#fff')
  c.fillStyle = '#111'; c.textAlign = 'center'; c.fillText(film, w - edge - wide / 2, low + u * 0.1)
  c.restore()
}

/** The same writing on a clear layer that lies on a video, redrawn once a second. `turn` is for a phone held upright. */
export function camcorderLayer(w: number, h: number, turn: number, words: Writing) {
  const layer = canvas(w, h), W = turn ? h : w, H = turn ? w : h
  let shown = -1
  return (seconds: number): Sheet => {
    if (seconds !== shown) {
      shown = seconds
      layer.clearRect(0, 0, w, h)
      turned(layer, -turn, () => { layer.translate(-W / 2, -H / 2); camcorder(layer, W, H, { ...words, seconds }) })
    }
    return layer.canvas
  }
}

/** Black film round the picture, printed in orange. Uses up `shot`. */
export function border(shot: Pen, { words, date }: { words: string[]; date: number | null }): Pen {
  const w = shot.canvas.width, h = shot.canvas.height, u = Math.min(w, h) / 100, side = Math.round(4 * u), end = Math.round(8 * u), W = w + side * 2, H = h + end * 2, c = canvas(W, H)
  c.fillStyle = '#050302'; c.fillRect(0, 0, W, H)
  // a little light has leaked in at the sides
  for (const x of [0, W]) {
    const g = c.createLinearGradient(x, 0, x ? W - side : side, 0)
    g.addColorStop(0, 'rgba(120,40,14,.6)'); g.addColorStop(1, 'rgba(120,40,14,0)')
    c.fillStyle = g; c.fillRect(x ? W - side : 0, 0, side, H)
  }
  c.drawImage(shot.canvas, side, end)
  shot.canvas.width = 0

  const size = 2.3 * u, arrow = (x: number, y: number) => { c.beginPath(); c.moveTo(x, y - size * 0.45); c.lineTo(x + size * 1.1, y); c.lineTo(x, y + size * 0.45); c.fill() }
  c.font = `${size}px Michroma, sans-serif`; c.textBaseline = 'middle'; c.fillStyle = ORANGE
  const top = end / 2, low = H - end / 2
  words.forEach((word, i) => {
    const long = c.measureText(word).width + size * 1.7, x = side + ((w - long) * i) / (words.length - 1)
    arrow(x, top); c.fillText(word, x + size * 1.7, top)
  })
  c.fillText('HalCam', side, low)
  const from = side + c.measureText('HalCam').width + size * 2
  arrow(from, low); arrow(from + size * 1.3, low)
  let to = side + w
  if (date !== null) {
    const d = new Date(date), text = `${day(d, '.')} ${time(d)}`
    c.textAlign = 'right'; c.fillText(text, to, low)
    to -= c.measureText(text).width + size
  }
  const line = c.createLinearGradient(from, 0, to, 0)
  line.addColorStop(0, ORANGE); line.addColorStop(1, 'rgba(237,162,76,.15)')
  c.fillStyle = line; c.fillRect(from + size * 3, low - u * 0.12, Math.max(0, to - from - size * 3), u * 0.24)
  return c
}
