import { readFileSync } from 'node:fs'

import { expect, test, type APIRequestContext } from '@playwright/test'

// The History popup's log scrolls under a sticky "Log" header. A bug report
// (2026-10-09): once the log filled up, a strip near its top showed the lines
// scrolled past — the header pinned inside the scroll box's padding, 8px
// below its top edge. Lines are cloned in to make it overflow without playing
// a long game; only the layout is under test.

const CONTROL = `http://127.0.0.1:${process.env.E2E_CONTROL_PORT ?? 4099}`

async function control(request: APIRequestContext, body: object): Promise<void> {
  const response = await request.post(CONTROL, { data: body })
  expect(response.ok()).toBe(true)
}

test('a scrolled log shows nothing above its sticky header', async ({ page, request }) => {
  await control(request, { op: 'reset', room: 'TWOAA' })
  await page.goto('/?room=TWOAA')
  await page.getByRole('button', { name: 'History', exact: true }).click()
  const box = page.locator('.event-log')
  await expect(box.locator('li').first()).toBeVisible()

  const measured = await box.evaluate((el) => {
    const ul = el.querySelector('ul')
    if (ul === null) return null
    const lines = [...ul.children]
    while (el.scrollHeight <= el.clientHeight * 2) for (const li of lines) ul.appendChild(li.cloneNode(true))
    el.scrollTop = el.scrollHeight / 2
    const inner = el.getBoundingClientRect().top + el.clientTop
    const head = el.querySelector('.event-log-head')?.getBoundingClientRect().top ?? NaN
    // What is drawn just inside the box's top edge.
    const at = document.elementFromPoint(el.getBoundingClientRect().left + 60, inner + 3)
    return { gap: Math.round(head - inner), drawn: at?.closest('.event-log-head') ? 'header' : at?.closest('li') ? 'line' : 'other' }
  })
  expect(measured).toEqual({ gap: 0, drawn: 'header' })
})

// Frames carry only the events the socket hasn't had (`state.eventsFrom`),
// and the client puts the log back together (`net/eventLog.ts`): the History
// must still list the whole game — built from slices across many frames, and
// sent whole again after a reload.
test('the History lists the whole game after many frames, and again after a reload', async ({ page, request }) => {
  await control(request, { op: 'reset', room: 'CASTN' })
  const slices: number[] = []
  page.on('websocket', (ws) =>
    ws.on('framereceived', ({ payload }) => {
      const message = JSON.parse(String(payload)) as { type: string; eventsFrom?: number }
      if (message.type === 'state') slices.push(message.eventsFrom ?? -1)
    }),
  )
  await page.goto('/?room=CASTN')
  const pass = page.getByRole('button', { name: 'Pass (space)' })
  await expect(pass).toBeEnabled({ timeout: 20_000 })
  /** The History's lines, each led by its event's number. */
  const history = async (): Promise<string[]> => {
    await page.getByRole('button', { name: 'History', exact: true }).click()
    const lines = page.locator('.event-log li')
    await expect(lines.first()).toBeVisible()
    const text = await lines.allTextContents()
    await page.keyboard.press('Escape')
    await expect(page.locator('.event-log')).toHaveCount(0)
    return text
  }
  const numbers = (lines: readonly string[]): string[] => lines.map((line) => /^\d+/.exec(line)?.[0] ?? line)
  const before = await history()

  // Divination, cast and resolved: a run of frames, each a slice of the log.
  const hand = page.locator('.hand-cards .hand-card')
  const held = await hand.count()
  await page.locator('.hand-cards .hand-card .card-tile', { hasText: 'Divination' }).first().dispatchEvent('click')
  // Once the cast has landed (the card has left the hand): Pass is enabled
  // before it too, and a pass sent ahead of the cast's answer is dropped.
  await expect(hand).toHaveCount(held - 1, { timeout: 20_000 })
  await expect(pass).toBeEnabled({ timeout: 20_000 })
  await pass.click()
  await expect(hand).toHaveCount(held + 1, { timeout: 20_000 })
  await expect(pass).toBeEnabled({ timeout: 20_000 })
  expect(slices[0]).toBe(0)
  expect(slices.filter((from) => from > 0).length).toBeGreaterThanOrEqual(2)

  const after = await history()
  expect(after.length).toBeGreaterThan(before.length)
  // Everything from before is still there, in order, the new lines after it.
  expect(numbers(after).slice(0, before.length)).toEqual(numbers(before))
  expect(after.some((line) => line.includes('Divination'))).toBe(true)

  // A reload: a new socket, sent the whole log at once.
  slices.length = 0
  await page.reload()
  await expect(pass).toBeEnabled({ timeout: 20_000 })
  expect(slices[0]).toBe(0)
  expect(await history()).toEqual(after)
})

