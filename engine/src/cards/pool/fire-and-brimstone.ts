import { defineCard } from "../define.js";

// The Dark (DRK). "Target player who attacked this turn" is the
// `player-with-turn-stat` target over the journal's `attacked` entries: a
// player who declared an attacker this turn, read as the target is chosen and
// again as it resolves (rule 608.2b). With that target illegal the whole spell
// doesn't resolve, so no damage to you either. Both damages are dealt at once
// (Forge Devil's shape).

export default defineCard({
  name: "Fire and Brimstone",
  manaCost: "{3}{W}{W}",
  colors: ["W"],
  types: ["instant"],
  text: "Fire and Brimstone deals 4 damage to target player who attacked this turn and 4 damage to you.",
  targets: [{ kind: "player-with-turn-stat", turnStat: "attacked" }],
  effect: {
    kind: "sequence",
    simultaneous: true,
    effects: [
      { kind: "damage", amount: 4, target: 0 },
      { kind: "damage", amount: 4, who: "you" },
    ],
  },
});
