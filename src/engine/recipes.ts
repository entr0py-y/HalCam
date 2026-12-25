// A camera is just numbers. They started life in design/looks.py.
type Curve = [number, number, number, number, number]

export type Recipe = {
  id: string
  name: string
  family: 'digicam' | 'mood'
  /** Width the old sensor "saw". The shot is shrunk to this first, height is 4/3 of it. */
  width: number
  sat: number
  contrast: number
  pivot: number
  lift: number
  curve: [Curve, Curve, Curve]
  /** 1 = bleach bypass, 2 = clamped black and white */
  mode?: 1 | 2
  vignette?: number
  noise: number
  monoNoise?: boolean
  sharpen?: number
  /** amount, radius as a share of width, threshold, tint */
  bloom?: { amount: number; radius: number; threshold: number; tint: [number, number, number] }
  colourBleed?: number
  scanlines?: number
  /** Bright lines down the picture from lamps and the sun, like a CCD sensor that spills over */
  smear?: number
  /** Red and blue slide apart, like behind a cheap plastic lens. Share of the short side */
  fringe?: number
  /** Real JPEG quality used when saving */
  jpeg: number
}

const flat: Curve = [0, 0.25, 0.5, 0.75, 1]

export const RECIPES: Recipe[] = [
  {
    id: 'silver', name: 'SILVER', family: 'digicam', width: 900,
    sat: 0.92, contrast: 1.16, pivot: 0.42, lift: 0.05,
    curve: [[0, 0.23, 0.52, 0.82, 1], [0.02, 0.27, 0.57, 0.86, 1], [0.06, 0.33, 0.62, 0.9, 1]],
    noise: 0.02, sharpen: 1.3, jpeg: 0.72, smear: 0.6,
    bloom: { amount: 0.5, radius: 0.03, threshold: 0.68, tint: [0.92, 0.98, 1] },
  },
  {
    id: 'vga', name: 'VGA', family: 'digicam', width: 240,
    sat: 0.62, contrast: 1.3, pivot: 0.45, lift: 0.05,
    curve: [[0.07, 0.3, 0.56, 0.86, 1], [0.03, 0.24, 0.52, 0.84, 0.98], [0.11, 0.33, 0.56, 0.8, 0.93]],
    noise: 0.04, sharpen: 1.7, jpeg: 0.3, smear: 0.8,
  },
  {
    id: 'pocket', name: 'POCKET', family: 'digicam', width: 720,
    sat: 1.02, contrast: 1.02, pivot: 0.5, lift: 0.07,
    curve: [[0.1, 0.34, 0.62, 0.88, 1], [0.07, 0.29, 0.56, 0.83, 0.97], [0.09, 0.25, 0.46, 0.7, 0.86]],
    noise: 0.022, jpeg: 0.66, smear: 0.35,
    bloom: { amount: 0.65, radius: 0.045, threshold: 0.6, tint: [1, 0.93, 0.8] },
  },
  {
    id: 'tape', name: 'TAPE', family: 'digicam', width: 480,
    sat: 1.25, contrast: 1.08, pivot: 0.5, lift: 0.02,
    curve: [[0.03, 0.24, 0.5, 0.78, 0.96], [0.05, 0.28, 0.55, 0.82, 0.97], [0.08, 0.32, 0.58, 0.82, 0.96]],
    noise: 0.02, colourBleed: 5, scanlines: 0.16, jpeg: 0.7, smear: 0.75,
  },
  {
    id: 'sunburn', name: 'SUNBURN', family: 'mood', width: 960,
    sat: 1.05, contrast: 1.12, pivot: 0.5, lift: 0.1,
    curve: [[0.3, 0.6, 0.86, 1, 1], [0.1, 0.3, 0.62, 0.92, 1], [0.26, 0.34, 0.44, 0.58, 0.74]],
    noise: 0.035, monoNoise: true, jpeg: 0.8,
    bloom: { amount: 0.45, radius: 0.04, threshold: 0.7, tint: [1, 0.95, 0.6] },
  },
  {
    id: 'lilac', name: 'LILAC', family: 'mood', width: 960,
    sat: 0.72, contrast: 0.86, pivot: 0.5, lift: 0.05,
    curve: [[0.2, 0.38, 0.58, 0.78, 0.93], [0.14, 0.3, 0.52, 0.75, 0.9], [0.32, 0.45, 0.58, 0.7, 0.8]],
    noise: 0.038, monoNoise: true, jpeg: 0.8,
  },
  {
    id: 'bleach', name: 'BLEACH', family: 'mood', width: 960, mode: 1,
    sat: 0.34, contrast: 1, pivot: 0.5, lift: 0, vignette: 0.45,
    curve: [[0, 0.2, 0.48, 0.8, 1], [0.01, 0.22, 0.51, 0.83, 1], [0.05, 0.28, 0.56, 0.85, 1]],
    noise: 0.033, monoNoise: true, jpeg: 0.8,
  },
  {
    id: 'noir', name: 'NOIR', family: 'mood', width: 960, mode: 2,
    sat: 1, contrast: 1, pivot: 0.5, lift: 0, vignette: 0.3,
    curve: [flat, flat, flat],
    noise: 0.05, monoNoise: true, jpeg: 0.74,
  },
  // Codes of home-made films count down this list, so new ones only ever go at the end.
  {
    id: 'blush', name: 'BLUSH', family: 'digicam', width: 600,
    sat: 1.08, contrast: 1.16, pivot: 0.42, lift: 0.02,
    curve: [[0.02, 0.28, 0.67, 0.96, 1], [0.005, 0.22, 0.54, 0.87, 0.99], [0, 0.19, 0.53, 0.89, 1]],
    noise: 0.05, sharpen: 0.9, jpeg: 0.6, smear: 0.5, fringe: 0.004,
    bloom: { amount: 0.5, radius: 0.03, threshold: 0.68, tint: [1, 0.9, 0.96] },
  },
  {
    id: 'ice', name: 'ICE', family: 'digicam', width: 900,
    sat: 1, contrast: 1, pivot: 0.5, lift: 0,
    curve: [[0.02, 0.28, 0.65, 0.91, 1], [0.03, 0.35, 0.735, 0.955, 1], [0.03, 0.33, 0.71, 0.945, 1]],
    noise: 0.012, sharpen: 1, jpeg: 0.76, smear: 0.4,
    bloom: { amount: 0.4, radius: 0.03, threshold: 0.74, tint: [0.95, 1, 1] },
  },
  {
    id: 'copper', name: 'COPPER', family: 'digicam', width: 960,
    sat: 1.3, contrast: 1.06, pivot: 0.5, lift: 0.01,
    curve: [[0.08, 0.38, 0.66, 0.85, 0.97], [0.045, 0.33, 0.645, 0.86, 0.985], [0.01, 0.25, 0.61, 0.89, 1]],
    noise: 0.018, sharpen: 1.2, jpeg: 0.78, smear: 0.3,
  },
]

/** Quality 1 to 5. NORMAL is each camera as designed. */
export const QUALITY = [
  { name: 'TRASH', scale: 0.35, jpeg: 0.2, out: 1200, video: 400_000 },
  { name: 'BASIC', scale: 0.6, jpeg: 0.5, out: 1200, video: 1_200_000 },
  { name: 'NORMAL', scale: 1, jpeg: 1, out: 1200, video: 4_000_000 },
  { name: 'FINE', scale: 1.5, jpeg: 1.2, out: 1440, video: 7_000_000 },
  { name: 'SUPER', scale: 2.2, jpeg: 1.4, out: 1440, video: 12_000_000 },
] as const
export const qualityOf = (level: number) => QUALITY[Math.min(5, Math.max(1, level)) - 1]

/** The same camera with a better or worse sensor and JPEG. */
export function tuned(r: Recipe, level: number): Recipe {
  const q = qualityOf(level)
  return { ...r, width: Math.min(1440, Math.round((r.width * q.scale) / 12) * 12), jpeg: Math.min(0.95, Math.max(0.06, r.jpeg * q.jpeg)) }
}
