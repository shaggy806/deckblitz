/**
 * Stickers (rule 123): Unfinity's sticker sheets, and the name stickers on
 * them. See docs/plans/stickers.md.
 *
 * A player who plays with stickers brings at least ten sheets and three of
 * them, chosen at random as the game starts, are the stickers they have
 * access to (rules 103.2d, 123.2a); those three stay revealed (123.2c). Each
 * sticker is distinct (123.3a) and is put on something its player owns
 * (123.3b), from among those not on any object they own right now (123.3).
 *
 * All four kinds are here (123.1): **name stickers** (123.6), a word or words
 * added to the name of the object they're on, a text-changing effect (612.9)
 * applied with the other name changes in timestamp order; **art stickers**
 * (123.9), markers with no text; **ability stickers** (123.7), whose
 * abilities are `cards/sticker-abilities.ts`'s; and **power and toughness
 * stickers** (123.8). The last two have ticket costs (123.3c), paid in
 * ticket counters (107.17) by the object's owner as one is put.
 *
 * Pure: types from `state.ts` only, so `state.ts` may import the name rules
 * back as values. Which sheets the engine runs whole is
 * `cards/sticker-abilities.ts`'s `isPlayableSheet`.
 */

import type { CardDefinition } from "./cards/define.js";
import type { GameObject, GameState, PlacedSticker } from "./state.js";
import type { PlayerId } from "./primitives.js";

/** An ability sticker as printed (rule 123.7): its ticket cost (123.3c) and
 * its text. What it does is `cards/sticker-abilities.ts`'s. */
export interface AbilityStickerText {
  readonly cost: number;
  readonly text: string;
}

/** A power and toughness sticker as printed (rule 123.8): its ticket cost
 * and the power and toughness it sets. */
export interface PtStickerValue {
  readonly cost: number;
  readonly power: number;
  readonly toughness: number;
}

/** One of Unfinity's sticker sheets (rule 123.2) — "Sticker sheets are not
 * cards and have no characteristics". */
export interface StickerSheet {
  /** Scryfall's name for it: its three name stickers, in order. */
  readonly name: string;
  /** Its collector number in Unfinity Sticker Sheets (SUNF). */
  readonly collector: number;
  /** Its name stickers, each one or more words (123.6). No ticket cost. */
  readonly names: readonly string[];
  /** Its two ability stickers, in its Oracle text's order (123.7). */
  readonly abilities: readonly AbilityStickerText[];
  /** Its two power and toughness stickers, in its Oracle text's order (123.8). */
  readonly pts: readonly PtStickerValue[];
  /** How many art stickers it has (123.9): pictures, no text, no ticket
   * cost; each its own sticker (123.3a). */
  readonly arts: number;
}

/** Each sheet's ticket-cost stickers as its Oracle text prints them:
 * `[cost, text]` per ability sticker, `[cost, power, toughness]` per power
 * and toughness sticker. Pinned against the snapshot by
 * `test/stickers.test.ts`. */
