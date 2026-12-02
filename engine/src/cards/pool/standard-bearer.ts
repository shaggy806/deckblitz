import { defineCard } from "../define.js";

// EDHREC rank 23175. The Flagbearer rule (`opponentsMustTarget`, rule
// 601.2c): an opponent casting a spell or activating an ability names at least
// one Flagbearer among its targets whenever one is a legal target — any
// player's, this one or another. Triggered abilities and copies aren't
// covered: their targets aren't chosen casting or activating.

const TEXT =
  "While an opponent is choosing targets as part of casting a spell they control or activating an ability they control, that player must choose at least one Flagbearer on the battlefield if able.";

export default defineCard({
  name: "Standard Bearer",
  manaCost: "{1}{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Human", "Flagbearer"],
  power: 1,
  toughness: 1,
  text: TEXT,
  static: [{ affects: { scope: "self" }, opponentsMustTarget: { subtype: "Flagbearer" }, text: TEXT }],
});
