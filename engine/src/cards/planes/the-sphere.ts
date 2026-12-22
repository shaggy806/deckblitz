import type { EffectAmount } from "../../effects.js";
import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK, a playtest card. "Round up to the nearest 5" is read as doubling is
// (rule 701.10b): the creature gets +X/+Y, X and Y what each value is short of
// the next multiple of five, worked out as the ability resolves. Setting its
// base power and toughness instead would leave its counters and other bonuses
// on top, and it wouldn't come to a multiple of five. So 5 stays 5 and 6
// becomes 10, as the reminder text says; 0 is a multiple of five and stays 0,
// and a power below 0 comes up to 0. No duration is stated, so it lasts (rule
// 611.2a). Amassing makes a red Fan Army here, by the card's own reminder
// text, where rule 701.47a makes a black one.

const ROUND_TEXT =
  "Whenever a creature you control becomes blocked, round both its power and toughness up to the nearest 5. (A creature with 5 power would round up to 5.)";
const CHAOS_TEXT =
  "Whenever Chaos ensues, Amass Fans 5. (Put five +1/+1 counters on an Army you control. It's also a Fan. If you don't control an army, create a 0/0 red Fan Army creature token first.)";

/** What `value` is short of the multiple of five at or above it. */
const shortOfFive = (value: EffectAmount): EffectAmount => ({
  difference: [{ product: [5, { half: value, round: "up", fraction: 5 }] }, value],
});

export default defineCard({
  name: "The Sphere",
  colors: [],
  types: ["plane"],
  subtypes: ["Las Vegas"],
  text: `${ROUND_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "becomes-blocked", who: "you-control", filter: { type: "creature" } },
      targets: [],
      effect: {
        kind: "modify-pt",
        target: "trigger-object",
        power: shortOfFive({ powerOf: "trigger-object", doubling: true }),
        toughness: shortOfFive({ toughnessOf: "trigger-object", doubling: true }),
        duration: "permanent",
      },
      resolve: null,
      text: ROUND_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: { kind: "amass", amount: 5, creatureType: "Fan", token: "Fan Army Token" },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
