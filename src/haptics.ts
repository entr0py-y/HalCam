import { buzz } from './native'

// [wait, buzz, wait, buzz, ...] in ms, and how hard each buzz is, up to 255. Tune the feel here.
const FEELS = {
  tick: { times: [0, 9], force: [170] },
  notch: { times: [0, 11], force: [215] },
  click: { times: [0, 18], force: [255] },
  switch: { times: [0, 16, 42, 24], force: [200, 255] },
  set: { times: [0, 14, 34, 26], force: [230, 255] },
  press: { times: [0, 26], force: [255] },
  capture: { times: [0, 34, 38, 60], force: [255, 255] },
  record: { times: [0, 90], force: [255] },
  stop: { times: [0, 40, 60, 40], force: [255, 255] },
  level: { times: [0, 22], force: [255] },
  bin: { times: [0, 30, 30, 95], force: [200, 255] },
  saved: { times: [0, 18, 50, 18, 50, 45], force: [190, 220, 255] },
  error: { times: [0, 70, 60, 70, 60, 70], force: [255, 255, 255] },
  // one kick per blade, getting stronger, then the clack: in step with irisSound()
  iris: { times: [140, 12, 43, 12, 43, 12, 43, 14, 41, 14, 41, 16, 150, 55], force: [110, 130, 150, 175, 200, 225, 255] },
}
export type Feel = keyof typeof FEELS

let on = true
export const setHaptics = (enabled: boolean) => { on = enabled }
export function feel(name: Feel) {
  if (!on) return
  const { times, force } = FEELS[name]
  buzz([...times], times.map((_, i) => (i % 2 ? force[(i - 1) / 2] : 0)))
}

const BUTTONS: [selector: string, feel: Feel][] = [['.switch button', 'switch'], ['.set', 'set'], ['.shutter', 'press'], ['button', 'click']]
// A motor running next to the microphone is loud, so stay still while recording.
const recording = () => document.querySelector('.shutter.recording')

/** Every button kicks as the finger lands. Things in scrolling lists wait for the tap, so scrolling stays quiet. */
export function buttonHaptics() {
  let last = 0
  const kick = (b: Element | null) => { if (b && !(b as HTMLButtonElement).disabled && !recording()) feel(BUTTONS.find(([s]) => b.matches(s))![1]) }
  const down = (e: Event) => { const b = (e.target as Element).closest('button'); if (!b?.closest('.page')) kick(b) }
  const tap = (e: Event) => { const b = (e.target as Element).closest('button'); if (b?.closest('.page')) kick(b) }
  const slide = (e: Event) => {
    if (!(e.target as Element).matches('input[type=range]') || e.timeStamp - last < 40) return
    last = e.timeStamp
    feel('tick')
  }
  document.addEventListener('pointerdown', down, true)
  document.addEventListener('click', tap, true)
  document.addEventListener('input', slide, true)
  return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('click', tap, true); document.removeEventListener('input', slide, true) }
}
