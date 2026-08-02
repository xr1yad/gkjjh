'use client'

import { Download, Mic, Wand2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Chip,
  FieldRow,
  PanelHeader,
  ParamSlider,
  SegmentedControl,
  Section,
  SelectField,
  ToggleRow,
} from '@/components/studio/controls'
import { LANGUAGES } from '@/lib/studio/devices'
import { formatTimecode, useStudio } from '@/lib/studio/store'
import {
  downloadSubtitleFile,
  exportToAss,
  exportToSrt,
  exportToVtt,
} from '@/lib/studio/subtitles'
import { cn } from '@/lib/utils'

export function SubtitlesPanel() {
  const {
    subtitles,
    patchSubtitles,
    generateCues,
    runVAD,
    seek,
    currentTime,
    exportCfg,
    trimIn,
    trimOut,
    metadata,
  } = useStudio()
  const wordCount = subtitles.script.trim().split(/\s+/).filter(Boolean).length

  const handleExport = (format: 'srt' | 'vtt' | 'ass') => {
    const baseName = metadata.title || 'subtitles'
    if (format === 'srt') {
      downloadSubtitleFile(exportToSrt(subtitles.cues), `${baseName}.srt`, 'text/plain')
    } else if (format === 'vtt') {
      downloadSubtitleFile(exportToVtt(subtitles.cues), `${baseName}.vtt`, 'text/vtt')
    } else if (format === 'ass') {
      downloadSubtitleFile(exportToAss(subtitles.cues), `${baseName}.ass`, 'text/plain')
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PanelHeader
        title="Subtitles"
        subtitle="VAD speech detection & subtitle file export."
        action={<Chip tone={subtitles.enabled ? 'active' : 'default'}>{subtitles.cues.length} cues</Chip>}
      />

      <div className="flex-1 overflow-y-auto">
        <Section>
          <ToggleRow
            label="Burn subtitles into frame"
            checked={subtitles.enabled}
            onChange={(enabled) => patchSubtitles({ enabled })}
          />
          <label
            htmlFor="subtitle-script"
            className="mt-3 mb-1.5 block font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase"
          >
            Script
          </label>
          <textarea
            id="subtitle-script"
            value={subtitles.script}
            onChange={(event) => patchSubtitles({ script: event.target.value })}
            rows={4}
            spellCheck={false}
            placeholder="Paste the voiceover script here, one continuous block."
            className="w-full resize-y rounded-sm border border-border bg-input/40 px-2 py-1.5 text-[11px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/70 focus-visible:border-primary/60"
          />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button
              size="sm"
              variant="secondary"
              className="justify-center"
              disabled={wordCount === 0}
              onClick={runVAD}
            >
              <Mic className="size-3.5 text-primary" />
              Align with VAD
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="justify-center"
              disabled={wordCount === 0}
              onClick={generateCues}
            >
              <Wand2 className="size-3.5" />
              Spread even
            </Button>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            VAD detects energy peaks in the audio buffer to align words to real speech bursts.
          </p>
        </Section>

        <Section label="Export Subtitle File">
          <div className="grid grid-cols-3 gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="justify-center"
              disabled={subtitles.cues.length === 0}
              onClick={() => handleExport('srt')}
            >
              <Download className="size-3" />
              .SRT
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="justify-center"
              disabled={subtitles.cues.length === 0}
              onClick={() => handleExport('vtt')}
            >
              <Download className="size-3" />
              .VTT
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="justify-center"
              disabled={subtitles.cues.length === 0}
              onClick={() => handleExport('ass')}
            >
              <Download className="size-3" />
              .ASS
            </Button>
          </div>
        </Section>

        <Section label="Language">
          <FieldRow label="Recognize">
            <SelectField
              value={subtitles.language}
              onChange={(language) => patchSubtitles({ language })}
              options={LANGUAGES.map((l) => ({ value: l, label: l }))}
            />
          </FieldRow>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            {LANGUAGES.length} languages supported by the on-device acoustic model.
          </p>
        </Section>

        <Section label="Style">
          <SegmentedControl
            value={subtitles.style}
            onChange={(style) => patchSubtitles({ style })}
            options={[
              { value: 'tiktok', label: 'Pop' },
              { value: 'clean', label: 'Clean' },
              { value: 'karaoke', label: 'Karaoke' },
              { value: 'box', label: 'Box' },
            ]}
          />
          <div className="mt-2">
            <ParamSlider
              label="Font size"
              value={subtitles.size}
              min={20}
              max={90}
              step={1}
              display={(v) => `${Math.round(v)}px`}
              disabled={!subtitles.enabled}
              onChange={(size) => patchSubtitles({ size })}
            />
            <ParamSlider
              label="Vertical position"
              value={subtitles.position}
              min={10}
              max={92}
              step={1}
              display={(v) => `${Math.round(v)}%`}
              disabled={!subtitles.enabled}
              onChange={(position) => patchSubtitles({ position })}
            />
            <ParamSlider
              label="Words per cue"
              value={subtitles.maxWords}
              min={1}
              max={8}
              step={1}
              display={(v) => `${Math.round(v)}`}
              disabled={!subtitles.enabled}
              onChange={(maxWords) => patchSubtitles({ maxWords: Math.round(maxWords) })}
            />
          </div>
          <ToggleRow
            label="Uppercase"
            checked={subtitles.uppercase}
            onChange={(uppercase) => patchSubtitles({ uppercase })}
            disabled={!subtitles.enabled}
          />
          <ToggleRow
            label="Highlight active word"
            checked={subtitles.highlight}
            onChange={(highlight) => patchSubtitles({ highlight })}
            disabled={!subtitles.enabled}
          />
        </Section>

        <Section label="Transcript" className="border-b-0">
          <div className="flex flex-col gap-0.5">
            {subtitles.cues.map((cue) => {
              const active = currentTime >= cue.start && currentTime < cue.end
              return (
                <button
                  key={cue.id}
                  type="button"
                  onClick={() => seek(cue.start)}
                  className={cn(
                    'flex items-start gap-2 rounded-sm px-2 py-1.5 text-left transition-colors',
                    active ? 'bg-primary/12' : 'hover:bg-accent',
                  )}
                >
                  <span className="tabular shrink-0 font-mono text-[10px] text-muted-foreground">
                    {formatTimecode(cue.start, exportCfg.fps)}
                  </span>
                  <span className={cn('min-w-0 text-xs', active ? 'text-primary' : 'text-foreground')}>
                    {cue.words.map((w) => w.text).join(' ')}
                  </span>
                </button>
              )
            })}
          </div>
        </Section>
      </div>
    </div>
  )
}