type CostedRow = readonly [
  collector: number,
  abilities: readonly (readonly [number, string])[],
  pts: readonly (readonly [number, number, number])[],
];
// prettier-ignore
const COSTED_ROWS: readonly CostedRow[] = [
  [1, [[2, "Haste"], [5, "You may cast this card from your graveyard by paying 2 life in addition to paying its other costs."]], [[2, 1, 4], [3, 5, 3]]],
  [2, [[2, "Deathtouch"], [5, "Whenever this creature deals combat damage to a player, create that many 1/1 green Squirrel creature tokens."]], [[2, 5, 1], [3, 3, 6]]],
  [3, [[2, "Menace"], [3, "Persist (When this permanent dies, if it had no -1/-1 counters on it, return it to the battlefield under its owner's control with a -1/-1 counter on it.)"]], [[2, 2, 3], [6, 10, 10]]],
  [4, [[2, "Exalted, exalted (Whenever a creature you control attacks alone, it gets +1/+1 until end of turn for each instance of exalted among permanents you control.)"], [3, "Shadow (This creature can block or be blocked only by creatures with shadow.)"]], [[2, 1, 5], [4, 7, 4]]],
  [5, [[2, "Whenever you cast a spell, this creature gets +X/+X until end of turn, where X is the amount of generic mana in that spell's mana cost."], [3, "Hexproof"]], [[2, 4, 2], [4, 6, 6]]],
  [6, [[2, "First strike"], [4, "Whenever this creature deals combat damage to a player, draw that many cards."]], [[2, 3, 3], [3, 6, 2]]],
  [7, [[2, "Sacrifice this permanent: Draw two cards."], [3, "Whenever this creature attacks, proliferate. (Choose any number of permanents and/or players, then give each another counter of each kind already there.)"]], [[2, 4, 1], [5, 8, 7]]],
  [8, [[2, "{T}: Add {C}{C}. Spend this mana only to cast noncreature spells."], [3, "Infect (This permanent deals damage to creatures in the form of -1/-1 counters and to players in the form of poison counters.)"]], [[2, 3, 2], [4, 4, 7]]],
  [9, [[2, "Bushido 2 (Whenever this creature blocks or becomes blocked, it gets +2/+2 until end of turn.)"], [3, "Double strike"]], [[2, 2, 4], [4, 5, 6]]],
  [10, [[2, "Vigilance"], [4, "{1}, {T}: Tap target creature."]], [[2, 1, 5], [3, 5, 4]]],
  [11, [[2, "Lifelink"], [3, "This creature must be blocked if able. Whenever this creature becomes blocked, it gets +1/+1 until end of turn for each creature blocking it."]], [[2, 1, 4], [5, 6, 8]]],
  [12, [[2, "Whenever this creature attacks, you gain 2 life."], [3, "Vigilance, reach"]], [[2, 2, 4], [5, 7, 7]]],
  [13, [[2, "Whenever this creature attacks, bolster 1. (Choose a creature with the least toughness among creatures you control and put a +1/+1 counter on it.)"], [4, "Indestructible"]], [[2, 3, 2], [3, 5, 4]]],
  [14, [[2, "Whenever this creature attacks, scry 1."], [3, "Whenever this permanent leaves the battlefield, you may destroy target artifact or enchantment."]], [[3, 4, 5], [4, 8, 4]]],
  [15, [[2, "{T}: Target creature gains haste until end of turn."], [4, "Deathtouch, lifelink"]], [[2, 5, 1], [3, 3, 5]]],
  [16, [[2, "Whenever this permanent dies, you may return target creature to its owner's hand."], [4, "Whenever this creature attacks, creatures you control get +1/+1 until end of turn."]], [[2, 3, 3], [3, 2, 6]]],
  [17, [[2, "Mentor (Whenever this creature attacks, put a +1/+1 counter on target attacking creature with lesser power.)"], [3, "When this permanent leaves the battlefield, you may destroy target creature with power 4 or greater."]], [[2, 2, 3], [4, 8, 4]]],
  [18, [[2, "Whenever this creature attacks, you get {TK}."], [3, "Undying (When this creature dies, if it had no +1/+1 counters on it, return it to the battlefield under its owner's control with a +1/+1 counter on it.)"]], [[2, 4, 2], [5, 6, 9]]],
  [19, [[2, "Whenever this creature deals combat damage to a player, exile target creature you control, then return it to the battlefield under its owner's control."], [3, "{T}: Untap another target permanent."]], [[3, 4, 4], [5, 7, 8]]],
  [20, [[2, "Trample"], [3, "{3}: Monstrosity 3. (If this creature isn't monstrous, put three +1/+1 counters on it and it becomes monstrous.)"]], [[3, 2, 7], [4, 6, 5]]],
  [21, [[2, "Outlast {1} ({1}, {T}: Put a +1/+1 counter on this creature. Outlast only as a sorcery.)"], [3, "When this permanent dies, you get seven {TK}."]], [[2, 1, 4], [5, 9, 6]]],
  [22, [[2, "Prowess, prowess (Whenever you cast a noncreature spell, this creature gets +1/+1 until end of turn twice.)"], [5, "{2}, {T}: This permanent deals 2 damage to any target."]], [[2, 4, 2], [4, 4, 8]]],
  [23, [[2, "Afflict 2 (Whenever this creature becomes blocked, defending player loses 2 life.)"], [3, "Flying"]], [[2, 1, 4], [5, 8, 6]]],
  [24, [[2, "Whenever this creature attacks, untap target permanent."], [4, "Whenever a creature enters under your control, creatures you control get +1/+1 until end of turn."]], [[2, 2, 3], [3, 5, 3]]],
  [25, [[2, "When this permanent leaves the battlefield, create two Food tokens. (They're artifacts with \"{2}, {T}, Sacrifice this artifact: You gain 3 life.\")"], [4, "When this permanent dies, destroy target nonland permanent."]], [[2, 3, 3], [3, 6, 2]]],
  [26, [[2, "{1}: Target creature gains all creature types until end of turn."], [3, "Magecraft — Whenever you cast or copy an instant or sorcery spell, draw a card."]], [[2, 2, 4], [5, 8, 7]]],
  [27, [[2, "{T}: The next time target player would roll one or more dice this turn, instead they roll that many dice plus one, then you choose one of those rolls to ignore."], [3, "Protection from odd mana values"]], [[2, 4, 1], [4, 6, 6]]],
  [28, [[2, "When this permanent leaves the battlefield, draw a card."], [5, "Whenever a creature enters under your control, this permanent becomes a 13/13 Eldrazi creature in addition to its other types until end of turn."]], [[2, 4, 2], [4, 5, 6]]],
  [29, [[2, "Skulk (This creature can't be blocked by creatures with greater power.)"], [3, "Battle cry (Whenever this creature attacks, each other attacking creature gets +1/+0 until end of turn.)"]], [[2, 3, 2], [5, 6, 8]]],
  [30, [[2, "{T}: Draw a card, then discard a card."], [4, "Whenever this creature attacks, you gain 3 life and draw a card."]], [[2, 1, 5], [3, 4, 4]]],
  [31, [[2, "{1}: Target creature can't block this creature this turn."], [4, "Morbid — At the beginning of each end step, if a creature died this turn and this permanent is a creature, put a -1/-1 counter on this permanent and draw a card."]], [[2, 2, 4], [3, 7, 2]]],
  [32, [[2, "{2}: This creature gets +2/+0 until end of turn."], [4, "Whenever a creature enters under your control, this permanent deals 2 damage to target player."]], [[2, 4, 1], [3, 3, 6]]],
  [33, [[2, "{1}: This creature gets +1/-1 until end of turn."], [3, "When this creature dies, you may put X +1/+1 counters on target creature, where X is this creature's power."]], [[2, 5, 1], [4, 4, 7]]],
  [34, [[2, "Whenever this creature attacks, create a Treasure token."], [5, "{3}: Target creature gains flying until end of turn."]], [[2, 3, 2], [6, 10, 10]]],
  [35, [[2, "When this permanent leaves the battlefield, target player discards a card."], [5, "When this permanent leaves the battlefield, create five 1/1 white Clown Robot artifact creature tokens."]], [[2, 3, 3], [4, 6, 5]]],
  [36, [[2, "When this permanent dies, return target noncreature, nonland card from your graveyard to your hand."], [4, "Whenever this creature deals combat damage to a player, that player mills twice that many cards."]], [[2, 2, 3], [3, 7, 2]]],
  [37, [[2, "Ward {2} (Whenever this creature becomes the target of a spell or ability an opponent controls, counter it unless that player pays {2}.)"], [4, "Provoke (Whenever this creature attacks, you may have target creature defending player controls untap and block it if able.)"]], [[3, 5, 3], [5, 7, 7]]],
  [38, [[2, "{T}: Add one mana of any color."], [3, "Whenever this creature attacks, if it's not a Brushwagg, it gets +X/+0 until end of turn, where X is the number of supertypes, card types, and subtypes it has."]], [[2, 5, 1], [4, 4, 8]]],
  [39, [[2, "{T}: You gain 1 life."], [4, "Whenever this creature attacks, tap each creature an opponent controls with the same power and/or same toughness as this creature."]], [[2, 4, 1], [3, 2, 6]]],
  [40, [[2, "Whenever this creature attacks, put a +1/+1 counter on it."], [3, "Metalcraft — This permanent has protection from noncreature permanents as long as you control three or more artifacts."]], [[2, 5, 1], [4, 7, 4]]],
  [41, [[2, "{5}: Creatures you control get +1/+1 until end of turn."], [3, "Protection from creatures with two or more creature types"]], [[2, 3, 3], [5, 9, 6]]],
  [42, [[2, "Heroic — Whenever you cast a spell that targets this permanent, put two +1/+1 counters on it."], [3, "Protection from even mana values"]], [[2, 2, 3], [5, 7, 8]]],
  [43, [[2, "Hellbent — This creature gets +3/+3 as long as you have no cards in hand."], [4, "{2}, Sacrifice this creature: It deals X damage divided as you choose among any number of target creatures, where X is its power."]], [[2, 1, 5], [3, 6, 3]]],
  [44, [[2, "{T}: Exile target card from a graveyard."], [3, "Threshold — As long as seven or more cards are in your graveyard, this creature gets +4/+0 and has trample."]], [[2, 4, 2], [5, 6, 9]]],
  [45, [[2, "{T}: Add {2}. Spend this mana only to cast creature spells."], [4, "At the beginning of combat on your turn, target noncreature artifact you control becomes a 4/4 artifact creature with flying until end of turn."]], [[2, 2, 4], [5, 8, 6]]],
  [46, [[2, "Exile this permanent: You may cast target nonland card from your graveyard this turn."], [4, "Whenever a creature you control dies, each opponent loses 1 life and you gain 1 life."]], [[2, 1, 5], [3, 5, 4]]],
  [47, [[2, "{1}: Switch this creature's power and toughness until end of turn."], [4, "Whenever this creature attacks, it gets +5/+5 until end of turn."]], [[2, 3, 2], [3, 2, 7]]],
  [48, [[2, "Landfall — Whenever a land enters under your control, put a +1/+1 counter on this permanent."], [4, "Whenever a creature blocks this creature, that creature gets -4/-4 until end of turn."]], [[2, 4, 1], [3, 3, 5]]],
];
const COSTED = new Map(COSTED_ROWS.map(([collector, abilities, pts]) => [collector, { abilities, pts }]));

