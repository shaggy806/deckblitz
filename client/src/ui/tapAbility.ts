import type { VisibleObject } from 'engine/client'

/**
 * Whether a line of rules text is an activated ability with {T} in its cost
 * (rule 602.1: "[Cost]: [Effect]"). The cost is everything before the first
 * colon; a quote or a parenthesis there means the colon belongs to an
 * ability the card grants or explains (`Equipped creature has "{T}: …"`,
 * crew's reminder text), not one of its own.
 */
export function isTapAbilityLine(line: string): boolean {
  const colon = line.indexOf(':')
  if (colon < 0) return false
  const cost = line.slice(0, colon)
  if (/["“(]/.test(cost)) return false
  return cost.includes('{T}')
}

/** A station symbol opening its striation (rule 721.2): "8+ | Flying". */
const STATION_SYMBOL = /^(\d+)\+ \| /
/** A level symbol (rule 711.2): "LEVEL 2-6" or "LEVEL 7+". */
const LEVEL_SYMBOL = /^LEVEL (\d+)(?:-(\d+)|\+)$/
/** A class level bar (rule 716.2a): "{1}{R}: Level 2". */
const CLASS_LEVEL_BAR = /: Level (\d+)$/
/** Max speed (rule 702.178a): "Max speed — [ability]". */
const MAX_SPEED_LINE = /^Max speed — /

/**
 * The lines of `obj`'s text it has as abilities now. A station symbol's
 * striation (rule 721.2a) is its abilities only with that many charge
 * counters, and a level symbol's band (rule 711.2a) only at those levels;
 * each runs to the next symbol, so a line after one belongs to it. A class
 * level bar's section is its abilities from that level on (rule 716.2a); the
 * bar itself, an activated ability, it always has. A max
 * speed line (rule 702.178a) is an ability only while its controller's
 * speed is 4 (`speed`, `null` for none).
 */
export function linesItHas(obj: Pick<VisibleObject, 'text' | 'counters' | 'classLevel'>, speed: number | null): string[] {
  const out: string[] = []
  let inBand = true
  for (const line of obj.text.split('\n')) {
    const station = STATION_SYMBOL.exec(line)
    const level = LEVEL_SYMBOL.exec(line)
    if (station !== null) inBand = (obj.counters.charge ?? 0) >= Number(station[1])
    else if (level !== null) {
      const n = obj.counters.level ?? 0
      inBand = n >= Number(level[1]) && (level[2] === undefined || n <= Number(level[2]))
    }
    const bar = CLASS_LEVEL_BAR.exec(line)
    if (bar !== null) {
      out.push(line)
      inBand = (obj.classLevel ?? 1) >= Number(bar[1])
      continue
    }
    if (!inBand) continue
    if (MAX_SPEED_LINE.test(line) && speed !== 4) continue
    out.push(station !== null ? line.slice(station[0].length) : line)
  }
  return out
}

/**
 * A non-land permanent with a {T} ability of its own, as its rules text now
 * reads (abilities it was given, and none it lost — nor a station
 * striation, level band, class level or max speed line it hasn't reached: `linesItHas`):
 * its board tile wears a tap symbol while untapped (the user, 2026-11-24). A
 * land is left out, as every land taps for mana; a face-down permanent shows
 * no text. `speed` is its controller's (`PublicPlayerInfo.speed`).
 */
export function hasTapAbility(
  obj: Pick<VisibleObject, 'types' | 'text' | 'counters' | 'classLevel'>,
  speed: number | null = null,
): boolean {
  if (obj.types.includes('land')) return false
  return linesItHas(obj, speed).some(isTapAbilityLine)
}
