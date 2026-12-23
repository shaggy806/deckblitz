/**
 * Finding a permanent's tile on the battlefields now on the page. One tile
 * can stand for several identical permanents (lands, tokens): it is drawn as
 * the first of them, whose id is on its own box (`data-obj-id`), and its board
 * entry lists them all (`data-obj-ids`) — so looking by `data-obj-id` alone
 * misses every other one. Whatever points at a permanent, lights it or hangs
 * off it asks here. (A strike doesn't, by design: a folded token has no tile
 * of its own to punch with — `AnimationLayer`'s `runHit`.)
 */

import type { ObjectId } from 'engine/client'

/** `object`'s tile, its `data-obj-id` box, or the one of the tile it's folded
 * into. The hand, the stack and the command zone carry ids too, so this looks
 * only on a board. */
export function boardTileOf(object: ObjectId): HTMLElement | null {
  const id = CSS.escape(object)
  return (
    document.querySelector<HTMLElement>(`.board [data-obj-id="${id}"]`) ??
    document.querySelector<HTMLElement>(`.board [data-obj-ids~="${id}"] [data-obj-id]`)
  )
}

/** Every permanent's tile by its id, each as `boardTileOf` finds it: one pass
 * over the boards, for a caller with many to look up (`ArrowLayer`). */
export function boardTiles(): ReadonlyMap<string, HTMLElement> {
  const tiles = new Map<string, HTMLElement>()
  const add = (id: string | undefined, tile: HTMLElement): void => {
    if (id !== undefined && id !== '' && !tiles.has(id)) tiles.set(id, tile)
  }
  for (const tile of document.querySelectorAll<HTMLElement>('.board [data-obj-id]')) add(tile.dataset.objId, tile)
  for (const entry of document.querySelectorAll<HTMLElement>('.board [data-obj-ids]')) {
    const tile = entry.querySelector<HTMLElement>('[data-obj-id]')
    if (tile !== null) for (const id of (entry.dataset.objIds ?? '').split(' ')) add(id, tile)
  }
  return tiles
}
