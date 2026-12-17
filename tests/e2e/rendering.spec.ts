import { expect, test } from '@playwright/test'

test('draws an actual curve with a correctly scaled backing canvas', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/curves/epitrochoid')
  const canvas = page.getByRole('img', { name: 'Epitrochoid artwork' }).locator('canvas').first()

  const inspect = () => canvas.evaluate((element: HTMLCanvasElement) => {
    const { width, height } = element
    const context = element.getContext('2d')!
    const pixels = context.getImageData(0, 0, width, height).data
    const distinct = pixels.some((value, index) => index % 4 !== 3 && value !== pixels[index % 4])
    return { width, height, cssWidth: element.clientWidth, distinct }
  })

  await expect.poll(async () => (await inspect()).distinct).toBe(true)
  const before = await inspect()
  expect(before.width).toBeGreaterThan(0)
  expect(before.height).toBeGreaterThan(0)
  expect(before.width).toBeCloseTo(before.cssWidth, 0)
  await page.setViewportSize({ width: 390, height: 780 })
  await expect.poll(async () => (await inspect()).width).toBeLessThan(before.width)
  await expect.poll(async () => (await inspect()).distinct).toBe(true)
})
