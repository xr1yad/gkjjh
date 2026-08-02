'use client'

import type { ReactNode } from 'react'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

export function PanelHeader({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle?: string
  action?: ReactNode
}) {
  return (
    <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
      <div className="min-w-0">
        <h2 className="font-mono text-[11px] font-medium tracking-[0.14em] text-foreground uppercase">
          {title}
        </h2>
        {subtitle ? (
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{subtitle}</p>
        ) : null}
      </div>
      {action}
    </header>
  )
}

export function Section({
  label,
  children,
  action,
  className,
}: {
  label?: string
  children: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <section className={cn('border-b border-border px-4 py-3.5', className)}>
      {label ? (
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase">
            {label}
          </span>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  )
}

export function ParamSlider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  display,
  disabled,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  display?: (value: number) => string
  disabled?: boolean
}) {
  return (
    <div className={cn('py-1.5', disabled && 'pointer-events-none opacity-40')}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="tabular font-mono text-[11px] text-foreground">
          {display ? display(value) : value.toFixed(2)}
        </span>
      </div>
      <Slider
        value={value}
        min={min}
        max={max}
        step={step}
        onValueChange={(next) => onChange(Array.isArray(next) ? next[0] : next)}
      />
    </div>
  )
}

export function ToggleRow({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string
  hint?: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start justify-between gap-3 py-2',
        disabled && 'pointer-events-none opacity-40',
      )}
    >
      <span className="min-w-0">
        <span className="block text-xs text-foreground">{label}</span>
        {hint ? (
          <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
            {hint}
          </span>
        ) : null}
      </span>
      <Switch
        checked={checked}
        onCheckedChange={(next) => onChange(next)}
        className="mt-0.5 shrink-0"
      />
    </label>
  )
}

export function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <div className="min-w-0 flex-1 text-right">{children}</div>
    </div>
  )
}

const inputClass =
  'h-7 w-full rounded-sm border border-input bg-input/25 px-2 font-mono text-[11px] text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary/60 focus:bg-input/40'

export function TextField({
  value,
  onChange,
  placeholder,
  type = 'text',
  mono = true,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  type?: string
  mono?: boolean
}) {
  return (
    <input
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      className={cn(inputClass, !mono && 'font-sans text-xs')}
    />
  )
}

export function SelectField<T extends string | number>({
  value,
  onChange,
  options,
}: {
  value: T
  onChange: (value: string) => void
  options: { value: T; label: string }[]
}) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(inputClass, 'cursor-pointer appearance-none pr-6')}
      >
        {options.map((option) => (
          <option key={String(option.value)} value={option.value} className="bg-popover">
            {option.label}
          </option>
        ))}
      </select>
      <svg
        aria-hidden="true"
        viewBox="0 0 12 12"
        className="pointer-events-none absolute top-1/2 right-1.5 size-3 -translate-y-1/2 text-muted-foreground"
      >
        <path d="M3 5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    </div>
  )
}

export function SegmentedControl<T extends string | number>({
  value,
  onChange,
  options,
  className,
}: {
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string; title?: string }[]
  className?: string
}) {
  return (
    <div
      role="radiogroup"
      className={cn('flex rounded-sm border border-border bg-input/20 p-0.5', className)}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={active}
            title={option.title}
            onClick={() => onChange(option.value)}
            className={cn(
              'flex-1 rounded-[3px] px-2 py-1 font-mono text-[10px] tracking-wide uppercase transition-colors',
              active
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

export function Meter({ value, tone = 'primary' }: { value: number; tone?: 'primary' | 'muted' }) {
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
      <div
        className={cn('h-full rounded-full transition-[width]', tone === 'primary' ? 'bg-primary' : 'bg-muted-foreground')}
        style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }}
      />
    </div>
  )
}

export function Chip({
  children,
  tone = 'default',
  className,
  title,
}: {
  children: ReactNode
  tone?: 'default' | 'active' | 'warn'
  className?: string
  title?: string
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 font-mono text-[10px] tracking-wide uppercase',
        tone === 'default' && 'border-border bg-muted/60 text-muted-foreground',
        tone === 'active' && 'border-primary/40 bg-primary/12 text-primary',
        tone === 'warn' && 'border-destructive/40 bg-destructive/12 text-destructive',
        className,
      )}
    >
      {children}
    </span>
  )
}
