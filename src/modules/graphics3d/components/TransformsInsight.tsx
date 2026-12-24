import { composeOrder, composeSRT, orderOffset, rotationAxis, rotationXYZ, scaling, translation } from '../math/mat4'
import { CUBE_VERTICES, vertexLabel } from '../engine/geometry'
import { ORDER_LABELS, orderCube, worldPoint } from '../engine/transforms'
import type { TransformsState } from '../types'
import { Formula, matrixTex, texNumber, vectorTex } from './ThreeDMathInsight'

export const TRANSFORMS_INSIGHT_HINTS = {
  single: 'M = T · R · S, column-vector rotation matrices & live vertex coordinates',
  order: 'M = T(d) · R(θ) versus M = R(θ) · T(d)',
} as const

export function SingleCubeInsight({ state }: { state: TransformsState }) {
  const { pose } = state
  const vertex = state.vertex ?? 6
  const local = CUBE_VERTICES[vertex]
  const model = composeSRT(pose)
  const world = worldPoint(model, local)
  const name = vertexLabel(vertex)
  return (
    <>
      <h3>Model matrix M = T · R · S</h3>
      <p>
        Points are column vectors, so the matrix next to the point acts first: the scale S stretches the cube along its local
        axes, the rotation R turns it, and the translation T moves it into world space.
      </p>
      <Formula math={String.raw`M = T\,R\,S = ${matrixTex(translation(pose.tx, pose.ty, pose.tz))}${matrixTex(rotationXYZ(pose.rx, pose.ry, pose.rz))}${matrixTex(scaling(pose.sx, pose.sy, pose.sz))}`} />
      <Formula math={String.raw`M = ${matrixTex(model)}`} />
      <h3>Rotation R = R_z · R_y · R_x</h3>
      <p>The X rotation is applied first. Dragging the canvas and moving the sliders edit the same three angles.</p>
      <Formula math={String.raw`R = R_z(${texNumber(pose.rz, 0)}^\circ)\,R_y(${texNumber(pose.ry, 0)}^\circ)\,R_x(${texNumber(pose.rx, 0)}^\circ),\quad R_y(\theta) = \begin{bmatrix}\cos\theta & 0 & \sin\theta & 0\\0 & 1 & 0 & 0\\-\sin\theta & 0 & \cos\theta & 0\\0 & 0 & 0 & 1\end{bmatrix}`} />
      <h3>Live vertex {name}</h3>
      <Formula math={String.raw`p_{world} = M \cdot p_{local} = M ${vectorTex([...local, 1], 0)} = ${vectorTex([...world, 1])}`} />
      <p>
        Every render mode reuses these eight transformed vertices: Vertices plots them, Wireframe joins the twelve edges, and
        Solid fills the twelve triangles — two per face, split along the dashed diagonal.
      </p>
    </>
  )
}

export function OrderInsight({ state, theta }: { state: TransformsState; theta: number }) {
  const d = orderOffset(state.axis, state.offset)
  const rt = orderCube('rt', state.axis, theta, state.offset)
  const tr = orderCube('tr', state.axis, theta, state.offset)
  const axis = state.axis.toUpperCase()
  const angle = texNumber(theta, 1)
  return (
    <>
      <h3>Matrix multiplication does not commute</h3>
      <p>
        Both cubes use the same rotation R = R_{axis}(θ) and the same offset d = {`(${d.join(', ')})`}, which is perpendicular to the
        rotation axis. Only the order differs.
      </p>
      <Formula math={String.raw`R(\theta) = R_{${axis}}(${angle}^\circ) = ${matrixTex(rotationAxis(state.axis, theta))},\quad T(d) = ${matrixTex(translation(d[0], d[1], d[2]))}`} />
      <h3>{ORDER_LABELS.rt.name}: {ORDER_LABELS.rt.formula}</h3>
      <Formula math={String.raw`M_{RT} = T(d)\,R(\theta) = ${matrixTex(composeOrder('rt', state.axis, theta, state.offset))},\quad c = M_{RT}\,(0,0,0,1)^T = d = ${vectorTex(rt.center)}`} />
      <p>The cube turns around its own center, which stays at d.</p>
      <h3>{ORDER_LABELS.tr.name}: {ORDER_LABELS.tr.formula}</h3>
      <Formula math={String.raw`M_{TR} = R(\theta)\,T(d) = ${matrixTex(composeOrder('tr', state.axis, theta, state.offset))},\quad c = R(\theta)\,d = ${vectorTex(tr.center)}`} />
      <p>
        The cube is moved first and then rotated about the world origin, so its center travels on a circle of radius
        |d| = {state.offset.toFixed(2)}.
      </p>
    </>
  )
}
