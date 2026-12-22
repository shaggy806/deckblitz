import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";
import { EVERY_CREATURE_TYPE, EVERY_LAND_TYPE } from "../../subtypes.js";

// OUNK, a playtest card. The brackets are taken to say what an everything
// counter does, as Omo, Queen of Vesuva's own abilities say it: a land with
// one is every land type, a nonland creature every creature type, for as long
// as it has the counter — so past the plane being left, no duration being
// stated (rule 611.2a), and no longer once the counter is gone. A land
// creature gets the land types, as it does from Omo; a creature type shows
// only while it's a creature (rule 205.3d). "Number of everything counters
// among permanents" counts every player's, and is read as the discover
// resolves; the chaos ability's tokens are copies without the counters.

const COUNTER_TEXT =
  "When you planeswalk here and at the beginning of your upkeep, put an everything counter on target creature or land you control. (It has all creature types or all land types.)";
const DISCOVER_TEXT = "Whenever you attack, discover X, where X is number of everything counters among permanents.";
const CHAOS_TEXT =
  "Whenever chaos ensues, for each permanent you control with an everything counter on it, create a token that's a copy of it.";

const EVERYTHING = { whileCounter: "everything" } as const;

const COUNTER = {
  targets: [{ kind: "permanent", whose: "you", filter: { typesAnyOf: ["creature", "land"] } }],
  effect: {
    kind: "sequence",
    effects: [
      { kind: "add-counter", target: 0, counter: "everything", amount: 1 },
      {
        kind: "conditional",
        condition: { kind: "target", index: 0, filter: { type: "land" } },
        then: { kind: "become", target: 0, addSubtypes: [EVERY_LAND_TYPE], duration: EVERYTHING },
        else: { kind: "become", target: 0, addSubtypes: [EVERY_CREATURE_TYPE], duration: EVERYTHING },
      },
    ],
  },
  resolve: null,
  text: COUNTER_TEXT,
} as const;

export default defineCard({
  name: "Bagel Valley",
  colors: [],
  types: ["plane"],
  subtypes: ["Lorwyn"],
  text: `${COUNTER_TEXT}\n${DISCOVER_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    // One ability with two trigger events (rule 603.2), as two triggers.
    { trigger: { on: "event", event: "planeswalks-to", who: "self" }, ...COUNTER },
    { trigger: { on: "step-begins", step: "upkeep", who: "you" }, ...COUNTER },
    {
      trigger: { on: "attack-with", who: "you", atLeast: 1 },
      targets: [],
      effect: { kind: "discover", amount: { aggregate: "sum", of: { counters: "everything" }, filter: {} } },
      resolve: null,
      text: DISCOVER_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "create-token-copy",
        of: { each: { controlledBy: "you", counters: { kind: "everything", compare: { op: "gte", n: 1 } } } },
        count: 1,
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
