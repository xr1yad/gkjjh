'use client'

import {
  FieldRow,
  PanelHeader,
  SegmentedControl,
  Section,
  SelectField,
  TextField,
  ToggleRow,
} from '@/components/studio/controls'
import { useStudio } from '@/lib/studio/store'

export function MetadataPanel() {
  const { metadata, patchMetadata, outputSize, exportCfg, clip } = useStudio()

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <PanelHeader
        title="Metadata"
        subtitle="Container-level tags written during the final mux."
      />

      <Section label="Tags">
        <FieldRow label="Title">
          <TextField
            value={metadata.title}
            onChange={(title) => patchMetadata({ title })}
            placeholder="IMG_4417"
          />
        </FieldRow>
        <FieldRow label="Artist">
          <TextField
            value={metadata.artist}
            onChange={(artist) => patchMetadata({ artist })}
            placeholder="empty"
          />
        </FieldRow>
        <FieldRow label="Comment">
          <TextField
            value={metadata.comment}
            onChange={(comment) => patchMetadata({ comment })}
            placeholder="empty"
          />
        </FieldRow>
        <FieldRow label="Created">
          <TextField
            type="datetime-local"
            value={metadata.createdAt}
            onChange={(createdAt) => patchMetadata({ createdAt })}
          />
        </FieldRow>
      </Section>

      <Section label="Container">
        <FieldRow label="Major brand">
          <SelectField
            value={metadata.brand}
            onChange={(brand) => patchMetadata({ brand })}
            options={[
              { value: 'mp42', label: 'mp42 (generic)' },
              { value: 'qt', label: 'qt (QuickTime)' },
              { value: 'isom', label: 'isom' },
              { value: 'avc1', label: 'avc1' },
            ]}
          />
        </FieldRow>
        <FieldRow label="Atom order">
          <SegmentedControl
            value={metadata.atomOrder}
            onChange={(atomOrder) => patchMetadata({ atomOrder })}
            options={[
              { value: 'moov-first', label: 'moov' },
              { value: 'mdat-first', label: 'mdat' },
            ]}
          />
        </FieldRow>
        <ToggleRow
          label="Strip all source tags"
          hint="Removes encoder strings, editing history and original timestamps."
          checked={metadata.stripSource}
          onChange={(stripSource) => patchMetadata({ stripSource })}
        />
        <ToggleRow
          label="Build fresh container"
          hint="Re-muxes into a brand-new file instead of patching the original."
          checked={metadata.freshContainer}
          onChange={(freshContainer) => patchMetadata({ freshContainer })}
        />
      </Section>

      <Section label="Resulting file" className="border-b-0">
        <div className="flex flex-col gap-1 rounded-sm border border-border bg-muted/25 p-2.5 font-mono text-[10px] leading-relaxed">
          <Row k="filename" v={`${metadata.title || 'export'}.mp4`} />
          <Row k="brand" v={`${metadata.brand} / isom·iso2·avc1·mp41`} />
          <Row k="dimensions" v={`${outputSize.width}x${outputSize.height}`} />
          <Row k="framerate" v={`${exportCfg.fps} fps`} />
          <Row k="codec" v={exportCfg.codec} />
          <Row k="faststart" v={metadata.atomOrder === 'moov-first' ? 'yes' : 'no'} />
          <Row k="source tags" v={metadata.stripSource ? 'stripped' : clip ? 'preserved' : '—'} />
        </div>
      </Section>
    </div>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-start gap-2">
      <span className="w-24 shrink-0 text-muted-foreground">{k}</span>
      <span className="min-w-0 flex-1 break-words text-foreground">{v}</span>
    </div>
  )
}
