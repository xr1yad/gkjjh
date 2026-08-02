'use client'

/**
 * Real, local video encoder with full audio pipeline & MP4 brand patching.
 *
 * Frames are extracted and pushed through the WebGL effect chain, composited
 * with text/image layers and subtitles, rendered with offline Web Audio,
 * and muxed alongside synchronized audio using mediabunny.
 */

import {
  ALL_FORMATS,
  AudioBufferSource,
  BlobSource,
  BufferTarget,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  VideoSampleSink,
  WebMOutputFormat,
  canEncodeVideo,
  type InputVideoTrack,
  type MetadataTags,
  type VideoCodec,
} from 'mediabunny'
import {
  renderExportAudio,
  resolveAudioCodec,
  type AudioRenderRequest,
} from './audio'
import type { DeviceProfile } from './devices'
import { clampFps, frameCount as computeFrameCount, frameTimestamps } from './frame-clock'
import { applyFtypBrand } from './mp4-brand'
import { coverFit, PreviewRenderer, type UniformValues } from './renderer'
import type { Cue, ExportState, Layer, MetadataState, SubtitleState } from './store'

export type EncodeRequest = {
  sourceUrl: string
  trimIn: number
  trimOut: number
  fps: number
  width: number
  height: number
  bitrate: number
  keyFrameInterval: number
  exportCfg: ExportState
  uniforms: UniformValues
  layers: Layer[]
  subtitles: SubtitleState
  metadata: MetadataState
  device: DeviceProfile | null
  gpsLabel: string | null
  gps: { lat: number; lng: number } | null
  accentColor: string
  audioReq: AudioRenderRequest | null
}

export type HardwarePreference = 'prefer-hardware' | 'prefer-software' | 'no-preference'

export type EncodeResult = {
  blob: Blob
  extension: 'mp4' | 'webm'
  frames: number
  /** The acceleration path the encoder actually accepted, so it is verifiable. */
  acceleration: HardwarePreference
  /** True when frames came from the sequential decoder rather than seek fallback. */
  sequential: boolean
  /** Frames the source had no new picture for, re-encoded from the previous one. */
  duplicated: number
}

export type EncodeProgress = {
  frame: number
  frames: number
  fps: number
  bytes: number
}

export type ResolvedCodec = {
  codec: VideoCodec
  extension: 'mp4' | 'webm'
  acceleration: HardwarePreference
}

let cachedCodec: ResolvedCodec | null = null

/** Picks the best video codec matching user preferences and hardware capabilities. */
export async function resolveCodec(
  preferredEncoder?: 'hardware' | 'software',
): Promise<ResolvedCodec> {
  if (typeof window === 'undefined' || !('VideoEncoder' in window)) {
    throw new Error('WebCodecs is unavailable in this browser, so local encoding cannot run.')
  }

  const candidates: { codec: VideoCodec; extension: 'mp4' | 'webm' }[] = [
    { codec: 'avc', extension: 'mp4' },
    { codec: 'hevc', extension: 'mp4' },
    { codec: 'vp9', extension: 'webm' },
    { codec: 'vp8', extension: 'webm' },
    { codec: 'av1', extension: 'webm' },
  ]

  const accel = preferredEncoder === 'hardware' ? 'prefer-hardware' : 'prefer-software'

  for (const candidate of candidates) {
    if (await canEncodeVideo(candidate.codec, { hardwareAcceleration: accel })) {
      cachedCodec = { ...candidate, acceleration: accel }
      return cachedCodec
    }
  }

  // Fallback check without strict acceleration preference
  for (const candidate of candidates) {
    if (await canEncodeVideo(candidate.codec)) {
      cachedCodec = { ...candidate, acceleration: 'no-preference' }
      return cachedCodec
    }
  }

  throw new Error('No hardware or software video encoder is available in this browser.')
}

/**
 * Reads the true frame rate of a clip's primary video track.
 *
 * Only a prefix of packets is scanned, which is enough for an accurate estimate
 * without walking the whole file. Returns null when it cannot be determined.
 */
export async function detectSourceFrameRate(url: string): Promise<number | null> {
  let input: Input | null = null
  try {
    const response = await fetch(url)
    if (!response.ok) return null
    const blob = await response.blob()
    input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
    const track = await input.getPrimaryVideoTrack()
    if (!track) return null
    const stats = await track.computePacketStats(120)
    const rate = stats.averagePacketRate
    return Number.isFinite(rate) && rate > 0 ? rate : null
  } catch {
    return null
  } finally {
    input?.dispose()
  }
}

/** Deterministic RNG so a given seed always reproduces the same variant. */
export function seededRandom(seed: number) {
  let state = (seed || 1) % 2147483647
  if (state <= 0) state += 2147483646
  return () => {
    state = (state * 16807) % 2147483647
    return (state - 1) / 2147483646
  }
}

