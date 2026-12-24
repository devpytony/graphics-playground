import { expect, test, type Locator, type Page } from '@playwright/test'
import { curatedPresets } from '../../src/modules/curves/presets'
import { curveUrl } from '../../src/modules/curves/sharing'
import { featuredRasterizationPresets } from '../../src/modules/rasterization/presets'
import {
  compositionSettings, cubeWaveShowcase, galleryThreeDShowcases, infiniteTunnelShowcase, type ThreeDShowcase,
} from '../../src/modules/graphics3d/showcase'
import {
  escapeShowcaseSettings, galleryFractalShowcases, juliaSpiralShowcase, seahorseShowcase, type FractalShowcase,
} from '../../src/modules/fractals/showcase'

const [stringArt, trapezoidClip] = featuredRasterizationPresets
const live = (page: Page) => page.getByRole('region', { name: 'Live experiment' })
const showcaseName = (page: Page) => live(page).getByRole('heading', { level: 3 })
const nextPreview = (page: Page) => live(page).getByRole('button', { name: 'Next preview', exact: true })
const coordinate = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })

function pathAndSearch(page: Page) {
  const url = new URL(page.url())
  return url.pathname + url.search
}

async function expectPaintedCanvas(canvas: Locator) {
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => {
    const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height)
    return new Set(new Uint32Array(data.buffer)).size
  })).toBeGreaterThan(8)
}

async function canvasPixels(canvas: Locator) {
  return canvas.evaluate((element: HTMLCanvasElement) => {
    const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height)
    let hash = 0
    for (let index = 0; index < data.length; index += 1) hash = (hash * 31 + data[index]) | 0
    return hash
  })
}

function threeDSettings(page: Page, showcase: ThreeDShowcase) {
  return compositionSettings(showcase.state, page.viewportSize()!.width).map(({ label, value }) => [label, value])
}

async function expectShowcase(page: Page, name: string, category: string, href: string, settings: string[][]) {
  await expect(showcaseName(page)).toHaveText(name)
  await expect(live(page).getByText(category, { exact: true })).toBeVisible()
  await expect(live(page).getByRole('link', { name: /Open experiment/ })).toHaveAttribute('href', href)
  await expect(live(page).getByRole('link', { name: `Open ${name} in ${category}` })).toHaveAttribute('href', href)
  const rows = live(page).locator('.live-settings > div')
  await expect(rows).toHaveCount(settings.length)
  for (const [index, [term, value]] of settings.entries()) {
    await expect(rows.nth(index).locator('dt')).toHaveText(term)
    await expect(rows.nth(index).locator('dd')).toHaveText(value)
  }
  await expectPaintedCanvas(live(page).getByRole('img', { name: `${name} artwork` }))
}

test('opens the illustrated preset from the home experiment and the gallery', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const preset = curatedPresets[0]
  const deepLink = curveUrl(preset.config)

  await page.goto('/')
  await expect(page.getByRole('link', { name: /Open experiment/ })).toHaveAttribute('href', deepLink)
  await page.getByRole('link', { name: /Open experiment/ }).click()
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(deepLink)
  await expect(page.getByRole('spinbutton', { name: 'Fixed radius (R)', exact: true }))
    .toHaveValue(String(preset.config.geometry.R))

  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Gallery' }).click()
  const curatedCard = page.getByRole('link', { name: new RegExp(preset.name, 'i') })
  await expect(curatedCard).toHaveAttribute('href', deepLink)
  await curatedCard.click()
  await expect(page.getByRole('spinbutton', { name: 'Rolling radius (r)', exact: true }))
    .toHaveValue(String(preset.config.geometry.r))
})

async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
}

async function expectStringArtWorkbench(page: Page) {
  await expect.poll(() => pathAndSearch(page)).toBe(stringArt.href)
  await expect(page.getByLabel('Pattern')).toHaveValue('four-quadrant')
  await expect(page.getByLabel('Grid resolution')).toHaveValue('64')
  await expect(page.getByRole('slider', { name: 'Lines per axis' })).toHaveValue('12')
  await expect(page.getByLabel('Palette')).toHaveValue('blue-amber')
}

