import {
  CAMERA_VIEW_FRAME, COMPARISON_FRAME, PROJECTION_PLANE_DISTANCE, compareProjection, cubeRotation, edgePartner,
  inspectorMatrices, projectVertex, relativeSetup,
} from '../engine/camera'
import { vertexLabel } from '../engine/geometry'
import { RELATIVE_EYE_Z } from '../engine/pipeline'
import { cameraMatrices, multiply } from '../math/mat4'
import { PROJECTION_REFERENCE_DEPTH } from '../presets'
import type { CameraMode, CameraState } from '../types'
import { calibratedOrthoHalfHeight } from './CameraControls'
import { Formula, matrixTex, texNumber, tupleTex, vectorTex } from './ThreeDMathInsight'

export const CAMERA_INSIGHT_HINTS: Record<CameraMode, string> = {
  inspector: 'p_clip = P · V · M · p, ray–plane intersection P′ and screen mapping',
  projections: 'h = tan(FOV / 2) · |z_ref| calibration and 1 / |z| foreshortening',
  relative: 'V · M is identical for +Δz cube and −Δz camera',
}

export function InspectorInsight({ state }: { state: CameraState }) {
  const camera = inspectorMatrices(state)
  const model = cubeRotation(state.rotation)
  const { trace, plane } = projectVertex(state.vertex, model, camera)
  const name = vertexLabel(state.vertex)
  const d = texNumber(PROJECTION_PLANE_DISTANCE, 1)
  const [x, y, z] = trace.view
  const perspective = state.projection === 'perspective'
  const half = perspective ? `${d}\\tan(${texNumber(state.fov / 2, 1)}^\\circ)` : `h`
  const { width, height } = CAMERA_VIEW_FRAME
  return (
    <>
      <h3>One vertex through M, V, and P</h3>
      <p>
        The camera sits at E = (0, 0, {texNumber(state.dist)}) and looks at the cube in the origin, so the view matrix only moves the
        world by −{texNumber(state.dist)} along Z. The Observer View draws the same camera from outside.
      </p>
      <Formula math={String.raw`V = ${matrixTex(camera.view)},\quad P = ${matrixTex(camera.projection, 3)}`} />
      <Formula math={String.raw`p_{view}(${name}) = V\,M\,p_{local} = ${vectorTex([...trace.view, 1])},\quad p_{clip} = P\,p_{view} = ${vectorTex(trace.clip)}`} />
      {perspective ? (
        <>
          <h3>Converging rays: similar triangles</h3>
          <p>
            Every ray starts in the eye E. The ray to {name} crosses the projection plane at distance d in front of the eye, so
            x′ and y′ shrink in proportion to the depth −z_view.
          </p>
          <Formula math={String.raw`P' = \left(\frac{d\,x_{view}}{-z_{view}},\ \frac{d\,y_{view}}{-z_{view}}\right) = \left(\frac{${d}\cdot${texNumber(x)}}{${texNumber(-z)}},\ \frac{${d}\cdot${texNumber(y)}}{${texNumber(-z)}}\right) = ${tupleTex(plane)}`} />
        </>
      ) : (
        <>
          <h3>Parallel rays: depth is dropped</h3>
          <p>
            Orthographic rays run parallel to the view axis and meet the projection plane at right angles, so P′ keeps x_view and
            y_view whatever the depth.
          </p>
          <Formula math={String.raw`P' = (x_{view},\ y_{view}) = ${tupleTex(plane)},\quad h = ${texNumber(state.ortho)}`} />
        </>
      )}
      <h3>From the plane to the {width} × {height} Camera View</h3>
      <p>The plane rectangle at d maps to NDC [−1, 1]², and the viewport flips y so screen rows grow downwards.</p>
      <Formula math={String.raw`x_{ndc} = \frac{x'}{${half}},\quad x_s = (x_{ndc} + 1)\,\frac{${width}}{2},\quad y_s = (1 - y_{ndc})\,\frac{${height}}{2}`} />
      {trace.screen && trace.ndc && (
        <Formula math={String.raw`p_{ndc} = ${tupleTex(trace.ndc, 3)},\quad (x_s,\ y_s) = ${tupleTex([trace.screen.x, trace.screen.y], 1)}\ \text{px}`} />
      )}
    </>
  )
}

