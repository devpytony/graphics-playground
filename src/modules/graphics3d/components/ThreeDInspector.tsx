import type { ReactNode } from 'react'

export type InspectorTone = 'accent' | 'orange' | 'violet' | 'danger' | 'success' | 'muted'

export interface InspectorBadge {
  text: string
  tone?: InspectorTone
  /** Accessible description when the badge text is terse (e.g. `Pass`). */
  title?: string
}

interface ThreeDInspectorProps {
  badges: readonly InspectorBadge[]
  children?: ReactNode
  label?: string
}

/** Compact live readout shown under the 3D stage: tone-coded badges followed by explanatory lines. */
export function ThreeDInspector({ badges, children, label = 'Live inspector' }: ThreeDInspectorProps) {
  return (
    <section className="three-d-inspector" aria-label={label}>
      <div className="three-d-badges">
        {badges.map(({ text, tone = 'muted', title }, index) => (
          <span key={`${index}-${text}`} className={`three-d-badge tone-${tone}`} title={title}>{text}</span>
        ))}
      </div>
      {children}
    </section>
  )
}
