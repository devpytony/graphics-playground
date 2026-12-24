import { memo, useState, type ReactNode } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import type { Mat4 } from '../types'

export const Formula = memo(function Formula({ math }: { math: string }) {
  return <div className="three-d-formula" dangerouslySetInnerHTML={{ __html: katex.renderToString(math, { throwOnError: false }) }} />
})

/** Fixed-precision TeX number without a negative zero. */
export function texNumber(value: number, digits = 2): string {
  const text = value.toFixed(digits)
  return Number(text) === 0 ? (0).toFixed(digits) : text
}

/** Column vector `[a, b, c, …]ᵀ` as a TeX `bmatrix`. */
export function vectorTex(values: ArrayLike<number>, digits = 2): string {
  return String.raw`\begin{bmatrix}${Array.from(values, value => texNumber(value, digits)).join(String.raw`\\`)}\end{bmatrix}`
}

/** Row vector `(a, b, c)` for inline coordinates. */
export function tupleTex(values: ArrayLike<number>, digits = 2): string {
  return `(${Array.from(values, value => texNumber(value, digits)).join(',\\,')})`
}

/** Column-major `Mat4` as a row-by-row TeX `bmatrix` (`m[col * 4 + row]`). */
export function matrixTex(m: Mat4, digits = 2): string {
  const rows = [0, 1, 2, 3].map(row => [0, 1, 2, 3].map(col => texNumber(m[col * 4 + row], digits)).join(' & '))
  return String.raw`\begin{bmatrix}${rows.join(String.raw`\\`)}\end{bmatrix}`
}

interface ThreeDMathInsightProps {
  /** Rendered lazily while the panel is open so closed panels never re-typeset per frame. */
  children: () => ReactNode
  hint?: string
}

export function ThreeDMathInsight({ children, hint }: ThreeDMathInsightProps) {
  const [open, setOpen] = useState(false)
  return (
    <details className="disclosure three-d-insight" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Mathematical Insight{hint && <span> · {hint}</span>}</summary>
      {open && <div className="three-d-insight-content">{children()}</div>}
    </details>
  )
}
