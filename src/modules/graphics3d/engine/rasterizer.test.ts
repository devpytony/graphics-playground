import { describe, expect, it } from 'vitest'
import type { ScreenPoint } from '../types'
import {
  DEPTH_FAR_LEVEL, DEPTH_NEAR_LEVEL, Framebuffer, type ScreenTriangle, blendPacked, blendTriangle, createRasterTrace, depthLevel,
  edgeFunction, isTopLeft, packColor, probePixel, rasterizeLine, rasterizeTriangle, sampleTriangle, unpackColor, writeDepthMap,
} from './rasterizer'

const point = (x: number, y: number, z = 0.5): ScreenPoint => ({ x, y, z })
const tri = (a: ScreenPoint, b: ScreenPoint, c: ScreenPoint, owner: number): ScreenTriangle => ({ a, b, c, owner })

function draw(target: Framebuffer, triangle: ScreenTriangle, depthTest = true): number {
  const { a, b, c, owner } = triangle
  return rasterizeTriangle(target, a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, packColor(owner + 1), owner, depthTest)
}

/** Rasterizes every triangle separately and counts how many times each pixel was painted. */
function coverageCounts(triangles: readonly ScreenTriangle[], width: number, height: number) {
  const counts = new Uint8Array(width * height)
  const owners = new Int32Array(width * height).fill(-1)
  const target = new Framebuffer(width, height)
  for (const triangle of triangles) {
    target.clear(0)
    draw(target, triangle, false)
    target.owner.forEach((owner, index) => {
      if (owner === -1) return
      counts[index]++
      owners[index] = owner
    })
  }
  return { counts, owners }
}

const strictlyInsideConvex = (polygon: readonly ScreenPoint[], x: number, y: number) =>
  polygon.every((p, index) => {
    const q = polygon[(index + 1) % polygon.length]
    return edgeFunction(p.x, p.y, q.x, q.y, x, y) > 0
  })

function expectSeamless(triangles: readonly ScreenTriangle[], quad: readonly ScreenPoint[], sharedEdge: [ScreenPoint, ScreenPoint]) {
  const width = 20
  const height = 20
  const { counts } = coverageCounts(triangles, width, height)
  expect(counts.some(count => count > 1)).toBe(false)
  let onSharedEdge = 0
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const [p, q] = sharedEdge
      const onEdge = edgeFunction(p.x, p.y, q.x, q.y, px + 0.5, py + 0.5) === 0 && strictlyInsideConvex(quad, px + 0.5, py + 0.5)
      if (onEdge) onSharedEdge++
      if (strictlyInsideConvex(quad, px + 0.5, py + 0.5) || onEdge) expect(counts[py * width + px], `pixel ${px},${py}`).toBe(1)
    }
  }
  expect(onSharedEdge).toBeGreaterThan(5)
}

