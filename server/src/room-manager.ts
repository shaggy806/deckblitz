/** Creates rooms with unique short codes and looks them up by code. */

import { Game } from "engine/local";
import { PendingRoom } from "./pending-room.js";
import type { PendingGameConfig } from "./pending-room.js";
import { Room } from "./room.js";
import type { GameRecipe, RoomOptions } from "./room.js";
import type { CaptureFactory } from "./capture.js";
import { cardRegistry } from "./card-registry.js";
import { BuilderSession } from "./builder.js";
import { TutorialSession } from "./tutorial-session.js";
import { lessonById } from "./tutorials/index.js";
import { HostRole } from "./host.js";
import type { SavedTable } from "protocol";
import { allocateRoomCode } from "./room-code.js";
import type { RoomKind } from "./room-host.js";

/** How long a waiting room nobody is connected to stays (`reapIdle`): long
 * enough for its host to reload or share the code and come back. */
export const ABANDONED_LOBBY_MS = 5 * 60 * 1000;

/**
 * Fresh random text for a game's `idSalt` (the engine's `GameConfig`): what
 * its cards' object ids are drawn from, so that an id in a hand says nothing
 * about which card of its owner's list it is. `getRandomValues`, not
 * `randomUUID`: a solo game's worker may run on a page that isn't a secure
 * context, where the second doesn't exist.
 */
export function freshIdSalt(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (word) => word.toString(16)).join("-");
}

export class RoomManager {
  private readonly rooms = new Map<string, Room | PendingRoom>();
  /** Scenario builder rooms (`builder.ts`), by code — each also in `rooms`,
   * under whichever `Room` it's serving right now. */
  private readonly builders = new Map<string, BuilderSession>();
  /** Tutorial rooms (`tutorial-session.ts`), by code — each also in `rooms`,
   * under whichever `Room` it's serving right now. */
  private readonly tutorials = new Map<string, TutorialSession>();
  /** What made each room, by code. */
  private readonly kinds = new Map<string, RoomKind>();
  private created = 0;
  /** Handed to every room this manager promotes — see `RoomOptions.capture`. */
  private readonly capture: CaptureFactory | undefined;
  /** Likewise `RoomOptions.pacing`: tests drive whole games through the
   * transport with `"immediate"`. */
  private readonly pacing: RoomOptions["pacing"];

  constructor(options: { readonly capture?: CaptureFactory; readonly pacing?: RoomOptions["pacing"] } = {}) {
    this.capture = options.capture;
    this.pacing = options.pacing;
  }

  /** Rooms created since the process started, including ones long since
   * reaped — the live count alone can't tell a quiet server from a restarted
   * one. Reported by the operator status endpoint. */
  get roomsCreated(): number {
    return this.created;
  }

  /** Every live room, promoted or not. For reporting only: callers must not
   * mutate what they get back. */
  all(): (Room | PendingRoom)[] {
    return [...this.rooms.values()];
  }

  /**
   * Called whenever any promoted room publishes a frame — the transport
   * layer sets this once (see `attachRoomServer`) and every `Room` this
   * manager builds is wired to it. A room paces its own bots against the
   * clients' animations, so pushes no longer line up one-to-one with
   * incoming messages and can't be left to the message handlers.
   */
  onRoomUpdate: (room: Room) => void = () => {};

  /** Called once a new code holds a room — after `createPending`,
   * `createBuilder`, `createTutorial` or `adopt` — with what made it. The
   * room service reports it on (`RoomEvent`). */
  onRoomAdded: (id: string, kind: RoomKind) => void = () => {};

  /** Called once a code's room is gone: reaped (`reapIdle`) or `remove`d. */
  onRoomRemoved: (id: string, kind: RoomKind) => void = () => {};

  /** What made the room under `id`, while there is one. */
  kindOf(id: string): RoomKind | undefined {
    return this.kinds.get(id);
  }

  /** The code for a new room of `kind`: `id` as given — a code the caller
   * allocated, as main does for a shard (`room-code.ts`) — or a fresh one.
   * The kind is recorded at once: a tutorial or builder publishes its first
   * frame from inside its constructor, before `added`. */
  private claimCode(id: string | undefined, kind: RoomKind): string {
    if (id !== undefined && (this.rooms.has(id) || this.kinds.has(id))) {
      throw new Error(`room code ${id} is already in use`);
    }
    const code = id ?? allocateRoomCode((c) => this.rooms.has(c) || this.kinds.has(c));
    this.kinds.set(code, kind);
    return code;
  }

  /** Builds the room for a code `claimCode` handed out, letting the code go
   * again if building it throws. */
  private build<T>(id: string, make: () => T): T {
    try {
      return make();
    } catch (err) {
      this.kinds.delete(id);
      this.rooms.delete(id);
      throw err;
    }
  }

  private added(id: string): void {
    this.onRoomAdded(id, this.kinds.get(id) ?? "adopted");
  }

