import { defineCard } from "../define.js";
import { annihilator } from "../helpers.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK, a playtest card, and a Kindred one: Pigeon, a creature type no other
// card has, is on its own type line too. Which Pigeons gain annihilator 2 is
// settled as the chaos ability resolves (rule 611.2c).

const PIGEONS_TEXT =
  "When you planeswalk here and at the beginning of your upkeep, create three 1/1 white Pigeon creature tokens with flying.";
const CHAOS_TEXT =
  "Whenever chaos ensues, Pigeons you control gain annihilator 2 until end of turn. (Whenever a Pigeon you control attacks, defending player sacrifices two permanents of their choice.)";

const PIGEONS = {
  targets: [],
  effect: { kind: "create-token", token: "Pigeon Token", count: 3 },
  resolve: null,
  text: PIGEONS_TEXT,
} as const;

export default defineCard({
  name: "New Coopenna",
  colors: [],
  types: ["kindred", "plane"],
  subtypes: ["New Coopenna", "Pigeon"],
  text: `${PIGEONS_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    // One ability with two trigger events (rule 603.2), as two triggers.
    { trigger: { on: "event", event: "planeswalks-to", who: "self" }, ...PIGEONS },
    { trigger: { on: "step-begins", step: "upkeep", who: "you" }, ...PIGEONS },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "grant-triggered-all",
        filter: { subtype: "Pigeon", controlledBy: "you" },
        ability: annihilator(2),
        duration: "end-of-turn",
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
