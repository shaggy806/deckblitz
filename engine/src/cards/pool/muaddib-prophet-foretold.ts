import { defineCard } from "../define.js";

// EDHREC rank 19233.

export default defineCard({
  name: "Muad'Dib, Prophet Foretold",
  manaCost: "{G}{U}{R}",
  colors: ["U", "R", "G"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Human", "Noble", "Warrior"],
  power: 3,
  toughness: 3,
  looksAtOwnLibraryTop: true,
  text: "You may look at the top card of your library any time.\nLandfall — Whenever a land you control enters, you may mill a card.\nDelirium — As long as there are four or more card types among cards in your graveyard, you may play the top card of your library.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "you-control", filter: { type: "land" } },
      targets: [],
      effect: {
        kind: "may",
        prompt: "Mill a card?",
        effect: { kind: "mill", target: "you", amount: 1 },
      },
      resolve: null,
      text: "Landfall — Whenever a land you control enters, you may mill a card.",
    },
  ],
  static: [
    {
      affects: { scope: "self" },
      condition: { kind: "delirium" },
      mayPlay: { from: "library-top", play: true },
      text: "Delirium — As long as there are four or more card types among cards in your graveyard, you may play the top card of your library.",
    },
  ],
});
