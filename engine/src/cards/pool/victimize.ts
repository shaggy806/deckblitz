import { defineCard } from "../define.js";
import { distinctTargets } from "../helpers.js";

export default defineCard({
  name: "Victimize",
  manaCost: "{2}{B}",
  colors: ["B"],
  types: ["sorcery"],
  text:
    "Choose two target creature cards in your graveyard. Sacrifice a creature. " +
    "If you do, return the chosen cards to the battlefield tapped.",
  targets: distinctTargets(2, { kind: "card-in-graveyard", whose: "you", filter: { type: "creature" } }),
  // Not a cost: "The creature you sacrifice isn't chosen until Victimize
  // resolves", then "you must sacrifice a creature if able" (its rulings). The
  // chosen cards return in one instruction, so they leave the graveyard
  // together, and a "whenever one or more cards leave your graveyard" trigger
  // fires once.
  effect: {
    kind: "sequence",
    effects: [
      { kind: "sacrifice", who: "you", filter: { type: "creature" }, count: 1 },
      {
        kind: "conditional",
        condition: { kind: "this-way", what: "sacrificed", who: "you" },
        then: {
          kind: "sequence",
          simultaneous: true,
          effects: [
            { kind: "put-onto-battlefield", target: 0, enterTapped: true },
            { kind: "put-onto-battlefield", target: 1, enterTapped: true },
          ],
        },
      },
    ],
  },
});
