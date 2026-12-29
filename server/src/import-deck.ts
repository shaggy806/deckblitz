/**
 * Decklist feasibility audit: parse a pasted plain-text decklist export
 * (Moxfield's own "Export" feature produces this — one line per card,
 * "N Card Name", optionally followed by a "(SET) collector-number" printing
 * suffix and a "*F*"/"*E*" foil/etched marker, e.g.
 * `1 Sol Ring (SLD) 2683 *F*`; the plain `1 Sol Ring` form without a
 * printing suffix is also accepted) and reports, per unique card, whether
 * the engine already has a matching `CardDefinition` by exact name. Cards it
 * doesn't have are annotated with their real mana cost / type line / Oracle
 * text (from Scryfall) so a human can review feasibility — this module
 * never invents a feasibility verdict beyond "is it already implemented,
 * yes or no".
 *
 * The printing suffix is kept rather than discarded: an implemented card
 * that named one is resolved to that printing's Scryfall card id, so an
 * imported deck arrives wearing the art it was exported with (see
 * `SavedDeck.printings` and `DeckList.printings`).
 */

import {
  assignReplacements,
  attractionDeckProblems,
  canCommandAlone,
  canPairCommanders,
  colorIdentityOf,
  commandersWithoutColor,
  isBackground,
  isCardFront,
  nameForFlavorName,
  settleCommanderColors,
  stickerSheet,
  stickerSheetProblems,
  stickerSheetWritten,
  suggestReplacements,
  validateCommanderDeck,
} from "engine";
import type {
  CardDefinition,
  CardRegistry,
  Color,
  OracleTagIndex,
} from "engine";
import type {
  CommanderCandidate,
  DeckFormatReport,
  ImportedAttractionReport,
  ImportedCardReport,
  PrintingRef,
  ReplacementOption,
} from "protocol";
import { loadCardData } from "./card-data.js";
import { loadOracleTagIndex } from "./oracle-tags.js";
import { SUGGEST_PREFIX, chosenCommandersOf } from "./import-route.js";
import type { ImportSink, SuggestRequest } from "./import-route.js";

/** Re-exported so this module stays the single import site for everything
 * the decklist audit produces, wire shapes included. */
export type { PrintingRef, ReplacementOption };

export interface DecklistEntry {
  readonly name: string;
  readonly count: number;
  /** The printing the pasted line named, when it named one. Resolved to a
   * Scryfall card id by {@link evaluateDecklist} so an imported deck keeps
   * the art it was exported with. */
  readonly printing?: PrintingRef;
}

/** One line of an `Attractions` section: "1 Balloon Stand (UNF) 200b". The
 * printing suffix's collector number picks the printing whose lit numbers
 * the card brings. */
export interface AttractionLine {
  readonly name: string;
  readonly count: number;
  readonly collector?: string;
}

export interface ParsedDecklist {
  readonly entries: readonly DecklistEntry[];
  /** The list's sideboard (rule 100.4) — a `Sideboard` section, or lines
   * written `SB: 1 Name` (MTGO) — kept apart from `entries`: cards outside
   * the game, which only a wish brings in. */
  readonly sideboard: readonly DecklistEntry[];
  /** The list's Attraction deck (rule 717.2): an `Attractions` section, line
   * by line rather than merged by name, since two lines of one name may
   * name different printings (each lights different numbers, 717.1). */
  readonly attractions: readonly AttractionLine[];
  /** The list's sticker sheets (rule 123.2a), each once: a `Stickers`
   * section's lines, whatever they name, and a sheet named anywhere else
   * ("Sticker sheets are not cards", 123.2: it can be nothing else there). */
  readonly stickerSheets: readonly string[];
  /**
   * Card name(s) the list identifies as its commander(s), still included among
   * `entries` too so the commander gets an ordinary feasibility row.
   *
   * Two shapes are recognised, and {@link commanderSource} says which was
   * used, because they deserve different amounts of trust.
   */
  readonly commanders: readonly string[];
  /**
   * How {@link commanders} was determined.
   *
   * - `"section"` — an explicit `Commander` header. Unambiguous, and taken at
   *   face value even if the card isn't implemented.
   * - `"trailing"` — **Moxfield's actual export puts the commander last**, one
   *   card alone after a blank line, with no header at all. That structure is
   *   strong evidence, but it is still an inference, so `formatCheck` drops it
   *   if the card turns out to be one it can see is not a legal commander.
   * - `"leading"` — the mirror of it: one card (or a pair) alone at the top,
   *   then a blank line, then the rest, as a list typed or copied by hand
   *   usually has it. An inference too, trusted exactly as `"trailing"` is.
   * - `null` — none of these; the commander is guessed.
   *
   * A line can also say it outright, which counts as `"section"`: TappedOut's
   * `*CMDR*` marker and Deckstats' `# !Commander` comment ({@link splitMarkers}).
   */
  readonly commanderSource: CommanderSource;
  /** The name a deck line first wrote each of `entries` under, where it
   * isn't the card's own: a flavor name ("Air Shoes" for Swiftfoot Boots),
   * or a double-faced card written whole ("Tony Stark / The Invincible Iron
   * Man"). The list was sorted by these, not by the names it's read as
   * (`settleCommanders`' order). */
  readonly writtenAs: ReadonlyMap<string, string>;
}

/** How a list's commander was read (`ParsedDecklist.commanderSource`). */
export type CommanderSource = "section" | "trailing" | "leading" | null;

/**
 * A line's own markers, which aren't part of the card's name: TappedOut's
 * `*CMDR*` (and any other `*word*` flag after a name: `*F*`, `*f-etch*`) and
 * a trailing `#` comment, Deckstats' `# !Commander` among them. `commander`
 * is whether one of them says the card is the commander. No card's name has
 * a `*` or a `#` in it (checked against the Oracle snapshot, 2026-12-09), so
 * nothing is cut from a real name. Run after `splitCategories`, whose
 * Archidekt `^tag,#37d67a^` colour holds a `#` of its own.
 */
export function splitMarkers(rest: string): { rest: string; commander: boolean } {
  let text = rest;
  let commander = false;
  const comment = /\s+#(.*)$/.exec(text);
  if (comment !== null) {
    if (/^\s*!?\s*commanders?\b/i.test(comment[1])) commander = true;
    text = text.slice(0, comment.index);
  }
  for (;;) {
    const flag = /\s+\*([A-Za-z-]+)\*\s*$/.exec(text);
    if (flag === null) break;
    if (/^cmdr$/i.test(flag[1])) commander = true;
    text = text.slice(0, flag.index);
  }
  return { rest: text.trim(), commander };
}

/** Cards a trailing block may hold and still read as a commander line — one,
 * or two for a partner pair. More than that is the tail of a decklist, not a
 * command zone. */
const MAX_TRAILING_COMMANDERS = 2;

// "1 Sol Ring", or Archidekt's "1x Sol Ring".
const LINE_PATTERN = /^(\d+)x?\s+(.+)$/i;

/**
 * A section header as the exports write it, reduced to its name: Moxfield's
 * and Archidekt's categories carry a count ("Commander (2)"), Forge's and
 * XMage's are bracketed ("[Commander]"), some lists comment them out
 * ("// Commander"), and most end in a colon.
 */
function headerName(line: string): string {
  return line
    .replace(/^\/\/\s*/, "")
    .replace(/^\[(.*)\]$/, "$1")
    .replace(/\s*\(\d+\)$/, "")
    .replace(/:$/, "")
    .trim()
    .toLowerCase();
}

const COMMANDER_HEADER = /^commanders?$/;
const SIDEBOARD_HEADER = /^(?:sideboard|companion)$/;
const ATTRACTIONS_HEADER = /^attractions?(?:\s+deck)?$/;
const STICKERS_HEADER = /^stickers?(?:\s+sheets?)?$/;
// Cards being considered, not played: kept out of the deck.
const MAYBEBOARD_HEADER = /^(?:maybeboard|considering)$/;
// Headers a commented-out line may be: anything else after `//` is a comment.
const COMMENT_HEADER = /^(?:commanders?|sideboard|companion|attractions?(?:\s+deck)?|stickers?(?:\s+sheets?)?|maybeboard|considering|deck|main(?:board)?)$/;

