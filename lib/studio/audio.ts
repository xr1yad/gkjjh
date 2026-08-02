'use client'

/**
 * The studio's audio pipeline.
 *
 * Source audio is decoded with mediabunny (never by playing an <audio> or
 * <video> element, which would be realtime and lossy on timing), mixed and
 * processed through an OfflineAudioContext graph, measured for real loudness,
 * and handed back as a single AudioBuffer that the encoder muxes alongside the
 * video track.
 *
 * Nothing here touches the network.
 */

import {
  ALL_FORMATS,
  AudioBufferSink,
  BlobSource,
  Input,
  canEncodeAudio,
  type AudioCodec,
} from 'mediabunny'

/* ------------------------------------------------------------------ state -- */

export type AudioTrackState = {
  id: string
  name: string
  url: string
  /** Linear gain, 0–2. */
  gain: number
  /** Seconds from the start of the exported clip. */
  offset: number
  muted: boolean
  duration: number
}

export type VolumeKeyframe = {
  id: string
  /** Seconds from the start of the exported clip. */
  time: number
  /** Linear gain, 0–2. */
  gain: number
}

export type AudioState = {
  /** Master switch for writing an audio track at all. */
  enabled: boolean
  muteSource: boolean
  /** Linear gain applied to the clip's own audio, 0–2. */
  sourceGain: number
  fadeIn: number
  fadeOut: number
  keyframes: VolumeKeyframe[]
  normalize: boolean
  /** Target true peak in dBFS for the normalize pass. */
  normalizeTarget: number
  /** Target integrated loudness in LUFS, used when `normalizeMode` is 'loudness'. */
  loudnessTarget: number
  normalizeMode: 'peak' | 'loudness'
  compressor: {
    enabled: boolean
    threshold: number
    ratio: number
    attack: number
    release: number
    knee: number
  }
  eq: {
    enabled: boolean
    low: number
    mid: number
    high: number
    midFreq: number
  }
  limiter: {
    enabled: boolean
    /** Ceiling in dBFS. */
    ceiling: number
  }
  codec: 'auto' | 'aac' | 'opus'
  /** kbps. */
  bitrate: number
  /** 0 means "follow the source". */
  sampleRate: number
  /** 0 means "follow the source". */
  channels: number
  tracks: AudioTrackState[]
}

export function defaultAudioState(): AudioState {
  return {
    enabled: true,
    muteSource: false,
    sourceGain: 1,
    fadeIn: 0,
    fadeOut: 0.35,
    keyframes: [],
    normalize: true,
    normalizeTarget: -1,
    loudnessTarget: -14,
    normalizeMode: 'loudness',
    compressor: {
      enabled: false,
      threshold: -18,
      ratio: 3,
      attack: 0.008,
      release: 0.18,
      knee: 6,
    },
    eq: { enabled: false, low: 0, mid: 0, high: 0, midFreq: 1600 },
    limiter: { enabled: true, ceiling: -0.6 },
    codec: 'auto',
    bitrate: 192,
    sampleRate: 0,
    channels: 0,
    tracks: [],
  }
}

/* ----------------------------------------------------------------- helpers -- */

export const dbToGain = (db: number) => Math.pow(10, db / 20)
export const gainToDb = (gain: number) => 20 * Math.log10(Math.max(gain, 1e-9))

function createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer {
  try {
    return new AudioBuffer({ numberOfChannels: channels, length, sampleRate })
  } catch {
    // Older Safari has no AudioBuffer constructor.
    return new OfflineAudioContext(channels, length, sampleRate).createBuffer(
      channels,
      length,
      sampleRate,
    )
  }
}

/** Park-Miller LCG, matching the video path so a seed behaves consistently. */
function makeRandom(seed: number) {
  let state = (seed || 1) % 2147483647
  if (state <= 0) state += 2147483646
  return () => {
    state = (state * 16807) % 2147483647
    return (state - 1) / 2147483646
  }
}

/* ------------------------------------------------------------------ decode -- */

const decodeCache = new Map<string, Promise<AudioBuffer | null>>()

/**
 * Decodes an entire media file's primary audio track into one AudioBuffer.
 * Returns null when the file genuinely has no audio track.
 */
export function decodeMediaAudio(url: string): Promise<AudioBuffer | null> {
  const cached = decodeCache.get(url)
  if (cached) return cached
  const promise = decodeMediaAudioUncached(url)
  decodeCache.set(url, promise)
  // A failed decode should not be cached as a permanent negative result.
  promise.catch(() => decodeCache.delete(url))
  return promise
}

