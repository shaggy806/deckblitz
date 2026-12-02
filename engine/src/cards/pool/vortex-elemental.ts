import { defineCard } from "../define.js";

// EDHREC rank 22548.
// "On top … then those players shuffle" is shuffling them in, as Gomazoa's:
// each library once. Outside combat it goes alone (the ruling); gone before
// the ability resolves, the creatures blocking or blocked by it as it left
// still go (`lastKnown`'s blockers, rule 608.2h).
const VORTEX = "{U}: Put this creature and each creature blocking or blocked by it on top of their owners' libraries, then those players shuffle.";
const LURE = "{3}{U}{U}: Target creature blocks this creature this turn if able.";

export default defineCard({
  name: "Vortex Elemental",
  manaCost: "{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Elemental"],
  power: 0,
  toughness: 1,
  text: `${VORTEX}\n${LURE}`,
  activated: [
    {
      cost: { mana: "{U}", tap: false },
      targets: [],
      effect: {
        kind: "sequence",
        simultaneous: true,
        effects: [
          {
            kind: "for-each-permanent",
            filter: { type: "creature", blockingRelation: { relation: "either" } },
            simultaneous: true,
            effect: { kind: "shuffle-into-library", target: 0 },
          },
          { kind: "shuffle-into-library", target: "source" },
        ],
      },
      resolve: null,
      text: VORTEX,
    },
    {
      cost: { mana: "{3}{U}{U}", tap: false },
      targets: ["creature"],
      effect: { kind: "restrict", target: 0, restrictions: [{ kind: "must-block", attacker: "source" }] },
      resolve: null,
      text: LURE,
    },
  ],
});
