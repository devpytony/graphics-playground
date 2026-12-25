/*
 * Faithful escape-time kernels for the Mandelbrot and Julia sets. There is deliberately no cardioid or period-2 bulb
 * shortcut: every reported iteration is executed, so the telemetry and the precision demonstrations stay exact.
 */
import { BASE_SPAN } from '../constants'
import type { Camera, Complex, EscapeScene, FractalSet, FrameSize, Precision } from '../types'

export const BAILOUT_SQUARED = 4
/** `R = 256` keeps the continuous escape count free of integer banding seams. */
export const SMOOTH_BAILOUT_SQUARED = 65536

export const PROBE_PIXELS = 21

export const REFERENCE_4K = { width: 3840, height: 2160, maxIter: 1000, iterations: 3840 * 2160 * 1000 } as const

export function spanX(set: FractalSet, zoom: number): number {
  return BASE_SPAN[set] / zoom
}

/** World distance between horizontally adjacent pixel centres (also the vertical step: pixels are square). */
export function pixelStep(set: FractalSet, zoom: number, width: number): number {
  return spanX(set, zoom) / width
}

/** Complex coordinate of a pixel centre; `+Im` is up. Fractional pixels are allowed for pointer positions. */
export function pixelToComplex(set: FractalSet, camera: Camera, size: FrameSize, px: number, py: number): Complex {
  const width = spanX(set, camera.zoom)
  const height = width * (size.height / size.width)
  return {
    re: camera.cx + ((px + 0.5) / size.width - 0.5) * width,
    im: camera.cy + (0.5 - (py + 0.5) / size.height) * height,
  }
}

/** Continuous canvas coordinates (not pixel indices) of a complex point. */
export function complexToCanvas(set: FractalSet, camera: Camera, size: FrameSize, point: Complex): { x: number; y: number } {
  const width = spanX(set, camera.zoom)
  const height = width * (size.height / size.width)
  return {
    x: ((point.re - camera.cx) / width + 0.5) * size.width,
    y: (0.5 - (point.im - camera.cy) / height) * size.height,
  }
}

/** `|z|²` at the end of the last orbit; kernels return the iteration count and publish this alongside. */
let lastMagnitudeSquared = 0

function iterate64(zr: number, zi: number, cr: number, ci: number, maxIter: number, bailout: number): number {
  let zr2 = zr * zr
  let zi2 = zi * zi
  let n = 0
  while (zr2 + zi2 <= bailout && n < maxIter) {
    zi = 2 * zr * zi + ci
    zr = zr2 - zi2 + cr
    zr2 = zr * zr
    zi2 = zi * zi
    n++
  }
  lastMagnitudeSquared = zr2 + zi2
  return n
}

const f = Math.fround

/** Same loop with every intermediate rounded to binary32. */
function iterate32(zr: number, zi: number, cr: number, ci: number, maxIter: number, bailout: number): number {
  let zr2 = f(zr * zr)
  let zi2 = f(zi * zi)
  let n = 0
  while (f(zr2 + zi2) <= bailout && n < maxIter) {
    zi = f(f(f(2 * zr) * zi) + ci)
    zr = f(f(zr2 - zi2) + cr)
    zr2 = f(zr * zr)
    zi2 = f(zi * zi)
    n++
  }
  lastMagnitudeSquared = f(zr2 + zi2)
  return n
}

function smoothCount(n: number, magnitudeSquared: number): number {
  return Math.max(0, n + 1 - Math.log2(Math.log2(Math.sqrt(magnitudeSquared))))
}

export interface OrbitSample {
  escaped: boolean
  /** Iterations executed, including the one that left the bailout circle. */
  iterations: number
  /** Escape value used for coloring: `-1` for interior, otherwise `n` or `nu`. */
  value: number
}

