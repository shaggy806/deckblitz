import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. Every player's artifacts are Foods (layer 4)
// and have the ability its reminder text spells out, as Ygra, Eater of All
// words it, a Food token its own as well. Sacrificing three Foods is a mana
// ability of the plane's (rule 605.1a), the planar controller's to activate.
// "Already" asks as the ability resolves, before anyone becomes the monarch.

const FOODS_TEXT = "Artifacts are Foods in addition to their other types";
const FOOD_ABILITY = "{2}, {T}, Sacrifice this artifact: You gain 3 life.";
const MANA_TEXT = "Sacrifice three Foods: Add {W}{U}{B}{R}{G}. Activate only once each turn and only during your turn.";
const MONARCH_TEXT = "Chaos: You become the Monarch. If you are already the Monarch, draw a card.";

export default defineCard({
  name: "The Food Court",
  colors: [],
  types: ["plane"],
  subtypes: ["Eldraine"],
  text: `${FOODS_TEXT} (They have "${FOOD_ABILITY}")\n${MANA_TEXT}\n${MONARCH_TEXT}`,
  static: [
    {
      affects: { scope: "filter", filter: { type: "artifact" } },
      addSubtypes: ["Food"],
      grantsActivated: [
        {
          cost: { mana: "{2}", tap: true, sacrifice: "self" },
          targets: [],
          effect: { kind: "gain-life", amount: 3 },
          resolve: null,
          text: FOOD_ABILITY,
        },
      ],
      text: `${FOODS_TEXT}.`,
    },
  ],
  activated: [
    {
      zone: "command",
      cost: { mana: null, tap: false, sacrifice: { filter: { subtype: "Food" }, count: 3 } },
      oncePerTurn: true,
      condition: { kind: "your-turn" },
      targets: [],
      effect: { kind: "add-mana", mana: { all: ["W", "U", "B", "R", "G"] }, amount: 1 },
      resolve: null,
      text: MANA_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "conditional",
        condition: { kind: "monarch", who: "you" },
        then: { kind: "draw", amount: 1 },
        else: { kind: "become-monarch" },
      },
      resolve: null,
      text: MONARCH_TEXT,
    },
  ],
});