/**
 * Archidekt's export writes each card's categories after it, in brackets,
 * with flags in braces — `1x Thrasios, Triton Hero (c16) 46 [Commander{top}]`,
 * `1x Lotus Petal [Maybeboard{noDeck}{noPrice},Ramp]` — and may add a
 * `^Have,#37d67a^` label. Split off, the category names the card's place: its
 * `Commander` category is the commander, `Sideboard` the sideboard, and any
 * other `{noDeck}` one (the maybeboard) keeps it out of the deck.
 */
function splitCategories(rest: string): { rest: string; place: "commander" | "sideboard" | "none" | null } {
  let text = rest.replace(/\s*\^[^^]*\^$/, "");
  const match = /^(.*?)\s*\[([^\]]*)\]$/.exec(text);
  if (match === null) return { rest: text, place: null };
  text = match[1];
  const categories = match[2].split(",").map((c) => ({
    name: c.replace(/\{[^}]*\}/g, "").trim().toLowerCase(),
    noDeck: /\{noDeck\}/i.test(c),
  }));
  const place = categories.some((c) => c.name === "commander")
    ? "commander"
    : categories.some((c) => c.name === "sideboard")
      ? "sideboard"
      : categories.some((c) => c.noDeck)
        ? "none"
        : null;
  return { rest: text, place };
}
// Splits a trailing "(SET) collector-number [*F*|*E*|...]" printing suffix,
// if present, off the remainder of a decklist line. Collector numbers vary
// in shape ("160", "CMM-997", "105p") so it's matched as one non-whitespace
// token rather than digits-only. Some lists give the set alone ("Brainstorm
// (trc)"): it comes off the name too, but names no one printing.
const PRINTING_SUFFIX_PATTERN = /^(.*?)\s+\(([A-Za-z0-9]{2,6})\)(?:\s+([^\s*]\S*))?(?:\s+\*[A-Za-z]+\*)?$/;

function splitPrintingSuffix(rest: string): { name: string; printing?: PrintingRef } {
  const match = PRINTING_SUFFIX_PATTERN.exec(rest);
  if (match === null) return { name: rest };
  if (match[3] === undefined) return { name: match[1].trim() };
  return {
    name: match[1].trim(),
    printing: { set: match[2].toLowerCase(), collectorNumber: match[3] },
  };
}

// A face separator as exports write it: Scryfall's " // ", or a single
// spaced slash ("Mirror Room / Fractured Realm"). No card's own name has a
// spaced slash, so either is only ever between two faces.
const FACE_SEPARATOR = /\s+\/\s+|\s*\/\/\s*/g;

/**
 * The name a written card goes by in the pool — the name of the whole card,
 * however the list spelled its faces.
 *
 * Exports disagree: a Room or split card is in the pool under both faces
 * ("Mirror Room // Fractured Realm") but often written with one slash; an
 * adventurer or a double-faced card is in it under its front face alone
 * (rule 712.3) but often written with both. Read as written, either misses
 * the pool, and the importer then offers the card itself as its own stand-in.
 * A face named alone (a Room's door, an adventure's spell) is a face, not a
 * card: it reads as the card it's on.
 *
 * Without a registry only the separator is normalised, to Scryfall's.
 */
export function poolNameOf(written: string, registry?: CardRegistry): string {
  const name = written.replace(FACE_SEPARATOR, " // ");
  if (registry === undefined) return name;
  const front = name.split(" // ")[0];
  // A list typed by hand may not capitalise as Oracle does ("hearthhull, the
  // worldseed"): read as written it misses the pool and the card is offered
  // as its own stand-in, so a miss tries the pool's own spelling.
  const found = [name, front]
    .map((n) => (registry.has(n) ? n : poolSpelling(registry).get(n.toLowerCase())))
    .find((n) => n !== undefined);
  if (found === undefined) return name;
  const def = registry.get(found);
  if (isCardFront(def)) return found;
  const card = def.faces?.[0];
  return card !== undefined && registry.has(card) ? card : found;
}

const spellings = new WeakMap<CardRegistry, Map<string, string>>();

/** Each pool card's name by its lower-case form, its separator written as
 * {@link poolNameOf} writes one (a card's own name can hold a bare "//":
 * "SP//dr, Piloted by Peni"), built once a registry. */
function poolSpelling(registry: CardRegistry): Map<string, string> {
  let byLower = spellings.get(registry);
  if (byLower === undefined) {
    byLower = new Map();
    for (const def of registry.definitions()) byLower.set(def.name.replace(FACE_SEPARATOR, " // ").toLowerCase(), def.name);
    spellings.set(registry, byLower);
  }
  return byLower;
}

/** Parses decklist lines, merging duplicate names (e.g. a commander also
 * listed among the support cards). Blank lines and `//` comments are
 * skipped; any other non-matching line is treated as a section header (some
 * export variants have one, e.g. "Commander"/"Companion"/"Deck", written
 * however the export writes it — {@link headerName}) — silently ignored
 * except for "Commander" itself, whose cards are also collected into
 * `commanders`, and a "Maybeboard", whose cards are left out. A section ends
 * at the next header line or a blank line, whichever comes first. Archidekt's
 * per-card categories place a card the same way ({@link splitCategories}). With the `registry`, each name is read as
 * the pool names it ({@link poolNameOf}). */
