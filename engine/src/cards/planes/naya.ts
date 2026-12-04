import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. "You" is the planar controller (rule 901.6): their land drops have no
// limit while Naya is face up (`anyNumberOfLands`, rule 305.2).

const LANDS = { countOf: { type: "land", controlledBy: "you" } } as const;

export default defineCard({
  name: "Naya",
  colors: [],
  types: ["plane"],
  subtypes: ["Alara"],
  text:
    "You may play any number of lands on each of your turns.\n" +
    "Whenever chaos ensues, target red, green, or white creature you control gets +1/+1 until end of turn for each land you control.",
  static: [
    {
      affects: { scope: "self" },
      anyNumberOfLands: true,
      text: "You may play any number of lands on each of your turns.",
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [
        {
          kind: "permanent",
          whose: "you",
          filter: { type: "creature", anyOf: [{ colors: ["R"] }, { colors: ["G"] }, { colors: ["W"] }] },
        },
      ],
      effect: { kind: "modify-pt", target: 0, power: LANDS, toughness: LANDS, duration: "end-of-turn" },
      resolve: null,
      text: "Whenever chaos ensues, target red, green, or white creature you control gets +1/+1 until end of turn for each land you control.",
    },
  ],
});
