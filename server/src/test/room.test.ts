import { describe, expect, it, vi } from "vitest";
import { Game, autoSettle } from "engine";
import type { ObjectId } from "engine";
import type { PassSettings, ServerMessage } from "protocol";
import { buildScenario, defaultScenario } from "../builder.js";
import { Room } from "../room.js";
import { HostRole } from "../host.js";
import { ALICE, BOB, DECKS } from "../decks.js";

/** `pacing: "immediate"` throughout this file: it runs bot seats straight
 * through inside `settle()`, the way a room did before bot moves were paced
 * against the clients' animations, so these tests stay synchronous. The
 * paced path has its own file (`room-pacing.test.ts`). */
function makeRoom(host?: HostRole): Room {
  const game = Game.create({
    seed: 1,
    decks: [
      { player: ALICE, cards: [...DECKS.alice] },
      { player: BOB, cards: [...DECKS.bob] },
    ],
  });
  autoSettle(game);
  return new Room("TEST1", game, { pacing: "immediate", host });
}

function namedCard(room: Room, ids: readonly ObjectId[], name: string): ObjectId {
  const id = ids.find((i) => room.game.state.objects[i].cardName === name);
  if (id === undefined) throw new Error(`no ${name} in hand`);
  return id;
}

/** All-Forest decks — nothing is ever castable, so a played land's window is
 * unambiguously mana-only rather than depending on which spells a shuffle
 * happens to deal into an opening hand. */
function makeSparseRoom(): Room {
  const forests = Array<string>(40).fill("Forest");
  const game = Game.create({
    seed: 1,
    shuffle: false,
    decks: [
      { player: ALICE, cards: forests },
      { player: BOB, cards: forests },
    ],
  });
  autoSettle(game);
  return new Room("SPARSE", game, { pacing: "immediate" });
}

function fakeConnection(): { received: ServerMessage[]; connection: { send: (m: ServerMessage) => void } } {
  const received: ServerMessage[] = [];
  return { received, connection: { send: (m) => received.push(m) } };
}

/** Sends `connection`'s seat pass settings with mana-only windows skipped or
 * not, and nothing else passed. */
function skipManaStops(room: Room, connection: { send: (m: ServerMessage) => void }, on: boolean): void {
  room.setPassSettings(connection, {
    passToMain: false,
    passThroughCombat: false,
    skipManaOnly: on,
    stops: { mine: [], theirs: [] },
  });
}

