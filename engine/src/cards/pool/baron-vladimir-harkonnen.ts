import { defineCard } from "../define.js";

// EDHREC rank 29736.

export default defineCard({
  name: "Baron Vladimir Harkonnen",
  manaCost: "{3}{U}{B}{R}",
  colors: ["U", "B", "R"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Human", "Noble"],
  power: 3,
  toughness: 5,
  text: "Whenever an opponent sacrifices a nontoken creature, you draw a card.\n{T}, Sacrifice another legendary creature: Target opponent sacrifices a nontoken creature of their choice and loses 3 life.",
  activated: [
    {
      cost: {
        mana: null,
        tap: true,
        sacrifice: { filter: { supertype: "legendary", type: "creature" } },
      },
      targets: ["opponent"],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "sacrifice", who: "target", filter: { token: false, type: "creature" }, count: 1 },
          { kind: "lose-life", amount: 3, target: 0 },
        ],
      },
      resolve: null,
      text: "{T}, Sacrifice another legendary creature: Target opponent sacrifices a nontoken creature of their choice and loses 3 life.",
      otherOnly: true,
    },
  ],
  triggered: [
    {
      trigger: { on: "sacrifice", who: "opponent", filter: { token: false, type: "creature" } },
      targets: [],
      effect: { kind: "draw", amount: 1 },
      resolve: null,
      text: "Whenever an opponent sacrifices a nontoken creature, you draw a card.",
    },
  ],
});
