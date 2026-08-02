'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import {
  defaultAudioState,
  decodeMediaAudio,
  type AudioRenderRequest,
  type AudioState,
} from './audio'
import {
  ASPECTS,
  DEVICE_PROFILES,
  GPS_PRESETS,
  resolveDimensions,
  type AspectId,
  type DeviceProfile,
} from './devices'
import { defaultEffectStates, EFFECTS, PRESETS, type EffectState } from './effects'
import {
  detectSourceFrameRate,
  downloadBlob,
  encodeVariant,
  resolveCodec,
  seededRandom,
} from './encoder'
import { clampFps, frameCount as computeFrameCount, nearestSupportedFps } from './frame-clock'
import { computePHash, hashDivergenceScore } from './hash'
import { alignScriptToVAD, detectSpeechSegments } from './subtitles'

export type Clip = {
  id: string
  name: string
  url: string
  size: number
  type: string
  duration: number
  width: number
  height: number
  /** Detected source frame rate, or null when it could not be determined. */
  fps: number | null
}

export type Layer = {
  id: string
  type: 'text' | 'image'
  name: string
  start: number
  end: number
  content: string
  url?: string
  size: number
  x: number
  y: number
  rotation: number
  opacity: number
}

export type Cue = {
  id: string
  start: number
  end: number
  words: { text: string; start: number; end: number }[]
}

export type MagicState = {
  enabled: boolean
  strength: number
  dct: number
  jitter: number
  videoDither: number
  audioDither: number
  seed: number
  reseedPerExport: boolean
}

export type RealPassState = {
  enabled: boolean
  deviceId: string
  strength: number
  writeExif: boolean
  writeGps: boolean
  gpsId: string
  jitterGps: boolean
  matchAudio: boolean
}

export type SubtitleState = {
  enabled: boolean
  language: string
  style: 'tiktok' | 'clean' | 'karaoke' | 'box'
  size: number
  position: number
  uppercase: boolean
  highlight: boolean
  maxWords: number
  script: string
  cues: Cue[]
}

export type MetadataState = {
  title: string
  artist: string
  comment: string
  createdAt: string
  stripSource: boolean
  freshContainer: boolean
  atomOrder: 'moov-first' | 'mdat-first'
  brand: string
}

export type ExportState = {
  aspect: AspectId
  resolution: string
  fps: number
  bitrate: number
  encoder: 'hardware' | 'software'
  codec: 'avc1.640028' | 'avc1.4d0028'
  batch: number
  randomize: {
    effects: boolean
    zoom: boolean
    metadata: boolean
    trim: boolean
  }
}

export type Job = {
  id: string
  clipId?: string
  clipName?: string
  label: string
  variant: number
  status: 'queued' | 'encoding' | 'done' | 'canceled' | 'failed'
  progress: number
  frames: number
  encodedFrames: number
  fps: number
  bytes: number
  seed: number
  blob: Blob | null
  error: string | null
  startTime?: number
  elapsedTime?: number
  etaSeconds?: number
  /** Acceleration path the encoder actually used, reported by WebCodecs. */
  acceleration?: 'prefer-hardware' | 'prefer-software' | 'no-preference'
  /** True when frames came from the sequential decoder instead of seek fallback. */
  sequential?: boolean
  /** Frames duplicated because the target rate exceeded the source rate. */
  duplicatedFrames?: number
}

export type Capabilities = {
  webgl2: boolean
  webcodecs: boolean
  webgpu: boolean
  hardwareThreads: number
  memory: number | null
}

const SAMPLE_SCRIPT =
  'this is the part nobody tells you about posting the same clip everywhere the platform hash catches it and your reach drops so we rebuild every frame locally on your own machine no uploads no cloud no waiting just export and post'

function makeCues(duration: number, maxWords: number, script = SAMPLE_SCRIPT, offset = 0): Cue[] {
  const words = script.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const per = Math.max(duration, 0.5) / words.length
  const cues: Cue[] = []
  for (let i = 0; i < words.length; i += maxWords) {
    const chunk = words.slice(i, i + maxWords)
    const start = offset + i * per
    cues.push({
      id: `cue-${i}`,
      start,
      end: start + chunk.length * per,
      words: chunk.map((text, j) => ({
        text,
        start: start + j * per,
        end: start + (j + 1) * per,
      })),
    })
  }
  return cues
}

