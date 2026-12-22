import { defineCard } from "../define.js";

// The Elvish Impersonators token of the two Elvish Impersonation Contests, made by the
// card's name alone: it has the characteristics of the card (rule 111.11; Unsanctioned),
// its mana cost too, as the plane's reminder text says. It prints 0/0: each token's own
// two rolls set its base power and toughness as it enters (Vedalken Squirrel-Whacker's
// replacement).
const ENTER_TEXT =
  "As this creature enters, roll a six-sided die twice. Its base power becomes the first result and its base toughness becomes the second result.";

export default defineCard({
  name: "Elvish Impersonators Token",
  tokenName: "Elvish Impersonators",
  art: "b159e36d-8e4c-4ac8-8b1f-1111ba73ac12",
  manaCost: "{3}{G}",
  colors: ["G"],
  types: ["creature"],
  subtypes: ["Elf"],
  power: 0,
  toughness: 0,
  text: ENTER_TEXT,
  static: [
    {
      affects: { scope: "self" },
      replacement: { event: "enters-battlefield", basePtFromRolls: { sides: 6 } },
      text: ENTER_TEXT,
    },
  ],
});
