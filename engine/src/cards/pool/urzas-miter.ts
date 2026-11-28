import { defineCard } from "../define.js";

// EDHREC rank 30000.
//
// "If it wasn't sacrificed" reads the artifact as it last existed on the battlefield
// (`wasSacrificed`, stamped on its last-known information as a sacrifice moves it), so it's
// in the trigger's filter: it can't change once the artifact has left (rule 603.4).

const TEXT =
  "Whenever an artifact you control is put into a graveyard from the battlefield, if it wasn't sacrificed, you may pay {3}. If you do, draw a card.";

export default defineCard({
  name: "Urza's Miter",
  manaCost: "{3}",
  colors: [],
  types: ["artifact"],
  text: TEXT,
  triggered: [
    {
      trigger: { on: "dies", who: "you-control", filter: { type: "artifact", wasSacrificed: false } },
      targets: [],
      effect: {
        kind: "may",
        prompt: "Pay {3} to draw a card?",
        cost: "{3}",
        effect: { kind: "draw", amount: 1 },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
