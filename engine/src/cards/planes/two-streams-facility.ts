import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// WHO. Each player's last choice is kept on the plane (`note`'s `by`), so one
// turned face down and up again has none until its first ability has resolved
// (rules 607.2d, 901.7a). Choosing the other as chaos ensues is no choice at
// all, so nobody is asked.

const CHOOSE_TEXT =
  "Whenever you planeswalk to Two Streams Facility and at the beginning of the first upkeep of the game, each player chooses green anchor or red waterfall.";
const GREEN_TEXT = "Each player who last chose green anchor may play an additional land during each of their turns.";
const RED_TEXT = "Creatures controlled by players who last chose red waterfall get +2/+0 and have haste.";
const CHAOS_TEXT = "Whenever chaos ensues, each player who last chose green anchor chooses red waterfall, and vice versa.";

const EACH_CHOOSES = {
  kind: "each-player-may",
  who: "each-player",
  prompt: "Choose green anchor or red waterfall",
  choices: [
    {
      text: "Green anchor: you may play an additional land during each of your turns.",
      effect: { kind: "note", word: "green anchor", by: "that-player" },
    },
    {
      text: "Red waterfall: creatures you control get +2/+0 and have haste.",
      effect: { kind: "note", word: "red waterfall", by: "that-player" },
    },
  ],
} as const;

export default defineCard({
  name: "Two Streams Facility",
  colors: [],
  types: ["plane"],
  subtypes: ["Apalapucia"],
  text: `${CHOOSE_TEXT}\n${GREEN_TEXT}\n${RED_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      extraLandsPerTurn: 1,
      extraLandsForEachPlayer: { chose: "green anchor" },
      text: GREEN_TEXT,
    },
    {
      affects: { scope: "filter", filter: { type: "creature", controllerChoseOnEnter: "red waterfall" } },
      grantPt: [2, 0],
      grantKeywords: ["haste"],
      text: RED_TEXT,
    },
  ],
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: EACH_CHOOSES,
      resolve: null,
      text: CHOOSE_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "any", firstOfGame: true },
      targets: [],
      effect: EACH_CHOOSES,
      resolve: null,
      text: CHOOSE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "note", swap: ["green anchor", "red waterfall"] },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
