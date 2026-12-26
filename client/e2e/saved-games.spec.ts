import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

// A game against bots saved from the Game menu and played on later
// (`src/local/savedGames.ts`, `src/lobby/SavedGames.tsx`): from the home
// page's list, and from a downloaded file.

const SHOTS = process.env.SAVED_GAMES_SHOTS

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS === undefined) return
  for (const [width, height] of [[1366, 768], [1920, 1080], [2560, 1440], [390, 844]] as const) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${SHOTS}/${name}-${width}.png` })
  }
  await page.setViewportSize({ width: 1366, height: 768 })
}

const keep = (page: Page) => page.getByRole('button', { name: /^Keep/ })
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Saved games' })
/** The cards in hand, by their ids in the game. */
const hand = (page: Page): Promise<string[]> =>
  page.locator('.hand-card[data-obj-id]').evaluateAll((cards) => cards.map((c) => c.getAttribute('data-obj-id') ?? '').sort())

test('a game against bots is saved, left, and played on from the list and from a file', async ({ page }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/?local=1')
  await shot(page, 'home')
  await page.getByRole('button', { name: 'Saved games', exact: true }).click()
  await expect(dialog(page)).toContainText('None yet')
  await shot(page, 'empty')
  await page.keyboard.press('Escape')

  // A table of our own: a seat, a bot, no deck picked.
  await page.getByRole('button', { name: 'Create a game' }).click()
  await page.getByRole('button', { name: /Fill.*bots/ }).first().click()
  await page.getByRole('button', { name: /^Ready/ }).first().click({ timeout: 5_000 }).catch(() => {})
  await page.getByRole('button', { name: /Start game/ }).click()
  await expect(keep(page)).toBeVisible({ timeout: 90_000 })
  await keep(page).click()
  await expect(keep(page)).toBeHidden()
  const room = new URL(page.url()).searchParams.get('room')

  await page.getByRole('button', { name: 'Game', exact: true }).click()
  await page.getByRole('button', { name: 'Save game' }).click()
  await expect(page.getByRole('button', { name: 'Game saved ✓' })).toBeVisible()
  await shot(page, 'menu')
  const held = await hand(page)
  expect(held.length).toBeGreaterThanOrEqual(7)

  await page.goto('/?local=1')
  await page.getByRole('button', { name: 'Saved games (1)' }).click()
  await shot(page, 'list')
  const downloading = page.waitForEvent('download')
  await dialog(page).getByRole('button', { name: 'Download' }).click()
  const file = await (await downloading).path()

  await dialog(page).getByRole('button', { name: 'Play' }).click()
  await expect(page.getByRole('button', { name: 'History' })).toBeVisible({ timeout: 90_000 })
  expect(new URL(page.url()).searchParams.get('room')).not.toBe(room)
  await expect(page.getByRole('button', { name: /^(Pass|Pass turn|Auto-pass)/ }).first()).toBeVisible()
  await expect.poll(async () => (await hand(page)).length).toBeGreaterThanOrEqual(held.length)
  const now = await hand(page)
  expect(held.filter((card) => !now.includes(card))).toEqual([])
  // Saved again, it replaces the one it came from.
  await page.getByRole('button', { name: 'Game', exact: true }).click()
  await page.getByRole('button', { name: 'Save game' }).click()
  await expect(page.getByRole('button', { name: 'Game saved ✓' })).toBeVisible()

  await page.goto('/?local=1')
  await page.getByRole('button', { name: 'Saved games (1)' }).click()
  await dialog(page).getByRole('button', { name: 'Delete…' }).click()
  await dialog(page).getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(dialog(page)).toContainText('None yet')

  // Not a save: said so, and the page stays.
  await dialog(page).locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await expect(dialog(page).getByRole('alert')).toContainText("isn't a saved game", { timeout: 60_000 })
  await shot(page, 'problem')
  await dialog(page).locator('input[type=file]').setInputFiles(file)
  await expect(page.getByRole('button', { name: 'History' })).toBeVisible({ timeout: 90_000 })
  // And a reload finds it, as any game played here.
  const reopened = page.url()
  await page.waitForTimeout(1500)
  await page.reload()
  await expect(page.getByRole('button', { name: 'History' })).toBeVisible({ timeout: 90_000 })
  expect(page.url()).toBe(reopened)
})

test('a long four-player game opens from a file, plays on, and can be restarted', async ({ page }) => {
  test.setTimeout(150_000)
  const save = gunzipSync(readFileSync(new URL('../../server/src/test/fixtures/saves/format-1-four-player.save.gz', import.meta.url)))
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/?local=1')
  await page.getByRole('button', { name: 'Saved games' }).click()
  await dialog(page).locator('input[type=file]').setInputFiles({ name: 'game.json', mimeType: 'application/json', buffer: save })
  await expect(page.getByRole('button', { name: 'History' })).toBeVisible({ timeout: 90_000 })
  await expect(page.locator('[data-player-id]')).toHaveCount(4, { timeout: 20_000 })
  await expect(page.locator('body')).toContainText('R6')
  await shot(page, 'long')
  await page.getByRole('button', { name: 'Game', exact: true }).click()
  await page.getByRole('button', { name: 'Restart game…' }).click()
  await page.getByRole('button', { name: 'Restart', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Keep/ })).toBeVisible({ timeout: 60_000 })
})
