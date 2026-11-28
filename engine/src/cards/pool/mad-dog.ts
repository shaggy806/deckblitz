import { defineCard } from "../define.js";

// EDHREC rank 29717.
//
// Rulings:
//   A creature "comes under your control" if it enters the battlefield under your control or if
//     you gain control of it while it's already on the battlefield.
//
// "Didn't attack or come under your control this turn" is neither: `controlledSinceTurnBegan`
// holds for a permanent its controller has held since the turn began, and fails for one that
// entered or changed control since.

const TEXT =
  "At the beginning of your end step, if this creature didn't attack or come under your control this turn, sacrifice it.";

export default defineCard({
  name: "Mad Dog",
  manaCost: "{1}{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Dog"],
  power: 2,
  toughness: 2,
  text: TEXT,
  triggered: [
    {
      trigger: { on: "step-begins", step: "end", who: "you" },
      condition: { kind: "source", filter: { attackedThisTurn: false, controlledSinceTurnBegan: true } },
      targets: [],
      effect: { kind: "sacrifice-source" },
      resolve: null,
      text: TEXT,
    },
  ],
});
