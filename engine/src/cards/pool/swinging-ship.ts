import { defineCard } from "../define.js";
import { visit } from "../helpers.js";

// An Attraction (rule 717): it starts in its owner's Attraction deck, and goes
// to their junkyard rather than a graveyard, hand or library (717.6).
// The added combat phase comes straight after the turn's first one (rule
// 500.8), whoever's turn it is; visited after that phase is over, it adds
// nothing, and visited twice before it ends it adds two (the rulings). The
// untap is a delayed ability on that one phase (rule 603.7); a creature put
// onto the battlefield attacking never attacked, so it stays tapped.

const VISIT =
  "After the first combat phase this turn, there's an additional combat phase. At the beginning of that combat, untap all creatures that attacked this turn.";

export default defineCard({
  name: "Swinging Ship",
  types: ["artifact"],
  subtypes: ["Attraction"],
  text: `Visit — ${VISIT}`,
  attractionLights: [
    { collector: "231a", lights: [2, 6] },
    { collector: "231b", lights: [4, 6] },
  ],
  triggered: [
    visit(
      {
        kind: "additional-combat",
        afterFirstCombat: true,
        atBeginning: {
          effect: { kind: "untap-all", filter: { type: "creature", attackedThisTurn: true } },
          text: "At the beginning of that combat, untap all creatures that attacked this turn.",
        },
      },
      VISIT,
    ),
  ],
});
