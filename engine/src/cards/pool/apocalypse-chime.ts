import { defineCard } from "../define.js";

// EDHREC rank 29774. Homelands.
//
// "A name originally printed in the Homelands expansion" is the name's first
// printing, whatever printing represents the permanent (`cards/original-set.ts`;
// the City in a Bottle ruling), read by the name it has now: a Clone copying a
// Homelands card has its name (rule 707.2), a face-down permanent has none
// (708.2a). The Chime is itself a Homelands card, but it's sacrificed as the
// cost, before the ability resolves.

const TEXT =
  "{2}, {T}, Sacrifice this artifact: Destroy all nontoken permanents with a name originally printed in the Homelands expansion. They can't be regenerated.";

export default defineCard({
  name: "Apocalypse Chime",
  manaCost: "{2}",
  colors: [],
  types: ["artifact"],
  text: TEXT,
  activated: [
    {
      cost: { mana: "{2}", tap: true, sacrifice: "self" },
      targets: [],
      effect: {
        kind: "destroy-all",
        filter: { token: false, nameOriginallyPrintedIn: "hml" },
        cantBeRegenerated: true,
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
