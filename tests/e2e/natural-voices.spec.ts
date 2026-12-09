import { closeSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { KOKORO_FILES, KOKORO_FOLDER } from '../../src/main/voices/kokoro-files'
import { launchApp, openFreeRide } from './launch'

// The natural coach voices (Kokoro). The voice process and its engine are
// checked on every run; making speech needs the downloaded voices (about
// 180 MB from Hugging Face), so that part runs only when they are handed in:
// CRANKHOG_KOKORO_FILES=<a folder holding what the download brings>.

/** A silent Mac voice, so a fallback to one would show (it never reports words). */
const muteMacVoice = (page: Page) =>
  page.evaluate(() => {
    ;(window as unknown as { macSpoke: string[] }).macSpoke = []
    speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      ;(window as unknown as { macSpoke: string[] }).macSpoke.push(u.text)
      setTimeout(() => u.onend?.({} as SpeechSynthesisEvent), 50)
    }
    speechSynthesis.cancel = () => undefined
  })

test('the voice process loads its engine, and Settings offers the download', async () => {
  const ctx = await launchApp()
  try {
    const { page } = ctx
    expect(await page.evaluate(() => window.crankhog.invoke('voices.check', {}))).toEqual({ ok: true, runtime: '1.31.1', error: null })
    expect(await page.evaluate(() => window.crankhog.invoke('voices.status', {}))).toEqual({ state: 'absent', totalBytes: 179_179_843 })
    // not downloaded: the coach stays on a Mac voice, and says so
    await page.getByRole('link', { name: 'Settings', exact: true }).click()
    await page.getByRole('tab', { name: 'Coach' }).click()
    await page.getByRole('radio', { name: 'Natural voices' }).click()
    await expect(page.getByTestId('voices-download')).toHaveText(/Download natural voices \(179 MB\)/)
    await expect(page.getByText('Until they’re here, the coach uses a Mac voice.').or(page.getByText("Until they're here, the coach uses a Mac voice."))).toBeVisible()
  } finally {
    await ctx.close()
  }
})

test('voices swapped for files of the same size never load: Settings says so, and the coach keeps a Mac voice', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'crankhog-e2e-'))
  // every file at its right size (all a launch looks at), none with the right contents
  for (const f of KOKORO_FILES) {
    const path = join(userData, 'voices', KOKORO_FOLDER, f.path)
    mkdirSync(dirname(path), { recursive: true })
    closeSync(openSync(path, 'w'))
    truncateSync(path, f.size)
  }
  const seed = { version: 1, units: 'metric', speedUnit: 'kmh', weightUnit: 'kg', journeys: { realMap: 'off' }, coach: { personaId: 'bibi', voiceEngine: 'natural', volume: 0 } }
  writeFileSync(join(userData, 'settings.json'), JSON.stringify(seed), 'utf8')
  const ctx = await launchApp({ userData })
  try {
    const { page } = ctx
    expect((await page.evaluate(() => window.crankhog.invoke('voices.status', {}))).state).toBe('ready')
    // a ride start warms the engine, retrying if need be; the phonemizer fails its checksum before it can run
    await page.evaluate(() => window.crankhog.invoke('voices.warm', { retry: true }))
    await expect
      .poll(() => page.evaluate(() => window.crankhog.invoke('voices.status', {})), { timeout: 15_000 })
      .toMatchObject({ state: 'error', error: expect.stringContaining("phonemizer-1.2.1.cjs doesn't match its checksum") })
    // lines are refused at once, with no new voice process for each
    expect(await page.evaluate(() => window.crankhog.invoke('voices.say', { text: 'Go.', voice: 'am_fenrir', speed: 1 }))).toMatchObject({ ok: false })
    expect((await page.evaluate(() => window.crankhog.invoke('voices.status', {}))).state).toBe('error')

    await muteMacVoice(page)
    await page.getByRole('link', { name: 'Settings', exact: true }).click()
    await page.getByRole('tab', { name: 'Coach' }).click()
    await expect(page.getByTestId('voices-error')).toContainText("The natural voices didn't load, so the coach is using a Mac voice")
    await expect(page.getByTestId('voices-error')).toContainText('checksum')
    await page.getByTestId('coach-preview').click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { macSpoke: string[] }).macSpoke.length)).toBe(1)
    // Try again has another go, and fails the same way
    await page.evaluate(() => {
      const w = window as unknown as { voiceStates: string[] }
      w.voiceStates = []
      window.crankhog.on('voices.status', (s) => w.voiceStates.push(s.state))
    })
    await page.getByTestId('voices-retry').click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { voiceStates: string[] }).voiceStates), { timeout: 15_000 }).toEqual(['ready', 'error'])
    await expect(page.getByTestId('voices-error')).toBeVisible()
  } finally {
    await ctx.close()
    rmSync(userData, { recursive: true, force: true })
  }
})

