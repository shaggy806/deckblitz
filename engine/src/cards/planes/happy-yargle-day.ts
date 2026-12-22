import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// PSSC. "It" is the creature the counter was put on: the player chooses it as
// this resolves (no target), and it's Yargle for as long as it stays on the
// battlefield (rule 611.2a), whether or not the counter went on it.

const YARGLE = "Yargle, Glutton of Urborg";
const CARDS = ["Swords to Plowshares", "Opt", "Fatal Push", "Anger of the Gods", "Explore"] as const;

const YARGLE_TEXT =
  "At the beginning of each player's end step, if that player doesn't control a creature named Yargle, Glutton of Urborg, that player puts a bargle counter on a creature they control. It becomes a copy of Yargle, Glutton of Urborg, except it isn't legendary.";
const CHAOS_TEXT =
  "Whenever chaos ensues, choose Swords to Plowshares, Opt, Fatal Push, Anger of the Gods, or Explore at random. Copy the chosen card. You may cast the copy without paying its mana cost.";

export default defineCard({
  name: "Happy Yargle Day!",
  colors: [],
  types: ["plane"],
  subtypes: ["Secret Lair"],
  text: `${YARGLE_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "end", who: "any" },
      condition: {
        kind: "not",
        of: {
          kind: "of-player",
          player: "active-player",
          condition: { kind: "controls", filter: { type: "creature", hasName: YARGLE }, atLeast: 1 },
        },
      },
      targets: [],
      effect: {
        kind: "as-player",
        who: "active-player",
        effect: {
          kind: "choose-permanents",
          filter: { type: "creature", controlledBy: "you" },
          min: 1,
          upTo: 1,
          prompt: "Put a bargle counter on a creature you control: it becomes a copy of Yargle, Glutton of Urborg",
          then: {
            kind: "sequence",
            effects: [
              { kind: "add-counter", target: 0, counter: "bargle", amount: 1 },
              { kind: "become-copy", target: 0, copyOfCardNamed: YARGLE, exceptions: { removeSupertypes: ["legendary"] } },
            ],
          },
        },
      },
      resolve: null,
      text: YARGLE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "modal",
        minModes: 1,
        maxModes: 1,
        random: true,
        modes: CARDS.map((name) => ({
          text: name,
          effect: { kind: "cast-now" as const, copyOfCardNamed: name, copyOutsideTheGame: true as const, free: true as const },
        })),
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
