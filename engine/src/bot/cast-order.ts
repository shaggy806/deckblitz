/**
 * Which of the spells the quick bot would cast goes first.
 *
 * It was the dearest, which was hardly better than any of them: over 1,500
 * choices between two or more spells in its games with real decks, each option
 * scored by the search (`EvalBotController`, 2026-12-30), the dearest was 7.3
 * points short of the best on average, one taken at random 7.9, and what this
 * reads 5.1, on games it wasn't fitted to. The weights are that fit's, in the
 * search's own points, rounded: mana early on, a commander, a body by its size
 * rather than its price, and what a spell does as it resolves.
 *
 * Only an order: whether to cast a spell at all is `wouldCast`'s, and a board
 * wipe that is due goes before all of them (`wipeIsDue`).
 */
import type { CardDefinition, CardRegistry } from "../cards.js";
import { effectWorth } from "../effect-worth.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameState } from "../state.js";
import type { TargetRef } from "../target.js";
import { manaPerTurn, targetValue } from "../target-polarity.js";
import { roundOf } from "./features.js";
import { isRamp } from "./mulligan.js";

const POWER = 0.65;
const KEYWORD = 0.8;
const COMMANDER = 4;
/** Each mana a permanent makes a turn, and a spell that finds a land, in the
 * first round: less each round, and nothing from {@link LATE_ROUND}. */
const ROCK_EARLY = 5.75;
const DORK_EARLY = 2.75;
const RAMP_EARLY = 3;
const LATE_ROUND = 8;
/** A card's worth of what it does as it enters (`effectWorth`). */
const ENTERS = 0.9;
const TRIGGER = 1.1;
const STATIC = 0.85;
const ABILITY = 0.35;
/** An Equipment has nothing on it yet. */
const EQUIPMENT = -3.75;
const MANA_VALUE = 0.5;
/** What an instant or sorcery is aimed at of the opponents' (`targetValue`),
 * as far as their creatures are a danger to us. */
const AIMED = 0.3;

/** What a definition says of the order, whatever the board. */
interface Printed {
  readonly worth: number;
  /** Points in the first round for the mana it makes. */
  readonly early: number;
  readonly spell: boolean;
}

const printed = new WeakMap<CardDefinition, Printed>();

function printedOf(def: CardDefinition): Printed {
  const known = printed.get(def);
  if (known !== undefined) return known;
  const spell = def.types.includes("instant") || def.types.includes("sorcery");
  const creature = def.types.includes("creature");
  const mana = manaPerTurn(def);
  const upTo3 = (list: readonly unknown[]): number => (spell ? 0 : Math.min(3, list.length));
  const read: Printed = {
    worth:
      (creature ? POWER * (def.power ?? 0) + KEYWORD * def.keywords.length : 0) +
      TRIGGER * upTo3(def.triggered) +
      STATIC * upTo3(def.static) +
      (mana > 0 ? 0 : ABILITY * upTo3(def.activated)) +
      (def.subtypes.includes("Equipment") ? EQUIPMENT : 0) +
      MANA_VALUE * manaValue(parseManaCost(def.manaCost)),
    early: creature ? DORK_EARLY * mana : spell ? (isRamp(def) ? RAMP_EARLY : 0) : ROCK_EARLY * mana,
    spell,
  };
  printed.set(def, read);
  return read;
}

/** What `card` is worth casting before the others, with `targets` as the bot
 * would aim it. `danger` is what the opponents' creatures hit for, by what would
 * be a danger to us (1). */
export function castOrderWorth(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  card: ObjectId,
  name: string,
  targets: readonly (TargetRef | null)[],
  danger: () => number,
): number {
  if (!registry.has(name)) return 0;
  const def = registry.get(name);
  const { worth, early, spell } = printedOf(def);
  let out = worth;
  if (early > 0) out += (early * Math.max(0, LATE_ROUND - roundOf(state))) / (LATE_ROUND - 1);
  if (state.objects[card]?.zone === "command") out += COMMANDER;
  if (spell) {
    const aimed = targets.reduce((most, t) => {
      const theirs = t?.kind === "player" ? t.player !== me : t?.kind === "object" && state.objects[t.object]?.zone === "battlefield" && state.objects[t.object]?.controller !== me;
      return t !== null && theirs ? Math.max(most, targetValue(state, registry, t)) : most;
    }, 0);
    if (aimed > 0) out += AIMED * aimed * Math.min(1.5, danger() / 2);
  }
  for (const trigger of def.triggered) {
    if (trigger.trigger.on !== "enters-battlefield" || trigger.trigger.who !== "self") continue;
    const does = effectWorth(trigger.effect, { state, me, controller: me, targets: targets.map((t) => t ?? undefined), source: card, cards: registry });
    out += ENTERS * Math.max(-6, Math.min(6, does));
  }
  return out;
}
