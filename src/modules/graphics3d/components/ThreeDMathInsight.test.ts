import { describe, expect, it } from 'vitest'
import { composeSRT } from '../math/mat4'
import { matrixTex, texNumber, tupleTex, vectorTex } from './ThreeDMathInsight'

describe('3D Mathematical Insight TeX helpers', () => {
  it('prints column-major matrices row by row so translation lands in the last column', () => {
    const model = composeSRT({ rx: 0, ry: 0, rz: 0, sx: 2, sy: 1, sz: 1, tx: 0.5, ty: -1, tz: 3 })
    expect(matrixTex(model, 1)).toBe(String.raw`\begin{bmatrix}2.0 & 0.0 & 0.0 & 0.5\\0.0 & 1.0 & 0.0 & -1.0\\0.0 & 0.0 & 1.0 & 3.0\\0.0 & 0.0 & 0.0 & 1.0\end{bmatrix}`)
  })

  it('formats vectors without negative zero', () => {
    expect(texNumber(-0.001, 2)).toBe('0.00')
    expect(vectorTex([1, -0.0001, 2.345], 2)).toBe(String.raw`\begin{bmatrix}1.00\\0.00\\2.35\end{bmatrix}`)
    expect(tupleTex([206, 102], 0)).toBe(String.raw`(206,\,102)`)
  })
})
