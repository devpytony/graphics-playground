import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useReducedMotion } from '../components/useCurveAnimation'
import { FractalInspector } from '../modules/fractals/components/FractalInspector'
import { FractalMathInsight } from '../modules/fractals/components/FractalMathInsight'
import { FractalHeading } from '../modules/fractals/components/FractalNav'
import { FractalShareTools } from '../modules/fractals/components/FractalShareTools'
import { FractalStage } from '../modules/fractals/components/FractalStage'
import { GeometryControls } from '../modules/fractals/components/GeometryControls'
import {
  BoxCountingCanvas, BoxPlot, COAST_COLORS, ChaosCanvas, CoastMap, FernCanvas, GeometricSierpinski, KochCanvas, PascalSierpinski,
  RichardsonPlot, fernBounds, walkFor,
} from '../modules/fractals/components/GeometryStage'
import { useAnimationLoop, useDocumentVisible } from '../modules/fractals/components/hooks'
import '../modules/fractals/components/fractals.css'
import { BOX_SHAPE_LABELS, THEORETICAL_DIMENSION, boxCount, boxDimension } from '../modules/fractals/geometry/boxCounting'
import { coastlineContours, type CoastlineContour } from '../modules/fractals/geometry/coastlineData'
import { contourLengthKm, richardson } from '../modules/fractals/geometry/coastlines'
import { barnsleyFern, chaosGame, normalizeProbabilities, type IfsRun } from '../modules/fractals/geometry/ifs'
import { TRIANGLE_AREA, snowflakeArea, snowflakePerimeter, snowflakeSegments } from '../modules/fractals/geometry/koch'
import { defaultGeometryState } from '../modules/fractals/presets'
import { geometryHref, parseGeometryShare } from '../modules/fractals/sharing'
import type { ChaosMode, GeometryState, GeometryTab } from '../modules/fractals/types'

/** Seconds to accumulate the whole point cloud. */
const ACCUMULATION_SECONDS = 4

const coastFits = new Map(coastlineContours.map(contour => [contour.id, richardson(contour.points)]))

const count = (value: number) => value.toLocaleString('en-US')

function initialState(search: string): { state: GeometryState; error: string } {
  const shared = parseGeometryShare(search)
  if (!shared.ok) return { state: defaultGeometryState(), error: shared.error }
  return { state: shared.value, error: '' }
}

const chord = ({ points }: CoastlineContour) => {
  const [first, last] = [points[0], points[points.length - 1]]
  return Math.hypot(last[0] - first[0], last[1] - first[1])
}

const degrees = (value: number, positive: string) => `${value.toFixed(2)}°${positive}`

