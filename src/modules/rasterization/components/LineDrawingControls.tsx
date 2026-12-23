import { useEffect, useId, useState } from 'react'
import { rescalePoint } from '../algorithms/bresenham'
import { isGridSize, multiLinePresets, singleLinePresets } from '../presets'
import type { LineDrawingShareConfig } from '../sharing'

interface LineDrawingControlsProps {
  config: LineDrawingShareConfig
  onSwitch: () => void
  onGeometry: (next: LineDrawingShareConfig) => void
  onAppearance: (next: LineDrawingShareConfig) => void
}

interface CoordinateProps {
  label: string
  max: number
  value: number
  onChange: (value: number) => void
}

function Coordinate({ label, max, value, onChange }: CoordinateProps) {
  const errorId = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)

  useEffect(() => {
    setInvalid(false)
    setDraft(null)
  }, [value, max])

  function commit() {
    if (draft === null) return
    const next = Number(draft)
    const valid = draft !== '' && Number.isInteger(next) && next >= 0 && next <= max
    setInvalid(!valid)
    setDraft(null)
    if (valid && next !== value) onChange(next)
  }

  return (
    <div className="tool-field">
      <label>
        {label}
        <input
          type="number" inputMode="numeric" min={0} max={max} step={1}
          value={draft ?? value}
          aria-invalid={invalid}
          aria-describedby={invalid ? errorId : undefined}
          onChange={event => {
            setInvalid(false)
            setDraft(event.currentTarget.value)
          }}
          onBlur={commit}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit()
            } else if (event.key === 'Escape') {
              setDraft(null)
              setInvalid(false)
            }
          }}
        />
      </label>
      {invalid && <p id={errorId} className="field-error" role="alert">Enter an integer from 0 to {max}.</p>}
    </div>
  )
}

const palettes = [
  ['accent', 'Accent'],
  ['blue-amber', 'Blue to Amber'],
  ['spectrum', 'Spectrum'],
] as const

export function LineDrawingControls({ config, onSwitch, onGeometry, onAppearance }: LineDrawingControlsProps) {
  const single = config.mode === 'line'

  function resize(grid: number) {
    if (!isGridSize(grid)) throw new RangeError('Unsupported grid resolution.')
    if (config.mode === 'line') {
      onGeometry({
        ...config, grid,
        a: rescalePoint(config.a, config.grid, grid),
        b: rescalePoint(config.b, config.grid, grid),
      })
    } else {
      onGeometry({ ...config, grid })
    }
  }

  return (
    <>
      <section className="raster-parameters" aria-label="Parameters">
        <h2>Parameters</h2>
        <div className="raster-pair" role="group" aria-label="Drawing mode">
          <button type="button" className="button" aria-pressed={single} onClick={single ? undefined : onSwitch}>
            Single Line
          </button>
          <button type="button" className="button" aria-pressed={!single} onClick={single ? onSwitch : undefined}>
            Multi-Line Art
          </button>
        </div>
        {config.mode !== 'line' && (
          <label className="tool-field">
            Pattern
            <select
              value={config.mode === 'radial' ? 'radial' : config.layout}
              onChange={event => {
                const pattern = event.currentTarget.value
                const { grid, palette, gridLines, coords } = config
                if (pattern === 'radial') {
                  onGeometry({ mode: 'radial', grid, palette, gridLines, coords, rays: multiLinePresets[2].rays })
                } else if (pattern === 'corner' || pattern === 'four-quadrant') {
                  const lines = config.mode === 'string-art' ? config.lines : multiLinePresets[0].lines
                  onGeometry({ mode: 'string-art', grid, palette, gridLines, coords, layout: pattern, lines })
                }
              }}
            >
              <option value="four-quadrant">String Art (Four quadrants)</option>
              <option value="corner">String Art (Corner)</option>
              <option value="radial">Radial Lines</option>
            </select>
          </label>
        )}
        <label className="tool-field">
          Grid resolution
          <select value={config.grid} onChange={event => resize(Number(event.currentTarget.value))}>
            {[16, 32, 64, 128, 256].map(grid => <option key={grid} value={grid}>{grid} × {grid} cells</option>)}
          </select>
        </label>
        {config.mode === 'line' ? (
          <>
            {(['a', 'b'] as const).map(endpoint => (
              <fieldset key={endpoint}>
                <legend>{endpoint === 'a' ? 'Start point A' : 'End point B'}</legend>
                <div className="raster-pair">
                  {(['x', 'y'] as const).map(axis => (
                    <Coordinate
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
            <p className="muted">Drag A or B on the grid, or enter exact cell coordinates.</p>
          </>
        ) : (
          <>
            <label className="tool-field">
              Palette
              <select
                value={config.palette}
                onChange={event => {
                  const palette = palettes.find(([value]) => value === event.currentTarget.value)
                  if (palette) onAppearance({ ...config, palette: palette[0] })
                }}
              >
                {palettes.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select>
            </label>
            <label className="raster-density">
              {config.mode === 'radial' ? 'Rays' : 'Lines per axis'}
              <span aria-hidden="true">{config.mode === 'radial' ? config.rays : config.lines}</span>
              <input
                type="range"
                min={config.mode === 'radial' ? 8 : 6}
                max={config.mode === 'radial' ? 32 : 24}
                step={config.mode === 'radial' ? 4 : 1}
                value={config.mode === 'radial' ? config.rays : config.lines}
                onChange={event => {
                  const count = event.currentTarget.valueAsNumber
                  onGeometry(config.mode === 'radial' ? { ...config, rays: count } : { ...config, lines: count })
                }}
              />
            </label>
          </>
        )}
        <fieldset>
          <legend>Display layers</legend>
          <div className="raster-pair raster-layers">
            <label><input type="checkbox" checked={config.gridLines} onChange={() => onAppearance({ ...config, gridLines: !config.gridLines })} />Grid</label>
            <label><input type="checkbox" checked={config.coords} onChange={() => onAppearance({ ...config, coords: !config.coords })} />Coordinates</label>
            {config.mode === 'line' && (
              <>
                <label><input type="checkbox" checked={config.ideal} onChange={() => onAppearance({ ...config, ideal: !config.ideal })} />Ideal line</label>
                <label><input type="checkbox" checked={config.pixels} onChange={() => onAppearance({ ...config, pixels: !config.pixels })} />Pixels</label>
              </>
            )}
          </div>
        </fieldset>
      </section>
      <details className="disclosure">
        <summary>Presets</summary>
        <div className="tool-fields raster-presets">
          {config.mode === 'line'
            ? singleLinePresets.map(({ id, name, grid, a, b }) => (
              <button type="button" className="button" key={id} onClick={() => onGeometry({ ...config, grid, a, b })}>
                {name}
              </button>
            ))
            : multiLinePresets.map(preset => (
              <button type="button" className="button" key={preset.id} onClick={() => onGeometry({
                ...preset, gridLines: config.gridLines, coords: config.coords,
              })}>
                {preset.name}
              </button>
            ))}
        </div>
      </details>
    </>
  )
}
