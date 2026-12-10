import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlayerId } from 'engine/client'
import {
  adoptSpareSeat,
  awaySpareSeat,
  clearStoredSeat,
  forgetSpareSeat,
  loadStoredSeat,
  spareSeats,
  storeSeat,
} from './seatStore.ts'

const ALICE = 'alice' as PlayerId
const BOB = 'bob' as PlayerId
const CAROL = 'carol' as PlayerId

/** A `Storage` over a map; `blocked`, one that throws as a browser set to
 * keep no site data does. */
function fakeStorage(blocked = false) {
  const items = new Map<string, string>()
  const guard = (): void => {
    if (blocked) throw new Error('storage is blocked')
  }
  return {
    getItem: (key: string) => {
      guard()
      return items.get(key) ?? null
    },
    setItem: (key: string, value: string) => {
      guard()
      items.set(key, value)
    },
    removeItem: (key: string) => {
      guard()
      items.delete(key)
    },
    items,
  }
}

/** One browser: what every tab shares (`local`), and the tab in front. */
function browser() {
  const local = fakeStorage()
  const openTab = (): void => {
    vi.stubGlobal('window', { sessionStorage: fakeStorage(), localStorage: local })
  }
  openTab()
  return { local, openTab }
}

const seat = (player: PlayerId, claimed: boolean, online: boolean, isBot = false) => ({ player, claimed, online, isBot })

