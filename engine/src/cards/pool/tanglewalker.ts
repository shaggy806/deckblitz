import { defineCard } from "../define.js";

// EDHREC rank 29900. Darksteel.
//
// Not landwalk (rule 702.14): a `cant-be-blocked` restriction with
// `ifDefender`, read of the player each creature's attack defends against
// (rule 506.2) as blocks are declared, so at a table of four a creature
// attacking an opponent with an artifact land can't be blocked while one
// attacking another opponent can.

const TEXT = "Each creature you control can't be blocked as long as defending player controls an artifact land.";

export default defineCard({
  name: "Tanglewalker",
  manaCost: "{2}{G}",
  colors: ["G"],
  types: ["creature"],
  subtypes: ["Dryad"],
  power: 2,
  toughness: 2,
  text: TEXT,
  static: [
    {
      affects: { scope: "creatures-you-control" },
      restrictions: [{ kind: "cant-be-blocked", ifDefender: { controls: { types: ["artifact", "land"] } } }],
      text: TEXT,
    },
  ],
});
