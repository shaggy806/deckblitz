import type { TargetSpec } from "../../target.js";
import { defineCard } from "../define.js";
import { distinctTargets } from "../helpers.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. "When you planeswalk here" is "when you planeswalk to
// Phoenix Nest". The three cards return at once, each entering with its counter, and
// are among the creatures that gain haste.

const DAMAGE_TEXT = "When you planeswalk here, this plane deals 4 damage to each creature without flying.";
const LIFELINK_TEXT = "Creatures you control with flying have lifelink.";
const CHAOS_TEXT =
  "Whenever chaos ensues, return up to three target creature cards in your graveyard to the battlefield with a flying counter on each of them. Creatures you control gain haste until end of turn.";

const CREATURE_CARD: TargetSpec = { kind: "card-in-graveyard", whose: "you", filter: { type: "creature" } };
const FLYING_COUNTER = { kind: "flying", amount: 1 } as const;

export default defineCard({
  name: "Phoenix Nest",
  colors: [],
  types: ["plane"],
  subtypes: ["Atlanta"],
  text: `${DAMAGE_TEXT}\n${LIFELINK_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "filter", filter: { type: "creature", keyword: "flying", controlledBy: "you" } },
      grantKeywords: ["lifelink"],
      text: LIFELINK_TEXT,
    },
  ],
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "damage-all", filter: { type: "creature", notKeyword: "flying" }, amount: 4 },
      resolve: null,
      text: DAMAGE_TEXT,
    },
    {
      trigger: CHAOS,
      targets: distinctTargets(3, CREATURE_CARD, { optional: true }),
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "sequence",
            simultaneous: true,
            effects: [
              { kind: "put-onto-battlefield", target: 0, withCounters: FLYING_COUNTER },
              { kind: "put-onto-battlefield", target: 1, withCounters: FLYING_COUNTER },
              { kind: "put-onto-battlefield", target: 2, withCounters: FLYING_COUNTER },
            ],
          },
          {
            kind: "grant-keyword-all",
            filter: { type: "creature", controlledBy: "you" },
            keyword: "haste",
            duration: "end-of-turn",
          },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
