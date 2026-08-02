/**
 * Exact frame timing.
 *
 * Everything that decides "when is frame N" goes through here. Frame rates are
 * kept as exact rationals (num/den) rather than floats, because the naive
 * approaches both break at high frame rates:
 *
 *   - Accumulating `t += 1 / fps` drifts, since 1/120 is not representable in
 *     binary floating point. Over a 10 minute 120 fps export that is a visible
 *     desync against the audio track.
 *   - Even `t = i / fps` is wrong for the NTSC pull-down rates, because the
 *     nominal 29.97 / 59.94 / 119.88 are shorthand for 30000/1001 etc. Using
 *     the rounded decimal accumulates ~0.1 s of error per hour.
 *
 * Timestamps are therefore always computed as `index * den / num`, evaluated in
 * a single double-precision operation from integers. That is exactly
 * representable for every rate in RATE_TABLE up to well past any realistic
 * export length, so frame N lands where the container says it should.
 *
 * This module is pure and has no DOM dependencies so it can be unit tested
 * directly in node.
 */

export type FrameRate = {
  /** Numerator of the exact rate, in frames. */
  num: number
  /** Denominator of the exact rate, in seconds. */
  den: number
}

export type FrameRateOption = FrameRate & {
  /** Value stored in ExportState.fps. Unique across the table. */
  fps: number
  label: string
  /** Shown next to the label to explain why the rate exists. */
  note: string
  /** True for rates above 60, which need extra encoder headroom. */
  highFrameRate: boolean
}

/**
 * Every selectable rate, with its exact rational form.
 *
 * The `fps` field is the nominal number the rest of the app passes around, and
 * doubles as the lookup key, so it must stay unique.
 */
export const RATE_TABLE: FrameRateOption[] = [
  { fps: 23.976, num: 24000, den: 1001, label: '23.976', note: 'film / NTSC pulldown', highFrameRate: false },
  { fps: 24, num: 24, den: 1, label: '24', note: 'cinema', highFrameRate: false },
  { fps: 25, num: 25, den: 1, label: '25', note: 'PAL', highFrameRate: false },
  { fps: 29.97, num: 30000, den: 1001, label: '29.97', note: 'NTSC broadcast', highFrameRate: false },
  { fps: 30, num: 30, den: 1, label: '30', note: 'web standard', highFrameRate: false },
  { fps: 48, num: 48, den: 1, label: '48', note: 'high frame rate film', highFrameRate: false },
  { fps: 50, num: 50, den: 1, label: '50', note: 'PAL double', highFrameRate: false },
  { fps: 59.94, num: 60000, den: 1001, label: '59.94', note: 'NTSC double', highFrameRate: false },
  { fps: 60, num: 60, den: 1, label: '60', note: 'smooth motion', highFrameRate: false },
  { fps: 90, num: 90, den: 1, label: '90', note: 'high frame rate', highFrameRate: true },
  { fps: 100, num: 100, den: 1, label: '100', note: 'PAL slow motion', highFrameRate: true },
  { fps: 119.88, num: 120000, den: 1001, label: '119.88', note: 'NTSC slow motion', highFrameRate: true },
  { fps: 120, num: 120, den: 1, label: '120', note: 'max slow motion', highFrameRate: true },
]

/** The highest rate the export pipeline accepts. */
export const MAX_FRAME_RATE = 120

const RATE_BY_FPS = new Map(RATE_TABLE.map((rate) => [rate.fps, rate]))

/**
 * Resolves a nominal fps number to its exact rational rate.
 *
 * Unknown values (a restored session from a future build, a hand-edited
 * project file) fall back to the closest rate in the table rather than
 * throwing, so a bad number can never wedge an export.
 */
export function resolveFrameRate(fps: number): FrameRateOption {
  const exact = RATE_BY_FPS.get(fps)
  if (exact) return exact

  if (!Number.isFinite(fps) || fps <= 0) {
    return RATE_BY_FPS.get(30) as FrameRateOption
  }

  let closest = RATE_TABLE[0]
  for (const rate of RATE_TABLE) {
    if (Math.abs(rate.fps - fps) < Math.abs(closest.fps - fps)) closest = rate
  }
  return closest
}

/** The exact rate as a float, for display and for non-timing math. */
export function rateToNumber(rate: FrameRate): number {
  return rate.num / rate.den
}

/**
 * Exact presentation timestamp of frame `index`, in seconds.
 *
 * Computed as a single division of integers so no error accumulates across a
 * sequence, unlike repeated addition of a frame duration.
 */
export function frameTimestamp(index: number, rate: FrameRate): number {
  return (index * rate.den) / rate.num
}

/**
 * Duration of frame `index`, in seconds.
 *
 * Derived as the gap to the next frame's exact timestamp rather than a constant
 * `den/num`, so the durations of a run of frames sum to exactly the timestamp
 * of the frame after it. Without this, a 120 fps track accumulates a rounding
 * gap that the muxer has to paper over, which shows up as jitter.
 */
export function frameDuration(index: number, rate: FrameRate): number {
  return frameTimestamp(index + 1, rate) - frameTimestamp(index, rate)
}

/**
 * Number of whole frames that fit in `seconds` at `rate`.
 *
 * Rounds to the nearest frame with a small epsilon so a clip whose duration is
 * a hair under an exact frame boundary (very common, since container durations
 * are themselves quantised) does not silently lose its last frame.
 */
export function frameCountFor(seconds: number, rate: FrameRate): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 1
  const exact = (seconds * rate.num) / rate.den
  return Math.max(1, Math.round(exact - 1e-9))
}

/** Frame index containing `seconds`. */
export function frameIndexAt(seconds: number, rate: FrameRate): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0
  return Math.floor((seconds * rate.num) / rate.den + 1e-9)
}

/**
 * Snaps a time to the exact timestamp of the frame containing it. Used so
 * scrubbing and trim points land on real frame boundaries.
 */
export function snapToFrame(seconds: number, rate: FrameRate): number {
  return frameTimestamp(frameIndexAt(seconds, rate), rate)
}

/**
 * Generates the exact source timestamps to sample for an export.
 *
 * Monotonically increasing by construction, which is what lets the decoder run
 * its optimised single-pass path instead of seeking per frame.
 */
export function* frameTimestamps(
  startSeconds: number,
  frameCount: number,
  rate: FrameRate,
): Generator<number> {
  for (let i = 0; i < frameCount; i += 1) {
    yield startSeconds + frameTimestamp(i, rate)
  }
}

/**
 * Suggested minimum bitrate in Mbps for a given output size and rate.
 *
 * High frame rate output needs proportionally more bits to avoid the encoder
 * eating detail to hit the target, so the export panel uses this to warn when
 * the chosen bitrate is too low for 4K120 style settings.
 */
export function recommendedBitrate(width: number, height: number, fps: number): number {
  // ~0.09 bits per pixel per frame is a reasonable floor for H.264 at these
  // resolutions before quality visibly falls apart.
  const bitsPerSecond = width * height * fps * 0.09
  return Math.max(4, Math.round(bitsPerSecond / 1_000_000))
}
