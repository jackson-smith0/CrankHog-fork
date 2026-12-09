import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import FitParser from 'fit-file-parser'
import { launchApp, openFreeRide, type Launched } from './launch'

// Journeys against the simulator at 30× time warp: a free ride dropped at
// the Eiffel Tower moves a dot up a real road, and the FIT file carries it.
let ctx: Launched

test.beforeAll(async () => {
  ctx = await launchApp({ sim: true, warp: 30 })
  await ctx.page.getByRole('link', { name: 'Devices', exact: true }).click()
  await expect(ctx.page.getByTestId('device-trainer-name')).toHaveText('SIM KICKR 0001')
})
test.afterAll(async () => {
  await ctx?.close()
})

test('a free ride dropped at the Eiffel Tower goes somewhere, and the FIT file has the map', async () => {
  const { page } = ctx
  // off by default: the ride screen offers to turn it on
  await openFreeRide(page)
  await expect(page.getByTestId('where-to-off')).toBeVisible()
  await page.getByRole('link', { name: 'Turn on Journeys' }).click()
  const panel = page.getByRole('tabpanel')
  await expect(panel.getByRole('heading', { name: 'Journeys', exact: true })).toBeVisible()
  await panel.getByRole('switch').first().click()
  await expect(panel.getByRole('switch').first()).toHaveAttribute('data-state', 'checked')

  await openFreeRide(page)
  await page.getByTestId('where-to-select').selectOption('drop:eiffel-tower')
  await expect(page.getByTestId('where-to')).toContainText('Versailles')
  await page.getByTestId('start-ride').click()

  const map = page.getByTestId('journey-map')
  await expect(map).toBeVisible()
  await expect(page.getByTestId('journey-name')).toHaveText('Eiffel Tower to Rambouillet')
  await expect(page.getByTestId('journey-dot')).toBeVisible()
  const km = async () => Number((await page.getByTestId('journey-progress').textContent())!.match(/[\d.]+/)![0])
  await expect.poll(km, { timeout: 30_000 }).toBeGreaterThan(1)
  await expect(page.getByTestId('journey-next')).toContainText(/in [\d.]+ km/)
  await map.getByRole('radio', { name: 'Journey' }).click()

  // one panel, two views: the coach's road behind its tab, and back to the map (3D needs the real map, off here)
  const views = () => page.getByRole('radiogroup', { name: 'Ride view' })
  await expect(views().getByRole('radio')).toHaveText(['Map', 'Pixel road'])
  await views().getByRole('radio', { name: 'Pixel road' }).click()
  await expect(page.getByTestId('pixel-road')).toBeVisible()
  await expect(map).toBeHidden()
  await views().getByRole('radio', { name: 'Map' }).click()
  await expect(map).toBeVisible()
  await expect(page.getByTestId('pixel-road')).toBeHidden()
  // the whole window is the real map: with it off, neither the button nor F opens it (nothing is downloaded)
  await expect(page.getByTestId('ride-expand')).toHaveCount(0)
  await page.locator('body').press('f')
  await page.waitForTimeout(300)
  await expect(page.getByTestId('ride-expanded')).toHaveCount(0)

  await page.getByTestId('finish-ride').click()
  await page.getByTestId('confirm-finish').click()
  await expect(page.getByTestId('saved-ride')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('saved-ride')).toContainText('Eiffel Tower to Rambouillet')
  await expect(page.getByTestId('saved-journey')).toContainText(/Eiffel Tower to Rambouillet · [\d.]+ km ridden/)

  const dir = join(ctx.userData, 'Documents', 'CrankHog', 'Rides')
  const file = readdirSync(dir).find((f) => f.includes('Eiffel Tower to Rambouillet') && f.endsWith('.fit'))!
  expect(file).toBeDefined()
  const fit = (await new FitParser({ mode: 'list', force: true }).parseAsync(readFileSync(join(dir, file)))) as unknown as {
    records: { position_lat?: number; position_long?: number; distance?: number }[]
  }
  const gps = fit.records.filter((r) => typeof r.position_lat === 'number')
  expect(gps.length).toBe(fit.records.length)
  // it starts at the tower, and the ride's distance matches its map
  expect(gps[0]!.position_lat).toBeCloseTo(48.858, 2)
  expect(gps[0]!.position_long).toBeCloseTo(2.294, 2)
  expect(fit.records.at(-1)!.distance).toBeGreaterThan(1000)
})

