import { rescalePoint } from '../algorithms/bresenham'
import {
  defaultWindow, isValidQuadrilateral, rectangleToPolygon, rescalePolygon, rescaleRectangle,
} from '../algorithms/polygon'
import { isClipGridSize, lineClippingPresets } from '../presets'
import type { LineClippingShareConfig } from '../sharing'
import type { Point } from '../types'
import { CoordinateInput } from './CoordinateInput'

interface LineClippingControlsProps {
  config: LineClippingShareConfig
  notice: string
  onSwitch: () => void
  onGeometry: (next: LineClippingShareConfig) => void
  onAppearance: (next: LineClippingShareConfig) => void
}

const convexityError = 'Window must remain convex: keep the vertices counterclockwise, with edges of at least 2 cells and an area of at least 4.'

export function LineClippingControls({ config, notice, onSwitch, onGeometry, onAppearance }: LineClippingControlsProps) {
  const rectangle = config.mode === 'rectangle'

  function resize(grid: number) {
    if (!isClipGridSize(grid)) throw new RangeError('Unsupported clipping grid resolution.')
    const a = rescalePoint(config.a, config.grid, grid)
    const b = rescalePoint(config.b, config.grid, grid)
    onGeometry(config.mode === 'rectangle'
      ? { ...config, grid, a, b, rect: rescaleRectangle(config.rect, config.grid, grid) }
      : { ...config, grid, a, b, poly: rescalePolygon(config.poly, config.grid, grid) })
  }

  function resetWindow() {
    const rect = defaultWindow(config.grid)
    onGeometry(config.mode === 'rectangle' ? { ...config, rect } : { ...config, poly: rectangleToPolygon(rect) })
  }

  function vertexAt(index: number, axis: 'x' | 'y', value: number) {
    if (config.mode !== 'freeform') return null
    const poly = config.poly.with(index, { ...config.poly[index], [axis]: value } as Point)
    return isValidQuadrilateral(poly, config.grid) ? poly : null
  }

  const presets = config.mode === 'rectangle'
    ? lineClippingPresets.filter(preset => preset.mode === 'rectangle').map(({ id, name, grid, a, b, rect }) => ({
      id, name, config: { ...config, grid, a, b, rect },
    }))
    : lineClippingPresets.filter(preset => preset.mode === 'freeform').map(({ id, name, grid, a, b, poly }) => ({
      id, name, config: { ...config, grid, a, b, poly },
    }))

  return (
    <>
      <section className="raster-parameters" aria-label="Parameters">
        <h2>Parameters</h2>
        <div className="raster-pair" role="group" aria-label="Window mode">
          <button type="button" className="button" aria-pressed={rectangle} onClick={rectangle ? undefined : onSwitch}>
            Rectangle
          </button>
          <button type="button" className="button" aria-pressed={!rectangle} onClick={rectangle ? onSwitch : undefined}>
            Freeform
          </button>
        </div>
        {notice && <p className="raster-notice" role="status">{notice}</p>}
        <p className="muted">
          Algorithm: {rectangle ? 'Cohen–Sutherland (TBRL)' : 'Cyrus–Beck (convex quad)'}
        </p>
        <label className="tool-field">
          Grid resolution
          <select value={config.grid} onChange={event => resize(Number(event.currentTarget.value))}>
            {[16, 32, 64].map(grid => <option key={grid} value={grid}>{grid} × {grid} cells</option>)}
          </select>
        </label>
        {(['a', 'b'] as const).map(endpoint => (
          <fieldset key={endpoint}>
            <legend>Segment {endpoint.toUpperCase()}</legend>
            <div className="raster-pair">
              {(['x', 'y'] as const).map(axis => (
                <CoordinateInput
                  key={axis}
                  label={`${endpoint.toUpperCase()} ${axis}`}
                  value={config[endpoint][axis]}
                  max={config.grid - 1}
                  onChange={value => onGeometry({ ...config, [endpoint]: { ...config[endpoint], [axis]: value } })}
                />
              ))}
            </div>
          </fieldset>
        ))}
        {config.mode === 'rectangle' ? (
          <p className="raster-window">
            Window: x ∈ [{config.rect.xMin}, {config.rect.xMax}], y ∈ [{config.rect.yMin}, {config.rect.yMax}]
          </p>
        ) : (
          <fieldset>
            <legend>Convex vertices (CCW)</legend>
            <div className="raster-pair">
              {config.poly.map((vertex, index) => (['x', 'y'] as const).map(axis => (
                <CoordinateInput
                  key={`${index}${axis}`}
                  label={`V${index} ${axis}`}
                  value={vertex[axis]}
                  max={config.grid - 1}
                  resetOn={config.poly}
                  validate={value => vertexAt(index, axis, value) ? '' : convexityError}
                  onChange={value => {
                    const poly = vertexAt(index, axis, value)
                    if (poly) onGeometry({ ...config, poly })
                  }}
                />
              )))}
            </div>
          </fieldset>
        )}
        <p className="muted">
          {rectangle
            ? 'Drag A, B, the window or its corner handles on the grid.'
            : 'Drag A, B, the window or any vertex V0–V3 on the grid.'}
        </p>
        <button type="button" className="button" onClick={resetWindow}>Reset window</button>
        <fieldset>
          <legend>Display layers</legend>
          <div className="raster-pair raster-layers">
            {config.mode === 'rectangle' && (
              <label>
                <input type="checkbox" checked={config.codes} onChange={() => onAppearance({ ...config, codes: !config.codes })} />
                Show Region Codes
              </label>
            )}
            <label>
              <input
                type="checkbox" checked={config.rasterization}
                onChange={() => onAppearance({ ...config, rasterization: !config.rasterization })}
              />
              Show Rasterization
            </label>
            <label><input type="checkbox" checked={config.gridLines} onChange={() => onAppearance({ ...config, gridLines: !config.gridLines })} />Grid</label>
            <label><input type="checkbox" checked={config.coords} onChange={() => onAppearance({ ...config, coords: !config.coords })} />Coordinates</label>
          </div>
        </fieldset>
      </section>
      <details className="disclosure">
        <summary>{rectangle ? 'Presets' : 'Shape presets'}</summary>
        <div className="tool-fields raster-presets">
          {presets.map(preset => (
            <button type="button" className="button" key={preset.id} onClick={() => onGeometry(preset.config)}>
              {preset.name}
            </button>
          ))}
        </div>
      </details>
    </>
  )
}
