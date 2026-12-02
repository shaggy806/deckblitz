import { defineCard } from "../define.js";

// EDHREC rank 10918. Duskmourn Commander. The planar-dice replacement isn't
// built: only a Planechase game has a planar die (rule 901.3), and the engine
// doesn't apply it there yet (BACKLOG "Planechase"; it needs the roller's
// choice of which planar die to ignore). Outside Planechase it does exactly
// nothing, as written (Susan Foreman).
const PLANAR_TEXT =
  "If you would roll one or more planar dice, instead roll that many planar dice plus one and ignore one.";

export default defineCard({
  name: "Ichor Elixir",
  manaCost: "{4}",
  colors: [],
  types: ["artifact"],
  text: `${PLANAR_TEXT}\n{T}: Add {C}{C}.`,
  activated: [
    {
      cost: { mana: null, tap: true },
      targets: [],
      effect: { kind: "add-mana", mana: "C", amount: 2 },
      resolve: null,
      text: "{T}: Add {C}{C}.",
    },
  ],
});
