import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'

const route = '/fractals/mandelbrot-julia'
const mandelbrot = (page: Page) => page.locator('canvas[data-set="mandelbrot"]')
const julia = (page: Page) => page.locator('canvas[data-set="julia"]')
const inspector = (page: Page) => page.getByRole('region', { name: 'Live inspector' })
const readout = (page: Page) => page.getByRole('region', { name: 'Precision Inspector readout' })
const group = (page: Page, name: string) => page.getByRole('group', { name, exact: true })
const re = (page: Page) => page.getByRole('spinbutton', { name: 'Re(c)' })
const im = (page: Page) => page.getByRole('spinbutton', { name: 'Im(c)' })

async function rendered(canvas: Locator) {
  await expect(canvas).toHaveAttribute('data-render', 'done', { timeout: 30_000 })
}

async function pixelHash(canvas: Locator) {
  return canvas.evaluate((element: HTMLCanvasElement) => {
    const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height)
    let hash = 0
    for (let index = 0; index < data.length; index += 7) hash = (hash * 31 + data[index]) | 0
    return `${hash}`
  })
}

async function colorCount(canvas: Locator) {
  return canvas.evaluate((element: HTMLCanvasElement) => {
    const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height)
    return new Set(new Uint32Array(data.buffer)).size
  })
}

async function cameraOf(canvas: Locator) {
  const [cx, cy, zoom] = (await canvas.getAttribute('data-camera'))!.split(',').map(Number)
  return { cx, cy, zoom }
}

/** Screen position of a fraction of the canvas box. */
async function at(canvas: Locator, x: number, y: number) {
  await canvas.scrollIntoViewIfNeeded()
  const box = (await canvas.boundingBox())!
  return { x: box.x + box.width * x, y: box.y + box.height * y }
}

async function shareUrl(page: Page) {
  const share = page.locator('details.share-tools')
  if (!await share.evaluate((element: HTMLDetailsElement) => element.open)) await share.locator('summary').click()
  const url = new URL(await page.getByRole('textbox', { name: 'Share URL' }).inputValue())
  return url.pathname + url.search
}

async function disclosure(page: Page, name: string) {
  const details = page.locator('details').filter({ has: page.locator('summary', { hasText: name }) })
  if (!await details.evaluate((element: HTMLDetailsElement) => element.open)) await details.locator('summary').click()
  return details
}

async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
}

test('opens the University Coursework linked view with a connected Julia set', async ({ page }) => {
  await page.goto(route)
  await expect(page.getByRole('heading', { level: 1, name: 'Mandelbrot & Julia' })).toBeVisible()
  await expect(page).toHaveTitle('Mandelbrot & Julia · Graphics Playground · devnull.express')
  for (const canvas of [mandelbrot(page), julia(page)]) {
    await rendered(canvas)
    expect(await colorCount(canvas)).toBeGreaterThan(20)
  }
  await expect(inspector(page)).toContainText('University Coursework')
  await expect(inspector(page)).toContainText('Connected')
  await expect(re(page)).toHaveValue('-0.122561')
  await expect(im(page)).toHaveValue('0.744862')
  const [left, right] = [(await mandelbrot(page).boundingBox())!, (await julia(page).boundingBox())!]
  expect(right.x).toBeGreaterThan(left.x + left.width - 1)
})

test('chooses c by tap, drag, keyboard, and numbers and updates the Julia set and connectivity', async ({ page }) => {
  await page.goto(route)
  await rendered(julia(page))
  const before = await pixelHash(julia(page))

  const outside = await at(mandelbrot(page), 0.9, 0.1)
  await page.mouse.click(outside.x, outside.y)
  await expect(inspector(page)).toContainText('Fatou dust')
  await expect.poll(() => re(page).inputValue().then(Number)).toBeCloseTo(0.9, 1)
  await rendered(julia(page))
  expect(await pixelHash(julia(page))).not.toBe(before)

  const start = await at(mandelbrot(page), 0.5, 0.5)
  const end = await at(mandelbrot(page), 0.3, 0.5)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 8 })
  await page.mouse.up()
  await expect.poll(() => re(page).inputValue().then(Number)).toBeCloseTo(-1.2, 1)
  await expect(inspector(page)).toContainText('Connected')

  const value = Number(await re(page).inputValue())
  await mandelbrot(page).focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => re(page).inputValue().then(Number)).toBeGreaterThan(value)

  await re(page).fill('0.36')
  await im(page).fill('0.36')
  await expect(inspector(page)).toContainText('Escaped at step 26 · Fatou dust')
  await re(page).fill('9')
  await expect(page.getByText('Enter a number from -4 to 4.')).toBeVisible()
  await expect(inspector(page)).toContainText('Escaped at step 26')
})

