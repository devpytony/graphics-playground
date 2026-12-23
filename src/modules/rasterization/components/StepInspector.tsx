import { direction, roundedSegment, type ClippingScene, type DrawingScene, type RasterScene } from '../rendering/scene'
import type { Point } from '../types'

interface StepInspectorProps {
  scene: RasterScene
  step: number
  blocked?: boolean
}

function point({ x, y }: Point) {
  return `(${x}, ${y})`
}

function exact({ x, y }: Point) {
  return `(${x.toFixed(2)}, ${y.toFixed(2)})`
}

function signed(value: number) {
  return value > 0 ? `+${value}` : String(value)
}

function drawingInfo(scene: DrawingScene, step: number) {
  if (scene.mode !== 'line') {
    const segment = scene.segments[step - 1]
    return {
      metrics: [scene.mode === 'radial' ? 'Radial Lines' : 'String Art', `${scene.grid} × ${scene.grid}`],
      explanation: segment
        ? `Bresenham: ${point(segment.a)} → ${point(segment.b)} · ${segment.pixels.length} pixels.`
        : 'No segments drawn yet. Advance to draw the first line.',
      detail: '',
    }
  }

  const { dx, dy, dMinor, steps } = scene.trace
  const { point: current, dBefore, dAfter, candidates, decision } = steps[step]
  const metrics = [`${step ? 'Current' : 'A ='} ${point(current)}`, `Δx = ${dx} · Δy = ${dy}`, `d = ${signed(dAfter)}`]
  if (dMinor === 0) {
    return {
      metrics,
      explanation: `${dx === dy ? 'A and B coincide.' : dx === 0 ? 'Vertical line.' : 'Horizontal line.'} No diagonal choice is required.`,
      detail: candidates.length ? `Next: ${point(candidates[0])}.` : '',
    }
  }
  const options = candidates
    .filter(({ x, y }) => x >= 0 && x < scene.grid && y >= 0 && y < scene.grid)
    .map(next => `${direction(current, next)} ${point(next)}`)
  return {
    metrics,
    explanation: dBefore === null
      ? 'd < 0 → straight, d ≥ 0 → diagonal.'
      : `d = ${signed(dBefore)} ${dBefore < 0 ? '<' : '≥'} 0 → ${decision} to ${point(current)}; new d = ${signed(dAfter)}.`,
    detail: options.length ? `Predict next: ${options.join(' vs ')}.` : '',
  }
}

function resultInfo(scene: ClippingScene) {
  const { trace } = scene
  if (trace.status === 'rejected') {
    const reasons = {
      'shared-outcode': 'Both endpoints share an outside half-plane.',
      'parallel-outside': 'The segment is parallel to and outside the active edge.',
      'entry-past-exit': 'Entry passes exit. No part of the segment remains inside.',
    }
    const last = scene.trace.steps.at(-2)
    const detail = last?.kind === 'edge' ? `Stopped at edge E${last.edgeIndex}.` : ''
    return { explanation: reasons[trace.reason], detail }
  }
  const { a, b } = trace.visible
  const explanation = trace.status === 'point'
    ? `Single-point boundary touch at ${exact(a)}.`
    : `Visible segment: ${exact(a)} → ${exact(b)}.`
  const rounded = roundedSegment(trace.visible, scene.grid)
  let detail = ''
  if (scene.rasterization) {
    detail = `Rasterized: ${point(rounded.a)} → ${point(rounded.b)}.`
  } else if (scene.mode === 'rectangle' && trace.status === 'clipped') {
    detail = scene.trace.steps
      .filter(frame => frame.kind === 'clip')
      .map(frame => `${frame.endpoint.toUpperCase()} against ${frame.boundary}`)
      .join(' → ')
  }
  return { explanation, detail }
}

function clippingInfo(scene: ClippingScene, step: number) {
  const metrics = [scene.mode === 'rectangle' ? 'Cohen–Sutherland' : 'Cyrus–Beck']
  if (step === scene.maxStep) {
    const names = { accepted: 'Accepted', rejected: 'Rejected', clipped: 'Clipped', point: 'Point' }
    metrics.unshift(names[scene.trace.status])
  }
  if (scene.mode === 'rectangle') {
    const frame = scene.trace.steps[step]
    const code = (value: number) => value.toString(2).padStart(4, '0')
    metrics.push(`A ${code(frame.codeA)} · B ${code(frame.codeB)}`)
    if (frame.kind === 'clip') {
      return {
        metrics,
        explanation: `Clip ${frame.endpoint.toUpperCase()} against ${frame.boundary} at ${exact(frame.intersection)}.`,
        detail: 'Check the updated outcodes.',
      }
    }
    if (frame.kind === 'initial') {
      return { metrics, explanation: 'No shared outside bit. Clip the first outside endpoint in TBRL order.', detail: '' }
    }
  } else {
    const frame = scene.trace.steps[step]
    metrics.push(`t ∈ [${frame.tEnter.toFixed(2)}, ${frame.tLeave.toFixed(2)}]`)
    if (frame.kind === 'initial') {
      return { metrics, explanation: 'Start with the full segment. Test each inward half-plane in order.', detail: '' }
    }
    if (frame.kind === 'edge') {
      const names = { entering: 'Entering', leaving: 'Leaving', parallel: 'Parallel' }
      const hit = frame.tHit === null ? 'no unique t' : `t = ${frame.tHit.toFixed(4)}`
      return {
        metrics,
        explanation: `E${frame.edgeIndex}: ${names[frame.classification]} · ${hit}.`,
        detail: `Inward normal ${point(frame.normal)} · dot product ${frame.denom}.`,
      }
    }
  }
  return { metrics, ...resultInfo(scene) }
}

export function StepInspector({ scene, step, blocked }: StepInspectorProps) {
  const unit = scene.mode === 'string-art' || scene.mode === 'radial' ? 'Segment' : 'Step'
  const { metrics, explanation, detail } = scene.mode === 'rectangle' || scene.mode === 'freeform'
    ? clippingInfo(scene, step)
    : drawingInfo(scene, step)

  return (
    <section className="step-inspector" aria-label="Step explanation">
      <div className="raster-metrics">
        <strong>{unit} {step} / {scene.maxStep}</strong>
        {metrics.map(metric => <span key={metric}>{metric}</span>)}
      </div>
      <p>{explanation}</p>
      {detail && <p className="muted">{detail}</p>}
      {blocked && <p className="field-error" role="status">Window must remain convex</p>}
    </section>
  )
}
