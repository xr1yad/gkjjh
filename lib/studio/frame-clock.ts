/**
 * Pure timing, sizing and bitrate math for the studio pipeline.
 *
 * Nothing in this module touches the DOM, WebGL or WebCodecs, so every helper
 * is unit-testable in a plain node environment.
 */

/** Single source of truth for selectable export frame rates. */
export const SUPPORTED_FPS = [24, 25, 30, 50, 60, 90, 100, 120] as const

export type SupportedFps = (typeof SUPPORTED_FPS)[number]

export const MIN_FPS = 1
export const MAX_FPS = 120

/** Frame rates above this are treated as high-frame-rate in the UI. */
export const HFR_THRESHOLD = 60

/**
 * Coerces any user/file supplied value into a usable frame rate.
 * Rejects NaN, Infinity, zero and negatives by falling back, then clamps to
 * the supported [1, 120] window.
 */
export function clampFps(value: unknown, fallback = 30): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n) || n <= 0) return fallback
  const clamped = Math.min(MAX_FPS, Math.max(MIN_FPS, n))
  // Keep three decimals so 59.94 style rates survive without float noise.
  return Math.round(clamped * 1000) / 1000
}

/** Snaps a detected source rate (59.94, 29.97, 119.88…) to the closest option. */
export function nearestSupportedFps(sourceFps: unknown, fallback = 30): number {
  const n = typeof sourceFps === 'number' ? sourceFps : Number(sourceFps)
  if (!Number.isFinite(n) || n <= 0) return fallback
  let best: number = SUPPORTED_FPS[0]
  let bestDelta = Number.POSITIVE_INFINITY
  for (const candidate of SUPPORTED_FPS) {
    const delta = Math.abs(candidate - n)
    if (delta < bestDelta) {
      best = candidate
      bestDelta = delta
    }
  }
  return best
}

/** Total number of frames the encoder will emit for a trim span. */
export function frameCount(trimIn: number, trimOut: number, fps: number): number {
  const rate = clampFps(fps)
  const span = Math.max(0, (Number.isFinite(trimOut) ? trimOut : 0) - (Number.isFinite(trimIn) ? trimIn : 0))
  return Math.max(1, Math.round(span * rate))
}

/**
 * Yields the exact source timestamp of every exported frame.
 *
 * Each value is recomputed from the frame index rather than accumulated, so no
 * drift builds up across long high-frame-rate exports.
 */
export function* frameTimestamps(
  trimIn: number,
  trimOut: number,
  fps: number,
): Generator<number, void, unknown> {
  const rate = clampFps(fps)
  const start = Number.isFinite(trimIn) ? Math.max(0, trimIn) : 0
  const total = frameCount(start, trimOut, rate)
  for (let i = 0; i < total; i += 1) {
    yield start + i / rate
  }
}

/** Timestamp of a single frame index, matching `frameTimestamps` exactly. */
export function frameTimestamp(trimIn: number, fps: number, index: number): number {
  const rate = clampFps(fps)
  const start = Number.isFinite(trimIn) ? Math.max(0, trimIn) : 0
  return start + index / rate
}

export type UploadSize = { width: number; height: number }

/**
 * Aspect-preserving downscale target for a GPU texture upload.
 * Returns the source size untouched when it already fits under `maxDim`.
 */
export function textureUploadSize(srcW: number, srcH: number, maxDim: number): UploadSize {
  const w = Math.max(1, Math.round(Number.isFinite(srcW) ? srcW : 1))
  const h = Math.max(1, Math.round(Number.isFinite(srcH) ? srcH : 1))
  if (!Number.isFinite(maxDim) || maxDim <= 0) return { width: w, height: h }
  const longest = Math.max(w, h)
  if (longest <= maxDim) return { width: w, height: h }
  const scale = maxDim / longest
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  }
}

/**
 * Bits-per-pixel-per-frame heuristic for a sane default/floor bitrate in Mbps.
 * 12 Mbps is wildly under-provisioned for 4K120, which this exposes.
 */
export function suggestBitrate(width: number, height: number, fps: number): number {
  const w = Math.max(1, Number.isFinite(width) ? width : 1)
  const h = Math.max(1, Number.isFinite(height) ? height : 1)
  const rate = clampFps(fps)
  // Per-frame efficiency improves slightly at higher rates, but never enough to
  // keep the total flat — so the result stays monotonic in both pixels and fps.
  const bpp = 0.1 * Math.pow(30 / rate, 0.25)
  const mbps = (w * h * rate * bpp) / 1_000_000
  return Math.max(2, Math.round(mbps))
}

/** True when the export rate exceeds the source rate, forcing frame duplication. */
export function willDuplicateFrames(sourceFps: number | null, targetFps: number): boolean {
  if (!sourceFps || !Number.isFinite(sourceFps) || sourceFps <= 0) return false
  return clampFps(targetFps) > sourceFps + 0.5
}
