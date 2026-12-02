import { defineCard } from "../define.js";

// EDHREC rank 28631.
//
// The damaged player (or the planeswalker's controller, `{ controllerOf: 0 }`)
// is asked, as it resolves, for up to one creature they control — a `choose`,
// not a target, so a hexproof creature can take it. One chosen is dealt the X
// damage by Flaming Gambit instead; with none, the target is. The spell's own
// instruction, not a replacement effect: the damage is dealt once, to one of
// them.

const TEXT =
  "Flaming Gambit deals X damage to target player or planeswalker. That player or that planeswalker's controller may choose a creature they control and have Flaming Gambit deal that damage to it instead.";

export default defineCard({
  name: "Flaming Gambit",
  manaCost: "{X}{R}",
  colors: ["R"],
  types: ["instant"],
  flashback: { cost: "{X}{R}{R}" },
  text: `${TEXT}\nFlashback {X}{R}{R} (You may cast this card from your graveyard for its flashback cost. Then exile it.)`,
  targets: ["player-or-planeswalker"],
  effect: {
    kind: "sequence",
    effects: [
      {
        kind: "vote",
        choose: true,
        who: { controllerOf: 0 },
        for: {
          permanent: { type: "creature", controlledBy: "you" },
          own: true,
          upTo: 1,
          prompt: "You may choose a creature you control to be dealt the damage instead",
        },
      },
      {
        kind: "conditional",
        condition: { kind: "votes-cast" },
        then: { kind: "for-each-voted", which: "voted", effect: { kind: "damage", amount: "x", target: 0 } },
        else: { kind: "damage", amount: "x", target: 0 },
      },
    ],
  },
});
