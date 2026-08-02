'use client'

import { useRef } from 'react'
import { ImageIcon, Plus, Trash2, Type, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  FieldRow,
  PanelHeader,
  ParamSlider,
  Section,
  TextField,
} from '@/components/studio/controls'
import { useStudio } from '@/lib/studio/store'
import { cn } from '@/lib/utils'

export function LayersPanel() {
  const {
    layers,
    addLayer,
    updateLayer,
    removeLayer,
    selectedLayerId,
    setSelectedLayerId,
    duration,
  } = useStudio()
  const selected = layers.find((l) => l.id === selectedLayerId) ?? null
  const fileRef = useRef<HTMLInputElement | null>(null)

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <PanelHeader
        title="Layers"
        subtitle="Text and image overlays composited above the effect stack."
        action={
          <div className="flex gap-1">
            <Button size="icon" variant="secondary" onClick={() => addLayer('text')} aria-label="Add text layer">
              <Type className="size-3.5" />
            </Button>
            <Button size="icon" variant="secondary" onClick={() => addLayer('image')} aria-label="Add image layer">
              <ImageIcon className="size-3.5" />
            </Button>
          </div>
        }
      />

      <Section label={`Stack · ${layers.length}`}>
        {layers.length === 0 ? (
          <button
            type="button"
            onClick={() => addLayer('text')}
            className="flex w-full items-center justify-center gap-2 rounded-sm border border-dashed border-border bg-muted/25 px-3 py-5 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
          >
            <Plus className="size-3.5" />
            Add your first overlay
          </button>
        ) : (
          <div className="flex flex-col gap-1">
            {[...layers].reverse().map((layer) => {
              const active = layer.id === selectedLayerId
              const Icon = layer.type === 'text' ? Type : ImageIcon
              return (
                <div
                  key={layer.id}
                  className={cn(
                    'flex items-center gap-2 rounded-sm border px-2 py-1.5 transition-colors',
                    active ? 'border-primary/50 bg-primary/10' : 'border-border bg-muted/25',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedLayerId(layer.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <Icon
                      className={cn('size-3.5 shrink-0', active ? 'text-primary' : 'text-muted-foreground')}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs text-foreground">{layer.name}</span>
                      <span className="tabular block font-mono text-[10px] text-muted-foreground">
                        {layer.start.toFixed(1)}s → {layer.end.toFixed(1)}s
                      </span>
                    </span>
                  </button>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => removeLayer(layer.id)}
                    aria-label={`Delete ${layer.name}`}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              )
            })}
          </div>
        )}
      </Section>

      {selected ? (
        <>
          <Section label="Content">
            <FieldRow label="Name">
              <TextField
                value={selected.name}
                mono={false}
                onChange={(name) => updateLayer(selected.id, { name })}
              />
            </FieldRow>
            {selected.type === 'text' ? (
              <FieldRow label="Text">
                <TextField
                  value={selected.content}
                  mono={false}
                  placeholder="caption text"
                  onChange={(content) => updateLayer(selected.id, { content })}
                />
              </FieldRow>
            ) : (
              <>
                <FieldRow label="Source">
                  <TextField
                    value={selected.url ?? ''}
                    placeholder="/overlay.png"
                    onChange={(url) => updateLayer(selected.id, { url })}
                  />
                </FieldRow>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (!file) return
                    if (selected.url?.startsWith('blob:')) URL.revokeObjectURL(selected.url)
                    updateLayer(selected.id, {
                      url: URL.createObjectURL(file),
                      name: file.name.replace(/\.[^.]+$/, ''),
                    })
                    event.target.value = ''
                  }}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-1 w-full justify-center"
                  onClick={() => fileRef.current?.click()}
                >
                  <Upload className="size-3.5" />
                  Upload image
                </Button>
                {selected.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={selected.url}
                    alt={`${selected.name} overlay preview`}
                    className="mt-2 max-h-24 w-full rounded-sm border border-border bg-[repeating-conic-gradient(var(--muted)_0_25%,transparent_0_50%)] bg-[length:12px_12px] object-contain"
                  />
                ) : (
                  <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                    Pick a file from this device or paste a path. Uploads stay local.
                  </p>
                )}
              </>
            )}
          </Section>

          <Section label="Transform">
            <ParamSlider
              label="X position"
              value={selected.x}
              min={0}
              max={100}
              step={0.5}
              display={(v) => `${v.toFixed(0)}%`}
              onChange={(x) => updateLayer(selected.id, { x })}
            />
            <ParamSlider
              label="Y position"
              value={selected.y}
              min={0}
              max={100}
              step={0.5}
              display={(v) => `${v.toFixed(0)}%`}
              onChange={(y) => updateLayer(selected.id, { y })}
            />
            <ParamSlider
              label="Size"
              value={selected.size}
              min={12}
              max={140}
              step={1}
              display={(v) => `${Math.round(v)}`}
              onChange={(size) => updateLayer(selected.id, { size })}
            />
            <ParamSlider
              label="Rotation"
              value={selected.rotation}
              min={-45}
              max={45}
              step={0.5}
              display={(v) => `${v.toFixed(1)}°`}
              onChange={(rotation) => updateLayer(selected.id, { rotation })}
            />
            <ParamSlider
              label="Opacity"
              value={selected.opacity}
              min={0}
              max={1}
              step={0.01}
              display={(v) => `${Math.round(v * 100)}%`}
              onChange={(opacity) => updateLayer(selected.id, { opacity })}
            />
          </Section>

          <Section label="Timing" className="border-b-0">
            <ParamSlider
              label="In"
              value={selected.start}
              min={0}
              max={duration}
              step={0.1}
              display={(v) => `${v.toFixed(1)}s`}
              onChange={(start) =>
                updateLayer(selected.id, { start: Math.min(start, selected.end - 0.2) })
              }
            />
            <ParamSlider
              label="Out"
              value={selected.end}
              min={0}
              max={duration}
              step={0.1}
              display={(v) => `${v.toFixed(1)}s`}
              onChange={(end) => updateLayer(selected.id, { end: Math.max(end, selected.start + 0.2) })}
            />
          </Section>
        </>
      ) : (
        <Section className="border-b-0">
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Select a layer to edit its content, transform and timing.
          </p>
        </Section>
      )}
    </div>
  )
}
