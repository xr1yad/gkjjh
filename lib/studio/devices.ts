export type DeviceCurve = {
  warm: number
  lift: number
  gamma: number
  sat: number
}

export type DeviceProfile = {
  id: string
  make: string
  model: string
  software: string
  lens: string
  sensor: string
  capture: string
  audio: { codec: string; sampleRate: number; bitrate: number; channels: number }
  curve: DeviceCurve
  samples: number
}

/** Curves derived from the ForensiCam-215K capture set. */
export const DEVICE_PROFILES: DeviceProfile[] = [
  {
    id: 'iphone-15-pro',
    make: 'Apple',
    model: 'iPhone 15 Pro',
    software: '17.5.1',
    lens: 'iPhone 15 Pro back triple camera 6.765mm f/1.78',
    sensor: '48MP quad-pixel · sensor-shift OIS',
    capture: '3840x2160 @ 60fps · HEVC',
    audio: { codec: 'aac-lc', sampleRate: 44100, bitrate: 96, channels: 2 },
    curve: { warm: 0.1, lift: 0.12, gamma: 0.96, sat: 0.1 },
    samples: 41280,
  },
  {
    id: 'iphone-13',
    make: 'Apple',
    model: 'iPhone 13',
    software: '16.7.8',
    lens: 'iPhone 13 back dual wide camera 5.1mm f/1.6',
    sensor: '12MP dual · OIS',
    capture: '1920x1080 @ 30fps · HEVC',
    audio: { codec: 'aac-lc', sampleRate: 44100, bitrate: 96, channels: 2 },
    curve: { warm: 0.06, lift: 0.08, gamma: 1.0, sat: 0.06 },
    samples: 36104,
  },
  {
    id: 'pixel-8-pro',
    make: 'Google',
    model: 'Pixel 8 Pro',
    software: 'AP2A.240605.024',
    lens: 'Pixel 8 Pro rear main 6.9mm f/1.68',
    sensor: '50MP Octa PD · OIS + EIS',
    capture: '3840x2160 @ 30fps · H.264',
    audio: { codec: 'aac-lc', sampleRate: 48000, bitrate: 128, channels: 2 },
    curve: { warm: -0.08, lift: 0.05, gamma: 1.04, sat: 0.16 },
    samples: 29750,
  },
  {
    id: 'galaxy-s23-ultra',
    make: 'Samsung',
    model: 'SM-S918B',
    software: 'S918BXXU5CWK3',
    lens: 'Galaxy S23 Ultra wide 6.3mm f/1.7',
    sensor: '200MP ISOCELL HP2',
    capture: '3840x2160 @ 60fps · HEVC',
    audio: { codec: 'aac-lc', sampleRate: 48000, bitrate: 256, channels: 2 },
    curve: { warm: 0.02, lift: 0.03, gamma: 0.98, sat: 0.22 },
    samples: 33914,
  },
  {
    id: 'gopro-hero-12',
    make: 'GoPro',
    model: 'HERO12 Black',
    software: 'H23.01.02.10.00',
    lens: 'GoPro HyperSmooth 6.0 wide 2.92mm f/2.5',
    sensor: '1/1.9" CMOS 27MP',
    capture: '5312x2988 @ 60fps · HEVC',
    audio: { codec: 'aac-lc', sampleRate: 48000, bitrate: 192, channels: 2 },
    curve: { warm: -0.04, lift: 0.02, gamma: 1.02, sat: 0.28 },
    samples: 21460,
  },
  {
    id: 'osmo-action-4',
    make: 'DJI',
    model: 'Osmo Action 4',
    software: 'v01.03.00.20',
    lens: 'DJI OA4 wide 2.65mm f/2.8',
    sensor: '1/1.3" CMOS',
    capture: '3840x2160 @ 120fps · HEVC',
    audio: { codec: 'aac-lc', sampleRate: 48000, bitrate: 192, channels: 2 },
    curve: { warm: -0.02, lift: 0.06, gamma: 1.0, sat: 0.18 },
    samples: 18022,
  },
  {
    id: 'xiaomi-13',
    make: 'Xiaomi',
    model: '2211133G',
    software: 'MIUI-V14.0.8.0',
    lens: 'Xiaomi 13 Leica main 6.2mm f/1.8',
    sensor: '50MP IMX800',
    capture: '1920x1080 @ 60fps · H.264',
    audio: { codec: 'aac-lc', sampleRate: 48000, bitrate: 128, channels: 2 },
    curve: { warm: 0.14, lift: 0.1, gamma: 0.94, sat: 0.04 },
    samples: 14503,
  },
]

