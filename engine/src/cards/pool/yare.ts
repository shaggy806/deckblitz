import { defineCard } from "../define.js";

// EDHREC rank 31831. A spell has no attacking creature to name a defending
// player by, so "defending player" is any defending player, its caster
// choosing by the target (rule 508.5a): during the combat phase, any
// opponent of the attacking player (506.2, 802.2). Outside combat there is
// none, and nothing to target.

const TEXT =
  "Target creature defending player controls gets +3/+0 until end of turn. That creature can block up to two additional creatures this turn.";

export default defineCard({
  name: "Yare",
  manaCost: "{2}{W}",
  colors: ["W"],
  types: ["instant"],
  text: TEXT,
  targets: ["creature-defending-player-controls"],
  effect: {
    kind: "sequence",
    effects: [
      { kind: "modify-pt", target: 0, power: 3, toughness: 0, duration: "end-of-turn" },
      { kind: "block-additional", target: 0, amount: 2, duration: "end-of-turn" },
    ],
  },
});
