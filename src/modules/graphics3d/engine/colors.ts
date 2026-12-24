/** Canvas colors mirroring `src/styles/tokens.css`. */
export const THREE_D_COLORS = {
  background: '#0c121a',
  canvas: '#152635',
  border: '#405267',
  borderContainer: '#304355',
  text: '#e9edf2',
  muted: '#a4b5c8',
  accent: '#85cefa',
  brandBlue: '#58a8ef',
  orange: '#ffc284',
  danger: '#ffa4a4',
  violet: '#d7bcff',
  success: '#6ee7b7',
} as const

export const THREE_D_RGB = {
  background: 0x0c121a,
  canvas: 0x152635,
  border: 0x405267,
  edge: 0x0c121a,
} as const

export const AXIS_COLORS = { x: THREE_D_COLORS.danger, y: THREE_D_COLORS.success, z: THREE_D_COLORS.accent } as const
