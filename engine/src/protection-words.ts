/**
 * Protection (rule 702.16) and "hexproof from" (702.11d) in words, as cards
 * print them: for the log and the menus as an effect grants one
 * ({@link protectionLabel}), and for the view, which says what a permanent has
 * them from now, whatever gave it ({@link protectedFrom}). Neither is one of
 * the engine's `Keyword`s, which are single words: each takes a quality.
 */

import type { CardType } from "./cards.js";
import type { Characteristics } from "./characteristics.js";
import type { ProtectionQualities } from "./effects.js";
import type { CardFilter, NumCompare } from "./filter.js";
import type { ObjectId, PlayerId } from "./primitives.js";
import { COLOR_WORDS, creatureTypePlural } from "./text-change.js";

/** "from black", "from black and from red", "from Vampires, from Werewolves,
 * and from Zombies" (Elite Inquisitor), each quality once. */
function fromWords(qualities: readonly string[]): string {
  const from = [...new Set(qualities)].map((q) => `from ${q}`);
  if (from.length <= 2) return from.join(" and ");
  return `${from.slice(0, -1).join(", ")}, and ${from[from.length - 1]}`;
}

/** A card type's plural ("instants", "sorceries"). */
export function cardTypePlural(type: CardType): string {
  return type === "sorcery" ? "sorceries" : `${type}s`;
}

function colorWords(colors: readonly (keyof typeof COLOR_WORDS)[]): readonly string[] {
  const words = [...new Set(colors)].map((c) => COLOR_WORDS[c]);
  return words.length === 5 ? ["each color"] : words;
}

/** Are `players` every one of `opponents`? What protection from them reads as
 * then: "each of your opponents". */
export function areEveryOpponent(players: readonly PlayerId[], opponents: readonly PlayerId[] | undefined): boolean {
  return (
    opponents !== undefined && players.length > 0 && players.length === opponents.length && players.every((p) => opponents.includes(p))
  );
}

/** "protection from red and from artifacts" — the log's words for a grant.
 * Protection from players (rule 702.16k) names them ("protection from
 * Carol": Eon Frolicker's target opponent, Guardian Archon's chosen player),
 * except that players who are every one of `opponents` — the opponents
 * still in the game of the effect's controller, or of the protected
 * permanent's — read "each of your opponents" (Cliffside Rescuer, Figure of
 * Fable, and Eon Frolicker at two players, where that is the same thing). A
 * filter there are no words for is "a quality". */
export function protectionLabel(
  from: ProtectionQualities,
  ability: "protection" | "hexproof" = "protection",
  opponents?: readonly PlayerId[],
): string {
  const words = [
    ...colorWords(from.colors ?? []),
    ...(from.types ?? []).map(cardTypePlural),
    ...(from.filter === undefined ? [] : (filterWords(from.filter) ?? ["a quality"])),
    ...(from.fromPlayers === undefined ? [] : playerWords(from.fromPlayers, opponents)),
  ];
  return `${ability} ${words.length === 0 ? "from nothing" : fromWords(words)}`;
}

/** The players a protection is from, in words: see {@link protectionLabel}. */
function playerWords(players: "opponents" | readonly PlayerId[], opponents: readonly PlayerId[] | undefined): readonly string[] {
  if (players === "opponents" || areEveryOpponent(players, opponents)) return ["each of your opponents"];
  return players.map((p) => `${p.charAt(0).toUpperCase()}${p.slice(1)}`);
}

/**
 * Everything a permanent has protection from now, then everything it has
 * hexproof from, a line each: `["Protection from black and from green"]`.
 * `opponents` are its controller's still in the game; `chosenFor` is what was
 * chosen for the permanent a static's filter belongs to ("creatures of the
 * chosen type" — Riders of Gavony).
 *
 * Left out, rather than put badly: a filter there are no words for (only a
 * card's own is one, and its own text says it), and a player picked out by
 * name — a seat's name is the client's to give, and the flag for a chosen
 * player or the line for how long it lasts already does.
 */
export function protectedFrom(
  { protectionFrom, hexproofFrom }: Pick<Characteristics, "protectionFrom" | "hexproofFrom">,
  opponents: readonly PlayerId[],
  chosenFor: (source: ObjectId) => string | null,
): readonly string[] {
  const protection = [
    ...colorWords([...protectionFrom.colors]),
    ...[...protectionFrom.types].map(cardTypePlural),
    ...protectionFrom.filters.flatMap((filter) => filterWords(filter) ?? []),
    ...protectionFrom.boundFilters.flatMap(({ filter, source }) => filterWords(filter, chosenFor(source)) ?? []),
    ...(areEveryOpponent([...protectionFrom.players], opponents) ? ["each of your opponents"] : []),
  ];
  const hexproof = [
    ...colorWords([...hexproofFrom.colors]),
    ...[...hexproofFrom.types].map(cardTypePlural),
    ...hexproofFrom.filters.flatMap((filter) => filterWords(filter) ?? []),
  ];
  return [
    // Protection from everything leaves nothing to add (rule 702.16j).
    ...(protection.includes("everything")
      ? ["Protection from everything"]
      : protection.length > 0
        ? [`Protection ${fromWords(protection)}`]
        : []),
    ...(hexproof.length > 0 ? [`Hexproof ${fromWords(hexproof)}`] : []),
  ];
}

