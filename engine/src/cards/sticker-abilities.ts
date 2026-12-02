/**
 * What each ability sticker on Unfinity's sticker sheets says, as abilities
 * (rule 123.7): "An ability sticker on a permanent or on a card in a zone
 * other than the battlefield causes that object to gain the ability that is
 * printed on that sticker" — a layer-6 grant (613.1f) at the sticker's
 * timestamp, so a later loss of all abilities takes it away, and it goes with
 * the object into another public zone (123.5).
 *
 * Keyed by the sheet's collector number in Unfinity Sticker Sheets (SUNF —
 * `stickers.ts`'s `STICKER_SHEETS`), each sheet's two ability stickers in the
 * order its Oracle text lists them (`StickerSheet.abilities`). `null` is a
 * sticker the engine can't run exactly yet: a sheet with one isn't among the
 * sheets a deck brings by default (`playableStickerSheets`), since a player
 * with it could put a sticker that does the wrong thing (rule zero,
 * AUTHORING.md §0). Every non-null entry is checked against the sheet's text
 * (`test/sticker-abilities.test.ts`).
 *
 * "This creature" / "this permanent" on a sticker is the object it's on: a
 * triggered or activated ability here is written as the card it's on would
 * write it (`who: "self"`, `target: "source"`).
 *
 * See docs/plans/stickers.md.
 */

import type { ActivatedAbility, TriggeredAbility } from "../abilities.js";
import type { PtModifier } from "../state.js";
import type { SelfPlay } from "../play-permission.js";
import type { Keyword, StaticAbility } from "./define.js";
import { STICKER_SHEETS, type StickerSheet } from "../stickers.js";
import { afflict, bushido, mentor, outlast, persist, provoke, undying, ward } from "./helpers.js";

/** One ability sticker's abilities: what an object with it gains. */
export interface StickerAbility {
  /** Its keywords that are plain `Keyword`s (Flying, Haste, Deathtouch). */
  readonly keywords?: readonly Keyword[];
  /** Protection it grants (rule 702.16), as `PtModifier.protection`. */
  readonly protection?: PtModifier["protection"];
  /** Its triggered abilities, keyword ones included (Afflict 2, Prowess). */
  readonly triggered?: readonly TriggeredAbility[];
  /** Its activated abilities (Outlast {1}, "{T}: Add {C}{C}…"). */
  readonly activated?: readonly ActivatedAbility[];
  /** Its static abilities (Hellbent's "+3/+3 as long as…"). */
  readonly static?: readonly StaticAbility[];
  /** "You may cast this card from your graveyard…": a permission to play the
   * card it's on, as a card's own `mayPlaySelf`. */
  readonly mayPlaySelf?: SelfPlay;
}

/** The modifier an ability sticker puts on the object it's on: its grants
 * at `timestamp` (the sticker's, rule 613.7k), carried with the object while
 * the sticker is (`PtModifier.sticker`). */
export function stickerAbilityModifier(
  ability: StickerAbility,
  sticker: { readonly sheet: string; readonly index: number },
  timestamp: number,
): PtModifier {
  return {
    power: 0,
    toughness: 0,
    untilEndOfTurn: false,
    keywords: [...(ability.keywords ?? [])],
    ...(ability.protection !== undefined ? { protection: ability.protection } : {}),
    ...(ability.triggered !== undefined ? { grantsTriggered: [...ability.triggered] } : {}),
    ...(ability.activated !== undefined ? { grantsActivated: [...ability.activated] } : {}),
    ...(ability.static !== undefined ? { grantsStatic: [...ability.static] } : {}),
    ...(ability.mayPlaySelf !== undefined ? { grantsMayPlaySelf: ability.mayPlaySelf } : {}),
    sticker: { kind: "ability", sheet: sticker.sheet, index: sticker.index },
    timestamp,
  };
}

