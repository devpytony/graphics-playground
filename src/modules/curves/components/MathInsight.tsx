import { memo } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { newTab } from '../../../components/newTab'
import type { SamplingPlan } from '../algorithms/sampling'
import { tracerDistance, type CurveConfig } from '../config'
import './controls.css'

const definitions = {
  epicycloid: 'An epicycloid traces a point on the rim of a circle as it rolls around the outside of a fixed circle.',
  epitrochoid: 'An epitrochoid traces a point attached to a circle as it rolls around the outside of a fixed circle. The point can be inside, on, or outside the rolling circle.',
}

const referenceTitles = {
  epicycloid: 'Epicycloid',
  epitrochoid: 'Epitrochoid',
}

const formatNumber = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 6,
  useGrouping: false,
})

const Latex = memo(function Latex({ formula }: { formula: string }) {
  return <span dangerouslySetInnerHTML={{ __html: katex.renderToString(formula) }} />
})

function generalEquation(kind: CurveConfig['kind']) {
  const distance = kind === 'epicycloid' ? 'r' : 'd'

  return String.raw`\begin{aligned}
    x(t)&=(R+r)\cos t-${distance}\cos\!\left(\tfrac{R+r}{r}t\right)\\
    y(t)&=(R+r)\sin t-${distance}\sin\!\left(\tfrac{R+r}{r}t\right)
  \end{aligned}`
}

export const MathFormula = memo(function MathFormula({ config }: { config: CurveConfig }) {
  return <div className="curve-formula"><Latex formula={generalEquation(config.kind)} /></div>
})

export const MathInsight = memo(function MathInsight({ config, plan }: {
  config: CurveConfig
  plan: SamplingPlan
}) {
  const { R, r } = config.geometry
  const distance = tracerDistance(config)
  const fixed = formatNumber.format(R)
  const rolling = formatNumber.format(r)
  const tracer = formatNumber.format(distance)
  const center = formatNumber.format(R + r)
  const title = referenceTitles[config.kind]
  const period = plan.closureRevolutions
  const currentEquation = String.raw`\begin{aligned}
    x(t)&=${center}\cos t-${tracer}\cos\!\left(\tfrac{${center}}{${rolling}}t\right)\\
    y(t)&=${center}\sin t-${tracer}\sin\!\left(\tfrac{${center}}{${rolling}}t\right)
  \end{aligned}`

  return (
    <details className="disclosure curve-insight">
      <summary>Mathematical Insight</summary>
      <div className="curve-insight-content">
        <p>{definitions[config.kind]}</p>
        <dl className="curve-variable-list">
          <dt><Latex formula="R" /></dt>
          <dd>Fixed radius ({fixed})</dd>
          <dt><Latex formula="r" /></dt>
          <dd>Rolling radius ({rolling})</dd>
          <dt><Latex formula="d" /></dt>
          <dd>Distance from the rolling center to the tracing point ({tracer}{config.kind === 'epicycloid' ? ', equal to the rolling radius' : ''})</dd>
          <dt><Latex formula="t" /></dt>
          <dd>Orbital angle in radians</dd>
        </dl>
        <h3>General equation</h3>
        <MathFormula config={config} />
        <h3>Current equation</h3>
        <div className="curve-formula"><Latex formula={currentEquation} /></div>
        <h3>Closure</h3>
        {distance === 0 ? (
          <p>The tracing point is at the rolling center, so the curve is a circle that closes after one revolution.</p>
        ) : (
          <>
            <p>
              When <Latex formula="R/r=p/q" /> is reduced to lowest terms, the curve closes after <Latex formula="q" /> orbital
              revolutions. Further revolutions retrace the same path after that period.
            </p>
            <p>
              {period === null
                ? 'The exact period exceeds the 100-revolution limit for Complete curve.'
                : `This curve closes after ${period} ${period === 1 ? 'revolution' : 'revolutions'}.`}
            </p>
          </>
        )}
        <a href={`https://en.wikipedia.org/wiki/${title}`} {...newTab}>{title} on Wikipedia</a>
      </div>
    </details>
  )
})