/** The art stickers on each sheet (rule 123.9). */
const ARTS_PER_SHEET = 3;

const sheet = (collector: number, ...names: string[]): StickerSheet => {
  const { abilities, pts } = COSTED.get(collector) ?? { abilities: [], pts: [] };
  return {
    name: names.join(" "),
    collector,
    names,
    abilities: abilities.map(([cost, text]) => ({ cost, text })),
    pts: pts.map(([cost, power, toughness]) => ({ cost, power, toughness })),
    arts: ARTS_PER_SHEET,
  };
};

/**
 * Every sticker sheet there is: the 48 of Unfinity Sticker Sheets (SUNF), by
 * collector number, each with its three name stickers. Scryfall names each
 * sheet for its name stickers (`test/stickers.test.ts` pins this list against
 * the Oracle snapshot's sheets); one of them has two words, "Hot Dog". Their
 * ability and power/toughness stickers (the sheets' Oracle text) and art
 * stickers aren't kept: nothing here puts one.
 */
export const STICKER_SHEETS: readonly StickerSheet[] = [
  sheet(1, "Eldrazi", "Guacamole", "Tightrope"),
  sheet(2, "Trendy", "Circus", "Pirate"),
  sheet(3, "Night", "Brushwagg", "Ringmaster"),
  sheet(4, "Urza's", "Dark", "Cannonball"),
  sheet(5, "Misunderstood", "Trapeze", "Elf"),
  sheet(6, "Zombie", "Cheese", "Magician"),
  sheet(7, "Carnival", "Elephant", "Meteor"),
  sheet(8, "Happy", "Dead", "Squirrel"),
  sheet(9, "Slimy", "Burrito", "Illusion"),
  sheet(10, "Spooky", "Clown", "Mox"),
  sheet(11, "Mystic", "Doom", "Sandwich"),
  sheet(12, "Narrow-Minded", "Baloney", "Fireworks"),
  sheet(13, "Unsanctioned", "Ancient", "Juggler"),
  sheet(14, "Deep-Fried", "Plague", "Myr"),
  sheet(15, "Contortionist", "Otter", "Storm"),
  sheet(16, "Sticky", "Kavu", "Daredevil"),
  sheet(17, "Goblin", "Coward", "Parade"),
  sheet(18, "Phyrexian", "Midway", "Bamboozle"),
  sheet(19, "Eternal", "Acrobat", "Toast"),
  sheet(20, "Jetpack", "Death", "Seltzer"),
  sheet(21, "Demonic", "Tourist", "Laser"),
  sheet(22, "Cursed", "Firebreathing", "Yogurt"),
  sheet(23, "Ancestral", "Hot Dog", "Minotaur"),
  sheet(24, "Familiar", "Beeble", "Mascot"),
  sheet(25, "Giant", "Mana", "Cake"),
  sheet(26, "Snazzy", "Aether", "Homunculus"),
  sheet(27, "Squid", "Fire", "Knight"),
  sheet(28, "Cool", "Fluffy", "Loxodon"),
  sheet(29, "Space", "Fungus", "Snickerdoodle"),
  sheet(30, "Playable", "Delusionary", "Hydra"),
  sheet(31, "Wrinkly", "Monkey", "Shenanigans"),
  sheet(32, "Geek", "Lotus", "Warrior"),
  sheet(33, "Primal", "Elder", "Kitty"),
  sheet(34, "Sassy", "Gremlin", "Blood"),
  sheet(35, "Yawgmoth", "Merfolk", "Soul"),
  sheet(36, "Unassuming", "Gelatinous", "Serpent"),
  sheet(37, "Squishy", "Sphinx", "Ninja"),
  sheet(38, "Unique", "Charmed", "Pants"),
  sheet(39, "Unhinged", "Beast", "Hunt"),
  sheet(40, "Wild", "Ogre", "Bupkis"),
  sheet(41, "Notorious", "Sliver", "War"),
  sheet(42, "Weird", "Angel", "Flame"),
  sheet(43, "Vampire", "Champion", "Fury"),
  sheet(44, "Trained", "Blessed", "Mind"),
  sheet(45, "Unglued", "Pea-Brained", "Dinosaur"),
  sheet(46, "Elemental", "Time", "Flamingo"),
  sheet(47, "Unstable", "Robot", "Dragon"),
  sheet(48, "Werewolf", "Lightning", "Mage"),
];