export function parseDecklistText(text: string, registry?: CardRegistry): ParsedDecklist {
  const counts = new Map<string, number>();
  // One printing per name — the first line that names one wins, since a deck
  // brings a single art per card (see `SavedDeck.printings`).
  const printings = new Map<string, PrintingRef>();
  const writtenAs = new Map<string, string>();
  const commanders: string[] = [];
  let inCommanderSection = false;
  // The sideboard, apart from the deck: its section ends as a "Commander"
  // one does, at the next header or blank line.
  const sideCounts = new Map<string, number>();
  const sidePrintings = new Map<string, PrintingRef>();
  let inSideboard = false;
  // The Attraction deck, apart from both: a section of its own, ended the
  // same way.
  const attractions: AttractionLine[] = [];
  let inAttractions = false;
  const stickerSheets = new Set<string>();
  let inStickers = false;
  // A "Maybeboard" section's cards aren't in the deck at all.
  let inMaybeboard = false;
  // Blank-line-separated runs of card lines. Moxfield writes the commander as
  // the last of these, alone and unlabelled, so the structure is the only clue
  // there is.
  const blocks: { name: string; count: number }[][] = [];
  let block: { name: string; count: number }[] = [];
  // Whether the first block stood at the top of the list (no header before
  // it) and was closed by a blank line, as a lone commander written first is.
  let headerSeen = false;
  let firstBlockLeads = false;
  const endBlock = (byBlank: boolean): void => {
    if (block.length > 0) {
      if (blocks.length === 0) firstBlockLeads = byBlank && !headerSeen;
      blocks.push(block);
    }
    block = [];
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "") {
      inCommanderSection = false;
      inSideboard = false;
      inAttractions = false;
      inStickers = false;
      inMaybeboard = false;
      endBlock(true);
      continue;
    }
    // A comment, unless it's a header written as one ("// Commander").
    if (line.startsWith("//") && !COMMENT_HEADER.test(headerName(line))) continue;
    // MTGO's "SB: 1 Name" is a sideboard line wherever it stands.
    const sbLine = /^SB:\s*/i.exec(line);
    const match = line.startsWith("//") ? null : LINE_PATTERN.exec(sbLine === null ? line : line.slice(sbLine[0].length));
    if (match === null) {
      const header = headerName(line);
      inCommanderSection = COMMANDER_HEADER.test(header);
      // An Arena or Moxfield list's "Companion" section is its card from outside
      // the game: the deck's sideboard, where the game offers it (rule 103.2b).
      inSideboard = SIDEBOARD_HEADER.test(header);
      // Moxfield's and Archidekt's own section for the Attraction deck (rule
      // 717.2): "Attractions", or "Attraction deck".
      inAttractions = ATTRACTIONS_HEADER.test(header);
      inStickers = STICKERS_HEADER.test(header);
      inMaybeboard = MAYBEBOARD_HEADER.test(header);
      // A header starts a new block as surely as a blank line does.
      endBlock(false);
      headerSeen = true;
      continue;
    }
    if (inMaybeboard) continue;
    const { rest: categorised, place } = splitCategories(match[2].trim());
    if (place === "none") continue;
    const { rest, commander: marked } = splitMarkers(categorised);
    const { name: written, printing } = splitPrintingSuffix(rest);
    const sheet = stickerSheetWritten(written);
    if (sheet !== undefined || inStickers) {
      stickerSheets.add(sheet?.name ?? written);
      continue;
    }
    // A card printed under another name ("Princess Sarah") is read as the
    // card it is (Azusa, Lost but Seeking), here, so every lookup after this
    // one — the pool, Scryfall, oracle tags, the format check — sees its
    // Oracle name. The printing it named is still that card's.
    const name = poolNameOf(nameForFlavorName(written) ?? written, registry);
    if (inAttractions && sbLine === null) {
      attractions.push({
        name,
        count: Number(match[1]),
        ...(printing !== undefined ? { collector: printing.collectorNumber } : {}),
      });
      continue;
    }
    if (inSideboard || sbLine !== null || place === "sideboard") {
      sideCounts.set(name, (sideCounts.get(name) ?? 0) + Number(match[1]));
      if (printing !== undefined && !sidePrintings.has(name)) sidePrintings.set(name, printing);
      continue;
    }
    if (!counts.has(name) && name !== written) writtenAs.set(name, written);
    counts.set(name, (counts.get(name) ?? 0) + Number(match[1]));
    if (printing !== undefined && !printings.has(name)) printings.set(name, printing);
    if ((inCommanderSection || place === "commander" || marked) && !commanders.includes(name)) commanders.push(name);
    block.push({ name, count: Number(match[1]) });
  }
  endBlock(false);

  // **Moxfield puts the commander at the end, not the beginning**: a lone card
  // after a blank line, with no header at all. Without this the commander is
  // left to be guessed, and the guess — the first legendary creature in the
  // list — picks whichever legend happens to sit earliest in the 99, which for
  // most decks is the wrong card entirely.
  //
  // It is an inference from structure rather than a label, so it is marked as
  // one: `formatCheck` drops it if the card turns out to be one it can see is
  // not a legal commander.
  let commanderSource: CommanderSource = commanders.length > 0 ? "section" : null;
  const lone = (b: readonly { count: number }[]): boolean =>
    b.length <= MAX_TRAILING_COMMANDERS && b.every((e) => e.count === 1);
  if (commanderSource === null && blocks.length > 1) {
    const last = blocks[blocks.length - 1];
    if (lone(last)) {
      commanders.push(...last.map((e) => e.name));
      commanderSource = "trailing";
    } else if (
      firstBlockLeads &&
      lone(blocks[0]) &&
      registry !== undefined &&
      blocks[0].some((e) => !registry.has(e.name) || canCommandAlone(registry.get(e.name)))
    ) {
      // The mirror: the commander alone at the top, a blank line, the 99. A
      // card set apart at the top is weaker evidence than Moxfield's trailing
      // line (a "1 Sol Ring" above the rest is a hand-typed list's habit too),
      // so it's read only where the pool can say a card of it could lead.
      commanders.push(...blocks[0].map((e) => e.name));
      commanderSource = "leading";
    }
  }

  return {
    commanderSource,
    entries: [...counts.entries()].map(([name, count]) => ({
      name,
      count,
      ...(printings.has(name) ? { printing: printings.get(name)! } : {}),
    })),
    sideboard: [...sideCounts.entries()].map(([name, count]) => ({
      name,
      count,
      ...(sidePrintings.has(name) ? { printing: sidePrintings.get(name)! } : {}),
    })),
    attractions,
    stickerSheets: [...stickerSheets],
    commanders,
    writtenAs,
  };
}

export interface ScryfallCardSummary {
  readonly manaCost: string | null;
  readonly typeLine: string;
  /** Front face's, for a creature; what the replacer compares bodies on. */
  readonly power: string | null;
  readonly toughness: string | null;
  readonly keywords: readonly string[];
  /** Rule 903.4, as Scryfall computes it — how an *unimplemented* commander
   * still tells the replacer which colours its deck may use. */
  readonly colorIdentity: readonly Color[];
}

/** A card's characteristics by name from a local copy of Scryfall's data
 * (`card-data.ts`'s `loadCardData`), or `undefined` for a name it lacks. */
export type LocalCardData = (name: string) => ScryfallCardSummary | undefined;

interface ScryfallCardPayload {
  readonly id?: string;
  readonly set?: string;
  readonly collector_number?: string;
  readonly name?: string;
  readonly mana_cost?: string;
  readonly type_line?: string;
  readonly power?: string;
  readonly toughness?: string;
  readonly keywords?: readonly string[];
  readonly color_identity?: readonly string[];
  readonly card_faces?: readonly {
    readonly name?: string;
    readonly mana_cost?: string;
    readonly type_line?: string;
    readonly power?: string;
    readonly toughness?: string;
  }[];
}

const scryfallCache = new Map<string, ScryfallCardSummary | null>();

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Scryfall's own error on a violation reads "constrain API usage to less
// than 10 requests per second... FAILURE TO ACT WILL RESULT IN A NETWORK
// BLOCK" — 100ms (exactly 10/sec) turned out to trip that in practice, so
// every request is throttled to a real gap comfortably under the ceiling,
// tracked process-wide (not per-call) since concurrent imports share the
// same budget.
const MIN_INTERVAL_MS = 200;
let earliestNextRequestAt = 0;

async function throttle(): Promise<void> {
  const wait = earliestNextRequestAt - Date.now();
  if (wait > 0) await delay(wait);
  earliestNextRequestAt = Date.now() + MIN_INTERVAL_MS;
}

/** Scryfall's documented cap on identifiers per `/cards/collection` call. */
const COLLECTION_BATCH_SIZE = 75;

function summarize(data: ScryfallCardPayload): ScryfallCardSummary {
  const face = data.card_faces?.[0];
  return {
    manaCost: data.mana_cost ?? face?.mana_cost ?? null,
    typeLine: data.type_line ?? face?.type_line ?? "",
    power: data.power ?? face?.power ?? null,
    toughness: data.toughness ?? face?.toughness ?? null,
    keywords: data.keywords ?? [],
    colorIdentity: (data.color_identity ?? []).filter((c): c is Color =>
      ["W", "U", "B", "R", "G"].includes(c),
    ),
  };
}

function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

/** Every name a returned card should answer to: its own, its `"Front //
 * Back"` name rewritten in the single-slash form decklists often use, and
 * each individual face name — Scryfall doesn't echo which identifier
 * produced which card, so responses are matched back to requests by name. */
function responseKeys(data: ScryfallCardPayload): string[] {
  const keys: string[] = [];
  if (data.name !== undefined) {
    keys.push(nameKey(data.name), nameKey(data.name.replace(/\s*\/\/\s*/g, " / ")));
  }
  for (const face of data.card_faces ?? []) {
    if (face.name !== undefined) keys.push(nameKey(face.name));
  }
  return keys;
}

interface CollectionPayload {
  readonly data?: readonly ScryfallCardPayload[];
}

/** A `/cards/collection` identifier — either form Scryfall accepts. */
type Identifier = { name: string } | { set: string; collector_number: string };

/** One `/cards/collection` POST for up to `COLLECTION_BATCH_SIZE`
 * identifiers, retried once if Scryfall asked us to back off (HTTP 429).
 * Returns the raw cards it found — Scryfall doesn't echo which identifier
 * produced which card, so matching them back is the caller's job. A network
 * error yields nothing rather than throwing, so one bad batch can't sink the
 * rest of the import. */
async function postCollection(
  identifiers: readonly Identifier[],
): Promise<readonly ScryfallCardPayload[]> {
  let cards: readonly ScryfallCardPayload[] = [];
  const attempt = async (): Promise<number | null> => {
    await throttle();
    const res = await fetch("https://api.scryfall.com/cards/collection", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "MTGDeckBlitz-DeckImport/1.0",
      },
      body: JSON.stringify({ identifiers }),
    });
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get("retry-after"));
      return Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 5000;
    }
    if (!res.ok) return null;
    const payload = (await res.json()) as CollectionPayload;
    cards = payload.data ?? [];
    return null;
  };

  try {
    const retryAfterMs = await attempt();
    if (retryAfterMs !== null) {
      await delay(retryAfterMs);
      await attempt();
    }
  } catch {
    return cards;
  }
  return cards;
}

/** Splits `names` across as many `/cards/collection` requests as it takes,
 * calling `onBatch` with the running count of names covered after each.
 * Results are indexed by every name the returned card answers to. */