/** Each sheet's two ability stickers, by collector number. */
export const STICKER_ABILITIES: Readonly<Record<number, readonly [StickerAbility | null, StickerAbility | null]>> = {
  1: [
    { keywords: ["haste"] },
    // Works where the card is in the graveyard, the sticker kept there (rule
    // 123.5); a land can't be cast, so it's no permission for one.
    { mayPlaySelf: { from: ["graveyard"], payLife: 2 } },
  ],
  2: [
    { keywords: ["deathtouch"] },
    {
      triggered: [
        {
          trigger: { on: "deals-combat-damage-to-player", who: "self" },
          targets: [],
          effect: { kind: "create-token", token: "Squirrel Token", count: { triggerValue: true } },
          resolve: null,
          text: "Whenever this creature deals combat damage to a player, create that many 1/1 green Squirrel creature tokens.",
        },
      ],
    },
  ],
  3: [
    { keywords: ["menace"] },
    {
      triggered: [
        {
          ...persist(),
          text: "Persist (When this permanent dies, if it had no -1/-1 counters on it, return it to the battlefield under its owner's control with a -1/-1 counter on it.)",
        },
      ],
    },
  ],
  4: [
    {
      // Two instances of exalted: each triggers on its own (rule 702.83b).
      triggered: [0, 1].map(
        (): TriggeredAbility => ({
          trigger: { on: "attacks-alone", who: "you-control" },
          targets: [],
          effect: { kind: "modify-pt", target: "trigger-object", power: 1, toughness: 1, duration: "end-of-turn" },
          resolve: null,
          text: "Exalted, exalted (Whenever a creature you control attacks alone, it gets +1/+1 until end of turn for each instance of exalted among permanents you control.)",
        }),
      ),
    },
    { keywords: ["shadow"] },
  ],
  5: [
    {
      triggered: [
        {
          trigger: { on: "cast-spell", who: "you" },
          targets: [],
          effect: {
            kind: "modify-pt",
            target: "source",
            power: { genericManaOf: "trigger-object" },
            toughness: { genericManaOf: "trigger-object" },
            duration: "end-of-turn",
          },
          resolve: null,
          text: "Whenever you cast a spell, this creature gets +X/+X until end of turn, where X is the amount of generic mana in that spell's mana cost.",
        },
      ],
    },
    { keywords: ["hexproof"] },
  ],
  6: [
    { keywords: ["first-strike"] },
    {
      triggered: [
        {
          trigger: { on: "deals-combat-damage-to-player", who: "self" },
          targets: [],
          effect: { kind: "draw", amount: { triggerValue: true } },
          resolve: null,
          text: "Whenever this creature deals combat damage to a player, draw that many cards.",
        },
      ],
    },
  ],
  7: [
    {
      activated: [
        {
          cost: { mana: null, tap: false, sacrifice: "self" },
          targets: [],
          effect: { kind: "draw", amount: 2 },
          resolve: null,
          text: "Sacrifice this permanent: Draw two cards.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "attacks", who: "self" },
          targets: [],
          effect: { kind: "proliferate" },
          resolve: null,
          text: "Whenever this creature attacks, proliferate. (Choose any number of permanents and/or players, then give each another counter of each kind already there.)",
        },
      ],
    },
  ],
  8: [
    {
      activated: [
        {
          cost: { mana: null, tap: true },
          targets: [],
          effect: {
            kind: "add-mana",
            mana: "C",
            amount: 2,
            spendOnly: { spell: { notTypes: ["creature"] }, text: "Spend this mana only to cast noncreature spells." },
          },
          resolve: null,
          text: "{T}: Add {C}{C}. Spend this mana only to cast noncreature spells.",
        },
      ],
    },
    { keywords: ["infect"] },
  ],
  9: [
    {
      triggered: bushido(2, "Bushido 2 (Whenever this creature blocks or becomes blocked, it gets +2/+2 until end of turn.)"),
    },
    { keywords: ["double-strike"] },
  ],
  10: [
    { keywords: ["vigilance"] },
    {
      activated: [
        {
          cost: { mana: "{1}", tap: true },
          targets: ["creature"],
          effect: { kind: "tap", target: 0 },
          resolve: null,
          text: "{1}, {T}: Tap target creature.",
        },
      ],
    },
  ],
  11: [
    { keywords: ["lifelink"] },
    {
      static: [
        {
          affects: { scope: "self" },
          restrictions: ["must-be-blocked-if-able"],
          text: "This creature must be blocked if able.",
        },
      ],
      triggered: [
        {
          trigger: { on: "becomes-blocked", who: "self" },
          targets: [],
          effect: {
            kind: "modify-pt",
            target: "source",
            power: { blockersOf: "source" },
            toughness: { blockersOf: "source" },
            duration: "end-of-turn",
          },
          resolve: null,
          text: "Whenever this creature becomes blocked, it gets +1/+1 until end of turn for each creature blocking it.",
        },
      ],
    },
  ],
  12: [
    {
      triggered: [
        {
          trigger: { on: "attacks", who: "self" },
          targets: [],
          effect: { kind: "gain-life", amount: 2 },
          resolve: null,
          text: "Whenever this creature attacks, you gain 2 life.",
        },
      ],
    },
    { keywords: ["vigilance", "reach"] },
  ],
  13: [
    {
      triggered: [
        {
          trigger: { on: "attacks", who: "self" },
          targets: [],
          effect: { kind: "bolster", amount: 1 },
          resolve: null,
          text: "Whenever this creature attacks, bolster 1. (Choose a creature with the least toughness among creatures you control and put a +1/+1 counter on it.)",
        },
      ],
    },
    { keywords: ["indestructible"] },
  ],
  14: [
    {
      triggered: [
        {
          trigger: { on: "attacks", who: "self" },
          targets: [],
          effect: { kind: "scry", amount: 1 },
          resolve: null,
          text: "Whenever this creature attacks, scry 1.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "leaves-battlefield", who: "self" },
          targets: ["artifact-or-enchantment"],
          effect: {
            kind: "may",
            prompt: "Destroy target artifact or enchantment?",
            effect: { kind: "destroy", target: 0 },
          },
          resolve: null,
          text: "Whenever this permanent leaves the battlefield, you may destroy target artifact or enchantment.",
        },
      ],
    },
  ],
  15: [
    {
      activated: [
        {
          cost: { mana: null, tap: true },
          targets: ["creature"],
          effect: { kind: "grant-keyword", target: 0, keyword: "haste", duration: "end-of-turn" },
          resolve: null,
          text: "{T}: Target creature gains haste until end of turn.",
        },
      ],
    },
    { keywords: ["deathtouch", "lifelink"] },
  ],
  16: [
    {
      triggered: [
        {
          trigger: { on: "dies", who: "self" },
          targets: ["creature"],
          effect: {
            kind: "may",
            prompt: "Return target creature to its owner's hand?",
            effect: { kind: "return-to-hand", target: 0 },
          },
          resolve: null,
          text: "Whenever this permanent dies, you may return target creature to its owner's hand.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "attacks", who: "self" },
          targets: [],
          effect: {
            kind: "modify-pt-all",
            filter: { type: "creature", controlledBy: "you" },
            power: 1,
            toughness: 1,
            duration: "end-of-turn",
          },
          resolve: null,
          text: "Whenever this creature attacks, creatures you control get +1/+1 until end of turn.",
        },
      ],
    },
  ],
  17: [
    {
      triggered: [
        {
          ...mentor(),
          text: "Mentor (Whenever this creature attacks, put a +1/+1 counter on target attacking creature with lesser power.)",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "leaves-battlefield", who: "self" },
          targets: [{ kind: "permanent", filter: { type: "creature", power: { op: "gte", n: 4 } } }],
          effect: {
            kind: "may",
            prompt: "Destroy target creature with power 4 or greater?",
            effect: { kind: "destroy", target: 0 },
          },
          resolve: null,
          text: "When this permanent leaves the battlefield, you may destroy target creature with power 4 or greater.",
        },
      ],
    },
  ],
  18: [
    {
      triggered: [
        {
          trigger: { on: "attacks", who: "self" },
          targets: [],
          resolve: null,
          effect: { kind: "add-player-counters", counter: "ticket", amount: 1 },
          text: "Whenever this creature attacks, you get {TK}.",
        },
      ],
    },
    {
      triggered: [
        {
          ...undying(),
          text: "Undying (When this creature dies, if it had no +1/+1 counters on it, return it to the battlefield under its owner's control with a +1/+1 counter on it.)",
        },
      ],
    },
  ],
  19: [
    {
      triggered: [
        {
          trigger: { on: "deals-combat-damage-to-player", who: "self" },
          targets: ["creature-you-control"],
          effect: { kind: "flicker", target: 0 },
          resolve: null,
          text: "Whenever this creature deals combat damage to a player, exile target creature you control, then return it to the battlefield under its owner's control.",
        },
      ],
    },
    {
      activated: [
        {
          cost: { mana: null, tap: true },
          targets: [{ kind: "other", of: "permanent" }],
          effect: { kind: "untap", target: 0 },
          resolve: null,
          text: "{T}: Untap another target permanent.",
        },
      ],
    },
  ],
  20: [
    { keywords: ["trample"] },
    {
      activated: [
        {
          cost: { mana: "{3}", tap: false },
          targets: [],
          effect: { kind: "monstrosity", amount: 3 },
          resolve: null,
          text: "{3}: Monstrosity 3. (If this creature isn't monstrous, put three +1/+1 counters on it and it becomes monstrous.)",
        },
      ],
    },
  ],
  21: [
    {
      activated: [
        {
          ...outlast("{1}"),
          text: "Outlast {1} ({1}, {T}: Put a +1/+1 counter on this creature. Outlast only as a sorcery.)",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "dies", who: "self" },
          targets: [],
          resolve: null,
          effect: { kind: "add-player-counters", counter: "ticket", amount: 7 },
          text: "When this permanent dies, you get seven {TK}.",
        },
      ],
    },
  ],
  22: [
    {
      // Two instances of prowess, each triggering on its own (rule 702.108b).
      triggered: [0, 1].map(
        (): TriggeredAbility => ({
          trigger: { on: "cast-spell", who: "you", noncreatureOnly: true },
          targets: [],
          effect: { kind: "modify-pt", target: "source", power: 1, toughness: 1, duration: "end-of-turn" },
          resolve: null,
          text: "Prowess, prowess (Whenever you cast a noncreature spell, this creature gets +1/+1 until end of turn twice.)",
        }),
      ),
    },
    {
      activated: [
        {
          cost: { mana: "{2}", tap: true },
          targets: ["any-target"],
          effect: { kind: "damage", amount: 2, target: 0 },
          resolve: null,
          text: "{2}, {T}: This permanent deals 2 damage to any target.",
        },
      ],
    },
  ],
  23: [
    {
      triggered: [{ ...afflict(2), text: "Afflict 2 (Whenever this creature becomes blocked, defending player loses 2 life.)" }],
    },
    { keywords: ["flying"] },
  ],
  24: [
    {
      triggered: [
        {
          trigger: { on: "attacks", who: "self" },
          targets: ["permanent"],
          effect: { kind: "untap", target: 0 },
          resolve: null,
          text: "Whenever this creature attacks, untap target permanent.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "enters-battlefield", who: "you-control", filter: { type: "creature" } },
          targets: [],
          effect: {
            kind: "modify-pt-all",
            filter: { type: "creature", controlledBy: "you" },
            power: 1,
            toughness: 1,
            duration: "end-of-turn",
          },
          resolve: null,
          text: "Whenever a creature enters under your control, creatures you control get +1/+1 until end of turn.",
        },
      ],
    },
  ],
  25: [
    {
      triggered: [
        {
          trigger: { on: "leaves-battlefield", who: "self" },
          targets: [],
          effect: { kind: "create-token", token: "Food Token", count: 2 },
          resolve: null,
          text: "When this permanent leaves the battlefield, create two Food tokens. (They're artifacts with \"{2}, {T}, Sacrifice this artifact: You gain 3 life.\")",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "dies", who: "self" },
          targets: ["nonland-permanent"],
          effect: { kind: "destroy", target: 0 },
          resolve: null,
          text: "When this permanent dies, destroy target nonland permanent.",
        },
      ],
    },
  ],
  26: [
    {
      activated: [
        {
          cost: { mana: "{1}", tap: false },
          targets: [{ kind: "permanent", filter: { type: "creature" } }],
          effect: { kind: "become", target: 0, addSubtypes: ["(every creature type)"], duration: "end-of-turn" },
          resolve: null,
          text: "{1}: Target creature gains all creature types until end of turn.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "cast-spell", who: "you", orCopy: true, filter: { typesAnyOf: ["instant", "sorcery"] } },
          targets: [],
          effect: { kind: "draw", amount: 1 },
          resolve: null,
          text: "Magecraft — Whenever you cast or copy an instant or sorcery spell, draw a card.",
        },
      ],
    },
  ],
  27: [
    {
      activated: [
        {
          cost: { mana: null, tap: true },
          targets: ["player"],
          effect: {
            kind: "replacement-effect",
            duration: "end-of-turn",
            next: true,
            players: { target: 0 },
            replacement: { event: "would-roll-dice", who: "any-player", instead: { modify: { plus: 1 } }, ignoreChosen: true },
          },
          resolve: null,
          text: "{T}: The next time target player would roll one or more dice this turn, instead they roll that many dice plus one, then you choose one of those rolls to ignore.",
        },
      ],
    },
    { protection: { filter: { manaValueParity: "odd" } } },
  ],
  28: [
    {
      triggered: [
        {
          trigger: { on: "leaves-battlefield", who: "self" },
          targets: [],
          effect: { kind: "draw", amount: 1 },
          resolve: null,
          text: "When this permanent leaves the battlefield, draw a card.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "enters-battlefield", who: "you-control", filter: { type: "creature" } },
          targets: [],
          effect: {
            kind: "become",
            target: "source",
            power: 13,
            toughness: 13,
            addTypes: ["creature"],
            addSubtypes: ["Eldrazi"],
            duration: "end-of-turn",
          },
          resolve: null,
          text: "Whenever a creature enters under your control, this permanent becomes a 13/13 Eldrazi creature in addition to its other types until end of turn.",
        },
      ],
    },
  ],
  29: [
    { keywords: ["skulk"] },
    {
      triggered: [
        {
          trigger: { on: "attacks", who: "self" },
          targets: [],
          effect: {
            kind: "modify-pt-all",
            filter: { type: "creature", attacking: true },
            power: 1,
            toughness: 0,
            duration: "end-of-turn",
            exceptSource: true,
          },
          resolve: null,
          text: "Battle cry (Whenever this creature attacks, each other attacking creature gets +1/+0 until end of turn.)",
        },
      ],
    },
  ],
  30: [
    {
      activated: [
        {
          cost: { mana: null, tap: true },
          targets: [],
          effect: { kind: "sequence", effects: [{ kind: "draw", amount: 1 }, { kind: "discard", target: "you", amount: 1 }] },
          resolve: null,
          text: "{T}: Draw a card, then discard a card.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "attacks", who: "self" },
          targets: [],
          effect: { kind: "sequence", effects: [{ kind: "gain-life", amount: 3 }, { kind: "draw", amount: 1 }] },
          resolve: null,
          text: "Whenever this creature attacks, you gain 3 life and draw a card.",
        },
      ],
    },
  ],
  31: [
    {
      activated: [
        {
          cost: { mana: "{1}", tap: false },
          targets: ["creature"],
          effect: { kind: "restrict", target: 0, restrictions: [{ kind: "cant-block", attacker: "source" }] },
          resolve: null,
          text: "{1}: Target creature can't block this creature this turn.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "step-begins", step: "end", who: "any" },
          condition: {
            kind: "all",
            of: [{ kind: "creature-died-this-turn" }, { kind: "source", filter: { type: "creature" } }],
          },
          targets: [],
          effect: {
            kind: "sequence",
            effects: [
              { kind: "add-counter", target: "source", counter: "-1/-1", amount: 1 },
              { kind: "draw", amount: 1 },
            ],
          },
          resolve: null,
          text: "Morbid — At the beginning of each end step, if a creature died this turn and this permanent is a creature, put a -1/-1 counter on this permanent and draw a card.",
        },
      ],
    },
  ],
  32: [
    {
      activated: [
        {
          cost: { mana: "{2}", tap: false },
          targets: [],
          effect: { kind: "modify-pt", target: "source", power: 2, toughness: 0, duration: "end-of-turn" },
          resolve: null,
          text: "{2}: This creature gets +2/+0 until end of turn.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "enters-battlefield", who: "you-control", filter: { type: "creature" } },
          targets: ["player"],
          effect: { kind: "damage", amount: 2, target: 0 },
          resolve: null,
          text: "Whenever a creature enters under your control, this permanent deals 2 damage to target player.",
        },
      ],
    },
  ],
  33: [
    {
      activated: [
        {
          cost: { mana: "{1}", tap: false },
          targets: [],
          effect: { kind: "modify-pt", target: "source", power: 1, toughness: -1, duration: "end-of-turn" },
          resolve: null,
          text: "{1}: This creature gets +1/-1 until end of turn.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "dies", who: "self" },
          targets: ["creature"],
          effect: {
            kind: "may",
            prompt: "Put +1/+1 counters on target creature?",
            effect: { kind: "add-counter", target: 0, counter: "+1/+1", amount: { powerOf: "source" } },
          },
          resolve: null,
          text: "When this creature dies, you may put X +1/+1 counters on target creature, where X is this creature's power.",
        },
      ],
    },
  ],
  34: [
    {
      triggered: [
        {
          trigger: { on: "attacks", who: "self" },
          targets: [],
          effect: { kind: "create-token", token: "Treasure Token", count: 1 },
          resolve: null,
          text: "Whenever this creature attacks, create a Treasure token.",
        },
      ],
    },
    {
      activated: [
        {
          cost: { mana: "{3}", tap: false },
          targets: ["creature"],
          effect: { kind: "grant-keyword", target: 0, keyword: "flying", duration: "end-of-turn" },
          resolve: null,
          text: "{3}: Target creature gains flying until end of turn.",
        },
      ],
    },
  ],
  35: [
    {
      triggered: [
        {
          trigger: { on: "leaves-battlefield", who: "self" },
          targets: ["player"],
          effect: { kind: "discard", target: 0, amount: 1 },
          resolve: null,
          text: "When this permanent leaves the battlefield, target player discards a card.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "leaves-battlefield", who: "self" },
          targets: [],
          effect: { kind: "create-token", token: "Clown Robot Token", count: 5 },
          resolve: null,
          text: "When this permanent leaves the battlefield, create five 1/1 white Clown Robot artifact creature tokens.",
        },
      ],
    },
  ],
  36: [
    {
      triggered: [
        {
          trigger: { on: "dies", who: "self" },
          targets: [{ kind: "card-in-graveyard", whose: "you", filter: { notTypes: ["creature", "land"] } }],
          effect: { kind: "return-to-hand", target: 0, from: "graveyard" },
          resolve: null,
          text: "When this permanent dies, return target noncreature, nonland card from your graveyard to your hand.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "deals-combat-damage-to-player", who: "self" },
          targets: [],
          effect: { kind: "mill", target: "trigger-player", amount: { product: [2, { triggerValue: true }] } },
          resolve: null,
          text: "Whenever this creature deals combat damage to a player, that player mills twice that many cards.",
        },
      ],
    },
  ],
  37: [
    {
      triggered: [
        {
          ...ward({ mana: "{2}" }),
          text: "Ward {2} (Whenever this creature becomes the target of a spell or ability an opponent controls, counter it unless that player pays {2}.)",
        },
      ],
    },
    {
      triggered: [
        provoke(
          "Provoke (Whenever this creature attacks, you may have target creature defending player controls untap and block it if able.)",
        ),
      ],
    },
  ],
  38: [
    {
      activated: [
        {
          cost: { mana: null, tap: true },
          targets: [],
          effect: { kind: "add-mana", mana: "any-color", amount: 1 },
          resolve: null,
          text: "{T}: Add one mana of any color.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "attacks", who: "self" },
          condition: { kind: "source", filter: { notSubtypes: ["Brushwagg"] } },
          targets: [],
          effect: {
            kind: "modify-pt",
            target: "source",
            power: { typeCountOf: "source" },
            toughness: 0,
            duration: "end-of-turn",
          },
          resolve: null,
          text: "Whenever this creature attacks, if it's not a Brushwagg, it gets +X/+0 until end of turn, where X is the number of supertypes, card types, and subtypes it has.",
        },
      ],
    },
  ],
  39: [
    {
      activated: [
        {
          cost: { mana: null, tap: true },
          targets: [],
          effect: { kind: "gain-life", amount: 1 },
          resolve: null,
          text: "{T}: You gain 1 life.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "attacks", who: "self" },
          targets: [],
          effect: {
            kind: "tap-all",
            // Signed (`sourcePt`): a -1 power matches -1, not 0.
            filter: {
              type: "creature",
              controlledBy: "opponent",
              anyOf: [
                { power: { op: "eq", n: { sourcePt: "power" } } },
                { toughness: { op: "eq", n: { sourcePt: "toughness" } } },
              ],
            },
          },
          resolve: null,
          text: "Whenever this creature attacks, tap each creature an opponent controls with the same power and/or same toughness as this creature.",
        },
      ],
    },
  ],
  40: [
    {
      triggered: [
        {
          trigger: { on: "attacks", who: "self" },
          targets: [],
          effect: { kind: "add-counter", target: "source", counter: "+1/+1", amount: 1 },
          resolve: null,
          text: "Whenever this creature attacks, put a +1/+1 counter on it.",
        },
      ],
    },
    {
      static: [
        {
          affects: { scope: "self" },
          condition: { kind: "metalcraft" },
          protection: { filter: { notTypes: ["creature"], inZone: "battlefield" } },
          text: "Metalcraft — This permanent has protection from noncreature permanents as long as you control three or more artifacts.",
        },
      ],
    },
  ],
  41: [
    {
      activated: [
        {
          cost: { mana: "{5}", tap: false },
          targets: [],
          effect: {
            kind: "modify-pt-all",
            filter: { type: "creature", controlledBy: "you" },
            power: 1,
            toughness: 1,
            duration: "end-of-turn",
          },
          resolve: null,
          text: "{5}: Creatures you control get +1/+1 until end of turn.",
        },
      ],
    },
    {
      // A changeling has every creature type (702.73a), so it's one of them.
      static: [
        {
          affects: { scope: "self" },
          protection: { filter: { type: "creature", creatureTypeCount: { op: "gte", n: 2 } } },
          text: "Protection from creatures with two or more creature types",
        },
      ],
    },
  ],
  42: [
    {
      triggered: [
        {
          trigger: { on: "cast-spell", who: "you", filter: { targets: { source: true } } },
          targets: [],
          effect: { kind: "add-counter", target: "source", counter: "+1/+1", amount: 2 },
          resolve: null,
          text: "Heroic — Whenever you cast a spell that targets this permanent, put two +1/+1 counters on it.",
        },
      ],
    },
    { protection: { filter: { manaValueParity: "even" } } },
  ],
  43: [
    {
      static: [
        {
          affects: { scope: "self" },
          condition: { kind: "hand-size", atMost: 0 },
          grantPt: [3, 3],
          text: "Hellbent — This creature gets +3/+3 as long as you have no cards in hand.",
        },
      ],
    },
    {
      activated: [
        {
          cost: { mana: "{2}", tap: false, sacrifice: "self" },
          targets: [{ kind: "any-number", of: "creature" }],
          divided: { total: { powerOf: "source" }, slot: 0 },
          effect: { kind: "damage-divided", from: 0 },
          resolve: null,
          text: "{2}, Sacrifice this creature: It deals X damage divided as you choose among any number of target creatures, where X is its power.",
        },
      ],
    },
  ],
  44: [
    {
      activated: [
        {
          cost: { mana: null, tap: true },
          targets: [{ kind: "card-in-graveyard", whose: "any" }],
          effect: { kind: "exile", target: 0 },
          resolve: null,
          text: "{T}: Exile target card from a graveyard.",
        },
      ],
    },
    {
      static: [
        {
          affects: { scope: "self" },
          condition: { kind: "threshold" },
          grantPt: [4, 0],
          grantKeywords: ["trample"],
          text: "Threshold — As long as seven or more cards are in your graveyard, this creature gets +4/+0 and has trample.",
        },
      ],
    },
  ],
  45: [
    {
      activated: [
        {
          cost: { mana: null, tap: true },
          targets: [],
          effect: {
            kind: "add-mana",
            mana: "C",
            amount: 2,
            spendOnly: { spell: { type: "creature" }, text: "Spend this mana only to cast creature spells." },
          },
          resolve: null,
          text: "{T}: Add {2}. Spend this mana only to cast creature spells.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "step-begins", step: "begin-combat", who: "you" },
          targets: [{ kind: "permanent", whose: "you", filter: { type: "artifact", notTypes: ["creature"] } }],
          effect: {
            kind: "become",
            target: 0,
            power: 4,
            toughness: 4,
            addTypes: ["artifact", "creature"],
            keywords: ["flying"],
            duration: "end-of-turn",
          },
          resolve: null,
          text: "At the beginning of combat on your turn, target noncreature artifact you control becomes a 4/4 artifact creature with flying until end of turn.",
        },
      ],
    },
  ],
  46: [
    {
      activated: [
        {
          cost: { mana: null, tap: false, do: { kind: "exile", target: "source" } },
          targets: [{ kind: "card-in-graveyard", whose: "you", filter: { notTypes: ["land"] } }],
          effect: { kind: "grant-play", cards: 0, duration: "end-of-turn" },
          resolve: null,
          text: "Exile this permanent: You may cast target nonland card from your graveyard this turn.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "dies", who: "you-control", filter: { type: "creature" } },
          targets: [],
          effect: {
            kind: "sequence",
            effects: [
              { kind: "lose-life", amount: 1, who: "each-opponent" },
              { kind: "gain-life", amount: 1 },
            ],
          },
          resolve: null,
          text: "Whenever a creature you control dies, each opponent loses 1 life and you gain 1 life.",
        },
      ],
    },
  ],
  47: [
    {
      activated: [
        {
          cost: { mana: "{1}", tap: false },
          targets: [],
          effect: { kind: "switch-pt", target: "source", duration: "end-of-turn" },
          resolve: null,
          text: "{1}: Switch this creature's power and toughness until end of turn.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "attacks", who: "self" },
          targets: [],
          effect: { kind: "modify-pt", target: "source", power: 5, toughness: 5, duration: "end-of-turn" },
          resolve: null,
          text: "Whenever this creature attacks, it gets +5/+5 until end of turn.",
        },
      ],
    },
  ],
  48: [
    {
      triggered: [
        {
          trigger: { on: "enters-battlefield", who: "you-control", filter: { type: "land" } },
          targets: [],
          effect: { kind: "add-counter", target: "source", counter: "+1/+1", amount: 1 },
          resolve: null,
          text: "Landfall — Whenever a land enters under your control, put a +1/+1 counter on this permanent.",
        },
      ],
    },
    {
      triggered: [
        {
          trigger: { on: "blocked-by", who: "self", blocker: { type: "creature" } },
          targets: [],
          effect: { kind: "modify-pt", target: "trigger-object", power: -4, toughness: -4, duration: "end-of-turn" },
          resolve: null,
          text: "Whenever a creature blocks this creature, that creature gets -4/-4 until end of turn.",
        },
      ],
    },
  ],
};

/** Whether the engine runs every sticker on `sheet` exactly: each of its
 * ability stickers is authored here. Name, art and power/toughness stickers
 * always are. A sheet that isn't can't be brought (rule zero: a player could
 * put a sticker that does the wrong thing). */
export const isPlayableSheet = (sheet: StickerSheet): boolean =>
  sheet.abilities.every((_, i) => (STICKER_ABILITIES[sheet.collector]?.[i] ?? null) !== null);

/** The sheets a player who plays with stickers brings when their deck names
 * none (rule 123.2a sets a minimum and no maximum): every playable one. */
export const playableStickerSheets = (): readonly StickerSheet[] => STICKER_SHEETS.filter(isPlayableSheet);
