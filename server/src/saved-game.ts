/**
 * A game saved by its player to play on another day: one text, the same in
 * the browser's own list and in a file they download (`docs/plans/
 * replicated-rooms.md`, "Saving a game to play on later").
 *
 * **It is a state, not a log**, so a newer build plays on from it. What it
 * needs over a reload's save (`SavedLocalRoom`) is to say which shape it has:
 * `format`. A change that old states can't be read under raises
 * `SAVE_FORMAT`, with a migration in `readSavedGame` or, failing that, the
 * plain word that the save is too old. The saves in `test/fixtures/saves/`
 * are loaded by `saved-game.test.ts`, so breaking them is noticed.
 */

import { jsonKeepingBlanks, parseKeepingBlanks, stateToJson } from "engine/local";
import type { GameState, PlayerId } from "engine/local";
import type { SavedTable, TableRecipe } from "protocol";
import type { SavedLocalRoom } from "./local-host.js";

/** The shape of the saves this build writes. */
export const SAVE_FORMAT = 1;

const KIND = "deck-blitz-save";

/** What a list of saves shows of one, without reading the game. */
export interface SavedGameSummary {
  /** The same for every save of one game: a later one replaces it. */
  readonly id: string;
  /** Milliseconds since 1970. */
  readonly savedAt: number;
  readonly turn: number;
  /** `TurnState.round`: what the client says how far a game has gone by. */
  readonly round: number | null;
  /** In turn order. */
  readonly players: readonly {
    readonly name: string;
    readonly bot: boolean;
    readonly commanders: readonly string[];
    readonly life: number;
    readonly lost: boolean;
  }[];
  /** Which of `players` saved it: the seat it opens at. */
  readonly me: number;
}

export interface SavedGameFile extends SavedGameSummary {
  readonly kind: typeof KIND;
  readonly format: number;
  /** The build that wrote it, for looking into one that won't load. */
  readonly build: string | null;
  readonly room: SavedLocalRoom;
}

/** A save that can't be played, and why, in words for its player. */
export class SavedGameError extends Error {}

const nameOf = (player: PlayerId): string => player.charAt(0).toUpperCase() + player.slice(1);

function summaryOf(room: SavedLocalRoom): Pick<SavedGameSummary, "turn" | "round" | "players" | "me"> {
  const state: GameState = room.state;
  const bots = new Map(room.bots.map((b) => [b.player, b.displayName]));
  const humans = new Map(room.humans.map((h) => [h.player, h.displayName]));
  const objects = Object.values(state.objects);
  return {
    turn: state.turn.number,
    round: state.turn.round ?? null,
    me: Math.max(0, state.turnOrder.indexOf(room.humans[0]?.player)),
    players: state.turnOrder.map((player) => ({
      name: humans.get(player) ?? bots.get(player) ?? nameOf(player),
      bot: !humans.has(player),
      commanders: objects.filter((o) => o.isCommander === true && o.owner === player).map((o) => o.cardName),
      life: state.players[player].life,
      lost: state.players[player].hasLost,
    })),
  };
}

/** `room` as a save. Neither the seat's token nor the game's record so far
 * goes with it: the first is the tab's, and a game loaded twice would add to
 * one record twice. */
export function writeSavedGame(
  room: SavedLocalRoom,
  about: { readonly id: string; readonly savedAt: number; readonly build: string | null },
): string {
  const file: SavedGameFile = {
    kind: KIND,
    format: SAVE_FORMAT,
    ...about,
    ...summaryOf(room),
    room: { ...room, record: null, humans: room.humans.map((human) => ({ ...human, clientToken: "" })) },
  };
  return jsonKeepingBlanks(file);
}

/**
 * A table's game as one device at it holds it (`TableCopy.settledState`), in
 * the shape a solo game is saved in: its people all in `humans`, the one
 * saving it first.
 */
export function roomOfTable(id: string, recipe: TableRecipe, state: GameState, me: PlayerId): SavedLocalRoom {
  const people = recipe.seats.filter((s) => !s.bot);
  const deckNames = Object.fromEntries(recipe.seats.flatMap((s) => (s.deck === undefined ? [] : [[s.player, s.deck]])));
  return {
    id,
    gameNumber: recipe.gameNumber,
    frameSeq: 0,
    state,
    recipe: { config: recipe.config, firstPlayer: recipe.firstPlayer, deckNames },
    botSpeed: recipe.botSpeed,
    firstPlayerChosen: recipe.firstPlayer !== "random",
    bots: recipe.seats.filter((s) => s.bot).map((s) => ({ player: s.player, displayName: s.name })),
    humans: [...people.filter((s) => s.player === me), ...people.filter((s) => s.player !== me)].map((s) => ({
      player: s.player,
      clientToken: "",
      displayName: s.name,
    })),
  };
}

/** A save with several people in it, as its waiting room is asked for
 * (`create-room`'s `saved`): `roomOfTable` undone. */
export function tableOfSave(file: SavedGameFile): SavedTable {
  const { room } = file;
  if (room.recipe === null) throw new SavedGameError("This saved game is damaged and can't be opened.");
  const { deckNames, firstPlayer, config } = room.recipe;
  const { registry: _registry, controllers: _controllers, ...plain } = config;
  const bots = new Map(room.bots.map((b) => [b.player, b.displayName]));
  const humans = new Map(room.humans.map((h) => [h.player, h.displayName]));
  return {
    recipe: {
      gameNumber: room.gameNumber,
      config: plain,
      firstPlayer,
      botSpeed: room.botSpeed,
      seats: config.decks.map(({ player }) => ({
        player,
        name: humans.get(player) ?? bots.get(player) ?? null,
        bot: !humans.has(player),
        ...(deckNames?.[player] !== undefined ? { deck: deckNames[player] } : {}),
      })),
      saveId: file.id,
    },
    state: stateToJson(room.state),
    turn: file.turn,
    round: room.state.turn.round ?? null,
    seat: room.humans[0].player,
  };
}

/** The save `text` holds, or a `SavedGameError` saying why it can't be read. */
export function readSavedGame(text: string): SavedGameFile {
  let file: Partial<SavedGameFile> | null;
  try {
    file = parseKeepingBlanks(text) as Partial<SavedGameFile> | null;
  } catch {
    file = null;
  }
  if (typeof file !== "object" || file === null || file.kind !== KIND || typeof file.format !== "number") {
    throw new SavedGameError("That file isn't a saved game.");
  }
  if (file.format > SAVE_FORMAT) {
    throw new SavedGameError("This game was saved by a newer version of the site. Reload the page and try again.");
  }
  const { room } = file;
  if (
    typeof file.id !== "string" ||
    typeof file.savedAt !== "number" ||
    !Array.isArray(file.players) ||
    typeof room !== "object" ||
    typeof room.state !== "object" ||
    !Array.isArray(room.humans) ||
    room.humans.length === 0 ||
    !Array.isArray(room.bots)
  ) {
    throw new SavedGameError("This saved game is damaged and can't be opened.");
  }
  return file as SavedGameFile;
}