async function expectCompositionWorkbench(page: Page, showcase: ThreeDShowcase) {
  await expect.poll(() => pathAndSearch(page)).toBe(showcase.href)
  await expect(page.getByRole('heading', { level: 1, name: '3D Compositions', exact: true })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Composition', exact: true }).getByRole('button', { name: showcase.name, exact: true }))
    .toHaveAttribute('aria-pressed', 'true')
  const share = page.locator('details.share-tools')
  if (!await share.evaluate((element: HTMLDetailsElement) => element.open)) await share.locator('summary').click()
  await expect.poll(async () => {
    const url = new URL(await page.getByRole('textbox', { name: 'Share URL' }).inputValue())
    // Under reduced motion the composition is frozen on its curated frame, which Share records as `t`.
    url.searchParams.delete('t')
    return url.pathname + url.search
  }).toBe(showcase.href)
}

async function expectTrapezoidWorkbench(page: Page) {
  await expect.poll(() => pathAndSearch(page)).toBe(trapezoidClip.href)
  await expect(page.getByRole('group', { name: 'Window mode' }).getByRole('button', { name: 'Freeform', exact: true }))
    .toHaveAttribute('aria-pressed', 'true')
  const fields = {
    'A x': 3, 'A y': 13, 'B x': 29, 'B y': 21,
    'V0 x': 7, 'V0 y': 7, 'V1 x': 25, 'V1 y': 7, 'V2 x': 21, 'V2 y': 25, 'V3 x': 11, 'V3 y': 25,
  }
  for (const [name, value] of Object.entries(fields)) await expect(coordinate(page, name)).toHaveValue(String(value))
}

async function expectFractalWorkbench(page: Page, showcase: FractalShowcase) {
  await expect.poll(() => pathAndSearch(page)).toBe(showcase.href)
  const share = page.locator('details.share-tools')
  if (!await share.evaluate((element: HTMLDetailsElement) => element.open)) await share.locator('summary').click()
  await expect.poll(async () => {
    const url = new URL(await page.getByRole('textbox', { name: 'Share URL' }).inputValue())
    return url.pathname + url.search
  }).toBe(showcase.href)
}

function fractalSettings(showcase: FractalShowcase) {
  if (showcase.preview.kind !== 'escape') throw new Error('Expected an escape-time showcase.')
  return escapeShowcaseSettings(showcase.preview.state).map(({ label, value }) => [label, value])
}

test('steps through the featured rotation across all four modules with Next preview', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(showcaseName(page)).toHaveText('Aurora')
  await expect(live(page).getByRole('button', { name: 'Play preview', exact: true })).toBeVisible()

  await nextPreview(page).focus()
  await page.keyboard.press('Enter')
  await expect(nextPreview(page)).toBeFocused()
  await expectShowcase(page, 'Seahorse Valley', 'Fractal Explorer', seahorseShowcase.href, fractalSettings(seahorseShowcase))
  await expect(live(page).locator('.live-phase')).toHaveText('Finished')

  await nextPreview(page).click()
  await expectShowcase(page, 'Cube Wave', '3D Graphics', cubeWaveShowcase.href, threeDSettings(page, cubeWaveShowcase))
  await expect(live(page).getByRole('button', { name: 'Play preview', exact: true })).toBeVisible()
  await expect(live(page).locator('.live-phase')).toHaveText('Finished')

  await nextPreview(page).click()
  await expectShowcase(page, 'String Art', 'Line Drawing', stringArt.href, [
    ['Grid', '64 × 64'], ['Layout', 'Four quadrants'], ['Lines per axis', '12'], ['Segments', '48'],
  ])

  await nextPreview(page).click()
  await expect(showcaseName(page)).toHaveText('Golden Orbit')
  await expect(live(page).getByRole('link', { name: /Open experiment/ })).toHaveAttribute('href', curveUrl(curatedPresets[1].config))

  await nextPreview(page).click()
  await expectShowcase(page, 'Julia Spiral', 'Fractal Explorer', juliaSpiralShowcase.href, fractalSettings(juliaSpiralShowcase))

  await nextPreview(page).click()
  await expectShowcase(page, 'Infinite Tunnel', '3D Graphics', infiniteTunnelShowcase.href, threeDSettings(page, infiniteTunnelShowcase))

  await nextPreview(page).click()
  await expectShowcase(page, 'Trapezoid Clip', 'Line Clipping', trapezoidClip.href, [
    ['Algorithm', 'Cyrus–Beck'], ['Grid', '32 × 32'], ['Segment', '(3, 13) → (29, 21)'], ['Visible t', '[0.22, 0.74]'],
  ])
  await expect(live(page).getByRole('button', { name: 'Play preview', exact: true })).toBeVisible()

  for (const name of ['Sakura', 'Prism', 'Aurora', 'Seahorse Valley', 'Cube Wave']) {
    await nextPreview(page).click()
    await expect(showcaseName(page)).toHaveText(name)
  }
  await live(page).getByRole('link', { name: 'Open Cube Wave in 3D Graphics' }).click()
  await expectCompositionWorkbench(page, cubeWaveShowcase)

  const open = async (clicks: number, name: string) => {
    await page.goto('/')
    for (let index = 0; index < clicks; index += 1) await nextPreview(page).click()
    await expect(showcaseName(page)).toHaveText(name)
  }
  await open(1, 'Seahorse Valley')
  await live(page).getByRole('link', { name: /Open experiment/ }).click()
  await expectFractalWorkbench(page, seahorseShowcase)
  await open(3, 'String Art')
  await live(page).getByRole('link', { name: 'Open String Art in Line Drawing' }).click()
  await expectStringArtWorkbench(page)
  await open(5, 'Julia Spiral')
  await live(page).getByRole('link', { name: 'Open Julia Spiral in Fractal Explorer' }).click()
  await expectFractalWorkbench(page, juliaSpiralShowcase)
  await open(6, 'Infinite Tunnel')
  await live(page).getByRole('link', { name: /Open experiment/ }).click()
  await expectCompositionWorkbench(page, infiniteTunnelShowcase)
  await open(7, 'Trapezoid Clip')
  await live(page).getByRole('link', { name: /Open experiment/ }).click()
  await expectTrapezoidWorkbench(page)
})

