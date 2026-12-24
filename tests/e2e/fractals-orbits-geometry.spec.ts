import { expect, test, type Locator, type Page } from '@playwright/test'

const orbits = '/fractals/orbits'
const inspector = (page: Page) => page.getByRole('region', { name: 'Live inspector' })
const spin = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
const mode = (page: Page, name: string) => page.getByRole('group', { name: 'Mode', exact: true }).getByRole('button', { name, exact: true })
const transport = (page: Page) => page.getByRole('group', { name: 'Playback', exact: true })
const verdict = (page: Page) => inspector(page).getByRole('status')

async function painted(canvas: Locator) {
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => {
    const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height)
    return new Set(new Uint32Array(data.buffer)).size
  })).toBeGreaterThan(4)
}

async function shareUrl(page: Page) {
  const share = page.locator('details.share-tools')
  if (!await share.evaluate((element: HTMLDetailsElement) => element.open)) await share.locator('summary').click()
  const url = new URL(await page.getByRole('textbox', { name: 'Share URL' }).inputValue())
  return url.pathname + url.search
}

async function metric(page: Page, term: string) {
  return inspector(page).locator('dt', { hasText: new RegExp(`^${term.replace(/[+^]/g, '\\$&')}$`) }).locator('+ dd')
}

test.describe('Complex Plane & Orbits', () => {
  test('transforms z on the complex plane and follows dragging and typing', async ({ page }) => {
    await page.goto(`${orbits}?mode=complex`)
    await expect(page.getByRole('heading', { level: 1, name: 'Complex Plane & Orbits' })).toBeVisible()
    await spin(page, 'Re(z)').fill('1')
    await spin(page, 'Im(z)').fill('1')
    await expect(await metric(page, 'z + i')).toHaveText('1.000 + 2.000i')
    await expect(await metric(page, 'iz')).toHaveText('−1.000 + 1.000i')
    await expect(await metric(page, 'z²')).toHaveText('0.000 + 2.000i')
    await expect(await metric(page, 'z² + c')).toHaveText('−0.600 + 2.400i')
    await expect(inspector(page)).toContainText('45.0° → 90.0°')

    const canvas = page.getByRole('img', { name: /^Complex plane/ })
    await painted(canvas)
    const box = (await canvas.boundingBox())!
    await page.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.5)
    await expect(spin(page, 'Re(z)')).toHaveValue('1.2')
    await expect(spin(page, 'Im(z)')).toHaveValue('0')
    await canvas.focus()
    await page.keyboard.press('ArrowUp')
    await expect(spin(page, 'Im(z)')).toHaveValue('0.05')
    await page.keyboard.press('Shift+ArrowRight')
    await expect(spin(page, 'Re(c)')).toHaveValue('-0.55')
    expect(await shareUrl(page)).toBe(`${orbits}?mode=complex&zr=1.2&zi=0.05&cr=-0.55&ci=0.4`)
  })

  test('steps through all four destinies from z0 = 0', async ({ page }) => {
    await page.goto(orbits)
    await expect(inspector(page)).toContainText('2D Period-3 cycle')
    const preset = (name: RegExp) => page.getByRole('button', { name }).click()
    const next = () => transport(page).getByRole('button', { name: 'Next Step' }).click()

    await preset(/^Fixed Point/)
    await expect(inspector(page)).toContainText('Step 0 /')
    for (let step = 0; step < 3; step++) await next()
    await expect(inspector(page)).toContainText('z₃ = 0.000000 + 0.000000i')
    await expect(inspector(page)).toContainText('Fixed point')

    await preset(/^Period-2 Cycle/)
    await next()
    await expect(inspector(page)).toContainText('z₁ = −1.000000 + 0.000000i')
    await next()
    await expect(inspector(page)).toContainText('z₂ = 0.000000 + 0.000000i')
    await expect(inspector(page)).toContainText('Period-2 cycle')

    await preset(/^Fast Escape/)
    for (let step = 0; step < 3; step++) await next()
    await expect(inspector(page)).toContainText('|z₃| = 5.000 > 2 · escaped')
    await expect(inspector(page)).toContainText('Escapes on step 3')
    await expect(transport(page).getByRole('button', { name: 'Next Step' })).toBeDisabled()

    await preset(/^Julia Rabbit/)
    for (let step = 0; step < 3; step++) await next()
    await expect(inspector(page)).toContainText('|z₃| = 0.000 ≤ 2')
    await expect(inspector(page)).toContainText('2D Period-3 cycle')
    expect(await shareUrl(page)).toBe(`${orbits}?step=3`)
    await painted(page.getByRole('img', { name: /^Orbit of 0/ }))
  })

  test('plays automatically and pauses in a hidden tab', async ({ page }) => {
    await page.goto(orbits)
    await transport(page).getByRole('button', { name: 'Restart' }).click()
    await transport(page).getByRole('button', { name: 'Play' }).click()
    await expect(inspector(page)).toContainText(/Step [1-9]\d* \/ 32/)
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect(transport(page).getByRole('status')).toHaveText('Paused')
  })

  test('round-trips to Mandelbrot & Julia and back with the same c', async ({ page }) => {
    await page.goto(`${orbits}?mode=orbit&cr=-0.75&ci=0.1`)
    await page.getByRole('link', { name: /Open in Mandelbrot & Julia/ }).click()
    await expect(page).toHaveURL(/\/fractals\/mandelbrot-julia\?view=linked&cx=-0\.75&cy=0\.1&jr=-0\.75&ji=0\.1$/)
    await expect(spin(page, 'Re(c)')).toHaveValue('-0.75')
    await expect(page.locator('canvas[data-set="mandelbrot"]')).toHaveAttribute('data-camera', '-0.75,0.1,1')
    await page.getByRole('link', { name: /Inspect Orbit/ }).click()
    await expect(spin(page, 'Re(c)')).toHaveValue('-0.75')
    await expect(spin(page, 'Im(c)')).toHaveValue('0.1')
  })

  test('runs the Patience Test against the exact control values', async ({ page }) => {
    await page.goto(orbits)
    await mode(page, 'Patience Test').click()
    await expect(spin(page, 'Re(c)')).toHaveValue('0.2501')
    await expect(spin(page, 'Iteration limit')).toHaveValue('100')
    await expect(verdict(page)).toHaveText('Escape not detected after 100 steps')
    await expect(inspector(page)).toContainText('Undecided')

    await spin(page, 'Iteration limit').fill('500')
    await expect(verdict(page)).toHaveText('First strict escape |z| > 2 on step 312')
    await expect(inspector(page)).toContainText('N · √(c − 0.25) = 3.120 · π = 3.14159')

    await spin(page, 'Iteration limit').fill('10')
    await page.getByRole('button', { name: 'Run to escape' }).click()
    await expect(verdict(page)).toHaveText('First strict escape |z| > 2 on step 312')

    const table = page.getByRole('table', { name: 'Control values with strict |z| > 2' })
    for (const [c, step] of [['0.26', '30'], ['0.250001', '3,140'], ['0.25000001', '31,414']]) {
      await table.getByRole('button', { name: c, exact: true }).click()
      await expect(verdict(page)).toHaveText(`First strict escape |z| > 2 on step ${step}`)
      await expect(table.getByRole('row', { name: new RegExp(`^${c} ${step} `) })).toBeVisible()
    }
    await table.getByRole('button', { name: '0.25', exact: true }).click()
    await expect(verdict(page)).toHaveText('Escape not detected after 100,000 steps')
    await expect(inspector(page)).toContainText('creeps toward 0.5')
    await painted(page.getByRole('img', { name: /^\|z\| against step number/ }))
  })

  test('restores shared orbit links and rejects invalid ones', async ({ page }) => {
    await page.goto(`${orbits}?mode=patience&cr=0.26&ci=0&limit=40`)
    await expect(verdict(page)).toHaveText('First strict escape |z| > 2 on step 30')
    expect(await shareUrl(page)).toBe(`${orbits}?mode=patience&cr=0.26&ci=0&limit=40`)

    await page.goto(`${orbits}?cr=1&ci=0&step=2`)
    await expect(inspector(page)).toContainText('Step 2 / 3')
    await expect(inspector(page)).toContainText('|z₂| = 2.000 ≤ 2')

    await page.goto(`${orbits}?limit=900`)
    await expect(page.getByRole('alert')).toContainText('default preset will be used')
    await expect(spin(page, 'Max steps')).toHaveValue('32')
    await page.getByText('Mathematical Insight', { exact: true }).click()
    await expect(page.locator('.fractal-insight')).toContainText('guarantees escape')
    await expect(page.locator('.fractal-insight .katex').first()).toBeVisible()
  })
})