const SHEETS_BY_NAME: ReadonlyMap<string, StickerSheet> = new Map(STICKER_SHEETS.map((s) => [s.name, s]));

/** The sheet of that name, or `undefined` for none. */
export const stickerSheet = (name: string): StickerSheet | undefined => SHEETS_BY_NAME.get(name);

const STICKER_PUTTERS = new WeakMap<CardDefinition, boolean>();

/** Whether a card's text puts a sticker on something — the `put-sticker`
 * effect anywhere in it, or sticker kicker given to spells (rule 702.33h) —
 * so that a deck with it plays with stickers (rule 123.2a,
 * `DeckList.stickerSheets`). Read from the definition's data, once. */
export function putsStickers(def: CardDefinition): boolean {
  let puts = STICKER_PUTTERS.get(def);
  if (puts === undefined) {
    const text = JSON.stringify(def);
    puts = text.includes('"kind":"put-sticker"') || text.includes('"keyword":"sticker-kicker"');
    STICKER_PUTTERS.set(def, puts);
  }
  return puts;
}

/** How many sheets a player who plays with stickers brings at least (rule
 * 123.2a), and how many of them are chosen at random to play with (103.2d). */
export const MIN_STICKER_SHEETS = 10;
export const STICKER_SHEETS_IN_PLAY = 3;

