import type { Pose, Size } from '../types'

/** Logical viewport used for reproducible pipeline pixel coordinates (`px`, `py`) in URLs and readouts. */
export const REFERENCE_VIEWPORT: Size = { width: 400, height: 300 }

export const DEFAULT_POSE: Pose = { rx: 22, ry: -32, rz: 8, sx: 1, sy: 1, sz: 1, tx: 0, ty: 0, tz: 0 }
