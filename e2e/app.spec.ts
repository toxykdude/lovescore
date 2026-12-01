import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// Demo mode seeds a couple: Alex (🦊) and Sam (🐼). Alex is "me" by default.
const SAM_ID = '00000000-demo-0000-0000-0000000000b2'
const ALEX_ID = '00000000-demo-0000-0000-0000000000a1'

const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name })
const recent = (page: Page) => page.getByRole('region', { name: 'Recently logged' })
const preset = (page: Page, name: RegExp) => page.getByRole('button', { name })
const entry = (page: Page, name: RegExp) => page.getByRole('button', { name }).first()

async function freshContext(page: Page) {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.getByTestId(`score-${ALEX_ID}`)).toBeVisible()
}

async function scoreOf(page: Page, id: string) {
  const text = await page.getByTestId(`score-${id}`).locator('.font-display.text-\\[56px\\]').innerText()
  return Number(text.replace('+', ''))
}

test.describe('scoreboard', () => {
  test('loads a lively demo room and shows both players', async ({ page }) => {
    await freshContext(page)
    await expect(page.getByRole('heading', { name: /Scoreboard/ })).toBeVisible()
    await expect(page.getByTestId(`score-${ALEX_ID}`).getByText('Alex', { exact: true })).toBeVisible()
    await expect(page.getByTestId(`score-${SAM_ID}`).getByText('Sam', { exact: true })).toBeVisible()
    await expect(page.getByTestId('status-line')).toContainText(/winning|tie/)
    await expect(preset(page, /^Hug \+2/)).toBeVisible()
    await expect(preset(page, /^Snapped -4/)).toBeVisible()
  })

  test('logs a good deed in one tap and animates the total', async ({ page }) => {
    await freshContext(page)
    const before = await scoreOf(page, ALEX_ID)
    await preset(page, /^Hug \+2/).click()
    await expect(page.getByRole('status').filter({ hasText: 'Hug' })).toBeVisible()
    await expect.poll(() => scoreOf(page, ALEX_ID)).toBe(before + 2)
    await expect(recent(page).getByRole('button', { name: /Hug/ }).first()).toBeVisible()
  })

  test('logs a bad deed for my partner with the "Sam did it" toggle', async ({ page }) => {
    await freshContext(page)
    const before = await scoreOf(page, SAM_ID)
    await page.getByRole('radio', { name: /Sam did it/ }).click()
    await preset(page, /^Snapped -4/).click()
    await expect.poll(() => scoreOf(page, SAM_ID)).toBe(before - 4)
    await expect(page.getByText(/Sam logged/).first()).toBeVisible() // "waiting for your response" card: I am the target
  })

  test('runs the dispute → accept → forgive flow from the feed', async ({ page }) => {
    await freshContext(page)
    // Alex confesses: "I did it — Snapped". Sam is the affected partner and decides.
    const before = await scoreOf(page, ALEX_ID)
    await preset(page, /^Snapped -4/).click()
    await expect.poll(() => scoreOf(page, ALEX_ID)).toBe(before - 4)
    await nav(page, 'Feed').click()
    await entry(page, /^Alex .*Snapped -4/).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: /Delete/ })).toBeVisible() // Alex logged it
    await expect(dialog.getByRole('button', { name: /Forgive/ })).toHaveCount(0) // only Sam can forgive
    await dialog.getByRole('button', { name: 'Close' }).click()

    // Switch to Sam: dispute (needs a comment), accept, forgive.
    await nav(page, 'Settings').click()
    await page.getByRole('button', { name: /View as Sam/ }).click()
    await nav(page, 'Feed').click()
    await entry(page, /^Alex .*Snapped -4/).click()
    const sheet = page.getByRole('dialog')
    await sheet.getByRole('button', { name: /Dispute/ }).click()
    await expect(sheet.getByRole('button', { name: 'Send dispute' })).toBeDisabled() // needs a comment
    await sheet.getByLabel('Why do you disagree?').fill('I was on a work call')
    await sheet.getByRole('button', { name: 'Send dispute' }).click()
    await expect(page.getByText('Disputed · paused').first()).toBeVisible()
    await nav(page, 'Home').click()
    await expect.poll(() => scoreOf(page, ALEX_ID)).toBe(before) // paused
    await nav(page, 'Feed').click()
    await entry(page, /^Alex .*Snapped -4/).click()
    await page.getByRole('dialog').getByRole('button', { name: /Accept/ }).click()
    await nav(page, 'Home').click()
    await expect.poll(() => scoreOf(page, ALEX_ID)).toBe(before - 4)
    await nav(page, 'Feed').click()
    await entry(page, /^Alex .*Snapped -4/).click()
    await page.getByRole('dialog').getByRole('button', { name: /Forgive/ }).click()
    await expect(page.getByText('Forgiven 💛').first()).toBeVisible()
    await nav(page, 'Home').click()
    await expect.poll(() => scoreOf(page, ALEX_ID)).toBe(before) // voided
  })

  test('forgives from the home card and records it in history', async ({ page }) => {
    await freshContext(page)
    await page.getByRole('radio', { name: /Sam did it/ }).click()
    const before = await scoreOf(page, SAM_ID)
    await preset(page, /^Ignored me -3/).click()
    await expect.poll(() => scoreOf(page, SAM_ID)).toBe(before - 3)
    await page.getByRole('button', { name: /Forgive/ }).first().click()
    await expect.poll(() => scoreOf(page, SAM_ID)).toBe(before)
    await nav(page, 'Settings').click()
    await page.getByRole('link', { name: /Change history/ }).click()
    await expect(page.getByText(/forgave/)).toBeVisible()
    await expect(page.getByText(/logged/).first()).toBeVisible()
  })

  test('edits and deletes keep totals correct', async ({ page }) => {
    await freshContext(page)
    const before = await scoreOf(page, ALEX_ID)
    await preset(page, /^Made coffee \+5/).click()
    await expect.poll(() => scoreOf(page, ALEX_ID)).toBe(before + 5)
    await recent(page).getByRole('button', { name: /Made coffee/ }).click()
    const sheet = page.getByRole('dialog')
    await sheet.getByRole('button', { name: /Edit/ }).click()
    const slider = page.getByRole('slider', { name: 'Points' })
    await slider.focus()
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight') // 5 → 10
    await expect(slider).toHaveValue('10')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect.poll(() => scoreOf(page, ALEX_ID)).toBe(before + 10)
    await recent(page).getByRole('button', { name: /Made coffee/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Delete/ }).click()
    await page.getByRole('dialog').last().getByRole('button', { name: 'Delete', exact: true }).click() // the confirmation sheet
    await expect.poll(() => scoreOf(page, ALEX_ID)).toBe(before)
  })

  test('enforces the daily cap of bad points', async ({ page }) => {
    await freshContext(page)
    await page.getByRole('radio', { name: /Sam did it/ }).click()
    // Was late (-2) x5 = -10, then Left a mess (-2) x2 = -14, next -2 would exceed 15.
    for (let i = 0; i < 5; i++) await preset(page, /^Was late -2/).click()
    for (let i = 0; i < 2; i++) await preset(page, /^Left a mess -2/).click()
    await expect(page.getByText(/hit the daily limit/)).toBeVisible()
    await expect(preset(page, /^Snapped -4/)).toHaveCount(0)
  })

  test('lets a partner call a peace treaty that blocks logging', async ({ page }) => {
    await freshContext(page)
    await nav(page, 'Settings').click()
    await page.getByRole('button', { name: /Peace treaty/ }).click()
    await nav(page, 'Home').click()
    await expect(page.getByText(/Scoring is paused/)).toBeVisible()
    await expect(preset(page, /^Hug \+2/)).toHaveCount(0)
    await page.getByRole('button', { name: /Lift the treaty/ }).click()
    await expect(preset(page, /^Hug \+2/)).toBeVisible()
  })

  test('keeps two tabs in sync like two phones', async ({ page, context }) => {
    await freshContext(page)
    const other = await context.newPage()
    await other.addInitScript((id) => sessionStorage.setItem('lovescore.local.me', id), SAM_ID)
    await other.goto('/')
    await expect(other.getByTestId(`score-${ALEX_ID}`)).toBeVisible()
    const before = await scoreOf(other, ALEX_ID)
    await preset(page, /^Surprise gift \+7/).click()
    await expect.poll(() => scoreOf(other, ALEX_ID)).toBe(before + 7)
    await other.close()
  })

  test('keeps working offline and says so', async ({ page, context }) => {
    await freshContext(page)
    await context.setOffline(true)
    await page.evaluate(() => window.dispatchEvent(new Event('offline')))
    await expect(page.getByText(/Offline/)).toBeVisible()
    const before = await scoreOf(page, ALEX_ID)
    await preset(page, /^Hug \+2/).click()
    await expect.poll(() => scoreOf(page, ALEX_ID)).toBe(before + 2)
    await context.setOffline(false)
  })

  test('switches theme and persists it', async ({ page }) => {
    await freshContext(page)
    await nav(page, 'Settings').click()
    await page.getByRole('radio', { name: 'Dark' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  })
})

