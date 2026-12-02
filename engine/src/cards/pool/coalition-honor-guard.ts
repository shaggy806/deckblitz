import { defineCard } from "../define.js";

// The Flagbearer rule, as Standard Bearer's (`opponentsMustTarget`, rule
// 601.2c).

const TEXT =
  "While an opponent is choosing targets as part of casting a spell they control or activating an ability they control, that player must choose at least one Flagbearer on the battlefield if able.";

export default defineCard({
  name: "Coalition Honor Guard",
  manaCost: "{3}{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Human", "Flagbearer"],
  power: 2,
  toughness: 4,
  text: TEXT,
  static: [{ affects: { scope: "self" }, opponentsMustTarget: { subtype: "Flagbearer" }, text: TEXT }],
});
