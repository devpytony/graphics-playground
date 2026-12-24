import { memo, useState, type ReactNode } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { Link } from 'react-router-dom'
import type { GeometryTab, OrbitsMode } from '../types'

const Formula = memo(function Formula({ math }: { math: string }) {
  return (
    <div
      className="fractal-formula"
      tabIndex={0}
      dangerouslySetInnerHTML={{ __html: katex.renderToString(math, { throwOnError: false, displayMode: true }) }}
    />
  )
})

export type InsightTopic = { workbench: 'mandelbrot-julia' } | { workbench: 'orbits'; mode: OrbitsMode } | { workbench: 'geometry'; tab: GeometryTab }

function EscapeInsight() {
  return (
    <>
      <h3>One rule, two pictures</h3>
      <Formula math={String.raw`z_{n+1} = z_n^2 + c`} />
      <p>
        The Mandelbrot set colors every parameter c by the orbit of z₀ = 0. A filled Julia set fixes c and colors every starting
        point z₀. A point is drawn as interior when its orbit has not left |z| ≤ 2 within the iteration limit.
      </p>
      <h3>Connected set or Fatou dust</h3>
      <p>
        The filled Julia set for c is connected exactly when c belongs to the Mandelbrot set. Outside it, the set breaks into
        Fatou dust: uncountably many pieces with no area.
      </p>
      <h3>Smooth coloring</h3>
      <Formula math={String.raw`\nu = n + 1 - \log_2 \log_2 |z_n|, \qquad R = 256`} />
      <p>Discrete coloring uses the integer n and shows contour bands; ν changes continuously across them.</p>
      <h3>The main cardioid is an epicycloid</h3>
      <Formula math={String.raw`c(t) = \tfrac{1}{2}e^{it} - \tfrac{1}{4}e^{2it}`} />
      <Formula math={String.raw`x(t) = (R + r)\cos t - r\cos\!\Big(\tfrac{R + r}{r}t\Big),\quad y(t) = (R + r)\sin t - r\sin\!\Big(\tfrac{R + r}{r}t\Big)`} />
      <p>With R = r = 1/4 these are the same curve, the boundary of the main cardioid, with its cusp at c = 0.25.</p>
      <Link className="fractal-insight-link" to="/curves/epicycloid">Draw it with rolling circles in Epicycloid <span aria-hidden="true">→</span></Link>
      <h3>Finite precision</h3>
      <p>
        Neighbouring pixels differ by the pixel step Δx. When Δx falls below the spacing of representable numbers around c (about
        6 × 10⁻⁸ for binary32 and 1.1 × 10⁻¹⁶ for binary64 near −0.74), columns collapse into identical orbits and blocks appear.
      </p>
      <h3>Misiurewicz points</h3>
      <p>
        When the orbit of 0 falls into a repeating cycle after a few steps, the Mandelbrot set near c and the Julia set near z = c
        look alike up to scaling and rotation (Tan Lei’s theorem).
      </p>
    </>
  )
}

function OrbitInsight({ mode }: { mode: OrbitsMode }) {
  return (
    <>
      {mode === 'complex' && (
        <>
          <h3>Geometry of complex operations</h3>
          <Formula math={String.raw`iz = i(x + iy) = -y + ix`} />
          <Formula math={String.raw`z^2 = r^2 e^{2i\theta} \quad\text{for}\quad z = re^{i\theta}`} />
          <p>Adding i moves a point up, multiplying by i turns it 90° counter-clockwise, and squaring doubles its angle while squaring its distance from 0.</p>
        </>
      )}
      <h3>Why |z| &gt; 2 guarantees escape</h3>
      <Formula math={String.raw`|z_{n+1}| \ge |z_n|^2 - |c| \ge |z_n|\,(|z_n| - 1) > |z_n| \quad (|z_n| > 2,\ |z_n| \ge |c|)`} />
      <p>
        Each further step multiplies the modulus by more than |z_n| − 1 &gt; 1, so the orbit runs off to infinity. If |c| &gt; 2,
        z₁ = c is already outside and the same argument applies.
      </p>
      <h3>Four destinies</h3>
      <p>c = 0 stays fixed, c = −1 alternates with period 2, c = 1 escapes, and c ≈ −0.122561 + 0.744862i cycles through a triangle of three points (Douady’s Rabbit).</p>
      {mode === 'patience' && (
        <>
          <h3>Slowing down at the cusp</h3>
          <Formula math={String.raw`c = \tfrac14 + \varepsilon,\; z = \tfrac12 + w \;\Rightarrow\; w_{n+1} = w_n + w_n^2 + \varepsilon`} />
          <Formula math={String.raw`\frac{dw}{dn} \approx w^2 + \varepsilon \;\Rightarrow\; N \approx \frac{\pi}{\sqrt{\varepsilon}},\qquad N\sqrt{c - 0.25} \to \pi`} />
          <p>The orbit squeezes through a narrow channel near ½. Each hundredfold smaller ε makes it take ten times longer to get out.</p>
        </>
      )}
    </>
  )
}

