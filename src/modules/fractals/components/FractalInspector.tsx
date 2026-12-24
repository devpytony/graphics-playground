import type { ReactNode } from 'react'

export type InspectorTone = 'accent' | 'orange' | 'violet' | 'danger' | 'success' | 'muted'

export interface InspectorBadge {
  text: string
  tone?: InspectorTone
}

interface FractalInspectorProps {
  badges: readonly InspectorBadge[]
  children?: ReactNode
  label?: string
}

/** Compact live readout under the stage: tone-coded badges followed by explanatory lines. */
export function FractalInspector({ badges, children, label = 'Live inspector' }: FractalInspectorProps) {
  return (
    <section className="fractal-inspector" aria-label={label}>
      <div className="fractal-badges">
        {badges.map(({ text, tone = 'muted' }, index) => (
          <span key={`${index}-${text}`} className={`fractal-badge tone-${tone}`}>{text}</span>
        ))}
      </div>
      {children}
    </section>
  )
}
