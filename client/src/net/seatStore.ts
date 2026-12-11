/**
 * Where a page keeps the token it holds a room's seat by (the server's
 * `claim-seat` / `take-seat`): the tab's own, and the ones the browser keeps
 * beside it for a tab that was closed.
 */

import type { PlayerId } from 'engine/client'

export interface StoredSeat {
  readonly seat: PlayerId
  readonly clientToken: string
}

const storageKey = (roomId: string): string => `mtg-engine:room:${roomId}`

/** A tab's seats where `sessionStorage` can't be written (a browser set to
 * block all site data): held for as long as the page lives, which is as long
 * as a reconnect needs them. Empty wherever storage works. */
const inMemory = new Map<string, StoredSeat>()

// sessionStorage, not localStorage: it's scoped per-tab even on the same
// origin, so two seats claimed from two tabs of the same browser (two
// people on one device, or just testing) don't stomp on each other's stored
// token the way a shared per-room localStorage key would. The cost is that
// closing a tab (not just reloading it) forgets the seat: what the browser
// keeps for that is below (`spareSeats`).
export function loadStoredSeat(roomId: string): StoredSeat | null {
  try {
    const raw = window.sessionStorage.getItem(storageKey(roomId))
    if (raw) return JSON.parse(raw) as StoredSeat
  } catch {
    // Blocked storage: what this page kept itself.
  }
  return inMemory.get(roomId) ?? null
}

export function storeSeat(roomId: string, seat: PlayerId, clientToken: string): void {
  try {
    window.sessionStorage.setItem(storageKey(roomId), JSON.stringify({ seat, clientToken }))
    inMemory.delete(roomId)
  } catch {
    // A private window or blocked storage skips persistence: the seat is
    // kept for this page's own reconnects, and a reload picks one again.
    inMemory.set(roomId, { seat, clientToken })
  }
  rememberSpare(roomId, seat, clientToken)
}

export function clearStoredSeat(roomId: string): void {
  inMemory.delete(roomId)
  try {
    window.sessionStorage.removeItem(storageKey(roomId))
  } catch {
    // ignore — see storeSeat
  }
}

const WATCHING_KEY = 'mtg-engine:watching'

/** The room this tab is watching without a seat (Spectate), kept in the
 * tab's `sessionStorage` so a reload watches again rather than coming back to
 * the seat screen (2026-12-11). Null where none is, or storage is blocked. */
export function loadWatching(): string | null {
  try {
    return window.sessionStorage.getItem(WATCHING_KEY)
  } catch {
    return null
  }
}

export function storeWatching(roomId: string | null): void {
  try {
    if (roomId === null) window.sessionStorage.removeItem(WATCHING_KEY)
    else window.sessionStorage.setItem(WATCHING_KEY, roomId)
  } catch {
    // Blocked storage: the page's own ref still watches again on a reconnect.
  }
}

/**
 * The seats this *browser* held in each room, whichever tabs held them
 * (`localStorage`). A tab closed by accident takes its `sessionStorage` with
 * it, and the room's link opened again is a new tab with no token: it was
 * shown "Room is full" beside its own seat, with no way back to it
 * (2026-12-10). The new tab takes one of these, and only where nobody is
 * connected to that seat, so a second tab opened beside a first is still a
 * second player.
 *
 * A room's seats are kept newest first, one to a seat and one to a token:
 * one browser can hold several (two tabs, as two people on one device or
 * one person trying a deck against themself), and the tab that closes isn't
 * always the one that sat down last. Four a room, a day old at most, twenty
 * rooms.
 */
const SPARE_KEY = 'mtg-engine:seats'
const SPARE_MAX_AGE_MS = 24 * 60 * 60 * 1000
const SPARE_MAX_ROOMS = 20
const SPARE_MAX_SEATS = 4

interface SpareSeat extends StoredSeat {
  readonly at: number
}

function isSpare(value: unknown, now: number): value is SpareSeat {
  if (value === null || typeof value !== 'object') return false
  const spare = value as Partial<SpareSeat>
  return (
    typeof spare.seat === 'string' &&
    typeof spare.clientToken === 'string' &&
    typeof spare.at === 'number' &&
    now - spare.at < SPARE_MAX_AGE_MS
  )
}

