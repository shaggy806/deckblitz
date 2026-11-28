import { defineCard } from "../define.js";

// EDHREC rank 31201.
//
// "If this creature didn't attack this turn" is the intervening if (rule 603.4); "unless it came
// under your control this turn" is read as the ability resolves — `controlledSinceTurnBegan`,
// which holds for a permanent its controller has held since the turn began and fails for one
// that entered or changed control since (as it last existed, if it has left).

const TEXT =
  "At the beginning of your end step, if this creature didn't attack this turn, it deals 2 damage to you unless it came under your control this turn.";

export default defineCard({
  name: "Erg Raiders",
  manaCost: "{1}{B}",
  colors: ["B"],
  types: ["creature"],
  subtypes: ["Human", "Warrior"],
  power: 2,
  toughness: 3,
  text: TEXT,
  triggered: [
    {
      trigger: { on: "step-begins", step: "end", who: "you" },
      condition: { kind: "source", filter: { attackedThisTurn: false } },
      targets: [],
      effect: {
        kind: "conditional",
        condition: { kind: "source", filter: { controlledSinceTurnBegan: true } },
        then: { kind: "damage", amount: 2, who: "you" },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