function loadVideo(url: string) {
  return new Promise<HTMLVideoElement>((resolve, reject) => {
    const video = document.createElement('video')
    video.src = url
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.onloadeddata = () => resolve(video)
    video.onerror = () => reject(new Error('The source clip could not be decoded for encoding.'))
  })
}

function seekTo(video: HTMLVideoElement, time: number) {
  return new Promise<void>((resolve) => {
    const target = Math.min(Math.max(time, 0), Math.max(video.duration - 0.001, 0))
    if (Math.abs(video.currentTime - target) < 0.0005) {
      resolve()
      return
    }
    let settled = false
    const done = () => {
      if (settled) return
      settled = true
      video.removeEventListener('seeked', done)
      window.clearTimeout(timer)
      resolve()
    }
    const timer = window.setTimeout(done, 400)
    video.addEventListener('seeked', done)
    video.currentTime = target
  })
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = url
  })
}

function activeCue(subtitles: SubtitleState, time: number): Cue | null {
  if (!subtitles.enabled) return null
  return subtitles.cues.find((cue) => time >= cue.start && time < cue.end) ?? null
}

function drawOverlays(
  ctx: CanvasRenderingContext2D,
  req: EncodeRequest,
  time: number,
  images: Map<string, HTMLImageElement>,
) {
  const { width, height } = ctx.canvas
  const scale = height / 1080

  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'

  for (const layer of req.layers) {
    if (time < layer.start || time > layer.end) continue
    const x = (layer.x / 100) * width
    const y = (layer.y / 100) * height
    ctx.save()
    ctx.globalAlpha = layer.opacity
    ctx.translate(x, y)
    ctx.rotate((layer.rotation * Math.PI) / 180)

    if (layer.type === 'image') {
      const image = layer.url ? images.get(layer.url) : undefined
      if (image) {
        const boxWidth = (layer.size / 100) * width
        const boxHeight = boxWidth * (image.naturalHeight / Math.max(image.naturalWidth, 1))
        ctx.drawImage(image, -boxWidth / 2, -boxHeight / 2, boxWidth, boxHeight)
      }
    } else {
      const size = Math.max(8, layer.size * scale)
      ctx.font = `800 ${size}px ui-sans-serif, system-ui, sans-serif`
      ctx.shadowColor = 'rgba(0,0,0,0.55)'
      ctx.shadowBlur = size * 0.2
      ctx.shadowOffsetY = size * 0.03
      ctx.lineWidth = Math.max(1, size * 0.09)
      ctx.strokeStyle = 'rgba(0,0,0,0.85)'
      ctx.strokeText(layer.content, 0, 0)
      ctx.shadowColor = 'transparent'
      ctx.fillStyle = '#ffffff'
      ctx.fillText(layer.content, 0, 0)
    }
    ctx.restore()
  }

  const cue = activeCue(req.subtitles, time)
  if (cue) {
    const subs = req.subtitles
    const size = Math.max(9, subs.size * scale)
    const gap = size * 0.32
    ctx.font = `${subs.style === 'clean' ? 600 : 800} ${size}px ui-sans-serif, system-ui, sans-serif`
    const words = cue.words.map((word) => ({
      ...word,
      label: subs.uppercase ? word.text.toUpperCase() : word.text,
    }))

    const maxWidth = width * 0.88
    const lines: (typeof words)[] = []
    let line: typeof words = []
    let lineWidth = 0
    for (const word of words) {
      const advance = ctx.measureText(word.label).width + (line.length ? gap : 0)
      if (line.length && lineWidth + advance > maxWidth) {
        lines.push(line)
        line = [word]
        lineWidth = ctx.measureText(word.label).width
        continue
      }
      line.push(word)
      lineWidth += advance
    }
    if (line.length) lines.push(line)

    const lineHeight = size * 1.16
    const centerY = (subs.position / 100) * height
    let cursorY = centerY - ((lines.length - 1) * lineHeight) / 2

    for (const row of lines) {
      const rowWidth =
        row.reduce((total, word) => total + ctx.measureText(word.label).width, 0) +
        gap * Math.max(0, row.length - 1)

      if (subs.style === 'box') {
        ctx.fillStyle = 'rgba(0,0,0,0.75)'
        const padX = size * 0.34
        const padY = size * 0.22
        ctx.beginPath()
        ctx.roundRect(
          width / 2 - rowWidth / 2 - padX,
          cursorY - size / 2 - padY,
          rowWidth + padX * 2,
          size + padY * 2,
          size * 0.18,
        )
        ctx.fill()
      }

      let cursorX = width / 2 - rowWidth / 2
      for (const word of row) {
        const wordWidth = ctx.measureText(word.label).width
        const isActive = subs.highlight && time >= word.start && time < word.end
        const centerX = cursorX + wordWidth / 2

        if (subs.style !== 'box') {
          ctx.lineWidth = Math.max(1, size * 0.1)
          ctx.strokeStyle = 'rgba(0,0,0,0.9)'
          ctx.strokeText(word.label, centerX, cursorY)
        }
        ctx.fillStyle =
          isActive && subs.style === 'tiktok' ? req.accentColor : '#ffffff'
        ctx.fillText(word.label, centerX, cursorY)

        if (isActive && subs.style === 'karaoke') {
          ctx.fillStyle = req.accentColor
          ctx.fillRect(cursorX, cursorY + size * 0.56, wordWidth, Math.max(2, size * 0.07))
        }
        cursorX += wordWidth + gap
      }
      cursorY += lineHeight
    }
  }

  ctx.restore()
}