test('a stopped download can be resumed, or deleted', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'crankhog-e2e-'))
  const voices = join(userData, 'voices', KOKORO_FOLDER)
  // what Stop leaves: the model part-downloaded
  mkdirSync(voices, { recursive: true })
  const part = join(voices, `${KOKORO_FILES[0]!.path}.part`)
  closeSync(openSync(part, 'w'))
  truncateSync(part, 42_000_000)
  const ctx = await launchApp({ userData })
  try {
    const { page } = ctx
    expect(await page.evaluate(() => window.crankhog.invoke('voices.status', {}))).toEqual({ state: 'absent', totalBytes: 179_179_843, receivedBytes: 42_000_000 })
    await page.getByRole('link', { name: 'Settings', exact: true }).click()
    await page.getByRole('tab', { name: 'Coach' }).click()
    await page.getByRole('radio', { name: 'Natural voices' }).click()
    await expect(page.getByTestId('voices-download')).toHaveText('Resume download (42 of 179 MB)')
    await page.getByTestId('voices-remove').click()
    await expect(page.getByTestId('voices-download')).toHaveText('Download natural voices (179 MB)')
    await expect(page.getByTestId('voices-remove')).toHaveCount(0)
    expect(existsSync(voices)).toBe(false)
  } finally {
    await ctx.close()
    rmSync(userData, { recursive: true, force: true })
  }
})

test.describe('with the natural voices downloaded', () => {
  const files = process.env.CRANKHOG_KOKORO_FILES
  test.skip(!files, 'set CRANKHOG_KOKORO_FILES to a folder holding the downloaded voices')

  test('a line comes back as speech, and the coach says its lines with its natural voice, in Settings and on a ride', async () => {
    const userData = mkdtempSync(join(tmpdir(), 'crankhog-e2e-'))
    cpSync(files!, join(userData, 'voices', KOKORO_FOLDER), { recursive: true })
    mkdirSync(userData, { recursive: true })
    // natural voices on, a coach with a caricature (Bibi), and quiet: the jaw follows the audio, not the volume
    const seed = { version: 1, units: 'metric', speedUnit: 'kmh', weightUnit: 'kg', journeys: { realMap: 'off' }, coach: { personaId: 'bibi', voiceEngine: 'natural', volume: 0 } }
    writeFileSync(join(userData, 'settings.json'), JSON.stringify(seed), 'utf8')
    const ctx = await launchApp({ userData })
    try {
      const { page } = ctx
      expect((await page.evaluate(() => window.crankhog.invoke('voices.status', {}))).state).toBe('ready')

      const said = await page.evaluate(async () => {
        const t0 = performance.now()
        const r = await window.crankhog.invoke('voices.say', { text: 'Interval: 250 watts for 30 seconds.', voice: 'am_fenrir', speed: 1 })
        return { ok: r.ok, seconds: (r.pcm?.length ?? 0) / (r.sampleRate ?? 1), ms: performance.now() - t0, error: r.error ?? null }
      })
      expect(said).toMatchObject({ ok: true, error: null })
      expect(said.seconds).toBeGreaterThan(2.5)
      expect(said.seconds).toBeLessThan(6)

      await muteMacVoice(page)
      await page.getByRole('link', { name: 'Settings', exact: true }).click()
      await page.getByRole('tab', { name: 'Coach' }).click()
      await expect(page.getByText('Voice: George')).toBeVisible()
      await expect(page.getByTestId('voices-remove')).toBeVisible()
      await page.getByTestId('coach-preview').click()
      // the jaw opens in time with the natural voice's audio
      await expect
        .poll(() => page.evaluate(() => Number(document.querySelector('[data-testid="coach-toon"] [data-part="jaw"]')?.getAttribute('y'))), { timeout: 8000, intervals: [30] })
        .toBeGreaterThan(-7.5)
      // and no Mac voice stood in for it
      expect(await page.evaluate(() => (window as unknown as { macSpoke: string[] }).macSpoke)).toEqual([])

      // on a ride, the coach's lines go the same way: a caricature coach says them in the banner over the Pixel Road
      await openFreeRide(page)
      await page.getByTestId('start-ride').click()
      await expect(page.getByTestId('cue').getByRole('img', { name: /Bibi, riding a bike/ })).toBeVisible({ timeout: 15_000 })
      await expect
        .poll(() => page.evaluate(() => Number(document.querySelector('[data-testid="cue"] [data-testid="coach-toon"] [data-part="jaw"]')?.getAttribute('y'))), {
          timeout: 10_000,
          intervals: [30],
        })
        .toBeGreaterThan(-7.5)
      expect(await page.evaluate(() => (window as unknown as { macSpoke: string[] }).macSpoke)).toEqual([])
      await page.getByTestId('finish-ride').click()
      await page.getByRole('button', { name: 'Discard' }).click()
    } finally {
      await ctx.close()
      rmSync(userData, { recursive: true, force: true })
    }
  })
})
