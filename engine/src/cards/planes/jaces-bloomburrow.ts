import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. "It bites" is its reminder text: the creature deals damage
// equal to its power, the source of that damage. The bite is a delayed trigger of the plane's
// (rule 603.7g), so it still comes once the plane has been left, or if the creature has no
// abilities.

const EVADE_TEXT = "Creatures you control with power 4 or greater can't be blocked by creatures with lesser power.";
const BITE_TEXT = "When that creature enters, it bites target creature an opponent controls.";
const BITE_REMINDER = "(It deals damage equal to its power to that creature.)";
const COST_TEXT =
  "As an additional cost to cast creature spells, you may pay {3}. If you do, when that creature enters, it bites target creature an opponent controls.";
const CHAOS_TEXT =
  "Whenever chaos ensues, each creature your opponents control has base power and toughness 1/1 until end of turn.";

export default defineCard({
  name: "Jace's Bloomburrow",
  colors: [],
  types: ["plane"],
  subtypes: ["Bloomburrow"],
  text: `${EVADE_TEXT}\n${COST_TEXT} ${BITE_REMINDER}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "filter", filter: { type: "creature", controlledBy: "you", power: { op: "gte", n: 4 } } },
      restrictions: [{ kind: "cant-be-blocked", byLesserPower: true }],
      text: EVADE_TEXT,
    },
    {
      affects: { scope: "self" },
      grantsToSpells: {
        filter: { type: "creature" },
        optionalCost: {
          mana: "{3}",
          whenEnters: {
            targets: ["creature-an-opponent-controls"],
            effect: { kind: "damage", amount: { powerOf: "trigger-object" }, target: 0, from: "trigger-object" },
            text: BITE_TEXT,
          },
        },
      },
      text: COST_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "become",
        filter: { type: "creature", controlledBy: "opponent" },
        power: 1,
        toughness: 1,
        duration: "end-of-turn",
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
