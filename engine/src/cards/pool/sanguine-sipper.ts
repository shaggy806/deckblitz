import { defineCard } from "../define.js";

// "Stickered" (rule 123.4): any permanent you control with a sticker of any
// kind on it, this one included.
export default defineCard({
  name: "Sanguine Sipper",
  manaCost: "{1}{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Vampire", "Guest"],
  power: 3,
  toughness: 1,
  text: "This creature has lifelink as long as you control a stickered permanent.",
  static: [
    {
      affects: { scope: "self" },
      condition: { kind: "controls", filter: { stickered: true }, atLeast: 1, countsSelf: true },
      grantKeywords: ["lifelink"],
      text: "This creature has lifelink as long as you control a stickered permanent.",
    },
  ],
});