describe('top-left edge-function coverage', () => {
  it('classifies top and left edges of a screen-CCW (y-down, area2 < 0) triangle', () => {
    const [a, b, c] = [point(0, 10), point(10, 10), point(10, 0)]
    expect(isTopLeft(a.x, a.y, b.x, b.y)).toBe(false)
    expect(isTopLeft(b.x, b.y, c.x, c.y)).toBe(false)
    expect(isTopLeft(c.x, c.y, a.x, a.y)).toBe(true)
    expect(isTopLeft(10, 0, 0, 0)).toBe(true)
    const sample = sampleTriangle(a, b, c, 7, 6)
    expect(sample.frontFacing).toBe(true)
    expect(sample.covered).toBe(true)
    expect(sample.barycentric.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 12)
  })

  it('assigns a shared diagonal through pixel centers to exactly one triangle', () => {
    const quad = [point(2.5, 15.5), point(15.5, 15.5), point(15.5, 2.5), point(2.5, 2.5)]
    const triangles = [tri(quad[0], quad[1], quad[2], 0), tri(quad[0], quad[2], quad[3], 1)]
    expectSeamless(triangles, quad, [quad[0], quad[2]])
  })

  it('assigns a shared horizontal edge to the triangle below it', () => {
    const [left, right, apexUp, apexDown] = [point(2.5, 8.5), point(16.5, 8.5), point(9.5, 1.5), point(9.5, 17.5)]
    const triangles = [tri(left, right, apexUp, 0), tri(right, left, apexDown, 1)]
    expectSeamless(triangles, [left, apexDown, right, apexUp], [left, right])
    const { owners } = coverageCounts(triangles, 20, 20)
    expect(owners[8 * 20 + 9]).toBe(1)
  })

  it('assigns a shared vertical edge to the triangle on its right', () => {
    const [top, bottom, apexLeft, apexRight] = [point(9.5, 2.5), point(9.5, 16.5), point(1.5, 9.5), point(17.5, 9.5)]
    const triangles = [tri(bottom, top, apexLeft, 0), tri(top, bottom, apexRight, 1)]
    expectSeamless(triangles, [top, apexLeft, bottom, apexRight], [top, bottom])
    const { owners } = coverageCounts(triangles, 20, 20)
    expect(owners[9 * 20 + 9]).toBe(1)
  })

  it('covers a jittered mesh of mixed-orientation triangles with zero cracks and zero overdraw', () => {
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const cells = 6
    const size = 48
    const grid: ScreenPoint[][] = []
    for (let j = 0; j <= cells; j++) {
      grid.push([])
      for (let i = 0; i <= cells; i++) {
        const interior = i > 0 && j > 0 && i < cells && j < cells
        const jitter = () => (interior ? (random() - 0.5) * 4 : 0)
        grid[j].push(point((i * size) / cells + jitter(), (j * size) / cells + jitter()))
      }
    }
    const triangles: ScreenTriangle[] = []
    for (let j = 0; j < cells; j++) {
      for (let i = 0; i < cells; i++) {
        const [p00, p10, p01, p11] = [grid[j][i], grid[j][i + 1], grid[j + 1][i], grid[j + 1][i + 1]]
        triangles.push(tri(p00, p10, p11, triangles.length), tri(p00, p01, p11, triangles.length + 1))
      }
    }
    const { counts } = coverageCounts(triangles, size, size)
    expect(Array.from(counts).every(count => count === 1)).toBe(true)
  })

  it('clamps triangles that extend outside the framebuffer', () => {
    const target = new Framebuffer(8, 6)
    target.clear(0)
    expect(draw(target, tri(point(-40, -40), point(60, -40), point(-40, 60), 0))).toBe(48)
  })
})

describe('depth buffer', () => {
  const flat = tri(point(1, 1, 0.3), point(19, 1, 0.3), point(10, 19, 0.3), 0)
  const slanted = tri(point(1, 2, 0.1), point(19, 2, 0.5), point(10, 18, 0.3), 1)

  it('keeps the nearest fragment regardless of draw order', () => {
    const first = new Framebuffer(20, 20)
    const second = new Framebuffer(20, 20)
    first.clear(0); second.clear(0)
    draw(first, flat); draw(first, slanted)
    draw(second, slanted); draw(second, flat)
    expect(Array.from(first.owner)).toEqual(Array.from(second.owner))
    expect(first.owner[5 * 20 + 4]).toBe(1)
    expect(first.owner[5 * 20 + 15]).toBe(0)
  })

  it('reproduces draw-order overlap corruption when the depth test is disabled', () => {
    const first = new Framebuffer(20, 20)
    const second = new Framebuffer(20, 20)
    first.clear(0); second.clear(0)
    draw(first, flat, false); draw(first, slanted, false)
    draw(second, slanted, false); draw(second, flat, false)
    expect(first.owner[5 * 20 + 15]).toBe(1)
    expect(second.owner[5 * 20 + 4]).toBe(0)
  })

  it('normalizes the live Depth Map so near is bright and far is dark', () => {
    const depth = new Float32Array([0.2, 0.6, Infinity, 0.4])
    const out = new Uint32Array(4)
    const background = packColor(0x152635)
    const range = writeDepthMap(depth, out, background)
    expect(range.min).toBeCloseTo(0.2, 6)
    expect(range.max).toBeCloseTo(0.6, 6)
    expect(range.count).toBe(3)
    expect(unpackColor(out[0])).toBe(DEPTH_NEAR_LEVEL * 0x010101)
    expect(unpackColor(out[1])).toBe(DEPTH_FAR_LEVEL * 0x010101)
    expect(out[2]).toBe(background)
    expect(unpackColor(out[3]) & 255).toBe(depthLevel(depth[3], range))
    expect(unpackColor(packColor(0x58a8ef))).toBe(0x58a8ef)
  })

  it('hides software lines behind nearer surfaces', () => {
    const target = new Framebuffer(20, 20)
    target.clear(0)
    draw(target, flat)
    rasterizeLine(target, 0, 10.5, 0.8, 19, 10.5, 0.8, packColor(0xffffff), true)
    expect(target.color[10 * 20 + 10]).toBe(packColor(1))
    expect(target.color[10 * 20 + 0]).toBe(packColor(0xffffff))
    rasterizeLine(target, 0, 10.5, 0.1, 19, 10.5, 0.1, packColor(0xffffff), true)
    expect(target.color[10 * 20 + 10]).toBe(packColor(0xffffff))
  })
})