test('a grand journey started on a simulated ride is saved, but the simulator never moves it', async () => {
  const { page } = ctx
  await openFreeRide(page)
  await page.getByTestId('where-to-select').selectOption('start:lejog')
  await expect(page.getByTestId('where-to')).toContainText('Cornwall')
  await page.getByTestId('start-ride').click()
  await expect(page.getByTestId('journey-name')).toHaveText('Land’s End → John o’ Groats')
  await expect.poll(async () => Number((await page.getByTestId('journey-progress').textContent())!.match(/[\d.]+/)![0]), { timeout: 30_000 }).toBeGreaterThan(0.5)
  await page.getByTestId('finish-ride').click()
  await page.getByTestId('confirm-finish').click()
  await expect(page.getByTestId('saved-journey')).toContainText('day 1')
  await expect(page.getByTestId('saved-journey')).toContainText("simulated, so the journey didn't move")

  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await page.getByRole('tab', { name: 'Journeys' }).click()
  const row = page.getByTestId('journey-row').filter({ hasText: 'Land’s End → John o’ Groats' })
  await expect(row).toContainText(/0(\.0)? km of 1,?\d{3} km · 0 rides/)
  await expect(row).toContainText('Next ride')
})

test('the page hears when its window is out of sight, so the 3D view can rest while the ride ticks on', async () => {
  const { app, page } = ctx
  const win = (what: 'show' | 'minimize' | 'restore' | 'hide') =>
    app.evaluate(({ BrowserWindow }, what) => BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes('minihud'))![what](), what)
  // background throttling is off, so the page itself always counts as visible: main has to say. What it says:
  await app.evaluate(({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes('minihud'))!.webContents
    const g = globalThis as unknown as { __shownSent: boolean[] }
    g.__shownSent = []
    const send = wc.send.bind(wc)
    wc.send = (channel: string, ...args: unknown[]) => {
      if (channel === 'window.shown') g.__shownSent.push((args[0] as { shown: boolean }).shown)
      send(channel, ...args)
    }
  })
  const sent = () => app.evaluate(() => (globalThis as unknown as { __shownSent: boolean[] }).__shownSent)

  // a page that loads while nobody can see it (the specs' window starts hidden), or reloads after a crash, is told so
  // at once, not on the next change
  await page.reload()
  await expect.poll(sent).toEqual([false])
  // and what the page hears from then on
  await page.evaluate(() => {
    const w = window as unknown as { __shown: boolean[]; crankhog: { on(e: 'window.shown', l: (p: { shown: boolean }) => void): void } }
    w.__shown = []
    w.crankhog.on('window.shown', (p) => w.__shown.push(p.shown))
  })
  const heard = () => page.evaluate(() => (window as unknown as { __shown: boolean[] }).__shown)
  await win('show')
  await expect.poll(sent).toEqual([false, true])
  await expect.poll(heard).toEqual([true])

  // minimizing and hiding need a window manager, which Linux CI's xvfb hasn't got (there the view just keeps drawing)
  if (process.platform === 'darwin') {
    await win('minimize')
    await expect.poll(heard).toEqual([true, false])
    await win('restore')
    await expect.poll(heard).toEqual([true, false, true])
    await win('hide')
    await expect.poll(heard).toEqual([true, false, true, false])
    // minimizing hides the window too: each change is told once
    expect(await sent()).toEqual([false, true, false, true, false])
    // all the while the page itself thought it was in plain sight
    expect(await page.evaluate(() => document.visibilityState)).toBe('visible')
  } else await win('hide')
})
