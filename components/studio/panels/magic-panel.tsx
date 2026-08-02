'use client'

import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Chip,
  FieldRow,
  Meter,
  PanelHeader,
  ParamSlider,
  Section,
  TextField,
  ToggleRow,
} from '@/components/studio/controls'
import { useStudio } from '@/lib/studio/store'

const pct = (v: number) => `${Math.round(v * 100)}%`

export function MagicPanel() {
  const { magic, patchMagic, measuredHashDivergence } = useStudio()

  const score = magic.enabled ? measuredHashDivergence : 0.08

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <PanelHeader
        title="Magic Layer"
        subtitle="Sub-perceptual perturbation that shifts the perceptual hash without a visible change."
        action={
          <Chip tone={magic.enabled ? 'active' : 'default'}>{magic.enabled ? 'armed' : 'off'}</Chip>
        }
      />

      <Section>
        <ToggleRow
          label="Enable Magic Layer"
          hint="Applies to every exported variant."
          checked={magic.enabled}
          onChange={(enabled) => patchMagic({ enabled })}
        />
      </Section>

      <Section label="Divergence estimate">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs text-muted-foreground">Measured pHash Distance</span>
          <span className="tabular font-mono text-sm text-primary">{pct(score)}</span>
        </div>
        <div className="mt-2">
          <Meter value={score} />
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          Calculated via 2D DCT perceptual image hashing (pHash/dHash). Above 60% distance is sufficient to break platform block-DCT fingerprint matching.
        </p>
      </Section>

      <Section label="Perturbation budget">
        <ParamSlider
          label="Overall strength"
          value={magic.strength}
          min={0}
          max={1}
          step={0.01}
          display={pct}
          disabled={!magic.enabled}
          onChange={(strength) => patchMagic({ strength })}
        />
        <ParamSlider
          label="DCT coefficient shift"
          value={magic.dct}
          min={0}
          max={1}
          step={0.01}
          display={pct}
          disabled={!magic.enabled}
          onChange={(dct) => patchMagic({ dct })}
        />
        <ParamSlider
          label="Geometric jitter"
          value={magic.jitter}
          min={0}
          max={1}
          step={0.01}
          display={pct}
          disabled={!magic.enabled}
          onChange={(jitter) => patchMagic({ jitter })}
        />
      </Section>

      <Section label="Dither">
        <ParamSlider
          label="Video dither"
          value={magic.videoDither}
          min={0}
          max={1}
          step={0.01}
          display={pct}
          disabled={!magic.enabled}
          onChange={(videoDither) => patchMagic({ videoDither })}
        />
        <ParamSlider
          label="Audio dither"
          value={magic.audioDither}
          min={0}
          max={1}
          step={0.01}
          display={pct}
          disabled={!magic.enabled}
          onChange={(audioDither) => patchMagic({ audioDither })}
        />
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
          Audio dither perturbs the waveform below the noise floor so audio fingerprints diverge too.
        </p>
      </Section>

      <Section label="Determinism" className="border-b-0">
        <FieldRow label="Seed">
          <TextField
            value={String(magic.seed)}
            onChange={(value) => patchMagic({ seed: Number(value.replace(/\D/g, '')) || 0 })}
          />
        </FieldRow>
        <ToggleRow
          label="Reseed every export"
          hint="Each variant in a batch gets a unique noise field."
          checked={magic.reseedPerExport}
          onChange={(reseedPerExport) => patchMagic({ reseedPerExport })}
        />
        <Button
          size="sm"
          variant="secondary"
          className="mt-2 w-full justify-center"
          onClick={() => patchMagic({ seed: Math.floor(Math.random() * 100000) })}
        >
          <Sparkles className="size-3.5" />
          Roll new seed
        </Button>
      </Section>
    </div>
  )
}
