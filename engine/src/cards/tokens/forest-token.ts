import { defineCard } from "../define.js";
import { manaTapAbility } from "../helpers.js";

/** A Forest land token — not basic, and its "{T}: Add {G}." is the Forest
 * type's own (rule 305.6). Generated Horizons' token; no token printing in
 * the Oracle snapshot. */
export default defineCard({
  name: "Forest Token",
  colors: [],
  types: ["land"],
  subtypes: ["Forest"],
  text: "({T}: Add {G}.)",
  activated: [manaTapAbility("G")],
});
