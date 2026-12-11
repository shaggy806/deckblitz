import { defineCard } from "../define.js";

// EDHREC rank 20200.

export default defineCard({
  name: "Princess Irulan Corrino",
  manaCost: "{1}{W}{U}{B}",
  colors: ["W", "U", "B"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Human", "Noble", "Advisor"],
  power: 3,
  toughness: 3,
  text: "Whenever you draw your second card each turn, you gain 2 life.\nWhenever an opponent draws their second card each turn, they lose 2 life.\n{T}: You and target opponent each draw two cards.",
  activated: [
    {
      cost: { mana: null, tap: true },
      targets: ["opponent"],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "draw", amount: 2 },
          { kind: "draw", amount: 2, target: 0 },
        ],
      },
      resolve: null,
      text: "{T}: You and target opponent each draw two cards.",
    },
  ],
  triggered: [
    {
      trigger: { on: "draws", who: "you", nthEachTurn: 2 },
      targets: [],
      effect: { kind: "gain-life", amount: 2 },
      resolve: null,
      text: "Whenever you draw your second card each turn, you gain 2 life.",
    },
    {
      trigger: { on: "draws", who: "opponent", nthEachTurn: 2 },
      targets: [],
      effect: { kind: "lose-life", amount: 2, who: "trigger-controller" },
      resolve: null,
      text: "Whenever an opponent draws their second card each turn, they lose 2 life.",
    },
  ],
});