export function forgetDecodedAudio(url: string) {
  decodeCache.delete(url)
}

async function decodeMediaAudioUncached(url: string): Promise<AudioBuffer | null> {
  const response = await fetch(url)
  if (!response.ok) throw new Error('The media file could not be read for audio decoding.')
  const blob = await response.blob()

  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryAudioTrack()
    if (!track) return null

    const sink = new AudioBufferSink(track)
    const chunks: { buffer: AudioBuffer; timestamp: number }[] = []
    let sampleRate = track.sampleRate
    let channels = track.numberOfChannels
    let end = 0

    for await (const wrapped of sink.buffers()) {
      sampleRate = wrapped.buffer.sampleRate
      channels = Math.max(channels, wrapped.buffer.numberOfChannels)
      chunks.push({ buffer: wrapped.buffer, timestamp: wrapped.timestamp })
      end = Math.max(end, wrapped.timestamp + wrapped.duration)
    }
    if (!chunks.length) return null

    const length = Math.max(1, Math.ceil(end * sampleRate))
    const out = createBuffer(channels, length, sampleRate)

    for (const chunk of chunks) {
      const offset = Math.round(chunk.timestamp * sampleRate)
      for (let channel = 0; channel < channels; channel += 1) {
        const from = chunk.buffer.getChannelData(
          Math.min(channel, chunk.buffer.numberOfChannels - 1),
        )
        const to = out.getChannelData(channel)
        const count = Math.min(from.length, length - offset)
        if (count <= 0) continue
        to.set(count === from.length ? from : from.subarray(0, count), offset)
      }
    }

    return out
  } finally {
    input.dispose()
  }
}

/* ------------------------------------------------------------- measurement -- */

type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number }

function highShelf(fs: number, f0: number, q: number, gainDb: number): Biquad {
  const a = Math.pow(10, gainDb / 40)
  const w0 = (2 * Math.PI * f0) / fs
  const cos = Math.cos(w0)
  const alpha = Math.sin(w0) / (2 * q)
  const sqrtA = Math.sqrt(a)
  const a0 = a + 1 - (a - 1) * cos + 2 * sqrtA * alpha
  return {
    b0: (a * (a + 1 + (a - 1) * cos + 2 * sqrtA * alpha)) / a0,
    b1: (-2 * a * (a - 1 + (a + 1) * cos)) / a0,
    b2: (a * (a + 1 + (a - 1) * cos - 2 * sqrtA * alpha)) / a0,
    a1: (2 * (a - 1 - (a + 1) * cos)) / a0,
    a2: (a + 1 - (a - 1) * cos - 2 * sqrtA * alpha) / a0,
  }
}

function highPass(fs: number, f0: number, q: number): Biquad {
  const w0 = (2 * Math.PI * f0) / fs
  const cos = Math.cos(w0)
  const alpha = Math.sin(w0) / (2 * q)
  const a0 = 1 + alpha
  return {
    b0: ((1 + cos) / 2) / a0,
    b1: (-(1 + cos)) / a0,
    b2: ((1 + cos) / 2) / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  }
}

function filterInto(input: Float32Array, output: Float32Array, f: Biquad) {
  let x1 = 0
  let x2 = 0
  let y1 = 0
  let y2 = 0
  for (let i = 0; i < input.length; i += 1) {
    const x0 = input[i]
    const y0 = f.b0 * x0 + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2
    x2 = x1
    x1 = x0
    y2 = y1
    y1 = y0
    output[i] = y0
  }
}

export type LoudnessReport = {
  /** Sample peak in dBFS. */
  peakDb: number
  /** Integrated loudness in LUFS (ITU-R BS.1770-4, gated). */
  lufs: number
}

/**
 * Real gated loudness measurement. The K-weighting filters are designed
 * analytically so the result is correct at any sample rate, not just 48 kHz.
 */
