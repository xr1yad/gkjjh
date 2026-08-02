'use client'

import { Chip, FieldRow, PanelHeader, ParamSlider, Section, SelectField, ToggleRow } from '@/components/studio/controls'
import { DEVICE_PROFILES, GPS_PRESETS } from '@/lib/studio/devices'
import { useStudio } from '@/lib/studio/store'
import { cn } from '@/lib/utils'

const pct = (v: number) => `${Math.round(v * 100)}%`

export function RealPassPanel() {
  const { realpass, patchRealpass, device } = useStudio()
  const gps = GPS_PRESETS.find((g) => g.id === realpass.gpsId) ?? GPS_PRESETS[0]

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <PanelHeader
        title="RealPass"
        subtitle="Rewrites the frame and the container so the file reads as a native camera capture."
        action={
          <Chip tone={realpass.enabled ? 'active' : 'default'}>
            {realpass.enabled ? 'on' : 'off'}
          </Chip>
        }
      />

      <Section>
        <ToggleRow
          label="Enable RealPass"
          hint="Applies the selected sensor curve and rewrites capture metadata."
          checked={realpass.enabled}
          onChange={(enabled) => patchRealpass({ enabled })}
        />
      </Section>

      <Section label="Device profile">
        <div className="flex flex-col gap-1">
          {DEVICE_PROFILES.map((profile) => {
            const active = profile.id === realpass.deviceId
            return (
              <button
                key={profile.id}
                type="button"
                onClick={() => patchRealpass({ deviceId: profile.id })}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-sm border px-2.5 py-2 text-left transition-colors',
                  active
                    ? 'border-primary/50 bg-primary/10'
                    : 'border-border bg-muted/25 hover:bg-accent',
                )}
              >
                <span className="min-w-0">
                  <span className={cn('block text-xs', active ? 'text-primary' : 'text-foreground')}>
                    {profile.make} {profile.model}
                  </span>
                  <span className="mt-0.5 block truncate font-mono text-[10px] text-muted-foreground">
                    {profile.capture}
                  </span>
                </span>
                <span className="tabular shrink-0 font-mono text-[10px] text-muted-foreground">
                  {(profile.samples / 1000).toFixed(1)}k
                </span>
              </button>
            )
          })}
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          Curves are fitted from the ForensiCam-215K capture set. Sample counts show how many real
          frames back each profile.
        </p>
      </Section>

      <Section label="Sensor emulation">
        <ParamSlider
          label="Profile strength"
          value={realpass.strength}
          min={0}
          max={1}
          step={0.01}
          display={pct}
          disabled={!realpass.enabled}
          onChange={(strength) => patchRealpass({ strength })}
        />
        <div className="mt-2 grid grid-cols-2 gap-x-3">
          <FieldRow label="Warmth">
            <span className="tabular font-mono text-[11px] text-foreground">
              {device.curve.warm.toFixed(2)}
            </span>
          </FieldRow>
          <FieldRow label="Lift">
            <span className="tabular font-mono text-[11px] text-foreground">
              {device.curve.lift.toFixed(2)}
            </span>
          </FieldRow>
          <FieldRow label="Gamma">
            <span className="tabular font-mono text-[11px] text-foreground">
              {device.curve.gamma.toFixed(2)}
            </span>
          </FieldRow>
          <FieldRow label="Sat">
            <span className="tabular font-mono text-[11px] text-foreground">
              {device.curve.sat.toFixed(2)}
            </span>
          </FieldRow>
        </div>
      </Section>

      <Section label="Injected tags">
        <div className="flex flex-col gap-1 rounded-sm border border-border bg-muted/25 p-2.5 font-mono text-[10px] leading-relaxed">
          <TagLine k="Make" v={device.make} />
          <TagLine k="Model" v={device.model} />
          <TagLine k="Software" v={device.software} />
          <TagLine k="LensModel" v={device.lens} />
          <TagLine k="Sensor" v={device.sensor} />
          <TagLine
            k="AudioTrack"
            v={`${device.audio.codec} ${device.audio.sampleRate / 1000}kHz ${device.audio.bitrate}kbps`}
          />
          {realpass.writeGps ? (
            <TagLine
              k="GPSPosition"
              v={`${gps.lat.toFixed(6)}, ${gps.lng.toFixed(6)} · ${gps.altitude}m`}
            />
          ) : null}
        </div>
        <div className="mt-3">
          <ToggleRow
            label="Write EXIF / QuickTime tags"
            checked={realpass.writeExif}
            onChange={(writeExif) => patchRealpass({ writeExif })}
            disabled={!realpass.enabled}
          />
          <ToggleRow
            label="Match audio track spec"
            hint="Resamples audio to the profile's native codec and rate."
            checked={realpass.matchAudio}
            onChange={(matchAudio) => patchRealpass({ matchAudio })}
            disabled={!realpass.enabled}
          />
        </div>
      </Section>

      <Section label="Location" className="border-b-0">
        <ToggleRow
          label="Write GPS coordinates"
          checked={realpass.writeGps}
          onChange={(writeGps) => patchRealpass({ writeGps })}
          disabled={!realpass.enabled}
        />
        <FieldRow label="Region">
          <SelectField
            value={realpass.gpsId}
            onChange={(gpsId) => patchRealpass({ gpsId })}
            options={GPS_PRESETS.map((g) => ({ value: g.id, label: g.label }))}
          />
        </FieldRow>
        <ToggleRow
          label="Jitter per variant"
          hint="Offsets each export by a few hundred meters."
          checked={realpass.jitterGps}
          onChange={(jitterGps) => patchRealpass({ jitterGps })}
          disabled={!realpass.enabled || !realpass.writeGps}
        />
      </Section>
    </div>
  )
}

function TagLine({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-start gap-2">
      <span className="w-24 shrink-0 text-muted-foreground">{k}</span>
      <span className="min-w-0 flex-1 break-words text-foreground">{v}</span>
    </div>
  )
}
