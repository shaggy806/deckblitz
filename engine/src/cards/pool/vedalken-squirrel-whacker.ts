import { defineCard } from "../define.js";

// EDHREC rank 16324. The two dice are rolled as it enters (rule 614.1c), one
// after the other, each its own roll (its ruling: a reroll of the first comes
// before the second is rolled); its own exchange can't touch them, as it
// isn't on the battlefield yet (its ruling). Base P/T set by the rolls is a
// layer-7b effect from the time it entered; an exchange is a newer one.

const ENTER_TEXT =
  "As this creature enters, roll a six-sided die twice. Its base power becomes the first result and its base toughness becomes the second result.";
const EXCHANGE_TEXT =
  "If you would roll one or more six-sided dice, instead roll them and you may exchange one result with this creature's base power or base toughness.";

export default defineCard({
  name: "Vedalken Squirrel-Whacker",
  manaCost: "{3}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Vedalken", "Guest"],
  power: 0,
  toughness: 0,
  text: `${ENTER_TEXT}\n${EXCHANGE_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      replacement: { event: "enters-battlefield", basePtFromRolls: { sides: 6 } },
      text: ENTER_TEXT,
    },
    {
      affects: { scope: "self" },
      exchangesRoll: { sides: 6 },
      text: EXCHANGE_TEXT,
    },
  ],
});