describe('fragment ownership probe and step trace', () => {
  let seed = 11
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const triangles = Array.from({ length: 14 }, (_, owner) =>
    tri(point(random() * 32, random() * 32, random()), point(random() * 32, random() * 32, random()), point(random() * 32, random() * 32, random()), owner))

  it.each([true, false])('replays the exact framebuffer owner for every pixel (depth test %s)', depthTest => {
    const target = new Framebuffer(32, 32)
    target.clear(0)
    for (const triangle of triangles) draw(target, triangle, depthTest)
    for (let py = 0; py < 32; py++) {
      for (let px = 0; px < 32; px++) {
        const probe = probePixel(triangles, px, py, depthTest)
        const index = py * 32 + px
        expect(probe.winnerOwner).toBe(target.owner[index])
        const fragment = probe.fragments.find(candidate => candidate.index === probe.winner)
        if (fragment) expect(Math.fround(fragment.z)).toBe(target.depth[index])
      }
    }
  })

  it('traces a split quad pixel by pixel with single ownership on the diagonal', () => {
    const quad = [point(1.5, 10.5), point(10.5, 10.5), point(10.5, 1.5), point(1.5, 1.5)]
    const pair = [tri(quad[0], quad[1], quad[2], 0), tri(quad[0], quad[2], quad[3], 1)]
    const trace = createRasterTrace(pair, 12, 12)
    expect(trace.pixels.length).toBe(10 * 10)
    expect(Array.from(trace.coverage).every(count => count <= 1)).toBe(true)
    const target = new Framebuffer(12, 12)
    target.clear(0)
    for (const triangle of pair) draw(target, triangle)
    trace.pixels.forEach((pixel, step) => expect(trace.owners[step]).toBe(target.owner[pixel]))
    const diagonal = Array.from(trace.pixels).filter(pixel => {
      const px = pixel % 12
      const py = Math.floor(pixel / 12)
      return sampleTriangle(pair[0].a, pair[0].b, pair[0].c, px, py).edges[1] === 0
    })
    expect(diagonal.length).toBeGreaterThan(5)
  })
})

describe('translucent triangles', () => {
  it('mixes every channel independently of the byte order', () => {
    expect(blendPacked(packColor(0x000000), packColor(0xffffff), 0.5)).toBe(packColor(0x808080))
    expect(unpackColor(blendPacked(packColor(0x204060), packColor(0x6040ff), 0.25))).toBe(0x304088)
    expect(blendPacked(packColor(0x123456), packColor(0xabcdef), 0)).toBe(packColor(0x123456))
  })

  it('covers exactly the opaque top-left pixels, honors the depth test, and never writes depth or owners', () => {
    const triangles = [tri(point(1, 1, 0.4), point(15, 2, 0.4), point(4, 12, 0.4), 0), tri(point(15, 2), point(14, 14), point(4, 12), 1)]
    for (const triangle of triangles) {
      const opaque = new Framebuffer(16, 16)
      opaque.clear(packColor(0))
      draw(opaque, triangle)
      const tinted = new Framebuffer(16, 16)
      tinted.clear(packColor(0))
      const { a, b, c } = triangle
      const painted = blendTriangle(tinted, a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, packColor(0xffffff), 0.5)
      const covered = [...opaque.owner].filter(owner => owner >= 0).length
      expect(painted).toBe(covered)
      tinted.color.forEach((value, index) => expect(value).toBe(opaque.owner[index] >= 0 ? packColor(0x808080) : packColor(0)))
      expect([...tinted.owner].every(owner => owner === -1)).toBe(true)
      expect([...tinted.depth].every(value => value === Infinity)).toBe(true)
    }

    const occluded = new Framebuffer(8, 8)
    occluded.clear(packColor(0x102030))
    rasterizeTriangle(occluded, 0, 0, 0.2, 8, 0, 0.2, 0, 8, 0.2, packColor(0x102030), 7, true)
    expect(blendTriangle(occluded, 0, 0, 0.5, 8, 0, 0.5, 0, 8, 0.5, packColor(0xffffff), 0.5)).toBe(0)
  })
})
