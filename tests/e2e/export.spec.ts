import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { curatedPresets } from '../../src/modules/curves/presets'
import { curveUrl } from '../../src/modules/curves/sharing'

const aurora = curatedPresets[0]
const goldenOrbit = curatedPresets[1]
const customBackground = '#142437'
const customBackgroundPixels = [20, 36, 55, 255]

test.use({ reducedMotion: 'reduce' })

async function openStudio(page: Page) {
  await page.getByRole('button', { name: 'Export artwork', exact: true }).click()
  const studio = page.getByRole('dialog', { name: 'Wallpaper Studio' })
  await expect(studio).toBeVisible()
  return studio
}

async function captureDownload(page: Page, control: Locator) {
  const [download] = await Promise.all([page.waitForEvent('download'), control.click()])
  expect(await download.failure()).toBeNull()
  return { filename: download.suggestedFilename(), contents: await readFile(await download.path()) }
}

function pngUrl(contents: Buffer) {
  return `data:image/png;base64,${contents.toString('base64')}`
}

async function inspectPng(page: Page, url: string, sampleWidth?: number) {
  return page.evaluate(async ({ url, sampleWidth }) => {
    const bitmap = await createImageBitmap(await (await fetch(url)).blob())
    const { width, height } = bitmap
    const canvas = document.createElement('canvas')
    canvas.width = sampleWidth ?? width
    canvas.height = Math.round(height * canvas.width / width)
    const context = canvas.getContext('2d')!
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()

    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
    const [red, green, blue, alpha] = pixels
    let inkPixels = 0
    let xSum = 0
    let ySum = 0
    for (let index = 0; index < pixels.length; index += 4) {
      const colorDifference = Math.abs(pixels[index] - red) + Math.abs(pixels[index + 1] - green) + Math.abs(pixels[index + 2] - blue)
      if (colorDifference < 30) continue
      const pixel = index / 4
      inkPixels += 1
      xSum += pixel % canvas.width
      ySum += Math.floor(pixel / canvas.width)
    }
    const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(pixels))

    return {
      width, height, inkPixels,
      background: [red, green, blue, alpha],
      center: { x: xSum / (inkPixels * canvas.width), y: ySum / (inkPixels * canvas.height) },
      fingerprint: [...new Uint8Array(digest)],
    }
  }, { url, sampleWidth })
}

async function prepareCustomWallpaper(studio: Locator) {
  await studio.getByLabel('Output size', { exact: true }).selectOption('Custom')
  await studio.getByRole('spinbutton', { name: 'Width', exact: true }).fill('640')
  await studio.getByRole('spinbutton', { name: 'Height', exact: true }).fill('480')
  await studio.getByLabel('Background color', { exact: true }).fill(customBackground)
  await studio.getByRole('spinbutton', { name: 'Scale', exact: true }).fill('0.75')
  await studio.getByRole('spinbutton', { name: 'Horizontal position', exact: true }).fill('15')
  await studio.getByRole('spinbutton', { name: 'Vertical position', exact: true }).fill('-10')
}

test('downloads a 4K PNG and a parseable SVG with the supported styling', async ({ page }) => {
  await page.goto(curveUrl(aurora.config))
  const studio = await openStudio(page)
  await studio.getByLabel('Output size', { exact: true }).selectOption('Desktop')
  await studio.getByLabel('Artwork source', { exact: true }).selectOption('completed')

  const png = await captureDownload(page, studio.getByRole('button', { name: 'Download PNG', exact: true }))
  expect(png.filename).toMatch(/\.png$/i)
  const artwork = await inspectPng(page, pngUrl(png.contents), 256)
  expect([artwork.width, artwork.height]).toEqual([3840, 2160])
  expect(artwork.background).toEqual([11, 20, 37, 255])
  expect(artwork.inkPixels).toBeGreaterThan(200)

  await expect(studio.getByText(/SVG omits glow/i)).toBeVisible()
  const svg = await captureDownload(page, studio.getByRole('button', { name: 'Download SVG', exact: true }))
  expect(svg.filename).toMatch(/\.svg$/i)
  const markup = await page.evaluate(text => {
    const xml = new DOMParser().parseFromString(text, 'image/svg+xml')
    const root = xml.documentElement
    const paths = [...xml.querySelectorAll('path')]
    return {
      parseError: !!xml.querySelector('parsererror'),
      namespace: root.namespaceURI,
      size: ['width', 'height'].map(name => Number(root.getAttribute(name))),
      background: xml.querySelector('rect[fill]')?.getAttribute('fill'),
      hasPath: paths.some(path => /^M.+L/.test(path.getAttribute('d') ?? '')),
      hasSvgFilter: !!xml.querySelector('filter'),
    }
  }, svg.contents.toString('utf8'))
  expect(markup).toEqual({
    parseError: false,
    namespace: 'http://www.w3.org/2000/svg',
    size: [3840, 2160],
    background: aurora.config.appearance.background,
    hasPath: true,
    hasSvgFilter: false,
  })
})

