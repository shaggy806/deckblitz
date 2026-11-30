import type { CardFilter } from "../../filter.js";
import { defineCard } from "../define.js";

// Fallen Empires. EDHREC rank 31667.
//
// Rulings:
//   [2004-10-04] A player can choose zero or one Plains if they want.
//   [2004-10-04] The creatures are tapped during spell resolution.
//   [2004-10-04] The color of creature to be tapped is set when the effect is announced and even if
//     you use Sleight of Mind after that, you can't change what color creature needs to be tapped
//     to prevent the destruction.
//
// "Can't be the target of white spells or abilities from white sources" — any
// player's, its controller's too, and not protection (damage and attaching
// aren't stopped): `hexproofFrom` with `anyController` and `notHexproof`, as
// Mercenary Informer's.
//
// The ability is its two sentences in order, each player in turn from the
// active player (rule 101.4): first each player chooses any number of their
// untapped white creatures (`chooser: "that-player"`), held and tapped
// together once all have chosen (`choicesHeld`, `tap`'s `atRelease` — not
// "chosen this way", so a creature that's a Plains isn't spared by being
// tapped), then each player chooses up to two Plains — anyone's — for
// each creature *they* tapped (`thisWay: "tapped"` counted by the tapped
// creature's controller), each choice only recorded (`thenTogether`, an empty
// `then`) so a later player sees the earlier ones. Then one `destroy-all` of
// every Plains no player chose: one event.
const TARGET_TEXT = "This enchantment can't be the target of white spells or abilities from white sources.";
const RAID_TEXT =
  "Sacrifice an Orc: Each player may tap any number of untapped white creatures they control. For each creature tapped this way, that player chooses up to two Plains. Then destroy all Plains that weren't chosen this way by any player.";

const UNTAPPED_WHITE_CREATURE: CardFilter = { type: "creature", colors: ["W"], tapped: false, controlledBy: "you" };
const PLAINS: CardFilter = { subtype: "Plains" };

export default defineCard({
  name: "Raiding Party",
  manaCost: "{2}{R}",
  colors: ["R"],
  types: ["enchantment"],
  text: `${TARGET_TEXT}\n${RAID_TEXT}`,
  static: [{ affects: { scope: "self" }, hexproofFrom: { colors: ["W"], anyController: true, notHexproof: true }, text: TARGET_TEXT }],
  activated: [
    {
      cost: { mana: null, tap: false, sacrifice: { filter: { subtype: "Orc" } } },
      targets: [],
      effect: {
        kind: "sequence",
        effects: [
          {
            kind: "for-each-player",
            who: "each-player",
            choicesHeld: true,
            effect: {
              kind: "choose-permanents",
              chooser: "that-player",
              filter: UNTAPPED_WHITE_CREATURE,
              min: 0,
              // Read from the controller's side, so every player's: the offer
              // is the chooser's own (as Dream Tides').
              upTo: { countOf: { type: "creature", colors: ["W"], tapped: false } },
              // Held, then tapped together once every player has chosen
              // (rule 101.4), as Nihiloor's are.
              then: { kind: "tap", target: 0, atRelease: true },
              prompt: "Tap any number of untapped white creatures you control",
            },
          },
          {
            kind: "for-each-player",
            who: "each-player",
            effect: {
              kind: "choose-permanents",
              chooser: "that-player",
              filter: PLAINS,
              min: 0,
              upTo: { product: [{ thisWay: "tapped", who: "that-player" }, 2] },
              thenTogether: true,
              then: { kind: "sequence", effects: [] },
              prompt: "Choose up to two Plains for each creature you tapped (the rest are destroyed)",
            },
          },
          { kind: "destroy-all", filter: { subtype: "Plains", notThisWay: "chosen" } },
        ],
      },
      resolve: null,
      text: RAID_TEXT,
    },
  ],
});
