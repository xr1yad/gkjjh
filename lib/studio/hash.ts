/**
 * Real Perceptual Image Hash (pHash & dHash) Engine.
 *
 * Measures visual divergence between frames using Discrete Cosine Transform (DCT)
 * frequency reduction and horizontal gradient hashing.
 */

/**
 * Computes a 64-bit dHash (difference hash) for a canvas element or ImageData.
 * Resizes image to 9x8, computes horizontal gradient bits.
 */
export function computeDHash(image: HTMLCanvasElement | ImageData): string {
  const canvas =
    image instanceof HTMLCanvasElement ? image : createTempCanvasFromImageData(image)
  const ctx = get2dContext(canvas)
  const resized = document.createElement('canvas')
  resized.width = 9
  resized.height = 8
  const rCtx = get2dContext(resized)

  rCtx.drawImage(canvas, 0, 0, 9, 8)
  const imgData = rCtx.getImageData(0, 0, 9, 8)
  const data = imgData.data

  let hex = ''
  let currentByte = 0
  let bitCount = 0

  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const idxLeft = (y * 9 + x) * 4
      const idxRight = (y * 9 + (x + 1)) * 4

      const lumLeft = 0.299 * data[idxLeft] + 0.587 * data[idxLeft + 1] + 0.114 * data[idxLeft + 2]
      const lumRight =
        0.299 * data[idxRight] + 0.587 * data[idxRight + 1] + 0.114 * data[idxRight + 2]

      const bit = lumLeft < lumRight ? 1 : 0
      currentByte = (currentByte << 1) | bit
      bitCount++

      if (bitCount === 4) {
        hex += currentByte.toString(16)
        currentByte = 0
        bitCount = 0
      }
    }
  }

  return hex
}

/**
 * Computes a 64-bit pHash (perceptual hash) using a 32x32 2D DCT matrix.
 * Extracts low-frequency 8x8 coefficients and compares against the mean.
 */
export function computePHash(image: HTMLCanvasElement | ImageData): string {
  const canvas =
    image instanceof HTMLCanvasElement ? image : createTempCanvasFromImageData(image)
  const resized = document.createElement('canvas')
  resized.width = 32
  resized.height = 32
  const rCtx = get2dContext(resized)

  rCtx.drawImage(canvas, 0, 0, 32, 32)
  const imgData = rCtx.getImageData(0, 0, 32, 32)
  const data = imgData.data

  // Extract luminance grid (32x32)
  const matrix: number[][] = Array.from({ length: 32 }, () => new Array(32).fill(0))
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const idx = (y * 32 + x) * 4
      matrix[y][x] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]
    }
  }

  // 2D Discrete Cosine Transform (DCT-II) on 32x32 matrix
  const dct = apply2dDCT(matrix, 32)

  // Extract top-left 8x8 coefficients (excluding DC component at [0,0])
  const coeffs: number[] = []
  let sum = 0
  for (let u = 0; u < 8; u++) {
    for (let v = 0; v < 8; v++) {
      if (u === 0 && v === 0) continue
      const val = dct[u][v]
      coeffs.push(val)
      sum += val
    }
  }

  const avg = sum / coeffs.length
  let hex = ''
  let currentByte = 0
  let bitCount = 0

  for (let i = 0; i < coeffs.length; i++) {
    const bit = coeffs[i] > avg ? 1 : 0
    currentByte = (currentByte << 1) | bit
    bitCount++

    if (bitCount === 4) {
      hex += currentByte.toString(16)
      currentByte = 0
      bitCount = 0
    }
  }

  return hex
}

/** Calculates the Hamming distance (number of differing bits) between two hex hash strings. */
export function hammingDistance(hash1: string, hash2: string): number {
  if (hash1.length !== hash2.length) return 64
  let dist = 0
  for (let i = 0; i < hash1.length; i++) {
    const val1 = parseInt(hash1[i], 16)
    const val2 = parseInt(hash2[i], 16)
    let xor = val1 ^ val2
    while (xor > 0) {
      dist += xor & 1
      xor >>= 1
    }
  }
  return dist
}

/** Returns normalized divergence score (0.0 to 1.0) based on Hamming distance. */
export function hashDivergenceScore(hash1: string, hash2: string): number {
  const dist = hammingDistance(hash1, hash2)
  return Math.min(1.0, Math.max(0.0, dist / 64))
}

/* ------------------------------------------------------------------ internal -- */

function get2dContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Failed to get 2D rendering context')
  return ctx
}

function createTempCanvasFromImageData(imageData: ImageData): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = imageData.width
  canvas.height = imageData.height
  const ctx = get2dContext(canvas)
  ctx.putImageData(imageData, 0, 0)
  return canvas
}

function apply2dDCT(matrix: number[][], N: number): number[][] {
  const dct: number[][] = Array.from({ length: N }, () => new Array(N).fill(0))
  const factor = Math.PI / (2 * N)

  for (let u = 0; u < N; u++) {
    const cu = u === 0 ? 1 / Math.sqrt(2) : 1
    for (let v = 0; v < N; v++) {
      const cv = v === 0 ? 1 / Math.sqrt(2) : 1
      let sum = 0

      for (let x = 0; x < N; x++) {
        for (let y = 0; y < N; y++) {
          sum +=
            matrix[x][y] *
            Math.cos((2 * x + 1) * u * factor) *
            Math.cos((2 * y + 1) * v * factor)
        }
      }
      dct[u][v] = 0.25 * cu * cv * sum
    }
  }
  return dct
}