async function fetchCollection(
  names: readonly string[],
  onBatch?: (covered: number, lastName: string) => void,
): Promise<Map<string, ScryfallCardSummary>> {
  const found = new Map<string, ScryfallCardSummary>();
  for (let i = 0; i < names.length; i += COLLECTION_BATCH_SIZE) {
    const slice = names.slice(i, i + COLLECTION_BATCH_SIZE);
    for (const card of await postCollection(slice.map((name) => ({ name })))) {
      const summary = summarize(card);
      for (const key of responseKeys(card)) found.set(key, summary);
    }
    onBatch?.(i + slice.length, slice[slice.length - 1]);
  }
  return found;
}

/** A split/MDFC-style decklist name (`"Front / Back"` or `"Front/Back"`) may
 * not exact-match Scryfall's own `"Front // Back"` convention, so try that
 * form and then just the front face's name before giving up. */
function scryfallNameVariants(name: string): string[] {
  const variants = [name];
  const splitMatch = /^(.+?)\s*\/\s*(.+)$/.exec(name);
  if (splitMatch !== null) {
    variants.push(`${splitMatch[1]} // ${splitMatch[2]}`, splitMatch[1]);
  }
  return variants;
}

/** Reports how many of the requested names have been resolved so far —
 * batch-granular, since that's the unit of work now. */
export type LookupProgress = (done: number, lastName: string | null) => void;

/**
 * Looks up many cards' authoritative printed data in as few requests as
 * possible: `/cards/collection` takes 75 names at a time, so a 100-card
 * decklist costs two round-trips instead of a hundred throttled ones.
 * Returns a map keyed by the *requested* name (a miss maps to `null`).
 *
 * Results are cached for the life of the process — names repeat within a
 * deck and across separate import requests — including misses, so an
 * unknown name isn't re-queried every time it comes up. Names that miss
 * under their printed form are retried once per alternate spelling (see
 * `scryfallNameVariants`), one extra batched round per variant.
 *
 * `local`, when given, is asked first, under each of those spellings: a name
 * it knows costs no request at all, so Scryfall only hears about the rest —
 * a card printed since the local copy was made, or a misspelling.
 */
export async function lookupScryfallMany(
  names: readonly string[],
  onProgress?: LookupProgress,
  local?: LocalCardData | null,
): Promise<Map<string, ScryfallCardSummary | null>> {
  const out = new Map<string, ScryfallCardSummary | null>();
  const pending: string[] = [];
  for (const name of names) {
    if (out.has(name)) continue;
    const known = local ? scryfallNameVariants(name).map(local).find((s) => s !== undefined) : undefined;
    if (known !== undefined) {
      out.set(name, known);
      continue;
    }
    const cached = scryfallCache.get(name);
    out.set(name, cached ?? null);
    if (cached === undefined) pending.push(name);
  }

  // Names already in the cache or the local data resolved for free, so they
  // count as done from the outset — otherwise a partly-cached list never
  // reaches 100%.
  const cachedCount = out.size - pending.length;

  let unresolved = pending;
  for (let round = 0; unresolved.length > 0; round += 1) {
    // Which spelling to try this round for each name still unaccounted for;
    // a name whose variants are exhausted drops out of the next round.
    const queries = new Map<string, string>();
    for (const name of unresolved) {
      const variant = scryfallNameVariants(name)[round];
      if (variant !== undefined) queries.set(variant, name);
    }
    if (queries.size === 0) break;

    // Progress counts a name once, as its first attempt lands; the variant
    // rounds that follow only ever cover a handful of leftovers, so they
    // report nothing rather than counting the same name twice.
    const found = await fetchCollection(
      [...queries.keys()],
      round === 0 ? (covered, lastName) => onProgress?.(cachedCount + covered, lastName) : undefined,
    );
    const missed: string[] = [];
    for (const [query, name] of queries) {
      const summary = found.get(nameKey(query));
      if (summary !== undefined) out.set(name, summary);
      else missed.push(name);
    }
    unresolved = missed;
  }

  for (const name of pending) scryfallCache.set(name, out.get(name) ?? null);
  return out;
}

/** `(SET) number` → the Scryfall card id, or `null` for a pair that doesn't
 * resolve. Cached for the life of the process, misses included. */
const printingCache = new Map<string, string | null>();

const printingKey = (p: PrintingRef): string =>
  `${p.set.toLowerCase()}/${p.collectorNumber.toLowerCase()}`;

/**
 * Turns each entry's `(SET) collector-number` suffix into the Scryfall card
 * id of that exact printing, so an imported deck keeps the art it was
 * exported with (`SavedDeck.printings`).
 *
 * Batched through the same `/cards/collection` endpoint as the name lookups
 * — a hundred-card export with printing suffixes costs two extra round-trips,
 * not a hundred. Scryfall doesn't say which identifier produced which card,
 * so results are matched back by `set`/`collector_number`, which is exact
 * (unlike the name matching `fetchCollection` has to do).
 *
 * A returned card whose name doesn't match the entry's is discarded: a
 * decklist with a stale or mistyped collector number would otherwise pin a
 * completely different card's art onto this one.
 */
export async function lookupPrintingIds(
  entries: readonly DecklistEntry[],
  onProgress?: (covered: number, lastName: string | null) => void,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const pending: DecklistEntry[] = [];
  for (const entry of entries) {
    if (entry.printing === undefined) continue;
    const cached = printingCache.get(printingKey(entry.printing));
    if (cached === undefined) pending.push(entry);
    else if (cached !== null) out.set(entry.name, cached);
  }

  for (let i = 0; i < pending.length; i += COLLECTION_BATCH_SIZE) {
    const slice = pending.slice(i, i + COLLECTION_BATCH_SIZE);
    const byPrinting = new Map<string, ScryfallCardPayload>();
    for (const card of await postCollection(
      slice.map((e) => ({ set: e.printing!.set, collector_number: e.printing!.collectorNumber })),
    )) {
      if (card.set !== undefined && card.collector_number !== undefined) {
        byPrinting.set(printingKey({ set: card.set, collectorNumber: card.collector_number }), card);
      }
    }
    for (const entry of slice) {
      const key = printingKey(entry.printing!);
      const card = byPrinting.get(key);
      const matches = card !== undefined && responseKeys(card).includes(nameKey(entry.name));
      const id = matches && card.id !== undefined ? card.id : null;
      printingCache.set(key, id);
      if (id !== null) out.set(entry.name, id);
    }
    onProgress?.(i + slice.length, slice[slice.length - 1].name);
  }
  return out;
}

function localTypeLine(def: CardDefinition): string {
  const front = [...def.supertypes, ...def.types].join(" ");
  return def.subtypes.length > 0 ? `${front} — ${def.subtypes.join(" ")}` : front;
}

/** What the audit produces per card — the wire shape itself (`protocol`'s
 * {@link ImportedCardReport}), aliased under the name this module has always
 * used for it. Every field is documented there. */
export type CardReportEntry = ImportedCardReport;

/** Called as the audit advances, so a caller streaming it to a client can
 * show real progress. Granularity follows the work: cards the engine already
 * implements resolve locally and are counted in one go, and so do the
 * unimplemented ones the Oracle snapshot has; the rest are counted a
 * Scryfall batch (up to `COLLECTION_BATCH_SIZE` names) at a time. */
export type EvaluateProgress = (progress: {
  readonly done: number;
  readonly total: number;
  /** The last card accounted for, or `null` when nothing specific. */
  readonly name: string | null;
}) => void;

/** Cross-references each decklist entry against the engine's card registry
 * by exact name. Implemented cards are reported straight from their local
 * `CardDefinition` (no network call needed); everything else is read from
 * the engine's Oracle snapshot (`options.cardData`), or failing that looked
 * up on Scryfall — in batches, so a 100-card list costs two round-trips
 * rather than a hundred throttled ones — so its real characteristics can be
 * reviewed, and matched against the pool for a stand-in the deck builder's
 * import flow can use. */
export interface EvaluateOptions {
  /** Who leads the deck, as `formatCheck` settled it from the list: the
   * stand-ins keep to their colours, and one for a commander is a card that
   * can be one. None, and a stand-in may be any colour. */
  readonly commanders?: readonly string[];
  /** The deck these cards are the sideboard of. Its colours are what the
   * stand-ins keep to, and only its own cards say them: the commander may be
   * one the pool lacks. Absent: these cards are the deck. */
  readonly deck?: readonly DecklistEntry[];
  /** Oracle tags for matching stand-ins on role (`loadOracleTagIndex`).
   * Without them, stand-ins are matched on type, cost and body only. */
  readonly tags?: OracleTagIndex | null;
  /** Every paper card's characteristics (`loadCardData`): an unimplemented
   * card found here costs no Scryfall request. */
  readonly cardData?: LocalCardData | null;
}

