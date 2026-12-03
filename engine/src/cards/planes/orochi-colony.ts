import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

export default defineCard({
  name: "Orochi Colony",
  colors: [],
  types: ["plane"],
  subtypes: ["Kamigawa"],
  text: "Whenever a creature you control deals combat damage to a player, you may search your library for a basic land card, put it onto the battlefield tapped, then shuffle.\nWhenever chaos ensues, target creature can't be blocked this turn.",
  triggered: [
    {
      trigger: { on: "deals-combat-damage-to-player", who: "you-control", filter: { type: "creature" } },
      targets: [],
      effect: {
        kind: "may",
        prompt: "Search your library for a basic land card?",
        effect: { kind: "search-library", filter: { type: "land", supertype: "basic" }, destination: "battlefield", enterTapped: true, min: 0, max: 1 },
      },
      resolve: null,
      text: "Whenever a creature you control deals combat damage to a player, you may search your library for a basic land card, put it onto the battlefield tapped, then shuffle.",
    },
    {
      trigger: CHAOS,
      targets: ["creature"],
      effect: { kind: "grant-keyword", target: 0, keyword: "unblockable", duration: "end-of-turn" },
      resolve: null,
      text: "Whenever chaos ensues, target creature can't be blocked this turn.",
    },
  ],
});
