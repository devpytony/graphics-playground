import { validateConfig, type ConfigValidation, type CurveConfig } from './config'

export const MAX_CONFIG_FILE_BYTES = 16 * 1024
export const MAX_SHARED_URL_LENGTH = 1800

export function serializeConfig(config: CurveConfig): string {
  const validation = validateConfig(config)
  if (!validation.ok) throw new RangeError(validation.error)
  return JSON.stringify(validation.value)
}

export function parseConfig(text: string): ConfigValidation {
  if (text.length > MAX_CONFIG_FILE_BYTES || new TextEncoder().encode(text).byteLength > MAX_CONFIG_FILE_BYTES) {
    return { ok: false, error: 'The configuration exceeds the 16 KiB size limit.' }
  }

  let data: unknown
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    return { ok: false, error: 'The configuration contains invalid JSON.' }
  }
  return validateConfig(data)
}

export function curveUrl(config: CurveConfig): string {
  const encoded = btoa(serializeConfig(config)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const url = `/curves/${config.kind}?config=${encoded}`
  if (url.length > MAX_SHARED_URL_LENGTH) {
    throw new RangeError(`The shared URL exceeds ${MAX_SHARED_URL_LENGTH} characters.`)
  }
  return url
}

export function decodeSharedConfig(search: string): ConfigValidation | null {
  if (search.length + '/curves/epitrochoid'.length > MAX_SHARED_URL_LENGTH) {
    return { ok: false, error: `The shared URL exceeds ${MAX_SHARED_URL_LENGTH} characters.` }
  }

  const configs = new URLSearchParams(search).getAll('config')
  if (configs.length === 0) return null
  const [encoded] = configs
  if (configs.length !== 1 || !/^[A-Za-z0-9_-]+$/.test(encoded) || encoded.length % 4 === 1) {
    return { ok: false, error: 'The shared configuration is malformed.' }
  }

  let decoded: string
  try {
    decoded = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'))
  } catch {
    return { ok: false, error: 'The shared configuration is malformed.' }
  }
  return parseConfig(decoded)
}
