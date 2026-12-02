import { defineCard } from "../define.js";

// Ice Age (ICE). No rulings.
//
// The quoted ability is a static ability Bone Shaman has until end of turn
// (rule 611.3a: it applies while Bone Shaman has it, so not once it leaves
// the battlefield or loses it). "Dealt damage by this creature this turn"
// looks back over the whole turn, damage dealt before the ability was
// gained included, and reads Bone Shaman's own stint (rule 400.7). It
// applies as each regeneration would (rule 701.19c), so a creature it has
// dealt lethal combat damage to can't use a regeneration shield against the
// state-based check that follows.

const GRANTED = "Creatures dealt damage by this creature this turn can't be regenerated this turn.";

export default defineCard({
  name: "Bone Shaman",
  manaCost: "{2}{R}{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Giant", "Shaman"],
  power: 3,
  toughness: 3,
  text: `{B}: Until end of turn, this creature gains "${GRANTED}"`,
  activated: [
    {
      cost: { mana: "{B}", tap: false },
      targets: [],
      effect: {
        kind: "grant-static",
        target: "source",
        ability: {
          affects: { scope: "filter", filter: { type: "creature", damagedThisTurnBy: { source: "this" } } },
          cantBeRegenerated: true,
          text: GRANTED,
        },
        duration: "end-of-turn",
      },
      resolve: null,
      text: `{B}: Until end of turn, this creature gains "${GRANTED}"`,
    },
  ],
});
