import { expect, test } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'

// A hand card's text, type line and name are shrunk to fit it, and the fit is
// remembered from one frame's board to the next (`ui/textFit.ts`). A
// remembered fit must be the one a page that never saw the card before finds:
// after more frames, and after the window has changed size.

const CONTROL = `http://127.0.0.1:${process.env.E2E_CONTROL_PORT ?? 4099}`
const ROOM = 'PUTD4'

test.describe.configure({ timeout: 120_000 })

async function control(request: APIRequestContext, body: object): Promise<void> {
  const response = await request.post(CONTROL, { data: body })
  expect(response.ok()).toBe(true)
}

/** Each hand card's fitted scales, with the size its text came out at. */
const fits = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.hand-cards .hand-card')].map((card) => {
      const read = (selector: string, name: string) =>
        card.querySelector<HTMLElement>(selector)?.style.getPropertyValue(name) ?? 'gone'
      const text = card.querySelector<HTMLElement>('.ct-text')
      return {
        name: card.querySelector('.ct-name')?.textContent,
        text: read('.ct-text', '--fit-scale'),
        reading: read('.ct-text', '--read-scale'),
        extra: card.style.getPropertyValue('--read-extra'),
        type: read('.ct-type', '--type-scale'),
        title: read('.ct-name', '--name-scale'),
        font: text === null ? '' : getComputedStyle(text).fontSize,
      }
    }),
  )

/** A new frame: the table mounts afresh. */
async function frame(page: Page, request: APIRequestContext, life: number): Promise<void> {
  const before = await page.locator('.hand-cards').elementHandle()
  await control(request, { op: 'life', room: ROOM, player: 'dave', value: life })
  await expect.poll(() => before?.evaluate((el) => el.isConnected)).toBe(false)
  await page.waitForTimeout(300)
}

async function open(page: Page): Promise<void> {
  await page.goto(`/?room=${ROOM}`)
  await expect(page.locator('.hand-cards .hand-card')).toHaveCount(11, { timeout: 20_000 })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(800)
}

test("a hand card's remembered text fit is the one a fresh page finds", async ({ page, request }) => {
  await control(request, { op: 'reset', room: ROOM })
  await control(request, {
    op: 'spawn',
    room: ROOM,
    player: 'alice',
    zone: 'hand',
    cards: [
      'Wurmcoil Engine',
      "Urza's Saga",
      'Muldrotha, the Gravetide',
      'The Dawning Archaic',
      'Smaug, the Great Calamity',
      'Oracle of Mul Daya',
    ],
  })
  await page.setViewportSize({ width: 1366, height: 768 })
  await open(page)
  let life = 30
  const seen = []
  const sizes = [
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 },
    // The hand's cards narrow from one of these to the next with no
    // breakpoint between them (crossing one loads the fonts again, which has
    // every card fitted afresh): only the card's box says so here.
    { width: 1300, height: 768 },
    { width: 1150, height: 768 },
  ]
  for (const size of sizes) {
    await page.setViewportSize(size)
    await page.waitForTimeout(400)
    // One frame to fit at this size, two more at what it remembers.
    for (let i = 0; i < 3; i++) await frame(page, request, ++life)
    seen.push(await fits(page))
  }
  // Something was shrunk, or this would compare nothing.
  expect(seen[0]!.filter((f) => f.text !== '').length).toBeGreaterThan(3)
  for (const [i, size] of sizes.entries()) {
    await page.setViewportSize(size)
    await open(page)
    expect(seen[i], `${size.width}x${size.height}`).toEqual(await fits(page))
  }
})