test('plays one 3D and one fractal showcase cycle on demand under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.clock.install()
  await page.goto('/')
  for (const [name, category] of [['Seahorse Valley', 'Fractal Explorer'], ['Cube Wave', '3D Graphics']]) {
    await nextPreview(page).click()
    await expect(showcaseName(page)).toHaveText(name)
    await expect(live(page).getByText(category, { exact: true })).toBeVisible()
    const phase = live(page).locator('.live-phase')
    const artwork = live(page).getByRole('img', { name: `${name} artwork` })
    await expectPaintedCanvas(artwork)
    if (name === 'Seahorse Valley') await expect(artwork).toHaveAttribute('data-render', 'done')
    const still = await canvasPixels(artwork)
    await page.clock.runFor(10_000)
    expect(await canvasPixels(artwork)).toBe(still)
    await expect(showcaseName(page)).toHaveText(name)

    await live(page).getByRole('button', { name: 'Play preview', exact: true }).click()
    await expect(phase).toHaveText('Animating')
    await page.clock.runFor(1_000)
    await expect.poll(() => canvasPixels(artwork)).not.toBe(still)
    await page.clock.runFor(4_200)
    await expect(phase).toHaveText('Finished')
    await page.clock.runFor(10_000)
    await expect(showcaseName(page)).toHaveText(name)
  }
})

