import { expect, test, type Browser, type Page } from '@playwright/test'

// Two phones, one server: partner A creates the room, partner B joins with the
// code, entries sync in real time, and the dispute/forgive flow works across devices.
const preset = (page: Page, name: RegExp) => page.getByRole('button', { name })
const scoreOf = async (page: Page, id: string) =>
  Number((await page.getByTestId(`score-${id}`).locator('.font-display.text-\\[56px\\]').innerText()).replace('+', ''))

async function createRoom(browser: Browser, name: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto('/')
  // No session yet: the app sends us to the pairing screen.
  await expect(page).toHaveURL(/#\/pair/)
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: 'Create our room' }).click()
  await expect(page.getByRole('heading', { name: 'Invite your partner' })).toBeVisible()
  const code = (await page.getByText(/^[A-Z0-9]{6}$/).first().innerText()).trim()
  return { context, page, code }
}

test('two phones pair, sync in real time and resolve a dispute', async ({ browser }) => {
  const a = await createRoom(browser, 'Alex')
  const alexId = await a.page.getByTestId(/^score-/).first().getAttribute('data-testid')
  const alex = alexId!.replace('score-', '')

  // Partner B joins with the code from the link.
  const b = await browser.newContext()
  const bPage = await b.newPage()
  await bPage.goto(`/#/join?code=${a.code}`)
  await expect(bPage.getByRole('tab', { name: /Join with a code/ })).toHaveAttribute('aria-selected', 'true')
  await bPage.getByLabel('Your name').fill('Sam')
  await bPage.getByRole('button', { name: 'Join the room' }).click()
  await expect(bPage.getByTestId('status-line')).toContainText(/tie/, { timeout: 15_000 })
  // A's phone learns about the join in real time.
  await expect(a.page.getByText('Alex & Sam')).toBeVisible({ timeout: 15_000 })

  // A logs a hug; B's phone updates without a reload.
  const before = await scoreOf(bPage, alex)
  await preset(a.page, /^Hug \+2/).click()
  await expect(bPage.getByRole('region', { name: 'Recently logged' }).getByRole('button', { name: /Hug/ })).toBeVisible({ timeout: 15_000 })
  await expect.poll(() => scoreOf(bPage, alex)).toBe(before + 2)

  // B confesses ("I did it" – Sam snapped): Alex is the affected partner, so
  // Alex's phone offers Forgive; Sam's total updates live on both phones.
  const ids = await a.page.getByTestId(/^score-/).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.replace('score-', '')))
  const sam = ids.find((id) => id !== alex)!
  const samBefore = await scoreOf(bPage, sam)
  await preset(bPage, /^Snapped -4/).click()
  await expect(a.page.getByRole('button', { name: /Forgive/ })).toBeVisible({ timeout: 15_000 })
  await expect.poll(() => scoreOf(a.page, sam)).toBe(samBefore - 4)
  await a.page.getByRole('button', { name: /Forgive/ }).click()
  await expect.poll(() => scoreOf(bPage, sam)).toBe(samBefore)
  await expect(bPage.getByText('Forgiven 💛').first()).toBeVisible({ timeout: 15_000 })

  // Sessions persist across reloads; a third phone cannot get in.
  await bPage.reload()
  await expect(bPage.getByText('Sam & Alex')).toBeVisible() // each phone lists its own name first
  const c = await browser.newContext()
  const cPage = await c.newPage()
  await cPage.goto(`/#/join?code=${a.code}`)
  await cPage.getByLabel('Your name').fill('Intruder')
  await cPage.getByRole('button', { name: 'Join the room' }).click()
  await expect(cPage.getByRole('alert')).toContainText(/already has two people/)
  await c.close()
  await b.close()
  await a.context.close()
})

test('the server serves the installable app and API on one origin', async ({ page }) => {
  const res = await page.goto('/')
  expect(res?.headers()['content-security-policy']).toContain("default-src 'self'")
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', /manifest/)
  const health = await page.evaluate(async () => (await fetch('/api/health')).json())
  expect(health).toMatchObject({ ok: true, app: 'lovescore' })
  expect((await page.request.get('/api/room')).status()).toBe(401)
})
