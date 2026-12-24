import { defineCard } from "../define.js";
import type { EffectSpec } from "../../effects.js";

/** The spell's own delayed trigger, watching the creature (rule 603.7d): nothing is given to the creature,
 * so it losing its abilities or changing hands takes nothing away. "…to a player or planeswalker": one
 * damage event has one recipient, so a trigger per kind of recipient fires exactly once per hit, for that
 * hit's amount (The Reaver Cleaver's shape). */
const drawFor = (to: "player" | "planeswalker"): EffectSpec => ({
  kind: "delayed-trigger",
  at: { whenever: { on: "deals-damage", who: "self", combat: true, to }, watching: 0 },
  effect: { kind: "draw", amount: { triggerValue: true } },
  text: "Whenever that creature deals combat damage to a player or planeswalker this turn, draw that many cards.",
});

export default defineCard({
  name: "Hunter's Insight",
  manaCost: "{2}{G}",
  colors: ["G"],
  types: ["instant"],
  text: "Choose target creature you control. Whenever that creature deals combat damage to a player or planeswalker this turn, draw that many cards.",
  targets: ["creature-you-control"],
  effect: { kind: "sequence", effects: [drawFor("player"), drawFor("planeswalker")] },
});
