/**
 * Rewrites the ISO BMFF `ftyp` box of a finished MP4 so the file declares the
 * brand the user picked in the Metadata panel.
 *
 * The box is patched in place and never resized: `stco`/`co64` chunk offsets in
 * a non-fragmented MP4 are absolute, so growing `ftyp` would silently corrupt
 * every sample offset in the file.
 */

export const MP4_BRANDS = [
  { value: 'mp42', label: 'mp42 · MP4 v2', note: 'Most compatible general MP4 brand.' },
  { value: 'mp41', label: 'mp41 · MP4 v1', note: 'Older MP4 brand, very widely accepted.' },
  { value: 'isom', label: 'isom · ISO base', note: 'Generic ISO base media brand.' },
  { value: 'iso6', label: 'iso6 · ISO v6', note: 'Newer ISO base media brand.' },
  { value: 'avc1', label: 'avc1 · AVC', note: 'Declares an AVC-constrained file.' },
  { value: 'qt  ', label: 'qt · QuickTime', note: 'What Apple cameras write for .mov.' },
] as const

export type Mp4Brand = (typeof MP4_BRANDS)[number]['value']

function fourCC(value: string) {
  const padded = `${value}    `.slice(0, 4)
  return [
    padded.charCodeAt(0),
    padded.charCodeAt(1),
    padded.charCodeAt(2),
    padded.charCodeAt(3),
  ]
}

function readFourCC(bytes: Uint8Array, offset: number) {
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3])
}

export type BrandPatchResult = {
  applied: boolean
  majorBrand: string
  compatibleBrands: string[]
}

/**
 * Patches `bytes` in place. Returns what the file now declares so the UI can
 * show the real result rather than the requested one.
 */
export function applyFtypBrand(bytes: Uint8Array, brand: string): BrandPatchResult {
  if (bytes.byteLength < 16) {
    return { applied: false, majorBrand: '', compatibleBrands: [] }
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const size = view.getUint32(0)
  if (readFourCC(bytes, 4) !== 'ftyp' || size < 16 || size > bytes.byteLength) {
    return { applied: false, majorBrand: '', compatibleBrands: [] }
  }

  const code = fourCC(brand)
  bytes[8] = code[0]
  bytes[9] = code[1]
  bytes[10] = code[2]
  bytes[11] = code[3]

  // compatible_brands[] starts after major_brand + minor_version.
  const slots: number[] = []
  for (let offset = 16; offset + 4 <= size; offset += 4) slots.push(offset)

  const present = slots.map((offset) => readFourCC(bytes, offset))
  if (slots.length && !present.includes(brand)) {
    // Overwrite the last slot rather than the first: players key off the
    // earlier, more generic brands such as `isom`.
    const target = slots[slots.length - 1]
    bytes[target] = code[0]
    bytes[target + 1] = code[1]
    bytes[target + 2] = code[2]
    bytes[target + 3] = code[3]
  }

  return {
    applied: true,
    majorBrand: readFourCC(bytes, 8),
    compatibleBrands: slots.map((offset) => readFourCC(bytes, offset)),
  }
}