  /** Creates a room with no `Game` yet — every seat's deck is unknown until
   * whoever claims it connects (see `PendingRoom`'s own comment). Call
   * `promote` once `get(id).isReady()` (a `PendingRoom` only) to actually
   * build the `Game` and turn it into a real `Room`. */
  createPending(
    players: number,
    config: PendingGameConfig,
    hostToken?: string,
    roomId?: string,
    saved?: SavedTable,
  ): PendingRoom {
    const id = this.claimCode(roomId, "lobby");
    const room = this.build(id, () => new PendingRoom(id, players, { idSalt: freshIdSalt(), ...config }, hostToken, saved));
    this.rooms.set(id, room);
    this.created += 1;
    this.added(id);
    return room;
  }

  /** Builds the real `Game`/`Room` for a ready `PendingRoom`, replaying its
   * already-connected seats' claims and bot fills onto the new `Room`, then
   * settles it to the first thing anyone has to answer and publishes that
   * opening frame. Replaces the map entry and returns the promoted `Room`. */
  promote(id: string): Room {
    const pending = this.rooms.get(id);
    if (!(pending instanceof PendingRoom)) {
      throw new Error(`room ${id} is not pending (already promoted, or doesn't exist)`);
    }
    if (!pending.isReady()) throw new Error(`room ${id} isn't ready to start yet`);

    const config = pending.toGameConfig();
    const game = Game.create({ ...config, registry: cardRegistry() });
    const room = new Room(id, game, {
      onUpdate: (r) => this.onRoomUpdate(r),
      host: pending.host,
      botSpeed: pending.botSpeed,
      firstPlayerChosen: pending.settings.firstPlayer !== "random",
      recipe: { config, firstPlayer: pending.settings.firstPlayer, deckNames: pending.deckNames() },
      dealt: config,
      ...this.sharedOptions(),
    });
    for (const claim of pending.claims()) {
      room.claimSeat(claim.player, claim.clientToken, claim.connection, claim.displayName ?? undefined);
    }
    // A player who readied up and then dropped keeps their seat, for their
    // token to reclaim, as in a rematch. Left unclaimed (before 2026-12-10)
    // it was anyone's: the first stranger with the link sat in it, with that
    // player's deck, and the player's own token was then refused.
    const away = pending.awayClaims();
    for (const claim of away) room.reserveSeat(claim.player, claim.clientToken, claim.displayName);
    this.rooms.set(id, room);
    // Bot seats go on last, and each one settles the room as it lands — by
    // which point every human claim is already bound, so the opening frame
    // (and any bot mulligan behind it) reaches everybody.
    for (const { player, displayName } of pending.botSeats()) {
      room.addBot(player, undefined, displayName ?? undefined);
    }
    // And, as in a rematch, a stand-in bot plays the dropped player's seat
    // until they reclaim it, or the game would wait on their opening hand.
    for (const claim of away) room.standInFor(claim.player);
    room.start();
    return room;
  }

  /**
   * Deals a new game into a room whose game is over, under the same code so
   * an invite link still works: the same seats and players, each deck as it
   * was, the same settings, a fresh shuffle and (unless the host picked who
   * goes first) a fresh highroll. Mulligans as ever.
   *
   * A new `Room` replaces the old one, as a scenario builder's rebuild does,
   * rather than the old one swapping its `Game`: everything a `Room` keeps
   * (seats' auto-passes and acks, the frame gate, the bots' own memory, the
   * capture log) belongs to one game, and starting over from the
   * constructor clears all of it at once, where resetting it field by field
   * would leave whatever the next field added behind. What was set in the room
   * and isn't one game's comes across by name (`Room.inheritFrom`). Frames
   * count on from the old room's, and `gameNumber` tells a client this is a
   * new game.
   *
   * Every human comes along: a connected one bound to the same seat, so they
   * land in the new game with no seat board in between; one who has dropped
   * keeps the seat for their token to reclaim on reconnect. A player who had
   * handed their seat to a bot plays it themselves again. Bots keep their
   * seats and names. Returns the new room.
   *
   * `restart` deals it mid-game, the game in progress thrown away: the
   * host's "Restart game". Without it, a game still going is refused.
   */
  rematch(id: string, options: { readonly restart?: boolean } = {}): Room {
    const old = this.rooms.get(id);
    if (!(old instanceof Room)) throw new Error(`room ${id} hasn't started a game yet`);
    if (old.recipe === null) throw new Error("this room can't deal a rematch");
    if (!old.game.state.result.over && options.restart !== true) throw new Error("the game isn't over yet");

    const recipe: GameRecipe = old.recipe;
    const players = recipe.config.decks.map((d) => d.player);
    const dealt = {
      ...recipe.config,
      seed: Math.floor(Math.random() * 0x100000000),
      idSalt: freshIdSalt(),
      startingPlayer:
        recipe.firstPlayer === "random" ? players[Math.floor(Math.random() * players.length)] : recipe.firstPlayer,
    };
    const game = Game.create({ ...dealt, registry: cardRegistry() });
    old.dispose();
    const room = new Room(id, game, {
      onUpdate: (r) => this.onRoomUpdate(r),
      host: old.host,
      firstPlayerChosen: old.firstPlayerChosen,
      recipe,
      dealt,
      gameNumber: old.gameNumber + 1,
      startSeq: old.frameSeq,
      ...this.sharedOptions(),
    });
    for (const claim of old.humanClaims()) {
      if (claim.connection !== null) {
        room.claimSeat(claim.player, claim.clientToken, claim.connection, claim.displayName ?? undefined);
      } else {
        room.reserveSeat(claim.player, claim.clientToken, claim.displayName);
      }
    }
    room.inheritFrom(old);
    this.rooms.set(id, room);
    // As in `promote`: bots last, once every human is bound.
    for (const { player, displayName } of old.botSeats()) {
      room.addBot(player, undefined, displayName ?? undefined);
    }
    // A player who had dropped: a stand-in bot plays their seat until they
    // reclaim it, or the game would wait on their opening hand.
    for (const claim of old.humanClaims()) {
      if (claim.connection === null) room.standInFor(claim.player);
    }
    room.start();
    return room;
  }

