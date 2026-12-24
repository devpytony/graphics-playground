import { CUBE_FACES, vertexLabel } from '../engine/geometry'
import { DEPTH_FAR_LEVEL, DEPTH_NEAR_LEVEL, sampleTriangle } from '../engine/rasterizer'
import { VISIBILITY_CAMERA, cullingReport, probeDepth, type CullingFace, type TriangleSplit } from '../engine/visibility'
import { formatTuple } from '../format'
import type { VisibilityMode, VisibilityState } from '../types'
import { Formula, texNumber, tupleTex } from './ThreeDMathInsight'

export const VISIBILITY_INSIGHT_HINTS: Record<VisibilityMode, string> = {
  culling: 'n · (E − C) > 0 keeps a face; the signed screen area confirms it',
  triangle: 'Edge functions E0, E1, E2 and the top-left rule on the shared diagonal',
  depth: 'Interpolated depth z and the per-pixel test z < Z[x, y]',
}

function faceTerms(face: CullingFace): string {
  const name = face.face.name
  const relation = face.dot > 0 ? '> 0' : '< 0'
  return String.raw`n_{${name}} = ${tupleTex(face.normalWorld)},\ E - C = ${tupleTex(face.viewVector)},\ n \cdot (E - C) = ${texNumber(face.dot, 3)} ${relation}`
}

export function CullingInsight({ state }: { state: VisibilityState }) {
  const report = cullingReport(state.rotation, state.cull)
  const kept = report.faces.reduce((best, face) => (face.dot > best.dot ? face : best))
  const culled = report.faces.reduce((best, face) => (face.dot < best.dot ? face : best))
  const area = (face: CullingFace) => face.screenArea2 === null ? String.raw`\text{n/a}` : texNumber(face.screenArea2, 1)
  return (
    <>
      <h3>3D test: normal against the view vector</h3>
      <p>
        Each outward normal is rotated with the cube. A face is front-facing when it points towards the eye E ={' '}
        {formatTuple(VISIBILITY_CAMERA.eye, 0)} as seen from its own center C (a perspective-correct view vector, never a constant
        (0, 0, 1)).
      </p>
      <Formula math={String.raw`n_{world} = R\,n_{local},\qquad \text{front} \iff n_{world} \cdot (E - C) > 0`} />
      <Formula math={String.raw`${faceTerms(kept)} \Rightarrow \text{Kept}`} />
      <Formula math={String.raw`${faceTerms(culled)} \Rightarrow \text{${state.cull ? 'Culled' : 'Drawn (culling OFF)'}}`} />
      <h3>2D cross-check: signed screen area</h3>
      <p>
        An outward-CCW triangle of a front face stays visually counter-clockwise on screen. Because the screen y axis points down, that
        orientation gives a negative doubled signed area, 2A &lt; 0.
      </p>
      <Formula math={String.raw`2A = (x_1 - x_0)(y_2 - y_0) - (y_1 - y_0)(x_2 - x_0)`} />
      <Formula math={String.raw`2A_{${kept.face.name}} = ${area(kept)} < 0,\qquad 2A_{${culled.face.name}} = ${area(culled)} > 0`} />
      <p>
        Culling {state.cull ? 'ON' : 'OFF'} sends {report.triangles} of 12 triangles to the rasterizer ({report.fragments} fragments,
        versus {report.otherFragments} with culling {state.cull ? 'OFF' : 'ON'}).
      </p>
    </>
  )
}

const EDGE_NAMES = ['E_0', 'E_1', 'E_2'] as const

