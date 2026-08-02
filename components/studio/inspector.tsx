'use client'

import { useStudio } from '@/lib/studio/store'
import { EffectsPanel } from './panels/effects-panel'
import { ExportPanel } from './panels/export-panel'
import { LayersPanel } from './panels/layers-panel'
import { MagicPanel } from './panels/magic-panel'
import { MediaPanel } from './panels/media-panel'
import { MetadataPanel } from './panels/metadata-panel'
import { RealPassPanel } from './panels/realpass-panel'
import { SubtitlesPanel } from './panels/subtitles-panel'

export function Inspector() {
  const { tool } = useStudio()

  return (
    <aside className="flex w-[320px] shrink-0 flex-col border-l border-border bg-surface">
      {tool === 'media' ? <MediaPanel /> : null}
      {tool === 'effects' ? <EffectsPanel /> : null}
      {tool === 'magic' ? <MagicPanel /> : null}
      {tool === 'realpass' ? <RealPassPanel /> : null}
      {tool === 'subtitles' ? <SubtitlesPanel /> : null}
      {tool === 'layers' ? <LayersPanel /> : null}
      {tool === 'metadata' ? <MetadataPanel /> : null}
      {tool === 'export' ? <ExportPanel /> : null}
    </aside>
  )
}