/** Every room's kept seats that are still fresh, whatever else the key
 * holds (another version's shape, a hand edit). */
function loadSpares(now: number): Record<string, SpareSeat[]> {
  let parsed: unknown
  try {
    const raw = window.localStorage.getItem(SPARE_KEY)
    parsed = raw ? JSON.parse(raw) : null
  } catch {
    return {}
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
  const rooms: Record<string, SpareSeat[]> = {}
  for (const [roomId, seats] of Object.entries(parsed)) {
    if (!Array.isArray(seats)) continue
    const fresh = seats.filter((s): s is SpareSeat => isSpare(s, now))
    if (fresh.length > 0) rooms[roomId] = fresh
  }
  return rooms
}

function saveSpares(rooms: Record<string, readonly SpareSeat[]>): void {
  try {
    window.localStorage.setItem(SPARE_KEY, JSON.stringify(rooms))
  } catch {
    // Blocked or full storage: a closed tab's seat just isn't kept.
  }
}

function rememberSpare(roomId: string, seat: PlayerId, clientToken: string): void {
  const now = Date.now()
  const rooms = loadSpares(now)
  const here = rooms[roomId] ?? []
  const latest = here[0]
  // A reload confirms the same seat over and over: nothing to write.
  if (
    latest !== undefined &&
    latest.seat === seat &&
    latest.clientToken === clientToken &&
    now - latest.at < SPARE_MAX_AGE_MS / 2
  ) {
    return
  }
  // A seat has one holder and a token one seat: whatever was kept for
  // either is out of date.
  const others = here.filter((s) => s.seat !== seat && s.clientToken !== clientToken)
  const newest = (seats: readonly SpareSeat[]): number => Math.max(...seats.map((s) => s.at))
  const kept = Object.entries(rooms)
    .filter(([id]) => id !== roomId)
    .sort((a, b) => newest(b[1]) - newest(a[1]))
    .slice(0, SPARE_MAX_ROOMS - 1)
  const mine = [{ seat, clientToken, at: now }, ...others].slice(0, SPARE_MAX_SEATS)
  saveSpares(Object.fromEntries([[roomId, mine], ...kept]))
}

/** The seats the browser keeps for `roomId` that are still fresh, the one
 * held last first. */
export function spareSeats(roomId: string): StoredSeat[] {
  return (loadSpares(Date.now())[roomId] ?? []).map(({ seat, clientToken }) => ({ seat, clientToken }))
}

/**
 * A seat the browser keeps for `roomId` that a tab with none of its own may
 * take: claimed there, and nobody connected to it. The one held last, of
 * several.
 */
export function awaySpareSeat(
  roomId: string,
  seats: readonly { readonly player: PlayerId; readonly claimed: boolean; readonly online: boolean; readonly isBot: boolean }[],
): StoredSeat | null {
  const away = (player: PlayerId): boolean => {
    const status = seats.find((s) => s.player === player)
    // A stand-in bot plays an away player's seat (`isBot`), so that isn't asked.
    return status !== undefined && status.claimed && !status.online
  }
  return spareSeats(roomId).find((s) => away(s.seat)) ?? null
}

/**
 * A table seated this tab at `seat` by one of the tokens the browser kept
 * (`table-join`'s `spares`): the seat is this tab's own from here on.
 * Returns its token, or null if the browser keeps none for that seat.
 */
export function adoptSpareSeat(roomId: string, seat: PlayerId): string | null {
  const spare = spareSeats(roomId).find((s) => s.seat === seat)
  if (spare === undefined) return null
  storeSeat(roomId, spare.seat, spare.clientToken)
  return spare.clientToken
}

/** Drops the seat the browser keeps for `roomId` under `clientToken`: its
 * player left the room, or the server refused the token. Only that one:
 * another tab's seat in the same room is not this tab's to drop. */
export function forgetSpareSeat(roomId: string, clientToken: string): void {
  const rooms = loadSpares(Date.now())
  const here = rooms[roomId]
  if (here === undefined) return
  const left = here.filter((s) => s.clientToken !== clientToken)
  if (left.length === here.length) return
  if (left.length === 0) delete rooms[roomId]
  else rooms[roomId] = left
  saveSpares(rooms)
}
