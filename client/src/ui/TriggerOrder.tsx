import { useState } from 'react'
import type { TriggerOrderEntry } from 'engine/client'
import { triggerRows } from './triggerRows.ts'
import type { TriggerRow } from './triggerRows.ts'

/** Past this many rows, each row also gets "to the top" and "to the bottom". */
const LONG_LIST = 3

/**
 * The `order-triggers` decision (rule 603.3b): your triggered abilities that
 * go on the stack together, in the order they'll resolve — the top one first.
 * Offered in the engine's own order; move one up or down (or, in a long list,
 * straight to the top or bottom), then confirm. One ability's triggers from
 * several sources are one row, "×n". Asked only when the "order my own
 * triggers" setting is on (Settings → Priority) and two or more of yours that
 * aren't all the same ability trigger at once; set to "when it matters", only
 * where the game's own order can't settle it, with `why` saying what made it
 * matter.
 */
export function TriggerOrder({
  triggers,
  why,
  onConfirm,
}: {
  readonly triggers: readonly TriggerOrderEntry[]
  readonly why?: string
  /** Indices into `triggers`, the one to resolve first first. */
  readonly onConfirm: (order: number[]) => void
}) {
  const [rows, setRows] = useState<TriggerRow[]>(() => triggerRows(triggers))
  const move = (at: number, to: number) => {
    if (to < 0 || to >= rows.length || to === at) return
    const next = [...rows]
    const [row] = next.splice(at, 1)
    next.splice(to, 0, row)
    setRows(next)
  }
  const long = rows.length > LONG_LIST
  return (
    <div className="controls trigger-order">
      <span>Order your triggers — the top one resolves first.</span>
      {why ? <span className="trigger-order-why">{why}</span> : null}
      <ol className="trigger-order-list">
        {rows.map((row, at) => {
          const t = row.entry
          const last = rows.length - 1
          return (
            <li key={row.indices[0]}>
              <span className="trigger-order-text">
                <strong>{t.cardName}</strong>
                {row.count > 1 ? ` ×${row.count}` : ''}
                {t.text ? <span className="trigger-order-ability"> — {t.text}</span> : null}
              </span>
              <span className="trigger-order-moves">
                {long ? (
                  <button
                    type="button"
                    disabled={at === 0}
                    aria-label={`Resolve ${t.cardName} first`}
                    title="To the top: resolves first"
                    onClick={() => move(at, 0)}
                  >
                    ⤒
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={at === 0}
                  aria-label={`Resolve ${t.cardName} earlier`}
                  onClick={() => move(at, at - 1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={at === last}
                  aria-label={`Resolve ${t.cardName} later`}
                  onClick={() => move(at, at + 1)}
                >
                  ↓
                </button>
                {long ? (
                  <button
                    type="button"
                    disabled={at === last}
                    aria-label={`Resolve ${t.cardName} last`}
                    title="To the bottom: resolves last"
                    onClick={() => move(at, last)}
                  >
                    ⤓
                  </button>
                ) : null}
              </span>
            </li>
          )
        })}
      </ol>
      <button type="button" onClick={() => onConfirm(rows.flatMap((row) => row.indices))}>
        Confirm order
      </button>
    </div>
  )
}