function GeometryInsight({ tab }: { tab: GeometryTab }) {
  if (tab === 'coastlines') {
    return (
      <>
        <h3>Richardson’s ruler</h3>
        <Formula math={String.raw`L(s) \approx M s^{1 - D}`} />
        <p>
          Walk a ruler of length s along the coast: each step ends where the path first reaches distance s. On a log-log plot of L
          against 1/s the slope is D − 1. A smooth coast stays near D = 1; a fjord coast climbs much faster.
        </p>
        <p>
          The measurement stops being meaningful below about twice the typical vertex spacing: the 1:10m map simply holds no finer
          detail. Source: Natural Earth 1:10m coastline (public domain), Sarpi → Psou and Bergen → Ålesund.
        </p>
      </>
    )
  }
  if (tab === 'koch') {
    return (
      <>
        <h3>Koch snowflake</h3>
        <Formula math={String.raw`N_n = 3 \cdot 4^n,\quad P_n = 3\left(\tfrac43\right)^n,\quad A_n = A_0\left(1 + \tfrac35\left(1 - \left(\tfrac49\right)^n\right)\right) < \tfrac85 A_0`} />
        <p>The perimeter grows without bound while the area stays finite.</p>
        <h3>Box counting</h3>
        <Formula math={String.raw`N(\varepsilon) \propto \varepsilon^{-D}, \qquad D_{\text{Koch}} = \frac{\log 4}{\log 3} \approx 1.26,\quad D_{\text{Sierpiński}} = \frac{\log 3}{\log 2} \approx 1.58`} />
        <p>Count the grid boxes a shape passes through at several box sizes; the log-log slope estimates its dimension.</p>
      </>
    )
  }
  return (
    <>
      <h3>Three roads to one triangle</h3>
      <p>Removing middle triangles, shading the odd entries of Pascal’s Triangle (C(n, k) is odd exactly when k’s bits are a subset of n’s), and the Chaos Game all approach the same Sierpiński Triangle.</p>
      <h3>Iterated function systems</h3>
      <Formula math={String.raw`\begin{bmatrix}x'\\y'\end{bmatrix} = \begin{bmatrix}a & b\\c & d\end{bmatrix}\begin{bmatrix}x\\y\end{bmatrix} + \begin{bmatrix}e\\f\end{bmatrix}`} />
      <p>
        Apply one randomly chosen map after another. Contracting maps pull every start toward the same attractor, so the Chaos Game
        and the Barnsley Fern share this engine. A seeded pseudo-random generator makes each run reproducible.
      </p>
    </>
  )
}

export function FractalMathInsight({ topic }: { topic: InsightTopic }) {
  const [open, setOpen] = useState(false)
  let content: ReactNode = null
  if (open) {
    content = topic.workbench === 'mandelbrot-julia'
      ? <EscapeInsight />
      : topic.workbench === 'orbits' ? <OrbitInsight mode={topic.mode} /> : <GeometryInsight tab={topic.tab} />
  }
  return (
    <details className="disclosure fractal-insight" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Mathematical Insight</summary>
      {open && <div className="fractal-insight-content">{content}</div>}
    </details>
  )
}