test('rotates automatically and pauses for Pause preview and hidden tabs', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install()
  await page.goto('/')
  const phase = live(page).locator('.live-phase')
  await expect(showcaseName(page)).toHaveText('Aurora')

  await nextPreview(page).click()
  await expect(showcaseName(page)).toHaveText('Seahorse Valley')
  await nextPreview(page).click()
  await expect(showcaseName(page)).toHaveText('Cube Wave')
  await expect(phase).toHaveText('Animating')
  const artwork = live(page).getByRole('img', { name: 'Cube Wave artwork' })
  await expectPaintedCanvas(artwork)
  const first = await canvasPixels(artwork)
  await page.clock.runFor(1_000)
  await expect.poll(() => canvasPixels(artwork)).not.toBe(first)
  await page.clock.runFor(4_200)
  await expect(phase).toHaveText('Finished')
  await page.clock.runFor(1_700)
  await expect(showcaseName(page)).toHaveText('String Art')
  await expect(phase).toHaveText('Drawing')
  await page.clock.runFor(5_200)
  await expect(phase).toHaveText('Finished')
  await page.clock.runFor(1_700)
  await expect(showcaseName(page)).toHaveText('Golden Orbit')

  await nextPreview(page).click()
  await expect(showcaseName(page)).toHaveText('Julia Spiral')
  await expect(phase).toHaveText('Animating')
  const spiral = live(page).getByRole('img', { name: 'Julia Spiral artwork' })
  await expect(spiral).toHaveAttribute('data-render', 'done')
  const spiralStart = await canvasPixels(spiral)
  await page.clock.runFor(1_000)
  await expect.poll(() => canvasPixels(spiral)).not.toBe(spiralStart)
  await setHidden(page, true)
  await expect(phase).toHaveText('Paused')
  await setHidden(page, false)
  await expect(phase).toHaveText('Animating')
  await page.clock.runFor(4_200)
  await expect(phase).toHaveText('Finished')
  await page.clock.runFor(1_700)
  await expect(showcaseName(page)).toHaveText('Infinite Tunnel')
  await expect(phase).toHaveText('Animating')
  await live(page).getByRole('button', { name: 'Pause preview', exact: true }).click()
  await expect(phase).toHaveText('Paused')
  await page.clock.runFor(20_000)
  await expect(showcaseName(page)).toHaveText('Infinite Tunnel')
  await live(page).getByRole('button', { name: 'Play preview', exact: true }).click()
  await expect(phase).toHaveText('Animating')
  await setHidden(page, true)
  await expect(phase).toHaveText('Paused')
  await page.clock.runFor(20_000)
  await expect(showcaseName(page)).toHaveText('Infinite Tunnel')
  await setHidden(page, false)
  await expect(phase).toHaveText('Animating')
  await page.clock.runFor(7_000)
  await expect(showcaseName(page)).toHaveText('Trapezoid Clip')
  await expect(phase).toHaveText('Clipping')
  await live(page).getByRole('button', { name: 'Pause preview', exact: true }).click()
  await expect(phase).toHaveText('Paused')
  await page.clock.runFor(20_000)
  await expect(showcaseName(page)).toHaveText('Trapezoid Clip')
  await expect(phase).toHaveText('Paused')

  await live(page).getByRole('button', { name: 'Play preview', exact: true }).click()
  await expect(phase).toHaveText('Clipping')
  await setHidden(page, true)
  await expect(phase).toHaveText('Paused')
  await page.clock.runFor(20_000)
  await expect(showcaseName(page)).toHaveText('Trapezoid Clip')

  await setHidden(page, false)
  await expect(phase).toHaveText('Clipping')
  await page.clock.runFor(7_500)
  await expect(showcaseName(page)).toHaveText('Sakura')
})