/** "mana value 3", "mana value 3 or less" (Reaver Titan), "each mana value
 * other than 3" (Haktos the Unscarred). */
function manaValueWords({ op, n }: NumCompare): string | null {
  if (typeof n !== "number") return null;
  if (op === "ne") return `each mana value other than ${n}`;
  if (op === "eq") return `mana value ${n}`;
  return `mana value ${op === "gt" ? n + 1 : op === "lt" ? n - 1 : n} or ${op === "gt" || op === "gte" ? "greater" : "less"}`;
}

/**
 * A quality given as a filter, in words, each `anyOf` its own ("instant
 * spells", "sorcery spells"): "everything", "colorless", "Zombies",
 * "legendary creatures", "creatures your opponents control". `null` for a
 * shape there are no words for here, or one that waits on a choice nobody has
 * made. `chosen` is what was chosen for the permanent the filter is read from.
 */
function filterWords(filter: CardFilter, chosen: string | null = null): readonly string[] | null {
  const keys = Object.keys(filter);
  if (keys.length === 0) return ["everything"];
  if (filter.anyOf !== undefined && keys.length === 1) {
    const each = filter.anyOf.map((alternative) => filterWords(alternative, chosen));
    return each.includes(null) ? null : each.flatMap((words) => words ?? []);
  }
  if (keys.length === 1) {
    if (filter.manaValue !== undefined) {
      const words = manaValueWords(filter.manaValue);
      return words === null ? null : [words];
    }
    if (filter.manaValueParity !== undefined) {
      const parity = filter.manaValueParity === "chosen" ? chosen : filter.manaValueParity;
      return parity === "odd" || parity === "even" ? [`each ${parity} mana value`] : null;
    }
    if (filter.ringBearer === "any") return ["Ring-bearers"];
    // "Each of that creature's colors" (Éowyn, Fearless Knight), fixed as it
    // resolved.
    if (filter.sharesColorBound !== undefined) return colorWords(filter.sharesColorBound.colors);
    if (filter.counters?.kind !== undefined && filter.counters.compare.op === "gte" && filter.counters.compare.n === 1) {
      return [`permanents with ${filter.counters.kind} counters on them`];
    }
  }
  if (keys.length === 3 && filter.isSpell === false && filter.cast === true && filter.enteredThisTurn === true) {
    return ["permanents that were cast this turn"];
  }
  const {
    colorless,
    multicolored,
    subtype,
    notSubtypes,
    supertype,
    type,
    isSpell,
    colors,
    controlledBy,
    controllerIn,
    ofChosenType,
    ...rest
  } = filter;
  if (Object.keys(rest).length > 0 || isSpell === false) return null;
  if (ofChosenType === true && chosen === null) return null;
  // "Spells that are one or more colors" (Emrakul, the Aeons Torn).
  if (isSpell === true && colorless === false && keys.length === 2) return ["spells that are one or more colors"];
  const monocolored = multicolored === false && colorless === false;
  if (multicolored === false && !monocolored) return null;
  const adjectives = [
    ...(supertype !== undefined ? [supertype] : []),
    ...(colorless === true ? ["colorless"] : []),
    ...(monocolored ? ["monocolored"] : []),
    ...(multicolored === true ? ["multicolored"] : []),
    ...(colors ?? []).map((c) => COLOR_WORDS[c]),
    ...(colorless === false && !monocolored ? ["colored"] : []),
    ...(notSubtypes ?? []).map((t) => `non-${t}`),
    ...(ofChosenType === true && chosen !== null ? [chosen] : []),
    // "God creatures", "Aura spells": the subtype before what it is.
    ...(subtype !== undefined && (type !== undefined || isSpell === true) ? [subtype] : []),
    ...(type !== undefined && isSpell === true ? [type] : []),
  ];
  // "Non-Squirrels": with no other noun, the subtype is one.
  if (type === undefined && isSpell !== true && subtype === undefined && notSubtypes !== undefined && keys.length === 1) {
    return notSubtypes.map((t) => `non-${creatureTypePlural(t)}`);
  }
  const noun =
    isSpell === true
      ? "spells"
      : type !== undefined
        ? cardTypePlural(type)
        : subtype !== undefined
          ? // "From Arcane" (Kitsune Riftwalker): a spell type, not a creature's.
            subtype === "Arcane"
            ? subtype
            : creatureTypePlural(subtype)
          : adjectives.length === 0 || notSubtypes !== undefined || ofChosenType === true
            ? "permanents"
            : "";
  const side = controlledBy === "opponent" || controllerIn !== undefined ? " your opponents control" : controlledBy === "you" ? " you control" : "";
  return [`${[...adjectives, noun].filter((w) => w !== "").join(" ")}${side}`];
}
