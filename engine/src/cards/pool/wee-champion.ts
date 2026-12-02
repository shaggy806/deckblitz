import { defineCard } from "../define.js";

// "Place" is "put" (Unfinity's wording; rule 123.3).
export default defineCard({
  name: "Wee Champion",
  manaCost: "{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Minotaur", "Child", "Guest"],
  power: 0,
  toughness: 1,
  text: "Whenever you place a sticker, this creature gets +1/+1 until end of turn. If it's an art sticker, instead put a +1/+1 counter on this creature.",
  triggered: [
    {
      trigger: { on: "event", event: "puts-sticker", by: "you" },
      targets: [],
      resolve: null,
      effect: {
        kind: "conditional",
        condition: { kind: "trigger-sticker", sticker: "art" },
        then: { kind: "add-counter", target: "source", counter: "+1/+1", amount: 1 },
        else: { kind: "modify-pt", target: "source", power: 1, toughness: 1, duration: "end-of-turn" },
      },
      text: "Whenever you place a sticker, this creature gets +1/+1 until end of turn. If it's an art sticker, instead put a +1/+1 counter on this creature.",
    },
  ],
});
