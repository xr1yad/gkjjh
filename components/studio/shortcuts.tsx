'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { TOOLS } from '@/components/studio/tool-rail'
import { IMPORT_EVENT, SHORTCUTS_EVENT } from '@/lib/studio/events'
import { useStudio } from '@/lib/studio/store'
import { cn } from '@/lib/utils'

type Group = { title: string; items: { keys: string[]; label: string }[] }

const GROUPS: Group[] = [
  {
    title: 'Transport',
    items: [
      { keys: ['Space'], label: 'Play / pause' },
      { keys: ['K'], label: 'Pause' },
      { keys: ['L'], label: 'Play' },
      { keys: ['←', '→'], label: 'Step 1 frame' },
      { keys: ['⇧', '←/→'], label: 'Step 10 frames' },
      { keys: ['J'], label: 'Jump back 10 frames' },
      { keys: ['Home'], label: 'Go to in point' },
      { keys: ['End'], label: 'Go to out point' },
      { keys: ['M'], label: 'Toggle mute' },
      { keys: ['R'], label: 'Toggle loop' },
    ],
  },
  {
    title: 'Editing',
    items: [
      { keys: ['I'], label: 'Set in point at playhead' },
      { keys: ['O'], label: 'Set out point at playhead' },
      { keys: ['⇧', 'X'], label: 'Reset trim to full clip' },
      { keys: ['T'], label: 'Add text layer' },
      { keys: ['Del'], label: 'Delete selected layer' },
      { keys: ['['], label: 'Trim layer start to playhead' },
      { keys: [']'], label: 'Trim layer end to playhead' },
    ],
  },
  {
    title: 'Panels & output',
    items: [
      { keys: ['1', '–', '8'], label: 'Switch tool panel' },
      { keys: ['⌘/Ctrl', 'O'], label: 'Import video' },
      { keys: ['⌘/Ctrl', 'E'], label: 'Start export' },
      { keys: ['Esc'], label: 'Cancel export / close overlay' },
      { keys: ['?'], label: 'Toggle this reference' },
    ],
  },
]

function isTypingTarget(target: EventTarget | null) {
  const el = target as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    el.isContentEditable ||
    el.getAttribute('role') === 'slider'
  )
}