  /** The options every room this manager builds shares. */
  private sharedOptions(): Pick<RoomOptions, "capture" | "pacing"> {
    return {
      ...(this.capture !== undefined ? { capture: this.capture } : {}),
      ...(this.pacing !== undefined ? { pacing: this.pacing } : {}),
    };
  }

  get(roomId: string): Room | PendingRoom | undefined {
    return this.rooms.get(roomId);
  }

  /** Opens a scenario builder room on an empty board. A server started with
   * `--builder` only — the room service checks. `roomId` as `createPending`'s. */
  createBuilder(hostToken: string, roomId?: string): BuilderSession {
    const id = this.claimCode(roomId, "builder");
    const session = this.build(
      id,
      () =>
        new BuilderSession(id, new HostRole(hostToken), {
          install: (room) => this.rooms.set(id, room),
          onUpdate: (room) => this.onRoomUpdate(room),
          ...(this.capture !== undefined ? { capture: this.capture } : {}),
        }),
    );
    this.builders.set(id, session);
    this.created += 1;
    this.added(id);
    return session;
  }

  /** The scenario builder serving `roomId`, if it is one. */
  builder(roomId: string): BuilderSession | undefined {
    return this.builders.get(roomId);
  }

  /** Opens a tutorial room on lesson `lesson`'s first board — any server,
   * the public one included: a client names a lesson by id and nothing more,
   * and an id with no lesson is refused. `hostToken` binds the creator as
   * host, as `createPending`'s does, and `roomId` is as `createPending`'s. */
  createTutorial(lesson: unknown, hostToken?: string, roomId?: string): TutorialSession {
    const found = lessonById(lesson);
    const id = this.claimCode(roomId, "tutorial");
    const session = this.build(
      id,
      () =>
        new TutorialSession(id, found, new HostRole(hostToken ?? null), {
          install: (room) => this.rooms.set(id, room),
          onUpdate: (room) => this.onRoomUpdate(room),
          ...this.sharedOptions(),
        }),
    );
    this.tutorials.set(id, session);
    this.created += 1;
    this.added(id);
    return session;
  }

  /** The tutorial serving `roomId`, if it is one. */
  tutorial(roomId: string): TutorialSession | undefined {
    return this.tutorials.get(roomId);
  }

  /** Deletes rooms nobody is connected to that have been idle past
   * `maxIdleMs`, so an abandoned or never-joined room doesn't sit in memory
   * for the life of the process. A waiting room goes sooner, past
   * `lobbyIdleMs`: admission weighs an empty lobby as a full table of bots
   * (`admission.ts`'s `roomWeight`), so a few opened and left would refuse
   * every create on the box until the long threshold (2026-12-08: six empty
   * lobbies filled the live shard). A lobby's host who hasn't taken a seat
   * still counts as someone there. Returns how many were reaped. */
  reapIdle(maxIdleMs: number, lobbyIdleMs: number = Math.min(maxIdleMs, ABANDONED_LOBBY_MS)): number {
    let reaped = 0;
    for (const [id, room] of [...this.rooms]) {
      const lobby = room instanceof PendingRoom;
      const nobody = room.connectedSeats().length === 0 && (!lobby || room.unseatedHost() === null);
      if (nobody && room.idleMs() > (lobby ? lobbyIdleMs : maxIdleMs)) {
        this.remove(id);
        reaped += 1;
      }
    }
    return reaped;
  }

  /** Serves a `Room` built by hand (dev-rooms' boards) under its own code:
   * its frames go out through `onRoomUpdate` like any room's here. Refused
   * for a code already in use. */
  adopt(room: Room): void {
    this.claimCode(room.id, "adopted");
    room.onUpdate = (r) => this.onRoomUpdate(r);
    this.rooms.set(room.id, room);
    this.added(room.id);
  }

  /** Drops the room under `id`, whatever made it, disposing a game's timers.
   * Returns whether there was one. */
  remove(id: string): boolean {
    const room = this.rooms.get(id);
    if (room === undefined) return false;
    if (room instanceof Room) room.dispose();
    this.rooms.delete(id);
    this.builders.delete(id);
    this.tutorials.delete(id);
    const kind = this.kinds.get(id) ?? "adopted";
    this.kinds.delete(id);
    this.onRoomRemoved(id, kind);
    return true;
  }
}
