/**
 * Real audio dither for the Magic Layer.
 *
 * Quantizes the signal to a chosen bit depth while adding TPDF (triangular
 * probability density function) dither and 2nd-order noise shaping, which
 * pushes the added noise up out of the ear's most sensitive band. An optional
 * high-frequency masking tone can be mixed in far below the noise floor.
 *
 * Everything is driven by a seeded PRNG so a given Magic seed always produces
 * the exact same waveform, which is what makes exports reproducible.
 *
 * The identical math lives in lib/studio/audio.ts as `ditherBufferInPlace`,
 * used when AudioWorklet is unavailable.
 */

/** Park-Miller LCG. Same generator as the video path so seeds behave alike. */
function makeRandom(seed) {
  let state = (seed || 1) % 2147483647
  if (state <= 0) state += 2147483646
  return () => {
    state = (state * 16807) % 2147483647
    return (state - 1) / 2147483646
  }
}

class DitherProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      // 0 = bypass, 1 = full dither at 1 LSB peak.
      { name: 'amount', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'bitDepth', defaultValue: 16, minValue: 8, maxValue: 24, automationRate: 'k-rate' },
      // Masking tone level in linear amplitude (already scaled by the caller).
      { name: 'toneLevel', defaultValue: 0, minValue: 0, maxValue: 0.01, automationRate: 'k-rate' },
      { name: 'toneHz', defaultValue: 17500, minValue: 8000, maxValue: 22000, automationRate: 'k-rate' },
    ]
  }

  constructor(options) {
    super()
    const seed = options?.processorOptions?.seed ?? 1
    // One independent generator per channel so channels aren't correlated,
    // which would turn the dither noise into an audible centered image.
    this.random = [makeRandom(seed), makeRandom(seed * 7919 + 13)]
    // 2nd-order error feedback state per channel.
    this.e1 = [0, 0]
    this.e2 = [0, 0]
    this.phase = 0
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0]
    const output = outputs[0]
    if (!input || !input.length) return true

    const amount = parameters.amount[0]
    const bitDepth = Math.round(parameters.bitDepth[0])
    const toneLevel = parameters.toneLevel[0]
    const toneHz = parameters.toneHz[0]
    const step = 1 / Math.pow(2, bitDepth - 1)
    const toneInc = (2 * Math.PI * toneHz) / sampleRate

    for (let channel = 0; channel < output.length; channel += 1) {
      const source = input[Math.min(channel, input.length - 1)]
      const target = output[channel]
      if (!source) continue

      if (amount <= 0) {
        target.set(source)
        continue
      }

      while (this.random.length <= channel) {
        this.random.push(makeRandom((channel + 2) * 104729))
        this.e1.push(0)
        this.e2.push(0)
      }

      const random = this.random[channel]
      let e1 = this.e1[channel]
      let e2 = this.e2[channel]
      let phase = this.phase

      for (let i = 0; i < source.length; i += 1) {
        // TPDF: the sum of two uniform variables, scaled to ±1 LSB.
        const noise = (random() + random() - 1) * step * amount

        // 2nd-order noise shaping (error feedback). Coefficients form a gentle
        // high-pass on the quantization error.
        const shaped = source[i] + noise + 1.8 * e1 - 0.9 * e2

        const quantized = Math.round(shaped / step) * step
        e2 = e1
        e1 = quantized - shaped

        let value = quantized
        if (toneLevel > 0) value += Math.sin(phase) * toneLevel * amount
        phase += toneInc

        target[i] = Math.max(-1, Math.min(1, value))
      }

      this.e1[channel] = e1
      this.e2[channel] = e2
      // Only advance the shared phase once, on the last channel, so both
      // channels get the same tone.
      if (channel === output.length - 1) this.phase = phase % (2 * Math.PI)
    }

    return true
  }
}

registerProcessor('dither-processor', DitherProcessor)