export async function evaluateDecklist(
  entries: readonly DecklistEntry[],
  registry: CardRegistry,
  onProgress?: EvaluateProgress,
  options: EvaluateOptions = {},
): Promise<CardReportEntry[]> {
  const total = entries.length;
  const unimplemented = entries.filter((e) => !registry.has(e.name));
  // Implemented cards resolve from the local registry — except the ones
  // naming a specific printing, which cost a lookup of their own. Counting
  // those with the network work rather than with the free ones is what keeps
  // the bar honest; every entry is still counted exactly once.
  const printed = entries.filter((e) => registry.has(e.name) && e.printing !== undefined);
  const free = entries.length - unimplemented.length - printed.length;
  if (free > 0) onProgress?.({ done: free, total, name: null });

  const printingIds = await lookupPrintingIds(printed, (covered, lastName) =>
    onProgress?.({ done: free + covered, total, name: lastName }),
  );
  const beforeNames = free + printed.length;

  const scryfallByName = await lookupScryfallMany(
    unimplemented.map((e) => e.name),
    (done, lastName) => onProgress?.({ done: beforeNames + done, total, name: lastName }),
    options.cardData,
  );
  // Nothing above fires when every name came from the process cache, and the
  // variant rounds deliberately don't report, so close the bar out here.
  onProgress?.({ done: total, total, name: null });

  // A sideboard's deck was looked up as it was evaluated: asking again costs
  // nothing.
  const deckByName =
    options.deck === undefined
      ? scryfallByName
      : await lookupScryfallMany(
          options.deck.filter((e) => !registry.has(e.name)).map((e) => e.name),
          undefined,
          options.cardData,
        );
  const identity = deckIdentity(options.deck ?? entries, options.commanders ?? [], registry, deckByName);
  const replacements = chooseReplacements(entries, registry, scryfallByName, identity, options);

  return entries.map((entry): CardReportEntry => {
    if (registry.has(entry.name)) {
      const def = registry.get(entry.name);
      return {
        ...entry,
        implemented: true,
        found: true,
        manaCost: def.manaCost,
        typeLine: localTypeLine(def),
        suggestedReplacement: null,
        replacements: [],
        printingId: printingIds.get(entry.name) ?? null,
      };
    }
    const scryfall = scryfallByName.get(entry.name) ?? null;
    const options = replacements.get(entry.name) ?? [];
    return {
      ...entry,
      implemented: false,
      found: scryfall !== null,
      manaCost: scryfall?.manaCost ?? null,
      typeLine: scryfall?.typeLine ?? "",
      suggestedReplacement: options[0]?.name ?? null,
      replacements: options,
      printingId: null,
    };
  });
}

/**
 * The commander(s) of a list that doesn't say which: the first implemented
 * card that can command alone, and with it a second card it can be paired
 * with (Partner, Friends forever, Choose a Background, ...) when the list
 * shows that card commands too. A flat list — EDHREC's, Archidekt's plain
 * one — writes a partner pair as its first two lines, and a pair's card is
 * also read as one when it's outside the first commander's colour identity,
 * where the 99 couldn't hold it (rule 903.5c). Anything else that could pair
 * is left in the 99, as it can be. `names` in list order.
 */
export function guessCommanders(names: readonly string[], registry: CardRegistry): string[] {
  const first = names.find((n) => registry.has(n) && canCommandAlone(registry.get(n)));
  if (first === undefined) return [];
  const identity = colorIdentityOf(registry.get(first), registry);
  const topTwo = names.slice(0, 2);
  const second = names.find(
    (n) =>
      n !== first &&
      registry.has(n) &&
      canPairCommanders(registry, first, n) &&
      ((topTwo.includes(first) && topTwo.includes(n)) ||
        [...colorIdentityOf(registry.get(n), registry)].some((c) => !identity.has(c))),
  );
  return second === undefined ? [first] : [first, second];
}

/** The colours `deck`'s stand-ins keep to, when every commander's identity
 * is known — otherwise `null`: no colour filter, rather than a wrong one. */
function deckIdentity(
  deck: readonly DecklistEntry[],
  commanders: readonly string[],
  registry: CardRegistry,
  scryfallByName: ReadonlyMap<string, ScryfallCardSummary | null>,
): ReadonlySet<Color> | null {
  let identity: Set<Color> | null = commanders.length > 0 ? new Set() : null;
  for (const name of commanders) {
    const colors = registry.has(name)
      ? [...colorIdentityOf(registry.get(name), registry)]
      : scryfallByName.get(name)?.colorIdentity;
    if (colors === undefined || identity === null) {
      identity = null;
      continue;
    }
    for (const c of colors) identity.add(c);
  }
  // A commander that chooses its colour as the deck is built (rule 903.4b —
  // Clara Oswald, The Prismatic Piper): the colour the list's cards need,
  // the ones the pool lacks read from Scryfall, so their stand-ins may have it.
  if (identity !== null) {
    const settled = settleCommanderColors(
      commanders,
      deck.flatMap((e): Iterable<Color>[] => {
        if (registry.has(e.name)) return [colorIdentityOf(registry.get(e.name), registry)];
        const known = scryfallByName.get(e.name)?.colorIdentity;
        return known === undefined ? [] : [known];
      }),
      registry,
    );
    for (const c of Object.values(settled)) identity.add(c);
  }
  return identity;
}

/**
 * Stand-ins for every unimplemented card, chosen for this deck, whose colour
 * `identity` they fit. The commander goes first, then the rest in list order,
 * each card's first choice joining the deck's contents so the next card can't
 * be given it too.
 */
function chooseReplacements(
  entries: readonly DecklistEntry[],
  registry: CardRegistry,
  scryfallByName: ReadonlyMap<string, ScryfallCardSummary | null>,
  identity: ReadonlySet<Color> | null,
  options: EvaluateOptions,
): Map<string, readonly ReplacementOption[]> {
  const inDeck = new Set(entries.filter((e) => registry.has(e.name)).map((e) => e.name));
  const isCommander = new Set(options.commanders);
  const order = [...entries].sort(
    (a, b) => Number(isCommander.has(b.name)) - Number(isCommander.has(a.name)),
  );

  // Commanders and everything else are assigned separately, because a
  // commander's candidates are restricted to cards that can legally be one and
  // the two pools barely overlap. Within each group the choice is joint.
  const out = new Map<string, readonly ReplacementOption[]>();
  const seen = new Set<string>();
  const pending: { entry: (typeof order)[number]; commander: boolean }[] = [];
  for (const entry of order) {
    if (registry.has(entry.name) || seen.has(entry.name)) continue;
    // A name can be *present* in the map with a null value — Scryfall was
    // asked and didn't recognise it — so presence is not enough.
    if ((scryfallByName.get(entry.name) ?? null) === null) continue;
    seen.add(entry.name);
    pending.push({ entry, commander: isCommander.has(entry.name) });
  }

  for (const commander of [true, false]) {
    const group = pending.filter((x) => x.commander === commander);
    if (group.length === 0) continue;
    const targets = group.map(({ entry }) => {
      const scryfall = scryfallByName.get(entry.name) as NonNullable<
        ReturnType<typeof scryfallByName.get>
      >;
      return {
        name: entry.name,
        manaCost: scryfall.manaCost,
        typeLine: scryfall.typeLine,
        power: scryfall.power,
        toughness: scryfall.toughness,
        keywords: scryfall.keywords,
      };
    });

    // **Assigned jointly, not one at a time.** Singleton means a stand-in can
    // only be used once, so the choices compete — and taking them in decklist
    // order hands a contested card to whichever line happened to come first.
    // `assignReplacements` maximises the total instead, which gives a shared
    // stand-in to the card whose alternatives are worst rather than to the one
    // that merely scores highest. See its doc comment for the worked example.
    const assigned = assignReplacements(targets, {
      ...(identity !== null ? { identity } : {}),
      exclude: inDeck,
      forCommander: commander,
      ...(options.tags ? { tags: options.tags } : {}),
    });

    for (const [i, a] of assigned.entries()) {
      // `choice` leads, because it is what the import takes; the rest follow as
      // the alternatives the deck builder offers. The chosen one is not always
      // the highest-scoring, which is the whole point, so it has to be moved to
      // the front rather than assumed to be there.
      const ranked = [
        ...(a.choice ? [a.choice] : []),
        ...a.options.filter((s) => s.name !== a.choice?.name),
      ];
      out.set(
        group[i].entry.name,
        ranked.map(({ name, confidence, sharedTags }) => ({ name, confidence, sharedTags })),
      );
      if (a.choice !== null) inDeck.add(a.choice.name);
    }
  }
  return out;
}