export function measureLoudness(buffer: AudioBuffer): LoudnessReport {
  const fs = buffer.sampleRate
  const shelf = highShelf(fs, 1681.974450955533, 0.7071752369554196, 3.999843853973347)
  const hp = highPass(fs, 38.13547087602444, 0.5003270373238773)

  let peak = 0
  const blockSize = Math.max(1, Math.round(0.4 * fs))
  const hop = Math.max(1, Math.round(0.1 * fs))
  const blockCount = Math.max(1, Math.floor((buffer.length - blockSize) / hop) + 1)
  const blockPower = new Float64Array(blockCount)

  const scratchA = new Float32Array(buffer.length)
  const scratchB = new Float32Array(buffer.length)

  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < data.length; i += 1) {
      const abs = Math.abs(data[i])
      if (abs > peak) peak = abs
    }
    filterInto(data, scratchA, shelf)
    filterInto(scratchA, scratchB, hp)

    // L and R both carry weight 1.0 in BS.1770; extra channels are treated the
    // same, which is the correct behaviour for the stereo/mono material here.
    for (let b = 0; b < blockCount; b += 1) {
      const start = b * hop
      const stop = Math.min(start + blockSize, scratchB.length)
      let sum = 0
      for (let i = start; i < stop; i += 1) sum += scratchB[i] * scratchB[i]
      blockPower[b] += sum / Math.max(1, stop - start)
    }
  }

  const loudnessOf = (power: number) => -0.691 + 10 * Math.log10(Math.max(power, 1e-12))

  // Absolute gate at -70 LUFS.
  let gatedSum = 0
  let gatedCount = 0
  for (let b = 0; b < blockCount; b += 1) {
    if (loudnessOf(blockPower[b]) <= -70) continue
    gatedSum += blockPower[b]
    gatedCount += 1
  }
  if (!gatedCount) {
    return { peakDb: gainToDb(peak), lufs: -Infinity }
  }

  // Relative gate at -10 LU below the absolute-gated mean.
  const relativeThreshold = loudnessOf(gatedSum / gatedCount) - 10
  let finalSum = 0
  let finalCount = 0
  for (let b = 0; b < blockCount; b += 1) {
    const value = loudnessOf(blockPower[b])
    if (value <= -70 || value <= relativeThreshold) continue
    finalSum += blockPower[b]
    finalCount += 1
  }

  const power = finalCount ? finalSum / finalCount : gatedSum / gatedCount
  return { peakDb: gainToDb(peak), lufs: loudnessOf(power) }
}

/* ------------------------------------------------------------------ dither -- */

export type DitherOptions = {
  /** 0–1. */
  amount: number
  bitDepth: number
  seed: number
  /** Linear amplitude of the masking tone, e.g. 10^(-70/20). */
  toneLevel: number
  toneHz: number
}

/**
 * The same TPDF + 2nd-order noise shaping used by public/dither-worklet.js,
 * applied directly to a rendered buffer. Used when AudioWorklet is unavailable.
 */
export function ditherBufferInPlace(buffer: AudioBuffer, options: DitherOptions) {
  if (options.amount <= 0) return
  const step = 1 / Math.pow(2, options.bitDepth - 1)
  const toneInc = (2 * Math.PI * options.toneHz) / buffer.sampleRate

  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const random = makeRandom(channel === 0 ? options.seed : options.seed * 7919 + 13)
    const data = buffer.getChannelData(channel)
    let e1 = 0
    let e2 = 0
    let phase = 0

    for (let i = 0; i < data.length; i += 1) {
      const noise = (random() + random() - 1) * step * options.amount
      const shaped = data[i] + noise + 1.8 * e1 - 0.9 * e2
      const quantized = Math.round(shaped / step) * step
      e2 = e1
      e1 = quantized - shaped

      let value = quantized
      if (options.toneLevel > 0) value += Math.sin(phase) * options.toneLevel * options.amount
      phase += toneInc

      data[i] = Math.max(-1, Math.min(1, value))
    }
  }
}

/* ------------------------------------------------------------------ render -- */

export type AudioRenderRequest = {
  audio: AudioState
  /** Decoded audio of the clip itself, or null when it has none. */
  sourceBuffer: AudioBuffer | null
  /** Decoded buffers for the user-added tracks, keyed by track id. */
  extraBuffers: Map<string, AudioBuffer>
  /** Where in the source the export starts. */
  trimIn: number
  /** Length of the export in seconds. */
  duration: number
  /** Forced output sample rate, e.g. from a RealPass profile. 0 follows the state. */
  sampleRate?: number
  /** Forced output channel count. 0 follows the state. */
  channels?: number
  dither: DitherOptions | null
}

export type AudioRenderResult = {
  buffer: AudioBuffer
  loudness: LoudnessReport
  /** Gain the normalize pass applied, in dB. */
  normalizeDb: number
  ditherPath: 'worklet' | 'offline' | 'none'
}

let workletModuleFailed = false

