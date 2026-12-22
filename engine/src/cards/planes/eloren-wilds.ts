import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. A triggered mana ability (rule 605.1b): the mana comes with the
// permanent's own, for whoever tapped it, and a permanent that made more than
// one type leaves them the pick.

const MANA_TEXT = "Whenever a player taps a permanent for mana, that player adds one mana of any type that permanent produced.";
const CHAOS_TEXT = "Whenever chaos ensues, target player can't cast spells until a player planeswalks.";

export default defineCard({
  name: "Eloren Wilds",
  colors: [],
  types: ["plane"],
  subtypes: ["Shandalar"],
  text: `${MANA_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "tapped-for-mana", who: "any" },
      targets: [],
      effect: { kind: "add-mana", mana: "produced", amount: 1 },
      resolve: null,
      text: MANA_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["player"],
      effect: {
        kind: "prohibit",
        prohibits: [{ act: "cast", who: { target: 0 } }],
        duration: "until-a-player-planeswalks",
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
