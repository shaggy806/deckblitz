import { defineCard } from "../define.js";

// EDHREC rank 32192.
//
// - "You" is whoever activated it: they control the ability (rule 113.8),
//   so the shield covers damage to them, from this creature in its stint now
//   (`fromObject: "source"`), the next time only (`next`).
const TEXT =
  "{3}: The next time this creature would deal damage to you this turn, prevent that damage. Any player may activate this ability.";

export default defineCard({
  name: "Mercenaries",
  manaCost: "{3}{W}",
  colors: ["W"],
  types: ["creature"],
  subtypes: ["Human", "Mercenary"],
  power: 3,
  toughness: 3,
  text: TEXT,
  activated: [
    {
      cost: { mana: "{3}", tap: false },
      targets: [],
      effect: {
        kind: "replacement-effect",
        replacement: { event: "would-deal-damage", to: "you", instead: { prevent: true } },
        duration: "end-of-turn",
        next: true,
        fromObject: "source",
      },
      resolve: null,
      text: TEXT,
      anyPlayer: true,
    },
  ],
});
