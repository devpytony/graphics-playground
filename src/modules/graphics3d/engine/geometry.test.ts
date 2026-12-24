import { describe, expect, it } from 'vitest'
import { composeSRT } from '../math/mat4'
import { dot, normalize } from '../math/vec'
import {
  CUBE_EDGES, CUBE_FACES, CUBE_TRIANGLES, CUBE_VERTICES, FACE_DIAGONALS, createCube, cubeWorldVertices, decodeOwner,
  facesOfVertex, ownerId, quadNormal, scaleRgb,
} from './geometry'

const key = ([a, b]: readonly number[]) => [a, b].sort().join('-')

describe('canonical cube geometry', () => {
  it('indexes V0..V3 on the back face and V4..V7 on the front face', () => {
    expect(CUBE_VERTICES.slice(0, 4).every(([, , z]) => z === -1)).toBe(true)
    expect(CUBE_VERTICES.slice(4).every(([, , z]) => z === 1)).toBe(true)
    expect(CUBE_VERTICES[6]).toEqual([1, 1, 1])
  })

  it('has twelve unique edges along cube axes and six diagonals that are not edges', () => {
    const edges = new Set(CUBE_EDGES.map(key))
    expect(edges.size).toBe(12)
    for (const [a, b] of CUBE_EDGES) {
      const differences = CUBE_VERTICES[a].filter((value, axis) => value !== CUBE_VERTICES[b][axis])
      expect(differences).toHaveLength(1)
    }
    expect(FACE_DIAGONALS).toHaveLength(6)
    for (const diagonal of FACE_DIAGONALS) expect(edges.has(key(diagonal))).toBe(false)
  })

  it('winds every face and triangle counter-clockwise around its outward normal', () => {
    expect(CUBE_FACES.map(({ label }) => label)).toEqual(['Front (+Z)', 'Right (+X)', 'Top (+Y)', 'Left (-X)', 'Back (-Z)', 'Bottom (-Y)'])
    expect(CUBE_TRIANGLES).toHaveLength(12)
    for (const face of CUBE_FACES) {
      const points = face.quad.map(index => CUBE_VERTICES[index])
      expect(normalize(quadNormal(points)).map(value => value + 0)).toEqual(face.normal)
      expect(points.every(point => dot(point, face.normal) === 1)).toBe(true)
      for (const triangle of face.triangles) {
        expect(dot(normalize(quadNormal(triangle.map(index => CUBE_VERTICES[index]))), face.normal)).toBeCloseTo(1, 10)
      }
      const perimeter = face.quad.map((vertex, index) => key([vertex, face.quad[(index + 1) % 4]]))
      expect(perimeter.every(edge => CUBE_EDGES.some(candidate => key(candidate) === edge))).toBe(true)
    }
    expect(CUBE_FACES[0].triangles).toEqual([[4, 5, 6], [4, 6, 7]])
  })

  it('uses six distinct face colors and three faces per vertex', () => {
    expect(new Set(CUBE_FACES.map(({ color }) => color)).size).toBe(6)
    expect(facesOfVertex(6).map(index => CUBE_FACES[index].id)).toEqual(['front', 'right', 'top'])
    expect(facesOfVertex(0).map(index => CUBE_FACES[index].id)).toEqual(['left', 'back', 'bottom'])
  })

  it('transforms cube instances and packs fragment owners', () => {
    const cube = createCube(composeSRT({ rx: 0, ry: 0, rz: 0, sx: 0.5, sy: 0.5, sz: 0.5, tx: 3, ty: 0, tz: 0 }), undefined, 4)
    expect(cubeWorldVertices(cube.model)[6]).toEqual([3.5, 0.5, 0.5])
    expect(decodeOwner(ownerId(4, 7))).toEqual({ cube: 4, triangle: 7, face: 3, half: 1 })
    expect(scaleRgb(0x58a8ef, 0.5)).toBe(0x2c5478)
  })
})
