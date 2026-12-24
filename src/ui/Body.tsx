import type { ReactNode } from 'react'
import { Icon, Logo, type IconName } from './icons'
import { Level } from './Level'

export type Mode = 'photo' | 'video' | 'play'
export type Key = { label: string; act: () => void; icon: IconName; on?: boolean; off?: boolean }
export type PadKey = Omit<Key, 'icon'> & { icon?: IconName }
export type Pad = { up?: PadKey; down?: PadKey; left?: PadKey; right?: PadKey; set: PadKey }

const MODES: { id: Mode; label: string; icon: IconName }[] = [{ id: 'photo', label: 'Take photos', icon: 'photo' }, { id: 'video', label: 'Record video', icon: 'video' }, { id: 'play', label: 'Roll', icon: 'gallery' }]
/** A small round metal button with its name engraved underneath. */
const Knob = ({ k }: { k: Key }) => <button className="knob" aria-pressed={k.on} disabled={k.off} onClick={k.act}><i><Icon name={k.icon} /></i><span>{k.label}</span></button>

/** The back of the camera, held sideways. Screens supply what is on the LCD and what each button does. */
export function Body(p: {
  mode: Mode; onMode: (m: Mode) => void; locked?: boolean
  lcd: ReactNode
  /** Along the top, up to four */
  keys: Key[]
  /** Around the pad: top left, top right, bottom left, bottom right */
  corners: (Key | null)[]
  pad: Pad
  shutter: { label: string; act: () => void; off?: boolean; look: 'photo' | 'video' | 'recording' }
  /** Sits above the bottom left corner button */
  roller?: ReactNode
  /** Replaces the controls on the right, for editing */
  panel?: ReactNode
}) {
  return (
    <main>
      <header>
        <span className="brand"><Logo />HalCam</span>
        <nav aria-label="Options">{p.keys.map(k => <Knob key={k.label} k={k} />)}</nav>
      </header>
      <section className="bezel"><div className="lcd">{p.lcd}</div></section>
      <section className="hand">
        {p.panel ?? (
          <>
            <div className="trigger">
              <div className="switch" role="radiogroup" aria-label="Mode" data-at={p.mode}>
                {MODES.map(m => (
                  <button key={m.id} role="radio" aria-checked={m.id === p.mode} aria-label={m.label} disabled={p.locked} onClick={() => p.onMode(m.id)}><Icon name={m.icon} /></button>
                ))}
              </div>
              <button className={`shutter ${p.shutter.look}`} aria-label={p.shutter.label} disabled={p.shutter.off} onClick={p.shutter.act}><i /></button>
            </div>
            <Level />
            <div className="cluster">
              {p.roller}
              {p.corners.map((k, i) => <div key={i} className={`c${i}`}>{k && <Knob k={k} />}</div>)}
              <div className="pad">
                {(['up', 'left', 'right', 'down'] as const).map(d => {
                  const k = p.pad[d]
                  return <button key={d} className={d} aria-label={k?.label ?? d} aria-pressed={k?.on} disabled={!k || k.off} onClick={k?.act}><Icon name={k?.icon ?? d} /></button>
                })}
                <button className="set" aria-label={p.pad.set.label} disabled={p.pad.set.off} onClick={p.pad.set.act}>SET</button>
              </div>
            </div>
          </>
        )}
      </section>
    </main>
  )
}
