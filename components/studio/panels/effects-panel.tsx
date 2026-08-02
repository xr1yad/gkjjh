'use client'

import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Chip, PanelHeader, ParamSlider, Section } from '@/components/studio/controls'
import { EFFECTS, EFFECT_GROUPS, PRESETS } from '@/lib/studio/effects'
import { useStudio } from '@/lib/studio/store'
import { cn } from '@/lib/utils'

export function EffectsPanel() {
  const {
    effects,
    toggleEffect,
    setEffectParam,
    resetEffect,
    clearEffects,
    applyPreset,
    activePreset,
    enabledEffects,
  } = useStudio()
  const [open, setOpen] = useState<string | null>('grade')

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <PanelHeader
        title="Effects"
        subtitle={`${enabledEffects.length} of ${EFFECTS.length} active · rendered per frame on the GPU`}
        action={
          <Button size="sm" variant="ghost" onClick={clearEffects}>
            Clear
          </Button>
        }
      />

      <Section label="Presets">
        <div className="flex flex-col gap-1">
          {PRESETS.map((preset) => {
            const active = activePreset === preset.name
            return (
              <button
                key={preset.name}
                type="button"
                onClick={() => applyPreset(preset.name)}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-sm border px-2.5 py-2 text-left transition-colors',
                  active
                    ? 'border-primary/50 bg-primary/10'
                    : 'border-border bg-muted/25 hover:border-border/80 hover:bg-accent',
                )}
              >
                <span className="min-w-0">
                  <span className={cn('block text-xs', active ? 'text-primary' : 'text-foreground')}>
                    {preset.name}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                    {preset.note}
                  </span>
                </span>
                <span className="tabular shrink-0 font-mono text-[10px] text-muted-foreground">
                  {Object.keys(preset.apply).length}fx
                </span>
              </button>
            )
          })}
        </div>
      </Section>

      {EFFECT_GROUPS.map((group) => (
        <Section key={group} label={group}>
          <div className="flex flex-col gap-1">
            {EFFECTS.filter((def) => def.group === group).map((def) => {
              const state = effects[def.key]
              const expanded = open === def.key
              return (
                <div
                  key={def.key}
                  className={cn(
                    'rounded-sm border transition-colors',
                    state?.enabled ? 'border-primary/35 bg-primary/6' : 'border-border bg-muted/20',
                  )}
                >
                  <div className="flex items-center gap-2 px-2.5 py-2">
                    <Switch
                      checked={!!state?.enabled}
                      onCheckedChange={(next) => toggleEffect(def.key, next)}
                      aria-label={`Toggle ${def.label}`}
                    />
                    <button
                      type="button"
                      onClick={() => setOpen(expanded ? null : def.key)}
                      aria-expanded={expanded}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                    >
                      <span
                        className={cn(
                          'truncate text-xs',
                          state?.enabled ? 'text-foreground' : 'text-muted-foreground',
                        )}
                      >
                        {def.label}
                      </span>
                      <Chip>{def.device}</Chip>
                    </button>
                  </div>
                  {expanded ? (
                    <div className="border-t border-border/70 px-2.5 pt-2 pb-2.5">
                      <p className="mb-1 text-[11px] leading-relaxed text-muted-foreground">
                        {def.hint}
                      </p>
                      {def.params.map((param) => (
                        <ParamSlider
                          key={param.key}
                          label={param.label}
                          value={state?.params[param.key] ?? param.default}
                          min={param.min}
                          max={param.max}
                          step={param.step}
                          display={param.format}
                          disabled={!state?.enabled}
                          onChange={(value) => setEffectParam(def.key, param.key, value)}
                        />
                      ))}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="mt-1 w-full justify-center"
                        onClick={() => resetEffect(def.key)}
                      >
                        <RotateCcw className="size-3" />
                        Reset params
                      </Button>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        </Section>
      ))}
    </div>
  )
}
