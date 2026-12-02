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
import type { Keyword, StaticAbility } from "./define.js";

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
    sticker: { kind: "ability", sheet: sticker.sheet, index: sticker.index },
    timestamp,
  };
}

/** Each sheet's two ability stickers, by collector number. */
export const STICKER_ABILITIES: Readonly<Record<number, readonly [StickerAbility | null, StickerAbility | null]>> = {
  // Eldrazi Guacamole Tightrope: Haste; "You may cast this card from your
  // graveyard by paying 2 life in addition to paying its other costs."
  1: [{ keywords: ["haste"] }, null],
  // Ancestral Hot Dog Minotaur: Afflict 2; Flying.
  23: [
    {
      triggered: [
        {
          trigger: { on: "becomes-blocked", who: "self" },
          targets: [],
          resolve: null,
          effect: { kind: "lose-life", amount: 2, who: "trigger-player" },
          text: "Afflict 2 (Whenever this creature becomes blocked, defending player loses 2 life.)",
        },
      ],
    },
    { keywords: ["flying"] },
  ],
};
