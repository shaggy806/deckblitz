/**
 * A die roll (rule 706), thrown onto the table: each die tumbles in from the
 * roller's side of the table, bounces a few times and settles on the result
 * the engine rolled (`dice-rolled` carries every die's natural result, so the
 * landing is decided before the throw). The paths come from a generator
 * seeded by the event, so every viewer sees the same throw.
 *
 * Outside React, like `floatText`: a `.dice-roll` box on `<body>` holding a
 * caption and the dice, removed when its beat (`DICE_STEP_MS`) is over.
 * Reduced motion sets the dice down in place with their results showing.
 */

import { PLANAR_RESULT, planarFaceGlyph } from './planarDie.ts'

type PlanarFace = keyof typeof PLANAR_RESULT
/** The planar die's six faces, as the engine numbers them less one. */
const PLANAR_FACES: readonly PlanarFace[] = ['planeswalker', 'chaos', 'blank', 'blank', 'blank', 'blank']

/** Dice drawn at once; a bigger roll lists the rest in the caption. */
export const MAX_DICE_SHOWN = 12

/** The phases of the beat, as fractions of `DICE_STEP_MS`. */
const THROW_SHARE = 0.6
const FADE_SHARE = 0.1
/** When the dice first strike the table, as a fraction of the throw. */
const FIRST_STRIKE = 0.38

/** How long after a roll's beat starts its dice first hit the table: when
 * its sound goes. At once under reduced motion, which sets them down. */
export function diceStrikeMs(durationMs: number, reduced: boolean): number {
  return reduced ? 0 : durationMs * THROW_SHARE * FIRST_STRIKE
}

/** mulberry32: a small seeded generator, the same numbers on every client. */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The die's outline: a d4 a triangle, a d6 a rounded square, a d8 a
 * diamond, a d10 a kite, a d12 a pentagon, anything else a hexagon. */
function shapeOf(sides: number): string {
  switch (sides) {
    case 4:
      return 'd4'
    case 6:
      return 'd6'
    case 8:
      return 'd8'
    case 10:
      return 'd10'
    case 12:
      return 'd12'
    default:
      return 'd20'
  }
}

/** "a d20", "two d6", "4d6" — what the caption calls the roll. */
function rollName(count: number, sides: number): string {
  if (count === 1) return `a d${sides}`
  return `${count}d${sides}`
}

export interface DiceThrow {
  readonly seq: number
  readonly sides: number
  readonly results: readonly number[]
  /** The planar die (rule 901.3a): one d6 whose faces are symbols, with no
   * number in `results`, and the face it shows. */
  readonly planar?: PlanarFace
  /** Who rolled, as the caption names them, and their seat colour class. */
  readonly who: string
  readonly seatClass: string
  /** Where the dice come from: an offset in px from the viewport's centre
   * (the roller's quadrant). */
  readonly from: { readonly x: number; readonly y: number }
  /** The beat, already at the viewer's speed. */
  readonly durationMs: number
  readonly reduced: boolean
}

