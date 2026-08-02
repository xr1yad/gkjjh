'use client'

import { useRef } from 'react'
import { Film, Trash2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip, FieldRow, PanelHeader, Section, ToggleRow } from '@/components/studio/controls'
import { formatBytes, formatTimecode, useStudio } from '@/lib/studio/store'
import { cn } from '@/lib/utils'

export function MediaPanel() {
  const {
    clips,
    clip,
    selectClip,
    loadFile,
    removeClip,
    loadError,
    duration,
    trimIn,
    trimOut,
    setTrim,
    muted,
    setMuted,
    loop,
    setLoop,
    caps,
    exportCfg,
  } = useStudio()
  const inputRef = useRef<HTMLInputElement | null>(null)

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <PanelHeader
        title="Media Bin"
        subtitle="Multi-video support. Files stay strictly on this device."
        action={
          <Button size="sm" variant="secondary" onClick={() => inputRef.current?.click()}>
            <Upload className="size-3.5" />
            Add Video
          </Button>
        }
      />
      <input
        ref={inputRef}
        type="file"
        accept="video/*"
        multiple
        className="hidden"
        onChange={(event) => {
          const files = event.target.files
          if (files) {
            Array.from(files).forEach((f) => loadFile(f))
          }
          event.target.value = ''
        }}
      />

      <Section label={`Clips (${clips.length})`}>
        {clips.length > 0 ? (
          <div className="flex flex-col gap-2">
            {clips.map((c) => {
              const active = c.id === clip?.id
              return (
                <div
                  key={c.id}
                  onClick={() => selectClip(c.id)}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-sm border p-2.5 transition-colors',
                    active
                      ? 'border-primary/50 bg-primary/10'
                      : 'border-border bg-muted/25 hover:bg-accent',
                  )}
                >
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-sm border border-border bg-muted/50">
                    <Film className={cn('size-4', active ? 'text-primary' : 'text-muted-foreground')} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={cn('truncate text-xs font-medium', active ? 'text-primary' : 'text-foreground')}>
                      {c.name}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                      {c.width}x{c.height} · {formatBytes(c.size)} · {formatTimecode(c.duration, exportCfg.fps)}
                    </p>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={(e) => {
                      e.stopPropagation()
                      removeClip(c.id)
                    }}
                    aria-label="Remove clip"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              )
            })}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex w-full flex-col items-center gap-2 rounded-sm border border-dashed border-border bg-muted/25 px-4 py-7 text-center transition-colors hover:border-primary/50 hover:bg-primary/6"
          >
            <Upload className="size-5 text-muted-foreground" />
            <span className="text-xs text-foreground">Drop videos or click to browse</span>
            <span className="font-mono text-[10px] text-muted-foreground">
              MP4 · MOV · WEBM · MKV
            </span>
          </button>
        )}
        {loadError ? (
          <p className="mt-3 rounded-sm border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-[11px] text-destructive">
            {loadError}
          </p>
        ) : null}
      </Section>

      <Section label="Trim">
        <FieldRow label="In point">
          <span className="tabular font-mono text-[11px] text-foreground">
            {formatTimecode(trimIn, exportCfg.fps)}
          </span>
        </FieldRow>
        <FieldRow label="Out point">
          <span className="tabular font-mono text-[11px] text-foreground">
            {formatTimecode(trimOut, exportCfg.fps)}
          </span>
        </FieldRow>
        <FieldRow label="Output length">
          <span className="tabular font-mono text-[11px] text-primary">
            {(trimOut - trimIn).toFixed(2)}s
          </span>
        </FieldRow>
        <Button
          size="sm"
          variant="ghost"
          className="mt-2 w-full justify-center"
          onClick={() => setTrim({ in: 0, out: duration })}
        >
          Reset to full clip
        </Button>
      </Section>

      <Section label="Playback">
        <ToggleRow label="Loop preview" checked={loop} onChange={setLoop} />
        <ToggleRow label="Mute monitor" checked={muted} onChange={setMuted} />
      </Section>

      <Section label="This machine" className="border-b-0">
        <div className="flex flex-col gap-2">
          <FieldRow label="WebGL2 pipeline">
            <Chip tone={caps.webgl2 ? 'active' : 'warn'}>{caps.webgl2 ? 'ready' : 'unavailable'}</Chip>
          </FieldRow>
          <FieldRow label="WebCodecs encode">
            <Chip tone={caps.webcodecs ? 'active' : 'warn'}>
              {caps.webcodecs ? 'ready' : 'fallback'}
            </Chip>
          </FieldRow>
          <FieldRow label="WebGPU">
            <Chip tone={caps.webgpu ? 'active' : 'default'}>{caps.webgpu ? 'ready' : 'off'}</Chip>
          </FieldRow>
          <FieldRow label="Worker threads">
            <span className="tabular font-mono text-[11px] text-foreground">
              {caps.hardwareThreads || '—'}
            </span>
          </FieldRow>
        </div>
      </Section>
    </div>
  )
}
