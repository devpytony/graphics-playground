export const radiusDecimalPlaces = 3

export const curveLimits = {
  radius: { min: 0.1, max: 1000, step: 0.001 },
  ratio: { min: 0, max: 3, step: 0.001 },
  revolutions: { min: 1, max: 100, step: 1 },
  samplesPerRevolution: { min: 48, max: 4000, step: 1 },
  lineWidth: { min: 0.25, max: 8, step: 0.05 },
  opacity: { min: 0, max: 1, step: 0.01 },
  zoom: { min: 0.25, max: 5, step: 0.01 },
  maxSamples: 200_000,
} as const
