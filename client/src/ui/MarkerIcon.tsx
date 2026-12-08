import { KEYWORD_ICON, MARKER_ICON } from './keywordIconPaths.ts'

/** The markers drawn by hand, on a 24-unit square: the Mana font has no
 * robot, padlock or sticker. Each is a list of filled shapes, a hole cut by
 * the even-odd rule. */
const DRAWN = {
  // A robot's head: antenna, ears, two eyes and a mouth cut out.
  bot: [
    'M11 2h2v3h4a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h4z M9 10a1.6 1.6 0 1 0 0 3.2a1.6 1.6 0 1 0 0-3.2z M15 10a1.6 1.6 0 1 0 0 3.2a1.6 1.6 0 1 0 0-3.2z M8.5 15.5h7v1.6h-7z',
    'M1 10.5h2v5H1z',
    'M21 10.5h2v5h-2z',
  ],
  locked: [
    'M7 10V7a5 5 0 0 1 10 0v3h-2.5V7a2.5 2.5 0 0 0-5 0v3z',
    'M4 12a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z M11 14h2v4h-2z',
  ],
  unlocked: [
    'M12 10V6a5 5 0 0 1 10 0v2h-2.5V6a2.5 2.5 0 0 0-5 0v4z',
    'M2 12a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z M8 14h2v4H8z',
  ],
  // A sticker with its corner peeled up.
  sticker: [
    'M5 3h14a2 2 0 0 1 2 2v9h-5a2 2 0 0 0-2 2v5H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
    'M16 16h5l-5 5z',
  ],
} as const

/** Markers that are a keyword's icon: speed is start your engines!'s. */
const FROM_KEYWORD = {
  speed: KEYWORD_ICON['start-your-engines'],
} as const

export type Marker = keyof typeof MARKER_ICON | keyof typeof FROM_KEYWORD | keyof typeof DRAWN

/**
 * A board marker — a counter, the monarch, the initiative, a die, a bot's
 * seat, a Room's lock — as an inline SVG one em square in the text colour,
 * set on the text's baseline so it reads inline beside a number or a name.
 * The font's markers are drawn as `KeywordIcon` draws a keyword (centred on
 * their ink); the rest come from `DRAWN`. These replaced colour emoji, which
 * every system draws differently. Decorative to a screen reader unless given
 * a `label`.
 */
export function BadgeText({ text }: { readonly text: string }) {
  // A blocker's badge ("<shield> Grizzly Bears", `App.tsx`) is built as a
  // string beginning with the shield emoji; drawn here as the shield marker.
  if (!text.startsWith('\u{1F6E1}')) return text
  return (
    <>
      <MarkerIcon marker="shield" label="blocking" />
      {text.slice('\u{1F6E1}'.length)}
    </>
  )
}

export function MarkerIcon({ marker, label }: { readonly marker: Marker; readonly label?: string }) {
  const a11y = label === undefined ? { 'aria-hidden': true as const } : { role: 'img', 'aria-label': label }
  if (marker in DRAWN) {
    return (
      <svg className="kw-icon marker-icon" viewBox="0 0 24 24" focusable="false" {...a11y}>
        {DRAWN[marker as keyof typeof DRAWN].map((d) => (
          <path key={d} d={d} fillRule="evenodd" />
        ))}
      </svg>
    )
  }
  const { cx, cy, d } =
    marker in FROM_KEYWORD ? FROM_KEYWORD[marker as keyof typeof FROM_KEYWORD] : MARKER_ICON[marker as keyof typeof MARKER_ICON]
  return (
    <svg className="kw-icon marker-icon" viewBox={`${cx - 512} ${-cy - 512} 1024 1024`} focusable="false" {...a11y}>
      {/* The font's y axis points up. */}
      <path transform="scale(1 -1)" d={d} />
    </svg>
  )
}
