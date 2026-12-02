import { defineCard } from "../define.js";
import { putStickerOnPermanentYouOwn } from "../helpers.js";

const END =
  "At the beginning of your end step, if you control an Employee, a Performer, or a Robot, you may get {TK} or create a Treasure token. If you control all three, you may put a sticker on a nonland permanent you own.";

const controlsA = (subtype: string) =>
  ({ kind: "controls", filter: { subtype, controlledBy: "you" }, atLeast: 1 }) as const;

export default defineCard({
  name: "Done for the Day",
  manaCost: "{2}{G}",
  colors: ["G"],
  types: ["enchantment"],
  text: END,
  triggered: [
    {
      trigger: { on: "step-begins", step: "end", who: "you" },
      condition: { kind: "any", of: [controlsA("Employee"), controlsA("Performer"), controlsA("Robot")] },
      targets: [],
      resolve: null,
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "modal",
            minModes: 0,
            maxModes: 1,
            modes: [
              { text: "You get {TK}.", effect: { kind: "add-player-counters", counter: "ticket", amount: 1 } },
              { text: "Create a Treasure token.", effect: { kind: "create-token", token: "Treasure Token", count: 1 } },
            ],
          },
          {
            kind: "conditional",
            condition: { kind: "all", of: [controlsA("Employee"), controlsA("Performer"), controlsA("Robot")] },
            then: putStickerOnPermanentYouOwn(),
          },
        ],
      },
      text: END,
    },
  ],
});
