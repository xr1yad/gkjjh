'use client'

import { useCallback, useRef, useState } from 'react'
import { Captions, Film, ImageIcon, Layers, Sparkles, Type } from 'lucide-react'
import { useStudio } from '@/lib/studio/store'
import { cn } from '@/lib/utils'

type Drag =
  | { kind: 'playhead' }
  | { kind: 'in' }
  | { kind: 'out' }
  | { kind: 'layer-move'; id: string; grab: number; length: number }
  | { kind: 'layer-start'; id: string }
  | { kind: 'layer-end'; id: string }
  | null

const SNAP_PX = 6
const MIN_LAYER = 0.2

export function Timeline() {
  const {
    clip,
    duration,
    currentTime,
    seek,
    step,
    trimIn,
    trimOut,
    setTrim,
    layers,
    updateLayer,
    selectedLayerId,
    setSelectedLayerId,
    subtitles,
    enabledEffects,
    magic,
  } = useStudio()

  const trackRef = useRef<HTMLDivElement | null>(null)
  const [drag, setDrag] = useState<Drag>(null)
  const [snapped, setSnapped] = useState<number | null>(null)

  const timeAt = useCallback(
    (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect()
      if (!rect) return 0
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
      return ratio * duration
    },
    [duration],
  )

  const snap = useCallback(
    (time: number, excludeId?: string, skip: number[] = []) => {
      const rect = trackRef.current?.getBoundingClientRect()
      const tolerance = rect && rect.width > 0 ? (SNAP_PX / rect.width) * duration : 0
      const targets = [
        0,
        duration,
        trimIn,
        trimOut,
        currentTime,
        ...layers.filter((l) => l.id !== excludeId).flatMap((l) => [l.start, l.end]),
      ].filter((t) => !skip.includes(t))
      let best = time
      let bestDelta = tolerance
      let hit: number | null = null
      for (const target of targets) {
        const delta = Math.abs(target - time)
        if (delta <= bestDelta) {
          bestDelta = delta
          best = target
          hit = target
        }
      }
      setSnapped(hit)
      return best
    },
    [currentTime, duration, layers, trimIn, trimOut],
  )

  const apply = useCallback(
    (mode: NonNullable<Drag>, time: number) => {
      if (mode.kind === 'playhead') {
        setSnapped(null)
        seek(time)
        return
      }
      if (mode.kind === 'in') {
        setTrim({ in: snap(time, undefined, [trimIn]) })
        return
      }
      if (mode.kind === 'out') {
        setTrim({ out: snap(time, undefined, [trimOut]) })
        return
      }

      const layer = layers.find((l) => l.id === mode.id)
      if (!layer) return

      if (mode.kind === 'layer-move') {
        const raw = Math.min(Math.max(time - mode.grab, 0), Math.max(duration - mode.length, 0))
        const start = Math.min(Math.max(snap(raw, mode.id), 0), Math.max(duration - mode.length, 0))
        updateLayer(mode.id, { start, end: start + mode.length })
        return
      }
      if (mode.kind === 'layer-start') {
        updateLayer(mode.id, {
          start: Math.min(Math.max(snap(time, mode.id), 0), layer.end - MIN_LAYER),
        })
        return
      }
      updateLayer(mode.id, {
        end: Math.max(Math.min(snap(time, mode.id), duration), layer.start + MIN_LAYER),
      })
    },
    [duration, layers, seek, setTrim, snap, trimIn, trimOut, updateLayer],
  )

  const onPointerDown =
    (mode: NonNullable<Drag>) =>
    (event: React.PointerEvent) => {
      event.preventDefault()
      event.stopPropagation()
      event.currentTarget.setPointerCapture?.(event.pointerId)
      setDrag(mode)
      apply(mode, timeAt(event.clientX))
    }

  const onPointerMove = (event: React.PointerEvent) => {
    if (!drag) return
    apply(drag, timeAt(event.clientX))
  }

  const endDrag = () => {
    setDrag(null)
    setSnapped(null)
  }

  const nudgeLayer = (id: string, seconds: number) => {
    const layer = layers.find((l) => l.id === id)
    if (!layer) return
    const length = layer.end - layer.start
    const start = Math.min(Math.max(layer.start + seconds, 0), Math.max(duration - length, 0))
    updateLayer(id, { start, end: start + length })
  }

  const pct = (t: number) => `${(duration > 0 ? t / duration : 0) * 100}%`
  const ticks = Array.from({ length: 11 }, (_, i) => (duration * i) / 10)

  return (
    <section
      aria-label="Timeline"
      className="flex shrink-0 flex-col border-t border-border bg-surface"
    >
      {/* header: scope readout */}
      <div className="flex h-8 items-center gap-3 border-b border-border px-3">
        <span className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase">
          timeline
        </span>
        <span className="hidden font-mono text-[10px] text-muted-foreground/70 lg:inline">
          drag overlays to retime · edges to trim · snaps to playhead
        </span>
        <span className="tabular ml-auto font-mono text-[10px] text-muted-foreground">
          in {trimIn.toFixed(2)}s · out {trimOut.toFixed(2)}s · {(trimOut - trimIn).toFixed(2)}s
        </span>
      </div>

      {/* ruler + tracks */}
      <div className="flex gap-3 px-3 py-2.5">
        <div className="flex w-20 shrink-0 flex-col gap-1 pt-4">
          <TrackLabel icon={Film} label="Video" />
          <TrackLabel icon={Sparkles} label="Effects" />
          <TrackLabel icon={Captions} label="Subs" />
          <TrackLabel icon={Layers} label="Layers" />
        </div>

        <div
          className="relative min-w-0 flex-1 touch-none select-none"
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          {/* ruler */}
          <div
            ref={trackRef}
            role="slider"
            tabIndex={0}
            aria-label="Playhead"
            aria-valuemin={0}
            aria-valuemax={duration}
            aria-valuenow={currentTime}
            onPointerDown={onPointerDown({ kind: 'playhead' })}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft') step(-1)
              if (event.key === 'ArrowRight') step(1)
            }}
            className="relative h-4 cursor-pointer border-b border-border"
          >
            {ticks.map((t, i) => (
              <span
                key={i}
                className="absolute bottom-0 flex flex-col items-start"
                style={{ left: pct(t) }}
              >
                <span className="tabular ml-0.5 font-mono text-[9px] leading-none text-muted-foreground">
                  {t.toFixed(1)}
                </span>
                <span className="mt-0.5 block h-1 w-px bg-border" />
              </span>
            ))}
          </div>

          {/* video track with trim region */}
          <div className="relative mt-1 h-7 overflow-hidden rounded-sm border border-border bg-muted/30">
            <div className="absolute inset-0 flex">
              {Array.from({ length: 24 }).map((_, i) => (
                <span
                  key={i}
                  className="h-full flex-1 border-r border-border/40 last:border-r-0"
                  style={{ background: i % 2 ? 'transparent' : 'color-mix(in oklab, var(--muted) 55%, transparent)' }}
                />
              ))}
            </div>
            {clip ? (
              <div
                className="absolute inset-y-0 border-x-2 border-primary bg-primary/12"
                style={{ left: pct(trimIn), width: pct(Math.max(trimOut - trimIn, 0)) }}
              >
                <span className="absolute top-1 left-1.5 truncate font-mono text-[10px] text-primary">
                  {clip.name}
                </span>
              </div>
            ) : (
              <span className="absolute inset-0 flex items-center justify-center font-mono text-[10px] text-muted-foreground">
                no clip loaded
              </span>
            )}
            <button
              type="button"
              aria-label="Trim in point"
              onPointerDown={onPointerDown({ kind: 'in' })}
              className="absolute inset-y-0 w-3 cursor-ew-resize"
              style={{ left: `calc(${pct(trimIn)} - 6px)` }}
            />
            <button
              type="button"
              aria-label="Trim out point"
              onPointerDown={onPointerDown({ kind: 'out' })}
              className="absolute inset-y-0 w-3 cursor-ew-resize"
              style={{ left: `calc(${pct(trimOut)} - 6px)` }}
            />
          </div>

          {/* effects track */}
          <div className="relative mt-1 h-7 overflow-hidden rounded-sm border border-border bg-muted/20">
            {enabledEffects.length > 0 || magic.enabled ? (
              <div className="absolute inset-y-0 left-0 flex w-full items-center gap-1 px-1.5">
                {magic.enabled ? (
                  <span className="rounded-[3px] border border-primary/45 bg-primary/12 px-1.5 py-0.5 font-mono text-[9px] tracking-wide text-primary uppercase">
                    magic
                  </span>
                ) : null}
                {enabledEffects.slice(0, 6).map((key) => (
                  <span
                    key={key}
                    className="rounded-[3px] border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[9px] tracking-wide text-muted-foreground uppercase"
                  >
                    {key}
                  </span>
                ))}
                {enabledEffects.length > 6 ? (
                  <span className="font-mono text-[9px] text-muted-foreground">
                    +{enabledEffects.length - 6}
                  </span>
                ) : null}
              </div>
            ) : (
              <span className="absolute inset-0 flex items-center px-2 font-mono text-[10px] text-muted-foreground">
                no effects active
              </span>
            )}
          </div>

          {/* subtitle track */}
          <div className="relative mt-1 h-7 overflow-hidden rounded-sm border border-border bg-muted/20">
            {subtitles.enabled ? (
              subtitles.cues.map((cue) => {
                const active = currentTime >= cue.start && currentTime < cue.end
                return (
                  <button
                    key={cue.id}
                    type="button"
                    onClick={() => seek(cue.start)}
                    title={cue.words.map((w) => w.text).join(' ')}
                    className={cn(
                      'absolute inset-y-1 overflow-hidden rounded-[3px] border px-1 text-left transition-colors',
                      active
                        ? 'border-primary/60 bg-primary/20'
                        : 'border-border bg-muted/70 hover:bg-accent',
                    )}
                    style={{
                      left: pct(cue.start),
                      width: `calc(${pct(cue.end - cue.start)} - 2px)`,
                    }}
                  >
                    <span
                      className={cn(
                        'block truncate font-mono text-[9px] leading-5',
                        active ? 'text-primary' : 'text-muted-foreground',
                      )}
                    >
                      {cue.words.map((w) => w.text).join(' ')}
                    </span>
                  </button>
                )
              })
            ) : (
              <span className="absolute inset-0 flex items-center px-2 font-mono text-[10px] text-muted-foreground">
                subtitles off
              </span>
            )}
          </div>

          {/* layers track */}
          <div className="relative mt-1 h-7 rounded-sm border border-border bg-muted/20">
            {layers.length > 0 ? (
              layers.map((layer) => {
                const active = layer.id === selectedLayerId
                const dragging = drag && 'id' in drag && drag.id === layer.id
                const Icon = layer.type === 'text' ? Type : ImageIcon
                return (
                  <div
                    key={layer.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${layer.name} overlay, ${layer.start.toFixed(2)}s to ${layer.end.toFixed(2)}s`}
                    onPointerDown={(event) => {
                      setSelectedLayerId(layer.id)
                      onPointerDown({
                        kind: 'layer-move',
                        id: layer.id,
                        grab: timeAt(event.clientX) - layer.start,
                        length: layer.end - layer.start,
                      })(event)
                    }}
                    onKeyDown={(event) => {
                      const nudge = event.shiftKey ? 1 : 1 / 30
                      if (event.key === 'ArrowLeft') {
                        event.preventDefault()
                        nudgeLayer(layer.id, -nudge)
                      }
                      if (event.key === 'ArrowRight') {
                        event.preventDefault()
                        nudgeLayer(layer.id, nudge)
                      }
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        setSelectedLayerId(layer.id)
                      }
                    }}
                    className={cn(
                      'absolute inset-y-1 flex cursor-grab items-center gap-1 rounded-[3px] border px-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                      active
                        ? 'border-primary/60 bg-primary/18'
                        : 'border-border bg-muted/70 hover:bg-accent',
                      dragging && 'cursor-grabbing',
                    )}
                    style={{
                      left: pct(layer.start),
                      width: `calc(${pct(Math.max(layer.end - layer.start, MIN_LAYER))} - 2px)`,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      onPointerDown={onPointerDown({ kind: 'layer-start', id: layer.id })}
                      className="absolute inset-y-0 -left-0.5 w-2 cursor-ew-resize rounded-l-[3px] hover:bg-primary/40"
                    />
                    <Icon
                      className={cn(
                        'size-2.5 shrink-0',
                        active ? 'text-primary' : 'text-muted-foreground',
                      )}
                    />
                    <span
                      className={cn(
                        'truncate font-mono text-[9px]',
                        active ? 'text-primary' : 'text-muted-foreground',
                      )}
                    >
                      {layer.name}
                    </span>
                    <span
                      aria-hidden="true"
                      onPointerDown={onPointerDown({ kind: 'layer-end', id: layer.id })}
                      className="absolute inset-y-0 -right-0.5 w-2 cursor-ew-resize rounded-r-[3px] hover:bg-primary/40"
                    />
                  </div>
                )
              })
            ) : (
              <span className="absolute inset-0 flex items-center px-2 font-mono text-[10px] text-muted-foreground">
                no overlays
              </span>
            )}
          </div>

          {/* snap guide */}
          {snapped !== null ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-4 bottom-0 z-10 w-px bg-primary/70"
              style={{ left: pct(snapped) }}
            />
          ) : null}

          {/* playhead */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 z-10 w-px bg-destructive"
            style={{ left: pct(currentTime) }}
          >
            <span className="absolute -top-0.5 -left-[3px] size-1.5 rotate-45 bg-destructive" />
          </div>
        </div>
      </div>
    </section>
  )
}

function TrackLabel({
  icon: Icon,
  label,
}: {
  icon: typeof Film
  label: string
}) {
  return (
    <div className="flex h-7 items-center gap-1.5">
      <Icon className="size-3 shrink-0 text-muted-foreground" />
      <span className="font-mono text-[10px] tracking-wide text-muted-foreground uppercase">
        {label}
      </span>
    </div>
  )
}
