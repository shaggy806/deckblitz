import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

// One board tile can stand for several permanents: identical lands or tokens
// the board folds together. The tile is drawn as its first permanent
// (`data-obj-id`) and lists them all (`data-obj-ids`), and a decision's
// picks used to count only that first one: two of three tapped Islands
// picked for Snap showed no count, and a time counter could only ever go on
// the first (the read of the code, 2026-12-23). So did what looks a permanent
// up on the page: the History, a trigger's flight, a stack's menu.
//
// The boards are the LANDS and LAND4 dev rooms with cards of their own put on
// them. With E2E_SHOTS_DIR set, each step is saved as a screenshot at
// 1366x768, 1920x1080 and 2560x1440.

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

/** `room` afresh, alice's own lands and hand gone, holding what `mine` puts there. */
async function board(
  request: APIRequestContext,
  room: string,
  mine: { readonly battlefield: readonly string[]; readonly tapped?: readonly string[]; readonly hand?: readonly string[] },
): Promise<{ readonly battlefield: string[]; readonly tapped: string[]; readonly hand: string[] }> {
  await control(request, { op: 'reset', room })
  await control(request, { op: 'move', room, names: ['Forest', 'Island', 'Llanowar Elves'], player: 'alice', to: 'exile' })
  const spawn = (cards: readonly string[], more: object = {}) =>
    control<string[]>(request, { op: 'spawn', room, player: 'alice', cards, ...more })
  return {
    battlefield: await spawn(mine.battlefield),
    tapped: await spawn(mine.tapped ?? [], { tapped: true }),
    hand: await spawn(mine.hand ?? [], { zone: 'hand' }),
  }
}

async function open(page: Page, room: string): Promise<void> {
  await page.goto(`/?room=${room}`)
  await expect(page.getByText(`room ${room}`)).toBeVisible()
}

/** The tile standing for `id`, whichever of its permanents that is. */
const tileOf = (page: Page, id: string): Locator => page.locator(`.board [data-obj-ids~="${id}"] .mini-tile`).first()

/** Casts the card from hand, at `target` on the board if it has one. */
async function cast(page: Page, card: string, target?: string): Promise<void> {
  await expect(page.getByRole('button', { name: 'Pass (space)' })).toBeEnabled(paced)
  await page.locator(`.hand-card[data-obj-id="${card}"] .card-tile`).dispatchEvent('click')
  if (target !== undefined) {
    await expect(page.locator('.decision-banner')).toContainText('target', paced)
    await page.locator(`.board [data-obj-id="${target}"]`).first().click()
  }
}

/** Passes priority until `prompt` is asked in this seat's banner. */
async function untilAsked(page: Page, prompt: RegExp): Promise<Locator> {
  const banner = page.locator('.decision-banner', { hasText: prompt })
  await expect(async () => {
    if (await banner.isVisible()) return
    const pass = page.getByRole('button', { name: 'Pass (space)' })
    if (await pass.isEnabled({ timeout: 1000 })) await pass.click({ timeout: 1000 })
    await expect(banner).toBeVisible({ timeout: 1500 })
  }).toPass(paced)
  return banner
}

const badge = (tile: Locator): Locator => tile.locator('.mt-badge')

for (const room of ['LANDS', 'LAND4']) {
  test(`${room}: "untap up to two lands" counts the picks on a tile of five, and a third click takes them back`, async ({ page, request }) => {
    const { tapped, hand } = await board(request, room, {
      battlefield: ['Island', 'Island'],
      tapped: ['Island', 'Island', 'Island'],
      hand: ['Snap'],
    })
    const [bears] = await control<string[]>(request, { op: 'spawn', room, player: 'bob', cards: ['Grizzly Bears'] })
    await open(page, room)
    await cast(page, hand[0], bears)
    const banner = await untilAsked(page, /Untap up to two lands/)

    // The two that paid for it joined the three: one tile of five.
    const tile = tileOf(page, tapped[0])
    await expect(tile.locator('.card-stack')).toHaveText('×5')
    await tile.click()
    await expect(banner).toContainText('1/2 chosen')
    await expect(badge(tile)).toHaveText('✓ 1/5')
    await tile.click()
    await expect(banner).toContainText('2/2 chosen')
    await expect(badge(tile)).toHaveText('✓ 2/5')
    await shots(page, `${room}-snap-two-of-five`)
    await tile.click()
    await expect(banner).toContainText('0/2 chosen')
    await expect(badge(tile)).toHaveCount(0)

    await tile.click()
    await tile.click()
    await banner.getByRole('button', { name: 'Confirm' }).click()
    const untapped = async () =>
      (await control<{ zone: string; tapped: boolean }[]>(request, { op: 'objects', room, names: ['Island'], player: 'alice' })).filter(
        (o) => o.zone === 'battlefield' && !o.tapped,
      ).length
    await expect.poll(untapped, paced).toBe(2)
  })
}