test('lists Rasterization, 3D, and fractal presets in the gallery and opens their exact configurations', async ({ page }) => {
  await page.goto('/gallery')
  const curated = page.getByRole('region', { name: 'Curated presets' })
  await expect(curated.getByRole('listitem')).toHaveCount(24)
  await expect(curated.getByRole('heading', { level: 3 })).toHaveText([
    ...curatedPresets.map(({ name }) => name), 'String Art', 'Trapezoid Clip',
    'Cube Wave', 'Infinite Tunnel', 'Double Helix', 'Exploded Cube',
    'Koch Snowflake', 'Barnsley Fern', 'Sierpiński Chaos', 'Seahorse Valley', 'Douady’s Rabbit', 'Mandelbrot × Julia',
  ])

  for (const [preset, caption] of [[stringArt, 'Line Drawing'], [trapezoidClip, 'Line Clipping']] as const) {
    const card = curated.getByRole('link', { name: preset.name, exact: true })
    await expect(card).toHaveAttribute('href', preset.href)
    await expect(card.getByText(caption, { exact: true })).toBeVisible()
    await card.scrollIntoViewIfNeeded()
    await expectPaintedCanvas(card.getByRole('img', { name: `${preset.name} artwork` }))
  }

  for (const showcase of galleryThreeDShowcases) {
    const card = curated.getByRole('link', { name: showcase.name, exact: true })
    await expect(card).toHaveAttribute('href', showcase.href)
    await expect(card.getByText('3D Graphics', { exact: true })).toBeVisible()
    await card.scrollIntoViewIfNeeded()
    await expectPaintedCanvas(card.getByRole('img', { name: `${showcase.name} artwork` }))
  }

  for (const showcase of galleryFractalShowcases) {
    const card = curated.getByRole('link', { name: showcase.name, exact: true })
    await expect(card).toHaveAttribute('href', showcase.href)
    await expect(card.getByText('Fractal Explorer', { exact: true })).toBeVisible()
    await card.scrollIntoViewIfNeeded()
    await expectPaintedCanvas(card.getByRole('img', { name: `${showcase.name} artwork`, exact: true }))
  }

  await curated.getByRole('link', { name: 'String Art', exact: true }).click()
  await expectStringArtWorkbench(page)
  await page.goBack()
  await curated.getByRole('link', { name: 'Trapezoid Clip', exact: true }).click()
  await expectTrapezoidWorkbench(page)
  for (const showcase of galleryThreeDShowcases) {
    await page.goBack()
    await curated.getByRole('link', { name: showcase.name, exact: true }).click()
    await expectCompositionWorkbench(page, showcase)
  }
  for (const showcase of galleryFractalShowcases) {
    await page.goto('/gallery')
    await curated.getByRole('link', { name: showcase.name, exact: true }).click()
    await expectFractalWorkbench(page, showcase)
  }
})

test('saves a local preset, finds it after reload, and restores a share URL', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/curves/epitrochoid')
  const offset = page.getByRole('spinbutton', { name: 'Tracing offset (d/r)', exact: true })
  await offset.fill('1.234')
  await offset.press('Enter')
  await expect(offset).toHaveValue('1.234')

  await page.getByText('Presets', { exact: true }).click()
  await page.getByLabel('Preset name', { exact: true }).fill('My Local Curve')
  await page.getByRole('button', { name: 'Save preset', exact: true }).click()
  await expect(page.getByText('Saved “My Local Curve” in this browser.')).toBeVisible()

  await page.getByText('Share', { exact: true }).click()
  const url = await page.getByLabel('Share URL', { exact: true }).inputValue()
  await page.goto(url)
  await expect(offset).toHaveValue('1.234')

  await page.goto('/gallery')
  await page.reload()
  await page.getByRole('link', { name: /My Local Curve/ }).click()
  await expect(offset).toHaveValue('1.234')

  await page.goto('/gallery')
  await expect(page.getByRole('region', { name: 'Curated presets' }).getByRole('listitem')).toHaveCount(24)
  const saved = page.getByRole('region', { name: 'Saved presets' })
  await expect(saved.getByRole('link', { name: 'My Local Curve', exact: true })).toBeVisible()
  await saved.getByRole('button', { name: 'Remove My Local Curve', exact: true }).click()
  await expect(saved.getByRole('status')).toHaveText('Removed My Local Curve.')
  await expect(saved.getByRole('link', { name: 'My Local Curve', exact: true })).toHaveCount(0)
})

test('uses safe defaults for a bad URL and reports unavailable local storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('storage disabled', 'SecurityError') },
    })
  })
  await page.goto('/curves/epicycloid?config=bad')
  await expect(page.getByRole('alert')).toContainText('Showing the default preset.')
  await expect(page.getByRole('heading', { name: 'Epicycloid', exact: true })).toBeVisible()
  await page.getByText('Presets', { exact: true }).click()
  await page.getByLabel('Preset name', { exact: true }).fill('Blocked')
  await page.getByRole('button', { name: 'Save preset', exact: true }).click()
  await expect(page.locator('.preset-tools').getByRole('alert')).toBeVisible()
})
