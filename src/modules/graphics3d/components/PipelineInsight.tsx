import { vertexLabel } from '../engine/geometry'
import { REFERENCE_VIEWPORT } from '../engine/pipeline'
import { formatTuple } from '../format'
import { PARALLEL_DISCLAIMER, formatCount, parallelTicks, vertexTransforms } from '../scenes/parallelSim'
import type { PipelineMode, PipelineState } from '../types'
import { Formula, matrixTex, texNumber, tupleTex, vectorTex } from './ThreeDMathInsight'
import type { PipelineView } from './PipelineStage'

export const PIPELINE_INSIGHT_HINTS: Record<PipelineMode, string> = {
  pipeline: 'p_clip = P · V · M · p_local, the six clip tests, /w, the viewport map, and edge functions with the Z-test',
  parallel: '8N independent products P · V · M_i · v_k per frame',
}

const { width: W, height: H } = REFERENCE_VIEWPORT

function stepFormulas(view: PipelineView): string[] {
  const trace = view.traces[view.vertex]
  const k = view.vertex
  switch (view.step) {
    case 0:
      return [String.raw`p_{local} = V_{${k}} = ${tupleTex(trace.local, 0)}`]
    case 1:
      return [String.raw`p_{world} = M\,p_{local} = ${vectorTex(trace.world)}`]
    case 2:
      return [
        String.raw`p_{view} = V\,p_{world} = ${vectorTex(trace.view)}`,
        String.raw`\text{depth} = -z_v = ${texNumber(trace.depth)}`,
      ]
    case 3:
      return [String.raw`p_{clip} = P\,p_{view} = ${vectorTex(trace.clip)},\quad w_c = ${view.projection === 'perspective' ? '-z_v' : '1'}`]
    case 4:
      return [
        String.raw`-w_c \le x_c, y_c, z_c \le w_c,\quad w_c = ${texNumber(trace.clip[3])}`,
        String.raw`(x_c, y_c, z_c) = ${tupleTex(trace.clip.slice(0, 3))}\ \Rightarrow\ ${trace.inside ? String.raw`\text{inside}` : String.raw`\text{fails } ${trace.failing.join(', ')}`}`,
      ]
    case 5:
      return trace.ndc
        ? [String.raw`p_{ndc} = \left(\tfrac{x_c}{w_c}, \tfrac{y_c}{w_c}, \tfrac{z_c}{w_c}\right) = ${tupleTex(trace.ndc, 3)}`]
        : [String.raw`w_c = ${texNumber(trace.clip[3])} \le 0\ \Rightarrow\ \text{no division}`]
    case 6:
      return [
        String.raw`x_s = \tfrac{x_n + 1}{2}\,${W},\quad y_s = \tfrac{1 - y_n}{2}\,${H},\quad z_{buf} = \tfrac{z_n + 1}{2}`,
        trace.screen
          ? String.raw`(x_s, y_s, z_{buf}) = ${tupleTex([trace.screen.x, trace.screen.y, trace.screen.z], 3)}`
          : String.raw`\text{clipped: no direct screen position}`,
      ]
    default: {
      const sample = view.ownership?.sample
      const lines = [
        String.raw`E(a, b, p) = (p_x - a_x)(b_y - a_y) - (p_y - a_y)(b_x - a_x)`,
        String.raw`\text{covered} \iff E_0, E_1, E_2 \ge 0\ (\text{top-left on } 0),\qquad z = \lambda_0 z_A + \lambda_1 z_B + \lambda_2 z_C`,
      ]
      if (sample) {
        lines.push(String.raw`(E_0, E_1, E_2) = ${tupleTex(sample.edges)},\quad (\lambda_0, \lambda_1, \lambda_2) = ${tupleTex(sample.barycentric, 3)}`)
        lines.push(String.raw`z_T = ${texNumber(sample.z, 4)}\ \text{wins} \iff z_T < Z[x, y]`)
      }
      return lines
    }
  }
}

export function PipelineInsight({ view }: { view: PipelineView }) {
  const trace = view.traces[view.vertex]
  return (
    <>
      <h3>One vertex, one chain of matrices</h3>
      <p>
        Column vectors multiply from the right: the model matrix places the cube, the view matrix moves the world in front of the
        camera looking down −Z, and the projection matrix produces homogeneous clip coordinates. {vertexLabel(view.vertex)} starts at{' '}
        {formatTuple(trace.local, 0)}.
      </p>
      <Formula math={String.raw`p_{clip} = P \cdot V \cdot M \cdot p_{local},\qquad M = T \cdot R \cdot S`} />
      <Formula math={String.raw`M = ${matrixTex(view.model)}`} />
      <Formula math={String.raw`V = ${matrixTex(view.camera.view)}`} />
      <Formula math={String.raw`P_{${view.projection === 'perspective' ? 'persp' : 'ortho'}} = ${matrixTex(view.camera.projection, 3)}`} />
      <h3>Step {view.step}</h3>
      {stepFormulas(view).map(math => <Formula key={math} math={math} />)}
    </>
  )
}

export function ParallelInsight({ state }: { state: PipelineState }) {
  const total = vertexTransforms(state.cubes)
  return (
    <>
      <h3>Independent vertex work</h3>
      <p>
        Every cube i has its own model matrix and every corner k is transformed on its own; no product depends on another, so they
        can run in any order or all at once and still give the same frame.
      </p>
      <Formula math={String.raw`p'_{i,k} = P \cdot V \cdot M_i \cdot v_k,\qquad i < N,\ k < 8\ \Rightarrow\ 8N = ${formatCount(total)}`} />
      <Formula
        math={String.raw`\text{ticks}_{seq} = 8N = ${parallelTicks(state.cubes, 'seq', state.batch)},\qquad \text{ticks}_{batch} = \left\lceil \tfrac{8N}{B} \right\rceil = ${parallelTicks(state.cubes, 'batch', state.batch)}\ (B = ${state.batch})`}
      />
      <p>{PARALLEL_DISCLAIMER}</p>
    </>
  )
}
