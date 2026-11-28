import { defineCard } from "../define.js";

// Torment (TOR). No rulings.
//
// "Loses protection from black" takes every instance of protection from
// black it had before (rule 613.7), and only those: "protection from black
// and from red" is two separate abilities (rule 702.16g), and "protection
// from each color" one per colour (702.16h), so the others stay. A grant of
// protection from black after this resolves gives it back.

const SAC_TEXT = "Sacrifice this creature: Target creature loses protection from black until end of turn.";

export default defineCard({
  name: "Cephalid Snitch",
  manaCost: "{1}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Octopus", "Wizard"],
  power: 1,
  toughness: 1,
  text: SAC_TEXT,
  activated: [
    {
      cost: { mana: null, tap: false, sacrifice: "self" },
      targets: ["creature"],
      effect: { kind: "become", target: 0, loseKeywords: ["protection-from-black"], duration: "end-of-turn" },
      resolve: null,
      text: SAC_TEXT,
    },
  ],
});
