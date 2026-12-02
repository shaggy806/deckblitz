import { defineCard } from "../define.js";

// "Stickered" (rule 123.4): any permanent you control with a sticker of any
// kind on it, this one included.
export default defineCard({
  name: "Croakid Amphibonaut",
  manaCost: "{4}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Frog", "Guest"],
  power: 4,
  toughness: 3,
  text: "This creature has flying as long as you control a stickered permanent.",
  static: [
    {
      affects: { scope: "self" },
      condition: { kind: "controls", filter: { stickered: true }, atLeast: 1, countsSelf: true },
      grantKeywords: ["flying"],
      text: "This creature has flying as long as you control a stickered permanent.",
    },
  ],
});
