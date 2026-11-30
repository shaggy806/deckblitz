import { useEffect, useRef, useState } from 'react'
import { ANIM_SCALES, setMotionSettings, useMotionPrefs } from '../game/motionPrefs.ts'
import type { AnimScale } from '../game/motionPrefs.ts'
import { playSound } from '../game/sound.ts'
import { STEPS, setPassSettings, usePassSettings } from '../game/passSettings.ts'
import type { BotSpeed } from 'protocol'
import { BOT_SPEEDS } from './botSpeeds.ts'
import { ReplayFileError, decodeReplay } from '../replay/replayFile.ts'
import { openReplay } from '../replay/recorder.ts'
import '../replay/replay.css'

const SPEED_LABEL: Record<AnimScale, string> = {
  0.5: 'Fast',
  1: 'Normal',
  1.5: 'Slow',
  2: 'Slowest',
}

/**
 * This viewer's own settings, in one "Settings" button in the top strip that
 * opens a small panel — the strip has no room for more. Two sections:
 *
 * - **Animations** (`motionPrefs.ts`): how long every animation lasts on this
 *   screen, and whether movement is turned off. Bot speed is the host's.
 * - **Priority** (`passSettings.ts`): "pass to main", "pass through
 *   combat" and "skip mana stops", and the stops flagged on the phase track (`PhaseTrack`), listed
 *   here for both kinds of turn since the track shows only the current one.
 * - **Bots**, for the host of a table with bots: how fast they play. It sat
 *   in the top strip as three buttons, which squeezed the phase track down to
 *   a few steps on a laptop screen.
 * - **Sound**: the sound effects' and the music's volumes (`motionPrefs.ts`),
 *   each a slider from off up.
 *
 * Both speeds read slowest to fastest.
 *
 * Out of a game (`place: "corner"`, the landing page's corner toolbar) it's a
 * square cog button that opens the same panel upward: the settings are this
 * device's, kept from game to game, so they're worth setting before one.
 */