test.describe('language', () => {
  test('switches the whole app to Spanish and remembers it', async ({ page }) => {
    await freshContext(page)
    await nav(page, 'Settings').click()
    await page.getByRole('radio', { name: 'Español' }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'es')
    const es = page.getByRole('navigation', { name: 'Principal' })
    await expect(es.getByRole('link', { name: 'Inicio' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible()
    await es.getByRole('link', { name: 'Inicio' }).click()
    await expect(page.getByRole('heading', { name: 'Marcador' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Entrada personalizada/ })).toBeVisible()
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', 'es')
    // Back to English from the first-run screen language toggle.
    await es.getByRole('link', { name: 'Ajustes' }).click()
    await page.getByRole('radio', { name: 'English' }).click()
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  })

  test('Spanish screens have no WCAG A/AA violations', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('lovescore.locale', 'es'))
    for (const path of ['/', '/feed', '/rewards', '/recap', '/settings', '/history']) {
      await page.goto(`#${path}`)
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(300)
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
      expect(results.violations.map((v) => v.id), `${path}: ${JSON.stringify(results.violations.map((v) => v.nodes.map((n) => n.html.slice(0, 100))))}`).toEqual([])
    }
  })
})

test.describe('rewards, recap, history', () => {
  test('adds and claims a reward, then sees it in history', async ({ page }) => {
    await freshContext(page)
    await nav(page, 'Rewards').click()
    await expect(page.getByText(/at 100 pts/)).toBeVisible()
    await page.getByRole('button', { name: 'New' }).click()
    await page.getByLabel('Points needed').fill('1')
    await page.getByLabel('What do you win?').fill('Ice cream')
    await page.getByRole('button', { name: 'Add reward' }).click()
    await expect(page.getByText('Ice cream')).toBeVisible()
    await page.getByRole('button', { name: /Claim/ }).click()
    await expect(page.getByText(/Claimed by Alex/)).toBeVisible()
    await nav(page, 'Settings').click()
    await page.getByRole('link', { name: /Change history/ }).click()
    await expect(page.getByText(/added reward/)).toBeVisible()
    await expect(page.getByText(/claimed/)).toBeVisible()
  })

  test('renders the weekly recap and charts', async ({ page }) => {
    await freshContext(page)
    await nav(page, 'Recap').click()
    await expect(page.getByText(/kind deeds? and/)).toBeVisible()
    await page.getByRole('link', { name: /See points over time/ }).click()
    await expect(page.getByRole('img', { name: /Points over time/ })).toBeVisible()
    await expect(page.getByText('Where the points come from')).toBeVisible()
  })

  test('exports CSV', async ({ page }) => {
    await freshContext(page)
    await nav(page, 'Settings').click()
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: /CSV/ }).click()
    expect((await download).suggestedFilename()).toMatch(/^lovescore-\d{4}-\d{2}-\d{2}\.csv$/)
  })
})

