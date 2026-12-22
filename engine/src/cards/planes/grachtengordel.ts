import { defineCard } from "../define.js";
import { CHAOS } from "../plane-helpers.js";

// OUNK, a playtest card. "When you planeswalk here" is "When you planeswalk to
// Grachtengordel". "All Vehicles" is every player's, crewed or not, and each
// has the draw for its own controller. "It becomes an Island" states no
// duration, so it's one for good, flood counter or none (rule 611.2a); the
// counters are then counted on every permanent, whoever put them there.

const BOAT_TEXT =
  "When you planeswalk here, each player creates a 3/2 Rondvaartboot Vehicle artifact token with crew 1.";
const DRAW_TEXT = "Whenever this creature deals combat damage to a player, draw a card.";
const VEHICLE_TEXT = `All Vehicles have islandwalk and "${DRAW_TEXT}"`;
const CHAOS_TEXT =
  "Whenever chaos ensues, put a flood counter on target land. It becomes an Island in addition to its other types. Then draw a card for each flood counter among permanents on the battlefield.";

export default defineCard({
  name: "Grachtengordel",
  colors: [],
  types: ["plane"],
  subtypes: ["Amsterdam"],
  text: `${BOAT_TEXT}\n${VEHICLE_TEXT}\n${CHAOS_TEXT}`,
  static: [
    {
      affects: { scope: "filter", filter: { subtype: "Vehicle" } },
      grantKeywords: ["islandwalk"],
      grantsTriggered: [
        {
          trigger: { on: "deals-combat-damage-to-player", who: "self" },
          targets: [],
          effect: { kind: "draw", amount: 1 },
          resolve: null,
          text: DRAW_TEXT,
        },
      ],
      text: VEHICLE_TEXT,
    },
  ],
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: { kind: "create-token", token: "Rondvaartboot Vehicle Token", count: 1, who: "each-player" },
      resolve: null,
      text: BOAT_TEXT,
    },
    {
      trigger: CHAOS,
      targets: ["land"],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-counter", target: 0, counter: "flood", amount: 1 },
          { kind: "become", target: 0, addSubtypes: ["Island"], duration: "permanent" },
          { kind: "draw", amount: { aggregate: "sum", of: { counters: "flood" }, filter: {} } },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