describe("Room", () => {
  it("starts with both seats unclaimed and offline", () => {
    const room = makeRoom();
    expect(room.seatStatuses()).toEqual([
      { player: ALICE, claimed: false, online: false, displayName: null, isBot: false, deck: null, ready: true, isHost: false, deckProblem: null },
      { player: BOB, claimed: false, online: false, displayName: null, isBot: false, deck: null, ready: true, isHost: false, deckProblem: null },
    ]);
  });

  it("claims a seat and reports it as claimed and online", () => {
    const room = makeRoom();
    const { connection } = fakeConnection();
    room.claimSeat(ALICE, "token-a", connection);
    expect(room.seatStatuses()).toEqual([
      { player: ALICE, claimed: true, online: true, displayName: null, isBot: false, deck: null, ready: true, isHost: true, deckProblem: null },
      { player: BOB, claimed: false, online: false, displayName: null, isBot: false, deck: null, ready: true, isHost: false, deckProblem: null },
    ]);
    expect(room.seatOf(connection)).toBe(ALICE);
  });

  it("claims a seat with a chosen display name", () => {
    const room = makeRoom();
    const { connection } = fakeConnection();
    room.claimSeat(ALICE, "token-a", connection, "Toby");
    expect(room.seatStatuses()[0]).toEqual({
      player: ALICE,
      claimed: true,
      online: true,
      displayName: "Toby",
      isBot: false,
      deck: null,
      ready: true,
      // Nobody created this room with a host token, so the role falls to
      // the first connected human seat (see `HostRole`).
      isHost: true,
      deckProblem: null,
    });
  });

  it("trims whitespace and drops an empty name, keeping the seat unnamed", () => {
    const room = makeRoom();
    const { connection } = fakeConnection();
    room.claimSeat(ALICE, "token-a", connection, "   ");
    expect(room.seatStatuses()[0].displayName).toBeNull();
  });

  it("truncates an overly long display name", () => {
    const room = makeRoom();
    const { connection } = fakeConnection();
    room.claimSeat(ALICE, "token-a", connection, "a".repeat(50));
    expect(room.seatStatuses()[0].displayName).toHaveLength(20);
  });

  it("keeps an existing name across a reconnect that doesn't specify one", () => {
    const room = makeRoom();
    const { connection: first } = fakeConnection();
    room.claimSeat(ALICE, "token-a", first, "Toby");
    room.disconnect(first);

    const { connection: second } = fakeConnection();
    room.claimSeat(ALICE, "token-a", second);

    expect(room.seatStatuses()[0].displayName).toBe("Toby");
  });

  it("lets a reconnect change the name to a new one", () => {
    const room = makeRoom();
    const { connection: first } = fakeConnection();
    room.claimSeat(ALICE, "token-a", first, "Toby");
    room.disconnect(first);

    const { connection: second } = fakeConnection();
    room.claimSeat(ALICE, "token-a", second, "Robert");

    expect(room.seatStatuses()[0].displayName).toBe("Robert");
  });

  it("rejects claiming a seat already held by a different token", () => {
    const room = makeRoom();
    const { connection: first } = fakeConnection();
    const { connection: second } = fakeConnection();
    room.claimSeat(ALICE, "token-a", first);
    expect(() => room.claimSeat(ALICE, "token-b", second)).toThrow(/already claimed/);
  });

  it("lets the same token reclaim its seat (e.g. a page refresh)", () => {
    const room = makeRoom();
    const { connection: first } = fakeConnection();
    const { connection: second } = fakeConnection();
    room.claimSeat(ALICE, "token-a", first);
    expect(() => room.claimSeat(ALICE, "token-a", second)).not.toThrow();
    expect(room.seatOf(second)).toBe(ALICE);
  });

  it("rejects dispatching for a connection that hasn't claimed a seat", () => {
    const room = makeRoom();
    const { connection } = fakeConnection();
    expect(() =>
      room.dispatch(connection, { type: "pass-priority", player: ALICE }),
    ).toThrow(/claim a seat/);
  });

  it("rejects dispatching an action for a seat other than the one claimed", () => {
    const room = makeRoom();
    const { connection } = fakeConnection();
    room.claimSeat(ALICE, "token-a", connection);
    expect(() =>
      room.dispatch(connection, { type: "pass-priority", player: BOB }),
    ).toThrow(/cannot dispatch/);
  });

  it("accepts a legal dispatch from the claimed seat and settles the game", () => {
    const room = makeRoom();
    const { connection } = fakeConnection();
    const holder = room.game.state.priority.holder;
    expect(holder).not.toBeNull();
    room.claimSeat(holder!, "token", connection);
    expect(() =>
      room.dispatch(connection, { type: "pass-priority", player: holder! }),
    ).not.toThrow();
  });

  it("rejects requesting pass-turn for a connection that hasn't claimed a seat", () => {
    const room = makeRoom();
    const { connection } = fakeConnection();
    expect(() => room.requestPassTurn(connection)).toThrow(/claim a seat/);
  });

  it("never auto-passes a seat other than the one that asked", () => {
    const room = makeRoom();
    const { connection: aliceConn } = fakeConnection();
    const { connection: bobConn } = fakeConnection();
    room.claimSeat(ALICE, "alice-token", aliceConn);
    room.claimSeat(BOB, "bob-token", bobConn);

    // Whoever does NOT currently hold priority asks to fast-forward. Since
    // they aren't up right now, nothing should happen — regardless of
    // whether the actual holder's window is itself dead or has real options.
    const holder = room.game.state.priority.holder!;
    const waiting = holder === ALICE ? BOB : ALICE;
    const waitingConn = waiting === ALICE ? aliceConn : bobConn;
    const stepBefore = room.game.state.turn.step;

    room.requestPassTurn(waitingConn);

    expect(room.game.state.priority.holder).toBe(holder);
    expect(room.game.state.turn.step).toBe(stepBefore);
  });

  it("Pass turn carries a seat clean through its own end step into the opponent's turn", () => {
    // Sparse (all-Forest) decks: no shuffle-dependent castable turns up, so the
    // starting position is a plain "play a land or pass" window every time.
    const room = makeSparseRoom();
    const { connection: aliceConn } = fakeConnection();
    const { connection: bobConn } = fakeConnection();
    room.claimSeat(ALICE, "alice-token", aliceConn);
    room.claimSeat(BOB, "bob-token", bobConn);
    const startTurn = room.game.state.turn.number;
    const active = room.game.activePlayer;

    room.requestPassTurn(active === ALICE ? aliceConn : bobConn);

    // Must not get stuck at the active player's own end step (the old bug) —
    // it should carry all the way into the next turn.
    expect(room.game.state.turn.number).toBeGreaterThan(startTurn);
    expect(room.game.activePlayer).not.toBe(active);
  });

  it("rejects requesting auto-pass for a connection that hasn't claimed a seat", () => {
    const room = makeRoom();
    const { connection } = fakeConnection();
    expect(() => room.requestAutoPass(connection)).toThrow(/claim a seat/);
  });

  it("reports auto-pass as active once requested, and inactive once toggled off", () => {
    const room = makeRoom();
    const { connection } = fakeConnection();
    const active = room.game.activePlayer;
    room.claimSeat(active, "token", connection);

    expect(room.isAutoPassing(active)).toBe(false);
    room.requestAutoPass(connection);
    expect(room.isAutoPassing(active)).toBe(true);
    room.requestAutoPass(connection); // toggle off
    expect(room.isAutoPassing(active)).toBe(false);
  });

  it("auto-pass carries a seat through an opponent's entire turn, stopping at its own next turn", () => {
    // Sparse decks — see the pass-turn test above.
    const room = makeSparseRoom();
    const { connection: aliceConn } = fakeConnection();
    const { connection: bobConn } = fakeConnection();
    room.claimSeat(ALICE, "alice-token", aliceConn);
    room.claimSeat(BOB, "bob-token", bobConn);
    const startTurn = room.game.state.turn.number;
    const active = room.game.activePlayer;
    const waiting = active === ALICE ? BOB : ALICE;
    const waitingConn = waiting === ALICE ? aliceConn : bobConn;

    // The non-active seat auto-passes through the rest of this turn *and*
    // the whole of its own next turn's opponent phase — i.e. all the way
    // until it becomes `waiting`'s turn again.
    room.requestAutoPass(waitingConn);
    expect(room.isAutoPassing(waiting)).toBe(true);

    // Nothing should happen yet — it's not `waiting`'s turn, so there's
    // nothing for the flag to do until the active player's turn actually ends.
    expect(room.game.state.turn.number).toBe(startTurn);

    // The active player now also passes through their own turn manually
    // (a real seat wouldn't need to, since real windows still stop for them —
    // but with nothing else to do here, driving it via requestPassTurn
    // reaches the same place deterministically).
    room.requestPassTurn(active === ALICE ? aliceConn : bobConn);

    expect(room.game.activePlayer).toBe(waiting);
    expect(room.isAutoPassing(waiting)).toBe(false);
  });

  it("rejects setting mana-skip for a connection that hasn't claimed a seat", () => {
    const room = makeRoom();
    const { connection } = fakeConnection();
    expect(() => skipManaStops(room, connection, true)).toThrow(/claim a seat/);
  });

  it("sets mana-skip from the seat's pass settings: on unless turned off, off until a device says", () => {
    const room = makeRoom();
    const { connection } = fakeConnection();
    room.claimSeat(ALICE, "token", connection);

    // No device has sent its settings yet: nothing is passed for the seat.
    expect(room.isSkippingManaOnly(ALICE)).toBe(false);
    skipManaStops(room, connection, true);
    expect(room.isSkippingManaOnly(ALICE)).toBe(true);
    skipManaStops(room, connection, false);
    expect(room.isSkippingManaOnly(ALICE)).toBe(false);
    // A client older than the setting doesn't send it: on.
    room.setPassSettings(connection, { passToMain: false, passThroughCombat: false, stops: { mine: [], theirs: [] } });
    expect(room.isSkippingManaOnly(ALICE)).toBe(true);
  });

  it("leaves a mana-only window alone until the seat's settings skip it", () => {
    const room = makeSparseRoom();
    const { connection: aliceConn } = fakeConnection();
    const { connection: bobConn } = fakeConnection();
    room.claimSeat(ALICE, "alice-token", aliceConn);
    room.claimSeat(BOB, "bob-token", bobConn);

    const forest = namedCard(room, room.game.handOf(ALICE), "Forest");
    room.dispatch(aliceConn, { type: "play-land", player: ALICE, card: forest });

    // Nothing else to do this early — a genuine mana-only window — but by
    // default the room still leaves it for Alice to pass herself.
    expect(room.game.isDeadForMana(ALICE)).toBe(true);
    expect(room.game.state.priority.holder).toBe(ALICE);
    expect(room.game.state.turn.step).toBe("precombat-main");

    const startTurn = room.game.state.turn.number;
    skipManaStops(room, aliceConn, true);

    // Opting in carries her straight through it — and, since an all-Forest
    // board has no eligible attacker or blocker either, straight through the
    // rest of the turn's forced passes too — to the next real decision:
    // Bob's own land drop, next turn.
    expect(room.game.state.turn.number).toBeGreaterThan(startTurn);
    expect(room.game.activePlayer).toBe(BOB);
    expect(room.game.state.turn.step).toBe("precombat-main");
  });

  it("goes offline (but stays claimed) on disconnect", () => {
    const room = makeRoom();
    const { connection } = fakeConnection();
    room.claimSeat(ALICE, "token-a", connection);
    room.disconnect(connection);
    expect(room.seatOf(connection)).toBeNull();
    expect(room.seatStatuses()).toEqual([
      { player: ALICE, claimed: true, online: false, displayName: null, isBot: false, deck: null, ready: true, isHost: false, deckProblem: null },
      { player: BOB, claimed: false, online: false, displayName: null, isBot: false, deck: null, ready: true, isHost: false, deckProblem: null },
    ]);
  });

  it("lets the same token reclaim its seat after disconnecting, going back online", () => {
    const room = makeRoom();
    const { connection: first } = fakeConnection();
    room.claimSeat(ALICE, "token-a", first);
    room.disconnect(first);

    const { connection: second } = fakeConnection();
    room.claimSeat(ALICE, "token-a", second);

    expect(room.seatOf(second)).toBe(ALICE);
    expect(room.seatStatuses()).toEqual([
      { player: ALICE, claimed: true, online: true, displayName: null, isBot: false, deck: null, ready: true, isHost: true, deckProblem: null },
      { player: BOB, claimed: false, online: false, displayName: null, isBot: false, deck: null, ready: true, isHost: false, deckProblem: null },
    ]);
  });

  it("rejects a different token claiming a seat while its holder is merely offline", () => {
    const room = makeRoom();
    const { connection: first } = fakeConnection();
    room.claimSeat(ALICE, "token-a", first);
    room.disconnect(first);

    // A dropped connection must not hand the seat to a stranger — only the
    // same token can come back to it.
    const { connection: stranger } = fakeConnection();
    expect(() => room.claimSeat(ALICE, "token-b", stranger)).toThrow(/already claimed/);
  });

  // 2026-12-10: one connection in both seats was sent both views, and
  // `disconnect` let go of the first only, the other "online" from then on.
  it("a connection claiming a second seat is taken off its first, which stays held for its token", () => {
    const room = makeRoom();
    const { connection } = fakeConnection();
    room.claimSeat(ALICE, "token-a", connection);
    room.claimSeat(BOB, "token-b", connection);
    expect(room.seatOf(connection)).toBe(BOB);
    expect(room.connectedSeats().map((s) => s.seat)).toEqual([BOB]);
    expect(room.seatStatuses().map((s) => [s.claimed, s.online])).toEqual([
      [true, false],
      [true, true],
    ]);

    room.disconnect(connection);
    expect(room.connectedSeats()).toEqual([]);
    // The first seat is still its token's, as after any disconnect.
    const { connection: back } = fakeConnection();
    expect(() => room.claimSeat(ALICE, "token-c", back)).toThrow(/already claimed/);
    room.claimSeat(ALICE, "token-a", back);
    expect(room.seatOf(back)).toBe(ALICE);
  });

  // 2026-12-10 (the user's call): a player back on another device, where the
  // seat's token didn't come with them, could only watch.
  describe("taking over a seat nobody is connected to", () => {
    it("gives the seat to the new device's token, and tells the old device where its seat went", () => {
      const room = makeRoom();
      const { connection: phone } = fakeConnection();
      room.claimSeat(ALICE, "token-phone", phone, "Ann");
      room.disconnect(phone);

      const { connection: laptop } = fakeConnection();
      room.takeOverSeat(ALICE, "token-laptop", laptop);
      expect(room.seatOf(laptop)).toBe(ALICE);
      expect(room.seatOfToken("token-laptop")).toBe(ALICE);
      expect(room.seatOfToken("token-phone")).toBeNull();
      // The seat keeps its player's name: it is theirs, on another device.
      expect(room.seatStatuses()[0]).toMatchObject({ claimed: true, online: true, displayName: "Ann", isBot: false });

      // The phone, back with the token it had, is told so in words a player
      // can read; anyone else's token is refused as ever.
      const { connection: phoneAgain } = fakeConnection();
      expect(() => room.claimSeat(ALICE, "token-phone", phoneAgain)).toThrow(/played on another device/);
      expect(() => room.claimSeat(ALICE, "token-other", phoneAgain)).toThrow(/already claimed/);
      expect(room.seatOf(laptop)).toBe(ALICE);

      // And the laptop gone in its turn, the phone may take the seat back
      // the same way: its old token is its own again.
      room.disconnect(laptop);
      room.takeOverSeat(ALICE, "token-phone", phoneAgain);
      expect(room.seatOf(phoneAgain)).toBe(ALICE);
      room.disconnect(phoneAgain);
      const { connection: reload } = fakeConnection();
      room.claimSeat(ALICE, "token-phone", reload);
      expect(room.seatOf(reload)).toBe(ALICE);
      expect(() => room.claimSeat(ALICE, "token-laptop", laptop)).toThrow(/played on another device/);
    });

    // 2026-12-11: the creator's tab, put out of its seat and back to watch,
    // kept the role (its host token) and a rematch was its to deal.
    it("takes the creator's host role along to the device that took the seat", () => {
      const room = makeRoom(new HostRole("secret"));
      const { connection: phone } = fakeConnection();
      room.bindHost(phone, "secret");
      room.claimSeat(ALICE, "token-phone", phone, "Ann");
      const { connection: guest } = fakeConnection();
      room.claimSeat(BOB, "token-bob", guest, "Bob");
      expect(room.isHost(phone)).toBe(true);
      room.disconnect(phone);
      // Gone: the role falls to the one connected seat.
      expect(room.isHost(guest)).toBe(true);

      const { connection: laptop } = fakeConnection();
      room.takeOverSeat(ALICE, "token-laptop", laptop);
      expect(room.isHost(laptop)).toBe(true);
      expect(room.isHost(guest)).toBe(false);
      // The phone back with its host token watches, and isn't the host.
      const { connection: phoneAgain } = fakeConnection();
      room.bindHost(phoneAgain, "secret");
      expect(room.isHost(phoneAgain)).toBe(false);
      expect(room.isHost(laptop)).toBe(true);
      expect(room.seatStatuses().find((s) => s.player === ALICE)?.isHost).toBe(true);
      // The laptop gone too, the creator's own tab has it back.
      room.disconnect(laptop);
      expect(room.isHost(phoneAgain)).toBe(true);
    });

    it("refuses while the seat's player is connected, and a seat that was never a person's", () => {
      const room = makeRoom();
      const { connection: mine } = fakeConnection();
      room.claimSeat(ALICE, "token-a", mine);

      const { connection: other } = fakeConnection();
      expect(() => room.takeOverSeat(ALICE, "token-b", other)).toThrow(/connected again/);
      expect(room.seatOf(mine)).toBe(ALICE);
      expect(room.seatOfToken("token-a")).toBe(ALICE);
      // Nobody has sat in Bob's seat: there is no player to take it over
      // from (a plain claim takes an open seat), and a bot's seat is a bot's.
      expect(() => room.takeOverSeat(BOB, "token-b", other)).toThrow(/isn't a player's/);
      room.addBot(BOB);
      expect(() => room.takeOverSeat(BOB, "token-b", other)).toThrow(/isn't a player's/);
      expect(room.seatOf(other)).toBeNull();
    });

    it("refuses a token that holds another seat, and a second token from the connection in the seat", () => {
      const room = makeRoom();
      const { connection: mine } = fakeConnection();
      const { connection: gone } = fakeConnection();
      room.claimSeat(ALICE, "token-a", mine);
      room.claimSeat(BOB, "token-b", gone);
      room.disconnect(gone);

      // One token, one seat: Alice's can't hold Bob's as well.
      expect(() => room.takeOverSeat(BOB, "token-a", mine)).toThrow(/already holds a seat/);
      expect(room.seatOfToken("token-b")).toBe(BOB);
      expect(room.seatOf(mine)).toBe(ALICE);

      const { connection: laptop } = fakeConnection();
      room.takeOverSeat(BOB, "token-laptop", laptop);
      // Asked again before the first answer was in: nothing changes.
      room.takeOverSeat(BOB, "token-laptop", laptop);
      expect(room.seatOf(laptop)).toBe(BOB);
      // In the seat, it doesn't trade its token for another.
      expect(() => room.takeOverSeat(BOB, "token-new", laptop)).toThrow(/connected again/);
      expect(room.seatOfToken("token-laptop")).toBe(BOB);
      expect(room.seatOfToken("token-new")).toBeNull();
    });

    it("ends a stand-in bot's turn at the seat, as its own player coming back does", () => {
      const room = makeRoom();
      const { connection: alice } = fakeConnection();
      room.claimSeat(ALICE, "token-a", alice);
      // Bob was gone as the game was dealt: his seat held, a bot playing it.
      room.reserveSeat(BOB, "token-bob", "Bob");
      room.standInFor(BOB);
      expect(room.seatStatuses()[1]).toMatchObject({ claimed: true, online: false, isBot: true, displayName: "Bob" });

      const { connection: laptop } = fakeConnection();
      room.takeOverSeat(BOB, "token-laptop", laptop);
      expect(room.hasStandIn(BOB)).toBe(false);
      expect(room.seatStatuses()[1]).toMatchObject({ claimed: true, online: true, isBot: false, displayName: "Bob" });
    });

    it("leaves a seat its player handed to a bot with the bot, for whoever holds it now to take back", () => {
      const room = makeRoom();
      const { connection: phone } = fakeConnection();
      room.claimSeat(ALICE, "token-phone", phone);
      room.setBotTakeover(phone, true);
      room.disconnect(phone);
      expect(room.seatStatuses()[0]).toMatchObject({ claimed: true, online: false, isBot: true });

      const { connection: laptop } = fakeConnection();
      room.takeOverSeat(ALICE, "token-laptop", laptop);
      expect(room.seatStatuses()[0]).toMatchObject({ claimed: true, online: true, isBot: true });
      room.setBotTakeover(laptop, false);
      expect(room.seatStatuses()[0]).toMatchObject({ claimed: true, online: true, isBot: false });
    });

    it("moves a connection out of the seat it was in", () => {
      const room = makeRoom();
      const { connection: mine } = fakeConnection();
      const { connection: gone } = fakeConnection();
      room.claimSeat(ALICE, "token-a", mine);
      room.claimSeat(BOB, "token-b", gone);
      room.disconnect(gone);

      room.takeOverSeat(BOB, "token-c", mine);
      expect(room.seatOf(mine)).toBe(BOB);
      expect(room.connectedSeats().map((s) => s.seat)).toEqual([BOB]);
      // Alice's seat is still her token's, with nobody in it.
      expect(room.seatStatuses()[0]).toMatchObject({ claimed: true, online: false });
    });
  });

  // The seat board of a game under way (a page that opened the game's link
  // with no seat in it) draws every seat's deck as the waiting room did.
  describe("the decks on a started game's seats", () => {
    const PRINTING = "3d3f4e6a-1c5d-4f8b-9a2e-7b1c0d5e6f70";
    const forests = Array<string>(40).fill("Forest");
    const config = {
      seed: 1,
      decks: [
        {
          player: ALICE,
          cards: forests,
          commanders: ["Ureni of the Unwritten"],
          printings: { "Ureni of the Unwritten": PRINTING, Forest: PRINTING },
        },
        { player: BOB, cards: forests, commanders: ["Thrasios, Triton Hero", "Tymna the Weaver"] },
      ],
    };

    it("names each seat's deck: its commanders as the game was dealt them, in the printing the deck brought", () => {
      const room = new Room("DECKS", Game.create(config), {
        pacing: "immediate",
        recipe: { config, firstPlayer: "random", deckNames: { [ALICE]: "Dragons", [BOB]: "Thrasios & Tymna" } },
      });
      expect(room.seatStatuses().map((s) => s.deck)).toEqual([
        // Only the commander's printing: it is the one card the seat board draws.
        { name: "Dragons", commanders: [{ name: "Ureni of the Unwritten", printing: PRINTING }] },
        // A Partner pair is two, in the deck's order.
        {
          name: "Thrasios & Tymna",
          commanders: [
            { name: "Thrasios, Triton Hero", printing: null },
            { name: "Tymna the Weaver", printing: null },
          ],
        },
      ]);
    });

    it("still names a player's commanders once they have lost, and from a state put in the game's place", () => {
      const room = new Room("DECKS", Game.create(config), { pacing: "immediate" });
      room.start();
      const { connection } = fakeConnection();
      room.claimSeat(BOB, "token-b", connection);
      room.concede(connection);
      expect(room.game.state.players[BOB].hasLost).toBe(true);
      // Nobody told this room what the decks are called.
      expect(room.seatStatuses()[1].deck).toEqual({
        name: "Custom deck",
        commanders: [
          { name: "Thrasios, Triton Hero", printing: null },
          { name: "Tymna the Weaver", printing: null },
        ],
      });
      // A copy caught up from another device's state reads the same game.
      const copy = new Room("DECKS", Game.fromSnapshot(room.game.snapshot()), { pacing: "immediate" });
      expect(copy.seatStatuses().map((s) => s.deck)).toEqual(room.seatStatuses().map((s) => s.deck));
    });

    it("names a built board's commanders, leaves a seat with none blank, and reads the cards marked as one where the game kept no list", () => {
      const { game } = buildScenario({
        ...defaultScenario(),
        cards: [
          { key: "cmdr", name: "Chandra, Acolyte of Flame", owner: BOB, zone: "battlefield", commander: true },
          { key: "bears", name: "Grizzly Bears", owner: ALICE, zone: "battlefield" },
        ],
      });
      // Alice has neither a deck's name nor a commander.
      const built = [null, { name: "Custom deck", commanders: [{ name: "Chandra, Acolyte of Flame", printing: null }] }];
      const room = new Room("BUILT", game, { pacing: "immediate", frozen: true });
      expect(room.seatStatuses().map((s) => s.deck)).toEqual(built);
      // A state with no list of its own (`PlayerState.commanders`: a board
      // whose cards were marked by hand): the mark on the card says.
      const state = game.snapshot();
      delete state.players[BOB].commanders;
      const marked = new Room("MARKED", Game.fromSnapshot(state), { pacing: "immediate", frozen: true });
      expect(marked.seatStatuses().map((s) => s.deck)).toEqual(built);
    });

    it("names a deck with no commander by its name alone", () => {
      const plain = { seed: 1, decks: [{ player: ALICE, cards: forests }, { player: BOB, cards: forests }] };
      const room = new Room("PLAIN", Game.create(plain), {
        pacing: "immediate",
        recipe: { config: plain, firstPlayer: "random", deckNames: { [ALICE]: "Forty Forests" } },
      });
      expect(room.seatStatuses().map((s) => s.deck)).toEqual([{ name: "Forty Forests", commanders: [] }, null]);
    });
  });

  // A table's copy: everyone else's seat is played on their own device.
  describe("a copy's seats", () => {
    function makeCopy(seat: typeof ALICE | typeof BOB | null, online: (player: string) => boolean = () => true): Room {
      const game = Game.create({
        seed: 1,
        decks: [
          { player: ALICE, cards: [...DECKS.alice] },
          { player: BOB, cards: [...DECKS.bob] },
        ],
      });
      autoSettle(game);
      return new Room("COPY1", game, {
        pacing: "immediate",
        copy: { answersFor: () => false, sent: () => {}, online, seat: () => seat },
      });
    }

    it("lets a connection claim only the seat the table gave its device", () => {
      const copy = makeCopy(ALICE);
      const { connection } = fakeConnection();
      // A page back with the token of a seat since taken over elsewhere
      // would otherwise sit in its copy's seat, every move refused.
      expect(() => copy.claimSeat(BOB, "token-old", connection)).toThrow(/played on another device/);
      expect(copy.seatOf(connection)).toBeNull();
      copy.claimSeat(ALICE, "token-a", connection);
      expect(copy.seatOf(connection)).toBe(ALICE);

      const watching = makeCopy(null);
      expect(() => watching.claimSeat(ALICE, "token-old", connection)).toThrow(/played on another device/);
      expect(() => watching.claimSeat(BOB, "token-old", connection)).toThrow(/played on another device/);
    });

    it("says a seat a stand-in bot plays is a person's who is away, not a bot's own", () => {
      const copy = makeCopy(ALICE, (player) => player !== BOB);
      copy.standInFor(BOB);
      // Reported as a bot's own (`claimed: false`), the seat board had
      // nothing to tell it from a bot, and nobody could be offered it.
      expect(copy.seatStatuses()[1]).toMatchObject({ claimed: true, online: false, isBot: true });
      copy.dropStandIn(BOB);
      expect(copy.seatStatuses()[1]).toMatchObject({ claimed: true, online: false, isBot: false });
    });
  });

  it("answers a zone choice with only one answer for a human seat (Dark Confidant)", () => {
    const room = makeSparseRoom();
    const { connection: aliceConn } = fakeConnection();
    const { connection: bobConn } = fakeConnection();
    room.claimSeat(ALICE, "alice-token", aliceConn);
    room.claimSeat(BOB, "bob-token", bobConn);
    expect(room.game.activePlayer).toBe(ALICE);
    room.game.debugSpawn("Dark Confidant", BOB, "battlefield");
    const top = room.game.state.zones.perPlayer[BOB].library[0];

    // Alice passes her turn away; Bob's upkeep reveals his top card.
    for (let i = 0; i < 30 && room.game.activePlayer === ALICE; i += 1) {
      const holder = room.game.state.priority.holder;
      if (holder === null) break;
      room.dispatch(holder === ALICE ? aliceConn : bobConn, { type: "pass-priority", player: holder });
    }
    expect(room.game.activePlayer).toBe(BOB);
    // No one-card picker left open for Bob: the card went straight to his hand.
    expect(room.game.state.awaiting?.kind).not.toBe("choose-from-zone");
    expect(room.game.state.zones.perPlayer[BOB].hand).toContain(top);
  });

  describe("resolve all", () => {
    /** Several spells on the stack at once, in a room whose seats have real
     * choices.
     *
     * `makeRoom`, not `makeSparseRoom`: with all-Forest decks every window
     * is a forced pass, so the stack drains on its own and a test built on
     * it passes whether or not resolve-all does anything. That mistake was
     * made once here already. `debugSpawn` puts the spells straight on the
     * stack, the only way to get a deterministic depth.
     */
    function stackedRoom(depth: number): Room {
      const room = makeRoom();
      const active = room.game.activePlayer;
      // The seat needs a real instant-speed option, or every window while the
      // stack is up is a *forced* pass and the stack drains on its own —
      // making the test pass whether or not resolve-all does anything. (It
      // did exactly that on the first attempt.) With the stack non-empty a
      // land or a sorcery isn't castable, so a one-mana instant plus the
      // Forest to pay for it is the smallest thing that keeps the choice
      // real. Fog does nothing if it somehow resolves.
      room.game.debugSpawn("Forest", active, "battlefield");
      room.game.debugSpawn("Fog", active, "hand");
      for (let i = 0; i < depth; i += 1) {
        room.game.debugSpawn("Ambition's Cost", ALICE, "stack");
      }
      return room;
    }

    it("rejects a connection that hasn't claimed a seat", () => {
      const room = makeRoom();
      const { connection } = fakeConnection();
      expect(() => room.requestResolveAll(connection)).toThrow(/claim a seat/);
    });

    it("does nothing with an empty stack, rather than arming for the next one", () => {
      const room = makeRoom();
      const { connection } = fakeConnection();
      const active = room.game.activePlayer;
      room.claimSeat(active, "token", connection);
      expect(room.game.state.zones.shared.stack).toHaveLength(0);

      room.requestResolveAll(connection);
      // Arming here would have silently passed the next real window; the
      // seat should still be holding one.
      expect(room.game.state.priority.holder).not.toBeNull();
    });

    it("drains a whole stack from one request, where settling alone does not", () => {
      const room = stackedRoom(3);
      const { connection: aliceConn } = fakeConnection();
      const { connection: bobConn } = fakeConnection();
      room.claimSeat(ALICE, "alice-token", aliceConn);
      room.claimSeat(BOB, "bob-token", bobConn);
      const conn = room.game.activePlayer === ALICE ? aliceConn : bobConn;
      expect(room.game.state.zones.shared.stack).toHaveLength(3);

      // The control: a settle that isn't a resolve-all leaves the stack
      // alone, because these seats have real choices and don't auto-pass.
      skipManaStops(room, conn, true);
      expect(room.game.state.zones.shared.stack).toHaveLength(3);

      room.requestResolveAll(conn);
      expect(room.game.state.zones.shared.stack).toHaveLength(0);
    });

    it("is one-shot — it does not survive the stack it was armed for", () => {
      const room = stackedRoom(2);
      const { connection: aliceConn } = fakeConnection();
      const { connection: bobConn } = fakeConnection();
      room.claimSeat(ALICE, "alice-token", aliceConn);
      room.claimSeat(BOB, "bob-token", bobConn);
      const conn = room.game.activePlayer === ALICE ? aliceConn : bobConn;

      room.requestResolveAll(conn);
      expect(room.game.state.zones.shared.stack).toHaveLength(0);

      // A fresh stack, and a settle that is not a resolve-all: the flag
      // disarmed when the first stack emptied, so this one stays put.
      room.game.debugSpawn("Ambition's Cost", ALICE, "stack");
      skipManaStops(room, conn, true);
      expect(room.game.state.zones.shared.stack).toHaveLength(1);
    });

    /** Suture Priest watching Hordeling Outburst's three Goblins enter: three
     * identical "you may gain 1 life" triggers, in a room whose seat has a
     * real window (the Fog), with the Outburst on the stack. */
    function threeMays() {
      const room = makeRoom();
      const { connection: aliceConn } = fakeConnection();
      const { connection: bobConn } = fakeConnection();
      room.claimSeat(ALICE, "alice-token", aliceConn);
      room.claimSeat(BOB, "bob-token", bobConn);
      const active = room.game.activePlayer;
      const conn = active === ALICE ? aliceConn : bobConn;
      room.game.debugSpawn("Forest", active, "battlefield");
      room.game.debugSpawn("Fog", active, "hand");
      room.game.debugSpawn("Suture Priest", active, "battlefield");
      room.game.debugSpawn("Hordeling Outburst", active, "stack");
      const triggersLeft = () =>
        room.game.state.zones.shared.stack.reduce((n, id) => n + (room.game.state.objects[id].stackCount ?? 1), 0);
      return { room, active, conn, triggersLeft, life: () => room.game.state.players[active].life };
    }

    it('carries on once the question that stopped it is answered "to all"', () => {
      // The user's report (2026-11-16): Resolve stack, then "Yes to all" on
      // the first of the identical triggers, left the rest on the stack. The
      // question ended the one-shot, as any decision does, and the answer
      // that said "and the same for the rest" didn't bring it back.
      const { room, active, conn, triggersLeft, life } = threeMays();
      const before = life();
      room.requestResolveAll(conn);
      // Stopped at the first trigger's "you may", all three still there.
      expect(room.game.state.awaiting).toMatchObject({ kind: "choose-modes", player: active });
      expect(triggersLeft()).toBe(3);

      room.dispatch(conn, { type: "choose-modes", player: active, modes: [0], forAll: true });
      expect(triggersLeft()).toBe(0);
      expect(life()).toBe(before + 3);
    });

    it("stays stopped after an answer for the one trigger alone", () => {
      // A plain "Yes" answers this trigger only: the next asks its own
      // question, and until then the window is the seat's ("stops on anything
      // real", docs/plans/resolve-all-stack.md).
      const { room, active, conn, triggersLeft, life } = threeMays();
      const before = life();
      room.requestResolveAll(conn);
      room.dispatch(conn, { type: "choose-modes", player: active, modes: [0] });
      expect(triggersLeft()).toBe(2);
      expect(life()).toBe(before + 1);
      expect(room.game.state.awaiting).toBeNull();
    });

    it('is not started by a "to all" answer on its own', () => {
      // Reached by passing once, not by Resolve stack: the answer stands for
      // the identical triggers, and when each resolves is still the seat's.
      const { room, active, conn, triggersLeft, life } = threeMays();
      const before = life();
      for (let i = 0; i < 6 && room.game.state.awaiting === null; i += 1) {
        const holder = room.game.state.priority.holder;
        if (holder !== active) break;
        room.dispatch(conn, { type: "pass-priority", player: active });
      }
      expect(room.game.state.awaiting).toMatchObject({ kind: "choose-modes", player: active });
      room.dispatch(conn, { type: "choose-modes", player: active, modes: [0], forAll: true });
      expect(triggersLeft()).toBe(2);
      expect(life()).toBe(before + 1);
      // Each pass then resolves one without asking again.
      room.dispatch(conn, { type: "pass-priority", player: active });
      expect(triggersLeft()).toBe(1);
      expect(life()).toBe(before + 2);
      expect(room.game.state.awaiting).toBeNull();
    });
  });

  describe("auto-pass interruptions", () => {
    /**
     * A claimed all-Forest room, plus a Forest on the battlefield for
     * whichever seats are named — which is what makes a window *real*.
     *
     * Without one, every window in these decks is a forced pass and the game
     * fast-forwards itself whether or not auto-pass (or its interruption)
     * does anything: the same trap `docs/plans/resolve-all-stack.md` records
     * for resolve-all. A Forest on the battlefield offers "tap for mana",
     * which is a legal action the seat has to decline for itself.
     */
    function interruptibleRoom(...withMana: readonly ("alice" | "bob")[]) {
      const room = makeSparseRoom();
      const { connection: aliceConn } = fakeConnection();
      const { connection: bobConn } = fakeConnection();
      room.claimSeat(ALICE, "alice-token", aliceConn);
      room.claimSeat(BOB, "bob-token", bobConn);
      expect(room.game.activePlayer).toBe(ALICE);
      if (withMana.includes("alice")) room.game.debugSpawn("Forest", ALICE, "battlefield");
      if (withMana.includes("bob")) room.game.debugSpawn("Forest", BOB, "battlefield");
      return { room, aliceConn, bobConn };
    }

    /** Alice's own Mountain + a Lightning Bolt, so she can act into Bob's
     * auto-passing window the way an opponent actually would. */
    function giveAliceAnInstant(room: Room): ObjectId {
      room.game.debugSpawn("Mountain", ALICE, "battlefield");
      return room.game.debugSpawn("Lightning Bolt", ALICE, "hand");
    }

    /** That Bolt, cast at Bob: a spell that would affect him, though nothing
     * of his is an object it targets. */
    const boltBob = (bolt: ObjectId) =>
      ({ type: "cast-spell", player: ALICE, card: bolt, targets: [{ kind: "player", player: BOB }] }) as const;

    it("pauses a seat's auto-pass when an opponent casts a spell that would affect them", () => {
      const { room, aliceConn, bobConn } = interruptibleRoom("bob");
      const bolt = giveAliceAnInstant(room);

      room.requestAutoPass(bobConn);
      expect(room.isAutoPassing(BOB)).toBe(true);

      room.dispatch(aliceConn, boltBob(bolt));

      // Alice's own window after casting is a forced pass (a land needs an
      // empty stack, and her Mountain paid for the Bolt), so the settle carries
      // straight on to Bob — whose auto-pass should have stopped rather than
      // resolving the Bolt for him. Paused, not switched off: it's still armed.
      expect(room.game.state.zones.shared.stack).toHaveLength(1);
      expect(room.game.state.priority.holder).toBe(BOB);
      expect(room.isAutoPassing(BOB)).toBe(true);
      expect(room.isAutoPassPaused(BOB)).toBe(true);
    });

    it("resumes a paused auto-pass by itself once the stack is clear", () => {
      const { room, aliceConn, bobConn } = interruptibleRoom("bob");
      const bolt = giveAliceAnInstant(room);
      room.requestAutoPass(bobConn);
      room.dispatch(aliceConn, boltBob(bolt));
      const stepAtCast = room.game.state.turn.step;

      // Bob lets the Bolt resolve, and the window after it is Alice's.
      room.dispatch(bobConn, { type: "pass-priority", player: BOB });
      expect(room.game.state.zones.shared.stack).toHaveLength(0);
      expect(room.game.state.priority.holder).toBe(ALICE);
      expect(room.isAutoPassPaused(BOB)).toBe(true);

      // Alice passes too, and priority comes to Bob with the stack empty:
      // that window is the one the pause was waiting for, so auto-pass
      // resumes and passes it for him rather than stopping there.
      room.dispatch(aliceConn, { type: "pass-priority", player: ALICE });
      expect(room.isAutoPassPaused(BOB)).toBe(false);
      expect(room.isAutoPassing(BOB)).toBe(true);
      expect(room.game.state.priority.holder).toBe(ALICE);
      expect(room.game.state.turn.step).not.toBe(stepAtCast);
    });

    it("pauses for an opponent's trigger that would affect the seat, not one that wouldn't", () => {
      // Fleshbag Marauder: the creature spell touches nothing of Bob's, but
      // its "each player sacrifices a creature" on entering takes his Bears.
      // Elvish Visionary's draw on entering is Alice's alone.
      function enters(name: string) {
        const { room, aliceConn, bobConn } = interruptibleRoom("bob");
        room.game.debugSpawn("Grizzly Bears", BOB, "battlefield");
        room.game.debugSpawn("Swamp", ALICE, "battlefield");
        room.game.debugSpawn("Forest", ALICE, "battlefield");
        room.game.debugSpawn("Forest", ALICE, "battlefield");
        const card = room.game.debugSpawn(name, ALICE, "hand");
        room.requestAutoPass(bobConn);
        room.dispatch(aliceConn, { type: "cast-spell", player: ALICE, card });
        // Alice passes her own windows (the spell, then its trigger).
        for (let i = 0; i < 4; i += 1) {
          if (room.game.state.priority.holder !== ALICE || room.game.state.zones.shared.stack.length === 0) break;
          room.dispatch(aliceConn, { type: "pass-priority", player: ALICE });
        }
        return room;
      }
      const marauder = enters("Fleshbag Marauder");
      expect(marauder.game.state.zones.shared.stack).toHaveLength(1);
      expect(marauder.game.state.objects[marauder.game.state.zones.shared.stack[0]].kind).not.toBe("card");
      expect(marauder.game.state.priority.holder).toBe(BOB);
      expect(marauder.isAutoPassPaused(BOB)).toBe(true);

      const visionary = enters("Elvish Visionary");
      expect(visionary.game.state.zones.shared.stack).toHaveLength(0);
      expect(visionary.isAutoPassPaused(BOB)).toBe(false);
    });

    it("doesn't pause again for what the interrupting spell made you do", () => {
      // An edict: Bob is paused by the cast, lets it resolve, and sacrifices
      // his Bears to it. That sacrifice is "a permanent you own left the
      // battlefield" — but it happened inside the pause, as the answer to the
      // very spell he was stopped for, so it mustn't stop him a second time.
      const { room, aliceConn, bobConn } = interruptibleRoom("bob");
      // Two, so the sacrifice is a real choice: with one, the engine takes it
      // without asking, and the decision this is about never comes up.
      const bears = room.game.debugSpawn("Grizzly Bears", BOB, "battlefield");
      room.game.debugSpawn("Grizzly Bears", BOB, "battlefield");
      room.game.debugSpawn("Swamp", ALICE, "battlefield");
      room.game.debugSpawn("Forest", ALICE, "battlefield");
      const edict = room.game.debugSpawn("Diabolic Edict", ALICE, "hand");

      room.requestAutoPass(bobConn);
      room.dispatch(aliceConn, {
        type: "cast-spell",
        player: ALICE,
        card: edict,
        targets: [{ kind: "player", player: BOB }],
      });
      expect(room.isAutoPassPaused(BOB)).toBe(true);

      room.dispatch(bobConn, { type: "pass-priority", player: BOB });
      expect(room.game.state.awaiting?.kind).toBe("sacrifice");
      room.dispatch(bobConn, { type: "sacrifice", player: BOB, permanents: [bears] });
      expect(room.game.state.objects[bears].zone).toBe("graveyard");

      // Alice's window after it resolved; then Bob's, with the stack empty,
      // is where auto-pass resumes and passes for him.
      if (room.game.state.priority.holder === ALICE) {
        room.dispatch(aliceConn, { type: "pass-priority", player: ALICE });
      }
      expect(room.isAutoPassPaused(BOB)).toBe(false);
      expect(room.game.state.priority.holder).not.toBe(BOB);
    });

    it("still passes an interrupted window whose only legal action is passing", () => {
      // Bob has nothing on the battlefield, so his window against the Bolt is
      // a *forced* pass: there is nothing to respond with, and stopping him
      // there would be a dead click.
      const { room, aliceConn, bobConn } = interruptibleRoom();
      const bolt = giveAliceAnInstant(room);

      room.requestAutoPass(bobConn);
      room.dispatch(aliceConn, boltBob(bolt));

      expect(room.game.state.zones.shared.stack).toHaveLength(0);
      // The interruption didn't hold up a window that was going to pass
      // itself anyway, and it didn't cost Bob his auto-pass either.
      expect(room.isAutoPassing(BOB)).toBe(true);
    });

    it("still passes an interrupted mana-only window for a seat that skips those", () => {
      // The other early disjunct. This is the spell test above with one line
      // added — Bob has the same Forest, so his window is mana-only rather
      // than *forced* — and it comes out the other way round: opting into
      // skipping those windows is a standing preference an interruption
      // doesn't take back.
      const { room, aliceConn, bobConn } = interruptibleRoom("bob");
      const bolt = giveAliceAnInstant(room);

      skipManaStops(room, bobConn, true);
      room.requestAutoPass(bobConn);
      room.dispatch(aliceConn, boltBob(bolt));

      expect(room.game.state.zones.shared.stack).toHaveLength(0);
    });

    it("pauses for an untargeted spell that would hit the seat's board", () => {
      // Pyroclasm targets nothing, so no `object-targeted` stops it: only
      // reading what it would do to Bob's Bears does.
      const { room, aliceConn, bobConn } = interruptibleRoom("bob");
      room.game.debugSpawn("Grizzly Bears", BOB, "battlefield");
      room.game.debugSpawn("Mountain", ALICE, "battlefield");
      room.game.debugSpawn("Forest", ALICE, "battlefield");
      const pyroclasm = room.game.debugSpawn("Pyroclasm", ALICE, "hand");

      room.requestAutoPass(bobConn);
      room.dispatch(aliceConn, { type: "cast-spell", player: ALICE, card: pyroclasm });

      expect(room.game.state.zones.shared.stack).toHaveLength(1);
      expect(room.game.state.priority.holder).toBe(BOB);
      expect(room.isAutoPassPaused(BOB)).toBe(true);
    });

    it("passes by an opponent's spell that wouldn't affect the seat", () => {
      // The same window as the Pyroclasm above, Bob's Bears and all: a Fog
      // changes nothing of his, so his auto-pass carries on and resolves it.
      const { room, aliceConn, bobConn } = interruptibleRoom("bob");
      room.game.debugSpawn("Grizzly Bears", BOB, "battlefield");
      room.game.debugSpawn("Forest", ALICE, "battlefield");
      const fog = room.game.debugSpawn("Fog", ALICE, "hand");

      room.requestAutoPass(bobConn);
      room.dispatch(aliceConn, { type: "cast-spell", player: ALICE, card: fog });

      expect(room.game.state.zones.shared.stack).toHaveLength(0);
      expect(room.isAutoPassPaused(BOB)).toBe(false);
      expect(room.isAutoPassing(BOB)).toBe(true);
    });

    it("carries a seat through an opponent's turn when nothing real happens", () => {
      // The control for the two tests above: Bob's windows are real (he has a
      // Forest), so if the scan fired on ordinary turn traffic — steps going
      // by, a land being played, priority going round — he'd stop here.
      const { room, aliceConn, bobConn } = interruptibleRoom("bob");
      const startTurn = room.game.state.turn.number;

      room.requestAutoPass(bobConn);

      const forest = namedCard(room, room.game.handOf(ALICE), "Forest");
      room.dispatch(aliceConn, { type: "play-land", player: ALICE, card: forest });
      expect(room.isAutoPassing(BOB)).toBe(true);

      room.requestPassTurn(aliceConn);

      expect(room.game.state.turn.number).toBeGreaterThan(startTurn);
      expect(room.game.activePlayer).toBe(BOB);
    });

    it("pauses auto-pass for a seat attacked by a creature whose attack puts a trigger on the stack", () => {
      // A kept game (CHH2A, 2026-11-29): Zurgo Stormrender's mobilize trigger
      // was on the stack in the defender's first window after the attack,
      // and an auto-passing defender with no untapped creature was passed
      // straight through to damage.
      const { room, aliceConn, bobConn } = interruptibleRoom("bob");
      const zurgo = room.game.debugSpawn("Zurgo Stormrender", ALICE, "battlefield", { summoningSick: false });
      room.requestAutoPass(bobConn);
      const lifeBefore = room.game.state.players[BOB].life;
      for (let i = 0; i < 20 && room.game.state.awaiting === null; i += 1) {
        if (room.game.state.priority.holder !== ALICE) break;
        room.dispatch(aliceConn, { type: "pass-priority", player: ALICE });
      }
      expect(room.game.state.awaiting?.kind).toBe("attackers");
      room.dispatch(aliceConn, { type: "declare-attackers", player: ALICE, attackers: [{ attacker: zurgo, defender: BOB }] });
      // Alice passes with the mobilize trigger on the stack: Bob's window.
      for (let i = 0; i < 5 && room.game.state.priority.holder === ALICE; i += 1) {
        room.dispatch(aliceConn, { type: "pass-priority", player: ALICE });
      }
      expect(room.isAutoPassPaused(BOB)).toBe(true);
      expect(room.game.state.priority.holder).toBe(BOB);
      expect(room.game.state.players[BOB].life).toBe(lifeBefore);
    });

    it("pauses auto-pass for a seat that's being attacked and can't block", () => {
      // The case the `declare-blockers` decision doesn't already cover: a
      // defender with no eligible blocker is skipped and never asked, so
      // without this the attack would go straight through an auto-passing
      // seat's priority into damage.
      const { room, aliceConn, bobConn } = interruptibleRoom("bob");
      const bears = room.game.debugSpawn("Grizzly Bears", ALICE, "battlefield", {
        summoningSick: false,
      });

      room.requestAutoPass(bobConn);
      const lifeBefore = room.game.state.players[BOB].life;

      // Walk Alice to her declare-attackers decision. Bob auto-passes his own
      // windows along the way, which is the point — nothing so far is real.
      for (let i = 0; i < 20 && room.game.state.awaiting === null; i += 1) {
        if (room.game.state.priority.holder !== ALICE) break;
        room.dispatch(aliceConn, { type: "pass-priority", player: ALICE });
      }
      const awaiting = room.game.state.awaiting;
      if (awaiting === null || awaiting.kind !== "attackers") {
        throw new Error(`expected Alice's attackers decision, got ${awaiting?.kind ?? "none"}`);
      }
      expect(room.isAutoPassing(BOB)).toBe(true);

      room.dispatch(aliceConn, {
        type: "declare-attackers",
        player: ALICE,
        attackers: [{ attacker: bears, defender: BOB }],
      });

      // Bob has no creature, so he is never asked to declare blockers...
      expect(room.game.state.awaiting).toBeNull();
      // ...and the attack itself is what has to stop him, in the very window
      // it opened (still the declare-attackers step, not one window later)
      // and well before damage.
      expect(room.isAutoPassPaused(BOB)).toBe(true);
      expect(room.game.state.priority.holder).toBe(BOB);
      expect(room.game.state.turn.step).toBe("declare-attackers");
      expect(room.game.state.players[BOB].life).toBe(lifeBefore);

      // The room looks at this window again whenever anything settles it —
      // here Alice changing a setting. The stack is already empty, so only
      // "not the window it paused in" keeps that from resuming auto-pass and
      // passing the very window the attack earned.
      skipManaStops(room, aliceConn, true);
      expect(room.isAutoPassPaused(BOB)).toBe(true);
      expect(room.game.state.priority.holder).toBe(BOB);
      expect(room.game.state.turn.step).toBe("declare-attackers");

      // Once Bob has had that window and passed it, auto-pass picks back up
      // on its own: the stack never filled, so his next window with it empty
      // resumes it, and he's carried on through the damage.
      room.dispatch(bobConn, { type: "pass-priority", player: BOB });
      expect(room.isAutoPassPaused(BOB)).toBe(false);
      expect(room.isAutoPassing(BOB)).toBe(true);
      expect(room.game.state.players[BOB].life).toBe(lifeBefore - 2);
    });
  });

  describe("bot seats", () => {
    it("reports a bot seat as such, and never claimed/online", () => {
      const room = makeRoom();
      room.addBot(BOB);
      expect(room.seatStatuses()).toEqual([
        { player: ALICE, claimed: false, online: false, displayName: null, isBot: false, deck: null, ready: true, isHost: false, deckProblem: null },
        { player: BOB, claimed: false, online: false, displayName: null, isBot: true, deck: null, ready: true, isHost: false, deckProblem: null },
      ]);
    });

    it("rejects adding a bot to a seat a human already claimed", () => {
      const room = makeRoom();
      const { connection } = fakeConnection();
      room.claimSeat(ALICE, "token-a", connection);
      expect(() => room.addBot(ALICE)).toThrow(/already claimed/);
    });

    it("rejects changing a bot's deck once the game has started", () => {
      const room = makeRoom();
      room.addBot(BOB);
      expect(() => room.setBotDeck(BOB, { cards: ["Forest"] })).toThrow(/already started/);
    });

    it("rejects claiming a seat that's already bot-controlled", () => {
      const room = makeRoom();
      room.addBot(ALICE);
      const { connection } = fakeConnection();
      expect(() => room.claimSeat(ALICE, "token-a", connection)).toThrow(/played by a bot/);
    });

    it("decides with the game's full controller view: plays the land that casts Sol Ring", () => {
      // A bot used to be handed a view with only `legalActions`, so every
      // check that tries a move first (`legalActionsAfter`) saw nothing in a
      // real room: on turn one it played a Woodland Cemetery, tapped, over the
      // Swamp that casts Sol Ring (a capture, 2026-10-04).
      const game = Game.create({
        seed: 1,
        shuffle: false,
        decks: [
          { player: ALICE, cards: Array<string>(40).fill("Forest") },
          { player: BOB, cards: Array<string>(40).fill("Forest") },
        ],
      });
      game.advanceUntil((s) => s.priority.holder === ALICE && s.turn.step === "precombat-main");
      game.state.zones.perPlayer[ALICE].hand = [];
      for (const name of ["Woodland Cemetery", "Swamp", "Sol Ring"]) game.debugSpawn(name, ALICE, "hand");
      const room = new Room("VIEW1", game, { pacing: "immediate" });
      room.addBot(ALICE);
      const mine = room.game.state.zones.shared.battlefield
        .filter((id) => room.game.state.objects[id].controller === ALICE)
        .map((id) => room.game.state.objects[id].cardName);
      expect(mine).toContain("Swamp");
      expect(mine).toContain("Sol Ring");
    });

    it("rejects adding a second bot to an already-bot seat", () => {
      const room = makeRoom();
      room.addBot(ALICE);
      expect(() => room.addBot(ALICE)).toThrow(/already has a bot/);
    });

    it("answers its own parallel mulligan decision the moment it's added, leaving only the human", () => {
      const game = Game.create({
        seed: 1,
        mulligans: true,
        decks: [
          { player: ALICE, cards: [...DECKS.alice] },
          { player: BOB, cards: [...DECKS.bob] },
        ],
      });
      const room = new Room("MULL1", game, { pacing: "immediate" });
      const before = room.game.state.awaiting;
      if (before === null || before.kind !== "mulligan") throw new Error("expected mulligan");
      expect(Object.keys(before.hands).sort()).toEqual([ALICE, BOB].sort());

      room.addBot(BOB);

      const after = room.game.state.awaiting;
      if (after === null || after.kind !== "mulligan") throw new Error("expected mulligan");
      expect(Object.keys(after.hands)).toEqual([ALICE]);
    });

    it("a companion is asked of the starting seat first, a bot answering at once and a person's question waiting (rule 103.2b)", () => {
      const cards = Array<string>(60).fill("Murder");
      const companion = ["Keruga, the Macrosage"];
      const game = Game.create({
        seed: 1,
        startingPlayer: BOB,
        mulligans: true,
        decks: [
          { player: ALICE, cards, sideboard: companion },
          { player: BOB, cards, sideboard: companion },
        ],
      });
      const room = new Room("COMP1", game, { pacing: "immediate" });
      expect(room.game.state.awaiting).toMatchObject({ kind: "choose-from-zone", player: BOB });

      room.addBot(BOB);

      const companions = room.game.state.companions;
      expect(companions?.[BOB]).toBeDefined();
      const asked = room.game.state.awaiting;
      if (asked?.kind !== "choose-from-zone") throw new Error(`expected the reveal, got ${asked?.kind}`);
      expect(asked.player).toBe(ALICE);
      // Alice's answer starts the mulligans, the bot's answered at once.
      room.game.dispatch({ type: "choose-from-zone", player: ALICE, chosen: [] });
      expect(room.game.state.awaiting?.kind).toBe("mulligan");
      expect(room.game.state.companions?.[ALICE]).toBeUndefined();
    });

    it("plays its own turn without any dispatch on its behalf", () => {
      const room = makeSparseRoom();
      room.addBot(BOB);
      const { connection: aliceConn } = fakeConnection();
      room.claimSeat(ALICE, "alice-token", aliceConn);

      // All-Forest decks — nothing castable, so this only exercises land
      // drops and passes. Alice plays her land and passes for the turn;
      // settle() stops again almost immediately, at Bob's own upkeep — not
      // because of Bob (his dead window already auto-passed, with no
      // dispatch on his behalf), but because Alice still has a leftover
      // Forest of her own and, as a human, stops for that trivial mana-tap
      // decision every priority round. That's pre-existing, bot-unrelated
      // `Room.settle` behavior (see the mana-skip tests above) — simulate
      // her declining it, same as a real human clicking past it, and
      // confirm Bob's land lands on the battlefield on his own.
      expect(room.game.activePlayer).toBe(ALICE); // sparse decks never trigger a mulligan
      const forest = namedCard(room, room.game.handOf(ALICE), "Forest");
      room.dispatch(aliceConn, { type: "play-land", player: ALICE, card: forest });
      room.requestPassTurn(aliceConn);

      expect(room.game.activePlayer).toBe(BOB);
      expect(room.game.state.priority.holder).toBe(ALICE);
      expect(
        room.game.state.zones.shared.battlefield.some(
          (id) => room.game.state.objects[id].controller === BOB,
        ),
      ).toBe(false); // Bob hasn't reached his main phase yet

      for (
        let i = 0;
        i < 20 && room.game.state.zones.shared.battlefield.length < 2;
        i += 1
      ) {
        if (room.game.state.priority.holder !== ALICE) break;
        room.dispatch(aliceConn, { type: "pass-priority", player: ALICE });
      }

      const bobBattlefield = room.game.state.zones.shared.battlefield.filter(
        (id) => room.game.state.objects[id].controller === BOB,
      );
      expect(bobBattlefield).toHaveLength(1); // Bob's land, played by the bot alone
    });
  });
});

