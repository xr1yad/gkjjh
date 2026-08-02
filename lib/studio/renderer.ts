import { EFFECTS } from './effects'

const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

function effectUniformDecls() {
  const lines: string[] = []
  for (const e of EFFECTS) {
    lines.push(`uniform float u_${e.key}_on;`)
    for (const p of e.params) lines.push(`uniform float u_${e.key}_${p.key};`)
  }
  return lines.join('\n')
}

const FRAG = `
precision highp float;

varying vec2 v_uv;

uniform sampler2D u_tex;
uniform float u_hasTex;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_uvScale;
uniform vec2 u_uvOffset;
/* Video/canvas sources upload top-row-first, so the lookup is flipped here
   instead of via UNPACK_FLIP_Y_WEBGL, which forces a slow CPU-side copy. */
uniform float u_flipY;

uniform float u_magic_on;
uniform float u_magic_strength;
uniform float u_magic_dct;
uniform float u_magic_jitter;
uniform float u_magic_dither;
uniform float u_magic_seed;

uniform float u_real_on;
uniform float u_real_strength;
uniform float u_real_warm;
uniform float u_real_lift;
uniform float u_real_gamma;
uniform float u_real_sat;

${effectUniformDecls()}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

vec3 barColor(float i) {
  if (i < 0.5) return vec3(0.78);
  if (i < 1.5) return vec3(0.78, 0.78, 0.0);
  if (i < 2.5) return vec3(0.0, 0.72, 0.78);
  if (i < 3.5) return vec3(0.0, 0.70, 0.20);
  if (i < 4.5) return vec3(0.62, 0.0, 0.62);
  if (i < 5.5) return vec3(0.78, 0.10, 0.10);
  return vec3(0.08, 0.12, 0.62);
}

vec3 testPattern(vec2 uv) {
  vec3 col;
  if (uv.y > 0.30) {
    col = barColor(floor(uv.x * 7.0));
  } else if (uv.y > 0.20) {
    col = vec3(uv.x);
  } else {
    float g = 0.5 + 0.5 * sin(uv.x * 12.56637 + u_time * 1.4);
    col = mix(vec3(0.04, 0.05, 0.06), vec3(0.42, 0.82, 0.28), g * 0.85);
  }
  float sweep = smoothstep(0.035, 0.0, abs(fract(uv.x - u_time * 0.11) - 0.5));
  col += sweep * 0.22;
  float cx = smoothstep(0.0022, 0.0, abs(uv.x - 0.5));
  float cy = smoothstep(0.0022, 0.0, abs(uv.y - 0.5));
  col = mix(col, vec3(0.95), max(cx, cy) * 0.55);
  return col;
}

vec3 source(vec2 uv) {
  if (u_hasTex > 0.5) {
    vec2 t = uv * u_uvScale + u_uvOffset;
    t = clamp(t, vec2(0.0), vec2(1.0));
    /* The cover-fit window is vertically centred, so mirroring t.y samples the
       identical crop region - it only reverses the sampling direction. */
    if (u_flipY > 0.5) t.y = 1.0 - t.y;
    return texture2D(u_tex, t).rgb;
  }
  return testPattern(uv);
}

vec3 sampleRGB(vec2 uv) {
  if (u_chromatic_on > 0.5) {
    vec2 c = uv - 0.5;
    float r = pow(clamp(length(c) * 2.0, 0.0, 1.0), u_chromatic_falloff);
    vec2 d = c * r * u_chromatic_amount * 0.045;
    return vec3(source(uv + d).r, source(uv).g, source(uv - d).b);
  }
  if (u_rgb_split_on > 0.5) {
    float rad = radians(u_rgb_split_angle);
    vec2 dir = vec2(cos(rad), sin(rad)) * u_rgb_split_amount * 0.015;
    return vec3(source(uv + dir).r, source(uv).g, source(uv - dir).b);
  }
  return source(uv);
}

void main() {
  vec2 uv = v_uv;
  vec2 px = 1.0 / max(u_res, vec2(1.0));

  /* --- M2 Real Geometric Sub-Pixel Jitter --- */
  if (u_magic_on > 0.5 && u_magic_jitter > 0.001) {
    vec2 j = vec2(
      hash(uv * 137.1 + vec2(u_magic_seed, u_time)) - 0.5,
      hash(uv * 269.3 + vec2(u_time, u_magic_seed)) - 0.5
    );
    uv += j * px * u_magic_jitter * u_magic_strength * 2.5;
  }

  /* --- Transform Effects --- */
  if (u_zoom_on > 0.5) {
    vec2 c = uv - 0.5;
    float a = radians(u_zoom_rotate);
    float s = sin(a);
    float co = cos(a);
    c = vec2(c.x * co - c.y * s, c.x * s + c.y * co);
    uv = c / max(u_zoom_scale, 0.001) + 0.5;
  }

  if (u_prism_on > 0.5) {
    vec2 p = uv - 0.5;
    float r = length(p);
    float a = atan(p.y, p.x);
    float sides = max(u_prism_segments, 3.0);
    float tau = 6.2831853;
    a = mod(a, tau / sides);
    a = abs(a - tau / sides * 0.5);
    uv = mix(uv, 0.5 + r * vec2(cos(a), sin(a)), u_prism_amount * 0.7);
  }

  if (u_ripple_on > 0.5) {
    vec2 c = uv - 0.5;
    float d = length(c);
    float w = sin(d * u_ripple_frequency - u_time * 4.0) * u_ripple_amount * 0.02;
    uv += (c / max(d, 0.001)) * w;
  }

  if (u_crt_on > 0.5) {
    vec2 cc = uv - 0.5;
    float r2 = dot(cc, cc);
    uv = 0.5 + cc * (1.0 + u_crt_curvature * r2);
  }

  if (u_lens_on > 0.5) {
    vec2 c = uv - 0.5;
    float r2 = dot(c, c);
    uv = 0.5 + c * (1.0 + u_lens_amount * r2 * 1.8);
  }

  if (u_vhs_on > 0.5) {
    float w = sin(uv.y * u_vhs_frequency + u_time * 6.0) * 0.005 * u_vhs_amount;
    w += (vnoise(vec2(uv.y * 120.0, u_time * 3.0)) - 0.5) * 0.010 * u_vhs_amount;
    uv.x += w;
  }

  if (u_glitch_on > 0.5) {
    float band = floor(uv.y * 24.0);
    float r = hash(vec2(band, floor(u_time * u_glitch_speed * 6.0)));
    if (r > 1.0 - u_glitch_amount * 0.45) {
      uv.x += (r - 0.5) * 0.14 * u_glitch_amount;
    }
  }

  if (u_glitch_wave_on > 0.5) {
    float tear = sin(uv.y * 10.0 + u_time * u_glitch_wave_speed * 8.0);
    if (tear > 0.7) {
      uv.x += sin(uv.y * 100.0) * u_glitch_wave_amount * 0.05;
    }
  }

  if (u_pixelate_on > 0.5) {
    vec2 blocks = max(u_res / max(u_pixelate_size, 1.0), vec2(2.0));
    uv = (floor(uv * blocks) + 0.5) / blocks;
  }

  /* --- Base RGB Sampling --- */
  vec3 col = sampleRGB(uv);

  /* --- Blur & Focus Effects --- */
  if (u_tilt_shift_on > 0.5) {
    float dist = abs(uv.y - u_tilt_shift_position);
    float blurFactor = smoothstep(u_tilt_shift_width * 0.5, u_tilt_shift_width * 1.5, dist);
    if (blurFactor > 0.01) {
      vec3 bCol = vec3(0.0);
      vec2 bPx = px * u_tilt_shift_amount * 6.0 * blurFactor;
      for (int i = -2; i <= 2; i++) {
        bCol += sampleRGB(uv + vec2(0.0, float(i)) * bPx);
      }
      col = mix(col, bCol / 5.0, blurFactor);
    }
  }

  if (u_radial_blur_on > 0.5) {
    vec2 dir = (uv - 0.5);
    vec3 bCol = vec3(0.0);
    float samples = max(u_radial_blur_samples, 4.0);
    float stepSize = u_radial_blur_amount * 0.04 / samples;
    for (float i = 0.0; i < 16.0; i += 1.0) {
      if (i >= samples) break;
      bCol += sampleRGB(uv - dir * i * stepSize);
    }
    col = bCol / samples;
  }

  if (u_directional_blur_on > 0.5) {
    float rad = radians(u_directional_blur_angle);
    vec2 dir = vec2(cos(rad), sin(rad)) * px * u_directional_blur_amount * 12.0;
    vec3 bCol = vec3(0.0);
    for (int i = -3; i <= 3; i++) {
      bCol += sampleRGB(uv + float(i) * dir);
    }
    col = bCol / 7.0;
  }

  if (u_vignette_blur_on > 0.5) {
    float d = length(uv - 0.5);
    float factor = smoothstep(u_vignette_blur_radius, 0.95, d);
    if (factor > 0.01) {
      vec3 bCol = vec3(0.0);
      vec2 bPx = px * u_vignette_blur_amount * 8.0 * factor;
      for (int i = -1; i <= 1; i++) {
        for (int j = -1; j <= 1; j++) {
          bCol += sampleRGB(uv + vec2(float(i), float(j)) * bPx);
        }
      }
      col = mix(col, bCol / 9.0, factor);
    }
  }

  if (u_sharpen_on > 0.5) {
    vec3 sum = sampleRGB(uv + vec2(px.x, 0.0)) + sampleRGB(uv - vec2(px.x, 0.0)) +
               sampleRGB(uv + vec2(0.0, px.y)) + sampleRGB(uv - vec2(0.0, px.y));
    col += (col - sum * 0.25) * u_sharpen_amount;
  }

  if (u_bloom_on > 0.5) {
    vec2 bpx = px * u_bloom_radius * 2.0;
    vec3 b = vec3(0.0);
    for (int i = -1; i <= 1; i++) {
      for (int j = -1; j <= 1; j++) {
        vec3 s = sampleRGB(uv + vec2(float(i), float(j)) * bpx);
        b += max(s - u_bloom_threshold, vec3(0.0));
      }
    }
    col += (b / 9.0) * u_bloom_amount * 2.4;
  }

  if (u_flare_on > 0.5) {
    vec3 bright = max(col - u_flare_threshold, vec3(0.0));
    vec3 streak = vec3(0.0);
    float len = u_flare_length * 4.0;
    for (int i = -4; i <= 4; i++) {
      if (i == 0) continue;
      streak += max(sampleRGB(uv + vec2(float(i) * len * px.x, 0.0)) - u_flare_threshold, vec3(0.0));
    }
    col += (bright + streak * 0.3) * vec3(0.3, 0.6, 1.0) * u_flare_amount * 2.0;
  }

  if (u_halation_on > 0.5) {
    vec3 h = vec3(0.0);
    for (int i = 0; i < 6; i++) {
      float a = float(i) * 1.0471976;
      h += max(sampleRGB(uv + vec2(cos(a), sin(a)) * px * 7.0) - 0.58, vec3(0.0));
    }
    h /= 6.0;
    float lum = h.r * 0.5 + h.g * 0.35 + h.b * 0.15;
    col += vec3(1.0, 0.36, 0.14) * lum * u_halation_amount * 2.6;
  }

  /* --- Color Processing --- */
  if (u_real_on > 0.5) {
    vec3 g = pow(max(col, vec3(0.0)), vec3(max(u_real_gamma, 0.05)));
    g += vec3(u_real_lift * 0.04, u_real_lift * 0.04, u_real_lift * 0.052);
    g += vec3(u_real_warm * 0.05, u_real_warm * 0.012, -u_real_warm * 0.046);
    float l = dot(g, vec3(0.2126, 0.7152, 0.0722));
    g = mix(vec3(l), g, 1.0 + u_real_sat);
    col = mix(col, g, u_real_strength);
  }

  if (u_grade_on > 0.5) {
    col *= pow(2.0, u_grade_exposure);
    col = (col - 0.5) * (1.0 + u_grade_contrast) + 0.5;
    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(l), col, 1.0 + u_grade_saturation);
    col += vec3(u_grade_temperature * 0.06, 0.0, -u_grade_temperature * 0.06);
  }

  if (u_thermal_on > 0.5) {
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    float h = fract(l * 0.85 + u_thermal_hue_shift);
    vec3 therm = clamp(vec3(abs(h * 6.0 - 3.0) - 1.0, 2.0 - abs(h * 6.0 - 2.0), 2.0 - abs(h * 6.0 - 4.0)), 0.0, 1.0);
    col = mix(col, therm, u_thermal_amount);
  }

  if (u_duotone_on > 0.5) {
    float l = pow(dot(col, vec3(0.299, 0.587, 0.114)), u_duotone_contrast);
    vec3 shadowCol = vec3(0.05, 0.1, 0.25);
    vec3 highlightCol = vec3(0.95, 0.85, 0.6);
    vec3 duo = mix(shadowCol, highlightCol, l);
    col = mix(col, duo, u_duotone_amount);
  }

  if (u_solarize_on > 0.5) {
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    if (l > u_solarize_threshold) {
      col = mix(col, 1.0 - col, u_solarize_amount);
    }
  }

  /* --- Texture & Pattern Overlay --- */
  if (u_sobel_on > 0.5) {
    vec3 gx = sampleRGB(uv + vec2(-px.x, -px.y)) + 2.0 * sampleRGB(uv + vec2(-px.x, 0.0)) + sampleRGB(uv + vec2(-px.x, px.y)) -
              (sampleRGB(uv + vec2(px.x, -px.y)) + 2.0 * sampleRGB(uv + vec2(px.x, 0.0)) + sampleRGB(uv + vec2(px.x, px.y)));
    vec3 gy = sampleRGB(uv + vec2(-px.x, -px.y)) + 2.0 * sampleRGB(uv + vec2(0.0, -px.y)) + sampleRGB(uv + vec2(px.x, -px.y)) -
              (sampleRGB(uv + vec2(-px.x, px.y)) + 2.0 * sampleRGB(uv + vec2(0.0, px.y)) + sampleRGB(uv + vec2(px.x, px.y)));
    float edge = length(gx + gy);
    if (edge > u_sobel_threshold) {
      col = mix(col, vec3(edge * 1.5), u_sobel_amount);
    }
  }

  if (u_dither_bayer_on > 0.5) {
    vec2 bPos = mod(floor(v_uv * u_res / max(u_dither_bayer_scale, 1.0)), 4.0);
    float bayer[16];
    bayer[0] = 0.0/16.0; bayer[1] = 8.0/16.0; bayer[2] = 2.0/16.0; bayer[3] = 10.0/16.0;
    bayer[4] = 12.0/16.0; bayer[5] = 4.0/16.0; bayer[6] = 14.0/16.0; bayer[7] = 6.0/16.0;
    bayer[8] = 3.0/16.0; bayer[9] = 11.0/16.0; bayer[10] = 1.0/16.0; bayer[11] = 9.0/16.0;
    bayer[12] = 15.0/16.0; bayer[13] = 7.0/16.0; bayer[14] = 13.0/16.0; bayer[15] = 5.0/16.0;
    int idx = int(bPos.y) * 4 + int(bPos.x);
    float threshold = 0.0;
    for (int k = 0; k < 16; k++) {
      if (k == idx) threshold = bayer[k];
    }
    vec3 dithered = step(vec3(threshold), col);
    col = mix(col, dithered, u_dither_bayer_amount);
  }

  if (u_halftone_on > 0.5) {
    vec2 st = v_uv * u_halftone_frequency;
    vec2 nearest = floor(st) + 0.5;
    float dist = length(st - nearest);
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    float dotRad = sqrt(clamp(l, 0.0, 1.0)) * 0.5;
    vec3 ht = vec3(smoothstep(dotRad, dotRad - 0.05, dist));
    col = mix(col, ht, u_halftone_amount);
  }

  if (u_film_burn_on > 0.5) {
    float n = vnoise(vec2(v_uv.y * 3.0, u_time * u_film_burn_speed));
    float leak = smoothstep(0.4, 0.9, n) * smoothstep(0.8, 0.0, abs(v_uv.x - 0.9));
    col += vec3(1.0, 0.45, 0.1) * leak * u_film_burn_amount * 2.0;
  }

  if (u_posterize_on > 0.5) {
    float lv = max(u_posterize_levels, 2.0);
    col = floor(clamp(col, 0.0, 1.0) * lv) / (lv - 1.0);
  }

  if (u_particles_on > 0.5) {
    float acc = 0.0;
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      vec2 p = v_uv * vec2(u_res.x / max(u_res.y, 1.0), 1.0) * (7.0 + fi * 5.0);
      p.y -= u_time * u_particles_speed * (0.3 + fi * 0.16);
      p.x += sin(u_time * 0.4 + fi) * 0.5;
      vec2 g = fract(p) - 0.5;
      float h = hash(floor(p) + fi * 13.0);
      float sz = 0.05 + h * 0.10;
      acc += smoothstep(sz, 0.0, length(g)) * step(1.0 - u_particles_amount * 0.55, h);
    }
    col += vec3(0.92, 0.96, 1.0) * acc * u_particles_amount * 0.9;
  }

  if (u_scanlines_on > 0.5) {
    float s = 0.5 + 0.5 * sin(v_uv.y * u_scanlines_density * 3.14159265);
    col *= 1.0 - u_scanlines_amount * 0.6 * s;
  }

  /* --- M2 Real 8x8 DCT Frequency Perturbation --- */
  if (u_magic_on > 0.5 && u_magic_dct > 0.001) {
    vec2 blk = floor(v_uv * u_res / 8.0);
    float d1 = (hash(blk + u_magic_seed) - 0.5) * 0.025 * u_magic_dct * u_magic_strength;
    float d2 = (hash(blk * 1.7 + floor(u_time * 30.0)) - 0.5) * 0.014 * u_magic_dither;
    col += vec3(d1) + vec3(d2 * 0.9, d2, d2 * 1.1);
  } else if (u_magic_on > 0.5) {
    vec2 blk = floor(v_uv * u_res / 8.0);
    float d2 = (hash(blk * 1.7 + floor(u_time * 30.0)) - 0.5) * 0.014 * u_magic_dither;
    col += vec3(d2 * 0.9, d2, d2 * 1.1);
  }

  if (u_grain_on > 0.5) {
    float n = hash(floor(v_uv * u_res / max(u_grain_size, 0.5)) + fract(u_time) * 97.0) - 0.5;
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float w = 1.0 - abs(lum * 2.0 - 1.0);
    col += n * u_grain_amount * 0.38 * (0.35 + w);
  }

  if (u_vignette_on > 0.5) {
    float d = length(v_uv - 0.5) * 1.41421;
    float v = 1.0 - smoothstep(1.0 - u_vignette_softness, 1.0, d);
    col *= mix(1.0, v, u_vignette_amount);
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)
  if (!sh) throw new Error('Unable to create shader')
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh)
    gl.deleteShader(sh)
    throw new Error(`Shader compile failed: ${log}`)
  }
  return sh
}

export type UniformValues = Record<string, number>

/**
 * Anything the GPU can take directly as a texture. `VideoFrame` is what the
 * WebCodecs decode path in the encoder produces, and uploading it without an
 * intermediate canvas is what keeps 4K export off the CPU.
 */
export type FrameSource =
  | HTMLVideoElement
  | HTMLCanvasElement
  | HTMLImageElement
  | ImageBitmap
  | OffscreenCanvas
  | VideoFrame

/** Natural pixel size of a frame source, used for cover-fit and allocation. */
function sourceSize(source: FrameSource): { width: number; height: number } {
  if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight }
  }
  if (typeof VideoFrame !== 'undefined' && source instanceof VideoFrame) {
    // displayWidth accounts for a non-square pixel aspect ratio.
    return { width: source.displayWidth, height: source.displayHeight }
  }
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    return { width: source.naturalWidth, height: source.naturalHeight }
  }
  const sized = source as { width: number; height: number }
  return { width: sized.width, height: sized.height }
}

export class PreviewRenderer {
  private gl: WebGLRenderingContext
  private program: WebGLProgram
  private texture: WebGLTexture
  private locations = new Map<string, WebGLUniformLocation | null>()
  private hasFrame = false
  /** Dimensions the texture is currently allocated at, 0 until first upload. */
  private texWidth = 0
  private texHeight = 0
  /** Natural size of the most recent frame, for cover-fit. */
  private frameWidth = 0
  private frameHeight = 0
  /** Rolling count of successful uploads, used by the preview HUD. */
  private uploads = 0

  constructor(private canvas: HTMLCanvasElement) {
    const gl = (canvas.getContext('webgl2', {
      antialias: false,
      premultipliedAlpha: false,
    }) || canvas.getContext('webgl', { antialias: false })) as WebGLRenderingContext | null
    if (!gl) throw new Error('WebGL is not available in this browser')
    this.gl = gl

    const program = gl.createProgram()
    if (!program) throw new Error('Unable to create program')
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT))
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Program link failed: ${gl.getProgramInfoLog(program)}`)
    }
    this.program = program
    gl.useProgram(program)

    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    )
    const loc = gl.getAttribLocation(program, 'a_pos')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)

    const texture = gl.createTexture()
    if (!texture) throw new Error('Unable to create texture')
    this.texture = texture
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    // UNPACK_FLIP_Y_WEBGL is deliberately left off. Setting it forces browsers
    // off the zero-copy video-to-texture path and into a per-row CPU flip,
    // which alone can halve throughput at 4K. The shader flips the lookup via
    // u_flipY instead, which is free.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0)
  }

  private uniform(name: string) {
    if (!this.locations.has(name)) {
      this.locations.set(name, this.gl.getUniformLocation(this.program, name))
    }
    return this.locations.get(name) ?? null
  }

  /**
   * Sizes the drawing buffer. Pass `exact` to bypass devicePixelRatio scaling,
   * which the encoder needs so the buffer matches the output resolution 1:1.
   */
  resize(width: number, height: number, exact = false) {
    const dpr = exact
      ? 1
      : Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, 2)
    const w = Math.max(2, Math.round(width * dpr))
    const h = Math.max(2, Math.round(height * dpr))
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w
      this.canvas.height = h
    }
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height)
  }

  /**
   * Uploads one frame to the GPU.
   *
   * Only call this when a genuinely new frame exists. The previous
   * implementation ran on every animation frame, which meant a 4K source
   * re-uploaded ~33 MB and reallocated the texture 60 times a second even when
   * the video had produced no new frame - the main reason 4K60 playback
   * collapsed to ~12 fps.
   *
   * The texture is allocated once per size with `texImage2D`, then updated
   * in place with `texSubImage2D`, which lets the driver reuse the existing
   * allocation instead of churning GPU memory every frame.
   *
   * @returns true if the frame reached the GPU.
   */
  uploadFrame(source: FrameSource): boolean {
    const gl = this.gl
    const { width, height } = sourceSize(source)
    if (!width || !height) return false

    // A video element that has not buffered a frame yet would upload garbage.
    if (
      typeof HTMLVideoElement !== 'undefined' &&
      source instanceof HTMLVideoElement &&
      source.readyState < 2
    ) {
      return false
    }

    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    try {
      if (width !== this.texWidth || height !== this.texHeight) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource)
        this.texWidth = width
        this.texHeight = height
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource)
      }
      this.frameWidth = width
      this.frameHeight = height
      this.hasFrame = true
      this.uploads += 1
      return true
    } catch {
      // A frame can be transiently untexturable (tainted, closed, or mid-resize).
      // Keep the last good frame rather than flashing the test pattern.
      return false
    }
  }

  /** Natural size of the last uploaded frame, or null if none. */
  get frameSize(): { width: number; height: number } | null {
    if (!this.hasFrame) return null
    return { width: this.frameWidth, height: this.frameHeight }
  }

  /** Total successful uploads since construction. */
  get uploadCount() {
    return this.uploads
  }

  clearFrame() {
    this.hasFrame = false
  }

  draw(opts: { time: number; uniforms: UniformValues; cover: [number, number, number, number] }) {
    const gl = this.gl
    gl.useProgram(this.program)
    gl.uniform1f(this.uniform('u_time'), opts.time)
    gl.uniform1f(this.uniform('u_hasTex'), this.hasFrame ? 1 : 0)
    gl.uniform1f(this.uniform('u_flipY'), 1)
    gl.uniform2f(this.uniform('u_res'), this.canvas.width, this.canvas.height)
    gl.uniform2f(this.uniform('u_uvScale'), opts.cover[0], opts.cover[1])
    gl.uniform2f(this.uniform('u_uvOffset'), opts.cover[2], opts.cover[3])
    for (const [name, value] of Object.entries(opts.uniforms)) {
      gl.uniform1f(this.uniform(name), value)
    }
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.uniform1i(this.uniform('u_tex'), 0)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }

  destroy() {
    const gl = this.gl
    gl.deleteTexture(this.texture)
    gl.deleteProgram(this.program)
    const lose = gl.getExtension('WEBGL_lose_context')
    lose?.loseContext()
  }
}

/**
 * Maps the source video rect into the target aspect using a cover fit.
 * Returns [scaleX, scaleY, offsetX, offsetY] in texture space.
 */
export function coverFit(
  sourceAspect: number,
  targetAspect: number,
): [number, number, number, number] {
  if (!Number.isFinite(sourceAspect) || sourceAspect <= 0) return [1, 1, 0, 0]
  if (sourceAspect > targetAspect) {
    const scaleX = targetAspect / sourceAspect
    return [scaleX, 1, (1 - scaleX) / 2, 0]
  }
  const scaleY = sourceAspect / targetAspect
  return [1, scaleY, 0, (1 - scaleY) / 2]
}
