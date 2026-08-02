'use client'

import {
  Camera,
  Pause,
  Play,
  Repeat,
  Scissors,
  SkipBack,
  SkipForward,
  TriangleAlert,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chip, SegmentedControl } from '@/components/studio/controls'
import { Button } from '@/components/ui/button'
import { ASPECTS } from '@/lib/studio/devices'
import { coverFit, PreviewRenderer } from '@/lib/studio/renderer'
import { formatTimecode, useStudio } from '@/lib/studio/store'
import { cn } from '@/lib/utils'

/**
 * `requestVideoFrameCallback` is not in the current TS DOM lib, so declare the
 * slice of it we rely on for real decoded-frame gating.
 */
type VideoFrameMetadata = {
  mediaTime: number
  presentedFrames: number
  expectedDisplayTime: number
}

type FrameCallbackVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (
    callback: (now: number, metadata: VideoFrameMetadata) => void,
  ) => number
  cancelVideoFrameCallback?: (handle: number) => void
}

export function PreviewStage() {
  const studio = useStudio()
  const {
    canvasRef,
    videoRef,
    clip,
    playing,
    setPlaying,
    togglePlay,
    currentTime,
    setCurrentTime,
    seek,
    step,
    duration,
    muted,
    setMuted,
    loop,
    setLoop,
    trimIn,
    trimOut,
    setTrim,
    uniforms,
    targetAspect,
    exportCfg,
    patchExport,
    outputSize,
    subtitles,
    activeCues,
    layers,
    selectedLayerId,
    setSelectedLayerId,
  } = studio

  const wrapRef = useRef<HTMLDivElement | null>(null)
  const rendererRef = useRef<PreviewRenderer | null>(null)
  const [glError, setGlError] = useState<string | null>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [guides, setGuides] = useState(true)
  const [fps, setFps] = useState(0)
  const [dropped, setDropped] = useState(0)

  const live = useRef({
    playing,
    clip,
    trimIn,
    trimOut,
    loop,
    duration,
    uniforms,
    targetAspect,
    currentTime,
    setCurrentTime,
    setPlaying,
  })
  live.current = {
    playing,
    clip,
    trimIn,
    trimOut,
    loop,
    duration,
    uniforms,
    targetAspect,
    currentTime,
    setCurrentTime,
    setPlaying,
  }

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect
      setBox({ w: rect.width, h: rect.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const frame = useMemo(() => {
    if (!box.w || !box.h) return { w: 0, h: 0 }
    const w = Math.min(box.w, box.h * targetAspect)
    return { w: Math.floor(w), h: Math.floor(w / targetAspect) }
  }, [box, targetAspect])

  const frameRef = useRef(frame)
  frameRef.current = frame

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let renderer: PreviewRenderer
    try {
      renderer = new PreviewRenderer(canvas)
    } catch (error) {
      setGlError(error instanceof Error ? error.message : 'WebGL failed to initialize')
      return
    }
    rendererRef.current = renderer

    let raf = 0
    let last = performance.now()
    let clock = 0
    let publishedAt = 0
    let published = 0
    let virtual = 0
    let drawn = 0

    /* --- Decoded-frame gating ------------------------------------------- */
    // Uploading a 4K frame costs ~33 MB of bus traffic, so it must happen at
    // most once per decoded frame rather than on every animation tick.
    let dirty = false
    let frameMediaTime: number | null = null
    let lastUploadedTime = -1
    let presentedFrames = 0
    let presentedAt = presentedFrames
    let statsAt = performance.now()
    let rvfcHandle = 0
    let rvfcVideo: FrameCallbackVideo | null = null

    const onVideoFrame = (_now: number, metadata: VideoFrameMetadata) => {
      dirty = true
      frameMediaTime = metadata.mediaTime
      presentedFrames = metadata.presentedFrames
      if (rvfcVideo?.requestVideoFrameCallback) {
        rvfcHandle = rvfcVideo.requestVideoFrameCallback(onVideoFrame)
      }
    }

    const registerFrameCallback = (video: FrameCallbackVideo) => {
      if (rvfcVideo === video || !video.requestVideoFrameCallback) return
      rvfcVideo = video
      rvfcHandle = video.requestVideoFrameCallback(onVideoFrame)
    }

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const state = live.current
      const dt = Math.min((now - last) / 1000, 0.1)
      last = now

      const previewFrame = frameRef.current
      renderer.resize(previewFrame.w || 320, previewFrame.h || 180)

      const video = videoRef.current as FrameCallbackVideo | null
      let time = virtual

      // An external seek wins over the local clock.
      if (Math.abs(state.currentTime - published) > 0.14) {
        virtual = state.currentTime
        time = virtual
      }

      if (video && state.clip) {
        registerFrameCallback(video)
        const supportsRvfc = !!video.requestVideoFrameCallback
        // Without rVFC, fall back to detecting a changed currentTime.
        const changed = supportsRvfc ? dirty : video.currentTime !== lastUploadedTime
        if (changed) {
          renderer.uploadFrame(video)
          lastUploadedTime = video.currentTime
          dirty = false
        }
        // mediaTime is the true presentation time; currentTime is quantised to
        // the animation tick and makes the timecode jitter.
        time = frameMediaTime ?? video.currentTime
        if (time >= state.trimOut - 0.03) {
          if (state.loop) {
            video.currentTime = state.trimIn
            time = state.trimIn
          } else if (state.playing) {
            state.setPlaying(false)
          }
        }
        virtual = time
      } else {
        renderer.clearFrame()
        if (state.playing) {
          time = virtual + dt
          if (time >= state.trimOut) time = state.trimIn
        }
        virtual = time
      }

      clock += dt
      const sourceAspect = state.clip ? state.clip.width / state.clip.height : state.targetAspect
      renderer.draw({
        time: clock,
        uniforms: state.uniforms,
        cover: coverFit(sourceAspect, state.targetAspect),
      })

      drawn += 1
      if (now - statsAt > 500) {
        const span = (now - statsAt) / 1000
        const presentedDelta = presentedFrames - presentedAt
        // Report the real presented rate when the browser gives us one.
        setFps(Math.round((presentedDelta > 0 ? presentedDelta : drawn) / span))
        const sourceFps = state.clip?.fps ?? null
        if (sourceFps && presentedDelta > 0 && state.playing) {
          const expected = sourceFps * span
          setDropped(Math.max(0, Math.round(expected - presentedDelta)))
        } else {
          setDropped(0)
        }
        drawn = 0
        presentedAt = presentedFrames
        statsAt = now
      }

      if (now - publishedAt > 66) {
        publishedAt = now
        published = time
        state.setCurrentTime(time)
      }
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      if (rvfcVideo?.cancelVideoFrameCallback && rvfcHandle) {
        rvfcVideo.cancelVideoFrameCallback(rvfcHandle)
      }
      renderer.destroy()
      rendererRef.current = null
    }
  }, [canvasRef, videoRef])

  /* Cap the preview texture and DPR so 4K sources stop dominating the frame. */
  useEffect(() => {
    const renderer = rendererRef.current
    if (!renderer) return
    const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
    const heavy = !!clip && Math.max(clip.width, clip.height) >= 2560
    renderer.setDprCap(heavy ? 1.5 : 2)
    const longest = Math.max(frame.w, frame.h) * Math.min(dpr, heavy ? 1.5 : 2)
    // Only downscale when the source is at least 2x the preview surface.
    renderer.setMaxTextureDim(longest > 0 ? Math.round(longest * 2) : Number.POSITIVE_INFINITY)
  }, [clip, frame.w, frame.h])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !clip) return
    if (playing) {
      void video.play().catch(() => setPlaying(false))
    } else {
      video.pause()
    }
  }, [playing, clip, videoRef, setPlaying])

  useEffect(() => {
    const video = videoRef.current
    if (video) video.muted = muted
  }, [muted, videoRef])

  const saveFrame = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.toBlob((blob) => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${clip?.name.replace(/\.[^.]+$/, '') ?? 'remuxe'}_${formatTimecode(currentTime, exportCfg.fps).replace(/:/g, '-')}.png`
      anchor.click()
      URL.revokeObjectURL(url)
    }, 'image/png')
  }, [canvasRef, clip, currentTime, exportCfg.fps])

  const scale = frame.h / 1080

  return (
    <section className="flex min-w-0 flex-1 flex-col bg-background">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-3">
        <SegmentedControl
          value={exportCfg.aspect}
          onChange={(value) => patchExport({ aspect: value })}
          options={ASPECTS.map((a) => ({ value: a.id, label: a.id, title: a.note }))}
        />
        <button
          type="button"
          onClick={() => setGuides((g) => !g)}
          className={cn(
            'rounded-sm border px-2 py-1 font-mono text-[10px] tracking-wide uppercase transition-colors',
            guides
              ? 'border-primary/40 bg-primary/12 text-primary'
              : 'border-border text-muted-foreground hover:text-foreground',
          )}
        >
          safe area
        </button>
        <div className="ml-auto flex items-center gap-1.5">
          <Chip>{outputSize.width}×{outputSize.height}</Chip>
          <Chip tone={fps > 45 ? 'active' : fps > 24 ? 'default' : 'warn'}>{fps} fps preview</Chip>
          {dropped > 0 ? <Chip tone="warn">{dropped} dropped</Chip> : null}
          {clip ? (
            <Chip>
              {clip.width}×{clip.height}
              {clip.fps ? ` · ${Math.round(clip.fps)} fps source` : ' · source'}
            </Chip>
          ) : (
            <Chip>source: internal signal</Chip>
          )}
        </div>
      </div>

      <div
        ref={wrapRef}
        className="grid-backdrop relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-5"
      >
        {glError ? (
          <div className="flex max-w-sm flex-col items-center gap-2 text-center">
            <TriangleAlert className="size-5 text-destructive" />
            <p className="text-sm text-foreground">WebGL preview unavailable</p>
            <p className="font-mono text-[11px] text-muted-foreground">{glError}</p>
          </div>
        ) : (
          <div
            className="relative overflow-hidden bg-black ring-1 ring-border"
            style={{ width: frame.w || undefined, height: frame.h || undefined }}
          >
            <canvas ref={canvasRef} className="block size-full" />

            {guides ? (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                <div className="absolute inset-[5%] border border-primary/25" />
                <div className="absolute inset-x-0 top-[12%] h-px bg-primary/15" />
                <div className="absolute inset-x-0 bottom-[16%] h-px bg-primary/15" />
                <div className="absolute top-1/2 left-1/2 size-4 -translate-x-1/2 -translate-y-1/2 border border-primary/30" />
              </div>
            ) : null}

            {layers
              .filter((layer) => currentTime >= layer.start && currentTime <= layer.end)
              .map((layer) => (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => setSelectedLayerId(layer.id)}
                  className={cn(
                    'absolute -translate-x-1/2 -translate-y-1/2 px-1 text-center font-sans font-extrabold tracking-tight text-balance',
                    selectedLayerId === layer.id
                      ? 'outline-1 outline-dashed outline-primary/70'
                      : 'outline-none',
                  )}
                  style={{
                    left: `${layer.x}%`,
                    top: `${layer.y}%`,
                    opacity: layer.opacity,
                    rotate: `${layer.rotation}deg`,
                    fontSize: Math.max(8, layer.size * scale),
                    color: 'white',
                    textShadow: '0 2px 10px rgba(0,0,0,0.55)',
                    WebkitTextStroke: `${Math.max(1, layer.size * scale * 0.045)}px rgba(0,0,0,0.85)`,
                    paintOrder: 'stroke fill',
                  }}
                >
                  {layer.type === 'text' ? (
                    layer.content
                  ) : layer.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={layer.url}
                      alt={layer.name}
                      style={{ width: (layer.size / 100) * frame.w }}
                      className="block max-w-none"
                    />
                  ) : (
                    layer.name
                  )}
                </button>
              ))}

            {activeCues ? (
              <div
                className="pointer-events-none absolute inset-x-[6%] -translate-y-1/2 text-center"
                style={{ top: `${subtitles.position}%` }}
              >
                <p
                  className={cn(
                    'inline-flex flex-wrap justify-center gap-x-2 gap-y-1 font-sans leading-tight',
                    subtitles.style === 'box' ? 'rounded-md bg-black/75 px-3 py-1.5' : '',
                  )}
                  style={{
                    fontSize: Math.max(9, subtitles.size * scale),
                    fontWeight: subtitles.style === 'clean' ? 600 : 800,
                    textTransform: subtitles.uppercase ? 'uppercase' : 'none',
                    WebkitTextStroke:
                      subtitles.style === 'box'
                        ? undefined
                        : `${Math.max(1, subtitles.size * scale * 0.05)}px rgba(0,0,0,0.9)`,
                    paintOrder: 'stroke fill',
                    textShadow: '0 2px 12px rgba(0,0,0,0.5)',
                  }}
                >
                  {activeCues.words.map((word, index) => {
                    const active =
                      subtitles.highlight && currentTime >= word.start && currentTime < word.end
                    return (
                      <span
                        key={`${word.text}-${index}`}
                        style={{
                          color: active && subtitles.style === 'tiktok' ? 'var(--primary)' : 'white',
                          transform: active && subtitles.style === 'karaoke' ? 'scale(1.12)' : undefined,
                          display: 'inline-block',
                          borderBottom:
                            active && subtitles.style === 'karaoke'
                              ? '3px solid var(--primary)'
                              : undefined,
                        }}
                      >
                        {word.text}
                      </span>
                    )
                  })}
                </p>
              </div>
            ) : null}

            {clip ? (
              <video
                ref={videoRef}
                src={clip.url}
                className="pointer-events-none absolute size-px opacity-0"
                playsInline
                muted={muted}
                preload="auto"
              />
            ) : null}
          </div>
        )}
      </div>

      <div className="flex h-11 shrink-0 items-center gap-2 border-t border-border bg-surface px-3">
        <Button variant="ghost" size="icon-sm" onClick={() => step(-1)} aria-label="Previous frame">
          <SkipBack />
        </Button>
        <Button size="icon-sm" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? <Pause /> : <Play />}
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={() => step(1)} aria-label="Next frame">
          <SkipForward />
        </Button>

        <div className="ml-1 flex items-baseline gap-1.5">
          <span className="tabular font-mono text-[12px] text-foreground">
            {formatTimecode(currentTime, exportCfg.fps)}
          </span>
          <span className="tabular font-mono text-[11px] text-muted-foreground">
            / {formatTimecode(duration, exportCfg.fps)}
          </span>
        </div>

        <div className="ml-auto flex items-center gap-1">
          <span className="tabular mr-1 font-mono text-[10px] text-muted-foreground">
            in {formatTimecode(trimIn, exportCfg.fps)} · out {formatTimecode(trimOut, exportCfg.fps)}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setTrim({ in: currentTime })}
            aria-label="Set in point"
            title="Set in point at playhead"
          >
            <Scissors />
          </Button>
          <Button
            variant={loop ? 'secondary' : 'ghost'}
            size="icon-sm"
            onClick={() => setLoop(!loop)}
            aria-label="Toggle loop"
          >
            <Repeat />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setMuted(!muted)}
            aria-label={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </Button>
          <Button variant="outline" size="sm" onClick={saveFrame}>
            <Camera />
            Save frame
          </Button>
          <Button variant="ghost" size="sm" onClick={() => seek(trimIn)}>
            Go to in
          </Button>
        </div>
      </div>
    </section>
  )
}