// The panel stays open beside the game, and a line already drawn isn't drawn
// again as frames arrive (`LogLine`): a click on its card must still look for
// the card on the board of now, not of when the line was written.
test('a line written frames ago points at where its card is now', async ({ page, request }) => {
  await control(request, { op: 'reset', room: 'CASTN' })
  await page.goto('/?room=CASTN')
  const pass = page.getByRole('button', { name: 'Pass (space)' })
  await expect(pass).toBeEnabled({ timeout: 20_000 })
  await page.getByRole('button', { name: 'History', exact: true }).click()
  await page.locator('.hand-cards .hand-card .card-tile', { hasText: 'Divination' }).first().dispatchEvent('click')
  const cast = page.locator('.event-log .ev-spell-cast .ev-card', { hasText: 'Divination' })
  await expect(cast).toHaveCount(1, { timeout: 20_000 })
  await expect(page.locator('.stack-entry')).toHaveCount(1)
  // The name shows its card, and a click on it opens nothing: it's in view.
  await cast.hover()
  await expect(page.locator('.mini-tile-popover.over-history .ct-name')).toContainText('Divination')
  await cast.click()
  await page.waitForTimeout(300)
  const inViewer = page.locator('[data-zone-card] .ct-name', { hasText: 'Divination' })
  await expect(inViewer).toHaveCount(0)

  await expect(pass).toBeEnabled({ timeout: 20_000 })
  await pass.click()
  await expect(page.locator('.event-log .ev-spell-resolved')).toHaveCount(1, { timeout: 20_000 })
  await expect(page.locator('.stack-entry')).toHaveCount(0)
  await cast.click()
  // In the graveyard by now, whose viewer it opens.
  await expect(inViewer).toHaveCount(1)
})

// A bug report (2026-11-17): "the History tab's Export log button is
// missing". A log left the page only by selecting the Detailed view and
// pasting it, each line's number on a line of its own. The button saves every
// event as a text file, whichever view is showing (`ui/logExport.ts`).
for (const room of ['TWOAA', 'FOURP']) {
  test(`Export log saves every line of the History as a text file (${room})`, async ({ page, request }) => {
    await control(request, { op: 'reset', room })
    await page.goto(`/?room=${room}`)
    await page.getByRole('button', { name: 'History', exact: true }).click()
    const box = page.locator('.event-log')
    await expect(box.locator('li').first()).toBeVisible()
    // The panel opens concise; the file is the whole log all the same.
    const concise = await box.locator('li').count()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      box.getByRole('button', { name: 'Export log' }).click(),
    ])
    expect(download.suggestedFilename()).toMatch(new RegExp(`^gamelog-${room}-\\d+\\.txt$`))
    // The log's lines, then the game's replay (`src/replay/`) after a marker.
    const [log, replay] = readFileSync(await download.path(), 'utf8').split('\n=== Deck Blitz replay')
    expect(replay).toBeDefined()
    const lines = log!.split('\n')
    expect(lines.pop()).toBe('')
    expect(lines.length).toBeGreaterThan(concise)
    expect(lines[0]).toMatch(/^0\t.+ vs .+ · .+ first · seed \d+$/)
    // Each line is the Detailed view's: its number, a tab, its sentence.
    await box.getByLabel('Detailed').check()
    const detailed = await box.locator('li').allTextContents()
    expect(detailed.slice(0, lines.length)).toEqual(lines.map((line) => line.replace('\t', '')))
    // The button is inside the panel at this size, beside the switch.
    const inside = await box.getByRole('button', { name: 'Export log' }).evaluate((button) => {
      const panel = button.closest('.history-box')?.getBoundingClientRect()
      const at = button.getBoundingClientRect()
      return panel !== undefined && at.left >= panel.left && at.right <= panel.right && at.width > 0
    })
    expect(inside).toBe(true)
  })
}
