import { useSyncExternalStore } from 'react'
import { wrapDegrees } from '../format'
import type { AnimationClockController } from '../playback/animationClock'
import {
  PROJECTION_LABELS, PROJECTIONS, RENDER_MODE_LABELS, SCENE_RENDER_MODES, SCENES_LIMITS, sceneCountLimit, sceneLookLimits, scenesPresets,
  type ThreeDPreset,
} from '../presets'
import { SCENE_CAMERA_PRESETS, SCENE_CAMERAS, SCENE_IDS, compositionView, explodeAt, isAutoOrbiting } from '../scenes/compositions'
import { WAVE_GRIDS, WAVE_PALETTE_LABELS, WAVE_PALETTES, WAVE_PATTERN_LABELS, WAVE_PATTERNS } from '../scenes/cubeWave'
import type { Projection, RenderMode, SceneCameraPreset, SceneId, ScenesState, WaveGrid, WavePalette, WavePattern } from '../types'
import { ThreeDSegmented, ThreeDSlider, ThreeDToggle, formatDegrees, formatFixed } from './ThreeDFields'

/** Compact segment labels; the accessible names keep the full composition titles. */
const SCENE_SEGMENTS: Record<SceneId, { label: string; name: string }> = {
  wave: { label: 'Cube Wave', name: 'Cube Wave' },
  tunnel: { label: 'Tunnel', name: 'Infinite Tunnel' },
  helix: { label: 'Double Helix', name: 'Double Helix' },
  exploded: { label: 'Exploded', name: 'Exploded Cube' },
}
const HELIX_CAMERA_LABELS: Partial<Record<SceneCameraPreset, string>> = { side: 'Side', orbit: '3/4', top: 'Top-Down' }
const formatTwo = formatFixed(2)

export function sceneCameraLabel(scene: SceneId, camera: SceneCameraPreset): string {
  return (scene === 'helix' ? HELIX_CAMERA_LABELS[camera] : undefined) ?? SCENE_CAMERA_PRESETS[camera].label
}

/** Effective view at scene time `t` in the whole wrapped degrees used by the sliders, drag gestures, and share links. */
export function sceneView(state: ScenesState, t: number): { yaw: number; pitch: number } {
  const { yaw, pitch } = compositionView(state, t)
  return { yaw: wrapDegrees(Math.round(yaw)), pitch }
}

/** Follows a camera preset again; the Cube Wave `3/4 Orbit` resumes its `Auto-orbit`. */
export function presetView(camera: SceneCameraPreset | null): Pick<ScenesState, 'camera' | 'yaw' | 'pitch' | 'autoOrbit'> {
  return { camera, yaw: null, pitch: null, autoOrbit: true }
}

interface ScenesControlsProps {
  state: ScenesState
  onChange: (next: ScenesState) => void
  onScene: (scene: SceneId) => void
  /** Cube Wave density resolved for the current viewport (explicit `grid` or the responsive default). */
  grid: WaveGrid
  /** Scene clock: seeds manual Exploded Cube separation and keeps the orbit sliders on the auto-orbiting camera. */
  clock: AnimationClockController
  presetId: string | null
  onPreset: (preset: ThreeDPreset<ScenesState>) => void
}

function WaveControls({ state, onChange, grid }: Pick<ScenesControlsProps, 'state' | 'onChange' | 'grid'>) {
  const { amplitude, frequency } = SCENES_LIMITS
  return (
    <>
      <ThreeDSegmented
        label="Wave pattern"
        options={WAVE_PATTERNS.map(value => ({ value, label: WAVE_PATTERN_LABELS[value] }))}
        value={state.pattern}
        onChange={(pattern: WavePattern) => onChange({ ...state, pattern })}
      />
      <ThreeDSegmented
        label="Grid density"
        options={WAVE_GRIDS.map(value => ({ value, label: `${value} × ${value}` }))}
        value={grid}
        onChange={(value: WaveGrid) => onChange({ ...state, grid: value })}
      />
      {state.grid === null ? (
        <p className="muted">Responsive default: 32 × 32 at 768 px and wider, 16 × 16 on narrower screens.</p>
      ) : (
        <div className="three-d-inline-note">
          <p className="muted">Fixed at {state.grid} × {state.grid} on every screen (kept in the share link).</p>
          <button type="button" className="button" onClick={() => onChange({ ...state, grid: null })}>Use responsive default</button>
        </div>
      )}
      <ThreeDSlider
        label="Amplitude" value={state.amplitude} min={amplitude.min} max={amplitude.max} step={0.05} format={formatTwo}
        onChange={value => onChange({ ...state, amplitude: value })}
      />
      <ThreeDSlider
        label="Frequency" value={state.frequency} min={frequency.min} max={frequency.max} step={0.05} format={formatTwo}
        onChange={value => onChange({ ...state, frequency: value })}
      />
    </>
  )
}

