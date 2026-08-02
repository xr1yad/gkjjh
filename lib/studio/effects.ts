export type ParamDef = {
  key: string
  label: string
  min: number
  max: number
  step: number
  default: number
  format?: (v: number) => string
}

export type EffectGroup = 'Optics' | 'Texture' | 'Color' | 'Signal' | 'Transform'

export type EffectDef = {
  key: string
  label: string
  group: EffectGroup
  device: 'GPU' | 'GPU/CPU'
  hint: string
  params: ParamDef[]
}

const pct = (v: number) => `${Math.round(v * 100)}%`
const num = (v: number) => v.toFixed(2)
const int = (v: number) => `${Math.round(v)}`
const signed = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2)}`

export const EFFECTS: EffectDef[] = [
  {
    key: 'grade',
    label: 'Color Grade',
    group: 'Color',
    device: 'GPU',
    hint: 'Exposure, contrast, saturation and white balance in linear space.',
    params: [
      { key: 'exposure', label: 'Exposure', min: -1, max: 1, step: 0.01, default: 0.05, format: signed },
      { key: 'contrast', label: 'Contrast', min: -1, max: 1, step: 0.01, default: 0.12, format: signed },
      { key: 'saturation', label: 'Saturation', min: -1, max: 1, step: 0.01, default: 0.14, format: signed },
      { key: 'temperature', label: 'Temperature', min: -1, max: 1, step: 0.01, default: 0.06, format: signed },
    ],
  },
  {
    key: 'thermal',
    label: 'Thermal Heatmap',
    group: 'Color',
    device: 'GPU',
    hint: 'Infrared thermal false-color mapping based on luminance.',
    params: [
      { key: 'amount', label: 'Intensity', min: 0, max: 1, step: 0.01, default: 0.5, format: pct },
      { key: 'hue_shift', label: 'Spectrum Offset', min: 0, max: 1, step: 0.01, default: 0.0, format: num },
    ],
  },
  {
    key: 'duotone',
    label: 'Duotone Map',
    group: 'Color',
    device: 'GPU',
    hint: 'Maps shadows and highlights to a custom dual-color palette.',
    params: [
      { key: 'amount', label: 'Mix', min: 0, max: 1, step: 0.01, default: 0.4, format: pct },
      { key: 'contrast', label: 'Tone Curve', min: 0.5, max: 2, step: 0.05, default: 1.1, format: num },
    ],
  },
  {
    key: 'solarize',
    label: 'Solarize',
    group: 'Color',
    device: 'GPU',
    hint: 'Tone inversion above a brightness threshold, mimicking film solarization.',
    params: [
      { key: 'amount', label: 'Amount', min: 0, max: 1, step: 0.01, default: 0.35, format: pct },
      { key: 'threshold', label: 'Threshold', min: 0.1, max: 0.9, step: 0.01, default: 0.5, format: num },
    ],
  },
  {
    key: 'chromatic',
    label: 'Chromatic Aberration',
    group: 'Optics',
    device: 'GPU',
    hint: 'Radial RGB channel separation that grows toward the frame edge.',
    params: [
      { key: 'amount', label: 'Amount', min: 0, max: 1, step: 0.01, default: 0.3, format: pct },
      { key: 'falloff', label: 'Edge Falloff', min: 0.5, max: 4, step: 0.05, default: 2, format: num },
    ],
  },
  {
    key: 'bloom',
    label: 'Bloom',
    group: 'Optics',
    device: 'GPU',
    hint: '9-tap bright-pass blur added back over the source.',
    params: [
      { key: 'amount', label: 'Intensity', min: 0, max: 1, step: 0.01, default: 0.42, format: pct },
      { key: 'threshold', label: 'Threshold', min: 0, max: 1, step: 0.01, default: 0.62, format: num },
      { key: 'radius', label: 'Radius', min: 0.5, max: 6, step: 0.1, default: 2.4, format: num },
    ],
  },
  {
    key: 'halation',
    label: 'Halation',
    group: 'Optics',
    device: 'GPU',
    hint: 'Warm red-orange light bleed around highlights, like film stock.',
    params: [{ key: 'amount', label: 'Amount', min: 0, max: 1, step: 0.01, default: 0.3, format: pct }],
  },
  {
    key: 'vignette',
    label: 'Vignette',
    group: 'Optics',
    device: 'GPU',
    hint: 'Corner falloff to pull attention toward the subject.',
    params: [
      { key: 'amount', label: 'Amount', min: 0, max: 1, step: 0.01, default: 0.45, format: pct },
      { key: 'softness', label: 'Softness', min: 0.05, max: 1, step: 0.01, default: 0.5, format: num },
    ],
  },
  {
    key: 'vignette_blur',
    label: 'Peripheral Blur',
    group: 'Optics',
    device: 'GPU',
    hint: 'Soft defocusing toward the frame edges.',
    params: [
      { key: 'amount', label: 'Blur Radius', min: 0, max: 1, step: 0.01, default: 0.3, format: pct },
      { key: 'radius', label: 'Inner Radius', min: 0.1, max: 0.9, step: 0.05, default: 0.4, format: num },
    ],
  },
  {
    key: 'lens',
    label: 'Lens Distortion',
    group: 'Optics',
    device: 'GPU',
    hint: 'Barrel or pincushion warp. Negative values pinch the frame.',
    params: [{ key: 'amount', label: 'Amount', min: -1, max: 1, step: 0.01, default: 0.2, format: signed }],
  },
  {
    key: 'sharpen',
    label: 'Unsharp Mask',
    group: 'Optics',
    device: 'GPU',
    hint: 'Cross-tap sharpening that survives platform re-compression.',
    params: [{ key: 'amount', label: 'Amount', min: 0, max: 2, step: 0.01, default: 0.6, format: num }],
  },
  {
    key: 'flare',
    label: 'Anamorphic Flare',
    group: 'Optics',
    device: 'GPU',
    hint: 'Horizontal anamorphic streak lens flare across bright highlights.',
    params: [
      { key: 'amount', label: 'Brightness', min: 0, max: 1, step: 0.01, default: 0.4, format: pct },
      { key: 'threshold', label: 'Highlight Cut', min: 0.5, max: 0.98, step: 0.01, default: 0.75, format: num },
      { key: 'length', label: 'Streak Length', min: 1, max: 8, step: 0.2, default: 3.5, format: num },
    ],
  },
  {
    key: 'rgb_split',
    label: 'Prismatic RGB Shift',
    group: 'Optics',
    device: 'GPU',
    hint: 'Horizontal channel separation across the frame.',
    params: [
      { key: 'amount', label: 'Shift Distance', min: 0, max: 1, step: 0.01, default: 0.35, format: pct },
      { key: 'angle', label: 'Angle', min: 0, max: 360, step: 5, default: 0, format: int },
    ],
  },
  {
    key: 'tilt_shift',
    label: 'Tilt-Shift Blur',
    group: 'Optics',
    device: 'GPU',
    hint: 'Miniature model depth-of-field effect with focal band.',
    params: [
      { key: 'amount', label: 'Blur Strength', min: 0, max: 1, step: 0.01, default: 0.45, format: pct },
      { key: 'position', label: 'Focus Y', min: 0.1, max: 0.9, step: 0.01, default: 0.5, format: pct },
      { key: 'width', label: 'Band Width', min: 0.05, max: 0.5, step: 0.01, default: 0.2, format: num },
    ],
  },
  {
    key: 'radial_blur',
    label: 'Radial Zoom Blur',
    group: 'Optics',
    device: 'GPU',
    hint: 'Center-outward directional motion blur.',
    params: [
      { key: 'amount', label: 'Blur Amount', min: 0, max: 1, step: 0.01, default: 0.25, format: pct },
      { key: 'samples', label: 'Quality', min: 4, max: 16, step: 1, default: 8, format: int },
    ],
  },
  {
    key: 'directional_blur',
    label: 'Motion Blur',
    group: 'Optics',
    device: 'GPU',
    hint: 'Linear directional velocity blur.',
    params: [
      { key: 'amount', label: 'Length', min: 0, max: 1, step: 0.01, default: 0.3, format: pct },
      { key: 'angle', label: 'Direction', min: 0, max: 360, step: 5, default: 0, format: int },
    ],
  },
  {
    key: 'grain',
    label: 'Film Grain',
    group: 'Texture',
    device: 'GPU/CPU',
    hint: 'Animated per-frame noise, weighted toward the midtones.',
    params: [
      { key: 'amount', label: 'Amount', min: 0, max: 1, step: 0.01, default: 0.28, format: pct },
      { key: 'size', label: 'Grain Size', min: 1, max: 8, step: 0.1, default: 2.4, format: num },
    ],
  },
  {
    key: 'particles',
    label: 'Dust Particles',
    group: 'Texture',
    device: 'GPU',
    hint: 'Procedural floating light particles composited additively.',
    params: [
      { key: 'amount', label: 'Density', min: 0, max: 1, step: 0.01, default: 0.4, format: pct },
      { key: 'speed', label: 'Drift Speed', min: 0, max: 3, step: 0.05, default: 0.8, format: num },
    ],
  },
  {
    key: 'film_burn',
    label: 'Film Light Leak',
    group: 'Texture',
    device: 'GPU',
    hint: 'Warm animated vintage film burn along the edges.',
    params: [
      { key: 'amount', label: 'Intensity', min: 0, max: 1, step: 0.01, default: 0.35, format: pct },
      { key: 'speed', label: 'Flicker Rate', min: 0.2, max: 4, step: 0.1, default: 1.2, format: num },
    ],
  },
  {
    key: 'sobel',
    label: 'Edge Contour',
    group: 'Texture',
    device: 'GPU',
    hint: 'Sobel filter edge detection overlaid onto the image.',
    params: [
      { key: 'amount', label: 'Mix', min: 0, max: 1, step: 0.01, default: 0.4, format: pct },
      { key: 'threshold', label: 'Sensitivity', min: 0.05, max: 0.5, step: 0.01, default: 0.15, format: num },
    ],
  },
  {
    key: 'dither_bayer',
    label: 'Bayer Dither',
    group: 'Texture',
    device: 'GPU',
    hint: '4x4 ordered matrix pixel dither.',
    params: [
      { key: 'amount', label: 'Amount', min: 0, max: 1, step: 0.01, default: 0.3, format: pct },
      { key: 'scale', label: 'Matrix Scale', min: 1, max: 8, step: 1, default: 2, format: int },
    ],
  },
  {
    key: 'halftone',
    label: 'Color Halftone',
    group: 'Texture',
    device: 'GPU',
    hint: 'Newspaper CMYK halftone dot screen pattern.',
    params: [
      { key: 'amount', label: 'Mix', min: 0, max: 1, step: 0.01, default: 0.4, format: pct },
      { key: 'frequency', label: 'Dot Size', min: 20, max: 200, step: 5, default: 80, format: int },
    ],
  },
  {
    key: 'posterize',
    label: 'Posterize',
    group: 'Texture',
    device: 'GPU',
    hint: 'Quantize each channel to a fixed number of levels.',
    params: [{ key: 'levels', label: 'Levels', min: 2, max: 32, step: 1, default: 10, format: int }],
  },
  {
    key: 'pixelate',
    label: 'Pixelate',
    group: 'Texture',
    device: 'GPU',
    hint: 'Snap sampling to a coarse block grid.',
    params: [{ key: 'size', label: 'Block Size', min: 2, max: 80, step: 1, default: 10, format: int }],
  },
  {
    key: 'scanlines',
    label: 'Scanlines',
    group: 'Signal',
    device: 'GPU',
    hint: 'CRT-style horizontal line modulation.',
    params: [
      { key: 'amount', label: 'Amount', min: 0, max: 1, step: 0.01, default: 0.25, format: pct },
      { key: 'density', label: 'Density', min: 80, max: 1400, step: 10, default: 520, format: int },
    ],
  },
  {
    key: 'crt',
    label: 'CRT Display',
    group: 'Signal',
    device: 'GPU',
    hint: 'Curved glass tube reflection, phosphor triad, and corner vignette.',
    params: [
      { key: 'amount', label: 'Distortion', min: 0, max: 1, step: 0.01, default: 0.35, format: pct },
      { key: 'curvature', label: 'Tube Curve', min: 0, max: 0.5, step: 0.01, default: 0.15, format: num },
    ],
  },
  {
    key: 'glitch',
    label: 'Digital Glitch',
    group: 'Signal',
    device: 'GPU',
    hint: 'Random horizontal block displacement with channel tearing.',
    params: [
      { key: 'amount', label: 'Amount', min: 0, max: 1, step: 0.01, default: 0.3, format: pct },
      { key: 'speed', label: 'Rate', min: 0.1, max: 6, step: 0.1, default: 1.6, format: num },
    ],
  },
  {
    key: 'glitch_wave',
    label: 'Analog Sync Loss',
    group: 'Signal',
    device: 'GPU',
    hint: 'Horizontal sync roll tear across the frame.',
    params: [
      { key: 'amount', label: 'Tear Amount', min: 0, max: 1, step: 0.01, default: 0.4, format: pct },
      { key: 'speed', label: 'Sync Rate', min: 0.2, max: 5, step: 0.1, default: 1.5, format: num },
    ],
  },
  {
    key: 'vhs',
    label: 'VHS Wobble',
    group: 'Signal',
    device: 'GPU',
    hint: 'Analog tape head wobble with tracking noise.',
    params: [
      { key: 'amount', label: 'Amount', min: 0, max: 1, step: 0.01, default: 0.3, format: pct },
      { key: 'frequency', label: 'Frequency', min: 4, max: 90, step: 1, default: 26, format: int },
    ],
  },
  {
    key: 'zoom',
    label: 'Punch Zoom',
    group: 'Transform',
    device: 'GPU',
    hint: 'Scale about the frame center to crop platform watermarks.',
    params: [
      { key: 'scale', label: 'Scale', min: 1, max: 2, step: 0.005, default: 1.06, format: (v) => `${v.toFixed(3)}x` },
      { key: 'rotate', label: 'Rotate', min: -8, max: 8, step: 0.05, default: 0, format: (v) => `${v.toFixed(2)}°` },
    ],
  },
  {
    key: 'prism',
    label: 'Kaleidoscope Prism',
    group: 'Transform',
    device: 'GPU',
    hint: 'Symmetric angular kaleidoscope reflection.',
    params: [
      { key: 'amount', label: 'Intensity', min: 0, max: 1, step: 0.01, default: 0.35, format: pct },
      { key: 'segments', label: 'Facets', min: 3, max: 12, step: 1, default: 6, format: int },
    ],
  },
  {
    key: 'ripple',
    label: 'Water Ripple',
    group: 'Transform',
    device: 'GPU',
    hint: 'Concentric liquid wave displacement.',
    params: [
      { key: 'amount', label: 'Amplitude', min: 0, max: 1, step: 0.01, default: 0.3, format: pct },
      { key: 'frequency', label: 'Wave Frequency', min: 5, max: 60, step: 1, default: 25, format: int },
    ],
  },
]

export const EFFECT_GROUPS: EffectGroup[] = ['Color', 'Optics', 'Texture', 'Signal', 'Transform']

export type EffectState = {
  enabled: boolean
  params: Record<string, number>
}

export function defaultEffectStates(): Record<string, EffectState> {
  const out: Record<string, EffectState> = {}
  for (const def of EFFECTS) {
    const params: Record<string, number> = {}
    for (const p of def.params) params[p.key] = p.default
    out[def.key] = { enabled: false, params }
  }
  // A tasteful starting stack so the preview shows something immediately.
  out.grade.enabled = true
  out.grain.enabled = true
  out.vignette.enabled = true
  return out
}

export function effectDef(key: string): EffectDef {
  const def = EFFECTS.find((e) => e.key === key)
  if (!def) throw new Error(`Unknown effect: ${key}`)
  return def
}

/** Presets are just batches of effect states. */
export const PRESETS: { name: string; note: string; apply: Record<string, Partial<EffectState> & { params?: Record<string, number> }> }[] = [
  {
    name: 'Clean Repost',
    note: 'Minimal, safe for any platform',
    apply: {
      grade: { enabled: true, params: { exposure: 0.04, contrast: 0.1, saturation: 0.1, temperature: 0.03 } },
      sharpen: { enabled: true, params: { amount: 0.5 } },
      zoom: { enabled: true, params: { scale: 1.03, rotate: 0 } },
    },
  },
  {
    name: 'Film 16mm',
    note: 'Grain, halation, soft corners',
    apply: {
      grade: { enabled: true, params: { exposure: 0.02, contrast: 0.16, saturation: -0.06, temperature: 0.18 } },
      grain: { enabled: true, params: { amount: 0.45, size: 3.2 } },
      halation: { enabled: true, params: { amount: 0.42 } },
      vignette: { enabled: true, params: { amount: 0.55, softness: 0.55 } },
      bloom: { enabled: true, params: { amount: 0.3, threshold: 0.7, radius: 3 } },
    },
  },
  {
    name: 'VHS Archive',
    note: 'Tape wobble, scanlines, tearing',
    apply: {
      vhs: { enabled: true, params: { amount: 0.5, frequency: 22 } },
      scanlines: { enabled: true, params: { amount: 0.4, density: 420 } },
      chromatic: { enabled: true, params: { amount: 0.5, falloff: 1.4 } },
      grain: { enabled: true, params: { amount: 0.5, size: 2 } },
      grade: { enabled: true, params: { exposure: 0, contrast: 0.2, saturation: 0.25, temperature: -0.12 } },
    },
  },
  {
    name: 'Hyper Feed',
    note: 'Punchy, high contrast, glow',
    apply: {
      grade: { enabled: true, params: { exposure: 0.12, contrast: 0.28, saturation: 0.3, temperature: 0.05 } },
      bloom: { enabled: true, params: { amount: 0.55, threshold: 0.55, radius: 2.2 } },
      sharpen: { enabled: true, params: { amount: 0.9 } },
      chromatic: { enabled: true, params: { amount: 0.22, falloff: 2.4 } },
      zoom: { enabled: true, params: { scale: 1.08, rotate: 0 } },
    },
  },
  {
    name: 'Signal Lost',
    note: 'Glitch blocks and dust',
    apply: {
      glitch: { enabled: true, params: { amount: 0.45, speed: 2.4 } },
      particles: { enabled: true, params: { amount: 0.55, speed: 1.2 } },
      posterize: { enabled: true, params: { levels: 12 } },
      grade: { enabled: true, params: { exposure: -0.05, contrast: 0.3, saturation: -0.2, temperature: -0.2 } },
    },
  },
]
