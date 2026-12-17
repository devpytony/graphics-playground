import { expect, test } from '@playwright/test'

test('offers an explicit play control, stepping, and seeking under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/curves/epicycloid')

  const phase = page.locator('.transport-phase')
  const timeline = page.getByRole('slider', { name: 'Timeline', exact: true })
  await expect(phase).toHaveText('Complete')
  const endpoint = await timeline.getAttribute('max')
  await expect(timeline).toHaveValue(endpoint!)

  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await expect(phase).toHaveText('Ready')
  await expect(timeline).toHaveValue('0')
  await page.getByRole('button', { name: 'Step', exact: true }).click()
  await expect(phase).toHaveText('Paused')
  await expect(timeline).toHaveValue('1')

  await timeline.press('End')
  await expect(phase).toHaveText('Complete')
  await expect(timeline).toHaveValue(endpoint!)
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(phase).toHaveText('Generating')
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(phase).toHaveText('Paused')
})

test('retains progress on resize and appearance updates, and restarts on a geometry change', async ({ page }) => {
  await page.goto('/curves/epitrochoid')
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  const phase = page.locator('.transport-phase')
  const timeline = page.getByRole('slider', { name: 'Timeline', exact: true })

  await timeline.press('End')
  await timeline.press('ArrowLeft')
  await expect(phase).toHaveText('Paused')
  const before = await timeline.inputValue()
  await page.setViewportSize({ width: 390, height: 800 })
  await expect(timeline).toHaveValue(before)

  await page.getByText('Appearance', { exact: true }).click()
  await page.getByRole('checkbox', { name: 'Grid', exact: true }).check()
  await expect(timeline).toHaveValue(before)

  const radius = page.getByRole('spinbutton', { name: 'Fixed radius (R)', exact: true })
  const rollingRadius = Number(await page.getByRole('spinbutton', { name: 'Rolling radius (r)', exact: true }).inputValue())
  const fixedRadius = Number(await radius.inputValue())
  await radius.fill(String(fixedRadius === rollingRadius ? rollingRadius * 2 : rollingRadius))
  await radius.press('Enter')
  await expect(phase).toHaveText('Generating')
  await expect.poll(async () => Number(await timeline.inputValue())).toBeLessThan(Number(before))
})

test('pauses when hidden and keeps an infinite run off the finite timeline', async ({ page }) => {
  await page.goto('/curves/epitrochoid')
  await page.getByRole('combobox', { name: 'Duration', exact: true }).selectOption('infinite')
  await expect(page.getByRole('slider', { name: 'Timeline', exact: true })).toHaveCount(0)
  await expect(page.getByText(/recent revolutions/)).toBeVisible()
  const phase = page.locator('.transport-phase')
  await expect(phase).toHaveText('Generating')

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(phase).toHaveText('Paused')
  const progress = page.getByLabel('Revolution progress')
  const hidden = await progress.textContent()
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(phase).toHaveText('Paused')
  await expect(progress).toHaveText(hidden!)
  await page.getByRole('button', { name: /^(Play|Resume)$/ }).click()
  await expect(phase).toHaveText('Generating')
})