test('keeps c fixed while Lock c pans and zooms, and preserves it across view switches', async ({ page }) => {
  await page.goto(route)
  await rendered(mandelbrot(page))
  const lock = page.getByRole('button', { name: /^Lock c \(Zoom Mode\)/ })
  await lock.click()
  await expect(lock).toHaveAttribute('aria-pressed', 'true')
  await expect(mandelbrot(page)).toHaveAttribute('data-mode', 'pan')

  const start = await at(mandelbrot(page), 0.5, 0.5)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 60, start.y + 20, { steps: 5 })
  await page.mouse.up()
  expect((await cameraOf(mandelbrot(page))).cx).toBeLessThan(-0.6)
  await page.mouse.wheel(0, -400)
  await expect.poll(async () => (await cameraOf(mandelbrot(page))).zoom).toBeGreaterThan(1.5)
  await expect(re(page)).toHaveValue('-0.122561')

  await page.getByRole('spinbutton', { name: 'Max iterations' }).fill('120')
  await group(page, 'View mode').getByRole('button', { name: 'Julia' }).click()
  await expect(mandelbrot(page)).toHaveCount(0)
  await rendered(julia(page))
  await group(page, 'View mode').getByRole('button', { name: 'Mandelbrot' }).click()
  await expect(julia(page)).toHaveCount(0)
  await expect(re(page)).toHaveValue('-0.122561')
  await expect(page.getByRole('spinbutton', { name: 'Max iterations' })).toHaveValue('120')
})

test('shows Misiurewicz similarity and can frame the Julia set at z = c', async ({ page }) => {
  await page.goto(route)
  await (await disclosure(page, 'Presets')).getByRole('button', { name: /Misiurewicz Spiral/ }).click()
  await expect(inspector(page)).toContainText('Misiurewicz Spiral')
  await expect(inspector(page)).toContainText('near z = c')
  expect((await cameraOf(mandelbrot(page))).zoom).toBe(250)
  await inspector(page).getByRole('button', { name: 'Zoom Julia to z = c' }).click()
  await expect.poll(async () => (await cameraOf(julia(page))).cx).toBeCloseTo(-0.77568377, 4)
  await rendered(julia(page))
})

test('plays, pauses, and hands a Guided Journey over to manual exploration', async ({ page }) => {
  await page.goto(route)
  const journeys = await disclosure(page, 'Guided Journeys')
  await journeys.getByRole('button', { name: 'Seahorse Valley' }).click()
  const transport = page.getByRole('group', { name: 'Journey playback' })
  await expect(transport.getByRole('status')).toHaveText('Playing')
  await expect.poll(async () => (await cameraOf(mandelbrot(page))).zoom).toBeGreaterThan(3)

  await transport.getByRole('button', { name: 'Pause' }).click()
  await expect(transport.getByRole('status')).toHaveText('Paused')
  const paused = await cameraOf(mandelbrot(page))
  await page.waitForTimeout(300)
  expect(await cameraOf(mandelbrot(page))).toEqual(paused)
  const link = await shareUrl(page)
  expect(link).toMatch(/journey=seahorse&ju=0\.\d+/)

  await transport.getByRole('button', { name: 'Play' }).click()
  const center = await at(mandelbrot(page), 0.5, 0.5)
  await page.mouse.move(center.x, center.y)
  await page.mouse.wheel(0, -200)
  await expect(transport).toHaveCount(0)
  const manual = await cameraOf(mandelbrot(page))
  expect(manual.zoom).toBeGreaterThan(paused.zoom)
  await page.waitForTimeout(300)
  expect(await cameraOf(mandelbrot(page))).toEqual(manual)
  expect(await shareUrl(page)).toMatch(/[?&]zoom=/)

  await page.goto(link)
  await expect(page.getByRole('group', { name: 'Journey playback' }).getByRole('status')).toHaveText('Paused')
  expect(await cameraOf(mandelbrot(page))).toEqual(paused)

  await page.getByRole('group', { name: 'Journey playback' }).getByRole('button', { name: 'Play' }).click()
  await setHidden(page, true)
  await expect(page.getByRole('group', { name: 'Journey playback' }).getByRole('status')).toHaveText('Paused')
  await setHidden(page, false)
  await expect(page.getByRole('group', { name: 'Journey playback' }).getByRole('status')).toHaveText('Paused')
})

