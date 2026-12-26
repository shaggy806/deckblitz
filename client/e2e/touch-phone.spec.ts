import { devices, expect, test } from '@playwright/test'
import type { APIRequestContext, Browser, Locator, Page } from '@playwright/test'

// A game on a phone (`src/ui/phonePage.ts`, `src/ui/touch.css`): the whole
// desktop board drawn small, every seat at once and nothing scrolling, with
// what a finger hits drawn at a finger's size. Laid out as wide as the
// phone's screen, the top bar ran off its edge with the Game menu on it.

const CONTROL = `http://127.0.0.1:${process.env.E2E_CONTROL_PORT ?? 4099}`

async function seat(
  browser: Browser,
  baseURL: string | undefined,
  request: APIRequestContext,
  device: string,
  room: string,
  tip = false,
): Promise<Page> {
  const { defaultBrowserType: _, ...phone } = devices[device]
  const context = await browser.newContext({ ...phone, baseURL })
  // The one-time tip, put away but where it is what's looked at.
  if (!tip) await context.addInitScript(() => localStorage.setItem('mtg-engine:touch-tip-seen', '1'))
  const page = await context.newPage()
  expect((await request.post(CONTROL, { data: { op: 'reset', room } })).ok()).toBe(true)
  await page.goto(`/?room=${room}`)
  await expect(page.getByRole('button', { name: /^Hand \(/ })).toBeVisible({ timeout: 20_000 })
  await page.waitForTimeout(1000)
  return page
}

/** CSS pixels per one of the phone's own. */
const scaleOf = (page: Page): Promise<number> =>
  page.evaluate(() => Number(getComputedStyle(document.documentElement).getPropertyValue('--touch-k')))

/** `target`'s box, which must be on the screen whole. */
async function onScreen(page: Page, target: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = (await target.boundingBox())!
  const [w, h] = await page.evaluate(() => [window.innerWidth, window.innerHeight])
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(w + 1)
  expect(box.y + box.height).toBeLessThanOrEqual(h + 1)
  return box
}

for (const [held, device, width] of [['upright', 'iPhone 13', 980], ['on its side', 'iPhone 13 landscape', 1404]] as const) {
  test(`a phone ${held} shows four boards whole, and buttons a finger can hit`, async ({ browser, baseURL, request }) => {
    const page = await seat(browser, baseURL, request, device, 'FOURP')
    const k = await scaleOf(page)
    const page_ = await page.evaluate(() => {
      const root = document.documentElement
      return { width: window.innerWidth, over: [root.scrollWidth - window.innerWidth, root.scrollHeight - window.innerHeight] }
    })
    expect(Math.abs(page_.width - width)).toBeLessThanOrEqual(2)
    expect(Math.max(...page_.over)).toBeLessThanOrEqual(1)
    expect(k).toBeGreaterThan(1.5)

    await expect(page.locator('.quadrant-head')).toHaveCount(4)
    for (const head of await page.locator('.quadrant-head').all()) await onScreen(page, head)
    // No seat's board is cut: it needs no scroll of its own.
    const cut = await page.locator('.board').evaluateAll((boards) => boards.map((b) => b.scrollHeight - b.clientHeight))
    expect(Math.max(...cut)).toBeLessThanOrEqual(2)

    for (const name of ['Settings', 'History', 'Game']) {
      const box = await onScreen(page, page.getByRole('button', { name, exact: true }))
      expect(box.height / k).toBeGreaterThanOrEqual(31)
    }
    await page.getByRole('button', { name: 'Game', exact: true }).tap()
    const leave = await onScreen(page, page.getByRole('button', { name: 'Leave the room…' }))
    expect(leave.height / k).toBeGreaterThanOrEqual(38)
    await page.context().close()
  })
}

test('a long press opens a permanent’s own menu, and a picked card marks what would pay for it', async ({ browser, baseURL, request }) => {
  const page = await seat(browser, baseURL, request, 'iPhone 13', 'STACK')
  const land = await onScreen(page, page.locator('.mini-tile').filter({ hasText: 'Forest' }).last())
  const at = { x: land.x + land.width / 2, y: land.y + land.height * 0.7 }
  const touch = await page.context().newCDPSession(page)
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] })
  await page.waitForTimeout(700)
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.getByText('Protect from auto-pay')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByText('Protect from auto-pay')).toBeHidden()

  await page.getByRole('button', { name: /^Hand \(/ }).tap()
  await page.waitForTimeout(700)
  await expect(page.locator('.pay-preview-tap')).toHaveCount(0)
  // The fan's last card, a spell, lies over the one before it.
  const spell = (await page.locator('.hand-card .card-tile').last().boundingBox())!
  await page.touchscreen.tap(spell.x + spell.width * 0.6, spell.y + spell.height * 0.3)
  await expect(page.locator('.touch-picked')).toHaveCount(1)
  await expect.poll(() => page.locator('.pay-preview-tap').count()).toBeGreaterThan(0)
  await page.context().close()
})

test('the lobby and home page keep the phone’s own width, before a game and after it', async ({ browser, baseURL, request }) => {
  const page = await seat(browser, baseURL, request, 'iPhone 13', 'TWOAA')
  expect(await page.evaluate(() => window.innerWidth)).toBe(980)
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Create a game' })).toBeVisible()
  expect(await page.evaluate(() => window.innerWidth)).toBe(390)
  await page.context().close()
})

/** Where card `i` of the hand shows when others lie over its right side. */
async function tapCard(page: Page, i: number): Promise<void> {
  const box = (await page.locator('.hand-card .card-tile').nth(i).boundingBox())!
  await page.touchscreen.tap(box.x + box.width * 0.14, box.y + box.height * 0.3)
  await page.waitForTimeout(350)
}

for (const [held, device] of [['upright', 'iPhone 13'], ['on its side', 'iPhone 13 landscape']] as const) {
  test(`several cards are picked from the hand on a phone ${held}, one tap each`, async ({ browser, baseURL, request }) => {
    const page = await seat(browser, baseURL, request, device, 'STACK')
    await page.getByRole('button', { name: 'Pass turn' }).tap()
    const asked = page.locator('.decision-banner')
    await expect(asked).toContainText('0/3', { timeout: 20_000 })
    await page.waitForTimeout(800)
    // The first, grown, covered the second: its tap unpicked the first.
    for (const [n, i] of [2, 3, 4].entries()) {
      await tapCard(page, i)
      await expect(asked).toContainText(`${n + 1}/3`)
    }
    await tapCard(page, 3)
    await expect(asked).toContainText('2/3')

    // Holding a card grows it, to be read, and picks nothing.
    const box = (await page.locator('.hand-card .card-tile').first().boundingBox())!
    const touch = await page.context().newCDPSession(page)
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: box.x + box.width * 0.2, y: box.y + box.height * 0.3 }],
    })
    await page.waitForTimeout(700)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page.locator('.hand-card.touch-picked')).toHaveCount(1)
    await expect(asked).toContainText('2/3')
    await page.context().close()
  })
}

test('a first game by touch says what holding a card does, once', async ({ browser, baseURL, request }) => {
  const page = await seat(browser, baseURL, request, 'iPhone 13', 'TWOAA', true)
  const tip = page.getByRole('note', { name: 'Playing by touch' })
  await onScreen(page, tip)
  await tip.getByRole('button', { name: 'Got it' }).tap()
  await expect(tip).toBeHidden()
  await page.reload()
  await expect(page.getByRole('button', { name: /^Hand \(/ })).toBeVisible({ timeout: 20_000 })
  await expect(tip).toBeHidden()
  await page.context().close()
})
