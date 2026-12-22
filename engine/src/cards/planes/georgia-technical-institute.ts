import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. A lowercase t is the letter T (as rule 123.6d has it of name
// stickers), and a token's name is its own (111.4: a Food is named "Food Token"). The first
// two lines name no player, so they reach everyone's spells and creatures.

const COST_TEXT = "Spells with the letter T in their names cost {1} less to cast.";
const TRAMPLE_TEXT = "Creatures with the letter T in their names have trample.";
const CHAOS_TEXT =
  "Whenever chaos ensues, this plane deals X damage to up to one target creature and you gain X life, where X is the number of Ts among names of permanents you control.";

const TS = { aggregate: "sum", of: { letterInName: "T" }, filter: { controlledBy: "you" } } as const;

export default defineCard({
  name: "Georgia Technical Institute",
  colors: [],
  types: ["plane"],
  subtypes: ["Atlanta"],
  text: `${COST_TEXT}\n${TRAMPLE_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      costModification: { applies: { nameHasLetter: "T" }, reduceGeneric: 1 },
      text: COST_TEXT,
    },
    {
      affects: { scope: "filter", filter: { type: "creature", nameHasLetter: "T" } },
      grantKeywords: ["trample"],
      text: TRAMPLE_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [{ kind: "optional", of: "creature" }],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "damage", amount: TS, target: 0 },
          { kind: "gain-life", amount: TS },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
