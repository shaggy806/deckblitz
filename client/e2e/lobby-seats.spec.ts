import { expect, test } from '@playwright/test'
import type { APIRequestContext, Browser, BrowserContext, Page } from '@playwright/test'

// A seat through the things players do by accident (2026-12-10, from trying
// to break the lobby): a connection that drops in the waiting room, a tab
// closed mid-game and the room's link opened again, the same seat opened in
// two tabs, a double click on "Create a game", a watcher who wants to sit
// down after all. Each of these left a player without their seat, or the
// table with a seat nobody was in. And the one way a seat changes hands: a
// player back on another device takes over the seat nobody is connected to.

/** dev-rooms' loopback command port (`E2E_CONTROL_PORT`, playwright.config.ts). */
const CONTROL = `http://127.0.0.1:${process.env.E2E_CONTROL_PORT ?? 4099}`

interface SeatStatus {
  readonly claimed: boolean
  readonly online: boolean
  readonly isBot: boolean
}

interface Status {
  readonly rooms: readonly { readonly id: string; readonly stage: string; readonly seats: readonly SeatStatus[] }[]
  readonly tables?: readonly { readonly id: string; readonly connected: number }[]
}

/** The server's own account of what it holds (`RoomHost.status`). */
async function status(request: APIRequestContext): Promise<Status> {
  const response = await request.post(CONTROL, { data: { op: 'status' } })
  expect(response.ok()).toBe(true)
  return (await response.json()) as Status
}

/** The seats people hold in `room` as the server has them: how many, and how
 * many of those have a device connected. A table (a game on its players'
 * devices) has no seats on the server to count, only connections. */
async function people(request: APIRequestContext, room: string): Promise<{ seated: number | null; connected: number }> {
  const all = await status(request)
  const table = all.tables?.find((t) => t.id === room)
  if (table !== undefined) return { seated: null, connected: table.connected }
  const seats = (all.rooms.find((r) => r.id === room)?.seats ?? []).filter((s) => s.claimed && !s.isBot)
  return { seated: seats.length, connected: seats.filter((s) => s.online).length }
}

const roomOf = async (page: Page): Promise<string> => {
  const room = await page.evaluate(() => new URL(window.location.href).searchParams.get('room'))
  if (room === null) throw new Error('no room code')
  return room
}

const paced = { timeout: 45_000 }
const ready = (page: Page) => page.getByRole('button', { name: 'Ready', exact: true })
const keepPrompt = (page: Page) => page.getByText('Keep your opening hand?')
/** What a tab is shown when its seat is taken from another tab by its own token. */
/** The veil over a page whose seat is played elsewhere now (2026-12-11; a
 * sticky toast before, over a board that still took clicks at a table). */
const seatMoved = (page: Page) => page.getByRole('dialog', { name: 'Seat moved' })

/** A page that can hold a copy of a game (`tables.spec.ts`): with it on every
 * page of a lobby, the game is played on the players' own devices. */
const CAPABLE = 'local=1'

/** A page's connection to the room server, the test's to take away. */
interface Link {
  /** While set, the server can't be reached: a connection the page opens is
   * closed at once. */
  down?: boolean
  /** Closes the page's open connections, as a network going away does. */
  drop?: () => void
}

interface Tab {
  readonly page: Page
  readonly errors: string[]
  /** The types of what the page sent the room server. */
  readonly sent: string[]
}

/** A new tab of `context` (one browser: its tabs share what the browser
 * keeps, each has its own session) at `url`. */
