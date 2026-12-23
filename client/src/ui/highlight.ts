import type { GameEvent, ObjectId, PlayerId } from 'engine/client'
import { boardTileOf } from './boardTile.ts'

/**
 * What a history entry was about, as the ids drawn on the board: the objects
 * (permanents, spells) and the players its event names. Read structurally —
 * any `object`, `source`, `objects`, `arrivals`, `target` or `player` field —
 * so a new event kind is covered without a case of its own.
 */
export function idsInvolved(ev: GameEvent): { objects: ObjectId[]; players: PlayerId[] } {
  const objects = new Set<ObjectId>()
  const players = new Set<PlayerId>()
  const e = ev as unknown as Record<string, unknown>
  const addObj = (v: unknown) => {
    if (typeof v === 'string') objects.add(v as ObjectId)
  }
  const addRef = (v: unknown) => {
    if (typeof v !== 'object' || v === null) return
    const ref = v as { kind?: string; object?: unknown; player?: unknown }
    if (ref.kind === 'object') addObj(ref.object)
    else if (ref.kind === 'player' && typeof ref.player === 'string') players.add(ref.player as PlayerId)
  }
  addObj(e.object)
  addObj(e.source)
  if (Array.isArray(e.objects)) e.objects.forEach(addObj)
  if (Array.isArray(e.arrivals)) e.arrivals.forEach((a) => addObj((a as { object?: unknown }).object))
  addRef(e.target)
  if (Array.isArray(e.targets)) e.targets.forEach(addRef)
  if (typeof e.player === 'string') players.add(e.player as PlayerId)
  return { objects: [...objects], players: [...players] }
}

/** Where a card is now, as the view says: its zone and its owner. */
export type Locate = (id: ObjectId) => { readonly zone: string; readonly owner: PlayerId } | undefined

/**
 * Points out on the board what a history entry was about: each permanent or
 * spell it names that's still on screen, and each player's panel, pulse twice
 * in the accent colour. When none of its cards is still drawn and one has
 * gone to a graveyard or to exile (`locate`), that zone opens — through the
 * owner's own zone button, as a click would — and the card pulses in it.
 * Returns how many things it found, so the caller can say when there's
 * nothing left to show.
 */
export function highlightEvent(ev: GameEvent, locate?: Locate): number {
  const { objects, players } = idsInvolved(ev)
  return pointOut(objects, players, locate)
}

/**
 * Points out one card of a history entry: the one whose name was clicked.
 * An entry naming two ("casts Beast Within at Felothar") points out the
 * first it can find as a whole, so with neither on the board it opened the
 * graveyard holding Beast Within whichever name was clicked (a bug report,
 * 2026-11-14).
 */
export function highlightObject(id: ObjectId, locate?: Locate): number {
  return pointOut([id], [], locate)
}

function pointOut(objects: readonly ObjectId[], players: readonly PlayerId[], locate?: Locate): number {
  const els: HTMLElement[] = []
  for (const id of objects) {
    const esc = CSS.escape(id)
    const el =
      boardTileOf(id)?.querySelector<HTMLElement>('.mini-tile') ??
      document.querySelector<HTMLElement>(`.stack-entry[data-stack-id="${esc}"] .card-tile`) ??
      document.querySelector<HTMLElement>(`.hand-cards [data-obj-id="${esc}"]`)
    if (el) els.push(el)
  }
  let opened = 0
  if (els.length === 0 && locate) {
    for (const id of objects) {
      const where = locate(id)
      if (where === undefined || (where.zone !== 'graveyard' && where.zone !== 'exile')) continue
      const link = document.querySelector<HTMLButtonElement>(
        `[data-${where.zone}-count-of="${CSS.escape(where.owner)}"]`,
      )
      if (!link || link.disabled) continue
      link.click()
      opened = 1
      // The viewer mounts on the next render.
      window.setTimeout(() => {
        const card = document.querySelector<HTMLElement>(`[data-zone-card="${CSS.escape(id)}"] .card-tile`)
        if (!card) return
        card.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        pulse(card)
      }, 80)
      break
    }
  }
  for (const p of players) {
    const el = document.querySelector<HTMLElement>(`[data-player-id="${CSS.escape(p)}"]`)
    if (el) els.push(el)
  }
  for (const el of els) pulse(el)
  if (els[0]) els[0].scrollIntoView({ block: 'nearest', inline: 'nearest' })
  return els.length + opened
}

/** Two accent pulses. */
function pulse(el: HTMLElement): void {
  el.animate(
    [
      { boxShadow: '0 0 0 0 rgba(120, 200, 255, 0)' },
      { boxShadow: '0 0 0 4px rgba(120, 200, 255, 0.95), 0 0 24px 8px rgba(90, 170, 255, 0.6)', offset: 0.25 },
      { boxShadow: '0 0 0 0 rgba(120, 200, 255, 0)', offset: 0.5 },
      { boxShadow: '0 0 0 4px rgba(120, 200, 255, 0.95), 0 0 24px 8px rgba(90, 170, 255, 0.6)', offset: 0.75 },
      { boxShadow: '0 0 0 0 rgba(120, 200, 255, 0)' },
    ],
    { duration: 1600, easing: 'ease-in-out' },
  )
}
