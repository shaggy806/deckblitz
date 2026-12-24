import { defineCard } from "../define.js";

// "Anywhere other than your hand", another player's hand among it, is read off
// each spell's cast record (`castThisTurn`). Surge itself counts once cast from
// exile for its foretell cost: it's a spell you've cast this turn.
const PARADOX_TEXT = "Paradox — Draw a card for each spell you've cast this turn from anywhere other than your hand.";

export default defineCard({
  name: "Surge of Brilliance",
  manaCost: "{1}{U}",
  colors: ["U"],
  types: ["instant"],
  text: `${PARADOX_TEXT}\nForetell {1}{U} (During your turn, you may pay {2} and exile this card from your hand face down. Cast it on a later turn for its foretell cost.)`,
  foretell: { cost: "{1}{U}" },
  effect: {
    kind: "draw",
    amount: {
      castThisTurn: { castFrom: { not: "hand" } },
    },
  },
});
