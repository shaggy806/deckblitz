import { defineCard } from "../define.js";
import { BEFORE_BLOCKERS_ANY_TURN } from "../helpers.js";

// EDHREC rank 29626.
//
// Rulings:
//   Acidic Dagger does not affect the creature if all damage is prevented or redirected.
//   If a turn has multiple combat phases, the ability can only be activated before the
//     beginning of the Declare Blockers Step of the first combat phase in that turn.
//
// Two delayed triggers watch the target: its combat damage to a non-Wall creature
// (`watching: 0`, so prevented damage, which isn't dealt, never fires it), and its leaving
// the battlefield this turn (Kjeldoran Elite Guard's).

const TEXT =
  "{4}, {T}: Whenever target creature deals combat damage to a non-Wall creature this turn, destroy that non-Wall creature. When the targeted creature leaves the battlefield this turn, sacrifice this artifact. Activate only before blockers are declared.";

export default defineCard({
  name: "Acidic Dagger",
  manaCost: "{4}",
  colors: [],
  types: ["artifact"],
  text: TEXT,
  activated: [
    {
      cost: { mana: "{4}", tap: true },
      targets: ["creature"],
      condition: BEFORE_BLOCKERS_ANY_TURN,
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "delayed-trigger",
            at: {
              whenever: {
                on: "deals-damage",
                who: "self",
                to: "creature",
                toFilter: { notSubtypes: ["Wall"] },
                combat: true,
              },
              watching: 0,
            },
            effect: { kind: "destroy", target: "trigger-recipient" },
            text: "Whenever target creature deals combat damage to a non-Wall creature this turn, destroy that non-Wall creature.",
          },
          {
            kind: "delayed-trigger",
            at: { leaves: 0, to: ["graveyard", "exile", "hand", "library", "command"], thisTurn: true },
            effect: { kind: "sacrifice-source" },
            text: "When the targeted creature leaves the battlefield this turn, sacrifice this artifact.",
          },
        ],
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
