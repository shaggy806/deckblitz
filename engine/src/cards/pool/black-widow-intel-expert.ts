import { defineCard } from "../define.js";

// EDHREC rank 17131.

const DRAW_TEXT =
  "Whenever Black Widow deals combat damage to an opponent, you and that player each draw two cards.";

// Xyris, the Writhing Storm's two draws, for damage to an opponent alone:
// Mirror Strike has her deal it to her own controller (rules 614.9, 102.2).
export default defineCard({
  name: "Black Widow, Intel Expert",
  manaCost: "{2}{W}",
  colors: ["W"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Human", "Spy", "Hero"],
  power: 3,
  toughness: 3,
  keywords: ["first-strike"],
  text: `First strike\n${DRAW_TEXT}`,
  triggered: [
    {
      trigger: { on: "deals-combat-damage-to-player", who: "self", toOpponent: true },
      targets: [],
      effect: { kind: "draw", amount: 2, who: { youAnd: "trigger-player" } },
      resolve: null,
      text: DRAW_TEXT,
    },
  ],
});
