import { defineCard } from "../define.js";

// "Stickered" (rule 123.4): any permanent you control with a sticker of any
// kind on it, this one included.
export default defineCard({
  name: "Scared Stiff",
  manaCost: "{2}{B}",
  colors: ["B"],
  types: ["creature"],
  subtypes: ["Zombie", "Coward", "Guest"],
  power: 3,
  toughness: 2,
  text: "This creature has menace as long as you control a stickered permanent.",
  static: [
    {
      affects: { scope: "self" },
      condition: { kind: "controls", filter: { stickered: true }, atLeast: 1, countsSelf: true },
      grantKeywords: ["menace"],
      text: "This creature has menace as long as you control a stickered permanent.",
    },
  ],
});
