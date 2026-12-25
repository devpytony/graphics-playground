import { lazy, Suspense, useEffect } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { newTab } from '../components/newTab'
import { AboutPage } from '../pages/AboutPage'
import { ExperimentsPage } from '../pages/ExperimentsPage'
import { GalleryPage } from '../pages/GalleryPage'
import { HomePage } from '../pages/HomePage'

const CurvePage = lazy(() => import('../pages/CurvePage').then(module => ({ default: module.CurvePage })))
const LineDrawingPage = lazy(() => import('../pages/LineDrawingPage').then(module => ({ default: module.LineDrawingPage })))
const LineClippingPage = lazy(() => import('../pages/LineClippingPage').then(module => ({ default: module.LineClippingPage })))
const ThreeDTransformsPage = lazy(() => import('../pages/ThreeDTransformsPage').then(module => ({ default: module.ThreeDTransformsPage })))
const ThreeDCameraPage = lazy(() => import('../pages/ThreeDCameraPage').then(module => ({ default: module.ThreeDCameraPage })))
const ThreeDVisibilityPage = lazy(() => import('../pages/ThreeDVisibilityPage').then(module => ({ default: module.ThreeDVisibilityPage })))
const ThreeDPipelinePage = lazy(() => import('../pages/ThreeDPipelinePage').then(module => ({ default: module.ThreeDPipelinePage })))
const ThreeDScenesPage = lazy(() => import('../pages/ThreeDScenesPage').then(module => ({ default: module.ThreeDScenesPage })))
const FractalMandelbrotJuliaPage = lazy(() => import('../pages/FractalMandelbrotJuliaPage').then(module => ({ default: module.FractalMandelbrotJuliaPage })))
const FractalOrbitsPage = lazy(() => import('../pages/FractalOrbitsPage').then(module => ({ default: module.FractalOrbitsPage })))
const FractalGeometryPage = lazy(() => import('../pages/FractalGeometryPage').then(module => ({ default: module.FractalGeometryPage })))

const titles: Record<string, string> = {
  '/': 'Graphics Playground',
  '/experiments': 'Experiments',
  '/curves/epicycloid': 'Epicycloid',
  '/curves/epitrochoid': 'Epitrochoid',
  '/rasterization/line-drawing': 'Line Drawing',
  '/rasterization/line-clipping': 'Line Clipping',
  '/3d/transforms': 'Cube & Transforms',
  '/3d/camera': 'Camera & Projection',
  '/3d/visibility': 'Visibility & Rasterization',
  '/3d/pipeline': 'Rendering Pipeline',
  '/3d/scenes': '3D Compositions',
  '/fractals/mandelbrot-julia': 'Mandelbrot & Julia',
  '/fractals/orbits': 'Complex Plane & Orbits',
  '/fractals/geometry': 'Nature & Geometry',
  '/gallery': 'Gallery',
  '/about': 'About Graphics Playground',
}

const familyRedirects: Record<string, string> = {
  '/curves': '/experiments#curves',
  '/rasterization': '/experiments#rasterization',
  '/3d': '/experiments#3d',
  '/fractals': '/experiments#fractals',
}

export const repositoryUrl = 'https://github.com/devpytony/graphics-playground'

export function App() {
  const { pathname, search, hash } = useLocation()
  const navigation = useNavigationType()
  const path = pathname.replace(/\/+$/, '') || '/'
  const inExperiments = path === '/experiments' || /^\/(curves|rasterization|3d|fractals)(\/|$)/.test(path)

  useEffect(() => {
    if (path in familyRedirects) return
    const page = titles[path] ?? 'Page not found'
    document.title = path === '/'
      ? 'Graphics Playground · devnull.express'
      : `${page} · Graphics Playground · devnull.express`
  }, [path])

  useEffect(() => {
    const target = hash ? document.getElementById(hash.slice(1)) : null
    if (target) target.scrollIntoView()
    else if (navigation !== 'POP') window.scrollTo(0, 0)
  }, [navigation, pathname, search, hash])

  return (
    <div className="site-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <span id={newTab['aria-describedby']} hidden>{newTab.title}</span>
      <header className="site-header">
        <div className="site-identity">
          <a className="brand" href="https://devnull.express" {...newTab}>
            <span className="brand-mark" aria-hidden="true"><span>&lt;</span><span>&gt;</span></span>
            devnull.express
          </a>
          {pathname === '/'
            ? <h1><Link to="/">Graphics Playground</Link></h1>
            : <Link className="site-title" to="/">Graphics Playground</Link>}
        </div>
        <nav className="site-nav" aria-label="Main navigation">
          <Link to="/experiments" aria-current={inExperiments ? 'page' : undefined}>Experiments</Link>
          <NavLink to="/gallery">Gallery</NavLink>
          <NavLink to="/about">About</NavLink>
          <a href={repositoryUrl} {...newTab}>GitHub <span aria-hidden="true">↗</span></a>
        </nav>
      </header>
      <main id="main-content" tabIndex={-1}>
        <Suspense fallback={<p className="panel page-panel" role="status">Loading experiment…</p>}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/experiments" element={<ExperimentsPage />} />
            {Object.entries(familyRedirects).map(([from, to]) => (
              <Route key={from} path={from} element={<Navigate to={to} replace />} />
            ))}
            <Route path="/curves/epicycloid" element={<CurvePage key={`epicycloid${search}`} kind="epicycloid" />} />
            <Route path="/curves/epitrochoid" element={<CurvePage key={`epitrochoid${search}`} kind="epitrochoid" />} />
            <Route path="/rasterization/line-drawing" element={<LineDrawingPage key={search} />} />
            <Route path="/rasterization/line-clipping" element={<LineClippingPage key={search} />} />
            <Route path="/3d/transforms" element={<ThreeDTransformsPage key={search} />} />
            <Route path="/3d/camera" element={<ThreeDCameraPage key={search} />} />
            <Route path="/3d/visibility" element={<ThreeDVisibilityPage key={search} />} />
            <Route path="/3d/pipeline" element={<ThreeDPipelinePage key={search} />} />
            <Route path="/3d/scenes" element={<ThreeDScenesPage key={search} />} />
            <Route path="/fractals/mandelbrot-julia" element={<FractalMandelbrotJuliaPage key={search} />} />
            <Route path="/fractals/orbits" element={<FractalOrbitsPage key={search} />} />
            <Route path="/fractals/geometry" element={<FractalGeometryPage key={search} />} />
            <Route path="/gallery" element={<GalleryPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="*" element={<section className="panel page-panel">
              <h1>Page not found</h1>
              <Link className="button" to="/">Go to Graphics Playground</Link>
            </section>} />
          </Routes>
        </Suspense>
      </main>
      <footer className="site-footer">
        <span>Technology for life, not life for technology.</span>
        <span>By <a href="https://devnull.express" {...newTab}>DevPyTony</a></span>
      </footer>
    </div>
  )
}
