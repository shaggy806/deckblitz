import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. "Raid" is an ability word, with no rules of its
// own (rule 207.2c): the ability counts the players dealt combat damage this
// turn, by whatever creature and whether they're still in the game, you
// included. A point counter is a counter a player has (122.1) and does nothing
// of itself; they stay with their players as the planar controller changes.
// "The most … or tied for the most" is asked of everyone at once as you
// planeswalk away: with no point counters anywhere, every player is tied.
// "Proliferate for each Pirate" is that many proliferates one after another
// (701.34a), counted as the ability resolves; they reach point counters too.

const RAID_TEXT =
  "Raid — At the beginning of your second main phase, for each player dealt combat damage this turn, you get a point counter and create a 2/2 black Pirate creature token with menace.";
const AWAY_TEXT =
  "Whenever you planeswalk away from here, each player with the most point counters or tied for the most point counters creates three Treasure tokens and draws three cards. Then remove all point counters from each player.";
const CHAOS_TEXT = "Whenever Chaos ensues, proliferate for each Pirate you control.";

const DEALT_DAMAGE = { playersWithTurnStat: "combat-damage-taken", who: "each-player" } as const;

export default defineCard({
  name: "Raiders' Allegiance",
  colors: [],
  types: ["plane"],
  subtypes: ["Ixalan"],
  text: `${RAID_TEXT}\n${AWAY_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "step-begins", step: "postcombat-main", who: "you" },
      condition: { kind: "turn-structure", mainPhase: 2 },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-player-counters", counter: "point", amount: DEALT_DAMAGE },
          { kind: "create-token", token: "Pirate Token", count: DEALT_DAMAGE },
        ],
      },
      resolve: null,
      text: RAID_TEXT,
    },
    {
      trigger: { on: "event", event: "planeswalks-away-from", who: "self" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "for-each-player",
            who: "each-player",
            whoIf: {
              kind: "of-player",
              player: "that-player",
              condition: {
                kind: "player-compare",
                stat: { playerCounters: "point" },
                compare: "at-least",
                than: "each-opponent",
              },
            },
            effect: {
              kind: "sequence",
              effects: [
                { kind: "create-token", token: "Treasure Token", count: 3, who: "that-player" },
                { kind: "draw", amount: 3, who: "that-player" },
              ],
            },
          },
          { kind: "remove-player-counters", counter: "point", amount: "all", who: "each-player" },
        ],
      },
      resolve: null,
      text: AWAY_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "repeat",
        times: { countOf: { subtype: "Pirate", controlledBy: "you" } },
        effect: { kind: "proliferate" },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