test('LAND4: each permanent of a folded tile can take a time counter or lose one', async ({ page, request }) => {
  const room = 'LAND4'
  const { battlefield, hand } = await board(request, room, {
    battlefield: ['Island', 'Island', 'Plains', 'Plains', 'Plains'],
    hand: ['Wibbly-wobbly, Timey-wimey'],
  })
  const plains = battlefield.slice(2)
  await control(request, {
    op: 'eval',
    room,
    js: `for (const id of ${JSON.stringify(plains)}) game.state.objects[id].counters = { time: 2 }; return 0`,
  })
  await open(page, room)
  await cast(page, hand[0])
  const banner = await untilAsked(page, /Time travel/)

  const tile = tileOf(page, plains[1])
  await tile.click()
  await expect(badge(tile)).toHaveText('+1 time 1/3')
  await tile.click()
  await expect(banner).toContainText('+2 / −0')
  await expect(badge(tile)).toHaveText('+1 time 2/3')
  await banner.getByRole('button', { name: 'Remove a counter' }).click()
  await tile.click()
  await expect(banner).toContainText('+2 / −1')
  await expect(badge(tile)).toHaveText('+1: 2 · −1: 1')
  await shots(page, `${room}-time-travel`)
  await banner.getByRole('button', { name: 'Confirm' }).click()
  const counters = async () =>
    (await control<{ counters: Record<string, number> }[]>(request, { op: 'objects', room, ids: plains })).map((o) => o.counters.time).sort()
  await expect.poll(counters, paced).toEqual([1, 3, 3])
})

test('LAND4: a player picked on their panel answers for the identical triggers too, as the button does', async ({ page, request }) => {
  const room = 'LAND4'
  await board(request, room, { battlefield: ["Beckoning Will-o'-Wisp", "Beckoning Will-o'-Wisp"] })
  await open(page, room)
  const banner = await untilAsked(page, /choose an opponent/)
  await banner.getByRole('checkbox').check()
  await shots(page, `${room}-same-for-all`)
  await page.locator('[data-player-id="bob"]').first().click()
  // Both triggers done with the one click: neither is asked about again.
  await expect.poll(async () => (await control<{ stack: string[] }>(request, { op: 'state', room })).stack, paced).toEqual([])
  await expect(banner).toHaveCount(0)
})

/** Makes tokens of what `spawn` put on the board, which are cards to the
 * engine whatever they're called: only tokens and lands share a tile. */
const tokens = (request: APIRequestContext, room: string, ids: readonly string[], more = ''): Promise<unknown> =>
  control(request, {
    op: 'eval',
    room,
    js: `for (const id of ${JSON.stringify(ids)}) game.state.objects[id].isToken = true; ${more} return 0`,
  })

/** Whether `el` is lit as the History points a card out (`ui/highlight.ts`'s
 * two pulses, 1.6 s in all). */
const pointedOut = (el: Locator): Promise<boolean> =>
  el.evaluate((node) => node.getAnimations().some((a) => a.effect?.getTiming().duration === 1600))

test("LAND4: the History points out a land folded into another's tile", async ({ page, request }) => {
  const room = 'LAND4'
  // The Elves keep the client from passing alice on into her next turn.
  const { battlefield, hand } = await board(request, room, { battlefield: ['Forest'], hand: ['Forest', 'Llanowar Elves'] })
  await open(page, room)
  await cast(page, hand[0])
  const tile = tileOf(page, hand[0])
  await expect(tile.locator('.card-stack')).toHaveText('×2', paced)
  // Drawn as the Forest that was there already.
  await expect(page.locator(`.board [data-obj-id="${hand[0]}"]`)).toHaveCount(0)
  await expect(page.locator(`.board [data-obj-id="${battlefield[0]}"]`)).toHaveCount(1)

  await page.getByRole('button', { name: 'History', exact: true }).click()
  await page.locator('.event-log li', { hasText: 'Alice plays Forest' }).locator('.ev-card').click()
  expect(await pointedOut(tile)).toBe(true)
  expect(await pointedOut(page.locator('[data-player-id="alice"]').first())).toBe(false)
})

test('LAND4: a trigger flies to the stack from a token folded into another\'s tile', async ({ page, request }) => {
  const room = 'LAND4'
  const { battlefield, hand } = await board(request, room, {
    battlefield: ['Mountain', 'Monk Token', 'Monk Token'],
    hand: ['Lightning Bolt'],
  })
  await tokens(request, room, battlefield.slice(1))
  const [bears] = await control<string[]>(request, { op: 'spawn', room, player: 'bob', cards: ['Grizzly Bears'] })
  await open(page, room)
  await expect(tileOf(page, battlefield[2]).locator('.card-stack')).toHaveText('×2', paced)
  // The copies of the stack's entries that fly in from what triggered.
  await page.evaluate(() => {
    const seen = ((window as Window & { flown?: string[] }).flown = [] as string[])
    new MutationObserver((changes) => {
      for (const node of changes.flatMap((c) => [...c.addedNodes])) {
        if (node instanceof HTMLElement && node.dataset.trigger !== undefined) seen.push(node.dataset.trigger)
      }
    }).observe(document.body, { childList: true })
  })
  await cast(page, hand[0], bears)
  // Both prowess triggers are one entry on the stack, the second token's.
  await expect(page.locator('.stack-entry', { hasText: 'Monk' }).first()).toBeVisible(paced)
  await expect.poll(() => page.evaluate(() => (window as Window & { flown?: string[] }).flown?.length ?? 0), paced).toBeGreaterThan(0)
})

