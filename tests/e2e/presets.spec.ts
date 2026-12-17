import { expect, test } from '@playwright/test'
import { curatedPresets } from '../../src/modules/curves/presets'
import { curveUrl } from '../../src/modules/curves/sharing'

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