function buildGraph(
  ctx: OfflineAudioContext,
  req: AudioRenderRequest,
  makeupGain: number,
  useWorklet: boolean,
) {
  const { audio } = req
  const mix = ctx.createGain()
  mix.gain.value = 1

  if (req.sourceBuffer && !audio.muteSource) {
    const node = ctx.createBufferSource()
    node.buffer = req.sourceBuffer
    const gain = ctx.createGain()
    gain.gain.value = audio.sourceGain

    // Volume automation. Keyframe times are relative to the export start.
    const keys = [...audio.keyframes].sort((a, b) => a.time - b.time)
    if (keys.length) {
      gain.gain.cancelScheduledValues(0)
      gain.gain.setValueAtTime(keys[0].gain * audio.sourceGain, 0)
      for (const key of keys) {
        gain.gain.linearRampToValueAtTime(
          key.gain * audio.sourceGain,
          Math.max(0, Math.min(key.time, req.duration)),
        )
      }
    }

    node.connect(gain).connect(mix)
    node.start(0, Math.max(0, req.trimIn), req.duration)
  }

  for (const track of audio.tracks) {
    if (track.muted) continue
    const buffer = req.extraBuffers.get(track.id)
    if (!buffer) continue
    const node = ctx.createBufferSource()
    node.buffer = buffer
    const gain = ctx.createGain()
    gain.gain.value = track.gain
    node.connect(gain).connect(mix)
    const when = Math.max(0, track.offset)
    if (when < req.duration) node.start(when, 0, Math.min(buffer.duration, req.duration - when))
  }

  let chain: AudioNode = mix

  if (audio.eq.enabled) {
    const low = ctx.createBiquadFilter()
    low.type = 'lowshelf'
    low.frequency.value = 180
    low.gain.value = audio.eq.low

    const mid = ctx.createBiquadFilter()
    mid.type = 'peaking'
    mid.frequency.value = audio.eq.midFreq
    mid.Q.value = 0.9
    mid.gain.value = audio.eq.mid

    const high = ctx.createBiquadFilter()
    high.type = 'highshelf'
    high.frequency.value = 6400
    high.gain.value = audio.eq.high

    chain.connect(low)
    low.connect(mid)
    mid.connect(high)
    chain = high
  }

  if (audio.compressor.enabled) {
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = audio.compressor.threshold
    comp.ratio.value = audio.compressor.ratio
    comp.attack.value = audio.compressor.attack
    comp.release.value = audio.compressor.release
    comp.knee.value = audio.compressor.knee
    chain.connect(comp)
    chain = comp
  }

  // Normalize makeup runs before the limiter so the limiter is what actually
  // guarantees the ceiling.
  if (makeupGain !== 1) {
    const makeup = ctx.createGain()
    makeup.gain.value = makeupGain
    chain.connect(makeup)
    chain = makeup
  }

  // Fades sit at the end so they clamp the final signal, not a pre-gain one.
  if (audio.fadeIn > 0 || audio.fadeOut > 0) {
    const fade = ctx.createGain()
    const fadeIn = Math.max(0, Math.min(audio.fadeIn, req.duration))
    const fadeOut = Math.max(0, Math.min(audio.fadeOut, req.duration - fadeIn))
    fade.gain.setValueAtTime(fadeIn > 0 ? 0.0001 : 1, 0)
    if (fadeIn > 0) fade.gain.exponentialRampToValueAtTime(1, fadeIn)
    if (fadeOut > 0) {
      fade.gain.setValueAtTime(1, Math.max(fadeIn, req.duration - fadeOut))
      fade.gain.exponentialRampToValueAtTime(0.0001, req.duration)
    }
    chain.connect(fade)
    chain = fade
  }

  if (audio.limiter.enabled) {
    // A compressor with a very high ratio and a fast attack is a real
    // brickwall-style limiter; the ceiling is set by the threshold.
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = audio.limiter.ceiling
    limiter.ratio.value = 20
    limiter.attack.value = 0.001
    limiter.release.value = 0.06
    limiter.knee.value = 0
    chain.connect(limiter)
    chain = limiter
  }

  if (useWorklet && req.dither && req.dither.amount > 0) {
    const dither = new AudioWorkletNode(ctx, 'dither-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [ctx.destination.channelCount],
      processorOptions: { seed: req.dither.seed },
    })
    dither.parameters.get('amount')!.value = req.dither.amount
    dither.parameters.get('bitDepth')!.value = req.dither.bitDepth
    dither.parameters.get('toneLevel')!.value = req.dither.toneLevel
    dither.parameters.get('toneHz')!.value = req.dither.toneHz
    chain.connect(dither)
    chain = dither
  }

  chain.connect(ctx.destination)
}

