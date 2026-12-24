import { describe, expect, it } from 'vitest'
import { samplePoint } from './engine/escapeTime'
import { computeOrbit, detectPeriod } from './engine/orbits'
import {
  ESCAPE_PRESETS, JOURNEYS, alphaFixedPoint, journeyCamera, journeyState, matchedJuliaCamera,
} from './presets'
import { galleryFractalShowcases, homeFractalShowcases } from './showcase'

it('offers the six journeys and lands each exactly on its destination', () => {
  expect(JOURNEYS.map(journey => journey.name)).toEqual([
    'Seahorse Valley', 'Elephant Valley', 'Double Spiral', 'Mini Mandelbrot', 'Julia Rabbit', 'Julia Dragon',
  ])
  for (const journey of JOURNEYS) {
    expect(journeyCamera(journey, 1)).toEqual(journey.to)
    expect(journeyCamera(journey, 0)).toEqual(journey.from)
    // The destination stays inside the frame (under half a view width away) all the way in.
    for (let step = 1; step < 10; step++) {
      const camera = journeyCamera(journey, step / 10)
      const viewWidth = 3.2 / camera.zoom
      expect(Math.hypot(journey.to.cx - camera.cx, journey.to.cy - camera.cy)).toBeLessThan(viewWidth / 2)
    }
  }
  const frame = journeyState('rabbit', 0.5)
  expect(frame).toMatchObject({ view: 'julia', journey: 'rabbit', progress: 0.5, c: { re: -0.122561, im: 0.744862 } })
})

it('zooms Julia journeys into the fixed point on the boundary', () => {
  const c = { re: -0.8, im: 0.156 }
  const z = alphaFixedPoint(c)
  expect(z.re * z.re - z.im * z.im + c.re).toBeCloseTo(z.re, 12)
  expect(2 * z.re * z.im + c.im).toBeCloseTo(z.im, 12)
})

it('uses Misiurewicz points whose critical orbit is strictly preperiodic', () => {
  for (const preset of ESCAPE_PRESETS.filter(candidate => candidate.id.startsWith('misiurewicz'))) {
    const orbit = computeOrbit(preset.state.c, 60)
    expect(detectPeriod(computeOrbit(preset.state.c, 4))).toBeNull()
    expect(orbit.points.slice(0, 20).every(point => Math.hypot(point.re, point.im) <= 2)).toBe(true)
    expect(matchedJuliaCamera(preset.state)).toMatchObject({ cx: preset.state.c.re, cy: preset.state.c.im })
  }
})

describe('Fatou dust', () => {
  it('starts from a parameter whose critical orbit escapes', () => {
    const dust = ESCAPE_PRESETS.find(preset => preset.id === 'fatou-dust')!.state
    const scene = { set: 'mandelbrot' as const, camera: dust.mandelbrot, c: dust.c, maxIter: dust.iter, precision: 'f64' as const, smooth: false }
    expect(samplePoint(scene, dust.c).escaped).toBe(true)
  })
})

it('features two Home showcases and six Gallery presets with workbench links', () => {
  expect(homeFractalShowcases.map(showcase => showcase.name)).toEqual(['Seahorse Valley', 'Julia Spiral'])
  expect(galleryFractalShowcases.map(showcase => showcase.name)).toEqual([
    'Koch Snowflake', 'Barnsley Fern', 'Sierpiński Chaos', 'Seahorse Valley', 'Douady’s Rabbit', 'Mandelbrot × Julia',
  ])
  expect(galleryFractalShowcases.map(showcase => showcase.href)).toEqual([
    '/fractals/geometry?tab=koch&iter=4',
    '/fractals/geometry?tab=chaos&mode=fern',
    '/fractals/geometry?tab=chaos&sview=chaos',
    '/fractals/mandelbrot-julia?view=mandelbrot&cx=-0.743643887037&cy=0.131825904205&zoom=800&iter=500&palette=oceanic',
    '/fractals/mandelbrot-julia?view=julia',
    '/fractals/mandelbrot-julia?jr=-0.745428&ji=0.113009&palette=blue-amber',
  ])
})
