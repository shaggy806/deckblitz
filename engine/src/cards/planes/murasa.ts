import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA.

export default defineCard({
  name: "Murasa",
  colors: [],
  types: ["plane"],
  subtypes: ["Zendikar"],
  text: "Whenever a nontoken creature enters, its controller may search their library for a basic land card, put it onto the battlefield tapped, then shuffle.\nWhenever chaos ensues, target land becomes a 4/4 creature that's still a land.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "any", filter: { type: "creature", token: false } },
      targets: [],
      // "Its controller may search": theirs to choose and to search.
      effect: {
        kind: "each-player-may",
        who: "trigger-controller",
        prompt: "Search your library for a basic land card?",
        effect: { kind: "search-library", filter: { type: "land", supertype: "basic" }, destination: "battlefield", enterTapped: true, min: 0, max: 1 },
      },
      resolve: null,
      text: "Whenever a nontoken creature enters, its controller may search their library for a basic land card, put it onto the battlefield tapped, then shuffle.",
    },
    {
      trigger: CHAOS,
      targets: ["land"],
      effect: { kind: "become", target: 0, power: 4, toughness: 4, addTypes: ["creature"], duration: "permanent" },
      resolve: null,
      text: "Whenever chaos ensues, target land becomes a 4/4 creature that's still a land.",
    },
  ],
});
