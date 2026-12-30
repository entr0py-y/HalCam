import { useCallback, useEffect, useState } from 'react'

export type Settings = {
  camera: string; quality: number; flash: boolean; printDate: boolean; sound: boolean; haptics: boolean; timer: 0 | 3 | 10; lens: number; grid: number; wide: boolean; strip: boolean
  /** With the flash on, photos get a slow one: the room smears, see engine/slow.ts */
  slow: boolean
  /** Two photos in one, see engine/double.ts. Never on together with `strip` */
  double: boolean
  /** What goes on and around a picture, see engine/frames.ts */
  frame: number
  /** Codes of home-made films, see engine/films.ts */
  films: string[]
  /** How far the camera's clock is from the real time, so the stamp can say 2003 */
  clock: number
}
const DEFAULTS: Settings = { camera: 'silver', quality: 3, flash: false, slow: false, printDate: false, sound: true, haptics: true, timer: 0, lens: 0, grid: 0, wide: true, strip: false, double: false, frame: 0, films: [], clock: 0 }

export function useSettings() {
  const [settings, setAll] = useState<Settings>(() => {
    try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('halcam') ?? '{}') } } catch { return DEFAULTS }
  })
  useEffect(() => { try { localStorage.setItem('halcam', JSON.stringify(settings)) } catch { /* storage is full */ } }, [settings])
  const set = useCallback((patch: Partial<Settings>) => setAll(s => ({ ...s, ...patch })), [])
  return [settings, set] as const
}

export const nextOf = <T,>(list: readonly T[], now: T, by = 1) => list[(list.indexOf(now) + by + list.length) % list.length]

/** Guide lines over the viewfinder. Never in the photo. Positions are in percent. */
export const GRIDS = [
  { name: 'OFF', lines: [] },
  { name: '3X3', lines: [33.33, 66.67] },
  { name: '4X4', lines: [25, 50, 75] },
  { name: 'GOLDEN', lines: [38.2, 61.8] },
  { name: 'CROSS', lines: [50] },
] as const

/** Opens the phone's own date picker. iPhones before iOS 16 open it when the field gets the focus. */
export const openPicker = (i: HTMLInputElement | null) => { if (i && 'showPicker' in i) i.showPicker(); else (i as HTMLInputElement | null)?.focus() }

/** For <input type="date">, in local time. */
export const toInput = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` }
/** The picked day, keeping the time of day from `from`. */
export const fromInput = (v: string, from: number) => { const [y, m, d] = v.split('-').map(Number), t = new Date(from); t.setFullYear(y, m - 1, d); return t.getTime() }
const two = (n: number) => String(n).padStart(2, '0')
export const stampText = (t: number) => { const d = new Date(t); return `'${two(d.getFullYear() % 100)} ${two(d.getMonth() + 1)} ${two(d.getDate())}` }
export const clockText = (s: number) => `${two(Math.floor(s / 60))}:${two(s % 60)}`