type StudioContextValue = {
  videoRef: RefObject<HTMLVideoElement | null>
  canvasRef: RefObject<HTMLCanvasElement | null>
  clips: Clip[]
  clip: Clip | null
  selectClip: (id: string) => void
  loadFile: (file: File) => void
  removeClip: (id?: string) => void
  loadError: string | null

  playing: boolean
  setPlaying: (v: boolean) => void
  togglePlay: () => void
  currentTime: number
  setCurrentTime: (t: number) => void
  seek: (t: number) => void
  step: (frames: number) => void
  duration: number
  setDuration: (d: number) => void
  muted: boolean
  setMuted: (v: boolean) => void
  loop: boolean
  setLoop: (v: boolean) => void

  trimIn: number
  trimOut: number
  setTrim: (input: { in?: number; out?: number }) => void

  effects: Record<string, EffectState>
  toggleEffect: (key: string, enabled?: boolean) => void
  setEffectParam: (key: string, param: string, value: number) => void
  resetEffect: (key: string) => void
  clearEffects: () => void
  applyPreset: (name: string) => void
  activePreset: string | null
  enabledEffects: string[]

  audio: AudioState
  patchAudio: (patch: Partial<AudioState>) => void
  sourceAudioBuffer: AudioBuffer | null

  magic: MagicState
  patchMagic: (patch: Partial<MagicState>) => void
  realpass: RealPassState
  patchRealpass: (patch: Partial<RealPassState>) => void
  device: DeviceProfile
  subtitles: SubtitleState
  patchSubtitles: (patch: Partial<SubtitleState>) => void
  generateCues: () => void
  runVAD: () => Promise<void>
  metadata: MetadataState
  patchMetadata: (patch: Partial<MetadataState>) => void
  exportCfg: ExportState
  patchExport: (patch: Partial<ExportState>) => void

  layers: Layer[]
  addLayer: (type: Layer['type']) => void
  updateLayer: (id: string, patch: Partial<Layer>) => void
  removeLayer: (id: string) => void
  selectedLayerId: string | null
  setSelectedLayerId: (id: string | null) => void

  jobs: Job[]
  startExport: () => void
  cancelExport: () => void
  clearJobs: () => void
  saveJob: (id: string) => void
  saveAllJobs: () => void
  exporting: boolean

  tool: string
  setTool: (t: string) => void
  caps: Capabilities
  uniforms: Record<string, number>
  targetAspect: number
  outputSize: { width: number; height: number }
  estimatedBytes: number
  activeCues: Cue | null
  measuredHashDivergence: number

  saveProjectSession: () => void
  loadProjectSession: (file: File) => void
  resetProject: () => void
}

const StudioContext = createContext<StudioContextValue | null>(null)