test("LAND4: a token stack's \"how many?\" menu opens beside the tile it's folded into", async ({ page, request }) => {
  const room = 'LAND4'
  const { battlefield, hand } = await board(request, room, {
    battlefield: ['Swamp', 'Swamp', 'Swamp', 'Swamp', 'Soldier Token', 'Soldier Token'],
    hand: ['Barter in Blood'],
  })
  const [loose, stack] = battlefield.slice(4)
  // One of the engine's own stacks after a loose token, on one tile.
  await tokens(request, room, [loose, stack], `game.state.objects[${JSON.stringify(stack)}].stackCount = 9;`)
  await open(page, room)
  await cast(page, hand[0])
  const banner = await untilAsked(page, /Sacrifice 2/)
  const tile = tileOf(page, loose)
  await expect(tile.locator('.card-stack')).toHaveText('×10')
  await tile.click()
  await expect(banner).toContainText('1/2 chosen')
  await tile.click()
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  const [at, by] = [await tile.boundingBox(), await menu.boundingBox()]
  if (at === null || by === null) throw new Error('not on screen')
  const gap = Math.max(by.x - (at.x + at.width), at.x - (by.x + by.width))
  expect(gap).toBeGreaterThan(0)
  expect(gap).toBeLessThan(24)
  await shots(page, `${room}-stack-menu`)
  // A click on the tile again closes it, as on a tile of its own.
  await tile.click()
  await expect(menu).toHaveCount(0)
})

test('LAND4: a spell points at each of its targets, an Equipment and an Aura on another of them too', async ({ page, request }) => {
  const room = 'LAND4'
  const { hand } = await board(request, room, { battlefield: ['Mountain', 'Forest', 'Forest', 'Forest'], hand: ['Decimate'] })
  const [bears, sword, aura, land] = await control<string[]>(request, {
    op: 'spawn',
    room,
    player: 'bob',
    cards: ['Grizzly Bears', 'Short Sword', 'Holy Strength', 'Wastes'],
  })
  await control(request, {
    op: 'eval',
    room,
    js: `for (const id of ${JSON.stringify([sword, aura])}) game.state.objects[id].attachedTo = ${JSON.stringify(bears)}; return 0`,
  })
  await open(page, room)
  await expect(page.getByRole('button', { name: 'Pass (space)' })).toBeEnabled(paced)
  await page.locator(`.hand-card[data-obj-id="${hand[0]}"] .card-tile`).dispatchEvent('click')
  for (const target of [sword, bears, aura, land]) {
    await expect(page.locator('.decision-banner')).toContainText('target', paced)
    await page.locator(`.board [data-obj-id="${target}"] .mini-tile.highlight`).dispatchEvent('click')
  }
  await expect(page.locator(`.stack-entry[data-stack-id="${hand[0]}"]`)).toBeVisible(paced)
  await expect(page.locator(`.arrow[data-arrow^="t:${hand[0]}"]`)).toHaveCount(4)
  await shots(page, `${room}-decimate`)
})

test('LAND4: counters come off each token of a folded tile in turn', async ({ page, request }) => {
  const room = 'LAND4'
  const { battlefield } = await board(request, room, {
    battlefield: ['Forest', 'Forest', 'Ooze Flux', 'Saproling Token', 'Saproling Token', 'Saproling Token'],
  })
  const saprolings = battlefield.slice(3)
  await tokens(request, room, saprolings, `for (const id of ${JSON.stringify(saprolings)}) game.state.objects[id].counters = { '+1/+1': 1 };`)
  await open(page, room)
  await expect(page.getByRole('button', { name: 'Pass (space)' })).toBeEnabled(paced)
  await page.locator(`.board [data-obj-id="${battlefield[2]}"] .mini-tile`).click()
  await page.getByRole('menuitem', { name: /Remove one or more/ }).click()
  await page.locator('.controls input[type="number"]').fill('2')
  await page.locator('.controls').getByRole('button', { name: 'Confirm' }).click()
  await untilAsked(page, /0\/2/)
  const tile = tileOf(page, saprolings[0])
  await expect(tile.locator('.card-stack')).toHaveText('×3')
  await tile.click()
  await expect(badge(tile)).toHaveText('−1')
  await tile.click()
  await expect(badge(tile)).toHaveText('−2')
  await shots(page, `${room}-remove-counters`)
  await tile.click()
  await expect(badge(tile)).toHaveCount(0)
  await tile.click()
  await tile.click()
  await page.locator('.decision-banner').getByRole('button', { name: 'Remove', exact: true }).click()
  const left = async () =>
    (await control<{ counters: Record<string, number> }[]>(request, { op: 'objects', room, ids: saprolings }))
      .map((o) => o.counters['+1/+1'] ?? 0)
      .sort()
  await expect.poll(left, paced).toEqual([0, 0, 1])
})
