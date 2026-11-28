import { defineCard } from "../define.js";

// EDHREC rank 30463. Antiquities.
//
// "A name originally printed in the Antiquities expansion" is the name's
// first printing (`cards/original-set.ts`; the City in a Bottle ruling), by
// the name a permanent has now. The Sylex is an Antiquities card, so it goes
// too: every such permanent is sacrificed at once (rule 701.21a).

const TEXT =
  "{1}, {T}: Each nontoken permanent with a name originally printed in the Antiquities expansion is sacrificed by its controller.";

export default defineCard({
  name: "Golgothian Sylex",
  manaCost: "{4}",
  colors: [],
  types: ["artifact"],
  text: TEXT,
  activated: [
    {
      cost: { mana: "{1}", tap: true },
      targets: [],
      effect: { kind: "sacrifice-all", who: "each-player", filter: { token: false, nameOriginallyPrintedIn: "atq" } },
      resolve: null,
      text: TEXT,
    },
  ],
});
