import type { CurveConfig } from '../../modules/curves/config'
import type { SamplingPlan } from '../../modules/curves/algorithms/sampling'

export interface SampleRange {
  start: number
  end: number
}

function rgb(hex: string) {
  return [1, 3, 5].map(offset => Number.parseInt(hex.slice(offset, offset + 2), 16))
}

function mixColors(start: string, end: string, progress: number) {
  const target = rgb(end)
  const parts = rgb(start).map((channel, index) => Math.round(channel + (target[index] - channel) * progress))
  return `#${parts.map(part => part.toString(16).padStart(2, '0')).join('')}`
}

function hue(color: string) {
  const [r, g, b] = rgb(color)
  const maximum = Math.max(r, g, b)
  const span = maximum - Math.min(r, g, b)
  if (!span) return 0
  if (maximum === r) return 60 * ((g - b) / span)
  if (maximum === g) return 60 * (2 + (b - r) / span)
  return 60 * (4 + (r - g) / span)
}

export function strokeColor(config: CurveConfig, plan: SamplingPlan, start: number) {
  const { color, secondaryColor, mode } = config.appearance
  const chunkStart = completedStrokeEnd(config, plan, start)
  const orbit = chunkStart / plan.samplesPerRevolution
  switch (mode) {
    case 'monochrome':
      return color
    case 'gradient': {
      const progress = plan.totalSteps ? chunkStart / plan.totalSteps : (1 - Math.cos(orbit * Math.PI / 3)) / 2
      return mixColors(color, secondaryColor, progress)
    }
    case 'per-revolution':
      return `hsl(${(hue(color) + Math.floor(orbit) * 137.508) % 360} 85% 68%)`
    case 'spectrum':
      return `hsl(${(hue(color) + orbit * 71) % 360} 90% 70%)`
  }
}

function chunkSize(config: CurveConfig, plan: SamplingPlan) {
  if (config.appearance.mode === 'monochrome' || config.appearance.mode === 'per-revolution') {
    return Math.min(256, plan.samplesPerRevolution)
  }
  return Math.max(4, Math.min(256, Math.ceil(plan.samplesPerRevolution / 90)))
}

export function completedStrokeEnd(config: CurveConfig, plan: SamplingPlan, end: number) {
  const size = chunkSize(config, plan)
  const orbitStart = Math.floor(end / plan.samplesPerRevolution) * plan.samplesPerRevolution
  return orbitStart + Math.floor((end - orbitStart) / size) * size
}

export function* strokeChunks(config: CurveConfig, plan: SamplingPlan, range: SampleRange): Generator<SampleRange> {
  const size = chunkSize(config, plan)
  const perOrbit = plan.samplesPerRevolution
  let start = range.start
  while (start < range.end) {
    const orbitStart = Math.floor(start / perOrbit) * perOrbit
    const chunkEnd = orbitStart + (Math.floor((start - orbitStart) / size) + 1) * size
    const end = Math.min(range.end, orbitStart + perOrbit, chunkEnd)
    yield { start, end }
    start = end
  }
}
