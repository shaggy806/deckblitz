/**
 * The scenario builder's board, as it travels between a developer's client
 * and a server started with `--builder` (never the public site).
 *
 * A scenario is plain data: who sits where, their life, whose turn, which
 * turn and which step it is, and every card placed, with the zone it's in and
 * how it lies.
 * The server builds a fresh `Game` from it on every edit — cards are placed
 * silently, so nothing triggers while the board is being built — and again
 * when play starts. See `docs/plans/scenario-builder.md`.
 */

import type { PlayerId } from "engine";

/** The zones a card can be placed in. A library's cards are listed top first.
 * `"sideboard"` isn't a zone: it's outside the game (rule 400.11a), where a
 * wish finds it — never for a player with a commander (903.5e), who can have
 * only a companion out there (702.139d). `"attractions"` and `"junkyard"`
 * aren't zones either: a player's Attraction deck (top first) and junkyard
 * (oldest first), both in the command zone (rules 717.2, 717.6a), where only
 * an Attraction goes — and an Attraction goes nowhere but those, the
 * battlefield and exile (717.6). */
export type ScenarioZone =
  | "battlefield"
  | "hand"
  | "graveyard"
  | "exile"
  | "library"
  | "command"
  | "sideboard"
  | "attractions"
  | "junkyard";

/** The steps a scenario can start in: every step with a priority window that
 * isn't inside a combat (a combat step needs attackers declared first). */
export type ScenarioStep = "upkeep" | "draw" | "precombat-main" | "begin-combat" | "postcombat-main" | "end";

export interface ScenarioCard {
  /** Stable within the scenario: what an edit names the card by, since the
   * game's object ids change with every rebuild. */
  readonly key: string;
  readonly name: string;
  readonly owner: PlayerId;
  readonly zone: ScenarioZone;
  /** A card in the sideboard with a companion ability: `"revealed"`, its owner's
   * companion already (rule 103.2b), or `"ask"`, offered to them as the board
   * starts, as a game's start would. A player has one of the first; the second
   * asks over every such card of theirs. Beside a commander, only these may be
   * in the "sideboard" (rule 702.139d). */
  readonly companion?: "revealed" | "ask";
  /** An Attraction only: the collector number of the printing it is, which
   * decides the numbers it lights (rule 717.1). Absent means its first. */
  readonly collector?: string;
  /** One of its owner's commanders (rule 903.3): put in the command zone by
   * the game itself, then moved to `zone`. At most two per player. */
  readonly commander?: boolean;
  /** Battlefield only. */
  readonly tapped?: boolean;
  /** Battlefield only: summoning sick (it came under its controller's
   * control this turn). Placed permanents aren't, unless this says so. */
  readonly sick?: boolean;
  /** Battlefield only: counters on it, by kind ("+1/+1", "loyalty", …). A
   * planeswalker without `loyalty` here enters with its printed loyalty. */
  readonly counters?: Readonly<Record<string, number>>;
  /** Battlefield only: the `key` of the permanent this Aura or Equipment is
   * attached to. */
  readonly attachedTo?: string;
  /** Exile only: the `key` of the permanent on the battlefield this card was
   * exiled with (rule 607.2a), so that permanent's abilities find it among
   * "the cards exiled with" it — Karn Liberated's −14. */
  readonly exiledWith?: string;
  /** Battlefield only, and only on a creature: damage marked on it this turn
   * (rule 120.3e), there until the cleanup step (514.2). Never lethal — a
   * board where it would be (704.5g) is refused, unless it's indestructible.
   * Absent means 0. */
  readonly damage?: number;
  /** A commander only: how many times its owner has cast it from the command
   * zone already, each adding {2} to its next cast from there (rule 903.8).
   * Absent means 0. */
  readonly casts?: number;
  /** A commander only: the combat damage it has dealt each player this game
   * (rule 903.10a — 21 from one commander loses the game). Absent means none. */
  readonly commanderDamage?: Readonly<Partial<Record<PlayerId, number>>>;
}

export interface ScenarioSeat {
  readonly player: PlayerId;
  readonly life: number;
  readonly poison?: number;
  /** Played by a bot once play starts. The developer's own seat never is. */
  readonly bot: boolean;
}

export interface ScenarioSpec {
  /** Two to four, in seating order: the turn order too, unless `reversed`. */
  readonly seats: readonly ScenarioSeat[];
  /** The game's turn order runs the other way round the table, the last seat
   * first (Aeon Engine, rule 101.4): the seating stays as `seats` lists it.
   * Absent means seating order. */
  readonly reversed?: true;
  readonly cards: readonly ScenarioCard[];
  /** Whose turn it is. */
  readonly active: PlayerId;
  readonly step: ScenarioStep;
  /** The game's turn number (1 or more; absent means 1). Past the first
   * turn nobody skips a draw (rule 103.8a only skips the starting player's
   * first), and the starting player is whoever's seat makes this turn the
   * active player's. */
  readonly turn?: number;
  /** Basic lands under each library's listed cards, so drawing doesn't lose
   * the game at once. */
  readonly libraryFill: number;
  /** Start before the first turn, at the opening hands: each seat is dealt its
   * `hand` cards, then the top of its `library` (then the fill) up to seven,
   * nothing is anywhere else, and the mulligans and opening-hand actions are
   * asked as a real game's start asks them (rules 103.5, 103.6). `active` is
   * the starting player; `step` and `turn` say nothing. */
  readonly openingHands?: true;
  /** Planechase (rule 901): the planar deck, its first card the plane the
   * table is on and the rest under it, top first. Absent: no Planechase. */
  readonly planes?: readonly string[];
  /** What the planar die shows if it's rolled before anything else random
   * happens, for a board about one face. Absent: chance. */
  readonly planarRoll?: "planeswalker" | "chaos" | "blank";
}

/** What a builder room adds to each `state` push. */
export interface BuilderInfo {
  /** Building: the board is the scenario, frozen — nobody acts. Playing: a
   * real game, started from `spec`. */
  readonly mode: "build" | "play";
  /** The scenario being built, or the one play started from. */
  readonly spec: ScenarioSpec;
  /** In build mode, which scenario card each game object is — for picking a
   * card on the board to edit. Empty while playing. */
  readonly objects: Readonly<Record<string, string>>;
}