describe("Room: conceding and handing a seat to a bot", () => {
  it("a concession ends a two-player game for the other player", () => {
    const room = makeRoom();
    const a = fakeConnection();
    const b = fakeConnection();
    room.claimSeat(ALICE, "a", a.connection);
    room.claimSeat(BOB, "b", b.connection);
    room.concede(a.connection);
    expect(room.game.state.players[ALICE].lossReason).toBe("conceded");
    expect(room.game.state.result).toMatchObject({ over: true, winner: BOB });
  });

  it("a bot plays a handed-over seat, the player's own moves are refused, and they can take it back", () => {
    const room = makeRoom();
    const a = fakeConnection();
    const b = fakeConnection();
    room.claimSeat(ALICE, "a", a.connection);
    room.claimSeat(BOB, "b", b.connection);
    const turn = room.game.state.turn.number;

    room.setBotTakeover(a.connection, true);
    expect(room.isBotSeat(ALICE)).toBe(true);
    expect(room.seatStatuses()[0]).toMatchObject({ claimed: true, isBot: true });
    // The bot played Alice's part until the game waits on Bob.
    expect(
      room.game.state.turn.number > turn || room.game.state.priority.holder !== ALICE,
    ).toBe(true);
    expect(() => room.dispatch(a.connection, { type: "pass-priority", player: ALICE })).toThrow(/bot/);
    // A refresh still reconnects to the seat while the bot has it.
    const again = fakeConnection();
    room.claimSeat(ALICE, "a", again.connection);
    expect(() => room.claimSeat(ALICE, "someone-else", fakeConnection().connection)).toThrow();

    room.setBotTakeover(again.connection, false);
    expect(room.isBotSeat(ALICE)).toBe(false);
  });
});

