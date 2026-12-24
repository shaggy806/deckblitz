import { defineCard } from "../define.js";

// "One or more" is caused by every one of them (`batched`), so what doubles a
// trigger that a legendary creature's death causes (Gandalf the White) asks of
// them all.
export default defineCard({
  name: "Morbid Opportunist",
  manaCost: "{2}{B}",
  colors: ["B"],
  types: ["creature"],
  subtypes: ["Human", "Rogue"],
  power: 1,
  toughness: 3,
  text:
    "Whenever one or more other creatures die, draw a card. This ability triggers only once each turn.",
  triggered: [
    {
      trigger: { on: "dies", who: "any", filter: { type: "creature" }, otherOnly: true, batched: true },
      oncePerTurn: true,
      targets: [],
      effect: { kind: "draw", amount: 1 },
      resolve: null,
      text:
        "Whenever one or more other creatures die, draw a card. This ability triggers only once each turn.",
    },
  ],
});
