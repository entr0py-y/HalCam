import { useEffect, useRef } from 'react'
import { feel } from '../haptics'
import { onGravity, type Gravity } from '../native'

const RANGE = 12 // degrees of tilt that push the bubble to the end

/** A spirit level. The bubble drifts to the high side, and the vial lights up when the phone is straight. */
export function Level() {
  const vial = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let tilt = 0, level = false, clicked = 0
    const move = (g: Gravity) => {
      const el = vial.current, time = performance.now()
      if (!el) return
      const now = (Math.atan2(g.right, Math.hypot(g.up, g.out)) * 180) / Math.PI // works lying flat too
      tilt += (now - tilt) * 0.1 // the liquid is a little slow
      const was = level
      level = Math.abs(tilt) < (level ? 1.3 : 0.8) // so it doesn't flicker at the edge
      // a click as it snaps straight, but not again and again in a shaky hand, or into a recording
      if (level && !was && time - clicked > 1500 && !document.querySelector('.shutter.recording')) { clicked = time; feel('level') }
      el.style.setProperty('--at', Math.max(-1, Math.min(1, tilt / RANGE)).toFixed(3))
      el.dataset.level = String(level)
    }
    return onGravity(move)
  }, [])
  return <div className="level" ref={vial} aria-hidden="true"><i /></div>
}