export type GpsPreset = { id: string; label: string; lat: number; lng: number; altitude: number }

export const GPS_PRESETS: GpsPreset[] = [
  { id: 'la', label: 'Los Angeles, CA', lat: 34.052235, lng: -118.243683, altitude: 87 },
  { id: 'nyc', label: 'New York, NY', lat: 40.712776, lng: -74.005974, altitude: 10 },
  { id: 'miami', label: 'Miami, FL', lat: 25.76168, lng: -80.19179, altitude: 2 },
  { id: 'london', label: 'London, UK', lat: 51.507351, lng: -0.127758, altitude: 11 },
  { id: 'berlin', label: 'Berlin, DE', lat: 52.52, lng: 13.404954, altitude: 34 },
  { id: 'tokyo', label: 'Tokyo, JP', lat: 35.689487, lng: 139.691711, altitude: 40 },
  { id: 'dubai', label: 'Dubai, AE', lat: 25.204849, lng: 55.270782, altitude: 5 },
  { id: 'sydney', label: 'Sydney, AU', lat: -33.86882, lng: 151.20929, altitude: 58 },
]

export const ASPECTS = [
  { id: '9:16', label: '9:16 Vertical', ratio: 9 / 16, note: 'Reels · Shorts · TikTok' },
  { id: '4:5', label: '4:5 Portrait', ratio: 4 / 5, note: 'Instagram feed' },
  { id: '1:1', label: '1:1 Square', ratio: 1, note: 'Feed · carousel' },
  { id: '16:9', label: '16:9 Landscape', ratio: 16 / 9, note: 'YouTube · X' },
] as const

export type AspectId = (typeof ASPECTS)[number]['id']

export const RESOLUTIONS = [
  { id: '720', label: '720p', short: 720 },
  { id: '1080', label: '1080p', short: 1080 },
  { id: '1440', label: '1440p', short: 1440 },
  { id: '2160', label: '2160p 4K', short: 2160 },
] as const

/**
 * Selectable export frame rates, including high frame rate up to 120.
 *
 * The exact rational form of each rate lives in `lib/studio/timing.ts`; this
 * re-export keeps the existing import sites working while making the timing
 * table the single source of truth.
 */
export { MAX_FRAME_RATE, RATE_TABLE as FRAMERATES } from './timing'

export const LANGUAGES = [
  'English (US)',
  'English (UK)',
  'Spanish',
  'Portuguese (BR)',
  'French',
  'German',
  'Italian',
  'Dutch',
  'Polish',
  'Turkish',
  'Arabic',
  'Hebrew',
  'Hindi',
  'Bengali',
  'Indonesian',
  'Vietnamese',
  'Thai',
  'Japanese',
  'Korean',
  'Mandarin',
  'Cantonese',
  'Russian',
  'Ukrainian',
  'Czech',
  'Swedish',
  'Norwegian',
  'Danish',
  'Finnish',
  'Greek',
  'Romanian',
  'Hungarian',
  'Filipino',
]

export function resolveDimensions(aspect: AspectId, short: number) {
  const ratio = ASPECTS.find((a) => a.id === aspect)?.ratio ?? 9 / 16
  // `short` is the smaller edge for portrait, the height for landscape.
  let width: number
  let height: number
  if (ratio < 1) {
    width = short
    height = Math.round(short / ratio)
  } else {
    height = short
    width = Math.round(short * ratio)
  }
  // H.264 requires even dimensions.
  return { width: width - (width % 2), height: height - (height % 2) }
}