export function ProjectionsInsight({ state }: { state: CameraState }) {
  const perspective = compareProjection(state, 'perspective')
  const orthographic = compareProjection(state, 'orthographic')
  const h = calibratedOrthoHalfHeight(state.fov)
  const ratio = perspective.edge && orthographic.edge ? perspective.edge / orthographic.edge : null
  const name = vertexLabel(state.vertex)
  const partner = vertexLabel(edgePartner(state.vertex))
  const H = COMPARISON_FRAME.height
  return (
    <>
      <h3>Calibration at z_ref = −{PROJECTION_REFERENCE_DEPTH}</h3>
      <p>
        Both viewports share the eye, the view direction, and the aspect. The orthographic half-height equals the perspective view
        slice at |z_ref|, so the reference row lands on identical pixels.
      </p>
      <Formula math={String.raw`h = \tan\left(\tfrac{FOV}{2}\right)\cdot|z_{ref}| = \tan(${texNumber(state.fov / 2, 1)}^\circ)\cdot ${PROJECTION_REFERENCE_DEPTH} = ${texNumber(h, 3)}`} />
      <h3>Foreshortening versus invariance</h3>
      <p>A segment of length s at view depth |z| covers these screen heights in a {H} px high frame:</p>
      <Formula math={String.raw`s_{persp} = \frac{s\,${H}}{2\,|z|\tan(FOV/2)},\qquad s_{ortho} = \frac{s\,${H}}{2h},\qquad \frac{s_{persp}}{s_{ortho}} = \frac{|z_{ref}|}{|z|} = \frac{${PROJECTION_REFERENCE_DEPTH}}{${texNumber(state.dist)}} = ${texNumber(PROJECTION_REFERENCE_DEPTH / state.dist, 3)}`} />
      {ratio !== null && (
        <p>
          Measured: edge {name}–{partner} is {texNumber(perspective.edge ?? 0, 1)} px in Perspective and{' '}
          {texNumber(orthographic.edge ?? 0, 1)} px in Orthographic, a ratio of {texNumber(ratio, 3)}. The small gap to the formula
          comes from the rotated edge spanning a range of depths.
        </p>
      )}
    </>
  )
}

export function RelativeInsight({ state }: { state: CameraState }) {
  const cube = relativeSetup(state, 'cube')
  const moved = relativeSetup(state, 'camera')
  const cubeView = cameraMatrices(cube.camera, 1).view
  const movedView = cameraMatrices(moved.camera, 1).view
  const dz = texNumber(state.dz)
  return (
    <>
      <h3>Only V · M reaches the rasterizer</h3>
      <p>
        Moving the cube by +Δz changes M; moving the camera by −Δz changes V. The product V · M, and therefore every p_view, clip
        coordinate, and pixel, is the same.
      </p>
      <Formula math={String.raw`\text{Move Cube: } M = T(0, 0, ${dz})\,R,\ E = (0, 0, ${RELATIVE_EYE_Z})\ \Rightarrow\ V\,M = ${matrixTex(multiply(cubeView, cube.model))}`} />
      <Formula math={String.raw`\text{Move Camera: } M = R,\ E' = (0, 0, ${texNumber(RELATIVE_EYE_Z - state.dz)})\ \Rightarrow\ V'\,M = ${matrixTex(multiply(movedView, moved.model))}`} />
      <Formula math={String.raw`V\,T(0,0,\Delta z) = T(0,0,-${RELATIVE_EYE_Z})\,T(0,0,\Delta z) = T(0,0,-(${RELATIVE_EYE_Z} - \Delta z)) = V'`} />
      <p>
        The Camera View has no grid or axes on purpose: without landmarks nothing in the frame can tell which of the two was
        moved. Only the Observer View, which sees the world from outside, shows the difference.
      </p>
    </>
  )
}
