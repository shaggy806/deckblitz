import { useState } from 'react'

/** The highest resolution priority the menu sets (the room clamps to it too). */
const MAX_LEVEL = 99

/**
 * A permanent's own menu of standing preferences (a right-click on one of
 * yours; App.tsx's `renderPrefMenu`), a row each:
 *
 * - **Resolution priority**: − and + around a field that can be typed into,
 *   "Default" at 0 and never below. Among your triggers that go on the stack
 *   together, a higher level resolves first (the engine's
 *   `PermanentPreference.resolutionPriority`), set once instead of ordered
 *   every time.
 * - **Protect from auto-pay**: the whole row a button, On or Off. The
 *   auto-payer taps it for mana only when nothing else can pay; a cast or
 *   ability that would tap it anyway says so as it's hovered.
 *
 * No descriptions under the rows (the user, 2026-11-30): the names say it,
 * and a hover over a row gives the rest as its title.
 *
 * Rows hold whatever control their setting needs, so the next one is a row
 * here, not a new menu.
 */
export function PermanentPrefs({
  level,
  protect,
  onLevel,
  onProtect,
}: {
  readonly level: number
  readonly protect: boolean
  readonly onLevel: (level: number) => void
  readonly onProtect: (on: boolean) => void
}) {
  // The field's text while it's typed in, so clearing it to type another
  // number doesn't snap back to "Default" on the first keystroke.
  const [draft, setDraft] = useState<string | null>(null)
  const send = (n: number) => onLevel(Math.max(0, Math.min(MAX_LEVEL, n)))
  return (
    <div className="pref-menu">
      <div className="pref-row" title="Among your triggers that go on the stack together, a higher level resolves first">
        <span className="pref-row-label">Resolution priority</span>
        <span className="pref-stepper">
          <button type="button" disabled={level <= 0} aria-label="Lower resolution priority" onClick={() => send(level - 1)}>
            −
          </button>
          <input
            type="text"
            inputMode="numeric"
            placeholder="Default"
            aria-label="Resolution priority"
            value={draft ?? (level === 0 ? '' : String(level))}
            onChange={(e) => {
              setDraft(e.target.value)
              const text = e.target.value.trim()
              if (text === '' || text.toLowerCase() === 'default') {
                send(0)
                return
              }
              const n = Number.parseInt(text, 10)
              if (Number.isFinite(n)) send(n)
            }}
            onBlur={() => setDraft(null)}
          />
          <button
            type="button"
            disabled={level >= MAX_LEVEL}
            aria-label="Raise resolution priority"
            onClick={() => send(level + 1)}
          >
            +
          </button>
        </span>
      </div>
      <button
        type="button"
        className={`pref-row pref-toggle${protect ? ' on' : ''}`}
        aria-pressed={protect}
        title="The auto-payer taps it for mana only when nothing else can pay"
        onClick={() => onProtect(!protect)}
      >
        <span className="pref-row-label">Protect from auto-pay</span>
        <span className="pref-toggle-state">{protect ? 'On' : 'Off'}</span>
      </button>
    </div>
  )
}
