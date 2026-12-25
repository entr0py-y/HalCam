import { RECIPES, type Recipe } from './recipes'

// A film someone made: one of the built-in ones, pushed around with seven sliders. The whole thing fits in a short code,
// and that code is also its id, so a photo can always be made again even after the film is deleted.
export const KNOBS = ['COLOUR', 'WARMTH', 'CONTRAST', 'FADE', 'GRAIN', 'GLOW', 'STREAKS'] as const
/** `knobs` go from -10 to 10. 0 is the film it started from. */
export type Film = { name: string; base: string; knobs: number[] }
export const NAME_MAX = 10, FILMS_MAX = 16

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
/** One extra letter that catches a code that lost or swapped something on the way. */
const check = (s: string) => DIGITS[[...s].reduce((sum, c, i) => sum + c.charCodeAt(0) * (i * 2 + 3), 0) % 36]

/** For example HAL1-0DA8CAAFQ-BEACH_DAY */
export function toCode({ name, base, knobs }: Film) {
  const body = DIGITS[Math.max(0, RECIPES.findIndex(r => r.id === base))] + knobs.map(v => DIGITS[v + 10]).join(''), label = name.trim().replace(/ /g, '_') || 'MY_FILM'
  return `HAL1-${body}${check(body + label)}-${label}`
}

/** Finds a film in any text, such as a whole chat message. Null if there is none, or it is damaged. */
export function fromCode(text: string): Film | null {
  const [, body, sum, label] = /HAL1-([0-9A-Z]{8})([0-9A-Z])-([0-9A-Z_]{1,10})/.exec(text.toUpperCase()) ?? []
  if (!body || check(body + label) !== sum) return null
  const base = RECIPES[DIGITS.indexOf(body[0])], knobs = [...body.slice(1)].map(c => DIGITS.indexOf(c) - 10)
  return base && knobs.every(v => v <= 10) ? { name: label.replace(/_/g, ' '), base: base.id, knobs } : null
}

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
/** Less than nothing takes away from what the film has. More than nothing heads for `most`. */
const push = (now: number, v: number, most: number) => (v < 0 ? now * (1 + v) : now + (Math.max(now, most) - now) * v)

export function mix(film: Film): Recipe {
  const from = RECIPES.find(r => r.id === film.base) ?? RECIPES[0], [colour, warmth, contrast, fade, grain, glow, streaks] = film.knobs.map(v => v / 10)
  // Contrast, fade and warmth bend the finished colours, so they work on every film, black and white ones too.
  const lean = [0.4, 0.85, 1, 0.8, 0.35], tilt = [0.13, 0.015, -0.13]
  const curve = from.curve.map((line, c) => line.map((p, i) => {
    let v = 0.5 + (p - 0.5) * (1 + contrast * 0.5)
    v = fade < 0 ? v + fade * 0.14 * (1 - i / 4) : v + fade * (0.2 + 0.7 * v - v)
    return clamp(v + warmth * tilt[c] * lean[i])
  })) as Recipe['curve']
  const bloom = from.bloom ?? { amount: 0, radius: 0.035, threshold: 0.62, tint: [1, 0.97, 0.94] as [number, number, number] }
  return {
    ...from, id: toCode(film), name: film.name, curve,
    sat: from.sat * (1 + colour),
    noise: push(from.noise, grain, 0.11),
    bloom: { ...bloom, amount: push(bloom.amount, glow, 1.2) },
    smear: push(from.smear ?? 0, streaks, 1),
  }
}

const made = new Map<string, Recipe>()
/** `id` is a built-in film, or the code of a home-made one. */
export function recipeOf(id: string): Recipe {
  const known = RECIPES.find(r => r.id === id) ?? made.get(id)
  if (known) return known
  const film = fromCode(id)
  if (!film) return RECIPES[0]
  const r = mix(film)
  made.set(id, r)
  return r
}
