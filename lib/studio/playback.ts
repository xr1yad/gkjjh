'use client'

/**
 * Frame-accurate playback feed.
 *
 * The preview renders on `requestAnimationFrame`, which fires at the display
 * refresh rate and has no relationship to when the video decoder actually
 * produces a frame. Uploading the video texture on every rAF tick therefore
 * pushes the same pixels to the GPU repeatedly - at 4K that is ~33 MB of
 * redundant upload per tick and is what pinned high-quality playback at ~12 fps.
 *
 * This class decouples the two clocks. It subscribes to
 * `requestVideoFrameCallback`, which fires exactly once per frame the compositor
 * presents, and hands the render loop a frame only when there is genuinely a new
 * one. The render loop keeps running at full refresh rate (effects are
 * time-animated and must stay smooth) but the expensive upload happens at the
 * source frame rate and no faster.
 *
 * It also surfaces the real numbers needed to tell whether playback is healthy:
 * the decoder's presented frame rate, and frames the browser dropped.
 */

/** A frame that has been presented by the compositor and is ready to texture. */
export type PresentedFrame = {
  /** Presentation time within the media, in seconds. Frame-exact. */
  mediaTime: number
  /** Monotonic count of frames presented since playback began. */
  presentedFrames: number
}

export type PlaybackStats = {
  /** Rate the render loop is drawing at. */
  renderFps: number
  /** Rate the decoder is presenting frames at. Should match the source. */
  sourceFps: number
  /** Frames the browser decoded but could not present in time. */
  droppedFrames: number
  /** Total frames the browser has presented. */
  totalFrames: number
  /** True when rVFC is unavailable and the fallback heuristic is in use. */
  degraded: boolean
}

/** Exponential moving average of an event rate, in events per second. */
class RateMeter {
  private value = 0
  private lastAt = 0
  private lastCount = 0

  sample(count: number, now: number) {
    if (!this.lastAt) {
      this.lastAt = now
      this.lastCount = count
      return
    }
    const dt = now - this.lastAt
    // Only resample on a long enough window that the estimate is stable.
    if (dt < 250) return
    const rate = ((count - this.lastCount) * 1000) / dt
    // Snap to the first reading, then smooth, so the HUD settles quickly.
    this.value = this.value === 0 ? rate : this.value * 0.6 + rate * 0.4
    this.lastAt = now
    this.lastCount = count
  }

  get rate() {
    return this.value
  }

  reset() {
    this.value = 0
    this.lastAt = 0
    this.lastCount = 0
  }
}

type VideoFrameMetadata = {
  mediaTime: number
  presentedFrames: number
}

type RvfcVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (
    callback: (now: number, metadata: VideoFrameMetadata) => void,
  ) => number
  cancelVideoFrameCallback?: (handle: number) => void
}

export class VideoFrameFeed {
  /** True when the browser exposes requestVideoFrameCallback. */
  readonly supported: boolean

  private video: RvfcVideo | null = null
  private handle = 0
  /** Newest presented frame not yet consumed by the render loop. */
  private pending: PresentedFrame | null = null
  /** Last frame handed out, kept so callers can read the current media time. */
  private current: PresentedFrame | null = null
  /** Fallback path: last currentTime we uploaded at. */
  private lastFallbackTime = -1
  /** Forces one upload after attach/seek even without a new presented frame. */
  private forced = true

  private presentMeter = new RateMeter()
  private renderMeter = new RateMeter()
  private renderCount = 0
  private presentedTotal = 0

  constructor() {
    this.supported =
      typeof HTMLVideoElement !== 'undefined' &&
      'requestVideoFrameCallback' in HTMLVideoElement.prototype
  }

  attach(video: HTMLVideoElement) {
    if (this.video === video) return
    this.detach()
    this.video = video as RvfcVideo
    this.forced = true
    this.lastFallbackTime = -1
    this.presentMeter.reset()
    if (this.supported) this.schedule()
  }

  detach() {
    if (this.video && this.handle && this.supported) {
      this.video.cancelVideoFrameCallback?.(this.handle)
    }
    this.handle = 0
    this.video = null
    this.pending = null
    this.current = null
  }

  /**
   * Marks the next tick as needing an upload regardless of frame cadence.
   * Call after a seek or a source swap so a paused preview still refreshes.
   */
  invalidate() {
    this.forced = true
  }

  private schedule() {
    const video = this.video
    if (!video?.requestVideoFrameCallback) return
    this.handle = video.requestVideoFrameCallback((_now, metadata) => {
      this.pending = {
        mediaTime: metadata.mediaTime,
        presentedFrames: metadata.presentedFrames,
      }
      this.presentedTotal = metadata.presentedFrames
      // Re-arm immediately; rVFC is one-shot.
      this.schedule()
    })
  }

  /**
   * Claims the newest presented frame, or null when nothing new arrived.
   *
   * The render loop uploads only when this returns non-null, which is what
   * keeps texture traffic at the source frame rate instead of the refresh rate.
   */
  take(): PresentedFrame | null {
    const video = this.video
    if (!video) return null

    if (this.supported) {
      const frame = this.pending
      if (frame) {
        this.pending = null
        this.current = frame
        this.forced = false
        return frame
      }
      if (this.forced && video.readyState >= 2) {
        this.forced = false
        const held: PresentedFrame = {
          mediaTime: video.currentTime,
          presentedFrames: this.presentedTotal,
        }
        this.current = held
        return held
      }
      return null
    }

    // Fallback for browsers without rVFC (notably Firefox). Detecting a change
    // in currentTime between ticks still avoids re-uploading a static frame,
    // which is the expensive part, though it cannot report true drops.
    if (video.readyState < 2) return null
    if (!this.forced && video.currentTime === this.lastFallbackTime) return null
    this.forced = false
    this.lastFallbackTime = video.currentTime
    this.presentedTotal += 1
    const frame: PresentedFrame = {
      mediaTime: video.currentTime,
      presentedFrames: this.presentedTotal,
    }
    this.current = frame
    return frame
  }

  /** Media time of the most recently uploaded frame. */
  get mediaTime(): number | null {
    return this.current?.mediaTime ?? null
  }

  /** Records that the render loop drew a frame, for the render-rate meter. */
  tick(now: number) {
    this.renderCount += 1
    this.renderMeter.sample(this.renderCount, now)
    this.presentMeter.sample(this.presentedTotal, now)
  }

  stats(): PlaybackStats {
    const quality = this.video?.getVideoPlaybackQuality?.()
    return {
      renderFps: Math.round(this.renderMeter.rate),
      sourceFps: Math.round(this.presentMeter.rate),
      droppedFrames: quality?.droppedVideoFrames ?? 0,
      totalFrames: quality?.totalVideoFrames ?? this.presentedTotal,
      degraded: !this.supported,
    }
  }
}
