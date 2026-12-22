import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

const FOR_EACH_COLOR =
  "During your turn, for each color, you may cast a spell of that color from your graveyard. If a spell cast this way would be put into a graveyard, exile it instead. If you cast a permanent spell this way, it enters with a finality counter on it.";
const MANA = "When chaos ensues, add {W}{U}{B}{R}{G}. Spend this mana only to cast spells from your graveyard.";

/** Muldrotha's permission with colors for permanent types: one spell of each color a turn, a
 * multicolored one spending the one of its colors its caster names. A colorless spell has no
 * color to be cast for. */
export default defineCard({
  name: "Neon Graveyard",
  colors: [],
  types: ["plane"],
  subtypes: ["Las Vegas"],
  text: `${FOR_EACH_COLOR}\n${MANA}`,
  static: [
    {
      affects: { scope: "self" },
      mayPlay: {
        from: "graveyard",
        filter: {},
        yourTurnOnly: true,
        perColor: true,
        exileAfter: true,
        entersWith: { kind: "finality", amount: 1 },
      },
      text: FOR_EACH_COLOR,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "add-mana",
        mana: { all: ["W", "U", "B", "R", "G"] },
        amount: 1,
        spendOnly: { castFrom: { zones: ["graveyard"], yours: true }, text: "Spend this mana only to cast spells from your graveyard." },
      },
      resolve: null,
      text: MANA,
    },
  ],
});
