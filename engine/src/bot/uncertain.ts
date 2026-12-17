// What a move is worth when what it does is chance: which card comes off the
// top of our own library (Ureni of the Unwritten, Famished Worldsire, cascade,
// discover), or a die or a coin. A player can't know how it will come out, and
// neither may the bot: its library is dealt afresh each turn
// (`determinize.ts`). But one deal is one guess. On Ureni, against a sure play
// six points better or worse, one deal picked the right one 51 to 70% of the
// time where it was close, the median of five 55 to 85%, their mean 95 to 100%
// (2026-12-16, `docs/bot-gaps.md`; the user: "Build the averaging over several
// shuffles"). The median says nothing of how good a hit is.
//
// Read as the mean, then, of several deals (`meanOf`), each held within
// {@link LUCK_BOUND} of the middle one: a win in one deal of five is worth
// something and isn't a won game.

/** The deals an uncertain move is always weighed over, and the most it is
 * while it stands close to the best move so far. */
export const DEALS = 5;
export const DEALS_MOST = 10;

/** How far one deal's value may stand from the middle one's. */
const LUCK_BOUND = 40;

const RANDOM: ReadonlySet<unknown> = new Set(["discover", "cascade", "roll-dice", "flip-coin", "flip", "choose-random-card"]);
const OWN_TOP: ReadonlySet<unknown> = new Set(["reveal-until", "reveal-until-count", "impulse-exile", "reveal-top", "exile-from-library"]);

/**
 * Whether what `effect` does turns on chance, anywhere in its tree: the order
 * of its controller's own library, a die or a coin. Not a look that puts what
 * it finds in hand (Impulse) or back on the library: one unseen card there is
 * much like another, and each deal is a simulation more.
 */
export function leftToChance(effect: unknown): boolean {
  if (effect === null || typeof effect !== "object") return false;
  if (Array.isArray(effect)) return effect.some(leftToChance);
  const node = effect as {
    readonly kind?: unknown;
    readonly whose?: unknown;
    readonly zone?: unknown;
    readonly destination?: unknown;
  };
  if (RANDOM.has(node.kind)) return true;
  if (node.whose === undefined) {
    if (OWN_TOP.has(node.kind)) return true;
    if (node.kind === "look-and-choose" && node.zone === "library" && (node.destination === "battlefield" || node.destination === "exile")) {
      return true;
    }
  }
  return Object.values(effect).some((value) => value !== null && typeof value === "object" && leftToChance(value));
}

/** Values read as one: their mean, the deal that stands nearest to it, and the
 * standard error of the mean. */
export interface Mean {
  readonly mean: number;
  /** The index of the value nearest the mean. */
  readonly nearest: number;
  /** The index of the median. */
  readonly middle: number;
  /** What `nearest`'s value is short of the mean by. */
  readonly luck: number;
  readonly error: number;
}

/**
 * The mean of `values` (`-Infinity` for a deal we don't live through), each
 * held to {@link LUCK_BOUND} of the median. Where the median itself is a lost
 * or a won game, that is the answer: more deals than not come to it.
 */
export function meanOf(values: readonly number[], decided: (index: number) => boolean = () => false): Mean {
  const order = values.map((_, i) => i).sort((a, b) => values[a]! - values[b]!);
  const middle = order[Math.floor((order.length - 1) / 2)]!;
  const median = values[middle]!;
  if (!Number.isFinite(median) || decided(middle)) return { mean: median, nearest: middle, middle, luck: 0, error: 0 };
  const held = values.map((v) => Math.min(median + LUCK_BOUND, Math.max(median - LUCK_BOUND, v)));
  const mean = held.reduce((sum, v) => sum + v, 0) / held.length;
  // A board to go on from: not one where the game ended.
  const nearest = order
    .filter((i) => Number.isFinite(values[i]!) && !decided(i))
    .reduce((best, i) => (Math.abs(held[i]! - mean) < Math.abs(held[best]! - mean) ? i : best), middle);
  const variance = held.length < 2 ? 0 : held.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (held.length - 1);
  return { mean, nearest, middle, luck: mean - values[nearest]!, error: Math.sqrt(variance / held.length) };
}
