import { defineCard } from "../define.js";

// Not targeted (the ruling): Drop of Honey's shape, the creature with the
// least toughness among every creature on the battlefield, its controller
// choosing among those tied as the ability resolves.
const UPKEEP =
  "At the beginning of your upkeep, this artifact deals 2 damage to the creature with the least toughness. If two or more creatures are tied for least toughness, you choose one of them.";

export default defineCard({
  name: "Purging Scythe",
  manaCost: "{5}",
  colors: [],
  types: ["artifact"],
  text: UPKEEP,
  triggered: [
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: {
        kind: "choose-permanents",
        filter: {
          type: "creature",
          greatestInZone: { of: "toughness", among: { type: "creature" }, least: true },
        },
        upTo: 1,
        min: 1,
        then: { kind: "damage", amount: 2, target: 0 },
        prompt: "Choose a creature with the least toughness to deal 2 damage to",
      },
      resolve: null,
      text: UPKEEP,
    },
  ],
});
