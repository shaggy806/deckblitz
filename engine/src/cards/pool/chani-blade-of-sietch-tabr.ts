import { defineCard } from "../define.js";

// EDHREC rank 20331.

export default defineCard({
  name: "Chani, Blade of Sietch Tabr",
  manaCost: "{3}{R}{G}",
  colors: ["R", "G"],
  supertypes: ["legendary"],
  types: ["creature"],
  subtypes: ["Human", "Warrior"],
  power: 3,
  toughness: 3,
  keywords: ["double-strike"],
  text: "Double strike\nYou may play an additional land on each of your turns.\nLandfall — Whenever a land you control enters, put a +1/+1 counter on target creature. If that land is a Desert, that creature gains vigilance, hexproof, and haste until end of turn.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "you-control", filter: { type: "land" } },
      targets: ["creature"],
      // "That land" as it resolves, or as it last existed (rule 608.2h).
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-counter", target: 0, counter: "+1/+1", amount: 1 },
          {
            kind: "conditional",
            condition: { kind: "trigger-object", filter: { subtype: "Desert" } },
            then: {
              kind: "sequence",
              effects: [
                { kind: "grant-keyword", target: 0, keyword: "vigilance", duration: "end-of-turn" },
                { kind: "grant-keyword", target: 0, keyword: "hexproof", duration: "end-of-turn" },
                { kind: "grant-keyword", target: 0, keyword: "haste", duration: "end-of-turn" },
              ],
            },
          },
        ],
      },
      resolve: null,
      text: "Landfall — Whenever a land you control enters, put a +1/+1 counter on target creature. If that land is a Desert, that creature gains vigilance, hexproof, and haste until end of turn.",
    },
  ],
  static: [
    {
      affects: { scope: "self" },
      extraLandsPerTurn: 1,
      text: "You may play an additional land on each of your turns.",
    },
  ],
});
