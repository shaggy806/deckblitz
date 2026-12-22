import { defineCard } from "../define.js";

// Unknown Event playtest card. Spatial Merging, the rest going under in a
// random order, and every triggered ability of the two planes triggering an
// additional time: for as long as each stays face up, from "when you
// planeswalk to" it to "when you planeswalk away from" it, which looks back at
// the plane that was left. Turned face up again it's a new object (rule
// 901.7a), and triggers once. With one plane left to find, there is one to
// planeswalk to. The abilities that trigger twice are the planes' own: not
// ones they give to permanents, nor ones set up to trigger later.

const TEXT =
  "When you encounter this phenomenon, reveal cards from the top of your planar deck until you reveal two plane cards. Simultaneously planeswalk to both of them. Put all other cards revealed this way on the bottom of your planar deck in a random order. For each of those planes, if a triggered ability of that plane triggers, that ability triggers an additional time.";

export default defineCard({
  name: "Fractured Realities",
  colors: [],
  types: ["phenomenon"],
  text: `${TEXT} (This includes abilities that trigger when you planeswalk there.)`,
  triggered: [
    {
      trigger: { on: "event", event: "planeswalks-to", who: "self" },
      targets: [],
      effect: {
        kind: "reveal-planar-deck",
        reveal: { untilPlanes: 2 },
        then: "planeswalk",
        rest: "random",
        triggersAgain: true,
      },
      resolve: null,
      text: TEXT,
    },
  ],
});
