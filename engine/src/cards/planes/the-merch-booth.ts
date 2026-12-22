import type { ActivatedAbility } from "../../abilities.js";
import type { EffectSpec } from "../../effects.js";
import { defineCard } from "../define.js";

// Unknown Event playtest card. "You get ❖" is read as "you get {TK}" is (rule
// 107.17): ❖ is a counter of its own that a player has (122.1) and keeps as
// they planeswalk away, and what a ❖ before a dash says is spent is the cost
// of an activated ability of the plane's, the planar controller's to activate
// (602.1, 602.2, 901.6). "Spend ❖ only during your turn" is on each of them,
// the only ways there are to spend it. Its first line is three triggers.

const GET_TEXT =
  "When you planeswalk here, at the beginning of your upkeep, and whenever you roll the planar die, you get ❖.";
const FOOD_TEXT = "❖ — Create a Food token.";
const TOY_TEXT = "❖ ❖ — Create a 1/1 colorless Toy artifact creature token named Fblthp.";
const DRAW_TEXT = "❖ ❖ ❖ ❖ — Draw two cards.";

const GET = { kind: "add-player-counters", counter: "❖", amount: 1 } as const;

/** What `spent` ❖ buys, only during your turn. */
const buy = (spent: number, effect: EffectSpec, text: string): ActivatedAbility => ({
  zone: "command",
  cost: { mana: null, tap: false, do: { kind: "remove-player-counters", counter: "❖", amount: spent } },
  condition: { kind: "your-turn" },
  targets: [],
  effect,
  resolve: null,
  text,
});

export default defineCard({
  name: "The Merch Booth",
  colors: [],
  types: ["plane"],
  subtypes: ["MagicCon"],
  text: `${GET_TEXT} Spend ❖ only during your turn.\n${FOOD_TEXT}\n${TOY_TEXT}\n${DRAW_TEXT}`,
  activated: [
    buy(1, { kind: "create-token", token: "Food Token", count: 1 }, FOOD_TEXT),
    buy(2, { kind: "create-token", token: "Fblthp", count: 1 }, TOY_TEXT),
    buy(4, { kind: "draw", amount: 2 }, DRAW_TEXT),
  ],
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: GET,
      resolve: null,
      text: GET_TEXT,
    },
    { trigger: { on: "step-begins", step: "upkeep", who: "you" }, targets: [], effect: GET, resolve: null, text: GET_TEXT },
    {
      trigger: { on: "event", event: "rolls-planar-die", who: "you" },
      targets: [],
      effect: GET,
      resolve: null,
      text: GET_TEXT,
    },
  ],
});
