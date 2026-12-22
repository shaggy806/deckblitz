import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK, a playtest card. The players search in turn, then every land enters
// at once and the libraries are shuffled (rule 101.4); then each player who
// got a Desert that way, one or two of them, makes one Snake. "That player" in
// the chaos ability can only be the one making the Snakes, you. The nonbasic
// land types are rule 205.3i's but for Forest, Island, Mountain, Plains and
// Swamp; one several of the lands have counts once.

const SEARCH_TEXT =
  "Whenever you planeswalk here, each player searches their library for up to two basic land or Desert cards and puts them onto the battlefield tapped, then shuffles their library. If a Desert entered the battlefield under a player's control this way, they create a 1/1 black Snake creature token with deathtouch.";
const CHAOS_TEXT =
  "Whenever Chaos ensues, create X 1/1 black Snake creature token with deathtouch, where X is 1 plus the number of nonbasic land types among lands that player controls.";

const SNAKE = "Black Deathtouch Snake Token";

export default defineCard({
  name: "Mojave Desert",
  colors: [],
  types: ["plane"],
  subtypes: ["Las Vegas"],
  text: `${SEARCH_TEXT}\n${CHAOS_TEXT}`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "for-each-player",
            who: "each-player",
            choicesHeld: true,
            effect: {
              kind: "search-library",
              filter: { anyOf: [{ type: "land", supertype: "basic" }, { subtype: "Desert" }] },
              destination: "battlefield",
              enterTapped: true,
              min: 0,
              max: 2,
              who: "that-player",
            },
          },
          {
            kind: "for-each-player",
            who: "each-player",
            whoseAmount: { thisWay: "put-onto-battlefield", who: "each", filter: { subtype: "Desert" } },
            simultaneous: true,
            effect: { kind: "create-token", token: SNAKE, count: 1, who: "that-player" },
          },
        ],
      },
      resolve: null,
      text: SEARCH_TEXT,
    },
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "create-token",
        token: SNAKE,
        count: {
          sum: [
            1,
            {
              aggregate: "distinct",
              of: { subtypesOf: "land", nonbasic: true },
              filter: { type: "land", controlledBy: "you" },
            },
          ],
        },
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