function CompositionControls({ state, onChange, clock }: Pick<ScenesControlsProps, 'state' | 'onChange' | 'clock'>) {
  const count = sceneCountLimit(state.scene)
  if (state.scene === 'tunnel') {
    return (
      <>
        <ThreeDSlider label="Cubes" value={state.count} min={count.min} max={count.max} step={1} onChange={value => onChange({ ...state, count: value })} />
        <ThreeDSlider
          label="Twist per cube" value={state.twist} min={SCENES_LIMITS.twist.min} max={SCENES_LIMITS.twist.max} step={1}
          format={formatDegrees} onChange={value => onChange({ ...state, twist: value })}
        />
      </>
    )
  }
  if (state.scene === 'helix') {
    const { turns, radius } = SCENES_LIMITS
    return (
      <>
        <ThreeDSlider label="Base pairs" value={state.count} min={count.min} max={count.max} step={1} onChange={value => onChange({ ...state, count: value })} />
        <ThreeDSlider label="Turns" value={state.turns} min={turns.min} max={turns.max} step={0.25} format={formatTwo} onChange={value => onChange({ ...state, turns: value })} />
        <ThreeDSlider label="Radius" value={state.radius} min={radius.min} max={radius.max} step={0.1} format={formatTwo} onChange={value => onChange({ ...state, radius: value })} />
      </>
    )
  }
  if (state.scene !== 'exploded') return null
  return (
    <>
      <ThreeDSegmented
        label="Separation"
        options={[{ value: 'oscillate', label: 'Oscillate' }, { value: 'manual', label: 'Manual' }]}
        value={state.explode === null ? 'oscillate' : 'manual'}
        onChange={mode => onChange({ ...state, explode: mode === 'oscillate' ? null : Number(explodeAt(clock.getSnapshot().t).toFixed(2)) })}
      />
      {state.explode !== null && (
        <ThreeDSlider
          label="Separation e" value={state.explode} min={SCENES_LIMITS.explode.min} max={SCENES_LIMITS.explode.max} step={0.01}
          format={formatTwo} onChange={value => onChange({ ...state, explode: value })}
        />
      )}
      <ThreeDToggle label="Track corner piece (+1, +1, +1)" checked={state.track} onChange={track => onChange({ ...state, track })} />
    </>
  )
}

function OrbitSliders({ state, onChange, clock }: Pick<ScenesControlsProps, 'state' | 'onChange' | 'clock'>) {
  const tunnel = state.scene === 'tunnel'
  const limits = sceneLookLimits(state.scene)
  const yaw = useSyncExternalStore(clock.subscribe, () => sceneView(state, clock.getSnapshot().t).yaw)
  const { pitch } = sceneView(state, 0)
  const setView = (patch: Partial<{ yaw: number; pitch: number }>) =>
    onChange({ ...state, ...sceneView(state, clock.getSnapshot().t), ...patch, autoOrbit: false })
  return (
    <>
      <ThreeDSlider
        label={tunnel ? 'Look yaw' : 'Orbit yaw'} value={yaw} min={limits.yaw.min} max={limits.yaw.max} step={1}
        format={formatDegrees} onChange={value => setView({ yaw: value })}
      />
      <ThreeDSlider
        label={tunnel ? 'Look pitch' : 'Orbit pitch'} value={pitch} min={limits.pitch.min} max={limits.pitch.max} step={1}
        format={formatDegrees} onChange={value => setView({ pitch: value })}
      />
    </>
  )
}