/** Escape-time sample of one point with the scene's precision and bailout. */
export function samplePoint(scene: EscapeScene, point: Complex): OrbitSample {
  const single = scene.precision === 'f32'
  const re = single ? f(point.re) : point.re
  const im = single ? f(point.im) : point.im
  const julia = scene.set === 'julia'
  const cr = julia ? (single ? f(scene.c.re) : scene.c.re) : re
  const ci = julia ? (single ? f(scene.c.im) : scene.c.im) : im
  const bailout = scene.smooth ? SMOOTH_BAILOUT_SQUARED : BAILOUT_SQUARED
  const iterate = single ? iterate32 : iterate64
  const iterations = iterate(julia ? re : 0, julia ? im : 0, cr, ci, scene.maxIter, bailout)
  const escaped = lastMagnitudeSquared > bailout
  const value = !escaped ? -1 : scene.smooth ? smoothCount(iterations, lastMagnitudeSquared) : iterations
  return { escaped, iterations, value }
}

export interface Tally {
  totalIterations: number
  interiorPixels: number
}

/** Fills rows `[yStart, yEnd)` of a `size` frame with escape values and adds their iteration counts to `tally`. */
export function renderRows(scene: EscapeScene, size: FrameSize, yStart: number, yEnd: number, values: Float32Array, tally: Tally): void {
  const { set, camera, maxIter, smooth } = scene
  const single = scene.precision === 'f32'
  const julia = set === 'julia'
  const iterate = single ? iterate32 : iterate64
  const bailout = smooth ? SMOOTH_BAILOUT_SQUARED : BAILOUT_SQUARED
  const jr = single ? f(scene.c.re) : scene.c.re
  const ji = single ? f(scene.c.im) : scene.c.im
  const worldWidth = spanX(set, camera.zoom)
  const worldHeight = worldWidth * (size.height / size.width)
  let total = 0
  let interior = 0
  for (let py = yStart; py < yEnd; py++) {
    let im = camera.cy + (0.5 - (py + 0.5) / size.height) * worldHeight
    if (single) im = f(im)
    let index = py * size.width
    for (let px = 0; px < size.width; px++, index++) {
      let re = camera.cx + ((px + 0.5) / size.width - 0.5) * worldWidth
      if (single) re = f(re)
      const n = julia ? iterate(re, im, jr, ji, maxIter, bailout) : iterate(0, 0, re, im, maxIter, bailout)
      total += n
      if (lastMagnitudeSquared > bailout) {
        values[index] = smooth ? smoothCount(n, lastMagnitudeSquared) : n
      } else {
        values[index] = -1
        interior++
      }
    }
  }
  tally.totalIterations += total
  tally.interiorPixels += interior
}

export interface PrecisionProbe {
  pixelStep: number
  /** Coordinates of the probed columns after conversion to the selected format. */
  coordinates: number[]
  distinct: number
  total: number
}

/**
 * Real coordinates of 21 horizontally adjacent pixels around the centre of a `width`-pixel frame, converted to the
 * selected format. Fewer distinct values than pixels means neighbouring columns render the same orbit.
 */
export function probePrecision(set: FractalSet, camera: Camera, width: number, precision: Precision): PrecisionProbe {
  const size = { width, height: width }
  const first = Math.floor(width / 2) - (PROBE_PIXELS - 1) / 2
  const coordinates = Array.from({ length: PROBE_PIXELS }, (_, index) => {
    const { re } = pixelToComplex(set, camera, size, first + index, 0)
    return precision === 'f32' ? f(re) : re
  })
  return { pixelStep: pixelStep(set, camera.zoom, width), coordinates, distinct: new Set(coordinates).size, total: PROBE_PIXELS }
}

/** Spacing between consecutive representable numbers around `value`; zero and subnormals share the smallest one. */
export function ulp(value: number, precision: Precision): number {
  const [mantissaBits, minExponent] = precision === 'f32' ? [23, -126] : [52, -1022]
  // log2(0) is -Infinity, which the minimum normal exponent also absorbs.
  const exponent = Math.max(minExponent, Math.floor(Math.log2(Math.abs(value))))
  return 2 ** (exponent - mantissaBits)
}
