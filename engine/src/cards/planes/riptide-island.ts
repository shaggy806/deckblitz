import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// MOC. X is counted once, as the chaos ability resolves (rule 608.2h).

const SLIVERS_TEXT =
  "When you planeswalk to Riptide Island and at the beginning of your upkeep, create two 1/1 colorless Sliver creature tokens.";
const CHAOS_TEXT =
  "Whenever chaos ensues, Slivers you control gain haste and get +X/+X until end of turn, where X is the number of Slivers you control.";

const YOUR_SLIVERS = { subtype: "Sliver", controlledBy: "you" } as const;

export default defineCard({
  name: "Riptide Island",
  colors: [],
  types: ["plane"],
  subtypes: ["Dominaria"],
  text: `${SLIVERS_TEXT}\n${CHAOS_TEXT}`,
  // One ability with two trigger events (rule 603.2), as two triggers.
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "create-token", token: "Sliver Token", count: 2 },
      resolve: null,
      text: SLIVERS_TEXT,
    },
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: { kind: "create-token", token: "Sliver Token", count: 2 },
      resolve: null,
      text: SLIVERS_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "grant-keyword-all", filter: YOUR_SLIVERS, keyword: "haste", duration: "end-of-turn" },
          {
            kind: "modify-pt-all",
            filter: YOUR_SLIVERS,
            power: { countOf: YOUR_SLIVERS },
            toughness: { countOf: YOUR_SLIVERS },
            duration: "end-of-turn",
          },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