async function openIn(context: BrowserContext, url: string, link?: Link): Promise<Tab> {
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const sent: string[] = []
  const typeOf = (payload: string | Buffer): string | null => /"type":"([a-z-]+)"/.exec(String(payload))?.[1] ?? null
  if (link === undefined) {
    page.on('websocket', (ws) => {
      ws.on('framesent', (frame) => {
        const type = typeOf(frame.payload)
        if (type !== null) sent.push(type)
      })
    })
  } else {
    const live = new Set<() => void>()
    link.drop = () => {
      for (const close of [...live]) close()
      live.clear()
    }
    await page.routeWebSocket(/^ws:/, (ws) => {
      // The dev server's own socket (hot reload) is on the page's port, and
      // is left alone: a drop of it reloads the page.
      const rooms = new URL(ws.url()).port !== new URL(page.url()).port
      if (rooms && link.down === true) {
        void ws.close()
        return
      }
      const server = ws.connectToServer()
      if (rooms) {
        live.add(() => {
          void ws.close()
          void server.close()
        })
      }
      ws.onMessage((message) => {
        const type = typeOf(message)
        if (type !== null) sent.push(type)
        server.send(message)
      })
      server.onMessage((message) => ws.send(message))
    })
  }
  await page.goto(url)
  return { page, errors, sent }
}

/** A new browser (its own storage) with one tab at `url`. */
const open = async (browser: Browser, url: string, link?: Link): Promise<Tab> =>
  openIn(await browser.newContext(), url, link)

/** A host in a waiting room of their own making. */
async function hosting(browser: Browser, flags = ''): Promise<{ host: Tab; room: string }> {
  const host = await open(browser, `/?${flags}`)
  await host.page.getByRole('button', { name: 'Create a game' }).click()
  await expect(ready(host.page)).toBeVisible()
  return { host, room: await roomOf(host.page) }
}

test('a guest back from a dropped connection is seated again, and their Ready counts', async ({ browser, request }) => {
  test.setTimeout(120_000)
  const { host, room } = await hosting(browser)
  const link: Link = {}
  const guest = await open(browser, `/?room=${room}`, link)
  await expect(ready(guest.page)).toBeVisible()
  await expect.poll(() => people(request, room), paced).toEqual({ seated: 2, connected: 2 })
  await ready(host.page).click()

  // The guest's network goes. A seat nobody readied is let go, so that a tab
  // opened and closed doesn't hold a chair.
  link.down = true
  link.drop?.()
  await expect(guest.page.locator('.connection-mark')).toBeVisible(paced)
  await expect.poll(() => people(request, room), paced).toEqual({ seated: 1, connected: 1 })

  // Back: seated again without a click. The page used to go on showing
  // itself in a seat the server had given up, and its Ready was refused.
  link.down = false
  await expect(guest.page.locator('.connection-mark')).toHaveCount(0, paced)
  await expect.poll(() => people(request, room), paced).toEqual({ seated: 2, connected: 2 })
  await ready(guest.page).click()
  await expect(host.page.getByRole('button', { name: 'Start game' })).toBeEnabled(paced)
  await expect.poll(() => people(request, room), paced).toEqual({ seated: 2, connected: 2 })
  expect(host.errors).toEqual([])
  expect(guest.errors).toEqual([])
})

