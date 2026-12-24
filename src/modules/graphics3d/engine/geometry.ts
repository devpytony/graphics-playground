import { transformPoint, toVec3 } from '../math/mat4'
import { cross, sub } from '../math/vec'
import type { FaceId, Mat4, Vec3, VertexIndex } from '../types'

export const VERTEX_INDICES: readonly VertexIndex[] = [0, 1, 2, 3, 4, 5, 6, 7]

/** Canonical cube `[-1, 1]³`: back face `z = -1` holds `V0..V3`, front face `z = +1` holds `V4..V7`. */
export const CUBE_VERTICES: readonly Vec3[] = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1],
]

/** The twelve cube edges, stored separately from the six interior triangle diagonals. */
export const CUBE_EDGES: readonly (readonly [VertexIndex, VertexIndex])[] = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
]

export interface CubeFace {
  id: FaceId
  name: string
  axis: string
  label: string
  normal: Vec3
  /** Counter-clockwise when viewed from outside the cube. */
  quad: readonly [VertexIndex, VertexIndex, VertexIndex, VertexIndex]
  triangles: readonly [readonly [VertexIndex, VertexIndex, VertexIndex], readonly [VertexIndex, VertexIndex, VertexIndex]]
  diagonal: readonly [VertexIndex, VertexIndex]
  color: string
}

function face(id: FaceId, name: string, axis: string, normal: Vec3, quad: CubeFace['quad'], color: string): CubeFace {
  const [a, b, c, d] = quad
  return { id, name, axis, label: `${name} (${axis})`, normal, quad, triangles: [[a, b, c], [a, c, d]], diagonal: [a, c], color }
}

export const CUBE_FACES: readonly CubeFace[] = [
  face('front', 'Front', '+Z', [0, 0, 1], [4, 5, 6, 7], '#58a8ef'),
  face('right', 'Right', '+X', [1, 0, 0], [5, 1, 2, 6], '#ffc284'),
  face('top', 'Top', '+Y', [0, 1, 0], [7, 6, 2, 3], '#85cefa'),
  face('left', 'Left', '-X', [-1, 0, 0], [0, 4, 7, 3], '#d7bcff'),
  face('back', 'Back', '-Z', [0, 0, -1], [1, 0, 3, 2], '#6ee7b7'),
  face('bottom', 'Bottom', '-Y', [0, -1, 0], [0, 1, 5, 4], '#ffa4a4'),
]

export interface CubeTriangle {
  /** `face * 2 + half`, also used as the triangle id within one cube. */
  index: number
  face: number
  half: 0 | 1
  vertices: readonly [VertexIndex, VertexIndex, VertexIndex]
}

export const CUBE_TRIANGLES: readonly CubeTriangle[] = CUBE_FACES.flatMap((cubeFace, faceIndex) =>
  cubeFace.triangles.map((vertices, half) => ({ index: faceIndex * 2 + half, face: faceIndex, half: half as 0 | 1, vertices })))

export const FACE_DIAGONALS = CUBE_FACES.map(({ diagonal }) => diagonal)

export function vertexLabel(index: number): string {
  return `V${index}`
}

export function facesOfVertex(vertex: VertexIndex): number[] {
  return CUBE_FACES.flatMap((cubeFace, index) => cubeFace.quad.includes(vertex) ? [index] : [])
}

export function quadNormal(points: readonly Vec3[]): Vec3 {
  return cross(sub(points[1], points[0]), sub(points[2], points[0]))
}

export function hexToRgb(hex: string): number {
  return Number.parseInt(hex.slice(1), 16)
}

export function rgbToHex(rgb: number): string {
  return `#${rgb.toString(16).padStart(6, '0')}`
}

export function scaleRgb(rgb: number, factor: number): number {
  const channel = (shift: number) => Math.max(0, Math.min(255, Math.round(((rgb >> shift) & 255) * factor)))
  return (channel(16) << 16) | (channel(8) << 8) | channel(0)
}

export function mixRgb(a: number, b: number, t: number): number {
  const channel = (shift: number) => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t)
  return (channel(16) << 16) | (channel(8) << 8) | channel(0)
}

export const DEFAULT_FACE_RGB: readonly number[] = CUBE_FACES.map(({ color }) => hexToRgb(color))

/** One renderable cube: a model matrix plus six `0xRRGGBB` face colors in `CUBE_FACES` order. */
export interface CubeInstance {
  id: number
  model: Mat4
  faceColors: readonly number[]
  /** Optional edge color used by software wireframe outlines. */
  edgeColor?: number
}

export function createCube(model: Mat4, faceColors: readonly number[] = DEFAULT_FACE_RGB, id = 0): CubeInstance {
  return { id, model, faceColors }
}

export function solidColorFaces(rgb: number): number[] {
  return CUBE_FACES.map(() => rgb)
}

export function cubeWorldVertices(model: Mat4): Vec3[] {
  return CUBE_VERTICES.map(vertex => toVec3(transformPoint(model, vertex)))
}

/** Owner id for a rasterized fragment: cube id, face, and triangle half packed together. */
export function ownerId(cube: number, triangle: number): number {
  return cube * 12 + triangle
}

export function decodeOwner(owner: number): { cube: number; triangle: number; face: number; half: 0 | 1 } {
  const triangle = owner % 12
  return { cube: Math.floor(owner / 12), triangle, face: Math.floor(triangle / 2), half: (triangle % 2) as 0 | 1 }
}