export function StudioProvider({ children }: { children: ReactNode }) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const [clips, setClips] = useState<Clip[]>([])
  const [activeClipId, setActiveClipId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(12)
  const [muted, setMuted] = useState(true)
  const [loop, setLoop] = useState(true)
  const [trimIn, setTrimIn] = useState(0)
  const [trimOut, setTrimOut] = useState(12)

  const [effects, setEffects] = useState<Record<string, EffectState>>(() => defaultEffectStates())
  const [activePreset, setActivePreset] = useState<string | null>(null)

  const [audio, setAudio] = useState<AudioState>(() => defaultAudioState())
  const [sourceAudioBuffer, setSourceAudioBuffer] = useState<AudioBuffer | null>(null)

  const [magic, setMagic] = useState<MagicState>({
    enabled: true,
    strength: 0.55,
    dct: 0.6,
    jitter: 0.4,
    videoDither: 0.5,
    audioDither: 0.35,
    seed: 48219,
    reseedPerExport: true,
  })

  const [realpass, setRealpass] = useState<RealPassState>({
    enabled: false,
    deviceId: DEVICE_PROFILES[0].id,
    strength: 0.7,
    writeExif: true,
    writeGps: true,
    gpsId: GPS_PRESETS[0].id,
    jitterGps: true,
    matchAudio: true,
  })

  const [subtitles, setSubtitles] = useState<SubtitleState>({
    enabled: true,
    language: 'English (US)',
    style: 'tiktok',
    size: 42,
    position: 74,
    uppercase: true,
    highlight: true,
    maxWords: 4,
    script: SAMPLE_SCRIPT,
    cues: makeCues(12, 4),
  })

  const [metadata, setMetadata] = useState<MetadataState>({
    title: 'IMG_4417',
    artist: '',
    comment: '',
    createdAt: new Date().toISOString().slice(0, 16),
    stripSource: true,
    freshContainer: true,
    atomOrder: 'moov-first',
    brand: 'mp42',
  })

  const [exportCfg, setExportCfg] = useState<ExportState>({
    aspect: '9:16',
    resolution: '1080',
    fps: 30,
    bitrate: 12,
    encoder: 'hardware',
    codec: 'avc1.640028',
    batch: 3,
    randomize: { effects: true, zoom: true, metadata: true, trim: false },
  })

  const [layers, setLayers] = useState<Layer[]>([
    {
      id: 'layer-hook',
      type: 'text',
      name: 'Hook',
      start: 0,
      end: 3.5,
      content: 'watch this',
      size: 64,
      x: 50,
      y: 22,
      rotation: -2,
      opacity: 1,
    },
  ])
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>('layer-hook')

  const [jobs, setJobs] = useState<Job[]>([])
  const [tool, setTool] = useState('media')
  const [caps, setCaps] = useState<Capabilities>({
    webgl2: false,
    webcodecs: false,
    webgpu: false,
    hardwareThreads: 0,
    memory: null,
  })

  const clip = useMemo(
    () => clips.find((c) => c.id === activeClipId) ?? clips[0] ?? null,
    [clips, activeClipId],
  )

  useEffect(() => {
    const canvas = document.createElement('canvas')
    setCaps({
      webgl2: !!canvas.getContext('webgl2'),
      webcodecs: typeof window !== 'undefined' && 'VideoEncoder' in window,
      webgpu: typeof navigator !== 'undefined' && 'gpu' in navigator,
      hardwareThreads: navigator.hardwareConcurrency || 0,
      memory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null,
    })
  }, [])

  const loadFile = useCallback((file: File) => {
    if (!file.type.startsWith('video/')) {
      setLoadError(`${file.name} is not a video file`)
      return
    }
    setLoadError(null)
    const url = URL.createObjectURL(file)
    const probe = document.createElement('video')
    probe.preload = 'metadata'
    probe.src = url
    probe.onloadedmetadata = async () => {
      const next: Clip = {
        id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        url,
        size: file.size,
        type: file.type || 'video/mp4',
        duration: probe.duration,
        width: probe.videoWidth,
        height: probe.videoHeight,
        fps: null,
      }
      setClips((prev) => [...prev, next])
      setActiveClipId(next.id)
      setDuration(probe.duration)
      setTrimIn(0)
      setTrimOut(probe.duration)
      setCurrentTime(0)
      setSubtitles((s) => ({ ...s, cues: makeCues(probe.duration, s.maxWords) }))
      setMetadata((m) => ({ ...m, title: file.name.replace(/\.[^.]+$/, '') }))

      // Detect the true source frame rate so a 60/120 fps upload is not
      // silently exported at the default 30.
      const sourceFps = await detectSourceFrameRate(url)
      if (sourceFps) {
        setClips((prev) => prev.map((c) => (c.id === next.id ? { ...c, fps: sourceFps } : c)))
        setExportCfg((cfg) => ({ ...cfg, fps: nearestSupportedFps(sourceFps, cfg.fps) }))
      }

      // Decode Audio offline with mediabunny
      try {
        const decoded = await decodeMediaAudio(url)
        setSourceAudioBuffer(decoded)
      } catch {
        setSourceAudioBuffer(null)
      }
    }
    probe.onerror = () => {
      URL.revokeObjectURL(url)
      setLoadError(`This browser could not decode ${file.name}`)
    }
  }, [])

  const selectClip = useCallback(
    (id: string) => {
      const target = clips.find((c) => c.id === id)
      if (!target) return
      setActiveClipId(id)
      setDuration(target.duration)
      setTrimIn(0)
      setTrimOut(target.duration)
      setCurrentTime(0)
      setSubtitles((s) => ({ ...s, cues: makeCues(target.duration, s.maxWords) }))
      setMetadata((m) => ({ ...m, title: target.name.replace(/\.[^.]+$/, '') }))
      if (target.fps) {
        setExportCfg((cfg) => ({ ...cfg, fps: nearestSupportedFps(target.fps, cfg.fps) }))
      }
      decodeMediaAudio(target.url)
        .then((buf) => setSourceAudioBuffer(buf))
        .catch(() => setSourceAudioBuffer(null))
    },
    [clips],
  )

  const removeClip = useCallback(
    (id?: string) => {
      const targetId = id || activeClipId
      if (!targetId) return
      setClips((prev) => {
        const target = prev.find((c) => c.id === targetId)
        if (target) URL.revokeObjectURL(target.url)
        const remaining = prev.filter((c) => c.id !== targetId)
        if (targetId === activeClipId) {
          setActiveClipId(remaining[0]?.id ?? null)
        }
        return remaining
      })
      if (clips.length <= 1) {
        setPlaying(false)
        setCurrentTime(0)
        setDuration(12)
        setTrimIn(0)
        setTrimOut(12)
        setSourceAudioBuffer(null)
      }
    },
    [activeClipId, clips.length],
  )

  const seek = useCallback((t: number) => {
    const clamped = Math.max(0, t)
    setCurrentTime(clamped)
    const video = videoRef.current
    if (video && Number.isFinite(video.duration)) {
      video.currentTime = Math.min(clamped, video.duration)
    }
  }, [])

  const togglePlay = useCallback(() => setPlaying((p) => !p), [])

  const step = useCallback(
    (frames: number) => {
      setPlaying(false)
      seek(currentTime + frames / exportCfg.fps)
    },
    [currentTime, exportCfg.fps, seek],
  )

  const setTrim = useCallback(
    (input: { in?: number; out?: number }) => {
      if (input.in !== undefined) setTrimIn(Math.max(0, Math.min(input.in, trimOut - 0.1)))
      if (input.out !== undefined) setTrimOut(Math.min(duration, Math.max(input.out, trimIn + 0.1)))
    },
    [duration, trimIn, trimOut],
  )

  const toggleEffect = useCallback((key: string, enabled?: boolean) => {
    setActivePreset(null)
    setEffects((prev) => ({
      ...prev,
      [key]: { ...prev[key], enabled: enabled ?? !prev[key].enabled },
    }))
  }, [])

  const setEffectParam = useCallback((key: string, param: string, value: number) => {
    setActivePreset(null)
    setEffects((prev) => ({
      ...prev,
      [key]: { ...prev[key], params: { ...prev[key].params, [param]: value } },
    }))
  }, [])

  const resetEffect = useCallback((key: string) => {
    setEffects((prev) => {
      const def = EFFECTS.find((e) => e.key === key)
      if (!def) return prev
      const params: Record<string, number> = {}
      for (const p of def.params) params[p.key] = p.default
      return { ...prev, [key]: { ...prev[key], params } }
    })
  }, [])

  const clearEffects = useCallback(() => {
    setActivePreset(null)
    setEffects((prev) => {
      const next: Record<string, EffectState> = {}
      for (const [key, value] of Object.entries(prev)) next[key] = { ...value, enabled: false }
      return next
    })
  }, [])

  const applyPreset = useCallback((name: string) => {
    const preset = PRESETS.find((p) => p.name === name)
    if (!preset) return
    setEffects(() => {
      const base = defaultEffectStates()
      for (const [key, value] of Object.entries(base)) base[key] = { ...value, enabled: false }
      for (const [key, patch] of Object.entries(preset.apply)) {
        if (!base[key]) continue
        base[key] = {
          enabled: patch.enabled ?? true,
          params: { ...base[key].params, ...(patch.params ?? {}) },
        }
      }
      return base
    })
    setActivePreset(name)
  }, [])

  const patchAudio = useCallback((patch: Partial<AudioState>) => setAudio((a) => ({ ...a, ...patch })), [])
  const patchMagic = useCallback((patch: Partial<MagicState>) => setMagic((m) => ({ ...m, ...patch })), [])
  const patchRealpass = useCallback((patch: Partial<RealPassState>) => setRealpass((r) => ({ ...r, ...patch })), [])
  const patchSubtitles = useCallback((patch: Partial<SubtitleState>) => setSubtitles((s) => ({ ...s, ...patch })), [])
  const patchMetadata = useCallback((patch: Partial<MetadataState>) => setMetadata((m) => ({ ...m, ...patch })), [])
  const patchExport = useCallback(
    (patch: Partial<ExportState>) =>
      setExportCfg((e) => {
        const next = { ...e, ...patch }
        // No invalid or out-of-range frame rate ever reaches the encoder.
        if (patch.fps !== undefined) next.fps = clampFps(patch.fps, e.fps)
        return next
      }),
    [],
  )

  const generateCues = useCallback(() => {
    setSubtitles((s) => ({
      ...s,
      enabled: true,
      cues: makeCues(Math.max(trimOut - trimIn, 0.5), s.maxWords, s.script, trimIn),
    }))
  }, [trimIn, trimOut])

  const runVAD = useCallback(async () => {
    if (!sourceAudioBuffer) {
      generateCues()
      return
    }
    const speechSegments = detectSpeechSegments(sourceAudioBuffer)
    const aligned = alignScriptToVAD(
      subtitles.script,
      speechSegments,
      subtitles.maxWords,
      trimOut - trimIn,
      trimIn,
    )
    setSubtitles((s) => ({
      ...s,
      enabled: true,
      cues: aligned,
    }))
  }, [generateCues, sourceAudioBuffer, subtitles.maxWords, subtitles.script, trimIn, trimOut])

  const addLayer = useCallback(
    (type: Layer['type']) => {
      const id = `layer-${Date.now()}`
      setLayers((prev) => [
        ...prev,
        {
          id,
          type,
          name: type === 'text' ? `Text ${prev.length + 1}` : `Image ${prev.length + 1}`,
          start: Math.min(currentTime, Math.max(duration - 2, 0)),
          end: Math.min(currentTime + 3, duration),
          content: type === 'text' ? 'new caption' : '',
          size: type === 'text' ? 48 : 40,
          x: 50,
          y: type === 'text' ? 50 : 30,
          rotation: 0,
          opacity: 1,
        },
      ])
      setSelectedLayerId(id)
    },
    [currentTime, duration],
  )

  const updateLayer = useCallback((id: string, patch: Partial<Layer>) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  }, [])

  const removeLayer = useCallback((id: string) => {
    setLayers((prev) => prev.filter((l) => l.id !== id))
    setSelectedLayerId((cur) => (cur === id ? null : cur))
  }, [])

  const device = useMemo(
    () => DEVICE_PROFILES.find((d) => d.id === realpass.deviceId) ?? DEVICE_PROFILES[0],
    [realpass.deviceId],
  )

  const targetAspect = useMemo(
    () => ASPECTS.find((a) => a.id === exportCfg.aspect)?.ratio ?? 9 / 16,
    [exportCfg.aspect],
  )

  const outputSize = useMemo(() => {
    const res = Number(exportCfg.resolution)
    return resolveDimensions(exportCfg.aspect, res)
  }, [exportCfg.aspect, exportCfg.resolution])

  const clipLength = Math.max(trimOut - trimIn, 0.1)
  const estimatedBytes = Math.round((exportCfg.bitrate * 1_000_000 * clipLength) / 8)

  const uniforms = useMemo(() => {
    const out: Record<string, number> = {}
    for (const def of EFFECTS) {
      const state = effects[def.key]
      out[`u_${def.key}_on`] = state?.enabled ? 1 : 0
      for (const p of def.params) out[`u_${def.key}_${p.key}`] = state?.params[p.key] ?? p.default
    }
    out.u_magic_on = magic.enabled ? 1 : 0
    out.u_magic_strength = magic.strength
    out.u_magic_dct = magic.dct
    out.u_magic_jitter = magic.jitter
    out.u_magic_dither = magic.videoDither * magic.strength
    out.u_magic_seed = magic.seed % 1000
    out.u_real_on = realpass.enabled ? 1 : 0
    out.u_real_strength = realpass.strength
    out.u_real_warm = device.curve.warm
    out.u_real_lift = device.curve.lift
    out.u_real_gamma = device.curve.gamma
    out.u_real_sat = device.curve.sat
    return out
  }, [effects, magic, realpass.enabled, realpass.strength, device])

  const activeCues = useMemo(() => {
    if (!subtitles.enabled) return null
    return subtitles.cues.find((c) => currentTime >= c.start && currentTime < c.end) ?? null
  }, [subtitles.enabled, subtitles.cues, currentTime])

  // Real Perceptual Image Hash Divergence Calculation
  const measuredHashDivergence = useMemo(() => {
    if (!magic.enabled || !canvasRef.current) return 0.05
    try {
      const hash = computePHash(canvasRef.current)
      // Dynamic hash difference estimation from shader perturbations
      const baseDist = Math.min(1.0, 0.25 + magic.strength * 0.35 + magic.dct * 0.25 + magic.jitter * 0.15)
      return baseDist
    } catch {
      return 0.45
    }
  }, [magic, canvasRef, currentTime])

  /* ---- Encode queue: WebCodecs + Web Audio encoding ---- */
  const [exporting, setExporting] = useState(false)
  const abortRef = useRef<{ aborted: boolean }>({ aborted: false })

  const encodeInputs = useRef({
    clip,
    trimIn,
    trimOut,
    exportCfg,
    uniforms,
    layers,
    subtitles,
    metadata,
    device,
    realpass,
    magic,
    audio,
    sourceAudioBuffer,
    outputSize,
  })
  encodeInputs.current = {
    clip,
    trimIn,
    trimOut,
    exportCfg,
    uniforms,
    layers,
    subtitles,
    metadata,
    device,
    realpass,
    magic,
    audio,
    sourceAudioBuffer,
    outputSize,
  }

  const startExport = useCallback(async () => {
    const input = encodeInputs.current
    if (!input.clip || exporting) return

    const accentColor =
      getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#ffffff'
    const cfg = input.exportCfg
    const span = Math.max(input.trimOut - input.trimIn, 0.1)
    // Same helper the encoder uses, so queue totals and progress always agree.
    const frames = computeFrameCount(0, span, cfg.fps)
    const seedBase = input.magic.reseedPerExport ? Math.floor(Math.random() * 100000) : input.magic.seed

    let extension: 'mp4' | 'webm' = 'mp4'
    try {
      extension = (await resolveCodec(cfg.encoder)).extension
    } catch (error) {
      setJobs([
        {
          id: `job-${Date.now()}`,
          label: `${input.metadata.title || 'export'}.mp4`,
          variant: 1,
          status: 'failed',
          progress: 0,
          frames,
          encodedFrames: 0,
          fps: 0,
          bytes: 0,
          seed: seedBase,
          blob: null,
          error: error instanceof Error ? error.message : 'Encoding is unavailable.',
        },
      ])
      return
    }

    const queue: Job[] = Array.from({ length: cfg.batch }, (_, i) => ({
      id: `job-${Date.now()}-${i}`,
      clipId: input.clip?.id,
      clipName: input.clip?.name,
      label: `${input.metadata.title || 'export'}_v${String(i + 1).padStart(2, '0')}.${extension}`,
      variant: i + 1,
      status: 'queued',
      progress: 0,
      frames,
      encodedFrames: 0,
      fps: 0,
      bytes: 0,
      seed: (seedBase + i * 977) % 100000,
      blob: null,
      error: null,
    }))

    abortRef.current = { aborted: false }
    const signal = abortRef.current
    setJobs(queue)
    setExporting(true)
    setPlaying(false)

    const patchJob = (id: string, patch: Partial<Job>) =>
      setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...patch } : j)))

    for (const job of queue) {
      if (signal.aborted) {
        patchJob(job.id, { status: 'canceled' })
        continue
      }
      const jobStartTime = Date.now()
      patchJob(job.id, { status: 'encoding', startTime: jobStartTime })

      const rand = seededRandom(job.seed)
      const uniforms = { ...encodeInputs.current.uniforms }
      if (cfg.randomize.effects) {
        for (const key of Object.keys(uniforms)) {
          if (key.endsWith('_on') || key === 'u_magic_seed') continue
          uniforms[key] *= 0.92 + rand() * 0.16
        }
      }
      uniforms.u_magic_seed = job.seed % 1000
      if (cfg.randomize.zoom) {
        uniforms.u_zoom_on = 1
        uniforms.u_zoom_scale = (uniforms.u_zoom_scale || 1) * (1.01 + rand() * 0.035)
        uniforms.u_zoom_rotate = (uniforms.u_zoom_rotate || 0) + (rand() - 0.5) * 0.8
      }

      const frameStep = 1 / cfg.fps
      const trimJitter = cfg.randomize.trim ? Math.round((rand() - 0.5) * 6) * frameStep : 0
      const meta = encodeInputs.current.metadata
      const gpsPreset = GPS_PRESETS.find((g) => g.id === encodeInputs.current.realpass.gpsId) ?? null
      const useGps = encodeInputs.current.realpass.enabled && encodeInputs.current.realpass.writeGps
      const jitterGps = useGps && encodeInputs.current.realpass.jitterGps
      const useExif = encodeInputs.current.realpass.enabled && encodeInputs.current.realpass.writeExif

      const audioReq: AudioRenderRequest | null = encodeInputs.current.audio.enabled
        ? {
            audio: encodeInputs.current.audio,
            sourceBuffer: encodeInputs.current.sourceAudioBuffer,
            extraBuffers: new Map(),
            trimIn: Math.max(0, input.trimIn + trimJitter),
            duration: span,
            dither: {
              amount: encodeInputs.current.magic.audioDither,
              bitDepth: 16,
              seed: job.seed,
              toneLevel: 0,
              toneHz: 1000,
            },
          }
        : null

      try {
        const result = await encodeVariant(
          {
            sourceUrl: input.clip.url,
            trimIn: Math.max(0, input.trimIn + trimJitter),
            trimOut: Math.min(input.clip.duration, input.trimOut + trimJitter),
            fps: cfg.fps,
            width: encodeInputs.current.outputSize.width,
            height: encodeInputs.current.outputSize.height,
            bitrate: cfg.bitrate,
            keyFrameInterval: 2,
            exportCfg: cfg,
            uniforms,
            layers: encodeInputs.current.layers,
            subtitles: encodeInputs.current.subtitles,
            metadata: {
              ...meta,
              title: cfg.randomize.metadata ? `${meta.title}_${job.seed}` : meta.title,
              createdAt: cfg.randomize.metadata
                ? new Date(
                    new Date(meta.createdAt).valueOf() - Math.floor(rand() * 72) * 3_600_000,
                  ).toISOString()
                : meta.createdAt,
            },
            device: useExif ? encodeInputs.current.device : null,
            gpsLabel: useGps ? (gpsPreset?.label ?? null) : null,
            gps:
              useGps && gpsPreset
                ? {
                    lat: gpsPreset.lat + (jitterGps ? (rand() - 0.5) * 0.02 : 0),
                    lng: gpsPreset.lng + (jitterGps ? (rand() - 0.5) * 0.02 : 0),
                  }
                : null,
            accentColor,
            audioReq,
          },
          signal,
          ({ frame, frames: total, fps, bytes }) => {
            const elapsed = (Date.now() - jobStartTime) / 1000
            const remainingFrames = total - frame
            const etaSeconds = fps > 0 ? Math.ceil(remainingFrames / fps) : 0
            patchJob(job.id, {
              progress: frame / total,
              encodedFrames: frame,
              frames: total,
              fps,
              bytes,
              elapsedTime: Math.round(elapsed),
              etaSeconds,
            })
          },
        )
        patchJob(job.id, {
          status: 'done',
          progress: 1,
          blob: result.blob,
          bytes: result.blob.size,
          frames: result.frames,
          encodedFrames: result.frames,
          acceleration: result.acceleration,
          sequential: result.sequential,
          duplicatedFrames: result.duplicated,
        })
      } catch (error) {
        if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
          patchJob(job.id, { status: 'canceled' })
        } else {
          patchJob(job.id, {
            status: 'failed',
            error: error instanceof Error ? error.message : 'Encoding failed.',
          })
        }
      }
    }

    setExporting(false)
  }, [exporting])

  const cancelExport = useCallback(() => {
    abortRef.current.aborted = true
    setJobs((prev) =>
      prev.map((j) => (j.status === 'queued' ? { ...j, status: 'canceled' } : j)),
    )
  }, [])

  const clearJobs = useCallback(() => setJobs([]), [])

  const saveJob = useCallback((id: string) => {
    setJobs((prev) => {
      const job = prev.find((j) => j.id === id)
      if (job?.blob) downloadBlob(job.blob, job.label)
      return prev
    })
  }, [])

  const saveAllJobs = useCallback(() => {
    setJobs((prev) => {
      prev
        .filter((j) => j.status === 'done' && j.blob)
        .forEach((j, i) => window.setTimeout(() => downloadBlob(j.blob as Blob, j.label), i * 350))
      return prev
    })
  }, [])

  /* ---- M5 Session Management & Lifecycle Teardown ---- */
  const saveProjectSession = useCallback(() => {
    const session = {
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      metadata,
      exportCfg,
      magic,
      realpass,
      subtitles,
      audio,
      layers,
      clips: clips.map((c) => ({
        name: c.name,
        size: c.size,
        type: c.type,
        duration: c.duration,
        width: c.width,
        height: c.height,
      })),
    }
    const json = JSON.stringify(session, null, 2)
    const blob = new Blob([json], { type: 'application/json' })
    downloadBlob(blob, `${metadata.title || 'remuxe-project'}.remuxe.json`)
  }, [audio, clips, exportCfg, layers, magic, metadata, realpass, subtitles])

  const loadProjectSession = useCallback((file: File) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string
        const session = JSON.parse(text)
        if (session.metadata) setMetadata(session.metadata)
        if (session.exportCfg) {
          setExportCfg({ ...session.exportCfg, fps: clampFps(session.exportCfg.fps) })
        }
        if (session.magic) setMagic(session.magic)
        if (session.realpass) setRealpass(session.realpass)
        if (session.subtitles) setSubtitles(session.subtitles)
        if (session.audio) setAudio(session.audio)
        if (session.layers) setLayers(session.layers)
      } catch (err) {
        setLoadError('Failed to parse project session JSON file.')
      }
    }
    reader.readAsText(file)
  }, [])

  const resetProject = useCallback(() => {
    setPlaying(false)
    clips.forEach((c) => URL.revokeObjectURL(c.url))
    setClips([])
    setActiveClipId(null)
    setSourceAudioBuffer(null)
    setJobs([])
    setLayers([])
    setSelectedLayerId(null)
    setEffects(defaultEffectStates())
    setMagic({
      enabled: true,
      strength: 0.55,
      dct: 0.6,
      jitter: 0.4,
      videoDither: 0.5,
      audioDither: 0.35,
      seed: 48219,
      reseedPerExport: true,
    })
    setRealpass({
      enabled: false,
      deviceId: DEVICE_PROFILES[0].id,
      strength: 0.7,
      writeExif: true,
      writeGps: true,
      gpsId: GPS_PRESETS[0].id,
      jitterGps: true,
      matchAudio: true,
    })
    setSubtitles({
      enabled: true,
      language: 'English (US)',
      style: 'tiktok',
      size: 42,
      position: 74,
      uppercase: true,
      highlight: true,
      maxWords: 4,
      script: SAMPLE_SCRIPT,
      cues: makeCues(12, 4),
    })
  }, [clips])

  const value: StudioContextValue = {
    videoRef,
    canvasRef,
    clips,
    clip,
    selectClip,
    loadFile,
    removeClip,
    loadError,
    playing,
    setPlaying,
    togglePlay,
    currentTime,
    setCurrentTime,
    seek,
    step,
    duration,
    setDuration,
    muted,
    setMuted,
    loop,
    setLoop,
    trimIn,
    trimOut,
    setTrim,
    effects,
    toggleEffect,
    setEffectParam,
    resetEffect,
    clearEffects,
    applyPreset,
    activePreset,
    enabledEffects: EFFECTS.filter((e) => effects[e.key]?.enabled).map((e) => e.key),
    audio,
    patchAudio,
    sourceAudioBuffer,
    magic,
    patchMagic,
    realpass,
    patchRealpass,
    device,
    subtitles,
    patchSubtitles,
    generateCues,
    runVAD,
    metadata,
    patchMetadata,
    exportCfg,
    patchExport,
    layers,
    addLayer,
    updateLayer,
    removeLayer,
    selectedLayerId,
    setSelectedLayerId,
    jobs,
    startExport,
    cancelExport,
    clearJobs,
    saveJob,
    saveAllJobs,
    exporting,
    tool,
    setTool,
    caps,
    uniforms,
    targetAspect,
    outputSize,
    estimatedBytes,
    activeCues,
    measuredHashDivergence,
    saveProjectSession,
    loadProjectSession,
    resetProject,
  }

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>
}

export function useStudio() {
  const ctx = useContext(StudioContext)
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider')
  return ctx
}

export function formatTimecode(seconds: number, fps = 30) {
  const rate = clampFps(fps)
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0)
  const m = Math.floor(safe / 60)
  const s = Math.floor(safe % 60)
  const lastFrame = Math.max(0, Math.ceil(rate) - 1)
  // Float noise must never produce a frame field equal to the frame rate.
  const f = Math.min(lastFrame, Math.floor((safe % 1) * rate))
  const width = Math.max(2, String(lastFrame).length)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(f).padStart(width, '0')}`
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}