/**
 * A best-effort Commander-format check over the *implemented* cards in a
 * pasted list (ROADMAP Phase 9). Prefers `explicitCommanders` (from
 * `parseDecklistText`'s "Commander" section, when the pasted text had one);
 * otherwise falls back to guessing the first implemented card in the list
 * that can command alone (`canCommandAlone`). Everything else is the 99. Only
 * surfaces singleton / colour-identity / size violations — feasibility (is
 * each card implemented) is the `cards` report's job. An explicit commander
 * that isn't implemented is still reported *as* the commander (accurately
 * showing "not implemented" among the violations, and a colourless identity)
 * rather than silently falling through to the guess — the deck builder's
 * import flow is what actually repairs this, by substituting `cards[]`'s
 * `suggestedReplacement` for it.
 */
export function formatCheck(
  entries: readonly DecklistEntry[],
  registry: CardRegistry,
  explicitCommanders: readonly string[] = [],
  /** How `explicitCommanders` was arrived at. A `"trailing"` commander is an
   * inference from Moxfield's layout rather than a label, so it is dropped if
   * the registry can see it is not a legal commander; a `"section"` one is
   * taken at face value, including when it isn't implemented, so the report can
   * say so rather than silently naming a different card. */
  commanderSource: CommanderSource = "section",
): DeckFormatReport {
  const flat: string[] = [];
  for (const e of entries) {
    for (let i = 0; i < e.count; i += 1) flat.push(e.name);
  }
  const canCommand = (n: string): boolean => registry.has(n) && canCommandAlone(registry.get(n));
  // An inferred commander has to survive a check the registry can actually
  // make. An unimplemented one passes by default — nothing here can tell
  // whether it is legal, and the structure said it was the commander. A
  // Background is a commander only as half of a pair, so it survives only
  // in a trailing block of two, where the pair check below decides.
  const inferable = (n: string): boolean =>
    canCommand(n) ||
    (explicitCommanders.length === 2 && registry.has(n) && isBackground(registry.get(n)));
  const trusted = explicitCommanders.filter(
    (claimed) =>
      !((commanderSource === "trailing" || commanderSource === "leading") && registry.has(claimed) && !inferable(claimed)),
  );
  // Two commanders (a Partner pair) when the list says so: a `Commander`
  // section is taken at face value, as for one, and the report says if the
  // pair isn't legal; Moxfield's trailing block is only an inference, so its
  // two cards are read as a pair unless the registry can see they aren't one
  // (an unimplemented card passes, as a lone commander does above).
  const pair =
    trusted.length >= 2 &&
    (commanderSource === "section" ||
      !registry.has(trusted[0]) ||
      !registry.has(trusted[1]) ||
      canPairCommanders(registry, trusted[0], trusted[1]));
  const commanders: string[] = pair
    ? trusted.slice(0, 2)
    : trusted.length > 0
      ? // Unpaired, a Background can't command, so the other card leads.
        [trusted.find((n) => !registry.has(n) || !isBackground(registry.get(n))) ?? trusted[0]]
      : guessCommanders(
          entries.map((e) => e.name),
          registry,
        );

  // One copy of each commander leaves the 99.
  const rest = [...flat];
  for (const commander of commanders) {
    const at = rest.indexOf(commander);
    if (at !== -1) rest.splice(at, 1);
  }
  const result = validateCommanderDeck({ commanders, cards: rest, size: 100 }, registry);
  // A colour chosen as the deck is built (rule 903.4b) that the cards don't
  // settle: the player's to choose, so not a fault of the list.
  const open = commandersWithoutColor(commanders, registry, result.commanderColors);
  if (open.length === 0) return { ...result, commanders };
  const violations = result.violations.filter((v) => !v.startsWith("choose a colour for "));
  return { ...result, legal: violations.length === 0, violations, commanders, commanderColorOpen: open };
}

/**
 * The cards of a list that could be its commander, in list order, for a list
 * that doesn't say (`DeckFormatReport.commanderCandidates`): a card the pool
 * has that can command alone (rule 903.3, and "can be your commander"), and
 * one it lacks whose type line reads as a legendary creature — it would be
 * played as its stand-in. Each with the others it may be paired with (rule
 * 702.124), a Background of the list among them, though one never leads.
 *
 * Two cards the pool has pair as the deck rules say (`canPairCommanders`). A
 * card it lacks is read from its Oracle keywords (`keywordsOf`: Scryfall's
 * "Partner", "Partner with", "Choose a background", "Doctor's companion") and
 * its type line, which say which family it's in but not the rest — whom a
 * "Partner with" names, which "Partner—[text]" it is — so such a pair is
 * offered where nothing known rules it out, as a `Commander` section's
 * unimplemented pair is taken at its word.
 */
export function commanderCandidates(
  cards: readonly ImportedCardReport[],
  registry: CardRegistry,
  keywordsOf: (name: string) => readonly string[] = () => [],
): CommanderCandidate[] {
  const has = (name: string): boolean => registry.has(name);
  const front = (c: ImportedCardReport): string => c.typeLine.split("//")[0];
  const leads = cards.filter((c) =>
    has(c.name)
      ? canCommandAlone(registry.get(c.name))
      : c.found && /\blegendary\b/i.test(front(c)) && /\bcreature\b/i.test(front(c)),
  );

  /** What a card brings to a pairing (rule 702.124), as far as is known: one
   * of these per partner ability (Amy Pond has two), or one with no family. */
  interface Pairing {
    readonly name: string;
    readonly family: "partner" | "partner-with" | "partner-group" | "choose-a-background" | "doctors-companion" | null;
    /** A "Partner with" card's named partner, a "Partner—[text]" card's
     * text: `undefined` for a card the pool lacks. */
    readonly detail: string | undefined;
    readonly background: boolean;
    readonly doctor: boolean;
  }
  const pairingOf = (c: ImportedCardReport): readonly Pairing[] => {
    if (has(c.name)) {
      const def = registry.get(c.name);
      const known = {
        name: c.name,
        background: isBackground(def),
        doctor: def.subtypes.includes("Time Lord") && def.subtypes.includes("Doctor"),
      };
      if (def.pairings.length === 0) return [{ ...known, family: null, detail: undefined }];
      return def.pairings.map((p) => ({
        ...known,
        family: p.kind,
        detail: p.kind === "partner-with" ? p.name : p.kind === "partner-group" ? p.group : undefined,
      }));
    }
    const keywords = keywordsOf(c.name).map((k) => k.toLowerCase());
    return [{
      name: c.name,
      family: keywords.includes("partner with")
        ? "partner-with"
        : keywords.includes("partner")
          ? "partner"
          : keywords.includes("choose a background")
            ? "choose-a-background"
            : keywords.includes("doctor's companion")
              ? "doctors-companion"
              : null,
      detail: undefined,
      background: /\bbackground\b/i.test(front(c)),
      doctor: /\btime lord doctor\b/i.test(front(c)),
    }];
  };
  /** Does `a`'s ability let `b` stand beside it, one of them unknown to the
   * pool? Scryfall files "Partner—[text]" and "Friends forever" under
   * "Partner", so an unknown plain partner may be one of those. */
  const lets = (a: Pairing, b: Pairing): boolean => {
    const unknown = !has(a.name) || !has(b.name);
    switch (a.family) {
      case "partner":
        return b.family === "partner" || (b.family === "partner-group" && unknown);
      case "partner-group":
        return (b.family === "partner-group" && (unknown || a.detail === b.detail)) || (b.family === "partner" && unknown);
      case "partner-with":
        return (
          b.family === "partner-with" &&
          (a.detail === undefined || a.detail === b.name) &&
          (b.detail === undefined || b.detail === a.name)
        );
      case "choose-a-background":
        return b.background;
      case "doctors-companion":
        return b.doctor;
      default:
        return false;
    }
  };
  const mayPair = (as: readonly Pairing[], bs: readonly Pairing[]): boolean =>
    has(as[0].name) && has(bs[0].name)
      ? canPairCommanders(registry, as[0].name, bs[0].name)
      : as.some((a) => bs.some((b) => lets(a, b) || lets(b, a)));

  const pairings = new Map(cards.map((c) => [c, pairingOf(c)]));
  // What may stand beside a lead: another lead, or a Background.
  const partners = cards.filter((c) => leads.includes(c) || (c.found && pairings.get(c)![0].background));
  return leads.map((c) => ({
    name: c.name,
    implemented: c.implemented,
    manaCost: c.manaCost,
    typeLine: c.typeLine,
    pairsWith: partners
      .filter((p) => p.name !== c.name && mayPair(pairings.get(c)!, pairings.get(p)!))
      .map((p) => p.name),
  }));
}

