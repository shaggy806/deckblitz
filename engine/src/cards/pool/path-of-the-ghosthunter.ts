import { defineCard } from "../define.js";

// EDHREC rank 16226. March of the Machine Commander.
//
// Will of the Planeswalkers is a vote (rule 701.38), Path of the Enigma's
// shape. Only the planar controller of a Planechase game can planeswalk (rule
// 701.31a), and "chaos ensues" triggers only a plane's chaos ability (311.7),
// so outside Planechase neither result does anything; the vote itself still
// happens.

export default defineCard({
  name: "Path of the Ghosthunter",
  manaCost: "{X}{1}{W}",
  colors: ["W"],
  types: ["sorcery"],
  text: "Create X 1/1 white Spirit creature tokens with flying.\nWill of the Planeswalkers — Starting with you, each player votes for planeswalk or chaos. If planeswalk gets more votes, planeswalk. If chaos gets more votes or the vote is tied, chaos ensues.",
  effect: {
    kind: "sequence",
    effects: [
      { kind: "create-token", token: "Spirit Token", count: "x" },
      { kind: "vote", for: { options: ["planeswalk", "chaos"] } },
      // "If planeswalk gets more votes": strictly more; a tie is chaos.
      { kind: "conditional", condition: { kind: "vote-won", option: 0 }, then: { kind: "planeswalk" }, else: { kind: "chaos-ensues" } },
    ],
  },
});