test('opens a Guided Journey at its destination under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await (await disclosure(page, 'Guided Journeys')).getByRole('button', { name: 'Julia Dragon' }).click()
  const transport = page.getByRole('group', { name: 'Journey playback' })
  await expect(transport.getByRole('status')).toHaveText('Paused')
  await expect(transport.getByRole('button', { name: 'Play' })).toBeVisible()
  expect((await cameraOf(julia(page))).zoom).toBe(5)
  await rendered(julia(page))
})

test('demonstrates Float32 coordinate collapse against Float64 with the render budget', async ({ page }) => {
  await page.goto(route)
  await (await disclosure(page, 'Precision Inspector')).getByRole('button', { name: /Float32 Wall/ }).click()
  await expect(readout(page)).toContainText('Coordinates: Float32 · Orbit arithmetic: Float32')
  await rendered(mandelbrot(page))
  const distinct = async () => Number((await readout(page).textContent())!.match(/(\d+)\/21 distinct columns/)![1])
  expect(await distinct()).toBeLessThanOrEqual(5)
  const blocks = await pixelHash(mandelbrot(page))

  await page.getByRole('button', { name: 'Toggle Float64 ↔ Float32' }).click()
  await expect(readout(page)).toContainText('21/21 distinct columns · Float64')
  await rendered(mandelbrot(page))
  expect(await pixelHash(mandelbrot(page))).not.toBe(blocks)
  await expect(readout(page)).toContainText('8,294,400,000')
  await expect(readout(page).locator('dt', { hasText: 'Actual iterations' }).locator('+ dd')).toHaveText(/^[\d,]+$/)
  await expect(readout(page).locator('dt', { hasText: 'Worst case' }).locator('+ dd')).toHaveText(/^[\d,]+$/)
  await expect(readout(page).locator('dt', { hasText: 'Interior pixels' }).locator('+ dd')).toHaveText(/^\d+\.\d%$/)
})

test('recolors one locked frame across B&W, discrete, smooth, and palette shift', async ({ page }) => {
  await page.goto(`${route}?view=julia&jr=-0.8&ji=0.156&iter=350`)
  await rendered(julia(page))
  const camera = await cameraOf(julia(page))
  const coloring = group(page, 'Coloring')
  const hashes = []
  for (const mode of ['B&W', 'Discrete', 'Smooth']) {
    await coloring.getByRole('button', { name: mode }).click()
    await rendered(julia(page))
    await expect(inspector(page)).toContainText(mode)
    hashes.push(await pixelHash(julia(page)))
  }
  expect(new Set(hashes).size).toBe(3)
  await page.getByRole('slider', { name: 'Palette shift' }).fill('0.4')
  await expect.poll(() => pixelHash(julia(page))).not.toBe(hashes[2])
  expect(await cameraOf(julia(page))).toEqual(camera)
})

test('stops the palette cycle and disables its controls in B&W without resuming it later', async ({ page }) => {
  await page.goto(`${route}?view=julia`)
  await rendered(julia(page))
  const cycle = page.getByRole('button', { name: 'Cycle palette' })
  const shift = page.getByRole('slider', { name: 'Palette shift' })
  const coloring = group(page, 'Coloring')
  const still = await pixelHash(julia(page))
  await cycle.click()
  await expect.poll(() => pixelHash(julia(page))).not.toBe(still)

  await coloring.getByRole('button', { name: 'B&W' }).click()
  await expect(cycle).toHaveAttribute('aria-pressed', 'false')
  await expect(cycle).toBeDisabled()
  await expect(shift).toBeDisabled()
  // The phase reached while cycling is committed, as with every other way of stopping.
  await expect.poll(() => shift.inputValue().then(Number)).toBeGreaterThan(0)

  await coloring.getByRole('button', { name: 'Smooth' }).click()
  await expect(cycle).toHaveAttribute('aria-pressed', 'false')
  await expect(shift).toBeEnabled()
  await rendered(julia(page))
  await page.waitForTimeout(300)
  const settled = await pixelHash(julia(page))
  await page.waitForTimeout(300)
  expect(await pixelHash(julia(page))).toBe(settled)
})

