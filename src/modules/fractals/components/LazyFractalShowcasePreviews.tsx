import { lazy, Suspense, type ComponentProps } from 'react'
import type { FractalCatalogPreview, FractalShowcasePreview } from './FractalShowcasePreviews'

// Home, Experiments, and Gallery load eagerly; fractal kernels and previews arrive as a separate chunk.
const previews = () => import('./FractalShowcasePreviews')
const ShowcaseChunk = lazy(() => previews().then(module => ({ default: module.FractalShowcasePreview })))
const CatalogChunk = lazy(() => previews().then(module => ({ default: module.FractalCatalogPreview })))

export function LazyFractalShowcasePreview(props: ComponentProps<typeof FractalShowcasePreview>) {
  return <Suspense fallback={null}><ShowcaseChunk {...props} /></Suspense>
}

export function LazyFractalCatalogPreview(props: ComponentProps<typeof FractalCatalogPreview>) {
  return <Suspense fallback={null}><CatalogChunk {...props} /></Suspense>
}
