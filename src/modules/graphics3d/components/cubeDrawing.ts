import { DEFAULT_FACE_RGB, CUBE_VERTICES, vertexLabel } from '../engine/geometry'
import { drawCssMarker, type LineStyle, type SoftwareRenderer } from '../engine/renderer'
import { THREE_D_COLORS } from '../engine/colors'
import { worldPoint } from '../engine/transforms'
import type { Mat4, RenderMode, VertexIndex } from '../types'

export const EDGE_STYLE: LineStyle = { color: THREE_D_COLORS.text, width: 2 }
export const HIDDEN_EDGE_STYLE: LineStyle = { color: THREE_D_COLORS.muted, width: 1.2, alpha: 0.45 }
/** Face diagonals are violet and dashed so they never read as one of the twelve cube edges. */
export const DIAGONAL_STYLE: LineStyle = { color: THREE_D_COLORS.violet, width: 2, dash: [6, 4] }
export const HIDDEN_DIAGONAL_STYLE: LineStyle = { color: THREE_D_COLORS.violet, width: 1.2, dash: [3, 5], alpha: 0.4 }

export function isSolid(render: RenderMode): boolean {
  return render === 'solid' || render === 'solid-wireframe'
}

/** Layer 1: rasterizes the colored faces for the solid render modes (other modes leave the Z-buffer empty). */
export function fillCubeLayer(renderer: SoftwareRenderer, model: Mat4, render: RenderMode, faceRgb: readonly number[] = DEFAULT_FACE_RGB): void {
  if (isSolid(render)) renderer.fillCube(model, faceRgb, 'back')
}

export interface CubeOverlayOptions {
  render: RenderMode
  diagonals: boolean
  /** Vertex drawn larger in orange with its `Vk` label. */
  highlight?: VertexIndex | null
  /** `Vertices` mode labels (`all` by default). */
  labels?: 'all' | 'highlight' | 'none'
}

/** Layer 2: crisp edges, vertices, and dashed diagonals for one render mode, drawn over the presented framebuffer. */
export function strokeCubeOverlay(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, model: Mat4, options: CubeOverlayOptions): void {
  const { render, diagonals, highlight = null } = options
  const solid = isSolid(render)
  if (render === 'wireframe') renderer.strokeCubeOutline(context, model, EDGE_STYLE, HIDDEN_EDGE_STYLE)
  if (render === 'solid-wireframe') renderer.strokeCubeOutline(context, model, EDGE_STYLE)
  if (diagonals) renderer.strokeFaceDiagonals(context, model, DIAGONAL_STYLE, solid ? null : HIDDEN_DIAGONAL_STYLE)
  if (render === 'vertices') {
    renderer.drawCubeVertices(context, model, { radius: 5, hiddenFill: THREE_D_COLORS.muted, highlight, labels: options.labels ?? 'all' })
  } else if (highlight !== null) {
    highlightVertex(renderer, context, model, highlight)
  }
}

/** Orange marker and label of one vertex; a vertex hidden behind solid faces is drawn as a hollow ring. */
export function highlightVertex(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, model: Mat4, vertex: VertexIndex): void {
  const point = renderer.projectPoint(worldPoint(model, CUBE_VERTICES[vertex]))
  if (!point) return
  const hidden = renderer.occluded(point, 0.01)
  drawCssMarker(context, point.x, point.y, hidden
    ? { radius: 5, fill: null, stroke: THREE_D_COLORS.orange, width: 2 }
    : { radius: 6.5, fill: THREE_D_COLORS.orange, stroke: THREE_D_COLORS.background, width: 1.5 })
  renderer.fillCssLabel(context, point.x + 10, point.y - 12, vertexLabel(vertex), {
    color: THREE_D_COLORS.orange,
    background: 'rgba(12, 18, 26, 0.72)',
  })
}
