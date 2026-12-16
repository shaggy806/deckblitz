/**
 * The kinds of change to a game that leave what its permanents *are* alone,
 * unless some card says otherwise: a permanent is tapped, damage is dealt, a
 * player's life changes, the next step begins. Between two changes of any
 * other kind, what was worked out about the board still holds, so a bot's
 * look-ahead keeps it across these (`keepComputedValues`, `characteristics.ts`).
 *
 * Two halves make that sound. What a kept value is worked out from is noted by
 * kind ({@link noteRead}): "creatures you control have flying as long as it's
 * your main phase" reads the step. And an event that changes nothing else
 * announces its kinds (`EVENT_CHANGES`), which drops what's kept only if
 * something in it read one of them.
 *
 * **What nobody has classified reads everything.** The three vocabularies a
 * static speaks — conditions, filters and counts — each have a table of what
 * their words read (`CONDITION_READS`, `CLAUSE_READS`, `COUNT_READS`), and a
 * word that isn't in its table counts as reading every kind here. So a new
 * condition or filter clause is right as it lands, only slower: list it once
 * it's known to read nothing but what a permanent is. A read of one of these
 * fields anywhere else in the layer fold needs a `noteRead` beside it.
 *
 * Pure: nothing imported but a type, so anything may use it.
 */
import type { GameEvent } from "./events.js";

export const CHANGE = {
  /** Whether a permanent is tapped. */
  tap: 1,
  /** Damage marked on a permanent, and who dealt what to whom this turn. */
  damage: 2,
  /** A player's life total. */
  life: 4,
  /** The turn's step. */
  step: 8,
  /** Who attacks and blocks whom. */
  combat: 16,
  /** Mana in a pool, and what it was spent on. */
  mana: 32,
  /** The journal, and what's tallied of the turn so far. */
  history: 64,
  /** What's on the stack, or waiting to be put there. */
  stack: 128,
  /** An ability has left the stack, or stopped waiting to go on it: what it
   * held off (a Saga's sacrifice, a state trigger) may now come. */
  unstacked: 256,
} as const;

/** Every kind at once: what something unclassified is taken to read. */
export const ANY_CHANGE = 511;

/**
 * The kinds after which a check of state-based actions may find something to
 * do (`Game.isSettled`): a creature damaged, a player's life changed, one
 * attacking that shouldn't be, a Saga's last chapter done. The others matter
 * to it only through what a card says, which its reads note.
 */
export const UNSETTLING = CHANGE.damage | CHANGE.life | CHANGE.combat | CHANGE.unstacked;

const FOUGHT = CHANGE.combat | CHANGE.history;

/**
 * The events that announce a small change: all that has changed since the last
 * announcement is of these kinds. **An event left out announces everything**,
 * so one belongs here only if whatever writes the state before emitting it
 * writes nothing else, or announces what else it writes itself. A permanent
 * arriving, leaving or changing hands, a counter, an effect: none of those is
 * small.
 */
export const EVENT_CHANGES: { readonly [T in GameEvent["type"]]?: number } = {
  "priority-passed": 0,
  "priority-received": 0,
  "choice-requested": 0,
  "step-began": CHANGE.step | CHANGE.mana,
  "step-skipped": CHANGE.step,
  "permanent-tapped": CHANGE.tap | CHANGE.history,
  "permanent-untapped": CHANGE.tap,
  "untap-step-untapped": CHANGE.tap,
  "permanent-tapped-for-mana": CHANGE.tap | CHANGE.mana | CHANGE.history,
  "creature-tapped-for": CHANGE.tap | CHANGE.history,
  "mana-added": CHANGE.mana | CHANGE.history,
  "mana-expended": CHANGE.mana | CHANGE.history,
  "mana-ability-resolved": CHANGE.mana | CHANGE.history,
  "life-changed": CHANGE.life | CHANGE.history,
  "life-paid": CHANGE.life | CHANGE.history,
  "damage-dealt": CHANGE.damage | CHANGE.history,
  "damage-prevented": CHANGE.damage | CHANGE.history,
  "damage-cleared": CHANGE.damage,
  "attacker-declared": FOUGHT,
  "attackers-declared": FOUGHT,
  "attacked-alone": FOUGHT,
  "player-attacked": FOUGHT,
  "planeswalker-attacked": FOUGHT,
  "blocker-declared": FOUGHT,
  "attacker-blocked": FOUGHT,
  "attackers-blocked": FOUGHT,
  "attacker-unblocked": FOUGHT,
  "player-attacked-unblocked": FOUGHT,
  "ability-triggered": CHANGE.stack | CHANGE.history,
  "ability-activated": CHANGE.stack | CHANGE.history,
  "ability-resolved": CHANGE.stack | CHANGE.unstacked | CHANGE.history,
  "trigger-removed": CHANGE.stack | CHANGE.unstacked | CHANGE.history,
  "object-targeted": CHANGE.stack | CHANGE.history,
  "player-targeted": CHANGE.stack | CHANGE.history,
  "targets-chosen": CHANGE.stack | CHANGE.history,
};

/** How many kept values are being worked out, one inside another. */
let working = 0;
/** The kinds read while working out everything kept so far. */
let read = 0;

/** Note that what's being worked out read something of these kinds. */
export function noteRead(kinds: number): void {
  if (working > 0) read |= kinds;
}

/** Whether a value that will be kept is being worked out, so that its reads
 * are worth noting. */
export function workingOut(): boolean {
  return working > 0;
}

/** A value that will be kept is being worked out, until {@link workedOut}. */
export function startWorkingOut(): void {
  working += 1;
}

export function workedOut(): void {
  working -= 1;
}

/** The kinds that what's kept was worked out from. */
export function kindsRead(): number {
  return read;
}

/** Nothing is kept any more, so nothing has been read for it. */
export function forgetReads(): void {
  read = 0;
}

/**
 * What a description reads, by the fields it has: each one's kinds from
 * `table` (or as it works them out from the field), and every kind for a field
 * the table doesn't list. Kept per description, which is a card's and never
 * changes.
 */
export function readsByField(
  table: Readonly<Record<string, number | ((value: unknown) => number)>>,
): (spec: object) => number {
  const known = new WeakMap<object, number>();
  return (spec) => {
    const before = known.get(spec);
    if (before !== undefined) return before;
    let kinds = 0;
    for (const [field, value] of Object.entries(spec)) {
      if (value === undefined) continue;
      const reads = table[field] ?? ANY_CHANGE;
      kinds |= typeof reads === "number" ? reads : reads(value);
    }
    known.set(spec, kinds);
    return kinds;
  };
}