export function Shortcuts() {
  const {
    duration,
    currentTime,
    seek,
    step,
    togglePlay,
    setPlaying,
    muted,
    setMuted,
    loop,
    setLoop,
    trimIn,
    trimOut,
    setTrim,
    setTool,
    addLayer,
    removeLayer,
    updateLayer,
    selectedLayerId,
    startExport,
    cancelExport,
    exporting,
  } = useStudio()

  const [open, setOpen] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const hintTimer = useRef<number | null>(null)
  const closeRef = useRef<HTMLButtonElement | null>(null)

  const flash = useCallback((message: string) => {
    setHint(message)
    if (hintTimer.current) window.clearTimeout(hintTimer.current)
    hintTimer.current = window.setTimeout(() => setHint(null), 1400)
  }, [])

  useEffect(() => {
    const onOpen = () => setOpen((v) => !v)
    window.addEventListener(SHORTCUTS_EVENT, onOpen)
    return () => window.removeEventListener(SHORTCUTS_EVENT, onOpen)
  }, [])

  useEffect(() => {
    if (open) closeRef.current?.focus()
  }, [open])

  useEffect(() => {
    return () => {
      if (hintTimer.current) window.clearTimeout(hintTimer.current)
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey

      if (event.key === 'Escape') {
        if (open) {
          setOpen(false)
          return
        }
        if (exporting) {
          cancelExport()
          flash('Export canceled')
        }
        return
      }

      if (event.key === '?' || (event.shiftKey && event.key === '/')) {
        event.preventDefault()
        setOpen((v) => !v)
        return
      }

      if (isTypingTarget(event.target)) return

      if (mod) {
        const key = event.key.toLowerCase()
        if (key === 'o') {
          event.preventDefault()
          window.dispatchEvent(new Event(IMPORT_EVENT))
        }
        if (key === 'e') {
          event.preventDefault()
          setTool('export')
          startExport()
        }
        return
      }

      if (event.altKey) return

      switch (event.key) {
        case ' ':
          // let a focused button handle its own activation
          if ((document.activeElement as HTMLElement | null)?.tagName === 'BUTTON') return
          event.preventDefault()
          togglePlay()
          return
        case 'ArrowLeft':
          event.preventDefault()
          step(event.shiftKey ? -10 : -1)
          return
        case 'ArrowRight':
          event.preventDefault()
          step(event.shiftKey ? 10 : 1)
          return
        case 'Home':
          event.preventDefault()
          seek(trimIn)
          return
        case 'End':
          event.preventDefault()
          seek(trimOut)
          return
        case 'Backspace':
        case 'Delete':
          if (selectedLayerId) {
            event.preventDefault()
            removeLayer(selectedLayerId)
            flash('Layer deleted')
          }
          return
        case '[':
          if (selectedLayerId) {
            event.preventDefault()
            updateLayer(selectedLayerId, { start: Math.min(currentTime, trimOut - 0.2) })
            flash(`Layer in ${currentTime.toFixed(2)}s`)
          }
          return
        case ']':
          if (selectedLayerId) {
            event.preventDefault()
            updateLayer(selectedLayerId, { end: Math.max(currentTime, 0.2) })
            flash(`Layer out ${currentTime.toFixed(2)}s`)
          }
          return
      }

      const key = event.key.toLowerCase()

      if (key >= '1' && key <= '8') {
        const target = TOOLS[Number(key) - 1]
        if (target) {
          event.preventDefault()
          setTool(target.id)
        }
        return
      }

      switch (key) {
        case 'j':
          event.preventDefault()
          step(-10)
          break
        case 'k':
          event.preventDefault()
          setPlaying(false)
          break
        case 'l':
          event.preventDefault()
          setPlaying(true)
          break
        case 'm':
          event.preventDefault()
          setMuted(!muted)
          flash(muted ? 'Audio on' : 'Muted')
          break
        case 'r':
          event.preventDefault()
          setLoop(!loop)
          flash(loop ? 'Loop off' : 'Loop on')
          break
        case 'i':
          event.preventDefault()
          setTrim({ in: currentTime })
          flash(`In ${currentTime.toFixed(2)}s`)
          break
        case 'o':
          event.preventDefault()
          setTrim({ out: currentTime })
          flash(`Out ${currentTime.toFixed(2)}s`)
          break
        case 'x':
          if (!event.shiftKey) break
          event.preventDefault()
          setTrim({ in: 0 })
          setTrim({ out: duration })
          flash('Trim reset')
          break
        case 't':
          event.preventDefault()
          addLayer('text')
          setTool('layers')
          break
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    addLayer,
    cancelExport,
    currentTime,
    duration,
    exporting,
    flash,
    loop,
    muted,
    open,
    removeLayer,
    seek,
    setLoop,
    setMuted,
    setPlaying,
    setTool,
    setTrim,
    startExport,
    selectedLayerId,
    step,
    togglePlay,
    trimIn,
    trimOut,
    updateLayer,
  ])

  return (
    <>
      {hint ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-sm border border-border bg-popover px-3 py-1.5 font-mono text-[11px] tracking-wide text-foreground shadow-lg"
        >
          {hint}
        </div>
      ) : null}

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Keyboard shortcuts"
            onClick={(event) => event.stopPropagation()}
            className="max-h-full w-full max-w-3xl overflow-auto rounded-md border border-border bg-surface shadow-2xl"
          >
            <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div>
                <h2 className="font-mono text-[11px] font-medium tracking-[0.14em] text-foreground uppercase">
                  keyboard shortcuts
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Everything routes through the local render pipeline — no uploads.
                </p>
              </div>
              <button
                ref={closeRef}
                type="button"
                aria-label="Close shortcuts"
                onClick={() => setOpen(false)}
                className="rounded-sm p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <X className="size-4" />
              </button>
            </header>

            <div className="grid gap-x-8 gap-y-6 p-4 md:grid-cols-3">
              {GROUPS.map((group) => (
                <section key={group.title}>
                  <h3 className="mb-2.5 font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase">
                    {group.title}
                  </h3>
                  <ul className="flex flex-col gap-1.5">
                    {group.items.map((item) => (
                      <li key={item.label} className="flex items-baseline justify-between gap-3">
                        <span className="text-xs leading-relaxed text-muted-foreground">
                          {item.label}
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          {item.keys.map((k, i) => (
                            <Key key={`${item.label}-${i}`} value={k} />
                          ))}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}

function Key({ value }: { value: string }) {
  const plain = value === '–'
  return (
    <kbd
      className={cn(
        'font-mono text-[10px] leading-none text-foreground',
        plain
          ? 'text-muted-foreground'
          : 'min-w-5 rounded-[3px] border border-border bg-muted/70 px-1.5 py-1 text-center',
      )}
    >
      {value}
    </kbd>
  )
}
