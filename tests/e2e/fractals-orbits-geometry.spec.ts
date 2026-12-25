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

  test('keeps every control value on one line on phones', async ({ page }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      await page.goto(`${orbits}?mode=patience`)
      const buttons = page.getByRole('table', { name: 'Control values with strict |z| > 2' }).getByRole('button')
      await expect(buttons).toHaveCount(5)
      const lines = await buttons.evaluateAll(elements => elements.map(element => {
        const range = document.createRange()
        range.selectNodeContents(element)
        return range.getClientRects().length
      }))
      expect(lines, `${width}px`).toEqual([1, 1, 1, 1, 1])
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}px`).toBeLessThanOrEqual(width)
    }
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

test.describe('Nature & Geometry', () => {
  const geometry = '/fractals/geometry'
  const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true })
  const tab = (page: Page, name: string) => page.getByRole('group', { name: 'Experiment tab' }).getByRole('button', { name, exact: true })

  async function pixels(canvas: Locator) {
    return canvas.evaluate((element: HTMLCanvasElement) => {
      const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height)
      let hash = 0
      for (let index = 0; index < data.length; index += 4) hash = (hash * 31 + data[index] + data[index + 1]) | 0
      return hash
    })
  }

  async function lengths(page: Page) {
    const table = page.getByRole('table', { name: /^Divider walk/ })
    const value = async (coast: string) => Number.parseFloat((await table.getByRole('row', { name: new RegExp(`^${coast}`) })
      .getByRole('cell').nth(2).textContent())!)
    return { georgia: await value('Georgia'), norway: await value('Norway') }
  }

  test('measures Georgia and Norway with shrinking rulers and reports the resolution floor', async ({ page }) => {
    await page.goto(geometry)
    await expect(page.getByRole('heading', { level: 1, name: 'Nature & Geometry' })).toBeVisible()
    const georgiaMap = page.getByRole('img', { name: /^Georgia coastline from Sarpi to Psou/ })
    const norwayMap = page.getByRole('img', { name: /^Norway coastline from Bergen to Ålesund/ })
    await painted(georgiaMap)
    await painted(norwayMap)
    const measured = []
    for (const ruler of [50, 25, 10]) {
      await page.getByRole('button', { name: `${ruler} km`, exact: true }).click()
      await expect(page.getByRole('table', { name: `Divider walk with a ${ruler} km ruler` })).toBeVisible()
      await expect(inspector(page)).toContainText('Above the map resolution floor')
      measured.push(await lengths(page))
    }
    for (let index = 1; index < measured.length; index++) {
      expect(measured[index].georgia).toBeGreaterThan(measured[index - 1].georgia)
      expect(measured[index].norway).toBeGreaterThan(measured[index - 1].norway)
    }
    expect(measured.at(-1)!.norway - measured[0].norway).toBeGreaterThan(10 * (measured.at(-1)!.georgia - measured[0].georgia))
    const plot = page.getByRole('img', { name: /^Richardson log-log plot/ })
    await expect(plot).toHaveAttribute('aria-label', 'Richardson log-log plot: Georgia dimension 1.033, Norway dimension 1.477')

    const readout = page.getByRole('region', { name: 'Map data and method' })
    await expect(readout).toContainText('Natural Earth 1:10m coastline (public domain)')
    await expect(readout).toContainText('Sarpi (41.51°N, 41.52°E) → Psou (43.39°N, 40.01°E), 242 km chord')
    await expect(readout).toContainText('Bergen (60.40°N, 5.30°E) → Ålesund (62.46°N, 6.22°E), 235 km chord')
    await page.getByRole('button', { name: '5 km', exact: true }).click()
    await expect(inspector(page)).toContainText('Map resolution limit reached')
    await slider(page, 'Ruler length s').fill('4')
    await expect(inspector(page)).toContainText('Georgia: map resolution limit reached — below ~5.1 km')
    await expect(inspector(page)).not.toContainText('Norway: map resolution limit reached')

    await page.getByRole('button', { name: 'Norway only' }).click()
    await expect(georgiaMap).toHaveCount(0)
    await expect(norwayMap).toBeVisible()
    await expect(page.getByRole('img', { name: /^Richardson/ })).toHaveAttribute('aria-label', /: Norway dimension 1\.477$/)
  })

  test('steps the Koch snowflake and counts boxes across four reference shapes', async ({ page }) => {
    await page.goto(`${geometry}?tab=koch&iter=0`)
    for (const [n, segments] of [[0, '3'], [1, '12'], [2, '48'], [3, '192'], [4, '768']] as const) {
      await slider(page, 'Koch iteration n').fill(String(n))
      await expect(inspector(page)).toContainText(`${segments} segments`)
      await expect(page.getByRole('img', { name: `Koch snowflake after ${n} iterations` })).toBeVisible()
    }
    await expect(inspector(page)).toContainText('Perimeter 9.481')

    await page.getByRole('checkbox', { name: 'Box Counting grid' }).check()
    // Box counting always measures the level-5 curve, so the iteration slider would have no effect.
    await expect(slider(page, 'Koch iteration n')).toBeDisabled()
    for (const [shape, estimate] of [['Line', '0.99'], ['Koch Curve', '1.26'], ['Sierpiński Triangle', '1.58'], ['Filled Square', '2.00']]) {
      await page.getByRole('group', { name: 'Reference shape' }).getByRole('button', { name: shape }).click()
      await expect(inspector(page)).toContainText(`D ≈ ${estimate} from grids 4–64`)
    }
    const boxes = page.getByRole('img', { name: /^Box counting/ })
    await page.getByRole('group', { name: 'Grid boxes per side' }).getByRole('button', { name: '8', exact: true }).click()
    await expect(boxes).toHaveAttribute('data-occupied', '64')
    await page.getByRole('group', { name: 'Grid boxes per side' }).getByRole('button', { name: '32', exact: true }).click()
    await expect(inspector(page)).toContainText('1,024 occupied boxes')
    expect(await shareUrl(page)).toBe(`${geometry}?tab=koch&iter=4&box=1&shape=square&grid=32`)
    await page.getByRole('checkbox', { name: 'Box Counting grid' }).uncheck()
    await expect(slider(page, 'Koch iteration n')).toBeEnabled()
  })

  // Scaling the canvas font stands in for platforms whose monospace fonts are wider than this one's.
  for (const fontScale of [1, 1.1]) {
    test(`keeps the Norway fit label clear of the edges, axis title, and data points with ${fontScale}× wide labels`, async ({ page }) => {
      await page.addInitScript(scale => {
        const font = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'font')!
        Object.defineProperty(CanvasRenderingContext2D.prototype, 'font', {
          ...font,
          set(value: string) {
            font.set!.call(this, value.replace('11px', `${11 * scale}px`))
          },
        })
        const { arc, fillText } = CanvasRenderingContext2D.prototype
        let points: number[][] = []
        let norway: number[] = []
        CanvasRenderingContext2D.prototype.arc = function (...args) {
          if (args[2] === 3.5) points.push([args[0], args[1]])
          arc.apply(this, args)
        }
        CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
          if (text.startsWith('Norway D = ')) norway = [x, y, maxWidth!]
          // The axis title is drawn last, so it closes one paint of the plot.
          if (text === 'log L(s), km') {
            this.canvas.dataset.layout = JSON.stringify({ norway, title: [x, y, maxWidth], points })
            points = []
          }
          fillText.call(this, text, x, y, maxWidth)
        }
      }, fontScale)
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 })
        await page.goto(geometry)
        const plot = page.getByRole('img', { name: /^Richardson log-log plot/ })
        await expect(plot).toHaveAttribute('data-layout', /./)
        const { norway: [x, y, textWidth], title, points } = JSON.parse((await plot.getAttribute('data-layout'))!)
        // Label boxes pad the text by 4px on each side and are 17px tall around it.
        const box = { left: x - 4, right: x + textWidth + 4, top: y - 9, bottom: y + 8 }
        const titleRight = title[0] + title[2] + 4
        expect(box.top, `${width}px: below the plot's top edge`).toBeGreaterThan(12)
        expect(box.left, `${width}px: right of the axis title`).toBeGreaterThanOrEqual(titleRight)
        expect(box.right, `${width}px: inside the plot`).toBeLessThanOrEqual(await plot.evaluate(element => element.clientWidth))
        expect(points.length).toBeGreaterThan(8)
        const covered = points.filter(([px, py]: number[]) =>
          px + 3.5 > box.left && px - 3.5 < box.right && py + 3.5 > box.top && py - 3.5 < box.bottom)
        expect(covered, `${width}px: data points under the label`).toEqual([])
      }
    })
  }

  test('compares three Sierpiński constructions and reproduces a seeded Chaos Game', async ({ page }) => {
    await page.goto(geometry)
    await tab(page, 'Chaos Game & Fern').click()
    const chaos = page.getByRole('img', { name: /^Chaos Game with/ })
    for (const canvas of [page.getByRole('img', { name: /midpoint subdivision/ }), page.getByRole('img', { name: /Pascal/ }), chaos]) {
      await painted(canvas)
    }
    const seeded = await pixels(chaos)
    await spin(page, 'PRNG seed').fill('8')
    await expect.poll(() => pixels(chaos)).not.toBe(seeded)
    await page.getByRole('group', { name: 'Vertices' }).getByRole('button', { name: '5' }).click()
    await page.getByRole('combobox', { name: 'Vertex rule' }).selectOption('no-repeat')
    await expect(page.getByRole('img', { name: 'Chaos Game with 5 vertices: 20,000 points' })).toBeVisible()
    const edited = await chaos.getAttribute('data-fingerprint')
    const link = await shareUrl(page)
    expect(link).toBe(`${geometry}?tab=chaos&verts=5&rule=no-repeat&seed=8`)
    await page.goto(link)
    await painted(chaos)
    await expect(chaos).toHaveAttribute('data-fingerprint', edited!)
  })

  test('grows, edits, resets, and reproduces the Barnsley Fern', async ({ page }) => {
    await page.goto(`${geometry}?tab=chaos`)
    await page.getByRole('group', { name: 'Attractor' }).getByRole('button', { name: 'Barnsley Fern' }).click()
    const fern = page.getByRole('img', { name: /^Barnsley Fern/ })
    const accumulation = page.getByRole('group', { name: 'Point accumulation' })
    await expect(accumulation.getByRole('button', { name: 'Pause' })).toBeVisible()
    await expect(fern).toHaveAttribute('data-points', /^[1-9]\d{2,}$/)
    await accumulation.getByRole('button', { name: 'Finish' }).click()
    await expect(fern).toHaveAttribute('data-points', '40000')
    await painted(fern)
    const canonicalPixels = await pixels(fern)
    const canonical = await fern.getAttribute('data-fingerprint')

    await page.getByText('Affine transforms').click()
    await page.getByRole('group', { name: 'f2 · Main fronds' }).getByRole('spinbutton', { name: 'a' }).fill('0.7')
    await expect.poll(() => pixels(fern)).not.toBe(canonicalPixels)
    const bent = await fern.getAttribute('data-fingerprint')
    expect(bent).not.toBe(canonical)
    const link = await shareUrl(page)
    expect(link).toBe(`${geometry}?tab=chaos&mode=fern&f2=0.7,0.04,-0.04,0.85,0,1.6,0.85`)
    await page.goto(link)
    await painted(fern)
    await expect(fern).toHaveAttribute('data-fingerprint', bent!)
    await page.getByRole('button', { name: 'Reset Fern' }).click()
    await expect(fern).toHaveAttribute('data-fingerprint', canonical!)
    expect(await shareUrl(page)).toBe(`${geometry}?tab=chaos&mode=fern`)
  })

  test('shows the finished fern without accumulation under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(`${geometry}?tab=chaos`)
    await page.getByRole('group', { name: 'Attractor' }).getByRole('button', { name: 'Barnsley Fern' }).click()
    await expect(page.getByRole('img', { name: /^Barnsley Fern/ })).toHaveAttribute('data-points', '40000')
    await expect(page.getByRole('group', { name: 'Point accumulation' }).getByRole('button', { name: 'Play' })).toBeVisible()
  })
})
