import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. Every player's artifact spells, generic mana only (rule 601.2f). The
// chaos ability's "each artifact creature you control" is read after the first
// sentence, so what just became one gains the keywords with the rest.

const COST_TEXT = "Artifact spells cost {1} less to cast.";
const CHAOS_TEXT =
  "Whenever chaos ensues, creatures you control that are white, blue, and/or black become artifacts in addition to their other types until end of turn. Then each artifact creature you control gains vigilance, menace, and lifelink until end of turn.";

const ESPER_CREATURES = {
  type: "creature",
  controlledBy: "you",
  anyOf: [{ colors: ["W"] }, { colors: ["U"] }, { colors: ["B"] }],
} as const;
const ARTIFACT_CREATURES = { types: ["artifact", "creature"], controlledBy: "you" } as const;

export default defineCard({
  name: "Esper",
  colors: [],
  types: ["plane"],
  subtypes: ["Alara"],
  text: `${COST_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      costModification: { applies: { type: "artifact" }, reduceGeneric: 1 },
      text: COST_TEXT,
    },
  ],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "become", filter: ESPER_CREATURES, addTypes: ["artifact"], duration: "end-of-turn" },
          { kind: "grant-keyword-all", filter: ARTIFACT_CREATURES, keyword: "vigilance", duration: "end-of-turn" },
          { kind: "grant-keyword-all", filter: ARTIFACT_CREATURES, keyword: "menace", duration: "end-of-turn" },
          { kind: "grant-keyword-all", filter: ARTIFACT_CREATURES, keyword: "lifelink", duration: "end-of-turn" },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