export function TriangleInsight({ split, pixel }: { split: TriangleSplit; pixel: { x: number; y: number } }) {
  const samples = split.triangles.map(({ a, b, c }) => sampleTriangle(a, b, c, pixel.x, pixel.y))
  const [a, , c] = split.corners
  const owner = split.diagonalOwner
  const names = split.corners.map(corner => vertexLabel(corner.vertex))
  const line = (index: 0 | 1) => {
    const sample = samples[index]
    const values = sample.edges.map((value, edge) => {
      const pass = sample.edgePass[edge] ? String.raw`\checkmark` : String.raw`\times`
      const mark = value === 0 ? String.raw`${pass}\ (\text{${sample.edgePass[edge] ? 'top-left' : 'not top-left'}})` : pass
      return String.raw`${EDGE_NAMES[edge]} = ${texNumber(value, 2)}\ ${mark}`
    })
    return String.raw`T_${index}:\ ${values.join(',\\ ')} \Rightarrow \text{${sample.covered ? 'Inside' : 'Outside'}}`
  }
  return (
    <>
      <h3>Edge functions at the pixel center</h3>
      <p>
        The sample point is the pixel center (px + 0.5, py + 0.5) = ({pixel.x + 0.5}, {pixel.y + 0.5}). For a directed edge P → Q the
        edge function is positive on the inner side of a screen-CCW (y-down, 2A &lt; 0) triangle.
      </p>
      <Formula math={String.raw`E_{PQ}(x, y) = (P_x - Q_x)(y - P_y) - (P_y - Q_y)(x - P_x)`} />
      <Formula math={line(0)} />
      <Formula math={line(1)} />
      <h3>Top-left rule on the shared diagonal</h3>
      <p>
        A pixel is inside when every edge gives E &gt; 0, or E = 0 on a top or left edge. In y-down screen space an edge P → Q is a left
        edge when Q_y &gt; P_y and a top edge when it is horizontal with Q_x &lt; P_x.
      </p>
      <Formula math={String.raw`\text{inside} \iff \forall i:\ E_i > 0\ \lor\ (E_i = 0 \land \text{topLeft}(P_i \to Q_i))`} />
      <p>
        T0 runs the diagonal {names[2]} → {names[0]} and T1 runs {names[0]} → {names[2]}: exactly one direction is top-left, so every
        diagonal pixel center ({split.ties.length} here) belongs to T{owner} only.
      </p>
      <Formula math={String.raw`${names[2]} \to ${names[0]}:\ ${tupleTex([c.x, c.y])} \to ${tupleTex([a.x, a.y])}\ \Rightarrow\ \text{diagonal owned by } T_${owner},\quad \text{gaps} = ${split.gaps},\ \text{double} = ${split.overdraw}`} />
    </>
  )
}

export function DepthInsight({ state, probe }: { state: VisibilityState; probe: { x: number; y: number } | null }) {
  const result = probe ? probeDepth(state.rotation, probe, state.zbuffer) : null
  const winner = result?.probe.fragments.find(fragment => fragment.index === result.probe.winner)
  return (
    <>
      <h3>Depth of a fragment</h3>
      <p>
        The rasterizer interpolates the viewport depth z ∈ [0, 1] of the three corners with the same barycentric weights that decide
        coverage, so every covered pixel gets its own depth.
      </p>
      <Formula math={String.raw`z = \lambda_0 z_0 + \lambda_1 z_1 + \lambda_2 z_2,\qquad \lambda_i = \frac{E_i}{E_0 + E_1 + E_2}`} />
      {winner && (
        <Formula math={String.raw`\lambda = ${tupleTex(winner.sample.barycentric, 3)},\quad z = ${texNumber(winner.z, 4)}\ \text{(${CUBE_FACES[(winner.owner % 12) >> 1].name} face of ${winner.owner < 12 ? 'Cube A' : 'Cube B'})}`} />
      )}
      <h3>Per-pixel depth test</h3>
      <p>
        With the Z-buffer ON a fragment is written only when it is nearer than the stored value; with it OFF the last triangle drawn
        simply wins, which is why Cube B (drawn second) covers nearer parts of Cube A.
      </p>
      <Formula math={String.raw`\text{write}(x, y) \iff z < Z[x, y],\qquad Z[x, y] \leftarrow z`} />
      {result && (
        <Formula math={String.raw`(${result.pixel.x}, ${result.pixel.y}):\ ${result.cubes.map((cube, index) => cube ? String.raw`z_${index === 0 ? 'A' : 'B'} = ${texNumber(cube.z, 4)}` : String.raw`z_${index === 0 ? 'A' : 'B'} = \infty`).join(',\\ ')}\ \Rightarrow\ \text{${result.winner === -1 ? 'background' : result.winner === 0 ? 'Cube A' : 'Cube B'} ${state.zbuffer ? 'wins' : 'painted last'}}`} />
      )}
      <h3>Depth Map shading</h3>
      <p>The Depth Map normalizes the live buffer over its visible range: the nearest pixel is the brightest.</p>
      <Formula math={String.raw`\text{level} = ${DEPTH_NEAR_LEVEL} + (${DEPTH_FAR_LEVEL} - ${DEPTH_NEAR_LEVEL})\,\frac{z - z_{min}}{z_{max} - z_{min}}`} />
    </>
  )
}
