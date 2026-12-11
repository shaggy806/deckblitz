import { defineCard } from "../define.js";

// REVIEW — auto-finished by `npm run card:scaffold` from the Oracle snapshot: every line
// of its text matched a template, so nothing was left to author. Not in the registry:
// check it against the card's Oracle text, then move it into cards/pool/ (or tokens/)
// and run `npm run gen:cards -w engine`.
// EDHREC rank 22433.

export default defineCard({
  name: "Salinae, the Ocean Mother",
  manaCost: "{6}{U}{U}",
  colors: ["U"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Whale", "God"],
  power: 5,
  toughness: 7,
  keywords: ["trample"],
  selfCostReduction: {
    condition: { kind: "controls", filter: {}, atLeast: 0 },
    reduceGeneric: { devotionTo: ["U"] },
  },
  text: "This spell costs {X} less to cast, where X is your devotion to blue. (Each {U} in the mana costs of permanents you control counts toward your devotion to blue.)\nTrample\nWhenever you cast an artifact or creature spell, copy it, except the copy is a 1/1 Fish creature in addition to its other types. (The copy becomes a token.)",
  triggered: [
    {
      trigger: { on: "cast-spell", who: "you", filter: { typesAnyOf: ["artifact", "creature"] } },
      targets: [],
      effect: {
        kind: "copy-spell",
        target: "trigger-spell",
        except: { power: 1, toughness: 1, addSubtypes: ["Fish"], addTypes: ["creature"] },
      },
      resolve: null,
      text: "Whenever you cast an artifact or creature spell, copy it, except the copy is a 1/1 Fish creature in addition to its other types.",
    },
  ],
});
