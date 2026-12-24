import { lazy, Suspense, type ComponentProps } from 'react'
import type { CompositionPreview, CubeWavePreview, ThreeDCatalogPreview } from './ThreeDShowcasePreviews'

// Home, Experiments, and Gallery load eagerly; the software renderer behind their 3D previews arrives as a separate chunk.
const previews = () => import('./ThreeDShowcasePreviews')
const CompositionChunk = lazy(() => previews().then(module => ({ default: module.CompositionPreview })))
const CatalogChunk = lazy(() => previews().then(module => ({ default: module.ThreeDCatalogPreview })))
const CubeWaveChunk = lazy(() => previews().then(module => ({ default: module.CubeWavePreview })))

export function LazyCompositionPreview(props: ComponentProps<typeof CompositionPreview>) {
  return <Suspense fallback={null}><CompositionChunk {...props} /></Suspense>
}

export function LazyThreeDCatalogPreview(props: ComponentProps<typeof ThreeDCatalogPreview>) {
  return <Suspense fallback={null}><CatalogChunk {...props} /></Suspense>
}

export function LazyCubeWavePreview(props: ComponentProps<typeof CubeWavePreview>) {
  return <Suspense fallback={null}><CubeWaveChunk {...props} /></Suspense>
}
