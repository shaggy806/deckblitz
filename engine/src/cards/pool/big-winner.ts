import { defineCard } from "../define.js";

// "Stickered" (rule 123.4): any permanent you control with a sticker of any
// kind on it, this one included.
export default defineCard({
  name: "Big Winner",
  manaCost: "{3}{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Ogre", "Warrior", "Guest"],
  power: 5,
  toughness: 2,
  text: "This creature has trample as long as you control a stickered permanent.",
  static: [
    {
      affects: { scope: "self" },
      condition: { kind: "controls", filter: { stickered: true }, atLeast: 1, countsSelf: true },
      grantKeywords: ["trample"],
      text: "This creature has trample as long as you control a stickered permanent.",
    },
  ],
});