for (const where of [
  { name: 'in a game on the server', flags: '' },
  { name: 'at a table', flags: CAPABLE },
]) {
  test(`a tab closed mid-game: the room's link opened again in the same browser is their seat, ${where.name}`, async ({
    browser,
    request,
  }) => {
    test.setTimeout(180_000)
    const { host, room } = await hosting(browser, where.flags)
    const guest = await open(browser, `/?room=${room}&${where.flags}`)
    await expect(ready(guest.page)).toBeVisible()
    await ready(host.page).click()
    await ready(guest.page).click()
    const start = host.page.getByRole('button', { name: 'Start game' })
    await expect(start).toBeEnabled()
    if (where.flags === CAPABLE) {
      // Each page says it can hold a copy once its worker has the card pool
      // in: a start before then is a game on the server.
      await expect.poll(() => [host, guest].every((tab) => tab.sent.includes('table-capable')), paced).toBe(true)
    }
    await start.click()
    for (const tab of [host, guest]) await expect(keepPrompt(tab.page)).toBeVisible(paced)
    const all = await status(request)
    expect(all.tables?.some((t) => t.id === room) ?? false).toBe(where.flags === CAPABLE)
    expect(all.rooms.some((r) => r.id === room)).toBe(where.flags !== CAPABLE)

    // Closed by accident, with their opening hand still to keep.
    const theirBrowser = guest.page.context()
    await guest.page.close()
    await expect.poll(async () => (await people(request, room)).connected, paced).toBe(1)

    // The link again, in a new tab: it has no session of its own, and was
    // shown a full table to watch beside the seat it had just been playing.
    const back = await openIn(theirBrowser, `/?room=${room}&${where.flags}`)
    await expect(keepPrompt(back.page)).toBeVisible(paced)
    await expect(back.page.locator('.hand-card').first()).toBeVisible()
    await expect(back.page.locator('.ts-spectating')).toHaveCount(0)
    await expect.poll(async () => (await people(request, room)).connected, paced).toBe(2)

    // The seat is the new tab's own from here: a reload keeps it.
    await back.page.reload()
    await expect(keepPrompt(back.page)).toBeVisible(paced)
    await expect(back.page.locator('.ts-spectating')).toHaveCount(0)

    // A second tab beside it is not the same player twice: the seat has
    // someone in it, so this one is told the game is under way.
    const beside = await openIn(theirBrowser, `/?room=${room}&${where.flags}`)
    await expect(beside.page.getByText('This game is already under way.')).toBeVisible(paced)
    await expect(keepPrompt(back.page)).toBeVisible()
    await expect(seatMoved(back.page)).toHaveCount(0)
    expect(back.errors).toEqual([])
    expect(beside.errors).toEqual([])
  })
}

