import { renderToStaticMarkup } from 'react-dom/server'
import katex from 'katex'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultScenesState } from '../presets'
import { WAVE_PALETTES, WAVE_PATTERNS } from '../scenes/cubeWave'
import type { ScenesState } from '../types'
import { ScenesInsight } from './ScenesInsight'

const render = (state: ScenesState, t = 1.6) => renderToStaticMarkup(<ScenesInsight state={state} grid={32} t={t} />)

describe('3D Compositions Mathematical Insight formulas', () => {
  beforeEach(() => {
    const renderToString = katex.renderToString
    vi.spyOn(katex, 'renderToString').mockImplementation((math, options) => renderToString(math, { ...options, throwOnError: true }))
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each(WAVE_PATTERNS)('typesets every %s wave formula and its live hex color', pattern => {
    for (const palette of WAVE_PALETTES) {
      const markup = render({ ...defaultScenesState('wave'), pattern, palette })
      expect(markup).not.toContain('katex-error')
      expect(markup).toMatch(/texttt">#[0-9a-f]{6}</)
    }
  })

  it.each(['tunnel', 'helix', 'exploded'] as const)('typesets every %s formula', scene => {
    expect(render(defaultScenesState(scene))).not.toContain('katex-error')
  })

  it('typesets the manual Exploded Cube separation', () => {
    expect(render({ ...defaultScenesState('exploded'), explode: 0.5 })).not.toContain('katex-error')
  })
})
