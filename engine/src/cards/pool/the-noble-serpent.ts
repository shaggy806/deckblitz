import { defineCard } from "../define.js";
import { SEA_MONSTER_SUBTYPES } from "../helpers.js";

// EDHREC rank 29733.

export default defineCard({
  name: "The Noble Serpent",
  manaCost: "{5}{B}{G}{U}",
  colors: ["U", "B", "G"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Serpent", "Noble"],
  power: 7,
  toughness: 9,
  text: "At the beginning of your first upkeep, if The Noble Serpent is in your command zone, mill four cards.\nAt the beginning of your end step, return target sea monster creature card from your graveyard to the battlefield. (Krakens, Leviathans, Octopuses, Serpents, and Whales are sea monsters.)",
  triggered: [
    {
      // Works from the command zone (rule 113.6), and only there: "your first
      // upkeep" is your first turn's (your turns taken this game, 1).
      fromCommandZone: true,
      condition: {
        kind: "all",
        of: [
          { kind: "source-zone", zones: ["command"], sameObject: true },
          { kind: "turns-taken", atMost: 1 },
        ],
      },
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: { kind: "mill", target: "you", amount: 4 },
      resolve: null,
      text: "At the beginning of your first upkeep, if The Noble Serpent is in your command zone, mill four cards.",
    },
    {
      trigger: { on: "step-begins", step: "end", who: "you" },
      targets: [
        { kind: "card-in-graveyard", whose: "you", filter: { type: "creature", subtypes: SEA_MONSTER_SUBTYPES } },
      ],
      effect: { kind: "put-onto-battlefield", target: 0 },
      resolve: null,
      text: "At the beginning of your end step, return target sea monster creature card from your graveyard to the battlefield.",
    },
  ],
});