/** What's wrong with `names` as the sticker sheets a player brings to a
 * constructed game (rule 123.2a): at least ten, each unique, each a real one.
 * Empty when nothing is. */
export function stickerSheetProblems(
  names: readonly string[],
  isPlayableSheet: (sheet: StickerSheet) => boolean = () => true,
): string[] {
  const problems: string[] = [];
  const unknown = names.filter((n) => !SHEETS_BY_NAME.has(n));
  if (unknown.length > 0) problems.push(`Not a sticker sheet: ${unknown.join(", ")}.`);
  const unplayable = names.filter((n) => {
    const s = SHEETS_BY_NAME.get(n);
    return s !== undefined && !isPlayableSheet(s);
  });
  if (unplayable.length > 0) problems.push(`Not playable here yet: ${unplayable.join(", ")}.`);
  const seen = new Set<string>();
  const repeated = names.filter((n) => (seen.has(n) ? true : (seen.add(n), false)));
  if (repeated.length > 0) problems.push(`Each sticker sheet must be unique (rule 123.2a): ${[...new Set(repeated)].join(", ")}.`);
  if (seen.size < MIN_STICKER_SHEETS) {
    problems.push(`A player playing with stickers brings at least ${MIN_STICKER_SHEETS} sticker sheets (rule 123.2a), not ${seen.size}.`);
  }
  return problems;
}

/** The four kinds of sticker (rule 123.1). */
export type StickerKind = "name" | "art" | "ability" | "pt";

/** One sticker a player has access to: which of their sheets, which kind,
 * and which of that kind on it (rule 123.3a — each is a sticker of its own,
 * whatever is printed on it). */
export interface StickerRef {
  readonly sheet: string;
  readonly kind: StickerKind;
  readonly index: number;
}

/** A sticker chosen to go on an object: which, and for a name sticker after
 * how many of the object's words (123.6b; 0 for any other kind). */