for (const where of [
  { name: 'in a game on the server', flags: '' },
  { name: 'at a table', flags: CAPABLE },
]) {
  // A player back on another device (a phone swapped for a PC mid-game, a
  // browser that keeps nothing) has none of the seat's tokens: the seat was
  // held for them, and all they could do was watch. "Take this seat" on a
  // seat nobody is connected to, behind a confirm (the user, 2026-12-10).
  test(`a seat nobody is connected to is taken over from another device, and taken back, ${where.name}`, async ({
    browser,
    request,
  }) => {
    test.setTimeout(240_000)
    const { host, room } = await hosting(browser, where.flags)
    const link: Link = {}
    const guest = await open(browser, `/?room=${room}&${where.flags}`, link)
    await expect(ready(guest.page)).toBeVisible()
    await ready(host.page).click()
    await ready(guest.page).click()
    const start = host.page.getByRole('button', { name: 'Start game' })
    await expect(start).toBeEnabled()
    if (where.flags === CAPABLE) {
      await expect.poll(() => [host, guest].every((tab) => tab.sent.includes('table-capable')), paced).toBe(true)
    }
    // What the waiting room shows of each seat's deck, to find it again on
    // the seats of the game under way: each person's seat as the other's
    // page draws it (a page draws its own from the deck it has picked).
    const seatPanel = (page: Page, seat: number) => page.locator('.seat-board-grid .seat-panel').nth(seat)
    const deckOn = async (page: Page, seat: number) => ({
      name: await seatPanel(page, seat).locator('.seat-deck-name').innerText(),
      commander: await seatPanel(page, seat).locator('.seat-deck-commander').innerText(),
    })
    const decks = [await deckOn(guest.page, 0), await deckOn(host.page, 1)]
    for (const deck of decks) {
      expect(deck.name).not.toBe('No deck')
      expect(deck.commander.trim()).not.toBe('')
      expect(deck.commander).not.toBe('No commander')
    }
    // Each page draws its own readied seat the same way: neither picked a
    // deck, so each plays the starter deck the room gave its seat, and says
    // so (it read "No deck" beside "✓ Ready").
    await expect.poll(() => deckOn(host.page, 0)).toEqual(decks[0])
    await expect.poll(() => deckOn(guest.page, 1)).toEqual(decks[1])
    await start.click()
    for (const tab of [host, guest]) await expect(keepPrompt(tab.page)).toBeVisible(paced)
    expect((await status(request)).tables?.some((t) => t.id === room) ?? false).toBe(where.flags === CAPABLE)

    // Another device with the room's link. Everyone is at their seat, so
    // none is offered: a seat is never taken from a player who is there.
    const other = await open(browser, `/?room=${room}&${where.flags}`)
    await expect(other.page.getByText('This game is already under way.')).toBeVisible(paced)
    // Every seat is drawn with its deck and its commander, as the waiting
    // room drew it: they were blank boxes reading "In the game" (the user,
    // 2026-12-10), a started game no longer saying what its seats brought.
    const drawsDecks = async (page: Page) => {
      for (const [seat, deck] of decks.entries()) {
        await expect(seatPanel(page, seat).locator('.seat-deck-name')).toHaveText(deck.name)
        await expect(seatPanel(page, seat).locator('.seat-deck-commander')).toHaveText(deck.commander)
        await expect(seatPanel(page, seat).locator('.seat-deck-art')).toHaveCSS('background-image', /^url\(/)
        // Nothing of it is still to pick.
        await expect(seatPanel(page, seat).locator('.seat-deck-slot')).toBeDisabled()
      }
      await expect(page.getByText('In the game')).toHaveCount(0)
    }
    await drawsDecks(other.page)
    const away = (page: Page) => page.locator('.seat-panel-tag', { hasText: 'Away' })
    const take = (page: Page) => page.getByRole('button', { name: 'Take this seat', exact: true })
    const asked = (page: Page) => page.getByRole('group', { name: /^Take over .+ seat\?$/ })
    const yes = (page: Page) => asked(page).getByRole('button', { name: 'Take it', exact: true })
    await expect(other.page.locator('.seat-panel-tag', { hasText: 'Playing' })).toHaveCount(2)
    await expect(take(other.page)).toHaveCount(0)

    // The guest's device goes: the seat screen says so with no reload.
    link.down = true
    link.drop?.()
    await expect(take(other.page)).toBeVisible(paced)
    await expect(away(other.page)).toHaveCount(1)
    // Still with its deck: the seat to take is shown for what it is playing.
    await drawsDecks(other.page)

    // A double click only asks: its second click lands where "Take it" now
    // is, and answers nothing.
    const box = await take(other.page).boundingBox()
    if (box === null) throw new Error('no "Take this seat" on screen')
    await take(other.page).dblclick({ position: { x: box.width * 0.75, y: box.height / 2 } })
    await expect(yes(other.page)).toBeVisible()
    await other.page.waitForTimeout(600)
    await expect(yes(other.page)).toBeVisible()
    await expect(other.page.getByText('This game is already under way.')).toBeVisible()
    await asked(other.page).getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(asked(other.page)).toHaveCount(0)

    // Asked again, Cancel holds the focus: Enter backs out.
    await take(other.page).click()
    await expect(asked(other.page).getByRole('button', { name: 'Cancel', exact: true })).toBeFocused()
    // The question, under the deck it is about.
    await expect(seatPanel(other.page, 1).locator('.seat-deck-hint')).toHaveText('Play this seat from here?')
    await expect(seatPanel(other.page, 1).locator('.seat-deck-hint')).toBeVisible()
    await drawsDecks(other.page)
    await other.page.screenshot({ path: test.info().outputPath('take-this-seat-asked.png') })
    await other.page.keyboard.press('Enter')
    await expect(asked(other.page)).toHaveCount(0)

    // The player back while it is asked: the question goes with the offer,
    // and isn't asked again by itself when they are gone once more.
    await take(other.page).click()
    await expect(yes(other.page)).toBeVisible()
    link.down = false
    await expect(away(other.page)).toHaveCount(0, paced)
    await expect(asked(other.page)).toHaveCount(0)
    await expect(take(other.page)).toHaveCount(0)
    await expect(keepPrompt(guest.page)).toBeVisible(paced)
    link.down = true
    link.drop?.()
    await expect(take(other.page)).toBeVisible(paced)
    await expect(asked(other.page)).toHaveCount(0)

    // Taken: this device is the seat's player, its opening hand to keep. A
    // "Take it" straight after the question is a phone's second tap, which
    // may not count as a double-click: it answers nothing (2026-12-11).
    await take(other.page).click()
    await yes(other.page).click()
    await expect(yes(other.page)).toBeVisible()
    await other.page.waitForTimeout(600)
    await yes(other.page).click()
    await expect(keepPrompt(other.page)).toBeVisible(paced)
    await expect(other.page.locator('.hand-card').first()).toBeVisible()
    await expect(other.page.locator('.ts-spectating')).toHaveCount(0)
    await expect.poll(async () => (await people(request, room)).connected, paced).toBe(2)
    // And stays its own: a reload keeps the seat.
    await other.page.reload()
    await expect(keepPrompt(other.page)).toBeVisible(paced)
    await expect(other.page.locator('.ts-spectating')).toHaveCount(0)

    // The device that had it, back with the token it had: told where its
    // seat went, and with no hand to keep. (A game on the server shows it
    // the seat screen; at a table it watches.)
    const elsewhere = (page: Page) => page.getByText(/being played on another device now/)
    link.down = false
    await expect(elsewhere(guest.page)).toBeVisible(paced)
    await expect(keepPrompt(guest.page)).toHaveCount(0)
    if (where.flags === CAPABLE) await expect(guest.page.locator('.ts-spectating')).toBeVisible(paced)
    else await expect(guest.page.getByText('This game is already under way.')).toBeVisible(paced)
    await expect(keepPrompt(other.page)).toBeVisible()
    // Reloaded, it is anyone with the link: the seat screen, every seat
    // taken, and nothing said twice (its token is forgotten, not refused
    // again).
    await guest.page.reload()
    await expect(guest.page.getByText('This game is already under way.')).toBeVisible(paced)
    await expect(guest.page.locator('.seat-panel-tag', { hasText: 'Playing' })).toHaveCount(2, paced)
    await drawsDecks(guest.page)
    await guest.page.waitForTimeout(1000)
    await expect(elsewhere(guest.page)).toHaveCount(0)
    await expect(take(guest.page)).toHaveCount(0)

    // The device that took it goes in its turn: the first may take its seat
    // back the same way.
    await other.page.context().close()
    await expect(take(guest.page)).toBeVisible(paced)
    await take(guest.page).click()
    await guest.page.waitForTimeout(600)
    await yes(guest.page).click()
    await expect(keepPrompt(guest.page)).toBeVisible(paced)
    await expect(guest.page.locator('.ts-spectating')).toHaveCount(0)
    await expect.poll(async () => (await people(request, room)).connected, paced).toBe(2)
    await expect(keepPrompt(host.page)).toBeVisible()
    expect(host.errors).toEqual([])
    expect(guest.errors).toEqual([])
    expect(other.errors).toEqual([])
  })

  // 2026-12-11: "Take this seat" is on the seat screen, which a page that
  // pressed Spectate has left; it had to go to the main menu and open the
  // link again.
  test(`a watcher is shown the way to a seat nobody is connected to, ${where.name}`, async ({ browser }) => {
    test.setTimeout(180_000)
    const { host, room } = await hosting(browser, where.flags)
    const link: Link = {}
    const guest = await open(browser, `/?room=${room}&${where.flags}`, link)
    await expect(ready(guest.page)).toBeVisible()
    await ready(host.page).click()
    await ready(guest.page).click()
    const start = host.page.getByRole('button', { name: 'Start game' })
    await expect(start).toBeEnabled()
    if (where.flags === CAPABLE) {
      await expect.poll(() => [host, guest].every((tab) => tab.sent.includes('table-capable')), paced).toBe(true)
    }
    await start.click()
    for (const tab of [host, guest]) await expect(keepPrompt(tab.page)).toBeVisible(paced)

    const watcher = await open(browser, `/?room=${room}&${where.flags}`)
    await watcher.page.getByRole('button', { name: 'Spectate' }).click(paced)
    await expect(watcher.page.locator('.ts-spectating')).toBeVisible(paced)
    const takeASeat = watcher.page.getByRole('button', { name: 'take a seat' })
    // Everyone at their seat: nothing offered.
    await expect(takeASeat).toHaveCount(0)

    link.down = true
    link.drop?.()
    await expect(takeASeat).toBeVisible(paced)
    await watcher.page.screenshot({ path: test.info().outputPath('watcher-take-a-seat.png') })
    await takeASeat.click()
    // The seat screen, with the seat's own offer.
    await expect(watcher.page.getByRole('button', { name: 'Take this seat', exact: true })).toBeVisible(paced)
    await expect(watcher.page.locator('.ts-spectating')).toHaveCount(0)
    expect(watcher.errors).toEqual([])
  })
}

test('a seat opened in a second tab: the first tab is told and stays put, and a reload takes the seat back', async ({
  browser,
  request,
}) => {
  const { host, room } = await hosting(browser)
  await expect.poll(() => people(request, room), paced).toEqual({ seated: 1, connected: 1 })

  // The tab duplicated: the copy has the first one's session, its seat's
  // token with it.
  const session = await host.page.evaluate(() => Object.fromEntries(Object.entries(window.sessionStorage)))
  const twin = await host.page.context().newPage()
  await twin.addInitScript((items: Record<string, string>) => {
    try {
      for (const [key, value] of Object.entries(items)) window.sessionStorage.setItem(key, value)
    } catch {
      // A blank page on its way to the site has no storage.
    }
  }, session)
  await twin.goto(`/?room=${room}`)
  await expect(ready(twin)).toBeVisible()

  // One player still, in one seat, now played from the copy; the first tab
  // says where its seat went, over everything, until it is answered.
  await expect(seatMoved(host.page)).toBeVisible(paced)
  await expect(seatMoved(host.page)).toContainText('now being played in another tab')
  await host.page.screenshot({ path: test.info().outputPath('seat-moved-veil.png') })
  await expect.poll(() => people(request, room), paced).toEqual({ seated: 1, connected: 1 })
  await expect(seatMoved(twin)).toHaveCount(0)
  // It doesn't take the seat straight back: the two would trade it for as
  // long as both were open.
  await host.page.waitForTimeout(1500)
  await expect(seatMoved(host.page)).toBeVisible()
  await expect(seatMoved(twin)).toHaveCount(0)

  // "Play here" (a reload) is the player saying "here": the seat comes back,
  // and the copy is told in its turn.
  await seatMoved(host.page).getByRole('button', { name: 'Play here' }).click()
  await expect(ready(host.page)).toBeVisible()
  await expect(seatMoved(twin)).toBeVisible(paced)
  await expect.poll(() => people(request, room), paced).toEqual({ seated: 1, connected: 1 })
  expect(host.errors).toEqual([])
})

test('the host frees the seat of a readied guest who has gone, for someone else', async ({ browser, request }) => {
  test.setTimeout(120_000)
  const { host, room } = await hosting(browser)
  const guest = await open(browser, `/?room=${room}`)
  await expect(ready(guest.page)).toBeVisible()
  await ready(guest.page).click()
  await expect.poll(() => people(request, room), paced).toEqual({ seated: 2, connected: 2 })
  // Readied, then gone: the seat is kept for them, and was the host's to keep
  // waiting on (2026-12-10's lobby break-test).
  await guest.page.context().close()
  await expect.poll(() => people(request, room), paced).toEqual({ seated: 2, connected: 1 })
  const free = host.page.getByRole('button', { name: 'Free seat 2' })
  await expect(free).toBeVisible(paced)
  await free.click()
  await expect.poll(() => people(request, room), paced).toEqual({ seated: 1, connected: 1 })
  // Open again: someone new opening the link sits down in it.
  const next = await open(browser, `/?room=${room}`)
  await expect(ready(next.page)).toBeVisible(paced)
  await expect.poll(() => people(request, room), paced).toEqual({ seated: 2, connected: 2 })
  expect(host.errors).toEqual([])
})

test('two quick clicks on Create a game make one room', async ({ browser, request }) => {
  const before = new Set((await status(request)).rooms.map((r) => r.id))
  const host = await open(browser, '/')
  await host.page.getByRole('button', { name: 'Create a game' }).dblclick()
  await expect(ready(host.page)).toBeVisible()
  const room = await roomOf(host.page)
  // A second room would be there by now: the first, left with nobody in it.
  await host.page.waitForTimeout(1000)
  const made = (await status(request)).rooms.map((r) => r.id).filter((id) => !before.has(id))
  expect(made).toEqual([room])
  expect(host.sent.filter((type) => type === 'create-room')).toHaveLength(1)
  expect(host.errors).toEqual([])
})

test('someone watching a full waiting room sits down when there is room again', async ({ browser, request }) => {
  const { host, room } = await hosting(browser)
  // Full at four: the host and three bots.
  await host.page.getByRole('group', { name: 'Fill with bots' }).getByRole('button').first().click()
  const grid = host.page.locator('.seat-board-grid')
  await expect(grid.locator('.seat-panel-tag', { hasText: 'Bot' })).toHaveCount(3)

  const watcher = await open(browser, `/?room=${room}`)
  await expect(watcher.page.getByText('Room is full.')).toBeVisible()
  await watcher.page.getByRole('button', { name: 'Spectate' }).click()
  await expect(watcher.page.getByText(/You're spectating/)).toBeVisible()
  const sit = watcher.page.getByRole('button', { name: /^Take (it|a seat)$/ })
  await expect(sit).toHaveCount(0)

  // The host takes a seat out: three at the table, which seats four. A
  // watcher had no way to sit but reloading the page.
  await host.page.getByRole('button', { name: 'Remove seat 4' }).click()
  await expect(grid.locator('.seat-panel')).toHaveCount(3)
  await expect(watcher.page.getByText('There is room at the table.')).toBeVisible()
  await watcher.page.screenshot({ path: test.info().outputPath('watcher-room-to-sit.png') })
  await sit.click()

  // Seated, and no longer counted as watching.
  await expect(ready(watcher.page)).toBeVisible()
  await expect(watcher.page.getByText(/You're spectating/)).toHaveCount(0)
  await expect(sit).toHaveCount(0)
  await expect(grid.locator('.seat-panel')).toHaveCount(4)
  await expect.poll(() => people(request, room), paced).toEqual({ seated: 2, connected: 2 })
  await ready(host.page).click()
  await ready(watcher.page).click()
  await expect(host.page.getByRole('button', { name: 'Start game' })).toBeEnabled(paced)
  expect(host.errors).toEqual([])
  expect(watcher.errors).toEqual([])
})

test("a watcher's reload goes on watching", async ({ browser }) => {
  const { host, room } = await hosting(browser)
  await host.page.getByRole('group', { name: 'Fill with bots' }).getByRole('button').first().click()
  await expect(host.page.locator('.seat-board-grid .seat-panel-tag', { hasText: 'Bot' })).toHaveCount(3)

  const watcher = await open(browser, `/?room=${room}`)
  await watcher.page.getByRole('button', { name: 'Spectate' }).click()
  await expect(watcher.page.getByText(/You're spectating/)).toBeVisible()
  // Before 2026-12-11 the reload forgot it, and the page came back to the
  // seat screen with Spectate to press again.
  await watcher.page.reload()
  await expect(watcher.page.getByText(/You're spectating/)).toBeVisible(paced)
  await expect(watcher.page.getByRole('button', { name: 'Spectate' })).toHaveCount(0)
  expect(watcher.errors).toEqual([])
})
