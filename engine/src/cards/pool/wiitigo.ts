import { defineCard } from "../define.js";

// Legends (LEG). EDHREC rank 30968.
//
// "Since your last upkeep" is read in this upkeep, so it's the upkeep of your
// previous turn on (Echo's reading, rule 702.30a): the `turn-history` window
// `since-your-last-upkeep`, over this creature in its current stint
// (`selfOnly`, rule 400.7), whoever controlled it as it blocked or was
// blocked (509.1h). Not an intervening "if": the trigger always fires, and
// adds or removes as it resolves. Any +1/+1 counter can be removed (the
// ruling).
const ENTER_TEXT = "This creature enters with six +1/+1 counters on it.";
const UPKEEP_TEXT =
  "At the beginning of your upkeep, put a +1/+1 counter on this creature if it has blocked or been blocked since your last upkeep. Otherwise, remove a +1/+1 counter from it.";

const since = (what: "blockers" | "blocked-attackers") =>
  ({ kind: "turn-history", what, who: "any-player", window: "since-your-last-upkeep", selfOnly: true }) as const;

export default defineCard({
  name: "Wiitigo",
  manaCost: "{3}{G}{G}{G}",
  colors: ["G"],
  types: ["creature"],
  subtypes: ["Yeti"],
  power: 0,
  toughness: 0,
  text: `${ENTER_TEXT}\n${UPKEEP_TEXT}`,
  static: [
    {
      affects: { scope: "self" },
      replacement: { event: "enters-battlefield", counters: { kind: "+1/+1", amount: 6 } },
      text: ENTER_TEXT,
    },
  ],
  triggered: [
    {
      trigger: { on: "step-begins", step: "upkeep", who: "you" },
      targets: [],
      effect: {
        kind: "conditional",
        condition: { kind: "any", of: [since("blockers"), since("blocked-attackers")] },
        then: { kind: "add-counter", target: "source", counter: "+1/+1", amount: 1 },
        else: { kind: "remove-counter", target: "source", counter: "+1/+1", amount: 1 },
      },
      resolve: null,
      text: UPKEEP_TEXT,
    },
  ],
});