function ViewControls({ state, onChange, clock }: Pick<ScenesControlsProps, 'state' | 'onChange' | 'clock'>) {
  const tunnel = state.scene === 'tunnel'
  const cameras = SCENE_CAMERAS[state.scene]
  const customView = state.yaw !== null
  return (
    <>
      {cameras.length > 0 && (
        <ThreeDSegmented<SceneCameraPreset | 'custom'>
          label="Camera"
          options={cameras.map(value => ({ value, label: sceneCameraLabel(state.scene, value) }))}
          value={customView ? 'custom' : state.camera ?? 'custom'}
          onChange={camera => onChange({ ...state, ...presetView(camera as SceneCameraPreset) })}
        />
      )}
      {state.scene === 'wave' && (
        <div className="three-d-toggles">
          <ThreeDToggle
            label="Auto-orbit"
            checked={isAutoOrbiting(state)}
            onChange={autoOrbit => onChange(autoOrbit ? { ...state, ...presetView('orbit') } : { ...state, autoOrbit })}
          />
          <p className="muted">Circles the 3/4 Orbit camera while playing. Dragging or the orbit sliders take over.</p>
        </div>
      )}
      <ThreeDSegmented
        label="Projection"
        options={PROJECTIONS.map(value => ({ value, label: PROJECTION_LABELS[value] }))}
        value={state.projection}
        onChange={(projection: Projection) => onChange({ ...state, projection })}
      />
      {tunnel ? (
        <p className="muted">Infinite Tunnel is always drawn as see-through wireframe edges.</p>
      ) : (
        <ThreeDSegmented
          label="Render"
          options={SCENE_RENDER_MODES.map(value => ({ value, label: RENDER_MODE_LABELS[value] }))}
          value={state.render}
          onChange={(render: RenderMode) => onChange({ ...state, render })}
        />
      )}
      <ThreeDSegmented
        label="Palette"
        options={WAVE_PALETTES.map(value => ({ value, label: WAVE_PALETTE_LABELS[value] }))}
        value={state.palette}
        onChange={(palette: WavePalette) => onChange({ ...state, palette })}
      />
      <details className="disclosure">
        <summary>{tunnel ? 'Look direction' : 'Orbit'}{customView ? ' · custom' : ''}</summary>
        <div className="three-d-disclosure-body">
          <p className="muted">{tunnel ? 'Drag the canvas or use the sliders to look around inside the tunnel.' : 'Drag the canvas or use the sliders to orbit the camera.'}</p>
          <OrbitSliders state={state} onChange={onChange} clock={clock} />
          {customView && (
            <button type="button" className="button" onClick={() => onChange({ ...state, ...presetView(state.camera) })}>
              {tunnel ? 'Look straight ahead' : 'Back to camera preset'}
            </button>
          )}
        </div>
      </details>
    </>
  )
}

export function ScenesControls({ state, onChange, onScene, grid, clock, presetId, onPreset }: ScenesControlsProps) {
  return (
    <div className="three-d-controls">
      <h2>Parameters</h2>
      <ThreeDSegmented
        label="Composition"
        options={SCENE_IDS.map(value => ({ value, ...SCENE_SEGMENTS[value] }))}
        value={state.scene}
        onChange={onScene}
      />
      {state.scene === 'wave'
        ? <WaveControls state={state} onChange={onChange} grid={grid} />
        : <CompositionControls state={state} onChange={onChange} clock={clock} />}
      <ViewControls state={state} onChange={onChange} clock={clock} />
      <details className="disclosure">
        <summary>Presets <span>({scenesPresets[0].name} + {scenesPresets.length - 1})</span></summary>
        <div className="three-d-presets">
          {scenesPresets.map(preset => (
            <button
              key={preset.id}
              type="button"
              className="button"
              aria-pressed={preset.id === presetId}
              onClick={() => onPreset(preset)}
            >
              <span className="three-d-preset-name">{preset.name}</span>
              <span className="three-d-preset-focus">{preset.focus}</span>
            </button>
          ))}
        </div>
      </details>
    </div>
  )
}