test.describe('accessibility', () => {
  const pages: Array<[string, string]> = [
    ['home', '/'],
    ['feed', '/feed'],
    ['rewards', '/rewards'],
    ['recap', '/recap'],
    ['stats', '/stats'],
    ['settings', '/settings'],
    ['history', '/history'],
  ]
  for (const [name, path] of pages) {
    test(`${name} has no WCAG A/AA violations`, async ({ page }) => {
      await page.goto('/')
      await page.evaluate(() => localStorage.clear())
      await page.goto(`#${path}`)
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(400)
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
      expect(
        results.violations,
        JSON.stringify(results.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => ({ html: n.html.slice(0, 160), why: n.failureSummary })) })), null, 1),
      ).toEqual([])
    })
  }

  test('preset can be logged with the keyboard', async ({ page }) => {
    await freshContext(page)
    const before = await scoreOf(page, ALEX_ID)
    await preset(page, /^Hug \+2/).focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => scoreOf(page, ALEX_ID)).toBe(before + 2)
  })
})

test.describe('PWA', () => {
  test('has a manifest and a service worker that serves the app offline', async ({ page, context }) => {
    await page.goto('/')
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', /manifest/)
    await expect
      .poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state ?? 'none'))
      .toBe('activated')
    await context.setOffline(true)
    await page.reload()
    await expect(page.getByRole('heading', { name: /Scoreboard/ })).toBeVisible()
    await context.setOffline(false)
  })
})
