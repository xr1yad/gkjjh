'use client'

import { Check, CircleStop, Clock, Download, LoaderCircle, Play, Sparkles, TriangleAlert, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Chip,
  FieldRow,
  Meter,
  PanelHeader,
  ParamSlider,
  SegmentedControl,
  Section,
  SelectField,
  ToggleRow,
} from '@/components/studio/controls'
import { ASPECTS, FRAMERATES, RESOLUTIONS } from '@/lib/studio/devices'
import { HFR_THRESHOLD, suggestBitrate, willDuplicateFrames } from '@/lib/studio/frame-clock'
import { formatBytes, useStudio } from '@/lib/studio/store'
import { cn } from '@/lib/utils'

function formatSeconds(totalSecs: number) {
  if (!totalSecs || !Number.isFinite(totalSecs) || totalSecs <= 0) return '00:00'
  const m = Math.floor(totalSecs / 60)
  const s = Math.floor(totalSecs % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function ExportPanel() {
  const {
    exportCfg,
    patchExport,
    outputSize,
    estimatedBytes,
    jobs,
    startExport,
    cancelExport,
    clearJobs,
    saveJob,
    saveAllJobs,
    exporting,
    clip,
    caps,
    trimIn,
    trimOut,
  } = useStudio()

  const done = jobs.filter((j) => j.status === 'done').length
  const encodingJob = jobs.find((j) => j.status === 'encoding')
  const overallProgress =
    jobs.length > 0 ? jobs.reduce((sum, j) => sum + j.progress, 0) / jobs.length : 0

  const activeFps = encodingJob?.fps || 0
  const activeEta = encodingJob?.etaSeconds || 0
  const activeSpeed = activeFps > 0 ? (activeFps / exportCfg.fps).toFixed(1) : '—'

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PanelHeader
        title="Export Queue"
        subtitle="Batch WebCodecs & Web Audio local encoding with real-time ETA."
        action={<Chip tone={caps.webcodecs ? 'active' : 'warn'}>{caps.webcodecs ? 'hw ready' : 'sw only'}</Chip>}
      />

      <div className="flex-1 overflow-y-auto">
        <Section label="Format">
          <FieldRow label="Aspect">
            <SelectField
              value={exportCfg.aspect}
              onChange={(aspect) => patchExport({ aspect: aspect as typeof exportCfg.aspect })}
              options={ASPECTS.map((a) => ({ value: a.id, label: a.label }))}
            />
          </FieldRow>
          <FieldRow label="Resolution">
            <SelectField
              value={exportCfg.resolution}
              onChange={(resolution) => patchExport({ resolution })}
              options={RESOLUTIONS.map((r) => ({ value: r.id, label: r.label }))}
            />
          </FieldRow>
          <FieldRow label="Framerate">
            <SelectField
              value={String(exportCfg.fps)}
              onChange={(fps) => patchExport({ fps: Number(fps) })}
              options={FRAMERATES.map((f) => ({
                value: String(f),
                label: f > HFR_THRESHOLD ? `${f} fps HFR` : `${f} fps`,
              }))}
            />
          </FieldRow>
          {duplicates ? (
            <p className="mb-2 flex items-start gap-1.5 font-mono text-[10px] leading-relaxed text-muted-foreground">
              <TriangleAlert className="mt-px size-3 shrink-0 text-primary" />
              Target {exportCfg.fps} fps is above the {Math.round(clip?.fps ?? 0)} fps source —
              frames will be duplicated, not interpolated.
            </p>
          ) : null}
          <FieldRow label="Profile">
            <SegmentedControl
              value={exportCfg.codec}
              onChange={(codec) => patchExport({ codec })}
              options={[
                { value: 'avc1.640028', label: 'High' },
                { value: 'avc1.4d0028', label: 'Main' },
              ]}
            />
          </FieldRow>
          <FieldRow label="Encoder">
            <SegmentedControl
              value={exportCfg.encoder}
              onChange={(encoder) => patchExport({ encoder })}
              options={[
                { value: 'hardware', label: 'GPU' },
                { value: 'software', label: 'CPU' },
              ]}
            />
          </FieldRow>
          <ParamSlider
            label="Bitrate"
            value={exportCfg.bitrate}
            min={2}
            max={60}
            step={1}
            display={(v) => `${Math.round(v)} Mbps`}
            onChange={(bitrate) => patchExport({ bitrate })}
          />
        </Section>

        <Section label="Batch variants">
          <ParamSlider
            label="Variants per run"
            value={exportCfg.batch}
            min={1}
            max={12}
            step={1}
            display={(v) => `${Math.round(v)}`}
            onChange={(batch) => patchExport({ batch: Math.round(batch) })}
          />
          <div className="mt-1">
            <ToggleRow
              label="Vary effect params"
              checked={exportCfg.randomize.effects}
              onChange={(effects) =>
                patchExport({ randomize: { ...exportCfg.randomize, effects } })
              }
            />
            <ToggleRow
              label="Vary punch zoom"
              checked={exportCfg.randomize.zoom}
              onChange={(zoom) => patchExport({ randomize: { ...exportCfg.randomize, zoom } })}
            />
            <ToggleRow
              label="Vary metadata"
              checked={exportCfg.randomize.metadata}
              onChange={(metadata) =>
                patchExport({ randomize: { ...exportCfg.randomize, metadata } })
              }
            />
            <ToggleRow
              label="Vary trim by ±3 frames"
              checked={exportCfg.randomize.trim}
              onChange={(trim) => patchExport({ randomize: { ...exportCfg.randomize, trim } })}
            />
          </div>
        </Section>

        <Section label="Estimate">
          <FieldRow label="Output">
            <span className="tabular font-mono text-[11px] text-foreground">
              {outputSize.width}x{outputSize.height}
            </span>
          </FieldRow>
          <FieldRow label="Duration">
            <span className="tabular font-mono text-[11px] text-foreground">
              {(trimOut - trimIn).toFixed(2)}s
            </span>
          </FieldRow>
          <FieldRow label="Size / variant">
            <span className="tabular font-mono text-[11px] text-foreground">
              {formatBytes(estimatedBytes)}
            </span>
          </FieldRow>
          <FieldRow label="Total">
            <span className="tabular font-mono text-[11px] text-primary">
              {formatBytes(estimatedBytes * exportCfg.batch)}
            </span>
          </FieldRow>
        </Section>

        {jobs.length > 0 ? (
          <Section
            label={`Queue (${done}/${jobs.length})`}
            action={
              <div className="flex items-center gap-1">
                {done > 1 ? (
                  <Button size="sm" variant="ghost" onClick={saveAllJobs}>
                    Save all
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={clearJobs} disabled={exporting}>
                  Clear
                </Button>
              </div>
            }
            className="border-b-0"
          >
            {/* Batch Progress Dashboard */}
            <div className="mb-3 rounded-sm border border-border bg-muted/30 p-2.5">
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-muted-foreground">Overall Batch Progress</span>
                <span className="text-primary font-semibold">{Math.round(overallProgress * 100)}%</span>
              </div>
              <div className="mt-1.5">
                <Meter value={overallProgress} tone="primary" />
              </div>
              {exporting && encodingJob ? (
                <div className="mt-2 grid grid-cols-2 gap-2 border-t border-border/50 pt-2 font-mono text-[10px]">
                  <div className="flex items-center gap-1.5 text-foreground">
                    <Clock className="size-3 text-primary" />
                    <span>ETA: {formatSeconds(activeEta)}</span>
                  </div>
                  <div className="flex items-center gap-1.5 justify-end text-foreground">
                    <Zap className="size-3 text-primary" />
                    <span>{activeFps} fps ({activeSpeed}x)</span>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex flex-col gap-2">
              {jobs.map((job) => (
                <div key={job.id} className="rounded-sm border border-border bg-muted/25 p-2.5">
                  <div className="flex items-center gap-2">
                    <JobIcon status={job.status} />
                    <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-foreground">
                      {job.label}
                    </span>
                    <span
                      className={cn(
                        'tabular shrink-0 font-mono text-[10px]',
                        job.status === 'done' ? 'text-primary' : 'text-muted-foreground',
                      )}
                    >
                      {Math.round(job.progress * 100)}%
                    </span>
                  </div>
                  <div className="mt-2">
                    <Meter value={job.progress} tone={job.status === 'done' ? 'primary' : 'muted'} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[10px] text-muted-foreground">
                    <span>
                      {job.encodedFrames}/{job.frames}f
                      {job.status === 'encoding' ? ` · ${job.fps} fps · ETA ${formatSeconds(job.etaSeconds || 0)}` : ''}
                    </span>
                    <span>
                      seed {job.seed} · {formatBytes(job.bytes)}
                    </span>
                  </div>
                  {job.status === 'done' && job.blob ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="mt-2 w-full justify-center"
                      onClick={() => saveJob(job.id)}
                    >
                      <Download className="size-3.5" />
                      Save file
                    </Button>
                  ) : null}
                  {job.status === 'failed' ? (
                    <p className="mt-2 font-mono text-[10px] leading-relaxed text-destructive">
                      {job.error}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          </Section>
        ) : null}
      </div>

      <div className="border-t border-border p-3">
        {exporting ? (
          <Button variant="destructive" className="w-full justify-center" onClick={cancelExport}>
            <CircleStop className="size-4" />
            Cancel encode
          </Button>
        ) : (
          <Button className="w-full justify-center" disabled={!clip} onClick={startExport}>
            <Play className="size-4" />
            {done > 0 ? 'Encode again' : `Encode ${exportCfg.batch} variant${exportCfg.batch > 1 ? 's' : ''}`}
          </Button>
        )}
        {!clip ? (
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            Load a clip to enable encoding.
          </p>
        ) : null}
      </div>
    </div>
  )
}

function JobIcon({ status }: { status: string }) {
  if (status === 'done') return <Check className="size-3.5 shrink-0 text-primary" />
  if (status === 'encoding')
    return <LoaderCircle className="size-3.5 shrink-0 animate-spin text-primary" />
  if (status === 'failed') return <TriangleAlert className="size-3.5 shrink-0 text-destructive" />
  if (status === 'canceled') return <CircleStop className="size-3.5 shrink-0 text-destructive" />
  return <div className="size-3.5 shrink-0 rounded-full border border-border" />
}
