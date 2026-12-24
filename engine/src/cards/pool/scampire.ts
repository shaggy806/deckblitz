import { defineCard } from "../define.js";

export default defineCard({
  name: "Scampire",
  manaCost: "{2}{B}",
  colors: ["B"],
  types: ["creature"],
  subtypes: ["Vampire", "Employee"],
  power: 1,
  toughness: 3,
  text:
    "When Scampire enters, you get {TK}, then you may put a sticker on a creature card in your graveyard.\n" +
    "{3}{B}: Return target creature card with a sticker on it from your graveyard to the battlefield. That creature gains haste. Exile it at the beginning of the next end step. Activate only as a sorcery.",
  triggered: [
    {
      trigger: { on: "enters-battlefield", who: "self" },
      targets: [],
      resolve: null,
      // The card is chosen as this resolves, not targeted; the sticker stays
      // on it in the graveyard (rule 123.5).
      effect: {
        kind: "sequence",
        effects: [
          { kind: "add-player-counters", counter: "ticket", amount: 1 },
          {
            kind: "look-and-choose",
            zone: "graveyard",
            filter: { type: "creature" },
            min: 0,
            max: 1,
            destination: "stay",
            leftover: "stay",
            prompt: "You may put a sticker on a creature card in your graveyard",
            then: { kind: "put-sticker", sticker: "any", on: 0, optional: true },
          },
        ],
      },
      text: "When Scampire enters, you get {TK}, then you may put a sticker on a creature card in your graveyard.",
    },
  ],
  activated: [
    {
      cost: { mana: "{3}{B}", tap: false },
      sorcerySpeed: true,
      targets: [{ kind: "card-in-graveyard", whose: "you", filter: { type: "creature", stickered: true } }],
      effect: {
        kind: "sequence",
        effects: [
          { kind: "put-onto-battlefield", target: 0 },
          { kind: "grant-keyword", target: 0, keyword: "haste", duration: "permanent" },
          {
            kind: "delayed-trigger",
            about: "put-onto-battlefield",
            at: { step: "end" },
            effect: { kind: "exile", target: 0 },
            text: "Exile the creature Scampire returned to the battlefield.",
          },
        ],
      },
      resolve: null,
      text: "{3}{B}: Return target creature card with a sticker on it from your graveyard to the battlefield. That creature gains haste. Exile it at the beginning of the next end step. Activate only as a sorcery.",
    },
  ],
});
