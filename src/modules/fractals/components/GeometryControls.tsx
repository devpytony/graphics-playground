import { BOX_SHAPES, CHAOS_LIMITS, BARNSLEY_FERN, GRID_SIZES, KOCH_MAX_ITERATION, RULER_LIMITS } from '../constants'
import { BOX_SHAPE_LABELS } from '../geometry/boxCounting'
import { FERN_LABELS, type FernMap, type VertexRule } from '../geometry/ifs'
import { FERN_COEFFICIENT_LIMITS } from '../sharing'
import type { GeometryState, GeometryTab } from '../types'
import { NumberField, Segmented, Slider } from './fields'

const QUICK_RULERS = [100, 50, 25, 10, 5]
const COEFFICIENTS = ['a', 'b', 'c', 'd', 'e', 'f', 'p'] as const

interface GeometryControlsProps {
  state: GeometryState
  onTab: (tab: GeometryTab) => void
  onChange: (patch: Partial<GeometryState>) => void
  onMode: (mode: GeometryState['mode']) => void
}

function FernEditor({ maps, onChange }: { maps: readonly FernMap[]; onChange: (maps: readonly FernMap[]) => void }) {
  return (
    <details className="disclosure">
      <summary>Affine transforms</summary>
      <div className="fractal-disclosure-body">
        <p className="muted">x′ = a·x + b·y + e, y′ = c·x + d·y + f. Weights p are normalized to sum to 1.</p>
        {maps.map((map, index) => (
          <fieldset key={FERN_LABELS[index]}>
            <legend>f{index + 1} · {FERN_LABELS[index]}</legend>
            <div className="fractal-coefficients">
              {COEFFICIENTS.map((name, coefficient) => (
                <NumberField
                  key={name}
                  label={name}
                  value={map[name]}
                  min={name === 'p' ? 0 : -FERN_COEFFICIENT_LIMITS[coefficient]}
                  max={FERN_COEFFICIENT_LIMITS[coefficient]}
                  step={0.01}
                  onCommit={value => {
                    const next = maps.map((item, position) => position === index ? { ...item, [name]: value } : item)
                    if (next.some(item => item.p > 0)) onChange(next)
                  }}
                />
              ))}
            </div>
          </fieldset>
        ))}
      </div>
    </details>
  )
}

