import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

// Every list of the ways to play a card is worded and filled from one place.
// "You may cast it" named its buttons on its own and left out what told two of
// them apart: a cascade into a green creature under Defiler of Vigor offered
// "Cast Grizzly Bears (free)" twice, one of them paying 2 life. And plotting
// lit a card in hand and had a pill on it, but no place in the menu a click
// opens: a card that could only be plotted ignored the click (the read of the
// code, 2026-12-23).
//
// The boards are the LANDS and LAND4 dev rooms with cards of their own put on
// them. With E2E_SHOTS_DIR set, each is saved as screenshots at three sizes.

const CONTROL = `http://127.0.0.1:${process.env.E2E_CONTROL_PORT ?? 4099}`
const SHOTS = process.env.E2E_SHOTS_DIR
const SIZES = [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
] as const
const paced = { timeout: 20_000 }

async function control<T>(request: APIRequestContext, body: object): Promise<T> {
  const response = await request.post(CONTROL, { data: body })
  expect(response.ok()).toBe(true)
  return (await response.json()) as T
}

async function shots(page: Page, name: string): Promise<void> {
  if (SHOTS === undefined) return
  mkdirSync(SHOTS, { recursive: true })
  for (const size of SIZES) {
    await page.setViewportSize(size)
    await page.waitForTimeout(400)
    await page.screenshot({ path: join(SHOTS, `${name}-${size.width}x${size.height}.png`) })
  }
  await page.setViewportSize(SIZES[0])
}

/** `room` afresh with alice's lands and hand gone, holding `battlefield`, the
 * one card `hand` and, on top of her library, `top`; the hand card's id. */
