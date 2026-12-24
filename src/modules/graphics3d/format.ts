/** Fixed-precision readout with a typographic minus and without a negative zero. */
export function formatNumber(value: number, digits = 2): string {
  const text = value.toFixed(digits)
  if (Number(text) === 0) return (0).toFixed(digits)
  return text.replace('-', '−')
}

/** Coordinate tuple such as `(1.12, −0.40, 1.53)`. */
export function formatTuple(values: ArrayLike<number>, digits = 2): string {
  return `(${Array.from(values, value => formatNumber(value, digits)).join(', ')})`
}

/** Euler angle triple such as `(22°, −32°, 8°)`. */
export function formatAngles(values: ArrayLike<number>): string {
  return `(${Array.from(values, value => `${formatNumber(value, 0)}°`).join(', ')})`
}

/** Wraps degrees into `[−180, 180)`. */
export function wrapDegrees(value: number): number {
  return ((((value + 180) % 360) + 360) % 360) - 180
}
