import { defineCard } from "../define.js";

// Homelands (HML). EDHREC rank 30252.
//
// "Each creature that dealt damage to this creature this turn" is
// `dealtDamageToSourceThisTurn`, read off the Albatross's damage record as it
// last existed on the battlefield (603.10a) — however it died, and damage
// redirected to it counts (the rulings). A creature that has left the
// battlefield since, or come back as a new object (400.7), dealt none of it.
// Each controller in turn order answers for each of theirs, knowing the
// answers before (101.4), and the creatures not paid for are destroyed
// together once all have answered.

const TEXT =
  "When this creature dies, you may pay {1}{U}. If you do, for each creature that dealt damage to this creature this turn, destroy that creature unless its controller pays 2 life. A creature destroyed this way can't be regenerated.";

export default defineCard({
  name: "Giant Albatross",
  manaCost: "{1}{U}",
  colors: ["U"],
  types: ["creature"],
  subtypes: ["Bird"],
  power: 1,
  toughness: 1,
  keywords: ["flying"],
  text: "Flying\n" + TEXT,
  triggered: [
    {
      trigger: { on: "dies", who: "self" },
      targets: [],
      effect: {
        kind: "may",
        prompt: "Pay {1}{U} to destroy each creature that dealt damage to Giant Albatross this turn unless its controller pays 2 life?",
        cost: "{1}{U}",
        effect: {
          kind: "for-each-unless",
          of: { permanents: { type: "creature", dealtDamageToSourceThisTurn: true } },
          asks: "controller",
          options: [{ payLife: 2, text: "Pay 2 life to keep {it}" }],
          otherwise: { kind: "destroy", target: 0, cantBeRegenerated: true },
        },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
