/**
 * How much work the engine has done, in rough milliseconds: a clock that
 * reads the same on every machine.
 *
 * A bot's search can be stopped by a clock (`EvalBotOptions.timeBudgetMs`),
 * and on the wall clock a busier machine searches less, so the same seed no
 * longer plays the same game. Counted budgets replay, and take half an hour
 * over a board a clock would have answered in seconds. This is the clock with
 * neither fault: the engine counts five things it does ({@link WORK}), and the
 * counts, at what each was measured to cost, stand for time. They come within
 * about 15% of a simulation's real length, on boards of 28 permanents and of
 * 100 (2026-12-15: 7,124 simulations over ten boards). Pass
 * {@link workClock} as `EvalBotOptions.now`.
 *
 * Only differences mean anything: it counts every game in the process from
 * the first. And it is not part of any state: nothing in the rules may read it.
 */
const work = new Float64Array(1);

/**
 * What each thing counted stands for, in microseconds on the development PC:
 * not what it takes by itself, but with all that is done around it and not
 * counted. Fitted together, so change them together.
 */
export const WORK = {
  /** A permanent's characteristics worked out, not read from the cache. */
  stats: 16,
  /** An object copied with the state. */
  copied: 1.8,
  /** An event looked through for what triggers on it. */
  event: 80,
  /** A player's mana sources listed. */
  manaSources: 510,
  /** A card asked whether it could be cast one way. */
  castCheck: 87,
} as const;

/** Count work, in microseconds. */
export const noteWork = (microseconds: number): void => {
  work[0] = (work[0] ?? 0) + microseconds;
};

/** The work done so far in this process, in the milliseconds it would have
 * taken the development PC. */
export const workClock = (): number => (work[0] ?? 0) / 1000;