export interface ChosenSticker extends StickerRef {
  readonly position: number;
}

/** A sticker as offered: which it is, what's printed on it, its ticket
 * cost (123.3c; none on name and art stickers) and, on a name sticker, its
 * unique vowels (123.6e). A power and toughness sticker's text is its
 * "P/T"; an art sticker's says which of the sheet's it is. */
export interface StickerOption extends StickerRef {
  readonly text: string;
  readonly cost: number;
  readonly uniqueVowels: number;
  /** A power and toughness sticker's values (123.8). */
  readonly power?: number;
  readonly toughness?: number;
}

/** Every sticker on `sheet`, as offered: its name stickers, art stickers,
 * ability stickers and power and toughness stickers, in that order. */
export function stickersOn(sheet: StickerSheet): StickerOption[] {
  const s = sheet.name;
  return [
    ...sheet.names.map((text, index) => ({ sheet: s, kind: "name" as const, index, text, cost: 0, uniqueVowels: uniqueVowels(text) })),
    ...Array.from({ length: sheet.arts }, (_, index) => ({
      sheet: s,
      kind: "art" as const,
      index,
      text: `Art sticker ${index + 1}`,
      cost: 0,
      uniqueVowels: 0,
    })),
    ...sheet.abilities.map((a, index) => ({ sheet: s, kind: "ability" as const, index, text: a.text, cost: a.cost, uniqueVowels: 0 })),
    ...sheet.pts.map((p, index) => ({
      sheet: s,
      kind: "pt" as const,
      index,
      text: `${p.power}/${p.toughness}`,
      cost: p.cost,
      uniqueVowels: 0,
      power: p.power,
      toughness: p.toughness,
    })),
  ];
}

/** The key that tells two stickers apart (rule 123.3a). */
export const stickerKey = (s: { readonly sheet: string; readonly kind: StickerKind; readonly index: number }): string =>
  `${s.sheet}\u0000${s.kind}\u0000${s.index}`;

/** Whether `a` and `b` are the same sticker (rule 123.3a). */
export const sameSticker = (a: StickerRef, b: StickerRef): boolean =>
  a.sheet === b.sheet && a.kind === b.kind && a.index === b.index;

/** The vowels, for the cards that count them (rule 123.6e). */
const VOWELS = ["a", "e", "i", "o", "u", "y"] as const;

/** "The number of unique vowels on that sticker" (rule 123.6e): how many of
 * A, E, I, O, U and Y appear on it, each once however often, a lowercase
 * letter the same as its uppercase. */
export const uniqueVowels = (text: string): number => {
  const lower = text.toLowerCase();
  return VOWELS.filter((v) => lower.includes(v)).length;
};

/** "The number of [letter]s" on a name sticker (rule 123.6d): a lowercase
 * letter and its uppercase are the same letter. */
export const letterCount = (text: string, letter: string): number => {
  const l = letter.toLowerCase();
  return [...text.toLowerCase()].filter((c) => c === l).length;
};

/** What a card counts on the name sticker it just put ("that sticker"):
 * `"unique-vowels"` (rule 123.6e). */
export type StickerCount = "unique-vowels";

/** `count` of the name sticker reading `text`. */
export const stickerCount = (text: string, count: StickerCount): number => {
  switch (count) {
    case "unique-vowels":
      return uniqueVowels(text);
  }
};

/** A blank line in a printed name ("_____ Goblin", "Wolf in _____
 * Clothing"): not a word (rule 123.6a). */
const isBlank = (token: string): boolean => /^_+$/.test(token);

/** A blank joined to the rest of a word by a hyphen ("_____-o-saurus"): the
 * word is one (rule 123.6a: a hyphenated word counts once), and its blank is
 * still the gap printed for a sticker's words. */
const leadingBlank = (token: string): boolean => /^_+-/.test(token);

/** How many words `name` has for the name-sticker rules (rule 123.6a): runs
 * of non-space characters, a hyphenated word or one with punctuation counted
 * once, a blank line not at all. `null` (no name, a face-down permanent) has
 * none. */
export const nameWordCount = (name: string | null): number =>
  name === null ? 0 : name.split(" ").filter((t) => t.length > 0 && !isBlank(t)).length;

/** After how many words a blank line in `name` waits for a sticker's words
 * (the first, if several), or 0 with none: where a player puts one by
 * default. */
