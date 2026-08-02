import type { Cue } from './store'

export type SpeechSegment = {
  start: number
  end: number
}

/**
 * Energy-based Voice Activity Detection (VAD).
 * Analyzes audio buffer RMS energy levels in 30ms windows to isolate speech segments.
 */
export function detectSpeechSegments(buffer: AudioBuffer): SpeechSegment[] {
  const sampleRate = buffer.sampleRate
  const frameSize = Math.floor(sampleRate * 0.03) // 30ms window
  const hopSize = Math.floor(sampleRate * 0.01) // 10ms hop

  const data = buffer.getChannelData(0)
  const totalFrames = Math.floor((data.length - frameSize) / hopSize)
  if (totalFrames <= 0) return []

  const energies = new Float32Array(totalFrames)
  let maxEnergy = 0

  for (let i = 0; i < totalFrames; i++) {
    const offset = i * hopSize
    let sum = 0
    for (let j = 0; j < frameSize; j++) {
      const sample = data[offset + j]
      sum += sample * sample
    }
    const rms = Math.sqrt(sum / frameSize)
    energies[i] = rms
    if (rms > maxEnergy) maxEnergy = rms
  }

  if (maxEnergy === 0) return []

  // Dynamic noise floor threshold (12% of peak RMS)
  const threshold = Math.max(0.008, maxEnergy * 0.12)
  const segments: SpeechSegment[] = []
  let inSpeech = false
  let speechStart = 0

  for (let i = 0; i < totalFrames; i++) {
    const time = (i * hopSize) / sampleRate
    const isSpeech = energies[i] >= threshold

    if (isSpeech && !inSpeech) {
      inSpeech = true
      speechStart = time
    } else if (!isSpeech && inSpeech) {
      inSpeech = false
      const speechEnd = time
      // Ignore micro-bursts shorter than 150ms
      if (speechEnd - speechStart >= 0.15) {
        segments.push({ start: speechStart, end: speechEnd })
      }
    }
  }

  if (inSpeech) {
    const speechEnd = buffer.duration
    if (speechEnd - speechStart >= 0.15) {
      segments.push({ start: speechStart, end: speechEnd })
    }
  }

  return mergeCloseSegments(segments, 0.25)
}

function mergeCloseSegments(segments: SpeechSegment[], maxGap: number): SpeechSegment[] {
  if (segments.length <= 1) return segments
  const merged: SpeechSegment[] = [segments[0]]

  for (let i = 1; i < segments.length; i++) {
    const prev = merged[merged.length - 1]
    const cur = segments[i]
    if (cur.start - prev.end <= maxGap) {
      prev.end = cur.end
    } else {
      merged.push({ ...cur })
    }
  }
  return merged
}

/** Align word script to VAD speech segments. */
export function alignScriptToVAD(
  script: string,
  segments: SpeechSegment[],
  maxWords: number,
  fallbackDuration: number,
  offset = 0,
): Cue[] {
  const words = script.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []

  if (!segments.length) {
    // Fallback: spread evenly across clip length if no VAD segments detected
    const perWord = Math.max(fallbackDuration, 0.5) / words.length
    const cues: Cue[] = []
    for (let i = 0; i < words.length; i += maxWords) {
      const chunk = words.slice(i, i + maxWords)
      const start = offset + i * perWord
      cues.push({
        id: `cue-${i}`,
        start,
        end: start + chunk.length * perWord,
        words: chunk.map((text, j) => ({
          text,
          start: start + j * perWord,
          end: start + (j + 1) * perWord,
        })),
      })
    }
    return cues
  }

  // Distribute word chunks across detected speech segments proportionally to segment duration
  const totalSpeechDuration = segments.reduce((sum, s) => sum + (s.end - s.start), 0)
  const cues: Cue[] = []
  let wordIndex = 0

  for (let sIdx = 0; sIdx < segments.length && wordIndex < words.length; sIdx++) {
    const seg = segments[sIdx]
    const segDuration = seg.end - seg.start
    const segWordCount = Math.max(
      1,
      Math.round((segDuration / totalSpeechDuration) * words.length),
    )
    const segWords = words.slice(wordIndex, Math.min(words.length, wordIndex + segWordCount))
    wordIndex += segWords.length

    if (!segWords.length) continue

    const perWord = segDuration / segWords.length
    for (let wIdx = 0; wIdx < segWords.length; wIdx += maxWords) {
      const chunk = segWords.slice(wIdx, wIdx + maxWords)
      const start = seg.start + wIdx * perWord
      const end = Math.min(seg.end, start + chunk.length * perWord)

      cues.push({
        id: `cue-${sIdx}-${wIdx}`,
        start: offset + start,
        end: offset + end,
        words: chunk.map((text, j) => ({
          text,
          start: offset + start + j * perWord,
          end: offset + start + (j + 1) * perWord,
        })),
      })
    }
  }

  return cues
}

/* ------------------------------------------------------------------ exporters -- */

export function exportToSrt(cues: Cue[]): string {
  return cues
    .map((cue, idx) => {
      const text = cue.words.map((w) => w.text).join(' ')
      return `${idx + 1}\n${formatSrtTimestamp(cue.start)} --> ${formatSrtTimestamp(
        cue.end,
      )}\n${text}\n`
    })
    .join('\n')
}

export function exportToVtt(cues: Cue[]): string {
  const body = cues
    .map((cue, idx) => {
      const text = cue.words.map((w) => w.text).join(' ')
      return `${idx + 1}\n${formatVttTimestamp(cue.start)} --> ${formatVttTimestamp(
        cue.end,
      )}\n${text}\n`
    })
    .join('\n')
  return `WEBVTT\n\n${body}`
}

export function exportToAss(
  cues: Cue[],
  resX = 1080,
  resY = 1920,
): string {
  const header = `[Script Info]
Title: Remuxe Subtitles
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
PlayResX: ${resX}
PlayResY: ${resY}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,48,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,2,2,2,10,10,10,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`
  const dialogue = cues
    .map((cue) => {
      const text = cue.words.map((w) => w.text).join(' ')
      return `Dialogue: 0,${formatAssTimestamp(cue.start)},${formatAssTimestamp(
        cue.end,
      )},Default,,0,0,0,,${text}`
    })
    .join('\n')

  return `${header}${dialogue}\n`
}

export function downloadSubtitleFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}

/* ------------------------------------------------------------------ helpers -- */

function formatSrtTimestamp(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  const ms = Math.floor((seconds % 1) * 1000)
  return `${pad(h, 2)}:${pad(m, 2)}:${pad(s, 2)},${pad(ms, 3)}`
}

function formatVttTimestamp(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  const ms = Math.floor((seconds % 1) * 1000)
  return `${pad(h, 2)}:${pad(m, 2)}:${pad(s, 2)}.${pad(ms, 3)}`
}

function formatAssTimestamp(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  const cs = Math.floor((seconds % 1) * 100)
  return `${h}:${pad(m, 2)}:${pad(s, 2)}.${pad(cs, 2)}`
}

function pad(num: number, size: number): string {
  let s = String(num)
  while (s.length < size) s = '0' + s
  return s
}
