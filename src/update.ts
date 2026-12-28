import { useEffect, useState } from 'react'
import { ios } from './ios'
import { native } from './native'

declare const __VERSION__: string // put in by vite.config.ts
const SITE = 'https://halcam.sylk.monster'
export const NEWS = `${SITE}/#updates`

const newer = (a: string, b: string) => {
  const [x, y] = [a, b].map(v => v.split('.').map(Number))
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  return false
}

/** Asks the website which version is out. Sends nothing. */
async function latest(): Promise<string | null> {
  const stop = new AbortController(), id = setTimeout(() => stop.abort(), 8000)
  try {
    const r = await fetch(`${SITE}/version.json`, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: stop.signal })
    const v = r.ok && ((await r.json()) as { android?: unknown; iphone?: unknown })[ios ? 'iphone' : 'android']
    return typeof v === 'string' && /^\d+(\.\d+){0,3}$/.test(v) ? v : null
  } finally { clearTimeout(id) }
}

let asked = -Infinity
/** The version to get, or null if this is the newest one or there is no internet. Looks when the app opens, then at most every six hours. */
export function useUpdate() {
  const [out, setOut] = useState<string | null>(null)
  useEffect(() => {
    if (!native) return // the website always has the newest
    const look = () => {
      if (document.hidden || performance.now() - asked < 6 * 3600e3) return
      const before = asked
      asked = performance.now()
      latest().then(v => setOut(v && newer(v, __VERSION__) ? v : null), () => { asked = before }) // offline: try again next time
    }
    look()
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [])
  return out
}

/** True once a day for each version, so the message doesn't nag. */
export function shouldTell(version: string) {
  const today = `${version} ${new Date().toDateString()}`
  try {
    if (localStorage.getItem('halcam-told') === today) return false
    localStorage.setItem('halcam-told', today)
  } catch { /* storage is full */ }
  return true
}
