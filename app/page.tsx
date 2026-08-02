import { Inspector } from '@/components/studio/inspector'
import { PreviewStage } from '@/components/studio/preview-stage'
import { Shortcuts } from '@/components/studio/shortcuts'
import { Timeline } from '@/components/studio/timeline'
import { ToolRail } from '@/components/studio/tool-rail'
import { TopBar } from '@/components/studio/top-bar'
import { StudioProvider } from '@/lib/studio/store'

export default function StudioPage() {
  return (
    <StudioProvider>
      <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
        <TopBar />
        <main className="flex min-h-0 flex-1">
          <ToolRail />
          <div className="flex min-w-0 flex-1 flex-col">
            <PreviewStage />
            <Timeline />
          </div>
          <Inspector />
        </main>
        <Shortcuts />
      </div>
    </StudioProvider>
  )
}
