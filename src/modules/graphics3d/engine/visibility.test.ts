import { describe, expect, it } from 'vitest'
import { VISIBILITY_ROTATIONS } from '../presets'
import type { TriangleGrid } from '../types'
import { isTopLeft, sampleTriangle } from './rasterizer'
import {
  analyzeDepth, cullingReport, depthCubeOf, diagonalRelation, nextTie, probeDepth, scanIndex, scanPixel, triangleSplit,
} from './visibility'

const GRIDS: readonly TriangleGrid[] = [16, 20, 24]

describe('cullingReport', () => {
  it('classifies faces by the sign of n · (E − C) and halves the rasterized work', () => {
    const culled = cullingReport(VISIBILITY_ROTATIONS.culling, true)
    expect(culled.front).toBe(3)
    expect(culled.back).toBe(3)
    expect(culled.triangles).toBe(6)
    for (const face of culled.faces) {
      expect(face.front).toBe(face.dot > 0)
      expect(face.status).toBe(face.front ? 'kept' : 'culled')
      expect(Math.sign(face.screenArea2 ?? 0)).toBe(face.front ? -1 : 1)
    }
    expect(culled.fragments).toBeLessThan(culled.otherFragments)

    const drawn = cullingReport(VISIBILITY_ROTATIONS.culling, false)
    expect(drawn.triangles).toBe(12)
    expect(drawn.faces.filter(face => face.status === 'drawn')).toHaveLength(3)
    expect(drawn.fragments).toBe(culled.otherFragments)
  })
})

describe('triangleSplit', () => {
  it.each(GRIDS)('rasterizes the %i grid face watertight with the top-left rule deciding every tie', grid => {
    const split = triangleSplit(VISIBILITY_ROTATIONS.triangle, grid)
    const [a, , c] = split.corners
    expect([a.x % 1, a.y % 1, c.x % 1, c.y % 1]).toEqual([0.5, 0.5, 0.5, 0.5])
    expect(split.ties.length).toBeGreaterThanOrEqual(2)
    expect(split.overdraw).toBe(0)
    expect(split.gaps).toBe(0)
    expect(split.counts[0] + split.counts[1]).toBe(split.owners.filter(owner => owner >= 0).length)

    for (let index = 0; index < grid * grid; index++) {
      const { x, y } = scanPixel(grid, index)
      const covered = split.triangles.map(({ a: p, b: q, c: r }) => sampleTriangle(p, q, r, x, y).covered)
      const expected = covered[0] ? 0 : covered[1] ? 1 : -1
      expect(split.owners[index]).toBe(expected)
    }
    for (const tie of split.ties) {
      const { x, y } = scanPixel(grid, tie)
      const t0 = sampleTriangle(split.triangles[0].a, split.triangles[0].b, split.triangles[0].c, x, y)
      const t1 = sampleTriangle(split.triangles[1].a, split.triangles[1].b, split.triangles[1].c, x, y)
      expect(t0.edges[1]).toBe(0)
      expect(t1.edges[2]).toBe(0)
      expect(t0.topLeft[1]).toBe(!t1.topLeft[2])
      expect(split.owners[tie]).toBe(split.diagonalOwner)
      expect(diagonalRelation(split, { x, y })).toBe('tie')
    }
    expect(split.diagonalOwner).toBe(isTopLeft(c.x, c.y, a.x, a.y) ? 0 : 1)
  })

  it('cycles through the shared-diagonal ties in scan order', () => {
    const split = triangleSplit(VISIBILITY_ROTATIONS.triangle, 20)
    const [first, second] = split.ties
    expect(nextTie(split, -1)).toBe(first)
    expect(nextTie(split, first)).toBe(second)
    expect(nextTie(split, split.ties.at(-1)!)).toBe(first)
    expect(scanIndex(20, scanPixel(20, 137))).toBe(137)
  })
})

describe('depth buffer scene', () => {
  it('fixes exactly the overlap pixels where the earlier cube is nearer', () => {
    const analysis = analyzeDepth(VISIBILITY_ROTATIONS.depth)
    expect(analysis.aNearer).toBeGreaterThan(1000)
    expect(analysis.bNearer).toBeGreaterThan(1000)
    expect(analysis.errors).toBe(analysis.aNearer)
    expect(analysis.probe).not.toBeNull()

    const on = probeDepth(VISIBILITY_ROTATIONS.depth, analysis.probe!, true)
    expect(on.cubes[0]).not.toBeNull()
    expect(on.cubes[1]).not.toBeNull()
    expect(on.cubes[0]!.z).toBeLessThan(on.cubes[1]!.z)
    expect(on.nearest).toBe(0)
    expect(on.winner).toBe(0)
    expect(on.cubes[1]!.painted).toBe(false)

    const off = probeDepth(VISIBILITY_ROTATIONS.depth, analysis.probe!, false)
    expect(off.winner).toBe(1)
    expect(off.nearest).toBe(0)
    expect(off.cubes[1]!.painted).toBe(true)
  })

  it('maps owners to cubes', () => {
    expect([depthCubeOf(-1), depthCubeOf(0), depthCubeOf(11), depthCubeOf(12), depthCubeOf(23)]).toEqual([-1, 0, 0, 1, 1])
  })
})
