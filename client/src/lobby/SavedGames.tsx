import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { deleteSavedGame, listSavedGames, savedGameText } from '../local/savedGames.ts'
import type { SavedGameSummary } from '../local/savedGames.ts'
import type { NetworkGame } from '../net/useNetworkGame.ts'
import { downloadText } from '../ui/logExport.ts'
import { useEscape } from '../ui/useEscape.ts'

/** The largest file read as a save: a long four-player game is about 1 MB. */
const FILE_MOST = 30_000_000

/** "Teval, the Balanced Scale vs. Karador, Narset": the player's commander,
 * or their name in a game without one, and who they're playing. */
/** Whoever saved it. */
const meOf = (save: SavedGameSummary) => save.players[save.me] ?? save.players.find((p) => !p.bot)

function titleOf(save: SavedGameSummary): string {
  const me = meOf(save)
  const mine = me === undefined ? 'Game' : me.commanders.join(' & ') || me.name
  const others = save.players.filter((p) => p !== me).map((p) => p.name)
  return others.length === 0 ? mine : `${mine} vs. ${others.join(', ')}`
}

/** How far it had gone, in rounds as the board says it. */
const progressOf = (save: SavedGameSummary): string =>
  save.turn === 0 ? 'Opening hands' : save.round != null ? `Round ${save.round}` : `Turn ${save.turn}`

function detailsOf(save: SavedGameSummary): string {
  const me = meOf(save)
  const friends = save.players.filter((p) => p !== me && !p.bot).length
  const when = new Date(save.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  return [progressOf(save), ...(me === undefined ? [] : [`${me.life} life`]), ...(friends > 0 ? ['With friends'] : []), when].join(' · ')
}

function fileNameOf(save: SavedGameSummary): string {
  const title = titleOf(save).split(' vs. ')[0].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `deck-blitz-${title}-${progressOf(save).toLowerCase().replace(' ', '-')}.json`
}

/**
 * The home page's "Saved games": the ones this browser keeps (the Game menu's
 * "Save game"), each to play on, download as a file or delete, and a way to
 * open such a file, from another device or this one. The button stands beside
 * "Start a game", where it moves nothing.
 */
export function SavedGamesButton({ game }: { readonly game: NetworkGame }) {
  const [saves, setSaves] = useState<readonly SavedGameSummary[]>([])
  const [open, setOpen] = useState(false)
  const refresh = useCallback(() => void listSavedGames().then(setSaves), [])
  useEffect(refresh, [refresh])
  return (
    <>
      <button
        type="button"
        className="landing-saved"
        onClick={() => {
          game.clearError()
          refresh()
          setOpen(true)
        }}
      >
        Saved games{saves.length > 0 ? ` (${saves.length})` : ''}
      </button>
      {open ? createPortal(<SavedGames game={game} saves={saves} onChange={refresh} onClose={() => setOpen(false)} />, document.body) : null}
    </>
  )
}

function SavedGames({
  game,
  saves,
  onChange,
  onClose,
}: {
  readonly game: NetworkGame
  readonly saves: readonly SavedGameSummary[]
  readonly onChange: () => void
  readonly onClose: () => void
}) {
  /** The save on its way to the board, until it's there (this page is gone
   * then) or it wouldn't open (`game.error`). */
  const [opening, setOpening] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  useEscape(onClose)
  const busy = opening !== null && game.error === null
  const failed = problem ?? game.error

  const load = (id: string, text: Promise<string | null>) => {
    setProblem(null)
    game.clearError()
    setOpening(id)
    void text
      .catch(() => null)
      .then((found) => {
        if (found !== null) {
          game.loadSavedGame(found)
          return
        }
        setOpening(null)
        setProblem("That saved game couldn't be read.")
        onChange()
      })
  }

  return (
    <div className="zone-viewer-overlay" onClick={onClose}>
      <div className="zone-viewer-box saved-games" role="dialog" aria-label="Saved games" onClick={(e) => e.stopPropagation()}>
        <div className="zone-viewer-head">
          <h2>Saved games</h2>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
        {failed !== null ? (
          <p className="saved-games-problem" role="alert">
            {failed}
          </p>
        ) : null}
        {saves.length === 0 ? (
          <p className="saved-games-empty">
            None yet. In a game, choose <strong>Game › Save game</strong> to play on another day.
          </p>
        ) : (
          <ul className="saved-games-list">
            {saves.map((save) => (
              <li key={save.id}>
                <div className="saved-games-about">
                  <span className="saved-games-title">{titleOf(save)}</span>
                  <span className="saved-games-details">{detailsOf(save)}</span>
                </div>
                {deleting === save.id ? (
                  <div className="saved-games-actions">
                    <span>Delete it?</span>
                    <button type="button" onClick={() => setDeleting(null)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="saved-games-danger"
                      onClick={() => {
                        setDeleting(null)
                        void deleteSavedGame(save.id).then(onChange)
                      }}
                    >
                      Delete
                    </button>
                  </div>
                ) : (
                  <div className="saved-games-actions">
                    <button type="button" disabled={busy} onClick={() => setDeleting(save.id)}>
                      Delete…
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      title="Save it as a file, to keep or to open on another device"
                      onClick={() =>
                        void savedGameText(save.id).then((text) => {
                          if (text !== null) downloadText(fileNameOf(save), text)
                          else setProblem("That saved game couldn't be read.")
                        })
                      }
                    >
                      Download
                    </button>
                    <button type="button" className="primary" disabled={busy} onClick={() => load(save.id, savedGameText(save.id))}>
                      {busy && opening === save.id ? 'Opening…' : 'Play'}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="saved-games-foot">
          <span>Kept in this browser. Download a game to move it to another device.</span>
          <label className={`saved-games-file${busy ? ' disabled' : ''}`}>
            {busy && opening === 'file' ? 'Opening…' : 'Open a file…'}
            <input
              type="file"
              accept=".json,application/json"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0]
                // The same file can be picked again after a failure.
                e.target.value = ''
                if (file !== undefined) load('file', file.size > FILE_MOST ? Promise.resolve(null) : file.text())
              }}
            />
          </label>
        </div>
      </div>
    </div>
  )
}
