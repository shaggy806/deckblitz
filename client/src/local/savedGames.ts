/**
 * The games a player saved to play on another day (the Game menu's "Save
 * game", the home page's "Saved games"), in this browser's IndexedDB until
 * they delete them. Not `savedRooms.ts`, which keeps every game under way by
 * itself for a day, for a reload to find.
 *
 * A save is one text, the same here and in a downloaded file: `server/src/
 * saved-game.ts` writes and reads it, in the room worker. What the list shows
 * is beside it, so listing them reads no game.
 */

import type { SavedGameSummary } from 'server/dist/saved-game.js'

export type { SavedGameSummary }

const DB = 'mtg-saved-games'
const SUMMARIES = 'summaries'
const TEXTS = 'texts'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(SUMMARIES, { keyPath: 'id' })
      request.result.createObjectStore(TEXTS)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/** Runs `work` in one transaction and gives what its request found, once the
 * whole of it is written. */
async function inStores<T>(mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction([SUMMARIES, TEXTS], mode)
      const request = work(tx)
      tx.oncomplete = () => resolve(request.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

/** What the list shows of the save `text`. */
export function summaryOf(text: string): SavedGameSummary {
  const { id, savedAt, turn, round, players, me } = JSON.parse(text) as SavedGameSummary
  return { id, savedAt, turn, round, players, me }
}

/** Keeps `text`, over an earlier save of the same game. False if the browser
 * wouldn't (no storage, or none left): the player is told, not left to find
 * out another day. */
export async function keepSavedGame(text: string): Promise<boolean> {
  try {
    const summary = summaryOf(text)
    await inStores('readwrite', (tx) => {
      tx.objectStore(TEXTS).put(text, summary.id)
      return tx.objectStore(SUMMARIES).put(summary)
    })
    return true
  } catch {
    return false
  }
}

/** Every saved game, the latest first; none where the browser keeps none. */
export async function listSavedGames(): Promise<SavedGameSummary[]> {
  try {
    const all = await inStores('readonly', (tx) => tx.objectStore(SUMMARIES).getAll() as IDBRequest<SavedGameSummary[]>)
    return all.sort((a, b) => b.savedAt - a.savedAt)
  } catch {
    return []
  }
}

/** The save itself, or null if it's gone (deleted in another tab). */
export async function savedGameText(id: string): Promise<string | null> {
  try {
    return (await inStores('readonly', (tx) => tx.objectStore(TEXTS).get(id) as IDBRequest<string | undefined>)) ?? null
  } catch {
    return null
  }
}

export async function deleteSavedGame(id: string): Promise<void> {
  try {
    await inStores('readwrite', (tx) => {
      tx.objectStore(TEXTS).delete(id)
      return tx.objectStore(SUMMARIES).delete(id)
    })
  } catch {
    // Still in the list when it's next read.
  }
}
