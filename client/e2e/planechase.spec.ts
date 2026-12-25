import { expect, test, type Page } from '@playwright/test'

// Planechase on the board (rule 901): the plane the table is on at the bottom
// left, its card on hover, the planar die rolled from its button, and the
// table arriving on the next plane. Each test plays one of the manual checks'
// boards, whose planar die is set to show what the test is about.

const paced = { timeout: 30_000 }

/** Opens a manual check's board, playing, with the builder's drawer put away. */
async function openCheck(page: Page, title: string): Promise<void> {
  await page.goto(`/?check=${encodeURIComponent(title)}`)
  const panel = page.locator('.builder-panel')
  await expect(panel.locator('.bp-check-title')).toContainText(title, paced)
  await expect(panel.locator('.bp-mode')).toHaveText('Playing', paced)
  await panel.getByTitle('Hide the builder').click()
}

const dieButton = (page: Page) => page.locator('.plane-dock').getByRole('button', { name: /Roll the planar die/ })

/** Let the die's planeswalking ability resolve, once it's on the stack: the
 * pass button is there before the roll is, and a pass sent on the board from
 * before it is dropped as out of date. */
async function resolveRoll(page: Page): Promise<void> {
  await expect(page.locator('.stack-entry').filter({ hasText: 'Planar Die' }).first()).toBeVisible(paced)
  await page.getByRole('button', { name: /^(Resolve|Pass)/ }).first().click(paced)
}

for (const size of [
  { width: 1366, height: 768 },
  { width: 2560, height: 1440 },
]) {
  test(`${size.width}x${size.height}: the plane shows its card, and chaos sets off its ability`, async ({ page }) => {
    await page.setViewportSize(size)
    await openCheck(page, 'The planar die: chaos sets off the plane you are on')
    const plane = page.locator('.plane-dock .plane-tile')
    await expect(plane).toHaveCount(1)
    await expect(plane).toContainText('Akoum')

    // Its card: the whole text, wholly on screen.
    await plane.hover()
    const card = page.locator('.plane-popover.placed')
    await expect(card).toContainText('Whenever chaos ensues')
    await expect(card).toContainText('Planar deck: 2')
    const box = await card.boundingBox()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.y).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(size.width)
    expect(box!.y + box!.height).toBeLessThanOrEqual(size.height)
    await page.mouse.move(size.width / 2, 5)
    await expect(card).toHaveCount(0)

    // The first roll each turn is free; the next costs {1}. Akoum's ability
    // asks for its target.
    await expect(dieButton(page)).toHaveAccessibleName('Roll the planar die: {0}')
    await dieButton(page).click()
    await expect(dieButton(page)).toHaveAccessibleName('Roll the planar die: {1}', paced)
    await expect(page.locator('.decision-banner, .priority-actions').filter({ hasText: 'Akoum' }).first()).toBeVisible(paced)
  })
}

test('the Planeswalker symbol brings the next plane', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await openCheck(page, 'The planar die: the Planeswalker symbol brings a new plane')
  await expect(page.locator('.plane-dock .plane-tile')).toContainText('Akoum')
  await dieButton(page).click()
  // The planeswalking ability uses the stack (rule 901.8).
  await expect(page.locator('.plane-dock .plane-tile')).toContainText('Akoum')
  await resolveRoll(page)
  await expect(page.locator('.plane-dock .plane-tile')).toContainText('Gavony', paced)
})

test("Susan Foreman's look shows both planes, and a click sends one to the bottom", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await openCheck(page, 'Susan Foreman: choose between the next two planes')
  await dieButton(page).click()
  await resolveRoll(page)
  const look = page.locator('.planar-look')
  await expect(look.locator('.plane-card')).toHaveCount(2, paced)
  await expect(look).toContainText('Gavony')
  await expect(look).toContainText('Krosa')
  // Out of the way and back, as any popup that asks.
  await look.getByRole('button', { name: 'View board' }).click()
  await expect(look).toHaveCount(0)
  await page.getByRole('button', { name: 'Show cards' }).click()
  await look.locator('.planar-look-card', { hasText: 'Gavony' }).click()
  await expect(page.locator('.plane-dock .plane-tile')).toContainText('Krosa', paced)
})