async function open(
  page: Page,
  request: APIRequestContext,
  room: string,
  mine: { readonly battlefield: readonly string[]; readonly hand: string; readonly top?: string },
): Promise<string> {
  await control(request, { op: 'reset', room })
  await control(request, { op: 'move', room, names: ['Forest', 'Island', 'Llanowar Elves'], player: 'alice', to: 'exile' })
  await control(request, { op: 'spawn', room, player: 'alice', cards: mine.battlefield })
  if (mine.top !== undefined) await control(request, { op: 'spawn', room, player: 'alice', cards: [mine.top], zone: 'library' })
  const [card] = await control<string[]>(request, { op: 'spawn', room, player: 'alice', cards: [mine.hand], zone: 'hand' })
  await page.goto(`/?room=${room}`)
  await expect(page.getByText(`room ${room}`)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pass (space)' })).toBeEnabled(paced)
  return card
}

const clickInHand = (page: Page, card: string): Promise<void> =>
  page.locator(`.hand-card[data-obj-id="${card}"] .card-tile`).dispatchEvent('click')

/** What the offer's buttons say, "Don't cast" aside. */
const offered = async (page: Page, name: string): Promise<string[]> => {
  const buttons = page.locator('.decision-banner').getByRole('button', { name: `Cast ${name}` })
  await expect(buttons.first()).toBeVisible(paced)
  return buttons.allInnerTexts()
}

const zoneOf = async (request: APIRequestContext, room: string, card: string): Promise<string> =>
  (await control<{ zone: string }[]>(request, { op: 'objects', room, ids: [card] }))[0].zone

test('LANDS: two free casts say which of them pays life', async ({ page, request }) => {
  const elf = await open(page, request, 'LANDS', {
    battlefield: ['Defiler of Vigor', 'Forest', 'Forest', 'Mountain', 'Mountain'],
    hand: 'Bloodbraid Elf',
    top: 'Grizzly Bears',
  })
  await clickInHand(page, elf)
  await page.getByRole('menuitem', { name: /^Cast Bloodbraid Elf/ }).first().click()
  expect(await offered(page, 'Grizzly Bears')).toEqual([
    'Cast Grizzly Bears (free)',
    'Cast Grizzly Bears (free, paying 2 life for Defiler of Vigor)',
  ])
  await shots(page, 'LANDS-defiler')
})

test('LAND4: a cast whose target an opponent picks says which opponent', async ({ page, request }) => {
  const wanderer = await open(page, request, 'LAND4', {
    battlefield: ['Island', 'Island', 'Island', 'Mountain', 'Mountain', 'Mountain', 'Forest', 'Forest'],
    hand: 'Maelstrom Wanderer',
    top: 'Evangelize',
  })
  for (const player of ['bob', 'carol', 'dave']) {
    await control(request, { op: 'spawn', room: 'LAND4', player, cards: ['Grizzly Bears'] })
  }
  await clickInHand(page, wanderer)
  expect(await offered(page, 'Evangelize')).toEqual([
    'Cast Evangelize (free, Bob chooses)',
    'Cast Evangelize (free, Carol chooses)',
    'Cast Evangelize (free, Dave chooses)',
  ])
  await shots(page, 'LAND4-evangelize')
})

test('LAND4: a click on a card that can only be plotted offers to plot it', async ({ page, request }) => {
  const outcaster = await open(page, request, 'LAND4', { battlefield: ['Forest', 'Forest'], hand: 'Beastbond Outcaster' })
  await clickInHand(page, outcaster)
  const menu = page.getByRole('menu', { name: 'Ways to play Beastbond Outcaster' })
  await expect(menu.getByRole('menuitem')).toHaveCount(1)
  await expect(menu.getByRole('menuitem')).toContainText('Plot —')
  await shots(page, 'LAND4-plot')
  await menu.getByRole('menuitem').click()
  await expect.poll(() => zoneOf(request, 'LAND4', outcaster), paced).toBe('exile')
})

test('LANDS: a click on a card that can be cast or plotted still casts it', async ({ page, request }) => {
  const outcaster = await open(page, request, 'LANDS', {
    battlefield: ['Forest', 'Forest', 'Forest'],
    hand: 'Beastbond Outcaster',
  })
  await expect(page.locator('.hand-card-actions').getByRole('button', { name: /^Plot/ })).toHaveCount(1)
  await clickInHand(page, outcaster)
  await expect.poll(() => zoneOf(request, 'LANDS', outcaster), paced).toMatch(/stack|battlefield/)
})

test("LAND4: an exiled card's two halves are told apart on their buttons", async ({ page, request }) => {
  // Two "Cast free"s, one of them Stomp (the live check of 2026-12-24).
  await open(page, request, 'LAND4', { battlefield: ['Mountain', 'Mountain', 'Dauthi Voidwalker'], hand: 'Llanowar Elves' })
  const [giant] = await control<string[]>(request, { op: 'spawn', room: 'LAND4', player: 'bob', cards: ['Bonecrusher Giant'] })
  await control(request, { op: 'move', room: 'LAND4', ids: [giant], to: 'graveyard' })
  await expect.poll(() => zoneOf(request, 'LAND4', giant), paced).toBe('exile')
  await page.locator('.quadrant-cell.self button.mini-tile', { hasText: 'Dauthi Voidwalker' }).click()
  await page.getByRole('menuitem').click()
  await page.locator('[data-player-id="bob"] .pp-zone-link.playable').click(paced)
  await expect(page.locator('.zone-viewer-card', { hasText: 'Bonecrusher Giant' }).getByRole('button', { name: /^Cast/ })).toHaveText([
    'Cast Bonecrusher Giant (free)',
    'Cast Stomp (free)',
  ])
  await shots(page, 'LAND4-exile-halves')
})

test("LANDS: an ability's cost is drawn in symbols where its target is asked for", async ({ page, request }) => {
  await open(page, request, 'LANDS', { battlefield: ['Prodigal Sorcerer', 'Forest'], hand: 'Llanowar Elves' })
  await page.locator('.quadrant-cell.self button.mini-tile', { hasText: 'Prodigal Sorcerer' }).click()
  await page.getByRole('menuitem').click()
  const banner = page.locator('.decision-banner')
  await expect(banner).toContainText('Prodigal Sorcerer deals 1 damage to any target: choose any target')
  await expect(banner).not.toContainText('{T}')
  await expect(banner.locator('img[alt="{T}"]')).toHaveCount(1)
})

for (const room of ['LANDS', 'LAND4']) {
  test(`${room}: the buttons beside a library's top card say which cast is kicked`, async ({ page, request }) => {
    await open(page, request, room, {
      battlefield: ['Future Sight', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain'],
      hand: 'Llanowar Elves',
      top: 'Burst Lightning',
    })
    const buttons = page.locator('.library-top-actions button')
    await expect(buttons).toHaveCount(2)
    await expect(buttons.nth(0)).toHaveText('Cast Burst Lightning')
    // The cost is a mana symbol, its number in the image's name.
    await expect(buttons.nth(1)).toHaveText('Cast Burst Lightning (kicked )')
    await expect(buttons.nth(1).locator('img[alt="{4}"]')).toHaveCount(1)
    await shots(page, `${room}-library-top`)
  })
}

test('LAND4: four ways off a library\'s top card are all in their quadrant on a short screen', async ({ page, request }) => {
  await open(page, request, 'LAND4', {
    battlefield: ['Defiler of Vigor', 'Future Sight', ...Array<string>(9).fill('Forest')],
    hand: 'Llanowar Elves',
    top: 'Baloth Gorger',
  })
  // Kicked or not, paying Defiler of Vigor's 2 life or not.
  const buttons = page.locator('.library-top-actions button')
  await expect(buttons).toHaveCount(4)
  await shots(page, 'LAND4-library-top-four')
  const quadrant = await page.locator('.quadrant-body', { has: buttons }).evaluate((el) => {
    const { top, bottom } = el.getBoundingClientRect()
    return { top, bottom, scrolls: el.scrollHeight > el.clientHeight }
  })
  expect(quadrant.scrolls).toBe(false)
  for (const button of await buttons.all()) {
    const at = await button.boundingBox()
    if (at === null) throw new Error('not on screen')
    expect(at.y).toBeGreaterThanOrEqual(quadrant.top)
    expect(at.y + at.height).toBeLessThanOrEqual(quadrant.bottom)
  }
})
