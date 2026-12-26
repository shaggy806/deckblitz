import { describe, expect, it } from "vitest";
import { PendingRoom } from "../pending-room.js";
import { Game, STICKER_SHEETS, STRONG_DECKS, createDefaultRegistry, planarDeckProblems, validateCommanderDeck } from "engine";
import { ALICE, BOB, SEATS } from "../decks.js";

function pendingRoom(players = 2): PendingRoom {
  return new PendingRoom("TEST1", players, { seed: 1 });
}

describe("PendingRoom", () => {
  it("starts with every seat unclaimed and not ready", () => {
    const room = pendingRoom();
    expect(room.seatStatuses()).toEqual([
      { player: ALICE, claimed: false, online: false, displayName: null, isBot: false, deck: null, ready: false, isHost: false, deckProblem: null },
      { player: BOB, claimed: false, online: false, displayName: null, isBot: false, deck: null, ready: false, isHost: false, deckProblem: null },
    ]);
    expect(room.isReady()).toBe(false);
    expect(room.allReady()).toBe(false);
  });

  it("claiming a seat without a deck falls back to its positional starter deck", () => {
    const room = pendingRoom();
    room.claimSeat(ALICE, "alice-token", { send: () => {} });
    room.claimSeat(BOB, "bob-token", { send: () => {} });
    expect(room.isReady()).toBe(true);
    const config = room.toGameConfig();
    expect(config.decks.find((d) => d.player === ALICE)?.cards).toEqual(SEATS[0].cards);
    expect(config.decks.find((d) => d.player === ALICE)?.commanders).toEqual(SEATS[0].commanders);
  });

  it("deals from the room's own seed until the host pastes one, and from it after", () => {
    const room = pendingRoom();
    room.claimSeat(ALICE, "alice-token", { send: () => {} });
    room.claimSeat(BOB, "bob-token", { send: () => {} });
    expect(room.settings.seed).toBeNull();
    expect(room.toGameConfig().seed).toBe(1);
    room.setSettings({ seed: 4294967295 });
    expect(room.toGameConfig().seed).toBe(4294967295);
    room.setSettings({ seed: 0 });
    expect(room.toGameConfig().seed).toBe(0);
    for (const seed of [-1, 4294967296, 2.5, "7" as unknown as number]) {
      expect(() => room.setSettings({ seed })).toThrow(/seed/);
    }
    expect(room.toGameConfig().seed).toBe(0);
    room.setSettings({ seed: null });
    expect(room.toGameConfig().seed).toBe(1);
  });

  it("deals a Planechase game a legal planar deck, the same each time it's asked (rule 901.15a)", () => {
    const room = pendingRoom();
    room.claimSeat(ALICE, "alice-token", { send: () => {} });
    room.claimSeat(BOB, "bob-token", { send: () => {} });
    expect(room.settings.planechase).toBe("off");
    expect(room.toGameConfig().planechase).toBeUndefined();
    for (const planechase of ["official", "all"] as const) {
      room.setSettings({ planechase });
      const deck = room.toGameConfig().planechase?.deck ?? [];
      expect(planarDeckProblems(deck, 2)).toEqual([]);
      expect(room.toGameConfig().planechase?.deck).toEqual(deck);
    }
    room.setSettings({ planechase: "off" });
    expect(room.toGameConfig().planechase).toBeUndefined();
  });

  it("claiming with a custom deck uses it instead of the positional default", () => {
    const room = pendingRoom();
    room.claimSeat(ALICE, "alice-token", { send: () => {} }, undefined, {
      cards: ["Forest", "Forest"],
      commanders: ["Ureni of the Unwritten"],
    });
    room.claimSeat(BOB, "bob-token", { send: () => {} });
    const config = room.toGameConfig();
    const aliceDeck = config.decks.find((d) => d.player === ALICE);
    expect(aliceDeck?.cards).toEqual(["Forest", "Forest"]);
    expect(aliceDeck?.commanders).toEqual(["Ureni of the Unwritten"]);
  });

  it("carries a Partner pair through to its DeckList and seat status", () => {
    const room = pendingRoom();
    room.claimSeat(ALICE, "alice-token", { send: () => {} }, undefined, {
      cards: ["Forest", "Island"],
      commanders: ["Thrasios, Triton Hero", "Tana, the Bloodsower"],
    });
    room.claimSeat(BOB, "bob-token", { send: () => {} });
    expect(room.toGameConfig().decks.find((d) => d.player === ALICE)?.commanders).toEqual([
      "Thrasios, Triton Hero",
      "Tana, the Bloodsower",
    ]);
    expect(room.seatStatuses().find((s) => s.player === ALICE)?.deck?.commanders).toEqual([
      { name: "Thrasios, Triton Hero", printing: null },
      { name: "Tana, the Bloodsower", printing: null },
    ]);
  });

  it("refuses a deck naming more than two commanders", () => {
    const room = pendingRoom();
    expect(() =>
      room.claimSeat(ALICE, "alice-token", { send: () => {} }, undefined, {
        cards: ["Forest"],
        commanders: ["Thrasios, Triton Hero", "Tana, the Bloodsower", "Kraum, Ludevic's Opus"],
      }),
    ).toThrow("at most two commanders");
    expect(room.seatStatuses()[0].claimed).toBe(false);
  });

  it("carries a sideboard through to its DeckList, and refuses one too big", () => {
    const room = pendingRoom();
    room.claimSeat(ALICE, "alice-token", { send: () => {} }, undefined, {
      cards: ["Forest"],
      sideboard: ["Burning Wish", "Demonic Tutor"],
    });
    room.claimSeat(BOB, "bob-token", { send: () => {} });
    expect(room.toGameConfig().decks.find((d) => d.player === ALICE)?.sideboard).toEqual([
      "Burning Wish",
      "Demonic Tutor",
    ]);

    const other = pendingRoom();
    const claim = (deck: Parameters<PendingRoom["claimSeat"]>[4]) => () =>
      other.claimSeat(ALICE, "alice-token", { send: () => {} }, undefined, deck);
    // Rule 100.4a: fifteen at most.
    expect(claim({ cards: ["Forest"], sideboard: Array<string>(16).fill("Forest") })).toThrow("at most 15");
    // Rule 903.5e: Commander games use no sideboards, so what a Commander deck
    // has listed there, known or not, stays out of the game (the engine's test
    // has it keep the companions, rule 702.139d).
    expect(
      claim({ cards: ["Forest"], commanders: ["Ureni of the Unwritten"], sideboard: ["Forest", "Not A Real Card"] }),
    ).not.toThrow();
    expect(claim({ cards: ["Forest"], sideboard: ["Not A Real Card"] })).toThrow("doesn't know");
    expect(claim({ cards: ["Forest"], sideboard: "Forest" as never })).toThrow("list of card names");
  });

  it("carries an Attraction deck through to its DeckList, a bot's seat excepted, and refuses a card it can't make", () => {
    const attractions = [{ name: "Balloon Stand", collector: "200b" }, "Bumper Cars", "Trash Bin"];
    const room = pendingRoom();
    room.claimSeat(ALICE, "alice-token", { send: () => {} }, undefined, { cards: ["Forest"], attractions });
    room.addBot(BOB, { cards: ["Forest"], attractions: ["Bumper Cars"] });
    const decks = room.toGameConfig().decks;
    expect(decks.find((d) => d.player === ALICE)?.attractions).toEqual(attractions);
    // Rule 717.2's deck is the player's: a bot plays without one.
    expect(decks.find((d) => d.player === BOB)?.attractions).toBeUndefined();

    const other = pendingRoom();
    const claim = (deck: Parameters<PendingRoom["claimSeat"]>[4]) => () =>
      other.claimSeat(ALICE, "alice-token", { send: () => {} }, undefined, deck);
    expect(claim({ cards: ["Forest"], attractions: ["Sol Ring"] })).toThrow("isn't an Attraction card");
    expect(claim({ cards: ["Forest"], attractions: ["Not A Real Card"] })).toThrow("doesn't know");
    expect(claim({ cards: ["Forest"], attractions: [{ name: "Balloon Stand", collector: "999" }] })).toThrow(
      "no printing 999",
    );
    expect(claim({ cards: ["Forest"], attractions: "Bumper Cars" as never })).toThrow("list of cards");
    expect(claim({ cards: ["Forest"], attractions: [7] as never })).toThrow("a name, or a name and a collector number");
  });

  it("deals three of the sticker sheets a deck brings, not of every sheet, and refuses one that isn't (rule 123.2a)", () => {
    const stickerSheets = STICKER_SHEETS.slice(5, 15).map((s) => s.name);
    const dealt = new Set<string>();
    for (let seed = 1; seed <= 12; seed += 1) {
      const room = pendingRoom();
      room.claimSeat(ALICE, "alice-token", { send: () => {} }, undefined, { cards: ["Forest", "_____ Goblin"], stickerSheets });
      room.addBot(BOB, { cards: ["Forest"], stickerSheets });
      const config = room.toGameConfig();
      expect(config.decks.find((d) => d.player === BOB)?.stickerSheets).toBeUndefined();
      const mine = Game.create({ ...config, seed }).state.players[ALICE].stickerSheets ?? [];
      expect(mine).toHaveLength(3);
      for (const sheet of mine) dealt.add(sheet);
    }
    expect([...dealt].filter((s) => !stickerSheets.includes(s))).toEqual([]);
    expect(dealt.size).toBeGreaterThan(5);

    const claim = (sheets: unknown) => () =>
      pendingRoom().claimSeat(ALICE, "t", { send: () => {} }, undefined, { cards: ["Forest"], stickerSheets: sheets as never });
    expect(claim(["Sol Ring"])).toThrow("not a sticker sheet: Sol Ring");
    expect(claim([stickerSheets[0], stickerSheets[0]])).toThrow("twice");
    expect(claim("Sol Ring")).toThrow("list of their names");
  });

  it("on, refuses an Attraction deck under ten cards or with a name twice (rule 717.2a)", () => {
    const ten = [
      "Balloon Stand",
      "Bounce Chamber",
      "Bumper Cars",
      "Clown Extruder",
      "Concession Stand",
      "Foam Weapons Kiosk",
      "Fortune Teller",
      "Hall of Mirrors",
      "Haunted House",
      "Information Booth",
    ];
    const starter = { cards: SEATS[0].cards, commanders: SEATS[0].commanders };
    const room = pendingRoom();
    room.setSettings({ commanderLegalOnly: true });
    const claim = (attractions: readonly string[]) => () =>
      room.claimSeat(ALICE, "alice-token", { send: () => {} }, undefined, { ...starter, attractions }, true);
    expect(claim(ten.slice(0, 9))).toThrow(/at least 10 cards/);
    expect(claim([...ten.slice(0, 9), "Balloon Stand"])).toThrow(/different name/);
    expect(claim(ten)).not.toThrow();
  });

  it("carries a deck's chosen printings through to its DeckList and seat status", () => {
    const id = "3d3f4e6a-1c5d-4f8b-9a2e-7b1c0d5e6f70";
    const room = pendingRoom();
    room.claimSeat(ALICE, "alice-token", { send: () => {} }, undefined, {
      cards: ["Forest", "Sol Ring"],
      commanders: ["Ureni of the Unwritten"],
      printings: { "Sol Ring": id, "Ureni of the Unwritten": id },
    });
    room.claimSeat(BOB, "bob-token", { send: () => {} });

    expect(room.toGameConfig().decks.find((d) => d.player === ALICE)?.printings).toEqual({
      "Sol Ring": id,
      "Ureni of the Unwritten": id,
    });
    // Only the commander's printing rides on the seat status — that's the
    // one card the seat board draws.
    expect(room.seatStatuses().find((s) => s.player === ALICE)?.deck?.commanders).toEqual([
      { name: "Ureni of the Unwritten", printing: id },
    ]);
    // Bob brought nothing, so he plays his seat's starter deck — and its
    // precon's printing for its commander.
    expect(room.seatStatuses().find((s) => s.player === BOB)?.deck?.commanders.map((c) => c.printing)).toEqual([
      SEATS[1].printings?.[SEATS[1].commanders![0]] ?? null,
    ]);
  });

  // A printing ends up as `VisibleObject.art` in every seat's view, which
  // the client turns into an <img src> — so anything but a Scryfall card id
  // would let one player point the whole table's card art at a host they
  // control. See `assertPrintingsAreSafe`.
  it("refuses a printing that isn't a bare Scryfall card id", () => {
    const room = pendingRoom();
    for (const bad of ["https://evil.example/pixel.png", "not-a-uuid", ""]) {
      expect(() =>
        room.claimSeat(ALICE, "alice-token", { send: () => {} }, undefined, {
          cards: ["Forest"],
          printings: { Forest: bad },
        }),
      ).toThrow("invalid printing");
    }
  });

  it("the same token reclaims a seat (e.g. a page refresh) without re-defaulting the deck", () => {
    const room = pendingRoom();
    const conn1 = { send: () => {} };
    room.claimSeat(ALICE, "alice-token", conn1, undefined, {
      cards: ["Island"],
      commanders: ["Ayara, First of Locthwain"],
    });
    const conn2 = { send: () => {} };
    room.claimSeat(ALICE, "alice-token", conn2); // reconnect, no deck resent
    expect(room.seatOf(conn1)).toBeNull(); // old connection displaced
    expect(room.seatOf(conn2)).toBe(ALICE);
    room.claimSeat(BOB, "bob-token", { send: () => {} });
    expect(room.toGameConfig().decks.find((d) => d.player === ALICE)?.cards).toEqual(["Island"]);
  });

  it("a different token can't steal an already-claimed seat", () => {
    const room = pendingRoom();
    room.claimSeat(ALICE, "alice-token", { send: () => {} });
    expect(() => room.claimSeat(ALICE, "someone-else", { send: () => {} })).toThrow(
      "already claimed",
    );
  });

  it("addSeat grows the table to four and no further", () => {
    const room = pendingRoom();
    expect(room.addSeat()).toBe(SEATS[2].id);
    expect(room.addSeat()).toBe(SEATS[3].id);
    expect(room.seatStatuses().map((s) => s.player)).toEqual(SEATS.map((s) => s.id));
    expect(() => room.addSeat()).toThrow("seats at most");
  });

  it("removeSeat shrinks the table to two and no further", () => {
    const room = pendingRoom(4);
    room.removeSeat(SEATS[3].id);
    room.removeSeat(SEATS[2].id);
    expect(room.seatStatuses().map((s) => s.player)).toEqual([ALICE, BOB]);
    expect(() => room.removeSeat(BOB)).toThrow("at least 2 seats");
  });

  it("removeSeat drops a bot's seat but never one a player is sitting in", () => {
    const room = pendingRoom(3);
    room.claimSeat(ALICE, "alice-token", { send: () => {} });
    room.addBot(SEATS[2].id);
    expect(() => room.removeSeat(ALICE)).toThrow("claimed by a player");
    room.removeSeat(SEATS[2].id);
    expect(room.seatStatuses().map((s) => s.player)).toEqual([ALICE, BOB]);
    expect(room.botSeats()).toEqual([]);
  });

  it("removeSeat frees the seat of a readied player who has gone, never one still connected (2026-12-11)", () => {
    const room = pendingRoom(3);
    const bob = { send: () => {} };
    room.claimSeat(ALICE, "alice-token", { send: () => {} });
    room.claimSeat(BOB, "bob-token", bob);
    room.setReady(bob, true);
    expect(() => room.removeSeat(BOB)).toThrow("claimed by a player");
    room.disconnect(bob);
    expect(room.seatStatuses().find((s) => s.player === BOB)).toMatchObject({ claimed: true, online: false });
    room.removeSeat(BOB);
    // Freed, not removed: the chair stays, open, for someone else.
    expect(room.seatStatuses().map((s) => s.player)).toEqual([ALICE, BOB, SEATS[2].id]);
    expect(room.seatStatuses().find((s) => s.player === BOB)).toMatchObject({ claimed: false, ready: false, deck: null });
    room.claimSeat(BOB, "carol-token", { send: () => {} });
    expect(room.seatStatuses().find((s) => s.player === BOB)?.claimed).toBe(true);
  });

  it("removeSeat at two seats takes a bot out and leaves its seat open", () => {
    const room = pendingRoom(2);
    room.claimSeat(ALICE, "alice-token", { send: () => {} });
    room.addBot(BOB);
    room.removeSeat(BOB);
    expect(room.seatStatuses().map((s) => s.player)).toEqual([ALICE, BOB]);
    const bob = room.seatStatuses().find((s) => s.player === BOB);
    expect(bob).toMatchObject({ claimed: false, isBot: false, deck: null, displayName: null });
    expect(room.botSeats()).toEqual([]);
    // Open again, so a bot can sit back down.
    room.addBot(BOB);
    expect(room.botSeats().map((s) => s.player)).toEqual([BOB]);
  });

  it("leave frees the leaver's seat for someone else, and drops their host role", () => {
    const room = new PendingRoom("TEST1", 2, { seed: 1 }, "host-token");
    const alice = { send: () => {} };
    const bob = { send: () => {} };
    room.bindHost(alice, "host-token");
    room.claimSeat(ALICE, "alice-token", alice, "Alice", undefined, true);
    room.claimSeat(BOB, "bob-token", bob);
    expect(room.isHost(bob)).toBe(false);

    room.leave(alice);
    const [freed] = room.seatStatuses();
    expect(freed).toMatchObject({ claimed: false, online: false, displayName: null, deck: null, ready: false });
    // With the creator gone, the role falls to whoever is still seated.
    expect(room.isHost(bob)).toBe(true);
    expect(() => room.claimSeat(ALICE, "carol-token", { send: () => {} })).not.toThrow();
  });

  it("a seat dropped and re-added leaves the table in printed seating order", () => {
    const room = pendingRoom(4);
    room.removeSeat(SEATS[2].id);
    room.addSeat();
    // Not [A, B, D, C] — turn order comes straight off this array, so the
    // order a table was assembled in must not leak into who plays when.
    expect(room.seatStatuses().map((s) => s.player)).toEqual(SEATS.map((s) => s.id));
    for (const seat of SEATS) room.addBot(seat.id);
    expect(room.toGameConfig().decks.map((d) => d.player)).toEqual(SEATS.map((s) => s.id));
  });

  it("addBot fills a seat with its positional starter deck and rejects a claimed seat", () => {
    const room = pendingRoom();
    room.addBot(BOB);
    const bobStatus = room.seatStatuses().find((s) => s.player === BOB);
    expect(bobStatus?.isBot).toBe(true);
    expect(bobStatus?.deck).toEqual({
      name: SEATS[1].name,
      commanders: [{ name: SEATS[1].commanders![0], printing: SEATS[1].printings?.[SEATS[1].commanders![0]] ?? null }],
    });
    expect(() => room.addBot(BOB)).toThrow("already has a bot");

    room.claimSeat(ALICE, "alice-token", { send: () => {} });
    expect(() => room.addBot(ALICE)).toThrow("already claimed");

    expect(room.isReady()).toBe(true);
    expect(room.botSeats()).toEqual([{ player: BOB, displayName: bobStatus?.displayName }]);
  });

  it("addBot keeps a name it's given (a lobby's game moved into a tab), trimmed and capped", () => {
    const room = pendingRoom();
    room.addBot(BOB, undefined, "  Grumble  ");
    expect(room.seatStatuses().find((s) => s.player === BOB)?.displayName).toBe("Grumble");
    const other = pendingRoom();
    other.addBot(BOB, undefined, "   ");
    expect(other.seatStatuses().find((s) => s.player === BOB)?.displayName).toBeTruthy();
  });

  it("addBot with a chosen deck uses it instead of the positional default", () => {
    const room = pendingRoom();
    room.addBot(BOB, { cards: ["Forest", "Forest"], commanders: ["Ureni of the Unwritten"], name: "My Deck" });
    expect(room.seatStatuses().find((s) => s.player === BOB)?.deck).toEqual({
      name: "My Deck",
      commanders: [{ name: "Ureni of the Unwritten", printing: null }],
    });
    room.claimSeat(ALICE, "alice-token", { send: () => {} });
    expect(room.toGameConfig().decks.find((d) => d.player === BOB)?.cards).toEqual(["Forest", "Forest"]);
  });

  it("fillWithBots seats a bot in every open seat and adds seats to four, dealing the decks in seat order", () => {
    const room = pendingRoom();
    room.claimSeat(ALICE, "alice-token", { send: () => {} });
    const first = { cards: ["Forest", "Forest"], commanders: ["Ureni of the Unwritten"], name: "First" };
    const second = { cards: ["Island", "Island"], commanders: ["Ureni of the Unwritten"], name: "Second" };
    expect(room.fillWithBots([first, second])).toEqual([BOB, SEATS[2].id, SEATS[3].id]);
    const seats = room.seatStatuses();
    expect(seats.map((s) => s.player)).toEqual(SEATS.map((s) => s.id));
    expect(seats.map((s) => s.isBot)).toEqual([false, true, true, true]);
    // The decks sent, in seat order; past them, the seat's own starter.
    expect(seats.slice(1).map((s) => s.deck?.name)).toEqual(["First", "Second", SEATS[3].name]);
    // Each bot under its own name, and Alice's seat as she left it.
    expect(new Set(seats.slice(1).map((s) => s.displayName)).size).toBe(3);
    expect(seats[0].claimed).toBe(true);
    expect(room.isReady()).toBe(true);
  });

  it("fillWithBots fills only what nobody holds, and refuses a table with nothing left to fill", () => {
    const room = pendingRoom(3);
    room.claimSeat(ALICE, "alice-token", { send: () => {} });
    room.addBot(SEATS[2].id);
    const before = room.seatStatuses()[2];
    expect(room.fillWithBots()).toEqual([BOB, SEATS[3].id]);
    // The bot already seated keeps its deck and its name.
    expect(room.seatStatuses()[2]).toEqual(before);
    expect(() => room.fillWithBots()).toThrow("no seat is left to fill");
  });

  it("names a bot after a character of its deck's colours, and renames it when its deck changes colour", () => {
    const room = pendingRoom();
    room.addBot(BOB, { cards: ["Forest"], commanders: ["Ureni of the Unwritten"], name: "Temur" });
    const nameOf = () => room.seatStatuses().find((s) => s.player === BOB)?.displayName;
    expect(["Surrak", "Yasova", "Animar"]).toContain(nameOf());
    room.setBotDeck(BOB, { cards: ["Island"], commanders: ["Ureni of the Unwritten"], name: "Temur again" });
    expect(["Surrak", "Yasova", "Animar"]).toContain(nameOf());
    room.setBotDeck(BOB, { cards: ["Swamp"], commanders: ["Ayara, First of Locthwain"], name: "Mono-Black" });
    expect(["Liliana", "Yawgmoth", "Sheoldred", "Ob Nixilis"]).toContain(nameOf());
  });

  it("names the bot playing a real player's deck for its creator", () => {
    // The user, 2026-11-15: "could we have the bot names be the creator of
    // the decks when they are being played".
    const strong = STRONG_DECKS.find((d) => d.name === "Ureni by Shaggy5405")!;
    const wire = { name: strong.name, cards: [...strong.cards], commanders: [...strong.commanders!] };
    const room = pendingRoom(3);
    const nameOf = (seat: typeof BOB) => room.seatStatuses().find((s) => s.player === seat)?.displayName;
    room.addBot(BOB, wire);
    expect(nameOf(BOB)).toBe("Shaggy5405");
    // A second bot on the same deck can't share the name: a character's.
    const carol = room.seatStatuses()[2].player;
    room.addBot(carol, wire);
    expect(nameOf(carol)).not.toBe("Shaggy5405");
    expect(nameOf(carol)).toBeTruthy();
    // Off the creator's deck, the creator's name goes; back on it, it returns.
    room.setBotDeck(BOB, { cards: ["Swamp"], commanders: ["Ayara, First of Locthwain"], name: "Mono-Black" });
    expect(["Liliana", "Yawgmoth", "Sheoldred", "Ob Nixilis"]).toContain(nameOf(BOB));
    room.setBotDeck(BOB, wire);
    expect(nameOf(BOB)).toBe("Shaggy5405");
    // A deck only named alike, with another commander, is nobody's.
    room.setBotDeck(BOB, { cards: ["Forest"], commanders: ["Eshki, Temur's Roar"], name: strong.name });
    expect(nameOf(BOB)).not.toBe("Shaggy5405");
    // An average deck is no one's list: its bot has a character's name.
    const average = STRONG_DECKS.find((d) => d.average !== undefined)!;
    room.setBotDeck(BOB, { name: average.name, cards: [...average.cards], commanders: [...average.commanders!] });
    expect(nameOf(BOB)).toBeTruthy();
    expect(nameOf(BOB)).not.toBe("EDHREC");
    expect(nameOf(BOB)).not.toBe("Shaggy5405");
  });

  it("setBotDeck changes an already-bot-filled seat's deck, and only a bot seat's", () => {
    const room = pendingRoom();
    room.addBot(BOB);
    room.setBotDeck(BOB, { cards: ["Island", "Island"], commanders: ["Ayara, First of Locthwain"], name: "Mono-Black" });
    expect(room.seatStatuses().find((s) => s.player === BOB)?.deck).toEqual({
      name: "Mono-Black",
      commanders: [{ name: "Ayara, First of Locthwain", printing: null }],
    });

    room.claimSeat(ALICE, "alice-token", { send: () => {} });
    expect(() => room.setBotDeck(ALICE, { cards: ["Forest"] })).toThrow("isn't played by a bot");
  });

  it("setBotDeck rejects a deck naming an unknown card", () => {
    const room = pendingRoom();
    room.addBot(BOB);
    expect(() => room.setBotDeck(BOB, { cards: ["Ashmark, Mardu Vanguard"] })).toThrow(/doesn't know/);
  });

  it("claims() only reports currently-connected claimed seats", () => {
    const room = pendingRoom();
    const conn = { send: () => {} };
    room.claimSeat(ALICE, "alice-token", conn, "Alice", undefined, true);
    room.addBot(BOB);
    expect(room.claims()).toEqual([
      { player: ALICE, clientToken: "alice-token", connection: conn, displayName: "Alice" },
    ]);

    room.disconnect(conn);
    expect(room.claims()).toEqual([]);
    // A readied seat stays claimed — disconnecting only unbinds the live
    // connection (same as `Room`).
    expect(room.isReady()).toBe(true);
  });

  it("a seat not yet readied goes back to open when its device drops", () => {
    const room = pendingRoom();
    const conn = { send: () => {} };
    room.claimSeat(ALICE, "alice-token", conn, "Alice");
    room.disconnect(conn);
    expect(room.seatStatuses()[0]).toMatchObject({ claimed: false, displayName: null, deck: null });
  });

  describe("takeSeat (joining takes a seat at once)", () => {
    const conn = () => ({ send: () => {} });

    it("gives each arrival its own seat, un-readied, named for it", () => {
      const room = pendingRoom();
      expect(room.takeSeat("t1", conn())).toBe(ALICE);
      expect(room.takeSeat("t2", conn(), "Sam")).toBe(BOB);
      expect(room.seatStatuses().map((s) => [s.claimed, s.ready, s.displayName])).toEqual([
        [true, false, "Player 1"],
        [true, false, "Sam"],
      ]);
    });

    it("gives a token its own seat back rather than a second one", () => {
      const room = pendingRoom();
      room.takeSeat("t1", conn());
      expect(room.takeSeat("t1", conn())).toBe(ALICE);
      expect(room.seatStatuses()[1].claimed).toBe(false);
    });

    it("skips a bot's seat, and adds a seat to a full table, up to four", () => {
      const room = pendingRoom();
      room.addBot(ALICE);
      expect(room.takeSeat("t1", conn())).toBe(BOB);
      expect(room.takeSeat("t2", conn())).toBe(SEATS[2].id);
      expect(room.takeSeat("t3", conn())).toBe(SEATS[3].id);
      expect(room.seatStatuses()).toHaveLength(4);
      expect(() => room.takeSeat("t4", conn())).toThrow(/full/);
      expect(room.seatStatuses()).toHaveLength(4);
    });

    it("refuses an unbuildable deck without taking or adding a seat", () => {
      const room = pendingRoom();
      room.takeSeat("t1", conn());
      room.takeSeat("t2", conn());
      expect(() => room.takeSeat("t3", conn(), undefined, { cards: ["Not A Real Card"] })).toThrow();
      expect(room.seatStatuses()).toHaveLength(2);
    });

    it("gives a connection the seat it already sits in, whatever token it asks with", () => {
      const room = pendingRoom();
      const mine = conn();
      expect(room.takeSeat("t1", mine)).toBe(ALICE);
      expect(room.takeSeat("t2", mine)).toBe(ALICE);
      expect(room.seatStatuses().map((s) => s.claimed)).toEqual([true, false]);
      // The seat answers to the token it was last asked for with.
      const reloaded = conn();
      expect(room.takeSeat("t2", reloaded)).toBe(ALICE);
      expect(room.seatOf(reloaded)).toBe(ALICE);
    });
  });

  // One connection in two seats (2026-12-10): `disconnect` and `leave` let go
  // of the first only, so the other stayed "online" with nobody there, in a
  // lobby that was then never reaped (it still had a connected seat).
  describe("one connection, one seat", () => {
    it("claiming another seat gives up the one the connection sat in", () => {
      const room = pendingRoom();
      const mine = { send: () => {} };
      room.takeSeat("t1", mine, "Sam");
      room.claimSeat(BOB, "t2", mine, "Sam", undefined, true);
      expect(room.seatStatuses().map((s) => [s.claimed, s.ready, s.displayName])).toEqual([
        [false, false, null],
        [true, true, "Sam"],
      ]);
      expect(room.seatOf(mine)).toBe(BOB);
      // Nothing of theirs is left once the tab closes and the seat is let go.
      room.setReady(mine, false);
      room.disconnect(mine);
      expect(room.seatStatuses().map((s) => s.claimed)).toEqual([false, false]);
      expect(room.connectedSeats()).toEqual([]);
    });

    it("a refused claim leaves the connection in the seat it had", () => {
      const room = pendingRoom();
      const mine = { send: () => {} };
      room.takeSeat("t1", mine);
      room.takeSeat("t2", { send: () => {} });
      expect(() => room.claimSeat(BOB, "t1", mine)).toThrow(/already claimed/);
      expect(room.seatOf(mine)).toBe(ALICE);
    });

    it("lets the connection in a seat claim it under a new token, and nobody else", () => {
      const room = pendingRoom();
      const mine = { send: () => {} };
      room.takeSeat("t1", mine);
      // Ready pressed while the `take-seat` was still on its way: the page
      // claims the seat it sees open, under a token of its own.
      room.claimSeat(ALICE, "t2", mine, "Sam", undefined, true);
      expect(room.seatStatuses()[0]).toMatchObject({ claimed: true, ready: true, displayName: "Sam" });
      expect(() => room.claimSeat(ALICE, "t3", { send: () => {} })).toThrow(/already claimed/);
      // The seat answers to the newer token from here.
      room.disconnect(mine);
      expect(() => room.claimSeat(ALICE, "t1", { send: () => {} })).toThrow(/already claimed/);
      const back = { send: () => {} };
      room.claimSeat(ALICE, "t2", back);
      expect(room.seatOf(back)).toBe(ALICE);
    });

    it("a token holds one seat too: claimed for another, it lets go of the first, whoever sat there by it", () => {
      const room = pendingRoom();
      const first = { send: () => {} };
      const second = { send: () => {} };
      room.claimSeat(ALICE, "shared", first, "Sam", undefined, true);
      // The same token from another connection (a duplicated tab), for the
      // other seat: two seats under one token had `takeSeat`, a start's away
      // claims and the game's `seatOfToken` each finding only the first.
      room.claimSeat(BOB, "shared", second, "Sam");
      expect(room.seatStatuses().map((s) => s.claimed)).toEqual([false, true]);
      expect(room.seatOf(first)).toBeNull();
      expect(room.seatOf(second)).toBe(BOB);
      expect(room.takeSeat("shared", first)).toBe(BOB);
      expect(room.seatStatuses().map((s) => s.claimed)).toEqual([false, true]);
    });
  });

  // A deck saved in a browser's localStorage outlives any card the pool later
  // renames or drops. Without this the bad name survives until `toGameConfig`
  // and then throws inside promotion — at the instant the room's last seat
  // fills, taking the room down for everyone in it.
  it("rejects a deck naming a card the registry doesn't have", () => {
    const room = pendingRoom();
    expect(() =>
      room.claimSeat(ALICE, "alice-token", { send: () => {} }, undefined, {
        cards: ["Forest", "Ashmark, Mardu Vanguard", "Island"],
      }),
    ).toThrow(/doesn't know: Ashmark, Mardu Vanguard/);
    // The seat is left unclaimed, so the player can pick another deck.
    expect(room.seatStatuses()[0].claimed).toBe(false);
  });

  it("rejects a deck whose commander is unknown, even when its cards are fine", () => {
    const room = pendingRoom();
    expect(() =>
      room.claimSeat(ALICE, "alice-token", { send: () => {} }, undefined, {
        cards: ["Forest", "Forest"],
        commanders: ["Sarova, the Undying Current"],
      }),
    ).toThrow(/doesn't know: Sarova, the Undying Current/);
  });

  it("accepts a deck whose cards are all real", () => {
    const room = pendingRoom();
    room.claimSeat(ALICE, "alice-token", { send: () => {} }, undefined, {
      cards: ["Forest", "Forest"],
      commanders: ["Ayara, First of Locthwain"],
    });
    expect(room.seatStatuses()[0].claimed).toBe(true);
  });

  it("scales seat count with players (3-4)", () => {
    expect(pendingRoom(3).seatStatuses()).toHaveLength(3);
    expect(pendingRoom(4).seatStatuses()).toHaveLength(4);
  });

  describe("ready / allReady", () => {
    it("a bot seat is always reported ready; a claimed seat starts not ready", () => {
      const room = pendingRoom();
      room.addBot(BOB);
      room.claimSeat(ALICE, "alice-token", { send: () => {} });
      expect(room.seatStatuses().find((s) => s.player === BOB)?.ready).toBe(true);
      expect(room.seatStatuses().find((s) => s.player === ALICE)?.ready).toBe(false);
      expect(room.isReady()).toBe(true); // every seat filled...
      expect(room.allReady()).toBe(false); // ...but Alice hasn't readied up
    });

    it("claimSeat's own ready param readies up in the same call", () => {
      const room = pendingRoom();
      room.addBot(BOB);
      room.claimSeat(ALICE, "alice-token", { send: () => {} }, undefined, undefined, true);
      expect(room.seatStatuses().find((s) => s.player === ALICE)?.ready).toBe(true);
      expect(room.allReady()).toBe(true);
    });

    it("setReady toggles the caller's own seat and rejects an unclaimed connection", () => {
      const room = pendingRoom();
      const conn = { send: () => {} };
      room.claimSeat(ALICE, "alice-token", conn);
      room.setReady(conn, true);
      expect(room.seatStatuses().find((s) => s.player === ALICE)?.ready).toBe(true);
      room.setReady(conn, false);
      expect(room.seatStatuses().find((s) => s.player === ALICE)?.ready).toBe(false);

      expect(() => room.setReady({ send: () => {} }, true)).toThrow(/claim a seat/);
    });

    it("rejects changing a readied seat's deck until it un-readies", () => {
      const room = pendingRoom();
      const conn = { send: () => {} };
      room.claimSeat(ALICE, "alice-token", conn, undefined, { cards: ["Forest"] }, true);
      expect(() =>
        room.claimSeat(ALICE, "alice-token", conn, undefined, { cards: ["Island"] }),
      ).toThrow(/readied up/);
      // still the original deck
      room.addBot(BOB);
      expect(room.toGameConfig().decks.find((d) => d.player === ALICE)?.cards).toEqual(["Forest"]);

      room.setReady(conn, false);
      room.claimSeat(ALICE, "alice-token", conn, undefined, { cards: ["Island"] });
      expect(room.toGameConfig().decks.find((d) => d.player === ALICE)?.cards).toEqual(["Island"]);
    });
  });
});

describe("PendingRoom: Commander-legal decks only", () => {
  const twoForests = { cards: ["Forest", "Forest"], commanders: ["Ureni of the Unwritten"] };

  it("reports why a seat's deck isn't Commander-legal", () => {
    const room = pendingRoom();
    const alice = { send: () => {} };
    room.claimSeat(ALICE, "alice-token", alice, undefined, twoForests);
    room.claimSeat(BOB, "bob-token", { send: () => {} });
    const [a, b] = room.seatStatuses();
    expect(a.deckProblem).toMatch(/100/);
    // A starter deck is a legal one.
    expect(b.deckProblem).toBeNull();
  });

  it("is off by default: any buildable deck readies up", () => {
    const room = pendingRoom();
    const alice = { send: () => {} };
    room.claimSeat(ALICE, "alice-token", alice, undefined, twoForests);
    room.setReady(alice, true);
    expect(room.seatStatuses()[0].ready).toBe(true);
  });

  it("on, refuses to ready an illegal deck, un-readies one already ready, and won't start", () => {
    const room = pendingRoom();
    const alice = { send: () => {} };
    const bob = { send: () => {} };
    room.claimSeat(ALICE, "alice-token", alice, undefined, twoForests, true);
    room.claimSeat(BOB, "bob-token", bob, undefined, undefined, true);
    expect(room.allReady()).toBe(true);
    room.setSettings({ commanderLegalOnly: true });
    expect(room.seatStatuses().map((s) => s.ready)).toEqual([false, true]);
    expect(room.allReady()).toBe(false);
    expect(() => room.setReady(alice, true)).toThrow(/only Commander-legal decks/);
    // Another deck — the starter — and it's welcome.
    room.claimSeat(ALICE, "alice-token", alice, undefined, { cards: SEATS[0].cards, commanders: SEATS[0].commanders }, true);
    expect(room.allReady()).toBe(true);
  });

  it("on, refuses a deck with a card banned in Commander; off, any room takes it", () => {
    // A starter with one card swapped for Ancestral Recall: legal to build,
    // banned in Commander — in the pool for casual play (2026-10-11).
    const registry = createDefaultRegistry();
    const withBanned = SEATS.map((seat) => ({ commanders: seat.commanders ?? [], cards: [...seat.cards.slice(1), "Ancestral Recall"] })).find(
      (deck) => validateCommanderDeck({ ...deck, size: 100 }, registry).legal,
    )!;
    expect(validateCommanderDeck({ ...withBanned, size: 100 }, registry).banned).toEqual(["Ancestral Recall"]);
    const room = pendingRoom();
    const alice = { send: () => {} };
    room.claimSeat(ALICE, "alice-token", alice, undefined, withBanned);
    room.setReady(alice, true);
    expect(room.seatStatuses()[0].ready).toBe(true);
    room.setSettings({ commanderLegalOnly: true });
    expect(room.seatStatuses()[0].ready).toBe(false);
    expect(() => room.setReady(alice, true)).toThrow(/"Ancestral Recall" is banned in Commander/);
  });

  it("on, refuses a deck with a playtest card; off, any room takes it", () => {
    // Platinum Persecutor, a colourless playtest card: legal in no format, in
    // the pool for casual play like a banned card (2026-11-23).
    const registry = createDefaultRegistry();
    const withPlaytest = SEATS.map((seat) => ({ commanders: seat.commanders ?? [], cards: [...seat.cards.slice(1), "Platinum Persecutor"] })).find(
      (deck) => validateCommanderDeck({ ...deck, size: 100 }, registry).legal,
    )!;
    const result = validateCommanderDeck({ ...withPlaytest, size: 100 }, registry);
    expect(result.playtest).toEqual(["Platinum Persecutor"]);
    expect(result.banned).toEqual([]);
    const room = pendingRoom();
    const alice = { send: () => {} };
    room.claimSeat(ALICE, "alice-token", alice, undefined, withPlaytest);
    room.setReady(alice, true);
    expect(room.seatStatuses()[0].ready).toBe(true);
    room.setSettings({ commanderLegalOnly: true });
    expect(room.seatStatuses()[0].ready).toBe(false);
    expect(() => room.setReady(alice, true)).toThrow(/"Platinum Persecutor" is a playtest card, not legal in Commander/);
  });

  it("on, refuses an illegal deck for a bot", () => {
    const room = pendingRoom();
    room.setSettings({ commanderLegalOnly: true });
    expect(() => room.addBot(BOB, twoForests)).toThrow(/only Commander-legal decks/);
    room.addBot(BOB);
    expect(room.seatStatuses()[1].isBot).toBe(true);
  });

  it("on, a fill with one illegal deck changes nothing: no seat added, no bot seated", () => {
    const room = pendingRoom();
    room.claimSeat(ALICE, "alice-token", { send: () => {} });
    room.setSettings({ commanderLegalOnly: true });
    const legal = { cards: SEATS[1].cards, commanders: SEATS[1].commanders, name: SEATS[1].name };
    // The second of three is the bad one: the first must not have sat down.
    expect(() => room.fillWithBots([legal, twoForests])).toThrow(/only Commander-legal decks/);
    expect(room.seatStatuses().map((s) => s.isBot)).toEqual([false, false]);
    expect(room.fillWithBots([legal])).toHaveLength(3);
  });
});
