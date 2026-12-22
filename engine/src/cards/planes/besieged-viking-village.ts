import type { ActivatedAbility } from "../../abilities.js";
import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. Each creature has the boast ability itself (rule 702.142a), so its own
// controller activates it, on any player's turn it attacked.

const BOAST_TEXT =
  'All creatures have "Boast — {1}: Put a +1/+1 counter on this creature." (Activate only if that creature attacked this turn and only once each turn.)';
const CHAOS_TEXT =
  "Whenever chaos ensues, put an indestructible counter on target creature you control that attacked this turn.";

const BOAST: ActivatedAbility = {
  cost: { mana: "{1}", tap: false },
  targets: [],
  effect: { kind: "add-counter", target: "source", counter: "+1/+1", amount: 1 },
  resolve: null,
  text: "Boast — {1}: Put a +1/+1 counter on this creature.",
  boast: true,
};

export default defineCard({
  name: "Besieged Viking Village",
  colors: [],
  types: ["plane"],
  subtypes: ["Earth"],
  text: `${BOAST_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "all-creatures" },
      grantsActivated: [BOAST],
      text: BOAST_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [{ kind: "permanent", whose: "you", filter: { type: "creature", attackedThisTurn: true } }],
      effect: { kind: "add-counter", target: 0, counter: "indestructible", amount: 1 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
