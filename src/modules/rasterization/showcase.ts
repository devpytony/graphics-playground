import { BASE_STEPS_PER_SECOND } from './playback/stepController'
import { featuredRasterizationPresets, type FeaturedRasterizationPreset } from './presets'
import { createRasterScene, type RasterScene } from './rendering/scene'
import { parseLineClippingShare, parseLineDrawingShare } from './sharing'
import type { Point } from './types'

export interface ShowcaseSetting {
  label: string
  value: string
}

export interface RasterShowcase extends FeaturedRasterizationPreset {
  scene: RasterScene
  stepsPerSecond: number
  settings: readonly ShowcaseSetting[]
}

const layouts = { 'four-quadrant': 'Four quadrants', corner: 'Corner' } as const

function sceneFromHref(href: string) {
  const separator = href.indexOf('?')
  const path = separator < 0 ? href : href.slice(0, separator)
  const query = separator < 0 ? '' : href.slice(separator)
  const parsed = path === '/rasterization/line-clipping'
    ? parseLineClippingShare(query)
    : path === '/rasterization/line-drawing' ? parseLineDrawingShare(query) : null
  if (!parsed?.ok || parsed.step !== null) throw new Error(`The featured Rasterization link ${href} is not a canonical scene.`)
  return createRasterScene(parsed.value)
}

function point({ x, y }: Point) {
  return `(${x}, ${y})`
}

function settings(scene: RasterScene): ShowcaseSetting[] {
  const grid = { label: 'Grid', value: `${scene.grid} × ${scene.grid}` }
  switch (scene.mode) {
    case 'string-art':
      return [
        grid,
        { label: 'Layout', value: layouts[scene.layout] },
        { label: 'Lines per axis', value: String(scene.lines) },
        { label: 'Segments', value: String(scene.segments.length) },
      ]
    case 'radial':
      return [
        grid,
        { label: 'Layout', value: 'Radial' },
        { label: 'Rays', value: String(scene.rays) },
        { label: 'Segments', value: String(scene.segments.length) },
      ]
    case 'freeform': {
      const { status, steps } = scene.trace
      const { tEnter, tLeave } = steps[steps.length - 1]
      return [
        { label: 'Algorithm', value: 'Cyrus–Beck' },
        grid,
        { label: 'Segment', value: `${point(scene.a)} → ${point(scene.b)}` },
        { label: 'Visible t', value: status === 'rejected' ? 'None' : `[${tEnter.toFixed(2)}, ${tLeave.toFixed(2)}]` },
      ]
    }
    default:
      throw new Error(`Featured ${scene.mode} scenes are not supported.`)
  }
}

export function createRasterShowcase(featured: FeaturedRasterizationPreset): RasterShowcase {
  const scene = sceneFromHref(featured.href)
  const stepsPerSecond = scene.mode === 'freeform' ? BASE_STEPS_PER_SECOND.lineClipping : BASE_STEPS_PER_SECOND.multiLineArt
  return { ...featured, scene, stepsPerSecond, settings: settings(scene) }
}

export const rasterShowcases: readonly RasterShowcase[] = featuredRasterizationPresets.map(createRasterShowcase)
