'use client'

import { Cpu, Download, FolderDown, FolderUp, Keyboard, Lock, RefreshCw, Upload } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Chip } from '@/components/studio/controls'
import { Button } from '@/components/ui/button'
import { IMPORT_EVENT, SHORTCUTS_EVENT } from '@/lib/studio/events'
import { formatBytes, useStudio } from '@/lib/studio/store'

export function TopBar() {
  const {
    clip,
    loadFile,
    caps,
    outputSize,
    exportCfg,
    setTool,
    startExport,
    exporting,
    enabledEffects,
    saveProjectSession,
    loadProjectSession,
    resetProject,
  } = useStudio()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const sessionInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    const open = () => inputRef.current?.click()
    window.addEventListener(IMPORT_EVENT, open)
    return () => window.removeEventListener(IMPORT_EVENT, open)
  }, [])

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-surface px-3">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="flex size-6 items-center justify-center rounded-sm bg-primary font-mono text-[11px] font-bold text-primary-foreground"
        >
          R
        </span>
        <div className="leading-none">
          <span className="font-mono text-[13px] font-semibold tracking-[0.22em] text-foreground">
            REMUXE
          </span>
          <span className="ml-2 font-mono text-[10px] tracking-wider text-muted-foreground">
            studio 2.4
          </span>
        </div>
      </div>

      <div className="h-5 w-px bg-border" />

      <div className="flex min-w-0 items-center gap-2">
        <span className="max-w-[240px] truncate font-mono text-[11px] text-foreground">
          {clip ? clip.name : 'untitled_session'}
        </span>
        {clip ? (
          <span className="tabular shrink-0 font-mono text-[10px] text-muted-foreground">
            {clip.width}×{clip.height} · {formatBytes(clip.size)}
          </span>
        ) : (
          <Chip>no source · test signal</Chip>
        )}
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <Chip tone="active" className="hidden lg:inline-flex">
          <Lock className="size-2.5" />
          local only · 0 uploads
        </Chip>
        <Chip tone={caps.webgl2 ? 'active' : 'warn'} className="hidden xl:inline-flex">
          webgl2
        </Chip>
        <Chip tone={caps.webcodecs ? 'active' : 'warn'} className="hidden xl:inline-flex">
          webcodecs
        </Chip>
        <Chip tone={caps.webgpu ? 'active' : 'default'} className="hidden xl:inline-flex">
          webgpu
        </Chip>
        <Chip className="hidden 2xl:inline-flex">
          <Cpu className="size-2.5" />
          {caps.hardwareThreads || '—'} threads
        </Chip>
        <Chip className="hidden lg:inline-flex">
          {enabledEffects.length} fx
        </Chip>
        <Chip className="hidden md:inline-flex">
          {outputSize.width}×{outputSize.height} · {exportCfg.fps}fps
        </Chip>

        <div className="mx-1 h-5 w-px bg-border" />

        <input
          ref={inputRef}
          type="file"
          accept="video/*"
          multiple
          className="sr-only"
          onChange={(event) => {
            const files = event.target.files
            if (files) {
              Array.from(files).forEach((f) => loadFile(f))
              setTool('media')
            }
            event.target.value = ''
          }}
        />

        <input
          ref={sessionInputRef}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) loadProjectSession(file)
            event.target.value = ''
          }}
        />

        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Save Project Session"
          title="Save Project Session JSON"
          onClick={saveProjectSession}
        >
          <FolderDown className="size-3.5" />
        </Button>

        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Load Project Session"
          title="Load Project Session JSON"
          onClick={() => sessionInputRef.current?.click()}
        >
          <FolderUp className="size-3.5" />
        </Button>

        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Reset Project"
          title="Reset Project & Teardown"
          onClick={resetProject}
        >
          <RefreshCw className="size-3.5" />
        </Button>

        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
          onClick={() => window.dispatchEvent(new Event(SHORTCUTS_EVENT))}
        >
          <Keyboard />
        </Button>

        <Button variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
          <Upload />
          Import
        </Button>

        <Button
          size="sm"
          disabled={exporting}
          onClick={() => {
            setTool('export')
            startExport()
          }}
        >
          <Download />
          {exporting ? 'Encoding…' : `Export ${exportCfg.batch > 1 ? `×${exportCfg.batch}` : ''}`}
        </Button>
      </div>
    </header>
  )
}