test('reports representable spacing instead of 0 at the centre of the default Julia view', async ({ page }) => {
  await page.goto(`${route}?view=julia`)
  await disclosure(page, 'Precision Inspector')
  const ulpAt = async (precision: string) => Number(await readout(page).locator('dt', { hasText: `ULP at Re · ${precision}` }).locator('+ dd').textContent())
  expect(await ulpAt('Float64')).toBeGreaterThan(1e-20)
  expect(await ulpAt('Float32')).toBeGreaterThan(1e-12)
  await expect(readout(page)).not.toContainText('0.00e+0')
})

test('renders only the canvas being animated at half resolution', async ({ page }) => {
  await page.goto(route)
  await rendered(mandelbrot(page))
  await rendered(julia(page))
  const full = { mandelbrot: (await mandelbrot(page).getAttribute('data-frame'))!, julia: (await julia(page).getAttribute('data-frame'))! }

  const animate = page.getByRole('button', { name: 'Animate c' })
  await animate.click()
  await expect(julia(page)).not.toHaveAttribute('data-frame', full.julia)
  await page.waitForTimeout(300)
  await expect(mandelbrot(page)).toHaveAttribute('data-frame', full.mandelbrot)
  await animate.click()

  // A journey opens its own solo view; playing it from Linked must still leave the other canvas at full resolution.
  const transport = page.getByRole('group', { name: 'Journey playback' })
  for (const [name, moving, resting] of [['Julia Rabbit', 'julia', 'mandelbrot'], ['Seahorse Valley', 'mandelbrot', 'julia']] as const) {
    await (await disclosure(page, 'Guided Journeys')).getByRole('button', { name }).click()
    await group(page, 'View mode').getByRole('button', { name: 'Linked' }).click()
    for (const set of [moving, resting]) {
      await expect(page.locator(`canvas[data-set="${set}"]`)).toHaveAttribute('data-frame', full[set])
      await rendered(page.locator(`canvas[data-set="${set}"]`))
    }
    await transport.getByRole('button', { name: 'Play' }).click()
    await expect(page.locator(`canvas[data-set="${moving}"]`)).not.toHaveAttribute('data-frame', full[moving])
    await page.waitForTimeout(300)
    await expect(page.locator(`canvas[data-set="${resting}"]`)).toHaveAttribute('data-frame', full[resting])
    await transport.getByRole('button', { name: 'Pause' }).click()
  }
})

test('keeps the c callout clear of the fullscreen button on a 320px phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.addInitScript(() => {
    const fillText = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text.startsWith('c = ')) this.canvas.dataset.callout = `${x},${y},${maxWidth}`
      fillText.call(this, text, x, y, maxWidth)
    }
  })
  // The default parameter and one next to the button.
  for (const href of [route, `${route}?jr=0.8&ji=0.9`]) {
    await page.goto(href)
    await rendered(mandelbrot(page))
    const [x, y, width] = (await mandelbrot(page).getAttribute('data-callout'))!.split(',').map(Number)
    const canvas = (await mandelbrot(page).boundingBox())!
    const button = (await page.getByRole('button', { name: 'Fullscreen artwork' }).boundingBox())!
    // The callout box pads the text by 4px on each side and is 17px tall.
    const callout = { left: canvas.x + x - 4, right: canvas.x + x + width + 4, top: canvas.y + y - 9 }
    expect(callout.right <= button.x || callout.top >= button.y + button.height, href).toBe(true)
    expect(callout.left, href).toBeGreaterThanOrEqual(canvas.x)
  }
})

test('attaches the canvas wheel listener once rather than on every render', async ({ page }) => {
  await page.addInitScript(() => {
    const add = EventTarget.prototype.addEventListener
    EventTarget.prototype.addEventListener = function (this: EventTarget, ...args: Parameters<typeof add>) {
      if (args[0] === 'wheel' && this instanceof HTMLCanvasElement) {
        this.dataset.wheelListeners = String(Number(this.dataset.wheelListeners ?? 0) + 1)
      }
      add.apply(this, args)
    }
  })
  await page.goto(route)
  await rendered(mandelbrot(page))
  await page.getByRole('spinbutton', { name: 'Max iterations' }).fill('120')
  await rendered(mandelbrot(page))
  const center = await at(mandelbrot(page), 0.5, 0.5)
  await page.mouse.move(center.x, center.y)
  await page.mouse.wheel(0, -200)
  await expect.poll(async () => (await cameraOf(mandelbrot(page))).zoom).toBeGreaterThan(1)
  await expect(mandelbrot(page)).toHaveAttribute('data-wheel-listeners', '1')
})

