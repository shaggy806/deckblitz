import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC.

const TOKENS_TEXT =
  'When you planeswalk to The Pit, each player creates their choice of a 3/3 white Angel creature token with flying or a 6/6 black Demon creature token with flying, trample, and "At the beginning of your upkeep, sacrifice another creature. If you can\'t, this token deals 6 damage to you."';
const CHAOS_TEXT = "Whenever chaos ensues, each player sacrifices a nonartifact creature of their choice.";

export default defineCard({
  name: "The Pit",
  colors: [],
  types: ["plane"],
  subtypes: ["The Abyss"],
  text: `${TOKENS_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      // Every choice in turn order from the active player, then the tokens all
      // at once (rule 101.4).
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "vote",
            choose: true,
            for: {
              options: [
                "3/3 white Angel with flying",
                "6/6 black Demon with flying and trample that, each of your upkeeps, sacrifices another creature or deals 6 damage to you",
              ],
            },
          },
          {
            kind: "sequence",
            simultaneous: true,
            effects: [
              {
                kind: "for-each-vote",
                option: 0,
                effect: { kind: "create-token", token: "3/3 White Angel Token", count: 1, who: "that-player" },
              },
              {
                kind: "for-each-vote",
                option: 1,
                effect: {
                  kind: "create-token",
                  token: "6/6 Black Demon Token (Flying, Trample, Upkeep Sacrifice)",
                  count: 1,
                  who: "that-player",
                },
              },
            ],
          },
        ],
      },
      resolve: null,
      text: TOKENS_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "sacrifice", who: "each-player", filter: { type: "creature", notTypes: ["artifact"] }, count: 1 },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
