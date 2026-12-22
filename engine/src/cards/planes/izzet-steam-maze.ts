import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OPCA. Bonus Round's copy: the spell's caster controls it and chooses its new
// targets, whoever the planar controller is; it's made even if the spell has
// been countered by then, and isn't cast, so this doesn't trigger again (the
// rulings).

const COPY_TEXT =
  "Whenever a player casts an instant or sorcery spell, that player copies it. The player may choose new targets for the copy.";
const CHAOS_TEXT = "Whenever chaos ensues, instant and sorcery spells you cast this turn cost {3} less to cast.";

export default defineCard({
  name: "Izzet Steam Maze",
  colors: [],
  types: ["plane"],
  subtypes: ["Ravnica"],
  text: `${COPY_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "cast-spell", who: "any", filter: { typesAnyOf: ["instant", "sorcery"] } },
      targets: [],
      effect: { kind: "copy-spell", target: "trigger-spell", newTargets: true, controller: "trigger-controller" },
      resolve: null,
      text: COPY_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "player-effect",
        duration: "end-of-turn",
        reduceSpells: { applies: { typesAnyOf: ["instant", "sorcery"] }, reduceGeneric: 3 },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
