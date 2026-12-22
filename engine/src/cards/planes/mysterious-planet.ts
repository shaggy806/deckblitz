import { defineCard } from "../define.js";
import { station, stationBand } from "../helpers.js";
import { CHAOS } from "../plane-helpers.js";

// Unknown Event playtest card. Station (rule 702.184a) and a station symbol
// (721.2a) on a plane: the planar controller stations it with their own
// creatures on their own turn, the charge counters stay on it as control
// passes round the table, and turned face down they're gone (901.7a). With
// six it has the attack trigger, for whoever attacks as its controller.

const STATION_TEXT =
  "Station (Tap another creature you control: Put charge counters equal to its power on this Planet. Station only as a sorcery.)";
const LANDER_TEXT = "Whenever you attack a player, create a Lander token.";
const CHAOS_TEXT = "Whenever chaos ensues, put a +1/+1 counter on each creature you control. Untap those creatures.";

const CREATURES = { type: "creature", controlledBy: "you" } as const;

export default defineCard({
  name: "Mysterious Planet",
  colors: [],
  types: ["plane"],
  subtypes: ["Sothera System"],
  text: `${STATION_TEXT}\n6+: ${LANDER_TEXT} (It's an artifact with {2}, {T}, Sacrifice this token: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.")\n${CHAOS_TEXT}`,
  static: [
    stationBand(6, {
      grantsTriggered: [
        {
          trigger: { on: "attacks-player", who: "you", defender: "any" },
          targets: [],
          effect: { kind: "create-token", token: "Lander Token", count: 1 },
          resolve: null,
          text: LANDER_TEXT,
        },
      ],
      text: `6+: ${LANDER_TEXT}`,
    }),
  ],
  activated: [{ ...station(STATION_TEXT), zone: "command" }],
  triggered: [
    {
      trigger: CHAOS,
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-counter-all", filter: CREATURES, counter: "+1/+1", amount: 1 },
          { kind: "untap-all", filter: CREATURES },
        ],
      },
      resolve: null,
      text: CHAOS_TEXT,
    },
  ],
});
