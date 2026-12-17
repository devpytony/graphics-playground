import { expect, test } from '@playwright/test'

test.use({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } })

test('fits expanded controls and restores studio focus at 200% text size', async ({ page }) => {
  await page.goto('/curves/epitrochoid')
  await expect(page.getByRole('heading', { name: 'Epitrochoid', level: 1 })).toBeVisible()
  const field = page.getByLabel('Duration', { exact: true })
  const originalSize = await field.evaluate(element => parseFloat(getComputedStyle(element).fontSize))
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  const resizedSize = await field.evaluate(element => parseFloat(getComputedStyle(element).fontSize))
  expect(resizedSize).toBeCloseTo(originalSize * 2)

  await page.getByText('Appearance', { exact: true }).click()
  await page.getByText('Mathematical Insight', { exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Current equation' })).toBeVisible()
  await expect(page.getByLabel('Color mode', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1280)

  const openStudio = page.getByRole('button', { name: 'Export artwork' })
  await openStudio.press('Enter')
  const studio = page.getByRole('dialog', { name: 'Wallpaper Studio' })
  await expect(studio.getByRole('button', { name: 'Close', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(studio.getByLabel('Output size', { exact: true })).toBeFocused()
  expect(await studio.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(
    await studio.evaluate(element => element.clientWidth),
  )
  await page.keyboard.press('Escape')
  await expect(studio).not.toBeVisible()
  await expect(openStudio).toBeFocused()
})

test('supports a keyboard exit from the fullscreen fallback', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false })
  })
  await page.goto('/curves/epicycloid')
  const openFullscreen = page.getByRole('button', { name: 'Fullscreen artwork', exact: true })
  await openFullscreen.press('Enter')
  const fullscreen = page.getByRole('dialog', { name: 'Fullscreen artwork' })
  await expect(fullscreen.getByRole('img', { name: 'Epicycloid artwork' })).toBeVisible()
  await expect(fullscreen.getByRole('button', { name: 'Exit fullscreen' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(fullscreen).not.toBeVisible()
  await expect(openFullscreen).toBeFocused()
})