export function GeometryControls({ state, onTab, onChange, onMode }: GeometryControlsProps) {
  const chaos = state.tab === 'chaos' && state.mode === 'sierpinski'
  const shows = (view: GeometryState['sview']) => chaos && (state.sview === view || state.sview === 'compare')
  return (
    <div className="fractal-controls">
      <h2>Nature &amp; Geometry</h2>
      <Segmented
        legend="Experiment tab"
        options={[['coastlines', 'Coastlines'], ['koch', 'Koch & Box Counting'], ['chaos', 'Chaos Game & Fern']]}
        value={state.tab}
        onChange={onTab}
      />

      {state.tab === 'coastlines' && (
        <>
          <Segmented
            legend="Coasts"
            options={[['both', 'Side by side'], ['georgia', 'Georgia only'], ['norway', 'Norway only']]}
            value={state.coast}
            onChange={coast => onChange({ coast })}
          />
          <Slider
            label="Ruler length s" value={state.rulerKm} min={RULER_LIMITS.min} max={RULER_LIMITS.max} step={1}
            onChange={rulerKm => onChange({ rulerKm })} format={value => `${value} km`}
          />
          <fieldset>
            <legend>Quick ruler steps</legend>
            <div className="fractal-segmented">
              {QUICK_RULERS.map(ruler => (
                <button key={ruler} type="button" className="button" aria-pressed={state.rulerKm === ruler} onClick={() => onChange({ rulerKm: ruler })}>
                  {ruler} km
                </button>
              ))}
            </div>
          </fieldset>
        </>
      )}

      {state.tab === 'koch' && (
        <>
          <Slider
            label="Koch iteration n" value={state.iterations} min={0} max={KOCH_MAX_ITERATION} step={1} disabled={state.boxCounting}
            onChange={iterations => onChange({ iterations })}
          />
          <label className="fractal-toggle">
            <input type="checkbox" checked={state.boxCounting} onChange={event => onChange({ boxCounting: event.currentTarget.checked })} />
            Box Counting grid
          </label>
          {state.boxCounting && (
            <>
              <Segmented
                legend="Reference shape"
                options={BOX_SHAPES.map(shape => [shape, BOX_SHAPE_LABELS[shape]] as const)}
                value={state.shape}
                onChange={shape => onChange({ shape })}
              />
              <Segmented
                legend="Grid boxes per side"
                options={GRID_SIZES.map(size => [size, String(size)] as const)}
                value={state.grid as typeof GRID_SIZES[number]}
                onChange={grid => onChange({ grid })}
              />
            </>
          )}
        </>
      )}

      {state.tab === 'chaos' && (
        <>
          <Segmented
            legend="Attractor"
            options={[['sierpinski', 'Sierpiński'], ['fern', 'Barnsley Fern']]}
            value={state.mode}
            onChange={onMode}
          />
          {chaos && (
            <Segmented
              legend="Construction"
              options={[['compare', 'Compare'], ['geometric', 'Geometric'], ['pascal', 'Pascal mod 2'], ['chaos', 'Chaos Game']]}
              value={state.sview}
              onChange={sview => onChange({ sview })}
            />
          )}
          {shows('geometric') && (
            <Slider label="Subdivision depth" value={state.depth} min={0} max={6} step={1} onChange={depth => onChange({ depth })} />
          )}
          {shows('pascal') && (
            <Segmented
              legend="Pascal rows"
              options={[[8, '8'], [16, '16'], [32, '32'], [64, '64']]}
              value={state.rows}
              onChange={rows => onChange({ rows })}
            />
          )}
          {shows('chaos') && (
            <>
              <Segmented
                legend="Vertices"
                options={[[3, '3'], [4, '4'], [5, '5'], [6, '6']]}
                value={state.vertices}
                onChange={vertices => onChange({ vertices })}
              />
              <Slider
                label="Step ratio" value={state.ratio} min={CHAOS_LIMITS.ratio.min} max={CHAOS_LIMITS.ratio.max} step={0.01}
                onChange={ratio => onChange({ ratio: Number(ratio.toFixed(2)) })} format={value => value.toFixed(2)}
              />
              <label className="fractal-field">
                Vertex rule
                <select value={state.rule} onChange={event => onChange({ rule: event.currentTarget.value as VertexRule })}>
                  <option value="any">Any vertex</option>
                  <option value="no-repeat">Not the previous vertex</option>
                  <option value="no-adjacent">Not next to the previous vertex</option>
                </select>
              </label>
              {state.rule === 'no-adjacent' && state.vertices === 3 && (
                <p className="muted">With 3 vertices every other vertex is adjacent, so the points collapse onto one corner.</p>
              )}
              <Segmented
                legend="Point color"
                options={[['vertex', 'By vertex'], ['mono', 'Mono']]}
                value={state.colorMode}
                onChange={colorMode => onChange({ colorMode })}
              />
            </>
          )}
          {(shows('chaos') || state.mode === 'fern') && (
            <>
              <Slider
                label="Points" value={state.points} min={CHAOS_LIMITS.points.min} max={CHAOS_LIMITS.points.max} step={500}
                onChange={points => onChange({ points })} format={value => value.toLocaleString('en-US')}
              />
              <NumberField
                label="PRNG seed" value={state.seed} min={CHAOS_LIMITS.seed.min} max={CHAOS_LIMITS.seed.max} integer step={1}
                onCommit={seed => onChange({ seed })}
              />
            </>
          )}
          {state.mode === 'fern' && (
            <>
              <FernEditor maps={state.fern} onChange={fern => onChange({ fern })} />
              <button type="button" className="button" onClick={() => onChange({ fern: BARNSLEY_FERN })}>Reset Fern</button>
            </>
          )}
        </>
      )}
    </div>
  )
}