/** Ways a list's names may have been sorted: sites disagree on accents and
 * on whether punctuation and spaces count. */
const SORT_KEYS: readonly ((name: string) => string)[] = (() => {
  const plain = (name: string): string =>
    name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/æ/g, "ae");
  return [
    (name) => name.toLowerCase(),
    plain,
    (name) => plain(name).replace(/[^a-z0-9 ]/g, ""),
    (name) => plain(name).replace(/[^a-z0-9]/g, ""),
  ];
})();

/** The way of sorting ({@link SORT_KEYS}) `names` follow best: the one with
 * the fewest neighbours out of order (the first on a tie). A list grouped by
 * card type is sorted within each group, so it has a best way too. */
function sortKeyOf(names: readonly string[]): (name: string) => string {
  let best = SORT_KEYS[0];
  let fewest = Infinity;
  for (const key of SORT_KEYS) {
    const keys = names.map(key);
    const out = keys.filter((k, i) => i > 0 && keys[i - 1] > k).length;
    if (out < fewest) [best, fewest] = [key, out];
  }
  return best;
}

/**
 * Whether a list that doesn't name its commander says it anyway, so nobody
 * has to be asked (the user, 2026-11-15). `names` is the list in its order,
 * `candidates` are {@link commanderCandidates}'s, and `identityOf` is a
 * card's colour identity where it's known. Two things say it:
 *
 * - **The colours.** Every card of a deck is inside its commander's colour
 *   identity (rule 903.5c), so a card whose identity doesn't hold the whole
 *   list's can't be the commander, alone or beside one of its partners
 *   (rule 702.124c: a pair's identity is both cards'). One candidate left is
 *   the commander. A card of unknown identity rules nothing out.
 * - **The order.** A list sorted by name with only its first card out of
 *   place has that card first because it leads, when it's a candidate the
 *   colours allow. Sorted by the names it's read as, or by `written`, the
 *   same list as its lines wrote them (`ParsedDecklist.writtenAs`): a list
 *   with a flavor name sorted where the site shows it is sorted too.
 *
 * Returns the commanders when the list says them, else the candidates still
 * worth asking about: those the colours allow, each with the partners that
 * still fit, or all of them when the colours leave fewer than two (a list
 * with cards outside every legend's identity says nothing by its colours).
 */
export function settleCommanders(
  names: readonly string[],
  candidates: readonly CommanderCandidate[],
  identityOf: (name: string) => readonly Color[] | undefined,
  written?: readonly string[],
): { readonly commanders: readonly string[] } | { readonly candidates: readonly CommanderCandidate[] } {
  const whole = new Set<Color>();
  for (const name of names) for (const c of identityOf(name) ?? []) whole.add(c);
  const holds = (...commanders: string[]): boolean => {
    const identity = new Set<Color>();
    for (const name of commanders) {
      const colors = identityOf(name);
      // Unknown: nothing says it doesn't.
      if (colors === undefined) return true;
      for (const c of colors) identity.add(c);
    }
    return [...whole].every((c) => identity.has(c));
  };
  /** A candidate the colours allow, with the partners they allow it. */
  const fitted = candidates.flatMap((c): (CommanderCandidate & { readonly alone: boolean })[] => {
    if (holds(c.name)) return [{ ...c, alone: true }];
    const partners = c.pairsWith.filter((p) => holds(c.name, p));
    return partners.length > 0 ? [{ ...c, pairsWith: partners, alone: false }] : [];
  });
  if (fitted.length === 0) return { candidates };
  const strip = ({ alone: _alone, ...c }: (typeof fitted)[number]): CommanderCandidate => c;

  /** `lead` and who stands beside it, when the list says that much: nobody
   * for a lead whose identity holds the list, unless the two are the list's
   * first two lines (as `guessCommanders` reads a pair); the one partner
   * that completes its colours otherwise. `null` when it's still a question. */
  const withPartner = (lead: (typeof fitted)[number]): readonly string[] | null => {
    if (!lead.alone) return lead.pairsWith.length === 1 ? [lead.name, lead.pairsWith[0]] : null;
    const top = names.slice(0, 2);
    const beside = top.includes(lead.name) ? lead.pairsWith.find((p) => top.includes(p)) : undefined;
    return beside === undefined ? [lead.name] : [lead.name, beside];
  };

  // The colours: one candidate left, or the two halves of one pair.
  if (fitted.length === 1) {
    const commanders = withPartner(fitted[0]);
    if (commanders !== null) return { commanders };
  }
  if (fitted.length === 2 && fitted.every((c) => !c.alone && c.pairsWith.length === 1)) {
    const [a, b] = fitted;
    if (a.pairsWith[0] === b.name && b.pairsWith[0] === a.name) return { commanders: [a.name, b.name] };
  }
  // The order: a flat list writes its commander first (EDHREC's, Archidekt's
  // plain text, a list typed by hand), so a first line the colours allow is
  // the commander — unless it sorts before the line after it, where it may be
  // first only by its name (by the names it was read as, or by those its
  // lines wrote: a site sorts a flavor name where it shows it, "Air Shoes"
  // among the A's). Widened 2026-12-09 from "the only card out of place in a
  // list otherwise sorted" (the user: obvious commanders were still asked
  // about): a list grouped by card type, the commander on top, was asked.
  const first = fitted.find((c) => c.name === names[0]);
  const commanders = first === undefined ? null : withPartner(first);
  if (commanders !== null && names.length >= 4) {
    // A pair at the top is set against the third line.
    const from = commanders.length === 2 && commanders[1] === names[1] ? 2 : 1;
    const orders = written === undefined ? [names] : [names, written];
    const inPlace = (order: readonly string[]): boolean => {
      const key = sortKeyOf(order.slice(from));
      return key(order[from - 1]) <= key(order[from]);
    };
    if (!orders.some(inPlace)) return { commanders };
  }
  // Fewer than two left and still no answer (one lead, several partners that
  // complete its colours): the question as it would have been asked.
  return { candidates: fitted.length > 1 ? fitted.map(strip) : candidates };
}

/** An `Attractions` section's lines as report rows: whether the pool has each
 * as an Attraction (rule 717.1), and the printing its collector number names,
 * when the card has that one — else its first, whose lights it then brings. */
export function attractionReports(
  lines: readonly AttractionLine[],
  registry: CardRegistry,
): readonly ImportedAttractionReport[] {
  return lines.map((line) => {
    const printings = registry.has(line.name) ? registry.get(line.name).attractionLights : undefined;
    const implemented = printings !== undefined && printings.length > 0;
    const named = line.collector?.toLowerCase();
    const printing = named === undefined ? undefined : printings?.find((p) => p.collector.toLowerCase() === named);
    return { name: line.name, count: line.count, implemented, collector: printing?.collector ?? null };
  });
}

/** What an import job reads besides the list: the pool, and the two
 * read-once files a stand-in is chosen with. */
export interface ImportDeps {
  readonly registry: CardRegistry;
  readonly tags: () => OracleTagIndex | null;
  readonly cardData: () => LocalCardData | null;
}

/** The deps over `registry`, reading the tag index and the Oracle snapshot
 * the first time a job needs them. */
export function importDeps(registry: CardRegistry): ImportDeps {
  return { registry, tags: loadOracleTagIndex, cardData: loadCardData };
}

/** The {@link SuggestRequest} an import job's text carries after its prefix
 * (`import-route.ts`'s `suggestJobText`); throws on any other shape. */
