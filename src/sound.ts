import { native } from './native'

let ctx: AudioContext | undefined

function tone(freq: number, at: number, len: number) {
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at
  o.type = 'square'; o.frequency.value = freq
  g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0005, t + len)
  o.connect(g).connect(ctx.destination)
  o.start(t); o.stop(t + len)
}

export const beep = () => tone(2000, 0, 0.07)
export const shutterSound = () => { tone(1400, 0, 0.03); tone(700, 0.05, 0.05); tone(2100, 0.16, 0.06) }

/** One tooth of the zoom wheel. */
export const notchSound = () => { tone(2900, 0, 0.007); tone(900, 0.006, 0.01) }

/** Metal blades sliding apart: a scrape that rises, a tick as each blade lets go, then a clack at the end. */
export function irisSound() {
  // Browsers hold sound back until the first tap, and it would then play late.
  if (!native && !navigator.userActivation?.hasBeenActive) return
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  const t = ctx.currentTime + 0.02, len = 0.62, rate = ctx.sampleRate
  const noise = ctx.createBuffer(1, rate * 0.8, rate), d = noise.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  const burst = (at: number, dur: number, from: number, to: number, q: number, loud: number, attack = 0.002) => {
    const s = new AudioBufferSourceNode(ctx!, { buffer: noise }), f = new BiquadFilterNode(ctx!, { type: 'bandpass', frequency: from, Q: q }), g = ctx!.createGain()
    f.frequency.setValueAtTime(from, t + at); f.frequency.exponentialRampToValueAtTime(to, t + at + dur)
    g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(loud, t + at + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + at + dur)
    s.connect(f).connect(g).connect(ctx!.destination)
    s.start(t + at, Math.random() * 0.1, dur + 0.02)
  }
  burst(0.06, len - 0.1, 1500, 5200, 1.1, 0.1, 0.24)
  for (let i = 0; i < 6; i++) burst(0.14 + i * 0.055, 0.022, 3600 + i * 330, 3000, 7, 0.3)
  burst(len, 0.05, 2300, 1300, 3, 0.55)
  burst(len + 0.012, 0.11, 420, 210, 2, 0.6)
}

// Every kind of button has its own blip: [pitch, start, length] in Hz and seconds.
const BLIPS: [selector: string, notes: [number, number, number][]][] = [
  ['.switch button', [[880, 0, 0.03], [1320, 0.045, 0.05]]],
  ['.set', [[1320, 0, 0.035], [1980, 0.045, 0.06]]],
  ['.pad button', [[1760, 0, 0.03]]],
  ['.shutter', []], // has its own sound when the photo is taken
  ['.knob', [[1480, 0, 0.035]]],
  ['.main', [[1320, 0, 0.04], [1760, 0.05, 0.04], [2640, 0.1, 0.08]]],
  ['.lcd button', [[2200, 0, 0.03]]],
  ['button', [[1480, 0, 0.04]]],
]

/** Blips on every button and slider step in the app. Returns a function that stops it. */
export function buttonSounds(enabled: () => boolean) {
  let last = 0
  // Quiet while recording, so the blips don't end up in the video.
  const quiet = () => !enabled() || document.querySelector('.shutter.recording')
  const click = (e: Event) => {
    const b = (e.target as Element).closest('button')
    if (b && !quiet()) BLIPS.find(([s]) => b.matches(s))?.[1].forEach(n => tone(...n))
  }
  const slide = (e: Event) => {
    if (!(e.target as Element).matches('input[type=range]') || quiet() || e.timeStamp - last < 45) return
    last = e.timeStamp
    tone(2400, 0, 0.012)
  }
  document.addEventListener('click', click, true)
  document.addEventListener('input', slide, true)
  return () => { document.removeEventListener('click', click, true); document.removeEventListener('input', slide, true) }
}
