import { useRef, type CSSProperties } from 'react'
import { feel } from '../haptics'

const NOTCH = 9 // px of travel per click of the wheel

/** A ridged zoom wheel set into the body. Roll up for tele, down for wide. It clicks at every notch. */
export function Roller({ value, max, off, onChange, onTick }: { value: number; max: number; off: boolean; onChange: (zoom: number) => void; onTick: () => void }) {
  const steps = Math.max(1, Math.round(Math.log(max) / Math.log(1.08))) // even steps look even at every zoom level
  const at = Math.round((Math.log(value) / Math.log(max || 2)) * steps) || 0
  const drag = useRef<{ y: number; from: number } | null>(null)
  const latest = useRef(at)
  latest.current = at
  const go = (step: number) => {
    const next = Math.min(steps, Math.max(0, step))
    if (next === latest.current) return
    latest.current = next
    feel(next === 0 || next === steps ? 'level' : 'notch') // a harder knock at either end
    onTick()
    onChange(Math.pow(max, next / steps))
  }
  return (
    <div className="zoom" data-off={off}>
      <span>T</span>
      <div className="roller" role="slider" tabIndex={off ? -1 : 0} aria-label="Zoom" aria-orientation="vertical" aria-valuemin={1} aria-valuemax={max} aria-valuenow={+value.toFixed(1)} aria-disabled={off}
        style={{ '--roll': `${-at * NOTCH}px` } as CSSProperties}
        onPointerDown={e => { if (off) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { y: e.clientY, from: latest.current } }}
        onPointerMove={e => { const d = drag.current; if (d) go(d.from + Math.round((d.y - e.clientY) / NOTCH)) }}
        onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
        onKeyDown={e => { if (e.key === 'ArrowUp') go(latest.current + 1); if (e.key === 'ArrowDown') go(latest.current - 1) }}><i /></div>
      <span>W</span>
    </div>
  )
}