function CoastTable({ contours, ruler }: { contours: readonly CoastlineContour[]; ruler: number }) {
  return (
    <table className="fractal-table fractal-coast-table">
      <caption>Divider walk with a {ruler} km ruler</caption>
      <thead>
        <tr>
          <th scope="col">Coast</th><th scope="col">Steps</th><th scope="col">Rest</th>
          <th scope="col">Length</th><th scope="col">D</th>
        </tr>
      </thead>
      <tbody>
        {contours.map(contour => {
          const walk = walkFor(contour, ruler)
          return (
            <tr key={contour.id}>
              <th scope="row" style={{ color: COAST_COLORS[contour.id] }}>{contour.name}</th>
              <td>{walk.steps}</td>
              <td>{walk.remainderKm.toFixed(1)} km</td>
              <td>{walk.totalKm.toFixed(1)} km</td>
              <td>{coastFits.get(contour.id)!.dimension.toFixed(3)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function CoastProvenance({ contours }: { contours: readonly CoastlineContour[] }) {
  return (
    <section className="fractal-provenance" aria-label="Map data and method">
      <p>
        The divider walk depends on where each step lands, so neighbouring rulers can differ; the trend across the ruler steps is what
        reveals the roughness.
      </p>
      <p>
        Source: Natural Earth 1:10m coastline (public domain), version 5.1.2; lengths in kilometres. Full contour lengths:{' '}
        {contours.map(contour => `${contour.name} ${contourLengthKm(contour.points).toFixed(0)} km`).join(', ')}.
      </p>
      <ul>
        {contours.map(contour => (
          <li key={contour.id}>
            {contour.name}: {contour.from.name} ({degrees(contour.from.lat, 'N')}, {degrees(contour.from.lon, 'E')}) → {contour.to.name} (
            {degrees(contour.to.lat, 'N')}, {degrees(contour.to.lon, 'E')}), {chord(contour).toFixed(0)} km chord
          </li>
        ))}
      </ul>
    </section>
  )
}

export function FractalGeometryPage() {
  const { search } = useLocation()
  const reducedMotion = useReducedMotion()
  const visible = useDocumentVisible()
  const [initial] = useState(() => initialState(search))
  const [error, setError] = useState(initial.error)
  const [state, setState] = useState(initial.state)
  /** Points drawn so far; `null` shows the whole cloud. */
  const [progress, setProgress] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)

  const chaosRun = useMemo(
    () => chaosGame({ vertices: state.vertices, ratio: state.ratio, rule: state.rule, points: state.points, seed: state.seed }),
    [state.vertices, state.ratio, state.rule, state.points, state.seed],
  )
  const fernRun = useMemo(() => barnsleyFern(state.fern, state.points, state.seed), [state.fern, state.points, state.seed])
  const run: IfsRun = state.mode === 'fern' ? fernRun : chaosRun
  const total = state.points
  const shown = progress === null ? total : Math.min(total, Math.round(progress))

  const stop = useCallback(() => setPlaying(false), [])
  useEffect(() => {
    if (!visible || reducedMotion) stop()
  }, [visible, reducedMotion, stop])

  useAnimationLoop(playing, seconds => setProgress(current => (current ?? 0) + seconds * total / ACCUMULATION_SECONDS))
  useEffect(() => {
    if (progress !== null && progress >= total) {
      setPlaying(false)
      setProgress(null)
    }
  }, [progress, total])

  /** Parameter changes show the finished result; playback restarts only on request. */
  const change = useCallback((patch: Partial<GeometryState>) => {
    setError('')
    setPlaying(false)
    setProgress(null)
    setState(current => ({ ...current, ...patch }))
  }, [])

  function selectTab(tab: GeometryTab) {
    setError('')
    setPlaying(false)
    setProgress(null)
    setState(defaultGeometryState(tab))
  }

  function selectMode(mode: ChaosMode) {
    if (mode === state.mode) return
    setError('')
    setState(defaultGeometryState('chaos', mode))
    // A newly chosen attractor grows point by point, unless motion is reduced.
    setProgress(reducedMotion ? null : 0)
    setPlaying(!reducedMotion)
  }

  function togglePoints() {
    if (playing) {
      setPlaying(false)
      return
    }
    if (progress === null) setProgress(0)
    setPlaying(true)
  }

  const contours = coastlineContours.filter(contour => state.coast === 'both' || contour.id === state.coast)
  const belowFloor = contours.filter(contour => state.rulerKm < coastFits.get(contour.id)!.floorKm)
  const showsChaos = state.tab === 'chaos' && state.mode === 'sierpinski' && (state.sview === 'chaos' || state.sview === 'compare')
  const accumulates = showsChaos || (state.tab === 'chaos' && state.mode === 'fern')
  const boxes = state.tab === 'koch' && state.boxCounting ? boxCount(state.shape, state.grid) : 0
  const diverges = state.mode === 'fern' && fernBounds(fernRun) === null

  return (
    <section className="panel workbench" aria-labelledby="workbench-title">
      <FractalHeading workbench="geometry" />
      {error && <p className="share-error field-error" role="alert">{error}</p>}
      <div className="workbench-grid">
        <div className="workbench-main">
          <FractalStage>
            {state.tab === 'coastlines' && (
              <div className={`fractal-coasts ${contours.length > 1 ? '' : 'fractal-coasts-solo'}`}>
                {contours.map(contour => (
                  <CoastMap key={contour.id} contour={contour} all={coastlineContours} walk={walkFor(contour, state.rulerKm)} />
                ))}
              </div>
            )}
            {state.tab === 'koch' && (state.boxCounting
              ? <BoxCountingCanvas shape={state.shape} grid={state.grid} />
              : <KochCanvas iterations={state.iterations} />)}
            {state.tab === 'chaos' && (state.mode === 'fern' ? (
              <div className="fractal-canvas-box fractal-fern"><FernCanvas run={fernRun} shown={shown} /></div>
            ) : (
              <div className={`fractal-constructions ${state.sview === 'compare' ? '' : 'fractal-constructions-solo'}`}>
                {(state.sview === 'geometric' || state.sview === 'compare') && (
                  <figure><div className="fractal-canvas-box"><GeometricSierpinski depth={state.depth} /></div><figcaption>Geometric subdivision</figcaption></figure>
                )}
                {(state.sview === 'pascal' || state.sview === 'compare') && (
                  <figure><div className="fractal-canvas-box"><PascalSierpinski rows={state.rows} /></div><figcaption>Pascal’s Triangle mod 2</figcaption></figure>
                )}
                {(state.sview === 'chaos' || state.sview === 'compare') && (
                  <figure>
                    <div className="fractal-canvas-box">
                      <ChaosCanvas run={chaosRun} shown={shown} vertices={state.vertices} colorMode={state.colorMode} />
                    </div>
                    <figcaption>Chaos Game</figcaption>
                  </figure>
                )}
              </div>
            ))}
          </FractalStage>

          {state.tab === 'coastlines' && (
            <>
              <FractalInspector badges={[
                { text: `Ruler s = ${state.rulerKm} km`, tone: 'orange' },
                belowFloor.length
                  ? { text: 'Map resolution limit reached', tone: 'danger' }
                  : { text: 'Above the map resolution floor', tone: 'success' },
              ]}>
                {belowFloor.map(contour => (
                  <p key={contour.id} className="field-error">
                    {contour.name}: map resolution limit reached — below ~{coastFits.get(contour.id)!.floorKm.toFixed(1)} km this contour has
                    no finer detail.
                  </p>
                ))}
                <CoastTable contours={contours} ruler={state.rulerKm} />
              </FractalInspector>
              <RichardsonPlot
                ruler={state.rulerKm}
                series={contours.map(contour => ({ contour, fit: coastFits.get(contour.id)!, walk: walkFor(contour, state.rulerKm) }))}
              />
              <CoastProvenance contours={contours} />
            </>
          )}

          {state.tab === 'koch' && (state.boxCounting ? (
            <>
              <FractalInspector badges={[
                { text: BOX_SHAPE_LABELS[state.shape], tone: 'accent' },
                { text: `Grid ${state.grid} × ${state.grid}`, tone: 'muted' },
                { text: `${count(boxes)} occupied boxes`, tone: 'orange' },
              ]}>
                <p>
                  Box-counting estimate D ≈ {boxDimension(state.shape).dimension.toFixed(2)} from grids 4–64, against the theoretical{' '}
                  {THEORETICAL_DIMENSION[state.shape].toFixed(2)}.
                </p>
              </FractalInspector>
              <BoxPlot shape={state.shape} grid={state.grid} />
            </>
          ) : (
            <FractalInspector badges={[
              { text: `n = ${state.iterations}`, tone: 'accent' },
              { text: `${count(snowflakeSegments(state.iterations))} segments`, tone: 'orange' },
              { text: `Perimeter ${snowflakePerimeter(state.iterations).toFixed(3)}`, tone: 'violet' },
              { text: `Area ${(snowflakeArea(state.iterations) / TRIANGLE_AREA).toFixed(4)} A₀`, tone: 'success' },
            ]}>
              <p>Each step replaces every edge with four of one third the length: the perimeter grows by 4/3 while the area stays below 8/5 A₀.</p>
            </FractalInspector>
          ))}

          {state.tab === 'chaos' && (
            <FractalInspector badges={[
              { text: state.mode === 'fern' ? 'Barnsley Fern' : 'Sierpiński Triangle', tone: 'accent' },
              ...(accumulates ? [{ text: `${count(shown)} / ${count(total)} points`, tone: 'orange' as const }, { text: `Seed ${state.seed}`, tone: 'violet' as const }] : []),
            ]}>
              {state.mode === 'fern' ? (
                <>
                  <p>Weights {normalizeProbabilities(state.fern.map(map => map.p)).map(value => `${(100 * value).toFixed(0)}%`).join(' · ')}.</p>
                  {diverges && <p className="field-error">These transforms do not contract: the points run off toward infinity.</p>}
                </>
              ) : (
                <p>Midpoint subdivision, the odd entries of Pascal’s Triangle, and random jumps toward the corners build the same shape.</p>
              )}
            </FractalInspector>
          )}

          {accumulates && (
            <div className="fractal-actions" role="group" aria-label="Point accumulation">
              <button type="button" className="button button-primary" onClick={togglePoints}>{playing ? 'Pause' : 'Play'}</button>
              <button type="button" className="button" onClick={() => {
                setProgress(0)
                setPlaying(!reducedMotion)
              }}>Restart</button>
              <button type="button" className="button" onClick={() => {
                setPlaying(false)
                setProgress(null)
              }}>Finish</button>
            </div>
          )}
          <div className="fractal-actions">
            <button type="button" className="button" onClick={() => change(defaultGeometryState(state.tab, state.mode))}>Reset</button>
          </div>
        </div>
        <aside className="workbench-controls" aria-label="Experiment controls">
          <GeometryControls state={state} onTab={selectTab} onChange={change} onMode={selectMode} />
          <FractalShareTools href={geometryHref(state)} />
        </aside>
      </div>
      <FractalMathInsight topic={{ workbench: 'geometry', tab: state.tab }} />
    </section>
  )
}
