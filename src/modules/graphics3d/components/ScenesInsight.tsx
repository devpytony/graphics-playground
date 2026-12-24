import { formatTuple } from '../format'
import {
  EXPLODED_GAIN, EXPLODED_LOCAL_SPIN, EXPLODED_PIECE_PITCH, EXPLODED_SPIN, EXPLODED_TILT, HELIX_HEIGHT, HELIX_SPIN, TRACKED_PIECE,
  TUNNEL_RATE, TUNNEL_SPACING, TUNNEL_SPIN, TUNNEL_START_Z, explodeAt, helixPair, pieceCenter, pieceGrid, tunnelCube,
} from '../scenes/compositions'
import { CUBE_PITCH_RATIO, WAVE_PARITY_TONE, WAVE_PATTERN_LABELS, WAVE_SPAN, waveCellColor, waveFloor, waveHeight, wavePitch } from '../scenes/cubeWave'
import { formatCount } from '../scenes/parallelSim'
import type { SceneId, ScenesState, WaveGrid, WavePattern } from '../types'
import { Formula, texNumber, tupleTex } from './ThreeDMathInsight'

export const SCENES_INSIGHT_HINTS: Record<SceneId, string> = {
  wave: 'Height y = A · h(u, v, t) and the palette color both come from one wave value per cell',
  tunnel: 'The perspective divide shrinks equal cubes into a receding tunnel',
  helix: 'Two strands on one helix, offset by 180°',
  exploded: 'Local radial travel of one piece versus the whole-cube rotation',
}

const PATTERN_TEX: Record<WavePattern, string> = {
  linear: String.raw`h = \sin(f\,u\,\pi - t)`,
  radial: String.raw`r = \sqrt{u^2 + v^2},\quad h = \sin(f\,r\,\pi - t)`,
  interference: String.raw`r_{1,2} = \sqrt{(u \mp 0.45)^2 + v^2},\quad h = \tfrac{1}{2}\big(\sin(f\,r_1\pi - t) + \sin(f\,r_2\pi - t)\big)`,
  spiral: String.raw`r = \sqrt{u^2 + v^2},\ \theta = \operatorname{atan2}(v, u),\quad h = \sin(f\,r\,\pi + 2\theta - t)`,
}

/** Hex color for TeX text mode, where a bare `#` is a parse error. */
function hexTex(rgb: number): string {
  return String.raw`\#${rgb.toString(16).padStart(6, '0')}`
}

function WaveInsight({ state, grid, t }: { state: ScenesState; grid: WaveGrid; t: number }) {
  const index = Math.floor((3 * (grid - 1)) / 4)
  const u = (index / (grid - 1)) * 2 - 1
  const h = waveHeight(state.pattern, u, u, t, state.frequency)
  const pitch = wavePitch(grid)
  return (
    <>
      <h3>{WAVE_PATTERN_LABELS[state.pattern]}: one height per grid cell</h3>
      <p>
        Cell (i<sub>x</sub>, i<sub>z</sub>) of the {grid} × {grid} grid maps to u, v ∈ [−1, 1]. The pattern gives a normalized height h ∈ [−1, 1]
        at time t. The unit cube is scaled into a column whose top face sits at y = A · h and whose base stays on the shared floor one cube
        edge below −A, so a cell at the trough is exactly one cube. The same h picks the palette color.
      </p>
      <Formula math={String.raw`u = \frac{2\,i_x}{N - 1} - 1,\quad v = \frac{2\,i_z}{N - 1} - 1,\qquad ${PATTERN_TEX[state.pattern]}`} />
      <Formula math={String.raw`y_{top} = A\,h,\quad y_{floor} = -A - e,\quad M = T\!\left(x,\ \tfrac{y_{top} + y_{floor}}{2},\ z\right) S\!\left(\tfrac{e}{2},\ \tfrac{y_{top} - y_{floor}}{2},\ \tfrac{e}{2}\right)`} />
      <Formula math={String.raw`C = \text{palette}\!\left(\tfrac{h + 1}{2}\right) \cdot \begin{cases} 1 & i_x + i_z \text{ even} \\ ${WAVE_PARITY_TONE} & i_x + i_z \text{ odd} \end{cases}`} />
      <p>Live sample, cell ({index}, {index}) at t = {t.toFixed(2)} s:</p>
      <Formula
        math={String.raw`u = v = ${texNumber(u, 3)},\ f = ${texNumber(state.frequency)}\ \Rightarrow\ h = ${texNumber(h, 3)},\ y_{top} = ${texNumber(state.amplitude)} \cdot h = ${texNumber(state.amplitude * h, 3)},\ \text{height} = ${texNumber(state.amplitude * h - waveFloor(state.amplitude, grid), 3)},\ C = \texttt{${hexTex(waveCellColor(state.palette, h, index, index))}}`}
      />
      <h3>Why every column stays readable without lighting</h3>
      <p>
        The grid always spans {WAVE_SPAN} world units, so the pitch is {WAVE_SPAN} / N and each column is {CUBE_PITCH_RATIO} of it wide (a 22% gap).
        Faces reuse the base color with fixed tone multipliers instead of a light source, and a checkerboard parity tone keeps neighboring
        walls apart in Solid mode.
      </p>
      <Formula math={String.raw`p = \frac{${WAVE_SPAN}}{${grid}} = ${texNumber(pitch, 3)},\quad e = ${CUBE_PITCH_RATIO}\,p = ${texNumber(CUBE_PITCH_RATIO * pitch, 3)}`} />
      <Formula math={String.raw`C_{+Y} = 1.00\,C,\quad C_{+X, +Z} = 0.78\,C,\quad C_{-X,-Z} = 0.58\,C,\quad C_{-Y} = 0.42\,C`} />
      <p>{formatCount(grid * grid)} cubes × 8 vertices = {formatCount(grid * grid * 8)} vertex transforms per frame, all written into one reusable typed-array batch.</p>
    </>
  )
}

