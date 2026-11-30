import { useState } from 'react'
import type { TriggerOrderEntry } from 'engine/client'
import { triggerRows } from './triggerRows.ts'
import type { TriggerRow } from './triggerRows.ts'

/** Past this many rows, each row also gets "to the top" and "to the bottom". */
const LONG_LIST = 3

/** How this device likes to order triggers: arrange the list, or pick them
 * one at a time, first to resolve first. Kept on the device, like a setting. */
type OrderStyle = 'arrange' | 'pick'
const STYLE_KEY = 'mtg.triggerOrderStyle'
function readStyle(): OrderStyle {
  try {
    return window.localStorage.getItem(STYLE_KEY) === 'pick' ? 'pick' : 'arrange'
  } catch {
    return 'arrange'
  }
}
function saveStyle(style: OrderStyle): void {
  try {
    window.localStorage.setItem(STYLE_KEY, style)
  } catch {
    // Private mode: the choice lasts for this dialog only.
  }
}

/** A row's name, copies and ability text. */
function RowText({ row }: { readonly row: TriggerRow }) {
  const t = row.entry
  return (
    <span className="trigger-order-text">
      <strong>{t.cardName}</strong>
      {row.count > 1 ? ` ×${row.count}` : ''}
      {t.text ? <span className="trigger-order-ability"> — {t.text}</span> : null}
    </span>
  )
}

/**
 * The `order-triggers` decision (rule 603.3b): your triggered abilities that
 * go on the stack together, in the order they'll resolve — the top one first.
 * Two ways to answer, switched in the dialog and remembered on the device:
 * arrange the list (offered in the engine's own order; move one up or down,
 * or in a long list straight to the top or bottom), or pick them one at a
 * time, the one to resolve first first. Either way the whole order is given
 * before any of them goes on the stack, as the rules have it. One ability's
 * triggers from several sources are one row, "×n". Asked only when the "order
 * my own triggers" setting is on (Settings → Priority) and two or more of
 * yours that aren't all the same ability trigger at once; set to "when it
 * matters", only where the game's own order can't settle it, with `why`
 * saying what made it matter.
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
  const [style, setStyle] = useState<OrderStyle>(readStyle)
  /** Pick mode: the rows picked so far, in resolution order. */
  const [picked, setPicked] = useState<TriggerRow[]>([])
  const switchTo = (next: OrderStyle) => {
    saveStyle(next)
    setStyle(next)
    setPicked([])
  }
  const confirm = (order: readonly TriggerRow[]) => onConfirm(order.flatMap((row) => row.indices))
  const switcher = (
    <button
      type="button"
      className="trigger-order-style"
      onClick={() => switchTo(style === 'pick' ? 'arrange' : 'pick')}
    >
      {style === 'pick' ? 'Arrange the list instead' : 'Pick them one at a time instead'}
    </button>
  )

  if (style === 'pick') {
    const left = rows.filter((row) => !picked.includes(row))
    // The last one left has only one place to go.
    const done = left.length <= 1
    return (
      <div className="controls trigger-order">
        <span>
          {done
            ? 'Order your triggers — confirm, or undo a pick.'
            : `Order your triggers — click the one to resolve ${picked.length === 0 ? 'first' : 'next'}.`}
        </span>
        {why ? <span className="trigger-order-why">{why}</span> : null}
        <ol className="trigger-order-list">
          {[...picked, ...(done ? left : [])].map((row, at) => (
            <li key={row.indices[0]} className="trigger-order-picked">
              <span className="trigger-order-place">{at + 1}</span>
              <RowText row={row} />
            </li>
          ))}
          {done
            ? null
            : left.map((row) => (
                <li key={row.indices[0]} className="trigger-order-left">
                  <button
                    type="button"
                    className="trigger-order-pick"
                    aria-label={`Resolve ${row.entry.cardName} ${picked.length === 0 ? 'first' : 'next'}`}
                    onClick={() => setPicked([...picked, row])}
                  >
                    <RowText row={row} />
                  </button>
                </li>
              ))}
        </ol>
        <span className="trigger-order-actions">
          <button type="button" disabled={picked.length === 0} onClick={() => setPicked(picked.slice(0, -1))}>
            Undo pick
          </button>
          <button type="button" onClick={() => confirm([...picked, ...left])}>
            {done || picked.length === 0 ? 'Confirm order' : 'Confirm — the rest as listed'}
          </button>
        </span>
        {switcher}
      </div>
    )
  }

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
              <RowText row={row} />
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
      <button type="button" onClick={() => confirm(rows)}>
        Confirm order
      </button>
      {switcher}
    </div>
  )
}
