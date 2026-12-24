import { describe, expect, it } from 'vitest'
import { formatAngles, formatNumber, formatTuple, wrapDegrees } from './format'

describe('3D readout formatting', () => {
  it('uses a typographic minus and never prints a negative zero', () => {
    expect(formatNumber(-0.004)).toBe('0.00')
    expect(formatNumber(-1.236)).toBe('−1.24')
    expect(formatTuple([1, -0.4, 1.534])).toBe('(1.00, −0.40, 1.53)')
    expect(formatTuple([1, -1, 1], 0)).toBe('(1, −1, 1)')
  })

  it('formats Euler angles in whole degrees', () => {
    expect(formatAngles([22, -32, 8])).toBe('(22°, −32°, 8°)')
  })

  it('wraps drag-accumulated angles into [−180, 180)', () => {
    expect(wrapDegrees(180)).toBe(-180)
    expect(wrapDegrees(181)).toBe(-179)
    expect(wrapDegrees(-181)).toBe(179)
    expect(wrapDegrees(540)).toBe(-180)
    expect(wrapDegrees(45)).toBe(45)
  })
})