test('uses the same wallpaper placement in preview and across screen sizes and DPR', async ({ page, browser, baseURL }) => {
  const path = curveUrl(goldenOrbit.config)
  await page.goto(path)
  const studio = await openStudio(page)
  await prepareCustomWallpaper(studio)

  const preview = studio.getByLabel('Wallpaper preview', { exact: true })
  await expect(preview).toBeVisible()
  const desktop = await captureDownload(page, studio.getByRole('button', { name: 'Download PNG', exact: true }))
  const artwork = await inspectPng(page, pngUrl(desktop.contents))

  const previewUrl = await preview.evaluate(element => {
    const canvas = element instanceof HTMLCanvasElement ? element : element.querySelector('canvas')
    if (!canvas) throw new Error('A canvas is required for the wallpaper preview.')
    return canvas.toDataURL()
  })
  const screenPreview = await inspectPng(page, previewUrl)
  expect([artwork.width, artwork.height]).toEqual([640, 480])
  expect(artwork.background).toEqual(customBackgroundPixels)
  expect(artwork.inkPixels).toBeGreaterThan(150)
  expect(screenPreview.background).toEqual(customBackgroundPixels)
  expect(screenPreview.width / screenPreview.height).toBeCloseTo(640 / 480, 2)
  expect(screenPreview.center.x).toBeCloseTo(artwork.center.x, 2)
  expect(screenPreview.center.y).toBeCloseTo(artwork.center.y, 2)
  expect(artwork.center.x).toBeGreaterThan(0.6)
  expect(artwork.center.y).toBeLessThan(0.45)

  const phone = await browser.newPage({ baseURL, reducedMotion: 'reduce', isMobile: true, hasTouch: true,
    deviceScaleFactor: 3, viewport: { width: 320, height: 740 } })
  try {
    await phone.goto(path)
    const mobileStudio = await openStudio(phone)
    await prepareCustomWallpaper(mobileStudio)
    expect(await phone.evaluate(() => window.devicePixelRatio)).toBe(3)
    expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    const dialogWidth = await mobileStudio.evaluate(element => element.getBoundingClientRect().width)
    expect(dialogWidth).toBeLessThanOrEqual(320)
    const mobile = await captureDownload(phone, mobileStudio.getByRole('button', { name: 'Download PNG', exact: true }))
    expect(await inspectPng(phone, pngUrl(mobile.contents))).toEqual(artwork)
  } finally {
    await phone.close()
  }
})

test('rejects invalid or oversized output and restores downloaded JSON in another curve', async ({ page }) => {
  await page.goto(curveUrl(aurora.config))
  const original = await openStudio(page)
  const json = await captureDownload(page, original.getByRole('button', { name: 'Download JSON', exact: true }))
  expect(json.filename).toMatch(/\.json$/i)
  expect(JSON.parse(json.contents.toString('utf8'))).toEqual(aurora.config)

  await page.goto('/curves/epicycloid')
  const studio = await openStudio(page)
  await studio.getByLabel('Output size', { exact: true }).selectOption('Custom')
  const width = studio.getByRole('spinbutton', { name: 'Width', exact: true })
  const height = studio.getByRole('spinbutton', { name: 'Height', exact: true })
  const pngButton = studio.getByRole('button', { name: 'Download PNG', exact: true })
  for (const invalid of ['0', '4097']) {
    await width.fill(invalid)
    await expect(pngButton).toBeDisabled()
    await expect(studio.getByRole('alert')).toBeVisible()
  }
  await width.fill('4096')
  await height.fill('4096')
  await expect(pngButton).toBeDisabled()
  await expect(studio.getByRole('alert')).toContainText(/pixels/i)
  await width.fill('640')
  await height.fill('480')
  await expect(pngButton).toBeEnabled()

  const importer = studio.getByLabel('Import configuration', { exact: true })
  await importer.setInputFiles({ name: 'malformed.json', mimeType: 'application/json', buffer: Buffer.from('{bad json') })
  await expect(studio.getByRole('alert')).toContainText(/invalid JSON/i)
  await importer.setInputFiles({ name: json.filename, mimeType: 'application/json', buffer: json.contents })
  await expect(studio).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Epitrochoid', exact: true, level: 1 })).toBeVisible()
  await expect(page.getByRole('spinbutton', { name: 'Fixed radius (R)', exact: true }))
    .toHaveValue(String(aurora.config.geometry.R))
  await expect(page.getByRole('spinbutton', { name: 'Tracing offset (d/r)', exact: true }))
    .toHaveValue(String(aurora.config.geometry.ratio))
})

test('limits Infinite export to the artwork already drawn', async ({ page }) => {
  await page.goto(curveUrl({ ...aurora.config, duration: { ...aurora.config.duration, mode: 'infinite' } }))
  const studio = await openStudio(page)

  await expect(studio.locator('option[value="completed"]:not(:disabled)')).toHaveCount(0)
  await expect(studio.getByRole('button', { name: 'Download PNG', exact: true })).toBeEnabled()
})

test('waits for a canceled PNG encoder before allowing a retry', async ({ page }) => {
  await page.addInitScript(() => {
    const encode = HTMLCanvasElement.prototype.toBlob
    let holdFirstImage = true
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      if (!holdFirstImage) return encode.call(this, callback, type, quality)
      holdFirstImage = false
      return encode.call(this, blob => {
        const release = () => callback(blob)
        document.addEventListener('release-test-png', release, { once: true })
        document.documentElement.dataset.pngEncoderHeld = 'true'
      }, type, quality)
    }
  })

  await page.goto(curveUrl(goldenOrbit.config))
  const studio = await openStudio(page)
  await prepareCustomWallpaper(studio)
  const png = studio.getByRole('button', { name: 'Download PNG', exact: true })
  await png.click()
  await expect(page.locator('html')).toHaveAttribute('data-png-encoder-held', 'true')
  await studio.getByRole('button', { name: 'Cancel export', exact: true }).click()
  await expect(png).toBeDisabled()

  await page.evaluate(() => document.dispatchEvent(new Event('release-test-png')))
  await expect(png).toBeEnabled()
  await expect(studio.getByRole('status')).toContainText(/canceled/i)
  expect((await captureDownload(page, png)).filename).toMatch(/\.png$/i)
})
