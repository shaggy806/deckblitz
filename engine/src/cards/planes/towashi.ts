import type { TriggeredAbility } from "../../abilities.js";
import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. "You" is the planar controller (rule 901.6), whose creatures these are,
// so the draw is theirs too: a creature the plane gives the ability to is one
// they control. The ability is two triggers, each for its own kind of recipient
// (Psychic Frog's shape). Modified is rule 700.9.

const DRAW_TEXT = "Whenever this creature deals combat damage to a player or planeswalker, draw a card.";
const MODIFIED_TEXT =
  `Modified creatures you control have trample and "${DRAW_TEXT}" (Equipment, Auras you control, and counters are modifications.)`;
const CHAOS_TEXT =
  "Whenever chaos ensues, distribute three +1/+1 counters among one, two, or three target creatures you control.";

const drawOn = (to: "player" | "planeswalker"): TriggeredAbility => ({
  trigger: { on: "deals-damage", who: "self", to, combat: true },
  targets: [],
  effect: { kind: "draw", amount: 1 },
  resolve: null,
  text: DRAW_TEXT,
});

export default defineCard({
  name: "Towashi",
  colors: [],
  types: ["plane"],
  subtypes: ["Kamigawa"],
  text: `${MODIFIED_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "filter", filter: { type: "creature", controlledBy: "you", modified: true } },
      grantKeywords: ["trample"],
      grantsTriggered: [drawOn("player"), drawOn("planeswalker")],
      text: MODIFIED_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [{ kind: "any-number", of: "creature-you-control", min: 1, max: 3 }],
      divided: { total: 3, slot: 0, of: "+1/+1 counters" },
      effect: { kind: "counters-divided", from: 0, counter: "+1/+1" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
