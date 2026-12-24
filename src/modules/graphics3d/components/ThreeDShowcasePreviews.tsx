import { useCallback } from 'react'
import { OBSERVER_ORBITS } from '../engine/camera'
import { pipelineCamera, traceVertex } from '../engine/pipeline'
import { REFERENCE_VIEWPORT } from '../engine/frame'
import { THREE_D_RGB } from '../engine/colors'
import { transformsCamera } from '../engine/transforms'
import { cameraMatrices, composeSRT } from '../math/mat4'
import type { ShowcaseCycleController } from '../playback/showcaseCycle'
import {
  DEFAULT_CAMERA, DEFAULT_TRANSFORMS, VERTEX_INDICES, defaultPipelineState, defaultVisibilityState, pipelinePose,
} from '../presets'
import { cubeWaveShowcase, type ThreeDShowcase } from '../showcase'
import { paintInspectorObserver } from './CameraInspectorStage'
import { paintComposition } from './compositionPaint'
import { fillCubeLayer, strokeCubeOverlay } from './cubeDrawing'
import { paintContextView, type PipelineView } from './PipelineStage'
import { ThreeDPreviewCanvas, type ThreeDPaintFrame } from './ThreeDPreviewCanvas'
import { useViewportWidth } from './useViewportWidth'
import { paintDepthColor } from './VisibilityStage'

interface CompositionPreviewProps {
  showcase: ThreeDShowcase
  label: string
  /** Animates through a timed cycle; without one the curated still frame is painted. */
  cycle?: ShowcaseCycleController | null
}

/** A curated 3D composition rendered live by the software renderer, sized like the workbench for its viewport. */
export function CompositionPreview({ showcase, label, cycle = null }: CompositionPreviewProps) {
  const viewportWidth = useViewportWidth()
  const paint = useCallback((frame: ThreeDPaintFrame) => {
    paintComposition(frame, showcase.state, cycle ? cycle.getSnapshot().t : showcase.stillTime, viewportWidth)
  }, [showcase, cycle, viewportWidth])
  return <ThreeDPreviewCanvas label={label} paint={paint} ticker={cycle ?? undefined} />
}

export type ThreeDCatalogWorkbench = 'transforms' | 'camera' | 'visibility' | 'pipeline'

function paintTransformsPreview({ renderer, context }: ThreeDPaintFrame) {
  const model = composeSRT(DEFAULT_TRANSFORMS.pose)
  renderer.setCamera(transformsCamera(DEFAULT_TRANSFORMS.projection, renderer.aspect))
  renderer.beginFrame(THREE_D_RGB.canvas)
  fillCubeLayer(renderer, model, 'solid-wireframe')
  renderer.present(context)
  renderer.strokeOccludedAxes(context, 2.2)
  strokeCubeOverlay(renderer, context, model, { render: 'solid-wireframe', diagonals: true })
}

const DEFAULT_CAMERA_ORBIT = OBSERVER_ORBITS[DEFAULT_CAMERA.observer]
const DEPTH_PREVIEW = defaultVisibilityState('depth')
/** The pipeline's `Screen Space` stage: the traced vertex mapped from NDC to its screen pixel. */
const PIPELINE_PREVIEW_STEP = 6
let pipelinePreview: PipelineView | null = null

function pipelineView(): PipelineView {
  if (pipelinePreview) return pipelinePreview
  const { rotation, scale, translation, projection, vertex } = defaultPipelineState()
  const model = composeSRT(pipelinePose({ rotation, scale, translation }))
  const camera = cameraMatrices(pipelineCamera(projection), REFERENCE_VIEWPORT.width / REFERENCE_VIEWPORT.height)
  const traces = VERTEX_INDICES.map(index => traceVertex(index, model, camera))
  pipelinePreview = { step: PIPELINE_PREVIEW_STEP, vertex, projection, model, camera, traces, ownership: null }
  return pipelinePreview
}

const CATALOG_PAINTS: Record<ThreeDCatalogWorkbench, (frame: ThreeDPaintFrame) => void> = {
  transforms: paintTransformsPreview,
  camera: frame => paintInspectorObserver(frame, DEFAULT_CAMERA, DEFAULT_CAMERA_ORBIT),
  visibility: frame => paintDepthColor(frame, DEPTH_PREVIEW, null),
  pipeline: frame => paintContextView(frame, pipelineView()),
}

/** Static default-preset frame of one educational workbench for its `/experiments` card. */
export function ThreeDCatalogPreview({ workbench, label }: { workbench: ThreeDCatalogWorkbench; label: string }) {
  return <ThreeDPreviewCanvas label={label} paint={CATALOG_PAINTS[workbench]} />
}

/** Still `Cube Wave` frame for the featured `3D Compositions` card. */
export function CubeWavePreview({ label }: { label: string }) {
  return <CompositionPreview showcase={cubeWaveShowcase} label={label} />
}
