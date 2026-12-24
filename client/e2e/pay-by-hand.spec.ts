import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

// Mana made by hand for what an attack costs (rule 508.1i), from a creature
// that could attack too. Its click was the attack's alone, so an Eldrazi Spawn
// was no way to pay for Propaganda, though nothing else can sacrifice it for
// its mana (the live check of 2026-12-24): the click opens a menu of the two.
// A tile of several asks how many attack, and has the mana under that.
//
// The boards are the LANDS and LAND4 dev rooms with permanents of their own.

const CONTROL = `http://127.0.0.1:${process.env.E2E_CONTROL_PORT ?? 4099}`
const paced = { timeout: 20_000 }

async function control<T>(request: APIRequestContext, body: object): Promise<T> {
  const response = await request.post(CONTROL, { data: body })
  expect(response.ok()).toBe(true)
  return (await response.json()) as T
}

/** Three Eldrazi Spawns made as one, which share a tile, able to attack. */
const THREE_SPAWNS = `
  const there = new Set(Object.keys(game.state.objects))
  game.debugApplyEffect('alice', { kind: 'create-token', token: 'Eldrazi Spawn Token', count: 3 })
  for (const o of Object.values(game.state.objects)) if (!there.has(o.id)) o.summoningSick = false
  return 0`

/** `room` at alice's declare attackers step, with `mine` her whole board, made
 * larger by `also`, and a Propaganda on bob's. */
async function toAttackers(page: Page, request: APIRequestContext, room: string, mine: readonly string[], also?: string): Promise<void> {
  await control(request, { op: 'reset', room })
  await control(request, { op: 'move', room, names: ['Forest', 'Island', 'Llanowar Elves'], player: 'alice', to: 'exile' })
  await control(request, { op: 'spawn', room, player: 'alice', cards: mine })
  if (also !== undefined) await control(request, { op: 'eval', room, js: also })
  await control(request, { op: 'spawn', room, player: 'bob', cards: ['Propaganda'] })
  await page.goto(`/?room=${room}`)
  // Passing until it comes: the page passes by itself where she has nothing to do.
  const pass = page.getByRole('button', { name: 'Pass (space)' })
  await expect(async () => {
    if (await pass.isVisible()) await pass.click({ timeout: 1_000 })
    await expect(page.locator('.decision-banner')).toContainText('Declare attackers', { timeout: 1_500 })
  }).toPass(paced)
}

/** Alice's tile by name: its button, which takes no click while a frame plays. */
const tile = (page: Page, name: string) => page.locator('.quadrant-cell.self button.mini-tile', { hasText: name }).first()
const attacking = (request: APIRequestContext, room: string): Promise<string[]> =>
  control(request, { op: 'eval', room, js: `return Object.values(game.state.objects).filter((o) => o.attacking).map((o) => o.cardName)` })

test('LANDS: a creature that could attack is given up for what the attack costs', async ({ page, request }) => {
  await toAttackers(page, request, 'LANDS', ['Hill Giant', 'Blood Pet'], THREE_SPAWNS)
  const banner = page.locator('.decision-banner')
  await tile(page, 'Hill Giant').click()
  await expect(banner).toContainText('1 attacking')
  await expect(banner).toContainText('more than you can surely pay')

  // One creature: its attack heads the menu, and does what the click did.
  await tile(page, 'Blood Pet').click()
  const menu = page.getByRole('menu', { name: 'Blood Pet abilities' })
  await expect(menu.getByRole('menuitem')).toHaveCount(2)
  await menu.getByRole('menuitem', { name: 'Attack with it' }).click()
  await expect(banner).toContainText('2 attacking')
  await tile(page, 'Blood Pet').click()
  await menu.getByRole('menuitem', { name: "Don't attack with it" }).click()
  await expect(banner).toContainText('1 attacking')
  await tile(page, 'Blood Pet').click()
  await menu.getByRole('menuitem', { name: /^Sacrifice/ }).click()
  await expect(tile(page, 'Blood Pet')).toHaveCount(0, paced)

  // Three that share a tile: how many attack, and the mana under it.
  await tile(page, 'Eldrazi Spawn Token').click()
  await page.getByRole('menu', { name: 'How many attack each defender' }).getByRole('menuitem', { name: /^Sacrifice/ }).click()
  await expect(banner).not.toContainText('more than you can surely pay', paced)

  // The attack being built was kept, and is paid for.
  await page.getByRole('button', { name: 'Attack with 1' }).click()
  await expect.poll(() => attacking(request, 'LANDS'), paced).toEqual(['Hill Giant'])
})

test('LAND4: a creature that only taps for mana attacks with a click', async ({ page, request }) => {
  await toAttackers(page, request, 'LAND4', ['Hill Giant', 'Birds of Paradise', 'Skirk Prospector'])
  await tile(page, 'Birds of Paradise').click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.locator('.decision-banner')).toContainText('1 selected')
  // With several to attack, the menu's row waits for one as the click does.
  await tile(page, 'Skirk Prospector').click()
  await page.getByRole('menuitem', { name: 'Attack with it' }).click()
  await expect(page.locator('.decision-banner')).toContainText('2 selected')
})
