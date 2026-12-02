import { defineCard } from "../define.js";

// "That player" is the tapped land's controller (`controlledByRef`); the types
// are every type the land could produce by any of its mana abilities (the
// ruling), read as the trigger resolves — as the land last existed if it has
// left (rule 608.2h). Tapping them makes no mana (the ruling): `tap-all`.

const TEXT =
  "Whenever a land an opponent controls is tapped for mana, tap all lands that player controls that could produce any type of mana that land could produce.";

export default defineCard({
  name: "Mana Web",
  manaCost: "{3}",
  colors: [],
  types: ["artifact"],
  text: TEXT,
  triggered: [
    {
      trigger: { on: "tapped-for-mana", who: "any", filter: { type: "land", controlledBy: "opponent" } },
      targets: [],
      effect: {
        kind: "tap-all",
        filter: { type: "land", controlledByRef: "trigger-controller", couldProduceAnyTypeOf: "trigger-object" },
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
