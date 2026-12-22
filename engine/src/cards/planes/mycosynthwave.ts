import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// PSSC. Mycosynth Lattice's three statics, from the command zone (rule 901.7):
// types and colours of every permanent, the colours of every card and spell
// anywhere else, and mana spent as any colour by any player. A {C} cost still
// wants colourless mana (rule 609.4b). On chaos, the roller's next spell alone.
const TYPES = "All permanents are artifacts in addition to their other types.";
const COLORLESS = "All cards that aren't on the battlefield, spells, and permanents are colorless.";
const SPEND = "Players may spend mana as though it were mana of any color.";
const NEXT = "Whenever chaos ensues, the next spell you cast this turn has affinity for artifacts.";

export default defineCard({
  name: "Mycosynthwave",
  colors: [],
  types: ["plane"],
  subtypes: ["Secret Lair"],
  text: `${TYPES}\n${COLORLESS}\n${SPEND}\n${NEXT}`,
  static: [
    { affects: { scope: "filter", filter: {} }, addTypes: ["artifact"], text: TYPES },
    {
      affects: { scope: "filter", filter: {} },
      setColors: [],
      outsideBattlefield: { whose: "all", setColors: [] },
      text: COLORLESS,
    },
    { affects: { scope: "self" }, spendManaAs: { as: "any-color", everyone: true }, text: SPEND },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "grant-spells-this-turn", next: true, affinityFor: { type: "artifact", controlledBy: "you" } },
      resolve: null,
      text: NEXT,
    },
  ],
});
