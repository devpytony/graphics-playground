import { CubeBatch, drawCssMarker } from '../engine/renderer'
import { THREE_D_COLORS, THREE_D_RGB } from '../engine/colors'
import { buildComposition, compositionCamera, explodedTrajectory, explodeAt, type CompositionFrame } from '../scenes/compositions'
import type { BatchStyle } from '../engine/renderer'
import type { ScenesState } from '../types'
import type { ThreeDPaintFrame } from './ThreeDPreviewCanvas'

/** One reusable batch for every composition canvas: frames are painted synchronously, one canvas at a time. */
const sharedBatch = new CubeBatch(1024)

function batchStyle(state: ScenesState): BatchStyle {
  const background = THREE_D_RGB.background
  if (state.scene === 'tunnel') return { mode: 'wireframe', seeThrough: true, background }
  if (state.render === 'solid-wireframe') return { mode: 'solid-wireframe', background, edgeRgb: background }
  return { mode: state.render === 'wireframe' ? 'wireframe' : 'solid', background }
}

function paintTrackedPiece(frame: ThreeDPaintFrame, state: ScenesState, t: number) {
  const { renderer, context } = frame
  const trajectory = explodedTrajectory(state.explode ?? explodeAt(t), t)
  renderer.strokePolyline(context, trajectory.orbit, { color: THREE_D_COLORS.muted, width: 1.2, dash: [4, 5], alpha: 0.7 })
  renderer.strokeOccludedPolyline(context, trajectory.radial,
    { color: THREE_D_COLORS.orange, width: 2.2 }, { color: THREE_D_COLORS.orange, width: 1.3, dash: [3, 4], alpha: 0.55 })
  const start = renderer.projectPoint(trajectory.radial[0])
  if (start) drawCssMarker(context, start.x, start.y, { radius: 3.5, fill: THREE_D_COLORS.background, stroke: THREE_D_COLORS.orange, width: 2 })
  const current = renderer.projectPoint(trajectory.current)
  if (current) drawCssMarker(context, current.x, current.y, { radius: 3, fill: THREE_D_COLORS.background, stroke: THREE_D_COLORS.text, width: 1.5 })
}

/** Paints one composition frame at scene time `t` on the dark stage background and returns its cube accounting. */
export function paintComposition(frame: ThreeDPaintFrame, state: ScenesState, t: number, viewportWidth: number): CompositionFrame {
  const { renderer, context } = frame
  renderer.setCamera(compositionCamera(state, renderer.aspect, t))
  renderer.beginFrame(THREE_D_RGB.background)
  const built = buildComposition(state, t, sharedBatch, viewportWidth, THREE_D_RGB.background)
  renderer.drawBatch(sharedBatch, batchStyle(state))
  renderer.present(context)
  if (state.scene === 'exploded' && state.track) paintTrackedPiece(frame, state, t)
  return built
}
