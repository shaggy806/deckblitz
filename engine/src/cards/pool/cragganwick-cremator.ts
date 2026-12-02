import { defineCard } from "../define.js";

// EDHREC rank 28676.
//
// The target is chosen as the trigger goes on the stack (rule 603.3d), before
// the discard, and with it gone nothing is discarded (608.2b); the damage is
// the discarded creature card's power where it went (a public zone: its
// printed power, or a characteristic-defining one as it works there, rule
// 604.3) — Aether Rift's discard and condition, Stitcher Geralf's this-way
// power sum.
//
// Rulings:
//   Cragganwick Cremator deals damage equal to the discarded creature card's
//   power as it exists in your graveyard.
//   If the target player or planeswalker is an illegal target by the time
//   the ability tries to resolve, the ability won't resolve. You won't
//   discard a card.

const TEXT =
  "When this creature enters, discard a card at random. If you discard a creature card this way, this creature deals damage equal to that card's power to target player or planeswalker.";

export default defineCard({
  name: "Cragganwick Cremator",
  manaCost: "{2}{R}{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Giant", "Shaman"],
  power: 5,
  toughness: 4,
  text: TEXT,
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: ["player-or-planeswalker"],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "discard", target: "you", amount: 1, random: true },
          {
            kind: "conditional",
            condition: { kind: "this-way", what: "discarded", filter: { type: "creature" } },
            then: {
              kind: "damage",
              amount: { aggregate: "sum", of: "power", filter: { type: "creature" }, in: { thisWay: "discarded" } },
              target: 0,
            },
          },
        ],
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