function buildTags(req: EncodeRequest): MetadataTags {
  const raw: Record<string, string> = {}
  if (req.gps) {
    const sign = (value: number, positive: string, negative: string) =>
      `${Math.abs(value).toFixed(4)}${value >= 0 ? positive : negative}`
    raw['\u00A9xyz'] = `${req.gps.lat >= 0 ? '+' : '-'}${Math.abs(req.gps.lat).toFixed(4)}${
      req.gps.lng >= 0 ? '+' : '-'
    }${Math.abs(req.gps.lng).toFixed(4)}/`
    raw['location'] = `${sign(req.gps.lat, 'N', 'S')} ${sign(req.gps.lng, 'E', 'W')}${
      req.gpsLabel ? ` (${req.gpsLabel})` : ''
    }`
  }
  if (req.device) {
    raw['\u00A9mak'] = req.device.make
    raw['\u00A9mod'] = req.device.model
    raw['\u00A9swr'] = req.device.software
  }

  const parsed = new Date(req.metadata.createdAt)
  return {
    title: req.metadata.title || undefined,
    artist: req.metadata.artist || undefined,
    comment: req.metadata.comment || undefined,
    date: Number.isNaN(parsed.valueOf()) ? undefined : parsed,
    raw: Object.keys(raw).length ? raw : undefined,
  }
}

/**
 * Encodes one variant and resolves with a downloadable blob.
 */