describe('the seat a page holds in a room', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("is the tab's own: a second tab of the same browser has none", () => {
    const { openTab } = browser()
    storeSeat('TAB01', ALICE, 'token-a')
    expect(loadStoredSeat('TAB01')).toEqual({ seat: ALICE, clientToken: 'token-a' })
    expect(loadStoredSeat('OTHER')).toBeNull()
    openTab()
    expect(loadStoredSeat('TAB01')).toBeNull()
  })

  it('is kept by the browser too, for a tab that was closed: every seat it held in the room, the last first', () => {
    const { openTab } = browser()
    storeSeat('KEEP1', ALICE, 'token-a')
    openTab()
    expect(spareSeats('KEEP1')).toEqual([{ seat: ALICE, clientToken: 'token-a' }])
    expect(spareSeats('OTHER')).toEqual([])
    // A second player on the same browser, in their own tab: both are kept,
    // since either tab may be the one that closes.
    vi.advanceTimersByTime(1000)
    storeSeat('KEEP1', BOB, 'token-b')
    expect(spareSeats('KEEP1')).toEqual([
      { seat: BOB, clientToken: 'token-b' },
      { seat: ALICE, clientToken: 'token-a' },
    ])
  })

  it('keeps one token to a seat and one seat to a token', () => {
    browser()
    storeSeat('ONE01', ALICE, 'token-a')
    storeSeat('ONE01', BOB, 'token-b')
    // The same token given another seat (a waiting room let the first go
    // while its page was away): the old seat isn't that token's any more.
    storeSeat('ONE01', CAROL, 'token-a')
    expect(spareSeats('ONE01')).toEqual([
      { seat: CAROL, clientToken: 'token-a' },
      { seat: BOB, clientToken: 'token-b' },
    ])
    // A seat taken under a new token: the old token doesn't hold it.
    storeSeat('ONE01', BOB, 'token-c')
    expect(spareSeats('ONE01')).toEqual([
      { seat: BOB, clientToken: 'token-c' },
      { seat: CAROL, clientToken: 'token-a' },
    ])
  })

  it('goes to a new tab only where nobody is in it', () => {
    const { openTab } = browser()
    storeSeat('AWAY1', ALICE, 'token-a')
    openTab()
    // Claimed, nobody connected: the tab that held it is gone.
    expect(awaySpareSeat('AWAY1', [seat(ALICE, true, false), seat(BOB, true, true)])).toEqual({
      seat: ALICE,
      clientToken: 'token-a',
    })
    // A stand-in bot playing it while its player is away changes nothing.
    expect(awaySpareSeat('AWAY1', [seat(ALICE, true, false, true)])).not.toBeNull()
    // Someone is in it (the first tab is still open): a second tab is a second player.
    expect(awaySpareSeat('AWAY1', [seat(ALICE, true, true)])).toBeNull()
    // Nobody's seat any more, or not a seat of this game.
    expect(awaySpareSeat('AWAY1', [seat(ALICE, false, false)])).toBeNull()
    expect(awaySpareSeat('AWAY1', [seat(BOB, true, false)])).toBeNull()
    expect(awaySpareSeat('OTHER', [seat(ALICE, true, false)])).toBeNull()
  })

  it('goes by which tab closed, when the browser held two seats in the room', () => {
    const { openTab } = browser()
    storeSeat('TWO01', ALICE, 'token-a')
    openTab()
    vi.advanceTimersByTime(1000)
    storeSeat('TWO01', BOB, 'token-b')
    // Alice's tab closed, Bob's (the one that sat down last) still open.
    openTab()
    expect(awaySpareSeat('TWO01', [seat(ALICE, true, false), seat(BOB, true, true)])).toEqual({
      seat: ALICE,
      clientToken: 'token-a',
    })
    // Both closed: the one held last, and the other for the tab after it.
    expect(awaySpareSeat('TWO01', [seat(ALICE, true, false), seat(BOB, true, false)])?.seat).toBe(BOB)
    // Both still open: a third tab is a third player.
    expect(awaySpareSeat('TWO01', [seat(ALICE, true, true), seat(BOB, true, true)])).toBeNull()
  })

  it("becomes the tab's own when a table seats the tab by it", () => {
    const { openTab } = browser()
    storeSeat('TABLE', ALICE, 'token-a')
    openTab()
    storeSeat('TABLE', BOB, 'token-b')
    openTab()
    expect(loadStoredSeat('TABLE')).toBeNull()
    // The table gave this tab Alice's seat: the token kept for that seat.
    expect(adoptSpareSeat('TABLE', ALICE)).toBe('token-a')
    expect(loadStoredSeat('TABLE')).toEqual({ seat: ALICE, clientToken: 'token-a' })
    // A seat the browser keeps nothing for is nobody's to adopt.
    expect(adoptSpareSeat('TABLE', CAROL)).toBeNull()
    expect(adoptSpareSeat('OTHER', ALICE)).toBeNull()
    expect(loadStoredSeat('TABLE')).toEqual({ seat: ALICE, clientToken: 'token-a' })
  })

  it("is dropped from the browser by its own tab, and not for another tab's token", () => {
    browser()
    storeSeat('DROP1', ALICE, 'token-a')
    storeSeat('DROP1', BOB, 'token-b')
    forgetSpareSeat('DROP1', 'token-x')
    expect(spareSeats('DROP1')).toHaveLength(2)
    forgetSpareSeat('DROP1', 'token-a')
    expect(spareSeats('DROP1')).toEqual([{ seat: BOB, clientToken: 'token-b' }])
    forgetSpareSeat('DROP1', 'token-b')
    expect(spareSeats('DROP1')).toEqual([])
    // The tab's own is a separate thing, cleared by itself.
    expect(loadStoredSeat('DROP1')).not.toBeNull()
    clearStoredSeat('DROP1')
    expect(loadStoredSeat('DROP1')).toBeNull()
  })

  it('is kept by the browser for a day, for the twenty rooms played last, four seats a room', () => {
    browser()
    storeSeat('OLD01', ALICE, 'token-old')
    vi.advanceTimersByTime(23 * 60 * 60 * 1000)
    expect(spareSeats('OLD01')).toHaveLength(1)
    // A second seat there an hour before the first runs out: each has its own day.
    storeSeat('OLD01', BOB, 'token-young')
    vi.advanceTimersByTime(2 * 60 * 60 * 1000)
    expect(spareSeats('OLD01')).toEqual([{ seat: BOB, clientToken: 'token-young' }])
    for (let i = 0; i < 25; i += 1) {
      vi.advanceTimersByTime(1000)
      storeSeat(`ROOM${i}`, ALICE, `token-${i}`)
    }
    expect(spareSeats('ROOM24')).toEqual([{ seat: ALICE, clientToken: 'token-24' }])
    expect(spareSeats('ROOM5')).toHaveLength(1)
    expect(spareSeats('ROOM4')).toEqual([])
    expect(spareSeats('OLD01')).toEqual([])
    for (let i = 0; i < 6; i += 1) {
      vi.advanceTimersByTime(1000)
      storeSeat('FOUR1', `player-${i}` as PlayerId, `seat-token-${i}`)
    }
    expect(spareSeats('FOUR1').map((s) => s.clientToken)).toEqual([
      'seat-token-5',
      'seat-token-4',
      'seat-token-3',
      'seat-token-2',
    ])
  })

  it('reads nothing into what another version or a hand edit left in storage', () => {
    const { local } = browser()
    local.items.set('mtg-engine:seats', 'not json')
    expect(spareSeats('BAD01')).toEqual([])
    local.items.set('mtg-engine:seats', JSON.stringify(['BAD01']))
    expect(spareSeats('BAD01')).toEqual([])
    // One seat where a list belongs, and a list with one entry that isn't a seat.
    local.items.set(
      'mtg-engine:seats',
      JSON.stringify({
        BAD01: { seat: ALICE, clientToken: 'token-a', at: Date.now() },
        BAD02: [{ seat: 7, clientToken: null, at: 'now' }, null, { seat: BOB, clientToken: 'token-b', at: Date.now() }],
      }),
    )
    expect(spareSeats('BAD01')).toEqual([])
    expect(awaySpareSeat('BAD01', [seat(ALICE, true, false)])).toBeNull()
    expect(spareSeats('BAD02')).toEqual([{ seat: BOB, clientToken: 'token-b' }])
    // And writes over it without complaint.
    storeSeat('BAD01', ALICE, 'token-a')
    expect(spareSeats('BAD01')).toEqual([{ seat: ALICE, clientToken: 'token-a' }])
    expect(spareSeats('BAD02')).toEqual([{ seat: BOB, clientToken: 'token-b' }])
  })

  it("lasts as long as the page where storage can't be written", () => {
    vi.stubGlobal('window', { sessionStorage: fakeStorage(true), localStorage: fakeStorage(true) })
    expect(() => storeSeat('BLOCK', ALICE, 'token-a')).not.toThrow()
    // Enough for the page's own reconnects.
    expect(loadStoredSeat('BLOCK')).toEqual({ seat: ALICE, clientToken: 'token-a' })
    expect(spareSeats('BLOCK')).toEqual([])
    expect(() => forgetSpareSeat('BLOCK', 'token-a')).not.toThrow()
    expect(adoptSpareSeat('BLOCK', ALICE)).toBeNull()
    clearStoredSeat('BLOCK')
    expect(loadStoredSeat('BLOCK')).toBeNull()
  })
})
