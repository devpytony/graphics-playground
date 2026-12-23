import { memo, useState } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { newTab } from '../../../components/newTab'
import { traceBresenham } from '../algorithms/bresenham'
import type { ClippingScene, DrawingScene, RasterScene } from '../rendering/scene'

const Formula = memo(function Formula({ math }: { math: string }) {
  return <div className="raster-formula" dangerouslySetInnerHTML={{ __html: katex.renderToString(math) }} />
})

function DrawingMath({ scene, step }: { scene: DrawingScene; step: number }) {
  const line = scene.mode === 'line' ? scene : scene.segments[Math.max(0, step - 1)]
  const trace = scene.mode === 'line' ? scene.trace : traceBresenham(line.a, line.b)
  const { dMajor, dMinor, d0, incStraight, incDiagonal } = trace
  const dx = line.b.x - line.a.x
  const dy = line.b.y - line.a.y
  return (
    <>
      <h3>Bresenham’s integer decision</h3>
      {scene.mode !== 'line' && <p>Each segment uses the same integer rule. Showing segment {Math.max(1, step)}.</p>}
      {dx === 0
        ? <p>{dy === 0 ? 'A and B coincide. Plot one pixel.' : 'The line is vertical, so the slope is undefined.'}</p>
        : <Formula math={String.raw`m=\frac{y_B-y_A}{x_B-x_A}=\frac{${dy}}{${dx}}`} />}
      <p>
        Advance one cell on the {trace.xMajor ? 'x' : 'y'} axis per step.
        The decision parameter tracks the accumulated error using only integers.
      </p>
      <Formula math={String.raw`d_0=2\,d_{\rm minor}-d_{\rm major}=2\cdot${dMinor}-${dMajor}=${d0}`} />
      {dMinor > 0 && (
        <>
          <p>For a negative value, go straight. Otherwise, move diagonally along both axes.</p>
          <Formula math={String.raw`d_{k+1}=\begin{cases}d_k+${incStraight}&d_k<0\\d_k${incDiagonal || '+0'}&d_k\ge 0\end{cases}`} />
          <p>At a tie, the diagonal wins in the direction from A to B. Reversing the line can select the other neighbor.</p>
        </>
      )}
      {scene.mode === 'line' && <Formula math={`d_{${step}}=${trace.steps[step].dAfter}`} />}
      <a href="https://en.wikipedia.org/wiki/Bresenham%27s_line_algorithm" {...newTab}>Bresenham’s line algorithm on Wikipedia</a>
    </>
  )
}

function ClippingMath({ scene, step }: { scene: ClippingScene; step: number }) {
  if (scene.mode === 'rectangle') {
    const { codeA, codeB } = scene.trace.steps[step]
    const bits = (value: number) => value.toString(2).padStart(4, '0')
    return (
      <>
        <h3>Cohen–Sutherland outcodes</h3>
        <p>The four bits mark Top, Bottom, Right and Left, in that order. A point on a boundary is inside.</p>
        <Formula math={`A=${bits(codeA)}_2,\\quad B=${bits(codeB)}_2`} />
        <Formula math={`A\\lor B=${bits(codeA | codeB)}_2,\\quad A\\land B=${bits(codeA & codeB)}_2`} />
        <p>Accept if the bitwise OR is zero. Reject if the AND is nonzero. Otherwise, intersect the first outside endpoint with its highest-priority boundary and repeat.</p>
        <a href="https://en.wikipedia.org/wiki/Cohen%E2%80%93Sutherland_algorithm" {...newTab}>Cohen–Sutherland on Wikipedia</a>
      </>
    )
  }

  const frame = scene.trace.steps[step]
  return (
    <>
      <h3>Cyrus–Beck half-planes</h3>
      <p>Each counterclockwise edge has a left-facing inward normal. Keep the parameters on the inside of all four edges.</p>
      <Formula math={String.raw`P(t)=A+tD,\quad D=B-A`} />
      <Formula math={String.raw`N_i=(-e_y,e_x),\quad N_i\cdot(P(t)-V_i)\ge 0`} />
      <Formula math={String.raw`t_{\rm hit}=-\frac{N_i\cdot(A-V_i)}{N_i\cdot D}`} />
      <p>A positive denominator raises the entry bound; a negative one lowers the exit bound. A parallel segment is rejected only if it lies outside the edge.</p>
      {frame.kind === 'edge' && (
        <Formula math={`N_{${frame.edgeIndex}}=(${frame.normal.x},${frame.normal.y}),\\quad N_{${frame.edgeIndex}}\\cdot D=${frame.denom}`} />
      )}
      <Formula math={`[t_{\\rm enter},t_{\\rm leave}]=[${frame.tEnter.toFixed(4)},${frame.tLeave.toFixed(4)}]`} />
      <p>Entry past exit means rejection. Equal bounds within 10⁻⁹ mark a single-point touch.</p>
      <a href="https://en.wikipedia.org/wiki/Cyrus%E2%80%93Beck_algorithm" {...newTab}>Cyrus–Beck on Wikipedia</a>
    </>
  )
}

export function RasterMathInsight({ scene, step }: { scene: RasterScene; step: number }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="disclosure raster-insight" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Mathematical Insight</summary>
      {open && (
        <div className="raster-insight-content">
          {scene.mode === 'rectangle' || scene.mode === 'freeform'
            ? <ClippingMath scene={scene} step={step} />
            : <DrawingMath scene={scene} step={step} />}
        </div>
      )}
    </details>
  )
}
