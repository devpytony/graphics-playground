import { describe, expect, it } from 'vitest'
import { drawLabel, labelWidth } from './canvasText'

/** Records the painted box and text for a font whose characters are all `advance` pixels wide. */
function canvas(advance: number) {
  const painted = { left: 0, width: 0, textWidth: 0 }
  const context = {
    save() {},
    restore() {},
    measureText: (text: string) => ({ width: text.length * advance }),
    fillRect(left: number, _top: number, width: number) {
      Object.assign(painted, { left, width })
    },
    fillText(_text: string, _x: number, _y: number, maxWidth: number) {
      painted.textWidth = maxWidth
    },
  } as unknown as CanvasRenderingContext2D
  return { context, painted }
}

const bounds = { width: 248, height: 200 }
const text = 'Norway D = 1.477'

describe.each([6, 6.6, 6.8, 7.5])('a label font %s px per character wide', advance => {
  it('stays between minX and the right edge, compressing instead of moving left', () => {
    const { context, painted } = canvas(advance)
    const minX = 44 + labelWidth(context, 'log L(s), km')
    drawLabel(context, text, 86, 30, bounds, '#fff', minX)
    expect(painted.left).toBeGreaterThanOrEqual(minX)
    expect(painted.left + painted.width).toBeLessThanOrEqual(bounds.width)
    expect(painted.textWidth).toBeLessThanOrEqual(text.length * advance)
  })

  it('keeps the requested position and natural width when there is room', () => {
    const { context, painted } = canvas(advance)
    drawLabel(context, text, 86, 30, bounds)
    expect(painted).toEqual({ left: 86, width: labelWidth(context, text), textWidth: text.length * advance })
  })
})