/**
 * Renders the finished audio for one export. Runs the graph twice when
 * normalization is on: once to measure real loudness, once with the measured
 * makeup gain applied.
 */
export async function renderExportAudio(
  req: AudioRenderRequest,
  signal?: { aborted: boolean },
): Promise<AudioRenderResult | null> {
  const { audio } = req
  if (!audio.enabled) return null

  const hasSource = Boolean(req.sourceBuffer) && !audio.muteSource
  const hasExtra = audio.tracks.some((t) => !t.muted && req.extraBuffers.has(t.id))
  if (!hasSource && !hasExtra) return null

  const sampleRate =
    req.sampleRate || audio.sampleRate || req.sourceBuffer?.sampleRate || 48000
  const channels = Math.max(
    1,
    Math.min(2, req.channels || audio.channels || req.sourceBuffer?.numberOfChannels || 2),
  )
  const length = Math.max(1, Math.ceil(req.duration * sampleRate))

  const render = async (makeup: number, allowDither: boolean) => {
    const ctx = new OfflineAudioContext(channels, length, sampleRate)
    let useWorklet = false
    if (allowDither && req.dither && req.dither.amount > 0 && !workletModuleFailed) {
      try {
        await ctx.audioWorklet.addModule('/dither-worklet.js')
        useWorklet = true
      } catch {
        // Fall back to the offline JS pass, which runs the identical math.
        workletModuleFailed = true
      }
    }
    buildGraph(ctx, req, makeup, useWorklet)
    const buffer = await ctx.startRendering()
    return { buffer, useWorklet }
  }

  if (signal?.aborted) throw new DOMException('Audio render canceled', 'AbortError')

  let makeup = 1
  let normalizeDb = 0
  if (audio.normalize) {
    const probe = await render(1, false)
    if (signal?.aborted) throw new DOMException('Audio render canceled', 'AbortError')
    const measured = measureLoudness(probe.buffer)

    if (audio.normalizeMode === 'loudness' && Number.isFinite(measured.lufs)) {
      normalizeDb = audio.loudnessTarget - measured.lufs
      // Never push the true peak past the limiter ceiling by more than the
      // limiter can catch cleanly.
      const headroom = audio.normalizeTarget - (measured.peakDb + normalizeDb)
      if (headroom < 0) normalizeDb += headroom
    } else if (Number.isFinite(measured.peakDb)) {
      normalizeDb = audio.normalizeTarget - measured.peakDb
    }
    makeup = dbToGain(normalizeDb)
  }

  const final = await render(makeup, true)
  if (signal?.aborted) throw new DOMException('Audio render canceled', 'AbortError')

  let ditherPath: AudioRenderResult['ditherPath'] = 'none'
  if (req.dither && req.dither.amount > 0) {
    if (final.useWorklet) {
      ditherPath = 'worklet'
    } else {
      ditherBufferInPlace(final.buffer, req.dither)
      ditherPath = 'offline'
    }
  }

  return {
    buffer: final.buffer,
    loudness: measureLoudness(final.buffer),
    normalizeDb,
    ditherPath,
  }
}

/* ------------------------------------------------------------------ codecs -- */

const audioCodecCache = new Map<string, AudioCodec | null>()

/**
 * Resolves the audio codec to encode with, honoring an explicit preference and
 * the container's capabilities.
 */
export async function resolveAudioCodec(
  preference: AudioState['codec'],
  container: 'mp4' | 'webm',
): Promise<AudioCodec | null> {
  const key = `${preference}:${container}`
  if (audioCodecCache.has(key)) return audioCodecCache.get(key) ?? null

  const order: AudioCodec[] =
    container === 'webm'
      ? ['opus', 'vorbis']
      : preference === 'opus'
        ? ['opus', 'aac']
        : ['aac', 'opus']

  const candidates =
    preference === 'auto' || container === 'webm'
      ? order
      : ([preference === 'opus' ? 'opus' : 'aac', ...order] as AudioCodec[])

  let picked: AudioCodec | null = null
  for (const codec of candidates) {
    if (container === 'webm' && codec === 'aac') continue
    if (await canEncodeAudio(codec)) {
      picked = codec
      break
    }
  }
  audioCodecCache.set(key, picked)
  return picked
}
