import { defineCard } from "../define.js";

// EDHREC rank 32560.
//
// Rulings:
//   The check for nonlethal damage is done on a per-source basis. So each
//   source's damage is checked independently and it is not possible to team up
//   sources (such as creatures) in order to kill it.
//   If its toughness falls to zero or less and it is undamaged, it will still
//   be put into the graveyard.
//
// - `lethalDamageFromOneSource`: the lethal-damage check (704.5g) reads the
//   damage marked source by source (`GameObject.damageMarkedBy`).
const TEXT =
  "This creature can't be destroyed by lethal damage unless lethal damage dealt by a single source is marked on it.";

export default defineCard({
  name: "Ogre Enforcer",
  manaCost: "{3}{R}{R}",
  colors: ["R"],
  types: ["creature"],
  subtypes: ["Ogre"],
  power: 4,
  toughness: 4,
  text: TEXT,
  static: [{ affects: { scope: "self" }, lethalDamageFromOneSource: true, text: TEXT }],
});
