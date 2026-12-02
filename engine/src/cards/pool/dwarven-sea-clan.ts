import { defineCard } from "../define.js";

// EDHREC rank 30234.
//
// "Before the end of combat step" is read the way `BEFORE_BLOCKERS_ANY_TURN`
// reads its own timing (Acidic Dagger's ruling): the upkeep, draw step, first
// main phase and the first combat up to its end of combat step. The target's
// controller is checked for an Island as it's activated and as it resolves
// (rule 608.2b) — whoever controls it then (its rulings); the damage is a
// delayed ability at end of combat (Sawtooth Ogre's), which doesn't target,
// dealt by this creature as it last existed if it has left.
//
// Rulings:
//   You can't target a creature if its controller doesn't control an Island
//   as you are activating the ability, and the ability won't resolve if the
//   creature's controller doesn't control an Island as the ability resolves.
//   If control of the targeted creature changes between the activating and
//   resolution of the ability, then the player who must control an Island as
//   the ability resolves is the creature's new controller.

const TEXT =
  "{T}: Choose target attacking or blocking creature whose controller controls an Island. This creature deals 2 damage to that creature at end of combat. Activate only before the end of combat step.";

export default defineCard({
  name: "Dwarven Sea Clan",
  manaCost: "{2}{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Dwarf"],
  power: 1,
  toughness: 1,
  text: TEXT,
  activated: [
    {
      cost: { mana: null, tap: true },
      targets: [
        {
          kind: "permanent",
          filter: {
            type: "creature",
            anyOf: [{ attacking: true }, { blocking: true }],
            controllerControls: { subtype: "Island" },
          },
        },
      ],
      condition: {
        kind: "any",
        of: [
          { kind: "turn-structure", steps: ["upkeep", "draw"] },
          { kind: "turn-structure", mainPhase: 1 },
          {
            kind: "turn-structure",
            steps: ["begin-combat", "declare-attackers", "declare-blockers", "combat-damage"],
            combatPhase: 1,
          },
        ],
      },
      effect: {
        kind: "delayed-trigger",
        at: { step: "end-combat" },
        effect: { kind: "damage", amount: 2, target: 0 },
        text: "Dwarven Sea Clan deals 2 damage to that creature.",
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
