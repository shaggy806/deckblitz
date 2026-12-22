import { defineCard } from "../define.js";

// Unknown Event playtest card: the phenomenon of the same name as the plane, told apart
// from it in the card data as "(Phenomenon)". The players create their tokens at once,
// each rolling for their own in turn order before any of them enters. The token is the
// plane's, the card of that name's (rule 111.11): what the reminder text leaves out of it
// (its mana cost), it has all the same (207.2).

const TEXT = "When you encounter this phenomenon, each player creates an Elvish Impersonators token. You become the monarch.";
const REMINDER =
  "(It's a green Elf creature with \"As this creature enters, roll a six-sided die twice. Its base power becomes the first result and its base toughness becomes the second result.\" and flavor text \"Uh-hunh.\")";

export default defineCard({
  name: "Elvish Impersonation Contest (Phenomenon)",
  colors: [],
  types: ["phenomenon"],
  text: `${TEXT} ${REMINDER}\n(Then planeswalk away from this phenomenon.)`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "for-each-player",
            who: "each-player",
            simultaneous: true,
            effect: { kind: "create-token", token: "Elvish Impersonators Token", count: 1, who: "that-player" },
          },
          { kind: "become-monarch" },
        ],
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
