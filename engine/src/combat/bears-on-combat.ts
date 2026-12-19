/**
 * Which casts and activations bear on a combat: could change how much combat
 * damage is dealt, or what another player has on the battlefield.
 *
 * A room keeps the declare-blockers window for a player who has one,
 * whatever their passing settings (`Game.canChangeCombat`; the user,
 * 2026-12-19: an unblocked attacker went in one damage short, the window
 * passed with Agent Phil Coulson's "{T}: Put a +1/+1 counter on each other
 * Hero you control" unused). What those settings were made to pass is left
 * out: mana, cards, a fetch land's search, a token for later.
 */

import type { CardDefinition } from "../cards/define.js";
import type { EffectSpec } from "../effects.js";

/**
 * The effect kinds that count, wherever they sit in an effect (under a
 * sequence, a mode, a "may", a delayed trigger): damage and its prevention,
 * a permanent's size, counters and abilities, what leaves the battlefield or
 * changes hands, what taps, untaps or leaves combat. A set and not a total
 * table: a kind added later reads as not bearing until it is listed here.
 */
const BEARS: ReadonlySet<EffectSpec["kind"]> = new Set<EffectSpec["kind"]>([
  // Damage, and what stops or turns it.
  "damage",
  "damage-all",
  "damage-divided",
  "damage-divided-evenly",
  "each-deals-damage",
  "creatures-damage-controllers",
  "damage-by-toughness",
  "damage-cant-be-prevented",
  "fight",
  "created-tokens-fight",
  "prevent-damage",
  "prevent-damage-divided",
  "prevent-damage-to-you",
  "prevent-damage-from-chosen-source",
  "prevent-all-combat-damage",
  "replacement-effect",
  "heal",
  "regenerate",
  "regenerate-all",
  "cant-regenerate",
  // A permanent's size, counters and abilities.
  "modify-pt",
  "modify-pt-all",
  "switch-pt",
  "double-pt-all",
  "add-counter",
  "add-counter-all",
  "remove-counter",
  "remove-counter-all",
  "remove-counters",
  "move-counters",
  "put-counters-of",
  "double-counters",
  "double-counters-all",
  "another-counter-of-each-kind",
  "counters-divided",
  "counters-distributed",
  "proliferate",
  "bolster",
  "blight",
  "amass",
  "monstrosity",
  "connive",
  "explore",
  "grant-keyword",
  "grant-keyword-all",
  "grant-toxic",
  "grant-protection",
  "grant-triggered",
  "grant-triggered-all",
  "grant-activated",
  "grant-activated-all",
  "grant-static",
  "timed-static",
  "attach",
  "unattach",
  "transform",
  "flip",
  "turn-face-up",
  "turn-face-down",
  "become-copy",
  "suspect",
  // What leaves the battlefield, or changes hands.
  "destroy",
  "destroy-all",
  "exile",
  "exile-all",
  "exile-if-dies-this-turn",
  "sacrifice",
  "sacrifice-target",
  "sacrifice-all",
  "sacrifice-all-but",
  "return-to-hand",
  "return-to-hand-all",
  "put-on-library",
  "put-on-libraries",
  "put-on-bottom-of-library",
  "shuffle-into-library",
  "flicker",
  "phase-out",
  "gain-control",
  "gain-control-all",
  "exchange-control",
  "exchange-control-all",
  "rotate-control",
  // Tapping, untapping, and the combat itself.
  "tap",
  "tap-all",
  "untap",
  "untap-all",
  "skip-next-untap",
  "detain",
  "goad",
  "restrict",
  "prohibit",
  "remove-from-combat",
  "become-blocked",
  "block-attacker",
  "enter-blocking",
  "reselect-attack",
  "assign-as-though-unblocked",
  "assigns-no-combat-damage",
  "ninjutsu",
]);

/** Whether anything in `value` (an effect, or a list of them) is of a kind
 * that bears on a combat: every nested effect is looked at. */
export function bearsOnCombat(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(bearsOnCombat);
  if (value === null || typeof value !== "object") return false;
  const kind = (value as { readonly kind?: unknown }).kind;
  if (typeof kind === "string" && (BEARS as ReadonlySet<string>).has(kind)) return true;
  return Object.values(value).some(bearsOnCombat);
}

/**
 * Whether casting `def` bears on a combat by what it does: an instant's or
 * sorcery's own effect, and for a permanent an enters trigger of its own,
 * which may be the removal the card is played for. (A spell with a target on
 * the battlefield, an Aura among them, counts by that target: `Game.canChangeCombat`.)
 */
export function castBearsOnCombat(def: CardDefinition): boolean {
  if (bearsOnCombat(def.effect)) return true;
  if (def.types.every((type) => type === "instant" || type === "sorcery")) return false;
  return def.triggered.some(
    (ability) =>
      ability.trigger.on === "enters-battlefield" &&
      (ability.trigger.who === undefined || ability.trigger.who === "self") &&
      bearsOnCombat(ability.effect),
  );
}