export function MotionControl({
  botSpeed,
  place = 'strip',
  replays = false,
}: {
  /** Offers "Watch a replay" (`ReplayOpener`): the landing page's, where
   * nothing is under way for a replay to take the page from. */
  readonly replays?: boolean
  /** The room's bot speed, when this viewer may set it. */
  readonly botSpeed?: { readonly speed: BotSpeed; readonly onChange: (speed: BotSpeed) => void }
  /** The game's top strip (a text button, the panel below it), or a corner
   * toolbar out of a game (a cog, the panel above it). */
  readonly place?: 'strip' | 'corner'
} = {}) {
  const prefs = useMotionPrefs()
  const pass = usePassSettings()
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)

  // Closes on a click anywhere else, or Escape.
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="motion-control" ref={boxRef}>
      {place === 'corner' ? (
        <button
          type="button"
          className="motion-cog"
          aria-expanded={open}
          aria-label="Settings"
          title="Settings"
          data-tour="corner-settings"
          onClick={() => setOpen((o) => !o)}
        >
          <CogIcon />
        </button>
      ) : (
        <button type="button" aria-expanded={open} data-tour="game-settings" onClick={() => setOpen((o) => !o)}>
          Settings
        </button>
      )}
      {open ? (
        <div className={`motion-panel${place === 'corner' ? ' up' : ''}`} role="dialog" aria-label="Settings">
          <div className="motion-heading">Priority</div>
          <label className="motion-row">
            <input
              type="checkbox"
              checked={pass.passToMain}
              onChange={(e) => setPassSettings({ passToMain: e.target.checked })}
            />
            Pass to main — on my turn, pass upkeep and draw
          </label>
          <label className="motion-row">
            <input
              type="checkbox"
              checked={pass.passThroughCombat}
              onChange={(e) => setPassSettings({ passThroughCombat: e.target.checked })}
            />
            Pass through combat — still asked to attack and block, and stops when I'm attacked
          </label>
          <label className="motion-row">
            <input
              type="checkbox"
              checked={pass.skipManaOnly !== false}
              onChange={(e) => setPassSettings({ skipManaOnly: e.target.checked })}
            />
            Skip mana stops — pass when tapping for mana is all I could do
          </label>
          <label
            className="motion-row"
            title="Outside your own main phases, with nothing on the stack. A stop on the step keeps its window."
          >
            <input
              type="checkbox"
              checked={pass.skipAbilityOnly !== false}
              onChange={(e) => setPassSettings({ skipAbilityOnly: e.target.checked })}
            />
            Skip ability stops — pass when a permanent's ability is all I could use
          </label>
          <label
            className="motion-row"
            title="When several of your abilities trigger at once, the game puts them in a good order for you. Choose when you'd rather order them yourself."
          >
            Order my own triggers:{' '}
            <select
              value={pass.orderTriggers === true ? 'always' : pass.orderTriggers === 'when-it-matters' ? 'matters' : 'never'}
              onChange={(e) =>
                setPassSettings({
                  orderTriggers: e.target.value === 'always' ? true : e.target.value === 'matters' ? 'when-it-matters' : false,
                })
              }
            >
              <option value="never">never — the game orders them</option>
              <option value="matters">when it matters — when the order is a real choice</option>
              <option value="always">always — whenever different ones trigger together</option>
            </select>
          </label>
          <div className="motion-note motion-wrap">
            Pass to main and pass through combat never pass with something on the stack.{' '}
            {place === 'corner' ? 'In a game, click a step in the phase bar' : 'Click a step in the bar above'} to make it a
            stop, where you keep priority whatever would pass it.
          </div>
          <StopList label="Stops on my turns" steps={pass.stops.mine} />
          <StopList label="Stops on others' turns" steps={pass.stops.theirs} />
          {pass.stops.mine.length + pass.stops.theirs.length > 0 ? (
            <div className="motion-row">
              <button type="button" onClick={() => setPassSettings({ stops: { mine: [], theirs: [] } })}>
                Clear stops
              </button>
            </div>
          ) : null}
          {botSpeed ? (
            <>
              <div className="motion-heading">Bots</div>
              <label className="motion-row">
                <span className="motion-label">Speed</span>
                <select
                  className="motion-select"
                  aria-label="Bot speed"
                  value={botSpeed.speed}
                  onChange={(e) => {
                    const picked = BOT_SPEEDS.find((s) => s.speed === e.target.value)
                    if (picked) botSpeed.onChange(picked.speed)
                  }}
                >
                  {BOT_SPEEDS.map((s) => (
                    <option key={s.speed} value={s.speed}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : null}
          <div className="motion-heading">Animations</div>
          <label className="motion-row">
            <span className="motion-label">Speed</span>
            <select
              className="motion-select"
              aria-label="Animation speed"
              value={String(prefs.animScale)}
              onChange={(e) => {
                const picked = ANIM_SCALES.find((s) => String(s) === e.target.value)
                if (picked !== undefined) setMotionSettings({ animScale: picked })
              }}
            >
              {[...ANIM_SCALES].sort((a, b) => b - a).map((s) => (
                <option key={s} value={String(s)}>
                  {SPEED_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="motion-row">
            <input
              type="checkbox"
              checked={prefs.reduced}
              // The browser's own preference can't be switched off from here.
              disabled={prefs.reduced && !prefs.reduceMotion}
              onChange={(e) => setMotionSettings({ reduceMotion: e.target.checked })}
            />
            Reduce motion
            {prefs.reduced && !prefs.reduceMotion ? (
              <span className="motion-note">(set by your system)</span>
            ) : null}
          </label>
          <div className="motion-heading">Sound</div>
          <VolumeSlider
            label="Sound effects"
            value={prefs.soundVolume}
            onChange={(soundVolume) => setMotionSettings({ soundVolume })}
            // A sample at the new level as the slider is let go — which is
            // also the click a browser wants before it plays any sound.
            onRelease={() => playSound('draw')}
          />
          <VolumeSlider
            label="Music"
            value={prefs.musicVolume}
            onChange={(musicVolume) => setMotionSettings({ musicVolume })}
          />
          {replays ? <ReplayOpener /> : null}
        </div>
      ) : null}
    </div>
  )
}

/**
 * Settings' "Watch a replay": picks a log a game's History saved (Export
 * log), and opens the replay in it (`replay/recorder.ts`'s `openReplay`),
 * or says why it can't.
 */
function ReplayOpener() {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  return (
    <>
      <div className="motion-heading">Replays</div>
      <div className="motion-row">
        <button type="button" disabled={reading} onClick={() => input.current?.click()}>
          {reading ? 'Opening…' : 'Watch a replay…'}
        </button>
        <input
          ref={input}
          type="file"
          accept=".txt,text/plain"
          hidden
          aria-label="Replay file"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file === undefined) return
            setError(null)
            setReading(true)
            void file
              .text()
              .then(decodeReplay)
              .then((data) => openReplay(data))
              .catch((err: unknown) =>
                setError(err instanceof ReplayFileError ? err.message : "That file couldn't be opened."),
              )
              .finally(() => setReading(false))
          }}
        />
      </div>
      <div className="motion-note motion-wrap">
        A game&apos;s log, saved from its History with Export log, plays the game again as you saw it.
      </div>
      {error !== null ? (
        <div className="motion-note motion-wrap replay-open-error" role="alert">
          {error}
        </div>
      ) : null}
    </>
  )
}

/** The settings cog: eight rounded teeth around a hole, in the button's text
 * colour. */
function CogIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

/** A volume, 0 (off) to 1, as a slider in steps of 5%. */
function VolumeSlider({
  label,
  value,
  onChange,
  onRelease,
}: {
  readonly label: string
  readonly value: number
  readonly onChange: (value: number) => void
  readonly onRelease?: () => void
}) {
  const percent = Math.round(value * 100)
  return (
    <label className="motion-row motion-volume">
      <span className="motion-label">{label}</span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={percent}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        onPointerUp={onRelease}
        onKeyUp={onRelease}
      />
      <span className="motion-volume-value">{percent === 0 ? 'Off' : `${percent}%`}</span>
    </label>
  )
}

/** One kind of turn's stops, by name, in turn order. */
function StopList({ label, steps }: { readonly label: string; readonly steps: readonly string[] }) {
  const names = STEPS.filter(([step]) => steps.includes(step)).map(([, abbr]) => abbr)
  return (
    <div className="motion-row">
      <span className="motion-label">{label}</span>
      <span>{names.length > 0 ? names.join(', ') : 'none'}</span>
    </div>
  )
}