export const blankSlot = (name: string | null): number => {
  if (name === null) return 0;
  let words = 0;
  for (const token of name.split(" ")) {
    if (token.length === 0) continue;
    if (isBlank(token) || leadingBlank(token)) return words;
    words += 1;
  }
  return 0;
};

/**
 * `name` with a name sticker's words added after `position` of its words
 * (rules 123.6b, 123.6c): at the beginning for 0, at the end when it has
 * fewer words than that now. A name with none (`null` — face down) becomes
 * the sticker's words.
 *
 * A blank line where the words go — the gap the card was printed with for
 * them, "_____ Goblin" — is filled by them: "Hot Dog Goblin", not "Hot Dog
 * _____ Goblin". The rules say only that a blank isn't a word (123.6a); the
 * sticker is put over it, and so it's no longer there to read. Only the
 * first blank in that place is: "_____ _____ Rocketship" keeps its second
 * for a second sticker. A blank joined to a word by a hyphen,
 * "_____-o-saurus", is filled the same way: "Hot-o-saurus". Nothing else in
 * the name changes (123.6b).
 */
export function nameWithSticker(name: string | null, words: string, position: number): string {
  const tokens = name === null ? [] : name.split(" ").filter((t) => t.length > 0);
  // The place after `position` words: the index just past the last of them.
  let at = 0;
  let seen = 0;
  if (position > 0) {
    at = tokens.length;
    for (let i = 0; i < tokens.length; i += 1) {
      if (isBlank(tokens[i])) continue;
      seen += 1;
      if (seen === position) {
        at = i + 1;
        break;
      }
    }
  }
  const added = words.split(" ").filter((t) => t.length > 0);
  if (at < tokens.length && leadingBlank(tokens[at]) && added.length > 0) {
    const joined = [...added.slice(0, -1), added[added.length - 1] + tokens[at].replace(/^_+/, "")];
    return [...tokens.slice(0, at), ...joined, ...tokens.slice(at + 1)].join(" ");
  }
  const fills = at < tokens.length && isBlank(tokens[at]) ? 1 : 0;
  return [...tokens.slice(0, at), ...added, ...tokens.slice(at + fills)].join(" ");
}

/**
 * `object`'s name with its name stickers (rule 123.6c): from `base`, its
 * name before any (its copiable values', or the name a later naming effect
 * gave it — `nameOf` decides), adding each sticker put on it after `since`
 * in timestamp order. `undefined` when it has none to add.
 */
export function nameWithStickers(
  object: GameObject,
  base: string | null,
  since: number,
): string | undefined {
  const stickers = object.stickers;
  if (stickers === undefined || stickers.length === 0) return undefined;
  const after = stickers.filter((s) => s.kind === "name" && s.timestamp > since);
  if (after.length === 0) return undefined;
  let name = base;
  for (const s of [...after].sort((a, b) => a.timestamp - b.timestamp)) {
    name = nameWithSticker(name, s.text, s.position);
  }
  return name ?? undefined;
}

/** The name stickers on `object`, oldest first. */
export const nameStickersOn = (object: GameObject): readonly PlacedSticker[] =>
  (object.stickers ?? []).filter((s) => s.kind === "name");

/** Whether `object` is "stickered" (rule 123.4): it has a sticker of any
 * kind on it now. */
export const isStickered = (object: GameObject): boolean => (object.stickers?.length ?? 0) > 0;

/** Which of an object's stickers a card counts, and what of them: "each name
 * sticker on this Aura with eight or more letters" (Fight the _____ Fight —
 * `{ kind: "name", letters: { atLeast: 8 } }`), "the number of u's in name
 * stickers on this enchantment" (Make a _____ Splash — `{ kind: "name",
 * letter: "u" }`, rule 123.6d), "each name sticker on it" (_____ _____ _____
 * Trespasser). `kind` omitted, every sticker. */
export interface StickerTally {
  readonly kind?: StickerKind;
  /** Only those with this many letters (a name sticker's words, without
   * spaces, hyphens or punctuation). */
  readonly letters?: { readonly atLeast?: number; readonly atMost?: number };
  /** Count this letter on them instead of the stickers, a lowercase letter
   * the same as its uppercase (123.6d). */
  readonly letter?: string;
  /** Only the name stickers whose word begins with this letter, a lowercase
   * letter the same as its uppercase (123.6d) — "each name sticker on it that
   * begins with the chosen letter" (_____ _____ Rocketship, `CHOSEN_LETTER`). */
  readonly beginsWith?: string;
}