test('previews, validates, exports, and cancels wallpapers', async ({ page }) => {
  await page.goto(route)
  await rendered(julia(page))
  await page.getByRole('button', { name: 'Wallpaper Studio' }).click()
  const studio = page.getByRole('dialog', { name: 'Wallpaper Studio' })
  await expect(studio.getByLabel('Target view')).toHaveValue('0')
  await expect(studio.getByLabel('Target view').locator('option')).toHaveText(['Julia', 'Mandelbrot'])
  await expect(studio.getByLabel('Wallpaper preview')).toHaveAttribute('data-preview', 'ready', { timeout: 30_000 })
  await expect(studio.getByText('Preview · 3840 × 2160 px')).toBeVisible()

  await studio.getByLabel('Output size').selectOption('Custom')
  await studio.getByRole('spinbutton', { name: 'Width' }).fill('5000')
  await expect(studio.getByRole('alert')).toContainText('4,096')
  await expect(studio.getByRole('button', { name: 'Download PNG' })).toBeDisabled()
  await studio.getByRole('spinbutton', { name: 'Width' }).fill('4096')
  await studio.getByRole('spinbutton', { name: 'Height' }).fill('4000')
  await expect(studio.getByRole('alert')).toContainText('16,000,000')

  await studio.getByRole('spinbutton', { name: 'Width' }).fill('300')
  await studio.getByRole('spinbutton', { name: 'Height' }).fill('200')
  const [download] = await Promise.all([page.waitForEvent('download'), studio.getByRole('button', { name: 'Download PNG' }).click()])
  expect(download.suggestedFilename()).toBe('fractal-julia.png')
  const png = await readFile(await download.path())
  expect([png.subarray(1, 4).toString(), png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual(['PNG', 300, 200])

  await studio.getByLabel('Target view').selectOption('1')
  await studio.getByLabel('Output size').selectOption('Desktop')
  await studio.getByRole('button', { name: 'Download PNG' }).click()
  await studio.getByRole('button', { name: 'Cancel' }).click()
  await expect(studio.getByText('Export canceled.')).toBeVisible()
  await studio.getByRole('button', { name: 'Close' }).click()
  await expect(studio).toBeHidden()
})

test('hands the selected c to the Orbit Explorer', async ({ page }) => {
  await page.goto(route)
  await re(page).fill('-0.75')
  await im(page).fill('0.1')
  const link = page.getByRole('link', { name: /Inspect Orbit/ })
  await expect(link).toHaveAttribute('href', '/fractals/orbits?mode=orbit&cr=-0.75&ci=0.1')
  await link.click()
  await expect(page).toHaveURL(/\/fractals\/orbits\?mode=orbit&cr=-0\.75&ci=0\.1$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Complex Plane & Orbits' })).toBeVisible()
})

test('round-trips a share link and falls back from an invalid one', async ({ page }) => {
  await page.goto(route)
  await rendered(mandelbrot(page))
  await page.getByRole('button', { name: 'Zoom in 2× Julia' }).click()
  await page.getByRole('combobox', { name: 'Palette' }).selectOption('ember')
  await re(page).fill('-0.8')
  await im(page).fill('0.156')
  const link = await shareUrl(page)
  expect(link).toContain('jzoom=2')
  await page.goto(link)
  await expect(re(page)).toHaveValue('-0.8')
  await expect(page.getByRole('combobox', { name: 'Palette' })).toHaveValue('ember')
  expect((await cameraOf(julia(page))).zoom).toBe(2)

  await page.goto(`${route}?iter=999999`)
  await expect(page.getByRole('alert')).toContainText('default preset will be used')
  await expect(inspector(page)).toContainText('University Coursework')
})

test('explains the mathematics and switches workbenches while rendering', async ({ page }) => {
  const errors: string[] = []
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(route)
  await page.getByText('Mathematical Insight', { exact: true }).click()
  const insight = page.locator('.fractal-insight')
  await expect(insight).toContainText('The main cardioid is an epicycloid')
  await expect(insight.locator('.katex').first()).toBeVisible()

  await page.getByRole('spinbutton', { name: 'Max iterations' }).fill('5000')
  const nav = page.getByRole('navigation', { name: 'Fractal Explorer workbenches' })
  await nav.getByRole('link', { name: 'Geometry' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Nature & Geometry' })).toBeVisible()
  await expect(page).toHaveTitle('Nature & Geometry · Graphics Playground · devnull.express')
  await nav.getByRole('link', { name: 'Orbits' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Complex Plane & Orbits' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Orbits' })).toHaveAttribute('aria-current', 'page')
  expect(errors).toEqual([])
})