export async function encodeVariant(
  req: EncodeRequest,
  signal: { aborted: boolean },
  onProgress: (progress: EncodeProgress) => void,
): Promise<EncodeResult> {
  const { codec, extension, acceleration } = await resolveCodec(req.exportCfg.encoder)
  const fps = clampFps(req.fps)

  const width = Math.max(2, Math.round(req.width / 2) * 2)
  const height = Math.max(2, Math.round(req.height / 2) * 2)

  const glCanvas = document.createElement('canvas')
  glCanvas.width = width
  glCanvas.height = height
  const renderer = new PreviewRenderer(glCanvas)
  renderer.resize(width, height, true)

  const composite = document.createElement('canvas')
  composite.width = width
  composite.height = height
  const ctx = composite.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('A 2D canvas context could not be created for compositing.')

  const images = new Map<string, HTMLImageElement>()
  for (const layer of req.layers) {
    if (layer.type !== 'image' || !layer.url || images.has(layer.url)) continue
    const image = await loadImage(layer.url)
    if (image) images.set(layer.url, image)
  }

  // Export always uploads at full quality; only the preview caps texture size.
  renderer.setMaxTextureDim(Number.POSITIVE_INFINITY)

  const target = new BufferTarget()
  // Real muxed byte count, instead of guessing linearly from the bitrate.
  let writtenBytes = 0
  target.onwrite = (_start, end) => {
    writtenBytes = Math.max(writtenBytes, end)
  }

  const output = new Output({
    format:
      extension === 'mp4'
        ? new Mp4OutputFormat({
            fastStart: req.metadata.atomOrder === 'moov-first' ? 'in-memory' : false,
          })
        : new WebMOutputFormat(),
    target,
  })

  // Add Video Track
  const videoSource = new CanvasSource(composite, {
    codec,
    bitrate: Math.round(req.bitrate * 1_000_000),
    keyFrameInterval: req.keyFrameInterval,
    hardwareAcceleration:
      req.exportCfg.encoder === 'hardware' ? 'prefer-hardware' : 'prefer-software',
  })
  output.addVideoTrack(videoSource, { frameRate: fps })

  // Render & Mux Audio Track if Audio is requested and present
  let renderedAudioBuffer: AudioBuffer | null = null
  if (req.audioReq) {
    const audioResult = await renderExportAudio(req.audioReq, signal)
    if (audioResult?.buffer) {
      renderedAudioBuffer = audioResult.buffer
      const audioCodec = await resolveAudioCodec(req.audioReq.audio.codec, extension)
      if (audioCodec) {
        const audioSource = new AudioBufferSource({
          codec: audioCodec,
          bitrate: req.audioReq.audio.bitrate * 1000,
        })
        output.addAudioTrack(audioSource)
        await audioSource.add(renderedAudioBuffer)
        audioSource.close()
      }
    }
  }

  output.setMetadataTags(buildTags(req))

  /*
   * Preferred path: mediabunny decodes the trim span in one monotonic pass, so
   * every packet is decoded at most once. The old per-frame `<video>` seek path
   * is kept strictly as a fallback for tracks we cannot open or decode.
   */
  let input: Input | null = null
  let track: InputVideoTrack | null = null
  try {
    const response = await fetch(req.sourceUrl)
    if (!response.ok) throw new Error('The source clip could not be read for decoding.')
    const blob = await response.blob()
    input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
    const candidate = await input.getPrimaryVideoTrack()
    track = candidate && (await candidate.canDecode()) ? candidate : null
  } catch {
    track = null
  }
  if (!track && input) {
    input.dispose()
    input = null
  }

  let fallbackVideo: HTMLVideoElement | null = null
  let sourceAspect = width / height
  if (track) {
    const [displayWidth, displayHeight] = await Promise.all([
      track.getDisplayWidth(),
      track.getDisplayHeight(),
    ])
    sourceAspect = displayWidth / Math.max(displayHeight, 1)
  } else {
    fallbackVideo = await loadVideo(req.sourceUrl)
    sourceAspect = fallbackVideo.videoWidth / Math.max(fallbackVideo.videoHeight, 1)
  }

  const totalFrames = computeFrameCount(req.trimIn, req.trimOut, fps)
  const cover = coverFit(sourceAspect, width / height)
  const started = performance.now()
  let encodedFrames = 0
  let duplicated = 0

  /** Composites and encodes whatever frame is currently on the GPU. */
  const emitFrame = async (index: number) => {
    const sourceTime = req.trimIn + index / fps
    renderer.draw({ time: sourceTime, uniforms: req.uniforms, cover })
    ctx.drawImage(glCanvas, 0, 0, width, height)
    drawOverlays(ctx, req, sourceTime, images)
    await videoSource.add(index / fps, 1 / fps)
    encodedFrames = index + 1
    const elapsed = (performance.now() - started) / 1000
    onProgress({
      frame: encodedFrames,
      frames: totalFrames,
      fps: elapsed > 0 ? Math.round(encodedFrames / elapsed) : 0,
      bytes: writtenBytes,
    })
  }

  try {
    await output.start()

    if (track) {
      const sink = new VideoSampleSink(track)
      let index = 0
      for await (const sample of sink.samplesAtTimestamps(
        frameTimestamps(req.trimIn, req.trimOut, fps),
      )) {
        if (signal.aborted) throw new DOMException('Encode canceled', 'AbortError')
        if (sample) {
          const frame = sample.toVideoFrame()
          try {
            renderer.uploadFrame(frame)
          } finally {
            // Both handles must be released or the decoder stalls at 4K120.
            frame.close()
            sample.close()
          }
        } else {
          // No new picture for this timestamp: intentionally hold the previous
          // frame, which is correct when the target rate exceeds the source.
          duplicated += 1
        }
        await emitFrame(index)
        index += 1
      }
    } else if (fallbackVideo) {
      for (let i = 0; i < totalFrames; i += 1) {
        if (signal.aborted) throw new DOMException('Encode canceled', 'AbortError')
        await seekTo(fallbackVideo, req.trimIn + i / fps)
        renderer.uploadFrame(fallbackVideo)
        await emitFrame(i)
      }
    }

    await output.finalize()
    let buffer = output.target.buffer
    if (!buffer) throw new Error('The muxer produced no output buffer.')

    // M3 MP4 Brand Patching
    if (extension === 'mp4' && req.metadata.brand) {
      const bytes = new Uint8Array(buffer)
      applyFtypBrand(bytes, req.metadata.brand)
      buffer = bytes.buffer
    }

    return {
      blob: new Blob([buffer], { type: extension === 'mp4' ? 'video/mp4' : 'video/webm' }),
      extension,
      frames: Math.max(1, encodedFrames),
      acceleration,
      sequential: !!track,
      duplicated,
    }
  } catch (error) {
    await output.cancel().catch(() => {})
    throw error
  } finally {
    renderer.destroy()
    input?.dispose()
    if (fallbackVideo) {
      fallbackVideo.src = ''
      fallbackVideo.removeAttribute('src')
      fallbackVideo.load()
    }
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 4000)
}
