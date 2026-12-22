import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. The first line names no caster, so it is every player's
// creature spells (Helm of Awakening's shape).

const COST_TEXT = "Creature spells cost {1} less to cast.";
const HASTE_TEXT = "Creatures you control have haste.";
const CHAOS_TEXT =
  "Whenever chaos ensues, until end of turn, creatures you control can't be blocked except by creatures with haste.";

export default defineCard({
  name: "Samut's Training Grounds",
  colors: [],
  types: ["plane"],
  subtypes: ["Amonkhet"],
  text: `${COST_TEXT}\n${HASTE_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      costModification: { applies: { type: "creature" }, reduceGeneric: 1 },
      text: COST_TEXT,
    },
    {
      affects: { scope: "filter", filter: { type: "creature", controlledBy: "you" } },
      grantKeywords: ["haste"],
      text: HASTE_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      // A rule for the rest of the turn: a creature that enters later is bound too (rule
      // 611.2c), and a blocker's haste is read as blockers are declared.
      effect: {
        kind: "restrict",
        filter: { type: "creature", controlledBy: "you" },
        restrictions: [{ kind: "cant-be-blocked", by: { notKeyword: "haste" } }],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