function TunnelInsight({ state, t }: { state: ScenesState; t: number }) {
  const nearest = Array.from({ length: state.count }, (_, k) => tunnelCube(k, state, t)).reduce((best, cube) => (cube.depth < best.depth ? cube : best))
  return (
    <>
      <h3>Concentric cubes sliding along −Z</h3>
      <p>
        Cube k sits in slot d<sub>k</sub>(t) ∈ [0, N). Slots advance toward the eye and wrap from the far end, while each cube rolls by the
        twist per slot plus a slow constant spin.
      </p>
      <Formula math={String.raw`d_k(t) = (k - ${TUNNEL_RATE}\,t) \bmod N,\quad z_k = ${texNumber(TUNNEL_START_Z, 1)} - ${TUNNEL_SPACING}\,d_k,\quad \phi_k = ${state.twist}^\circ d_k + ${TUNNEL_SPIN}^\circ\,t`} />
      <Formula math={String.raw`\text{nearest: } d = ${texNumber(nearest.depth)},\ z = ${texNumber(nearest.z)},\ \phi = ${texNumber(nearest.roll, 1)}^\circ`} />
      <h3>Why it reads as a tunnel</h3>
      <p>
        Every cube has the same size. Perspective divides x and y by the distance in front of the eye, so far cubes shrink toward the vanishing
        point; the orthographic projection drops that divide and all cubes overlap at one size.
      </p>
      <Formula math={String.raw`x_s = \frac{f\,x_v}{-z_v}\ \ (\text{perspective}),\qquad x_s = \frac{x_v}{h_{ortho}}\ \ (\text{orthographic})`} />
    </>
  )
}

function HelixInsight({ state, t }: { state: ScenesState; t: number }) {
  const settings = { pairs: state.count, turns: state.turns, radius: state.radius, palette: state.palette }
  const top = helixPair(state.count - 1, settings, t)
  return (
    <>
      <h3>Two strands, one helix</h3>
      <p>
        Pair i places strand A at angle θ and strand B at θ + 180° on a circle of radius r, at height y along the {HELIX_HEIGHT}-unit axis. The
        whole helix spins at {HELIX_SPIN}°/s; a thin connector bar joins each pair.
      </p>
      <Formula math={String.raw`s = \frac{i}{N - 1},\quad \theta = 360^\circ \cdot ${texNumber(state.turns)}\,s + ${HELIX_SPIN}^\circ\,t,\quad y = (s - 0.5) \cdot ${HELIX_HEIGHT}`} />
      <Formula math={String.raw`A = (r\cos\theta,\ y,\ r\sin\theta),\qquad B = (-r\cos\theta,\ y,\ -r\sin\theta),\quad r = ${texNumber(state.radius)}`} />
      <Formula math={String.raw`\text{top pair: } \theta = ${texNumber(top.angle % 360, 1)}^\circ,\ A = ${tupleTex(top.a)},\ B = ${tupleTex(top.b)}`} />
      <p>The Side camera shows the strands crossing; Top-Down collapses the height and reveals both strands on one circle.</p>
    </>
  )
}

function ExplodedInsight({ state, t }: { state: ScenesState; t: number }) {
  const explode = state.explode ?? explodeAt(t)
  const grid = pieceGrid(TRACKED_PIECE)
  const assembled = pieceCenter(TRACKED_PIECE, 0)
  const current = pieceCenter(TRACKED_PIECE, explode)
  const travel = Math.hypot(current[0] - assembled[0], current[1] - assembled[1], current[2] - assembled[2])
  const spin = (EXPLODED_SPIN * t + 25) % 360
  return (
    <>
      <h3>Local radial travel</h3>
      <p>
        Piece g = {formatTuple(grid, 0)} moves along its own grid direction, scaled by the separation e, and spins locally by up to{' '}
        {EXPLODED_LOCAL_SPIN}°. Its slot stays on the straight orange line.
      </p>
      <Formula math={String.raw`c_g(e) = g \cdot ${texNumber(EXPLODED_PIECE_PITCH, 3)}\,(1 + ${EXPLODED_GAIN}\,e)${state.explode === null ? String.raw`,\quad e(t) = \tfrac{1}{2} - \tfrac{1}{2}\cos\tfrac{2\pi t}{6}` : ''}`} />
      <Formula math={String.raw`e = ${texNumber(explode)}:\ c_g = ${tupleTex(current)},\quad |c_g(e) - c_g(0)| = ${texNumber(travel, 3)}`} />
      <h3>Whole-cube rotation</h3>
      <p>
        All 27 pieces share one rotation R<sub>whole</sub>(t): a fixed {EXPLODED_TILT}° tilt and a spin of {EXPLODED_SPIN}°/s around +Y. The dashed
        circle is where the tracked slot would travel under that rotation alone.
      </p>
      <Formula math={String.raw`M_g = R_{whole}(t)\; T(c_g(e))\; R_{local}(e)\; S(0.3),\qquad \psi(t) = ${EXPLODED_SPIN}^\circ\,t + 25^\circ = ${texNumber(spin, 1)}^\circ`} />
    </>
  )
}

export function ScenesInsight({ state, grid, t }: { state: ScenesState; grid: WaveGrid; t: number }) {
  switch (state.scene) {
    case 'wave':
      return <WaveInsight state={state} grid={grid} t={t} />
    case 'tunnel':
      return <TunnelInsight state={state} t={t} />
    case 'helix':
      return <HelixInsight state={state} t={t} />
    case 'exploded':
      return <ExplodedInsight state={state} t={t} />
  }
}
