'use client'

import {
  Braces,
  Captions,
  Download,
  Film,
  Layers,
  Smartphone,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import { useStudio } from '@/lib/studio/store'
import { cn } from '@/lib/utils'

export const TOOLS = [
  { id: 'media', label: 'Media', icon: Film },
  { id: 'effects', label: 'Effects', icon: SlidersHorizontal },
  { id: 'magic', label: 'Magic', icon: Sparkles },
  { id: 'realpass', label: 'RealPass', icon: Smartphone },
  { id: 'subtitles', label: 'Subs', icon: Captions },
  { id: 'layers', label: 'Layers', icon: Layers },
  { id: 'metadata', label: 'Meta', icon: Braces },
  { id: 'export', label: 'Export', icon: Download },
] as const

export function ToolRail() {
  const { tool, setTool, enabledEffects, magic, realpass, subtitles, layers, jobs } = useStudio()

  const badge: Record<string, string | number | null> = {
    effects: enabledEffects.length || null,
    magic: magic.enabled ? '•' : null,
    realpass: realpass.enabled ? '•' : null,
    subtitles: subtitles.enabled ? subtitles.cues.length : null,
    layers: layers.length || null,
    export: jobs.filter((j) => j.status === 'done').length || null,
  }

  return (
    <nav
      aria-label="Studio tools"
      className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-border bg-surface py-2"
    >
      {TOOLS.map((item) => {
        const Icon = item.icon
        const active = tool === item.id
        return (
          <button
            key={item.id}
            type="button"
            aria-current={active}
            onClick={() => setTool(item.id)}
            className={cn(
              'relative flex w-12 flex-col items-center gap-1 rounded-sm py-2 transition-colors',
              active
                ? 'bg-primary/12 text-primary'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            <Icon className="size-[18px]" />
            <span className="font-mono text-[9px] tracking-wider uppercase">{item.label}</span>
            {badge[item.id] ? (
              <span className="tabular absolute top-1 right-1 min-w-3 rounded-full bg-primary px-1 text-center font-mono text-[8px] leading-3 text-primary-foreground">
                {badge[item.id]}
              </span>
            ) : null}
            {active ? (
              <span className="absolute top-1 bottom-1 -left-2 w-0.5 rounded-full bg-primary" />
            ) : null}
          </button>
        )
      })}
    </nav>
  )
}
