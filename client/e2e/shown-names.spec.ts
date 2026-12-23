import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

// What a thing is called is one answer wherever the page names it, and it's
// what its tile says: a Clone copying Zurgo Helmsmasher read "Zurgo
// Helmsmasher" on the board and "Clone" in its own menu and in "must attack",
// and a blocker's badge named the attacker off the game's newest state, where
// a token that has just died is gone: "🛡 obj-412" while its death played (the
// read of the code, 2026-12-23). The History alone keeps the card's true name.
//
// With E2E_SHOTS_DIR set, each board is saved as screenshots at three sizes.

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

const spawn = (request: APIRequestContext, room: string, player: string, cards: readonly string[], zone = 'battlefield') =>
  control<string[]>(request, { op: 'spawn', room, player, cards, zone })

async function openRoom(page: Page, room: string): Promise<void> {
  await page.goto(`/?room=${room}`)
  await expect(page.getByText(`room ${room}`)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pass (space)' })).toBeEnabled(paced)
}

test('LAND4: a copy goes by the name on its tile in its menu and in the attack bar, and by its own in the History', async ({ page, request }) => {
  const room = 'LAND4'
  await control(request, { op: 'reset', room })
  await spawn(request, room, 'alice', ['Island', 'Island', 'Island', 'Island'])
  const [zurgo] = await spawn(request, room, 'bob', ['Zurgo Helmsmasher'])
  const [clone] = await spawn(request, room, 'alice', ['Clone'], 'hand')
  await openRoom(page, room)
  await page.locator(`.hand-card[data-obj-id="${clone}"] .card-tile`).dispatchEvent('click')
  // As it resolves it asks what it copies.
  await expect(async () => {
    const target = page.locator(`.board [data-obj-id="${zurgo}"] .mini-tile.highlight`)
    if (!(await target.isVisible())) await page.getByRole('button', { name: 'Pass (space)' }).click({ timeout: 1000 })
    await target.click({ timeout: 1500 })
  }).toPass(paced)
  const tile = page.locator(`.board [data-obj-id="${clone}"] .mini-tile`)
  await expect(tile.locator('.mt-banner-text')).toHaveText('Zurgo Helmsmasher', paced)
  await expect(page.getByRole('button', { name: 'Pass (space)' })).toBeEnabled(paced)

  // Its own menu (a right-click).
  await page.locator(`.board [data-obj-id="${clone}"]`).click({ button: 'right' })
  await expect(page.getByRole('menu')).toHaveAttribute('aria-label', 'Zurgo Helmsmasher settings')
  await page.keyboard.press('Escape')

  // It has haste, and attacks each combat if able.
  await expect(async () => {
    if (await page.getByText(/Declare attackers/).isVisible()) return
    await page.getByRole('button', { name: 'Pass (space)' }).click({ timeout: 1000 })
    await expect(page.getByText(/Declare attackers/)).toBeVisible({ timeout: 1500 })
  }).toPass(paced)
  await expect(page.locator('.decision-banner')).toContainText('Zurgo Helmsmasher must attack')
  await shots(page, `${room}-clone-must-attack`)

  await page.getByRole('button', { name: 'History', exact: true }).click()
  await expect(page.locator('.event-log li', { hasText: 'Clone' }).first()).toBeVisible()
})

test("TWOAA: a blocker keeps its attacker's name while a token it killed is dying", async ({ page, request }) => {
  const room = 'TWOAA'
  await control(request, { op: 'reset', room })
  // Bob's bot blocks a Colossal Dreadmaw with both his Grizzly Bears: a token
  // here, hurt enough for the two to kill it, so it leaves the game at once.
  const [dreadmaw] = await control<string[]>(request, {
    op: 'eval',
    room,
    js: `const id = Object.keys(game.state.objects).find((i) => game.state.objects[i].cardName === 'Colossal Dreadmaw' && game.state.objects[i].zone === 'battlefield');
      game.state.objects[id].isToken = true; game.state.objects[id].damageMarked = 3; return [id]`,
  })
  await openRoom(page, room)
  // Every badge the board draws, from now on.
  await page.evaluate(() => {
    const seen = ((window as Window & { badges?: Set<string> }).badges = new Set<string>())
    const read = (): void => document.querySelectorAll('.board .mt-badge').forEach((b) => seen.add(b.textContent ?? ''))
    new MutationObserver(read).observe(document.body, { childList: true, subtree: true, characterData: true })
  })
  const badges = () => page.evaluate(() => [...((window as Window & { badges?: Set<string> }).badges ?? [])])

  await expect(async () => {
    if (await page.getByText(/Declare attackers/).isVisible()) return
    await page.getByRole('button', { name: 'Pass (space)' }).click({ timeout: 1000 })
    await expect(page.getByText(/Declare attackers/)).toBeVisible({ timeout: 1500 })
  }).toPass(paced)
  await page.locator(`.board [data-obj-id="${dreadmaw}"] .mini-tile`).click()
  await page.locator('.controls').getByRole('button', { name: /^Attack with/ }).click()
  // Through the blocks and the damage, as split by default.
  const there = async (): Promise<string> =>
    (await control<{ zone: string }[]>(request, { op: 'objects', room, ids: [dreadmaw] }).catch(() => []))[0]?.zone ?? 'gone'
  await expect(async () => {
    const next = page.locator('.controls, .priority-actions').getByRole('button', { name: /^(Confirm|Deal damage|Assign|Pass \(space\))/ })
    if ((await there()) === 'battlefield' && (await next.first().isEnabled({ timeout: 500 }))) await next.first().click({ timeout: 1000 })
    expect(await there()).not.toBe('battlefield')
  }).toPass({ timeout: 40_000 })
  // Its death has played out: its tile is off the board.
  await expect(page.locator(`.board [data-obj-id="${dreadmaw}"]`)).toHaveCount(0, paced)
  const blocks = (await badges()).filter((b) => /Dreadmaw|obj-/.test(b))
  expect(blocks.length).toBeGreaterThan(0)
  expect(blocks.filter((b) => b.includes('obj-'))).toEqual([])
})

test('LANDS: a keyword reads as the card prints it', async ({ page, request }) => {
  const room = 'LANDS'
  await control(request, { op: 'reset', room })
  const [heavy, umbra] = await spawn(request, room, 'alice', ['Howlsquad Heavy', 'Bear Umbra'])
  await control(request, { op: 'eval', room, js: `game.state.objects[${JSON.stringify(umbra)}].attachedTo = ${JSON.stringify(heavy)}; return 0` })
  await openRoom(page, room)
  const card = page.locator('.mini-tile-popover .card-tile').first()
  await page.locator(`.board [data-obj-id="${heavy}"] .mini-tile`).hover()
  await expect(card.locator('.ct-kw')).toHaveText('Start your engines!')
  // Said once: the rules text under it starts at the next line.
  await expect(card.locator('.ct-text')).not.toContainText('Start your engines!Start your engines!')
  await expect(card).toContainText(/Start your engines!\s*Other Goblins you control have haste/)
  await shots(page, `${room}-keywords`)
  await page.mouse.move(1, 1)
  const box = await page.locator(`.board [data-obj-id="${umbra}"]`).boundingBox()
  if (box === null) throw new Error('no Bear Umbra on the board')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 3)
  await expect(card.locator('.ct-kw')).toHaveText('Umbra armor')
})