function suggestRequestOf(text: string): SuggestRequest {
  const parsed = JSON.parse(text.slice(SUGGEST_PREFIX.length)) as Partial<SuggestRequest> | null;
  const names = (value: unknown): value is readonly string[] =>
    Array.isArray(value) && value.every((v) => typeof v === "string");
  if (parsed === null || typeof parsed.card !== "string" || !names(parsed.cards) || !names(parsed.commanders)) {
    throw new Error("a suggestion request names a card, the deck's cards and its commanders");
  }
  return { card: parsed.card, cards: parsed.cards, commanders: parsed.commanders };
}

/** How many stand-ins one request is offered. */
const SUGGESTIONS_OFFERED = 6;

/**
 * Stand-ins for one implemented card of a deck being built — the import's
 * card replacer asked about a single card (the user, 2026-11-02): cards the
 * pool has that do much the same job, inside the deck's colour identity and
 * not already in it (singleton), best first. For a commander, only cards
 * that can be one.
 */
export function suggestReplacementsFor(request: SuggestRequest, deps: ImportDeps): ReplacementOption[] {
  const { registry } = deps;
  if (!registry.has(request.card)) throw new Error(`${request.card} isn't a card in the pool`);
  const def = registry.get(request.card);
  const forCommander = request.commanders.includes(request.card);
  // The deck's identity is its commanders': with the commander itself being
  // replaced, any identity will do.
  let identity: Set<Color> | null = !forCommander && request.commanders.length > 0 ? new Set() : null;
  for (const name of request.commanders) {
    if (identity === null) break;
    if (!registry.has(name)) {
      identity = null;
      break;
    }
    for (const c of colorIdentityOf(registry.get(name), registry)) identity.add(c);
  }
  // A commander that chooses its colour as the deck is built (rule 903.4b):
  // the one the deck's cards need.
  if (identity !== null) {
    const held = request.cards.filter((name) => registry.has(name)).map((name) => colorIdentityOf(registry.get(name), registry));
    for (const c of Object.values(settleCommanderColors(request.commanders, held, registry))) identity.add(c);
  }
  const tags = deps.tags();
  const ranked = suggestReplacements(
    {
      name: def.name,
      manaCost: def.manaCost,
      typeLine: localTypeLine(def),
      power: def.power === null ? null : String(def.power),
      toughness: def.toughness === null ? null : String(def.toughness),
      keywords: def.keywords,
    },
    {
      ...(identity !== null ? { identity } : {}),
      exclude: [...request.cards, ...request.commanders],
      forCommander,
      ...(tags !== null ? { tags } : {}),
      limit: SUGGESTIONS_OFFERED,
    },
  );
  return ranked.map(({ name, confidence, sharedTags }) => ({ name, confidence, sharedTags }));
}

/**
 * One `POST /import-deck`, as a job: parses `text`, then writes a
 * `{type:"progress", done: 0}` line, a progress line as `evaluateDecklist`
 * advances, and one `{type:"result", cards, format}` line, and ends. A list
 * that doesn't parse is `reject`ed before any line (a 400); a failure after
 * the first line can only be reported in-band, as `{type:"error"}`. Runs
 * wherever the registry is (`import-route.ts` is the HTTP side).
 */
export async function runImportJob(text: string, deps: ImportDeps, sink: ImportSink): Promise<void> {
  // A request for one card's stand-ins rides the same job (`suggestJobText`).
  if (text.startsWith(SUGGEST_PREFIX)) {
    try {
      const options = suggestReplacementsFor(suggestRequestOf(text), deps);
      sink.line({ type: "suggestions", options });
      sink.end();
    } catch (err) {
      sink.reject(err instanceof Error ? err.message : String(err));
    }
    return;
  }
  let streaming = false;
  try {
    // The player's answer to "which card is the commander?" rides ahead of
    // the list (`commandersJobText`): it reads as a `Commander` section would.
    const asked = chosenCommandersOf(text);
    const parsed = parseDecklistText(asked.text, deps.registry);
    const { entries, sideboard, attractions, stickerSheets } = parsed;
    const chosen = asked.commanders.filter((name) => entries.some((e) => e.name === name));
    const named = chosen.length > 0 ? chosen : parsed.commanders;
    streaming = true;
    const total = entries.length + sideboard.length;
    sink.line({ type: "progress", done: 0, total, name: null });
    // Who leads is settled first, and once: the stand-ins, the sideboard's
    // too, are chosen for the commander the report names.
    let checked = formatCheck(entries, deps.registry, named, chosen.length > 0 ? "section" : parsed.commanderSource);
    let evaluate = { commanders: checked.commanders, tags: deps.tags(), cardData: deps.cardData() };
    let cards = await evaluateDecklist(
      entries,
      deps.registry,
      (p) => sink.line({ type: "progress", ...p, total }),
      evaluate,
    );
    // A list that names no commander has its guessed: when more than one of
    // its cards could be it, the report says which, for the client to ask.
    // (`formatCheck` guesses when it trusts none of the list's own: there
    // were none, or a trailing line's card can't be a commander.)
    const guessed = !named.some((name) => checked.commanders.includes(name));
    let candidates = guessed
      ? commanderCandidates(cards, deps.registry, (name) => evaluate.cardData?.(name)?.keywords ?? [])
      : [];
    if (candidates.length > 1) {
      // Unless the list says which by its colours or its order
      // (`settleCommanders`). The cards the pool lacks were looked up by the
      // evaluation above, so asking again costs nothing.
      const looked = await lookupScryfallMany(
        entries.filter((e) => !deps.registry.has(e.name)).map((e) => e.name),
        undefined,
        evaluate.cardData,
      );
      const settled = settleCommanders(
        entries.map((e) => e.name),
        candidates,
        (name) =>
          deps.registry.has(name)
            ? [...colorIdentityOf(deps.registry.get(name), deps.registry)]
            : looked.get(name)?.colorIdentity,
        entries.map((e) => parsed.writtenAs.get(e.name) ?? e.name),
      );
      if ("commanders" in settled) {
        candidates = [];
        const said = settled.commanders;
        // Not the card the guess took: the list is read again as one that
        // names its commander, as it is after the player's answer, so the
        // stand-ins are chosen for the right colours.
        if (said.length !== checked.commanders.length || said.some((name) => !checked.commanders.includes(name))) {
          checked = formatCheck(entries, deps.registry, said, "section");
          evaluate = { ...evaluate, commanders: checked.commanders };
          cards = await evaluateDecklist(entries, deps.registry, undefined, evaluate);
        }
      } else {
        candidates = [...settled.candidates];
      }
    }
    // The sideboard's rows the same way, after the deck's (its stand-ins
    // chosen among themselves).
    const side =
      sideboard.length === 0
        ? []
        : await evaluateDecklist(
            sideboard,
            deps.registry,
            (p) => sink.line({ type: "progress", ...p, done: entries.length + p.done, total }),
            { ...evaluate, deck: entries },
          );
    const attractionRows = attractionReports(attractions, deps.registry);
    // The Attraction deck's own rules (717.2a) beside the 99's, over the
    // cards it will hold: only an Attraction the pool has is kept.
    const attractionProblems =
      attractions.length === 0
        ? []
        : attractionDeckProblems(
            attractionRows.flatMap((r) => (r.implemented ? Array.from({ length: r.count }, () => r.name) : [])),
            deps.registry,
          );
    // And its sticker sheets' (123.2a), over those that are sheets.
    const sheetRows = stickerSheets.map((name) => ({ name, known: stickerSheet(name) !== undefined }));
    const sheets = sheetRows.filter((r) => r.known).map((r) => r.name);
    const apart = [...attractionProblems, ...(sheets.length === 0 ? [] : stickerSheetProblems(sheets))];
    const format: DeckFormatReport = {
      ...checked,
      ...(apart.length === 0 ? {} : { legal: false, violations: [...checked.violations, ...apart] }),
      ...(candidates.length > 1 ? { commanderCandidates: candidates } : {}),
    };
    sink.line({
      type: "result",
      cards,
      format,
      ...(side.length > 0 ? { sideboard: side } : {}),
      ...(attractionRows.length > 0 ? { attractions: attractionRows } : {}),
      ...(sheetRows.length > 0 ? { stickerSheets: sheetRows } : {}),
    });
    sink.end();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!streaming) {
      sink.reject(message);
      return;
    }
    sink.line({ type: "error", error: message });
    sink.end();
  }
}
