import { defineCard } from "../define.js";

// ounk (a playtest phenomenon). Everyone reveals, in turn order, and then all
// the cards found enter at once (rule 101.4), each under the control of the
// player on its owner's left — the next player round the table still in the
// game, the other player with two. The other cards they revealed go to the
// bottom of their library after that. A player who finds none reveals their
// whole library and puts it back in a random order.
const ENCOUNTER_TEXT =
  "When you encounter this phenomenon, each player reveals cards from the top of their library until they reveal a nonland permanent card with mana value 5 or less. Each player puts that card onto the battlefield under the control of the player on their left and the other cards they revealed on the bottom of their library in a random order.";

export default defineCard({
  name: "Gravitational Capture",
  colors: [],
  types: ["phenomenon"],
  text: `${ENCOUNTER_TEXT}\n(Then planeswalk away from this phenomenon).`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "for-each-player",
        who: "each-player",
        choicesHeld: true,
        effect: {
          kind: "as-player",
          who: "that-player",
          effect: {
            kind: "reveal-until-count",
            filter: {
              typesAnyOf: ["artifact", "battle", "creature", "enchantment", "planeswalker"],
              notTypes: ["land"],
              manaValue: { op: "lte", n: 5 },
            },
            count: 1,
            put: "battlefield",
            under: "player-to-your-left",
            rest: "bottom-random",
          },
        },
      },
      resolve: null,
      text: ENCOUNTER_TEXT,
    },
  ],
});
