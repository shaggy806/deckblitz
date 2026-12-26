/**
 * The `POST /import-deck` contract — a plain HTTP route, deliberately not
 * part of the room protocol in `room.ts`: importing a decklist is stateless
 * and has nothing to do with a room, a seat or a `Game`.
 *
 * The endpoint answers with **newline-delimited JSON, not one object**:
 * `progress` lines as the server resolves the list (cards the engine already
 * implements land at once, then one line per batched Scryfall lookup),
 * followed by exactly one terminal `result` or `error` line. That shape is
 * what lets the deck builder's import panel draw a live progress bar instead
 * of sitting silent for a second or two.
 */

import type { DeckValidationResult, ReplacementConfidence } from "engine";

/** The `(SET) collector-number` suffix a decklist line can carry, naming one
 * specific printing of a card. */
export interface PrintingRef {
  readonly set: string;
  readonly collectorNumber: string;
}

/** One suggested stand-in for a card the engine doesn't implement — see
 * `engine`'s `suggestReplacements`. */
export interface ReplacementOption {
  readonly name: string;
  /** How well it covers what the original does, judged on shared Scryfall
   * Tagger oracle tags (`"low"` when the original has none to go on). */
  readonly confidence: ReplacementConfidence;
  /** Oracle tags both cards carry, most telling first. */
  readonly sharedTags: readonly string[];
}

/** One card's row in the import report. The server builds these as
 * `CardReportEntry` (see `server/src/import-deck.ts`, where the name stays
 * because they're also the audit's own working type) and the deck builder
 * reads them back verbatim. */
export interface ImportedCardReport {
  readonly name: string;
  readonly count: number;
  /** The printing the pasted line named, when it named one. Resolved to
   * {@link ImportedCardReport.printingId} server-side. */
  readonly printing?: PrintingRef;
  /** Already has a matching `CardDefinition` in the engine's registry. */
  readonly implemented: boolean;
  /** Whether any characteristics data (local or Scryfall) was found to show. */
  readonly found: boolean;
  readonly manaCost: string | null;
  readonly typeLine: string;
  /** The stand-in the import uses for this card: `replacements[0]`, or
   * `null` when `implemented` (nothing to replace) or nothing is a sensible
   * match. */
  readonly suggestedReplacement: string | null;
  /** Up to three stand-ins, best first, chosen for *this* deck: inside its
   * commander's colour identity, never a card the list already has, and
   * never another card's first choice — so taking every first choice can't
   * break singleton. */
  readonly replacements: readonly ReplacementOption[];
  /** The Scryfall card id of the printing this line named, so an imported
   * deck keeps the art it was exported with. Only ever filled for an
   * `implemented` card — an unimplemented one is either dropped or stood in
   * for by a *different* card, whose art this printing says nothing about. */
  readonly printingId: string | null;
}

/** One of a list's sticker sheets (rule 123.2a), or a line of its Stickers
 * section that names none: not known, and left out. */
export interface ImportedStickerSheetReport {
  readonly name: string;
  readonly known: boolean;
}

/** One line of a list's Attractions section (rule 717.2): no stand-in is
 * looked for, since only an Attraction can take an Attraction's place. */
export interface ImportedAttractionReport {
  readonly name: string;
  readonly count: number;
  /** The pool has it, as an Attraction. A name the pool has that isn't one
   * is reported here too, not implemented: it can't be in the Attraction
   * deck. */
  readonly implemented: boolean;
  /** The collector number of the printing the line named ("200b"), when the
   * card has one by that number — whose lit numbers it brings (717.1).
   * `null` for the card's first printing. */
  readonly collector: string | null;
}

/** `engine`'s `DeckValidationResult` plus the commanders the import settled
 * on — one, or two for a Partner pair; named in a `Commander` section, read
 * off Moxfield's trailing block, or guessed — the `format` field of the
 * terminal `result` line. Empty when there's no commander at all. */
export type DeckFormatReport = DeckValidationResult & {
  readonly commanders: readonly string[];
  /**
   * Set when the list didn't say which card is its commander (no `Commander`
   * section, no trailing commander line — an alphabetical export) and more
   * than one of its cards could be: `commanders` is then only a guess, and
   * these are the cards to ask the player about, in list order. The answer
   * goes back as the request's `commanders`, and the import is run again
   * with it (the stand-ins are chosen for the commander's colours).
   */
  readonly commanderCandidates?: readonly CommanderCandidate[];
  /**
   * The commanders that choose their colour as the deck is built (rule
   * 903.4b — Clara Oswald, The Prismatic Piper) whose colour the list's cards
   * don't settle: any colour is legal, so the player is asked
   * (`ChosenColorPicker`). One the cards settle is in `commanderColors`.
   */
  readonly commanderColorOpen?: readonly string[];
};

/** A card of an imported list that could be its commander — see
 * {@link DeckFormatReport.commanderCandidates}. */
export interface CommanderCandidate {
  /** As the list's `cards` row names it. */
  readonly name: string;
  /** Whether the pool has it; one it lacks is read from its type line (a
   * legendary creature), and is played as its stand-in. */
  readonly implemented: boolean;
  readonly manaCost: string | null;
  readonly typeLine: string;
  /** The other candidates it can share the command zone with (Partner,
   * Friends forever, a Background — rule 702.124): a pair may be chosen. */
  readonly pairsWith: readonly string[];
}

/** One newline-delimited JSON line of a `POST /import-deck` response. */
export type ImportDeckLine =
  | {
      readonly type: "progress";
      readonly done: number;
      readonly total: number;
      /** The last card accounted for; `null` when nothing specific. */
      readonly name: string | null;
    }
  | {
      readonly type: "result";
      readonly cards: readonly ImportedCardReport[];
      readonly format: DeckFormatReport;
      /** The list's sideboard (rule 100.4), row by row like `cards`:
       * a `Sideboard` section's cards, or `SB:` lines. Absent when it had none. */
      readonly sideboard?: readonly ImportedCardReport[];
      /** The list's Attraction deck (rule 717.2): an `Attractions` section's
       * lines, one row each. Absent when it had none. */
      readonly attractions?: readonly ImportedAttractionReport[];
      /** The sticker sheets the list brings (rule 123.2a): its Stickers
       * section, and any sheet named elsewhere in it. Absent when none. */
      readonly stickerSheets?: readonly ImportedStickerSheetReport[];
    }
  | { readonly type: "error"; readonly error: string };