/** How many letters a sticker's text has. */
export const letterTotal = (text: string): number => (text.match(/[a-z]/gi) ?? []).length;

/** `tally` over `object`'s stickers now. */
export function stickerTally(object: GameObject, tally: StickerTally): number {
  const matching = (object.stickers ?? []).filter((s) => {
    if (tally.kind !== undefined && s.kind !== tally.kind) return false;
    if (tally.beginsWith !== undefined) {
      const first = s.kind === "name" ? s.text.match(/[a-z]/i)?.[0] : undefined;
      if (first === undefined || first.toUpperCase() !== tally.beginsWith.toUpperCase()) return false;
    }
    if (tally.letters !== undefined) {
      const n = letterTotal(s.text);
      if (tally.letters.atLeast !== undefined && n < tally.letters.atLeast) return false;
      if (tally.letters.atMost !== undefined && n > tally.letters.atMost) return false;
    }
    return true;
  });
  const letter = tally.letter;
  return letter === undefined ? matching.length : matching.reduce((total, s) => total + letterCount(s.text, letter), 0);
}

/** The total power or toughness printed on the power and toughness stickers
 * on `objects` (rule 123.8a: "the power of a sticker" is that, and no other
 * sticker has one) — Ambassador Blorpityblorpboop's "the total power of all
 * stickers on permanents you control". */
export function stickerPtTotal(objects: readonly GameObject[], which: "power" | "toughness"): number {
  let total = 0;
  for (const object of objects) {
    for (const s of object.stickers ?? []) {
      if (s.kind !== "pt") continue;
      const pt = stickerSheet(s.sheet)?.pts[s.index];
      if (pt !== undefined) total += pt[which] * (object.stackCount ?? 1);
    }
  }
  return total;
}

/** The stickers on `object` of one kind, oldest first. */
export const stickersOfKind = (object: GameObject, kind: StickerKind): readonly PlacedSticker[] =>
  (object.stickers ?? []).filter((s) => s.kind === kind);

/** The stickers `player` has put on objects they own that are on one now
 * (rule 123.3): a sticker on an object that went to a hand or library was
 * lost with it (123.5) and is theirs to put again. */
function stickersInUse(state: GameState, player: PlayerId): Set<string> {
  const used = new Set<string>();
  for (const object of Object.values(state.objects)) {
    if (object.owner !== player || object.stickers === undefined) continue;
    for (const s of object.stickers) used.add(stickerKey(s));
  }
  return used;
}

/** The stickers of `kinds` that `player` may put on something now (rule
 * 123.3): those on their chosen sheets (`PlayerState.stickerSheets`) that
 * aren't on any object they own, in sheet order. Their ticket costs aren't
 * checked here (123.3c: the object's owner pays as it's put). None for a
 * player who plays without stickers. */
export function availableStickers(state: GameState, player: PlayerId, kinds: readonly StickerKind[]): StickerOption[] {
  const sheets = state.players[player]?.stickerSheets ?? [];
  if (sheets.length === 0) return [];
  const used = stickersInUse(state, player);
  const options: StickerOption[] = [];
  for (const name of sheets) {
    const s = stickerSheet(name);
    if (s === undefined) continue;
    for (const option of stickersOn(s)) {
      if (kinds.includes(option.kind) && !used.has(stickerKey(option))) options.push(option);
    }
  }
  return options;
}

/** One sticker on a revealed sheet, for the view: what's printed on it, its
 * ticket cost, and whether it's on an object its player owns. */
export interface StickerOnSheetView {
  readonly kind: StickerKind;
  readonly text: string;
  readonly cost: number;
  readonly used: boolean;
}

/** Each of `player`'s chosen sticker sheets with every sticker on it and
 * whether each is on an object they own — what's revealed of them (rule
 * 123.2c), for the view. */
export function stickerSheetsView(
  state: GameState,
  player: PlayerId,
): { readonly name: string; readonly stickers: readonly StickerOnSheetView[] }[] {
  const sheets = state.players[player]?.stickerSheets ?? [];
  if (sheets.length === 0) return [];
  const used = stickersInUse(state, player);
  return sheets.flatMap((name) => {
    const s = stickerSheet(name);
    return s === undefined
      ? []
      : [
          {
            name,
            stickers: stickersOn(s).map((o) => ({ kind: o.kind, text: o.text, cost: o.cost, used: used.has(stickerKey(o)) })),
          },
        ];
  });
}