describe("Room: passing preferences and stops", () => {
  // Mana-only windows held too: the tables below count on tapping for mana
  // being something to do.
  const NONE = {
    passToMain: false,
    passThroughCombat: false,
    skipManaOnly: false,
    stops: { mine: [], theirs: [] },
  } as const;

  /** A sparse room, both seats claimed, each with an untapped Forest — so
   * every window has something in it (tapping for mana) and isn't passed for
   * want of a choice. */
  const table = () => {
    const room = makeSparseRoom();
    const alice = fakeConnection().connection;
    const bob = fakeConnection().connection;
    room.claimSeat(ALICE, "a", alice);
    room.claimSeat(BOB, "b", bob);
    for (const p of [ALICE, BOB]) room.game.state.objects[room.game.debugSpawn("Forest", p)].tapped = false;
    const active = room.game.activePlayer;
    return {
      room,
      active,
      activeConn: active === ALICE ? alice : bob,
      other: active === ALICE ? BOB : ALICE,
      otherConn: active === ALICE ? bob : alice,
    };
  };
  const at = (room: Room) => ({
    holder: room.game.state.priority.holder,
    step: room.game.state.turn.step,
    active: room.game.activePlayer,
  });

  it("pass to main carries the player's own turn through upkeep and draw to their first main phase", () => {
    const { room, activeConn, other, otherConn } = table();
    room.setPassSettings(otherConn, { ...NONE, passToMain: true });
    room.requestAutoPass(otherConn);
    // Auto-pass rather than Pass turn, so the active player passes the
    // windows they get in the other player's upkeep and draw too.
    room.requestAutoPass(activeConn);
    expect(at(room)).toEqual({ holder: other, step: "precombat-main", active: other });
  });

  it("without it, the player stops in their own upkeep", () => {
    const { room, activeConn, other, otherConn } = table();
    room.requestAutoPass(otherConn);
    room.requestAutoPass(activeConn);
    expect(at(room)).toEqual({ holder: other, step: "upkeep", active: other });
  });

  it("pass through combat passes the combat windows", () => {
    const { room, active, activeConn, otherConn } = table();
    room.requestAutoPass(otherConn);
    expect(room.game.state.turn.step).toBe("precombat-main");
    room.dispatch(activeConn, { type: "pass-priority", player: active });
    expect(at(room)).toMatchObject({ holder: active, step: "begin-combat" });

    const second = table();
    second.room.requestAutoPass(second.otherConn);
    second.room.setPassSettings(second.activeConn, { ...NONE, passThroughCombat: true });
    second.room.dispatch(second.activeConn, { type: "pass-priority", player: second.active });
    expect(at(second.room)).toMatchObject({ holder: second.active, step: "postcombat-main" });
  });

  // A kept game (CHH2A, 2026-11-29): an attack paused the defender's
  // auto-pass, and "pass through combat" passed the window anyway, Ephemerate
  // in hand with the mana for it.
  describe("pass through combat, while being attacked", () => {
    const attacked = (withInstant: boolean) => {
      const t = table();
      t.room.setPassSettings(t.activeConn, { ...NONE });
      t.room.setPassSettings(t.otherConn, { ...NONE, skipManaOnly: true, passThroughCombat: true });
      if (withInstant) t.room.game.debugSpawn("Giant Growth", t.other, "hand");
      const bears = t.room.game.debugSpawn("Grizzly Bears", t.active, "battlefield", { summoningSick: false });
      // Whoever holds priority passes: with Giant Growth in hand the defender
      // holds their windows in the main phase too.
      for (let i = 0; i < 12 && t.room.game.state.awaiting?.kind !== "attackers"; i += 1) {
        const holder = t.room.game.state.priority.holder;
        t.room.dispatch(holder === t.active ? t.activeConn : t.otherConn, { type: "pass-priority", player: holder ?? t.active });
      }
      expect(t.room.game.state.awaiting?.kind).toBe("attackers");
      t.room.dispatch(t.activeConn, { type: "declare-attackers", player: t.active, attackers: [{ attacker: bears, defender: t.other }] });
      t.room.dispatch(t.activeConn, { type: "pass-priority", player: t.active });
      return t;
    };

    it("keeps the defender's window when they have an instant to cast", () => {
      const { room, active, other } = attacked(true);
      expect(at(room)).toEqual({ holder: other, step: "declare-attackers", active });
    });

    it("still passes it when tapping for mana is all they could do", () => {
      const { room, other } = attacked(false);
      expect(room.game.state.priority.holder).not.toBe(other);
      expect(room.game.state.turn.step).not.toBe("declare-attackers");
    });
  });

  it("a stop holds the first window of its step against Pass turn, then lets it go on", () => {
    const { room, active, activeConn, otherConn } = table();
    room.requestAutoPass(otherConn);
    room.setPassSettings(activeConn, { ...NONE, stops: { mine: ["end"], theirs: [] } });
    room.requestPassTurn(activeConn);
    expect(at(room)).toEqual({ holder: active, step: "end", active });
    // Passing there goes on as asked, rather than stopping again in the same step.
    room.dispatch(activeConn, { type: "pass-priority", player: active });
    expect(room.game.activePlayer).not.toBe(active);
  });

  it("a stop on the step Pass turn is pressed in doesn't hold it", () => {
    const { room, active, activeConn, otherConn } = table();
    room.requestAutoPass(otherConn);
    room.setPassSettings(activeConn, { ...NONE, stops: { mine: ["precombat-main"], theirs: [] } });
    expect(at(room)).toMatchObject({ holder: active, step: "precombat-main" });
    room.requestPassTurn(activeConn);
    expect(room.game.activePlayer).not.toBe(active);
  });

  it("stops are kept apart for your own turns and others'", () => {
    const { room, activeConn, other, otherConn } = table();
    // Only a stop for *their own* turns: Auto-pass carries them through this one.
    room.setPassSettings(otherConn, { ...NONE, stops: { mine: ["end"], theirs: [] } });
    room.requestAutoPass(otherConn);
    room.requestPassTurn(activeConn);
    expect(at(room)).toMatchObject({ holder: other, step: "upkeep", active: other });

    const second = table();
    second.room.setPassSettings(second.otherConn, { ...NONE, stops: { mine: [], theirs: ["end"] } });
    second.room.requestAutoPass(second.otherConn);
    second.room.requestPassTurn(second.activeConn);
    expect(at(second.room)).toMatchObject({ holder: second.other, step: "end", active: second.active });
  });

  describe("a permanent's ability as all there is to do (skipAbilityOnly)", () => {
    /** `table()`, with a Bountiful Landscape beside the other player's Forest:
     * a non-mana ability to activate in every window they get. */
    const landscapeTable = () => {
      const t = table();
      t.room.game.state.objects[t.room.game.debugSpawn("Bountiful Landscape", t.other)].tapped = false;
      return t;
    };
    const SKIP_MANA = { ...NONE, skipManaOnly: true } as const;

    it("passes the other players' steps and its own upkeep, and stops in its own main phase", () => {
      const { room, activeConn, other, otherConn } = landscapeTable();
      room.setPassSettings(otherConn, SKIP_MANA);
      room.setPassSettings(activeConn, SKIP_MANA);
      room.requestPassTurn(activeConn);
      // The active player passes their turn. The other player's Landscape no
      // longer stops any step of it, nor their own upkeep and draw; their
      // first main phase is theirs to play.
      expect(at(room)).toEqual({ holder: other, step: "precombat-main", active: other });
    });

    it("keeps the window with the setting off, as before", () => {
      const { room, active, activeConn, other, otherConn } = landscapeTable();
      room.setPassSettings(otherConn, { ...SKIP_MANA, skipAbilityOnly: false });
      room.requestPassTurn(activeConn);
      // The Landscape's ability is something to do: the first window the
      // other player gets, in the active player's turn, is held for them.
      expect(at(room)).toMatchObject({ holder: other, active });
    });

    it("a stop on the step keeps its window", () => {
      const { room, active, activeConn, other, otherConn } = landscapeTable();
      room.setPassSettings(otherConn, { ...SKIP_MANA, stops: { mine: [], theirs: ["end"] } });
      room.requestPassTurn(activeConn);
      expect(at(room)).toEqual({ holder: other, step: "end", active });
    });

    it("never passes a window with something on the stack", () => {
      const { room, activeConn, other, otherConn } = landscapeTable();
      room.setPassSettings(otherConn, SKIP_MANA);
      // The active player holds their own windows, to cast into.
      room.setPassSettings(activeConn, { ...NONE });
      const bolt = room.game.debugSpawn("Lightning Bolt", room.game.activePlayer, "hand");
      room.game.state.objects[room.game.debugSpawn("Mountain", room.game.activePlayer)].tapped = false;
      room.dispatch(activeConn, {
        type: "cast-spell",
        player: room.game.activePlayer,
        card: bolt,
        targets: [{ kind: "player", player: other }],
      });
      room.dispatch(activeConn, { type: "pass-priority", player: room.game.activePlayer });
      // The other player may answer with the Landscape's ability: asked.
      expect(room.game.state.priority.holder).toBe(other);
      expect(room.game.state.zones.shared.stack.length).toBe(1);
    });

    it("keeps the combat windows of a player who is being attacked", () => {
      const { room, active, activeConn, other, otherConn } = landscapeTable();
      room.setPassSettings(otherConn, SKIP_MANA);
      room.setPassSettings(activeConn, { ...NONE });
      const bears = room.game.debugSpawn("Grizzly Bears", active, "battlefield", { summoningSick: false });
      // The active player passes up to their attack, and attacks.
      for (let i = 0; i < 6 && room.game.state.awaiting?.kind !== "attackers"; i += 1) {
        room.dispatch(activeConn, { type: "pass-priority", player: active });
      }
      expect(room.game.state.awaiting?.kind).toBe("attackers");
      room.dispatch(activeConn, { type: "declare-attackers", player: active, attackers: [{ attacker: bears, defender: other }] });
      room.dispatch(activeConn, { type: "pass-priority", player: active });
      // No spell is on the stack, but the attack is aimed at them: the window
      // in the declare-attackers step is theirs, the Landscape's ability in it.
      expect(at(room)).toEqual({ holder: other, step: "declare-attackers", active });
    });
  });

  describe("a combat the holder could change, once blockers are declared", () => {
    // The user, 2026-12-19: their declare-blockers window was passed for them
    // with Agent Phil Coulson untapped ("{T}: Put a +1/+1 counter on each
    // other Hero you control"), and an unblocked Monica Rambeau dealt one
    // damage less than she could have.
    const SKIP_MANA = { ...NONE, skipManaOnly: true } as const;

    /** The active player attacks with Monica Rambeau, `others` beside her and
     * `hand` in hand, under `settings`; the other player skips their mana-only
     * windows. Left wherever the room first stops after the attack is
     * declared. */
    const attack = (settings: PassSettings, others: readonly string[], hand: readonly string[] = []) => {
      const t = table();
      const { room, active, activeConn, other, otherConn } = t;
      const hero = room.game.debugSpawn("Monica Rambeau", active, "battlefield", { summoningSick: false });
      const beside = others.map((name) => {
        const id = room.game.debugSpawn(name, active, "battlefield", { summoningSick: false });
        room.game.state.objects[id].tapped = false;
        return id;
      });
      for (const name of hand) room.game.debugSpawn(name, active, "hand");
      room.setPassSettings(otherConn, SKIP_MANA);
      room.setPassSettings(activeConn, settings);
      for (let i = 0; i < 8 && room.game.state.awaiting?.kind !== "attackers"; i += 1) {
        room.dispatch(activeConn, { type: "pass-priority", player: active });
      }
      expect(room.game.state.awaiting?.kind).toBe("attackers");
      room.dispatch(activeConn, { type: "declare-attackers", player: active, attackers: [{ attacker: hero, defender: other }] });
      return { ...t, hero, beside };
    };

    it("keeps the window for an ability that changes the damage, the settings as they come", () => {
      const { room, active } = attack(SKIP_MANA, ["Agent Phil Coulson"]);
      // An ability is all there is to do, which is passed everywhere else in
      // this combat: here it is one more damage.
      expect(at(room)).toEqual({ holder: active, step: "declare-blockers", active });
    });

    it("keeps it under pass through combat too", () => {
      const { room, active } = attack({ ...SKIP_MANA, passThroughCombat: true }, ["Agent Phil Coulson"]);
      expect(at(room)).toEqual({ holder: active, step: "declare-blockers", active });
    });

    it("keeps it for a mode of a modal spell, and for a Fog that says which damage it prevents", () => {
      // Boros Charm: "Target creature gains double strike until end of turn."
      // Its targets are its modes', so nothing about the spell itself gave it
      // away, and the window went by with the charm and its mana unused.
      for (const [card, lands] of [
        ["Boros Charm", ["Mountain", "Plains"]],
        ["Commencement of Festivities", ["Forest", "Forest"]],
      ] as const) {
        const { room, active } = attack({ ...SKIP_MANA, passThroughCombat: true }, lands, [card]);
        expect(at(room), card).toEqual({ holder: active, step: "declare-blockers", active });
      }
    });

    it("passes it where the ability is a land's search", () => {
      const { room, active } = attack(SKIP_MANA, ["Bountiful Landscape"]);
      // Nothing there bears on the combat: the next window kept is the
      // attacker's own second main phase.
      expect(at(room)).toEqual({ holder: active, step: "postcombat-main", active });
    });

    it("gives way to a Pass turn pressed there", () => {
      const { room, active, activeConn, other } = attack(SKIP_MANA, ["Agent Phil Coulson"]);
      expect(at(room)).toMatchObject({ holder: active, step: "declare-blockers" });
      room.requestPassTurn(activeConn);
      expect(room.game.activePlayer).toBe(other);
    });

    it("is kept again once something has been done in the step", () => {
      // Prodigal Sorcerer: "{T}: This creature deals 1 damage to any target."
      const { room, active, activeConn, hero, beside } = attack(SKIP_MANA, ["Agent Phil Coulson", "Prodigal Sorcerer"]);
      expect(at(room)).toMatchObject({ holder: active, step: "declare-blockers" });
      room.dispatch(activeConn, { type: "activate-ability", player: active, source: beside[0], abilityIndex: 0 });
      room.dispatch(activeConn, { type: "pass-priority", player: active });
      // Coulson's counter is on, and the Sorcerer is still up: asked again.
      expect(room.game.state.objects[hero].counters?.["+1/+1"]).toBe(1);
      expect(room.game.state.zones.shared.stack.length).toBe(0);
      expect(at(room)).toEqual({ holder: active, step: "declare-blockers", active });
    });

    // Each question asked of a window (is it only mana, only an ability,
    // could it change the combat?) listed all the holder could do afresh:
    // 22 ms a time on a board of 356 permanents, four or five times.
    it("lists what a window's holder may do once, for all that is asked of it", () => {
      const { room, active, activeConn, beside } = attack(SKIP_MANA, ["Agent Phil Coulson", "Prodigal Sorcerer"]);
      room.dispatch(activeConn, { type: "activate-ability", player: active, source: beside[0], abilityIndex: 0 });
      const lists = vi.spyOn(room.game, "offersFor");
      const windows = vi.spyOn(room as unknown as { autoAdvanceHumanSeat: () => boolean }, "autoAdvanceHumanSeat");
      room.dispatch(activeConn, { type: "pass-priority", player: active });
      expect(at(room)).toEqual({ holder: active, step: "declare-blockers", active });
      expect(windows.mock.calls.length).toBeGreaterThan(1);
      expect(lists.mock.calls.length).toBe(windows.mock.calls.length);
    });

    it("is kept for a player the attack isn't aimed at, who could change it", () => {
      // Three players: the bystander's Prodigal Sorcerer could shoot an
      // attacker. Their windows in this combat are passed as an ability's
      // are, but for the one with blockers declared.
      const CAROL = "carol" as typeof ALICE;
      const players = [ALICE, BOB, CAROL];
      const forests = Array<string>(40).fill("Forest");
      const game = Game.create({ seed: 1, shuffle: false, decks: players.map((player) => ({ player, cards: forests })) });
      autoSettle(game);
      const room = new Room("SPARSE3", game, { pacing: "immediate" });
      const conns = new Map(players.map((player) => [player, fakeConnection().connection] as const));
      for (const [player, connection] of conns) {
        room.claimSeat(player, player, connection);
        room.game.state.objects[room.game.debugSpawn("Forest", player)].tapped = false;
      }
      const active = room.game.activePlayer;
      const [defender, bystander] = players.filter((player) => player !== active);
      const bears = room.game.debugSpawn("Grizzly Bears", active, "battlefield", { summoningSick: false });
      const sorcerer = room.game.debugSpawn("Prodigal Sorcerer", bystander, "battlefield", { summoningSick: false });
      room.game.state.objects[sorcerer].tapped = false;
      for (const connection of conns.values()) room.setPassSettings(connection, SKIP_MANA);
      const activeConn = conns.get(active);
      if (activeConn === undefined) throw new Error("no connection for the active player");
      for (let i = 0; i < 8 && room.game.state.awaiting?.kind !== "attackers"; i += 1) {
        room.dispatch(activeConn, { type: "pass-priority", player: active });
      }
      expect(room.game.state.awaiting?.kind).toBe("attackers");
      room.dispatch(activeConn, { type: "declare-attackers", player: active, attackers: [{ attacker: bears, defender }] });
      expect(at(room)).toEqual({ holder: bystander, step: "declare-blockers", active });
    });
  });
});
