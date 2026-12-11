import { defineCard } from "../define.js";

// EDHREC rank 26593.

export default defineCard({
  name: "Padishah Emperor Shaddam IV",
  manaCost: "{5}{B}{B}",
  colors: ["B"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Human", "Noble"],
  power: 2,
  toughness: 4,
  text: "When Padishah Emperor Shaddam IV enters, you become the monarch.\nWhenever another nontoken creature dies while you're the monarch, you may pay 1 life. If you do, create a Treasure token.\nAt the beginning of your end step, destroy target creature with the greatest power among creatures your opponents control.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      effect: { kind: "become-monarch" },
      resolve: null,
      text: "When Padishah Emperor Shaddam IV enters, you become the monarch.",
    },
    {
      trigger: { on: "dies", who: "any", filter: { token: false, type: "creature" }, otherOnly: true },
      whileCondition: { kind: "monarch", who: "you" },
      targets: [],
      effect: {
        kind: "may",
        prompt: "Pay 1 life to create a Treasure token?",
        costLife: 1,
        effect: { kind: "create-token", token: "Treasure Token", count: 1 },
      },
      resolve: null,
      text: "Whenever another nontoken creature dies while you're the monarch, you may pay 1 life. If you do, create a Treasure token.",
    },
    {
      trigger: { on: "step-begins", step: "end", who: "you" },
      targets: [
        {
          kind: "permanent",
          whose: "opponent",
          filter: {
            type: "creature",
            greatestInZone: { of: "power", among: { type: "creature", controlledBy: "opponent" } },
          },
        },
      ],
      effect: { kind: "destroy", target: 0 },
      resolve: null,
      text: "At the beginning of your end step, destroy target creature with the greatest power among creatures your opponents control.",
    },
  ],
});