export function throwDice(roll: DiceThrow): void {
  const random = seeded(roll.seq * 7919 + roll.sides * 31 + roll.results.length)
  const planar = roll.planar
  // The planar die is thrown as one die of six faces, its result the face.
  const shown = planar !== undefined ? [PLANAR_FACES.indexOf(planar)] : roll.results.slice(0, MAX_DICE_SHOWN)
  const total = roll.results.reduce((n, r) => n + r, 0)
  /** What a die shows for a result, and for a face it tumbles past. */
  const faceOf = (n: number): string => (planar === undefined ? String(n) : planarFaceGlyph(PLANAR_FACES[n] ?? 'blank'))
  const tumbled = (): number => (planar === undefined ? 1 : 0) + Math.floor(random() * roll.sides)

  const box = document.createElement('div')
  box.className = `dice-roll ${roll.seatClass}`
  box.dataset.rollSeq = String(roll.seq)
  // The dice are the roller's colour.
  box.style.setProperty('--die', `var(--${roll.seatClass})`)
  const caption = document.createElement('div')
  caption.className = 'dice-caption'
  caption.textContent = `${roll.who} rolls ${planar !== undefined ? 'the planar die' : rollName(roll.results.length, roll.sides)}`
  box.appendChild(caption)

  // Where they land: a loose cluster round the table's middle, one row of up
  // to six, spaced by the die's size.
  const size = Math.max(44, Math.min(84, window.innerWidth * 0.045))
  const perRow = Math.min(6, shown.length)
  const rows = Math.ceil(shown.length / perRow)
  const gap = size * 1.45
  const throwMs = roll.reduced ? 0 : roll.durationMs * THROW_SHARE
  const faces: { face: HTMLElement; result: number }[] = []

  shown.forEach((result, i) => {
    const row = Math.floor(i / perRow)
    const inRow = Math.min(perRow, shown.length - row * perRow)
    const col = i - row * perRow
    const landX = (col - (inRow - 1) / 2) * gap + (random() - 0.5) * size * 0.5
    const landY = (row - (rows - 1) / 2) * gap + (random() - 0.5) * size * 0.4
    const wrap = document.createElement('div')
    wrap.className = 'die-wrap'
    wrap.style.setProperty('--die-size', `${size}px`)
    wrap.style.left = `calc(50% + ${landX}px)`
    wrap.style.top = `calc(50% + ${landY}px)`
    const die = document.createElement('div')
    die.className = `die ${shapeOf(roll.sides)}${planar !== undefined ? ' planar' : ''}`
    const face = document.createElement('span')
    face.className = 'die-face'
    face.textContent = faceOf(roll.reduced ? result : tumbled())
    die.appendChild(face)
    // The die rides above its shadow: the wrap follows the spot on the table
    // under it, the shadow stays there, and `lift` carries the die up off it.
    const shadow = document.createElement('div')
    shadow.className = 'die-shadow'
    const lift = document.createElement('div')
    lift.className = 'die-lift'
    lift.appendChild(die)
    wrap.appendChild(shadow)
    wrap.appendChild(lift)
    box.appendChild(wrap)
    faces.push({ face, result })

    if (roll.reduced) return
    // From the roller's side, a little spread, to the landing spot: three
    // hops, each lower than the last, tumbling all the way and squashing as
    // it strikes. Height is the die lifting off its shadow, which shrinks and
    // fades under it; it was the die's scale, which on a flat shape read as
    // the die growing and shrinking where it stood (the user, 2026-11).
    const startX = roll.from.x - landX + (random() - 0.5) * size * 3
    const startY = roll.from.y - landY + (random() - 0.5) * size * 2
    const spin = (random() < 0.5 ? -1 : 1) * (540 + random() * 540)
    const settle = (random() - 0.5) * 30
    const at = (t: number) => ({ x: startX * (1 - t), y: startY * (1 - t) })
    const ground = (t: number) => `translate(${at(t).x}px, ${at(t).y}px)`
    // The table spot under the die: steady along the throw's line.
    wrap.animate(
      [
        { offset: 0, transform: ground(0), opacity: 0 },
        { offset: 0.08, opacity: 1 },
        { offset: FIRST_STRIKE, transform: ground(0.55) },
        { offset: 0.64, transform: ground(0.82) },
        { offset: 0.82, transform: ground(0.95) },
        { offset: 1, transform: 'translate(0px, 0px)', opacity: 1 },
      ],
      { duration: throwMs, fill: 'both' },
    )
    // How high it is at each beat, in die sizes: thrown in from above, then
    // each hop lower than the last.
    const heights: readonly (readonly [number, number, string])[] = [
      [0, 1.3, 'ease-in'],
      [FIRST_STRIKE, 0, 'ease-out'],
      [0.5, 0.75, 'ease-in'],
      [0.64, 0, 'ease-out'],
      [0.73, 0.3, 'ease-in'],
      [0.82, 0, 'ease-out'],
      [1, 0, 'linear'],
    ]
    lift.animate(
      heights.map(([offset, h, easing]) => ({ offset, transform: `translateY(${-h * size}px)`, easing })),
      { duration: throwMs, fill: 'both' },
    )
    shadow.animate(
      heights.map(([offset, h, easing]) => ({
        offset,
        // Higher: a smaller, fainter shadow, further below the die.
        transform: `scale(${1 - Math.min(0.55, h * 0.4)})`,
        opacity: 0.6 - Math.min(0.4, h * 0.3),
        easing,
      })),
      { duration: throwMs, fill: 'both' },
    )
    die.animate(
      [
        { offset: 0, transform: `rotate(${spin}deg)` },
        { offset: FIRST_STRIKE, transform: `rotate(${spin * 0.45}deg) scale(1.12, 0.86)` },
        { offset: 0.42, transform: `rotate(${spin * 0.4}deg)` },
        { offset: 0.64, transform: `rotate(${spin * 0.15}deg) scale(1.08, 0.9)` },
        { offset: 0.68, transform: `rotate(${spin * 0.12}deg)` },
        { offset: 0.82, transform: `rotate(${settle + spin * 0.03}deg) scale(1.04, 0.96)` },
        { offset: 1, transform: `rotate(${settle}deg)` },
      ],
      { duration: throwMs, fill: 'both' },
    )
  })

  document.body.appendChild(box)

  const land = () => {
    for (const { face, result } of faces) face.textContent = faceOf(result)
    box.classList.add('landed')
    if (planar !== undefined) {
      caption.textContent = `${roll.who} rolls the planar die: ${PLANAR_RESULT[planar]}`
      return
    }
    const extra = roll.results.length > shown.length ? ` (+${roll.results.length - shown.length} more)` : ''
    caption.textContent =
      roll.results.length === 1
        ? `${roll.who} rolls ${rollName(1, roll.sides)}: ${total}`
        : `${roll.who} rolls ${rollName(roll.results.length, roll.sides)}: ${roll.results.join(', ')}${extra} — ${total}`
  }

  if (roll.reduced) {
    land()
  } else {
    // The faces tumble through numbers until the dice come to rest, then
    // show what was rolled.
    const tumble = window.setInterval(() => {
      for (const { face } of faces) face.textContent = faceOf(tumbled())
    }, 70)
    window.setTimeout(() => {
      window.clearInterval(tumble)
      land()
    }, throwMs * 0.84)
  }

  const fadeMs = roll.durationMs * FADE_SHARE
  window.setTimeout(() => {
    box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fadeMs, fill: 'forwards' })
    window.setTimeout(() => box.remove(), fadeMs)
  }, roll.durationMs - fadeMs)
}
