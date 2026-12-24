/**
 * A table as the server keeps it (`tables.ts`; step 3 of
 * `docs/plans/replicated-rooms.md`): the recipe, the inputs in one order,
 * who is connected and whose device runs the bots. No game here, so these
 * are plain messages in and out.
 */

import { describe, expect, it } from "vitest";
import type { PlayerId } from "engine";
import type { RoomInput, ServerMessage, TableRecipe } from "protocol";
import { ALICE, BOB, CAROL, DAVE } from "../decks.js";
import { Tables } from "../tables.js";
import type { TableOpening } from "../tables.js";

const recipe: TableRecipe = {
  gameNumber: 1,
  config: { seed: 7, idSalt: "salt", decks: [], startingPlayer: ALICE },
  firstPlayer: "random",
  botSpeed: "normal",
  seats: [
    { player: ALICE, name: "Alice", bot: false },
    { player: BOB, name: "Bot Bob", bot: true },
    { player: CAROL, name: "Carol", bot: false },
    { player: DAVE, name: "Dave", bot: false },
  ],
};

/** Alice on connection 1 (the creator), Carol on 3, Dave on 4; 9 watches. */
const opening = (more: Partial<TableOpening> = {}): TableOpening => ({
  id: "TABLE",
  recipe,
  people: [
    { player: ALICE, token: "a", conn: 1 },
    { player: CAROL, token: "c", conn: 3 },
    { player: DAVE, token: "d", conn: 4 },
  ],
  watchers: [9],
  creator: ALICE,
  ...more,
});

const pass = (player: PlayerId): RoomInput => ({ kind: "action", action: { type: "pass-priority", player } });

function harness(hostGraceMs = 5_000) {
  const sent: { to: number; message: ServerMessage }[] = [];
  let due: (() => void) | null = null;
  const tables = new Tables((to, message) => sent.push({ to, message }), {
    hostGraceMs,
    timers: {
      setTimeout: (fn) => {
        due = fn;
        return fn;
      },
      clearTimeout: (handle) => {
        if (due === handle) due = null;
      },
    },
  });
  return {
    tables,
    /** Everything sent since last asked, as `to: type`. */
    take: (): { to: number; message: ServerMessage }[] => sent.splice(0),
    /** The grace runs out, if one is running. */
    elapse: (): boolean => {
      const fn = due;
      due = null;
      fn?.();
      return fn !== null;
    },
    waiting: (): boolean => due !== null,
  };
}

describe("a table on the server", () => {
  it("tells every device to deal its copy, each its own seat, the creator's device hosting", () => {
    const { tables, take } = harness();
    tables.open(opening());
    expect(tables.has("TABLE")).toBe(true);
    const starts = take();
    expect(starts.map((s) => s.to)).toEqual([1, 3, 4, 9]);
    for (const { message } of starts) {
      expect(message).toMatchObject({ type: "table-start", roomId: "TABLE", recipe, host: ALICE, from: 0, log: [] });
    }
    expect(starts.map((s) => (s.message.type === "table-start" ? s.message.seat : "?"))).toEqual([ALICE, CAROL, DAVE, null]);
  });

  it("puts inputs in one order and sends each to everyone, the sender too", () => {
    const { tables, take } = harness();
    tables.open(opening());
    take();
    tables.message(1, { type: "table-input", roomId: "TABLE", after: 0, input: pass(BOB) });
    tables.message(3, { type: "table-input", roomId: "TABLE", after: 1, input: pass(CAROL) });
    const out = take();
    expect(out.map((o) => o.to)).toEqual([1, 3, 4, 9, 1, 3, 4, 9]);
    // Alice's device sent the bot's move: it is hers by `from`.
    expect(out[0].message).toEqual({ type: "table-input", roomId: "TABLE", index: 0, from: ALICE, input: pass(BOB) });
    expect(out[4].message).toEqual({ type: "table-input", roomId: "TABLE", index: 1, from: CAROL, input: pass(CAROL) });
    expect(tables.summaries()).toMatchObject([{ id: "TABLE", inputs: 2, people: 3, connected: 3, watching: 1, host: ALICE }]);
  });

  it("refuses an input made on a log that has moved on, and takes nothing", () => {
    const { tables, take } = harness();
    tables.open(opening());
    take();
    // Two devices at once, each having seen an empty log.
    tables.message(3, { type: "table-input", roomId: "TABLE", after: 0, input: pass(CAROL) });
    tables.message(4, { type: "table-input", roomId: "TABLE", after: 0, input: pass(DAVE) });
    const out = take();
    expect(out.slice(0, 4).every((o) => o.message.type === "table-input")).toBe(true);
    expect(out.slice(4)).toEqual([{ to: 4, message: { type: "table-refused", roomId: "TABLE", after: 0, head: 1 } }]);
    // An input from the future is no better.
    tables.message(4, { type: "table-input", roomId: "TABLE", after: 5, input: pass(DAVE) });
    expect(take()).toEqual([{ to: 4, message: { type: "table-refused", roomId: "TABLE", after: 5, head: 1 } }]);
    expect(tables.summaries()[0].inputs).toBe(1);
  });

  it("takes an input made out of turn wherever it arrives", () => {
    const { tables, take } = harness();
    tables.open(opening());
    take();
    const concede: RoomInput = { kind: "concede", player: DAVE };
    tables.message(3, { type: "table-input", roomId: "TABLE", after: 0, input: pass(CAROL) });
    // Dave's device has seen none of it, and asks for no place.
    tables.message(4, { type: "table-input", roomId: "TABLE", after: null, input: concede });
    tables.message(4, { type: "table-input", roomId: "TABLE", after: null, input: { kind: "orders-own-triggers", player: DAVE, on: true } });
    const out = take();
    expect(out.every((o) => o.message.type === "table-input")).toBe(true);
    expect(out.filter((o) => o.to === 9).map((o) => o.message)).toMatchObject([
      { index: 0, from: CAROL },
      { index: 1, from: DAVE, input: concede },
      { index: 2, from: DAVE, input: { kind: "orders-own-triggers" } },
    ]);
  });

  it("refuses the rest of a run once one of it lost its place", () => {
    const { tables, take } = harness();
    tables.open(opening());
    take();
    // Alice's device (the bots' too) made three in a row on an empty log;
    // Dave's concession reaches the server after the first of them.
    tables.message(1, { type: "table-input", roomId: "TABLE", after: 0, mine: 0, input: pass(ALICE) });
    tables.message(4, { type: "table-input", roomId: "TABLE", after: null, input: { kind: "concede", player: DAVE } });
    take();
    tables.message(1, { type: "table-input", roomId: "TABLE", after: 1, mine: 1, input: pass(BOB) });
    // The third says the log ends at 2, and it does: but its second entry is
    // Dave's, not the one of Alice's this was made after.
    tables.message(1, { type: "table-input", roomId: "TABLE", after: 2, mine: 2, input: pass(BOB) });
    expect(take()).toEqual([
      { to: 1, message: { type: "table-refused", roomId: "TABLE", after: 1, head: 2 } },
      { to: 1, message: { type: "table-refused", roomId: "TABLE", after: 2, head: 2 } },
    ]);
    // Made again on the log as it is, a run is taken: each after the last.
    tables.message(1, { type: "table-input", roomId: "TABLE", after: 2, mine: 0, input: pass(BOB) });
    tables.message(1, { type: "table-input", roomId: "TABLE", after: 3, mine: 1, input: pass(BOB) });
    expect(take().filter((o) => o.to === 1).map((o) => o.message.type)).toEqual(["table-input", "table-input"]);
    // And a count of its own that reaches back past the log's start is no claim at all.
    tables.message(1, { type: "table-input", roomId: "TABLE", after: 4, mine: 9, input: pass(BOB) });
    expect(take()).toEqual([{ to: 1, message: { type: "table-refused", roomId: "TABLE", after: 4, head: 4 } }]);
    expect(tables.summaries()[0].inputs).toBe(4);
  });

  it("drops an input made in a game a rematch has dealt past, with no answer", () => {
    const { tables, take } = harness();
    tables.open(opening());
    tables.message(1, { type: "table-rematch", roomId: "TABLE" });
    take();
    // Still on their way when the new game was dealt: a move, and a
    // concession that would otherwise land in the new game's order.
    tables.message(3, { type: "table-input", roomId: "TABLE", game: 1, after: 0, mine: 0, input: pass(CAROL) });
    tables.message(4, { type: "table-input", roomId: "TABLE", game: 1, after: null, input: { kind: "concede", player: DAVE } });
    expect(take()).toEqual([]);
    expect(tables.summaries()[0].inputs).toBe(0);
    tables.message(3, { type: "table-input", roomId: "TABLE", game: 2, after: 0, mine: 0, input: pass(CAROL) });
    expect(tables.summaries()[0].inputs).toBe(1);
  });

  it("takes inputs only from a seat, and only ones shaped as inputs", () => {
    const { tables, take } = harness();
    tables.open(opening());
    take();
    tables.message(9, { type: "table-input", roomId: "TABLE", after: 0, input: pass(ALICE) });
    tables.message(77, { type: "table-input", roomId: "TABLE", after: 0, input: pass(ALICE) });
    tables.message(1, { type: "table-input", roomId: "TABLE", after: 0, input: { kind: "nonsense" } as unknown as RoomInput });
    tables.message(1, { type: "table-input", roomId: "TABLE", after: 0.5, input: pass(ALICE) });
    expect(take().map((o) => [o.to, o.message.type])).toEqual([
      [9, "error"],
      [77, "error"],
      [1, "error"],
      [1, "error"],
    ]);
    expect(tables.summaries()[0].inputs).toBe(0);
    // And a message a room would take isn't one a table does.
    tables.message(1, { type: "dispatch", roomId: "TABLE", action: { type: "pass-priority", player: ALICE } });
    expect(take()).toMatchObject([{ to: 1, message: { type: "error", message: /its players' own devices/ } }]);
  });

  it("gives a device back its seat by token, with the log from where it asks", () => {
    const { tables, take } = harness(0);
    tables.open(opening());
    for (let i = 0; i < 3; i += 1) tables.message(1, { type: "table-input", roomId: "TABLE", after: i, input: pass(BOB) });
    tables.close(3);
    take();
    // Carol's page reloads: a new connection, the same token, two inputs seen.
    tables.message(30, { type: "table-join", roomId: "TABLE", clientToken: "c", from: 2 });
    const [{ to, message }] = take();
    expect(to).toBe(30);
    expect(message).toMatchObject({ type: "table-start", seat: CAROL, host: ALICE, from: 2 });
    if (message.type !== "table-start") throw new Error("unreachable");
    expect(message.log.map((e) => e.index)).toEqual([2]);
    // She's at the table again: her inputs are taken, and she is sent everyone's.
    tables.message(30, { type: "table-input", roomId: "TABLE", after: 3, input: pass(CAROL) });
    expect(take().map((o) => o.to)).toEqual([1, 30, 4, 9]);
    // No token (or one the table doesn't know): the whole log, to watch.
    tables.message(40, { type: "table-join", roomId: "TABLE", clientToken: "nobody", from: 0 });
    const [watching] = take();
    expect(watching.message).toMatchObject({ type: "table-start", seat: null, from: 0 });
    if (watching.message.type !== "table-start") throw new Error("unreachable");
    expect(watching.message.log).toHaveLength(4);
  });

  it("gives a seat back by a token the browser kept only while nobody is in it, and tells a device its seat went elsewhere", () => {
    const { tables, take } = harness(0);
    tables.open(opening());
    take();
    // The room's link opened in a second tab, Carol's first still open: the
    // token her browser kept (`spares`) doesn't unseat her, and the tab watches.
    tables.message(31, { type: "table-join", roomId: "TABLE", spares: ["c"], from: 0 });
    expect(take().map((o) => [o.to, o.message.type === "table-start" ? o.message.seat : o.message.type])).toEqual([
      [31, null],
    ]);
    tables.message(3, { type: "table-input", roomId: "TABLE", after: null, input: { kind: "concede", player: CAROL } });
    expect(take().map((o) => o.to)).toEqual([1, 3, 4, 9, 31]);
    // Her tab closed, the link opened again: the seat is hers. The browser
    // played Dave's seat in another tab too, which is still open: his token
    // is passed over, whichever comes first, and so is one nobody holds.
    tables.close(3);
    tables.close(31);
    take();
    tables.message(32, { type: "table-join", roomId: "TABLE", spares: ["d", "nobody", "c"], from: 1 });
    expect(take()[0]).toMatchObject({ to: 32, message: { type: "table-start", seat: CAROL } });
    // A tab's own token takes the seat from whoever is in it (a duplicated
    // tab, a second device), and that one is told why its board has stopped.
    tables.message(33, { type: "table-join", roomId: "TABLE", clientToken: "c", from: 1 });
    const moved = take();
    expect(moved.filter((o) => o.to === 32).map((o) => o.message.type)).toEqual(["notice"]);
    expect(moved.find((o) => o.to === 33)?.message).toMatchObject({ type: "table-start", seat: CAROL });
    // What the old tab sends now is refused: it has no seat.
    tables.message(32, { type: "table-input", roomId: "TABLE", after: null, input: { kind: "concede", player: CAROL } });
    expect(take().map((o) => [o.to, o.message.type])).toEqual([[32, "error"]]);
  });

  // 2026-12-10 (the user's call): a player back on another device, where the
  // seat's token didn't come with them, takes the seat over once nobody is
  // connected to it (`table-join`'s `take`, sent on the player's confirm).
  it("gives a seat nobody is connected to to a device that asks to take it over, and tells the one that held it", () => {
    const { tables, take } = harness(0);
    tables.open(opening());
    take();
    // A new device comes by the link and watches. Carol is at her seat: no,
    // and it goes on watching as it was.
    tables.message(31, { type: "table-join", roomId: "TABLE", from: 0 });
    take();
    tables.message(31, { type: "table-join", roomId: "TABLE", clientToken: "new", take: CAROL, from: 0 });
    expect(take().map((o) => [o.to, o.message.type])).toEqual([[31, "error"]]);
    tables.message(3, { type: "table-input", roomId: "TABLE", after: null, input: { kind: "concede", player: CAROL } });
    expect(take().map((o) => o.to)).toEqual([1, 3, 4, 9, 31]);

    // Her device goes. Still not without a token of its own, for a seat
    // that isn't a person's, or by a token that holds a seat already.
    tables.close(3);
    take();
    const refused: { clientToken?: string; take: PlayerId }[] = [
      { take: CAROL },
      { clientToken: "", take: CAROL },
      { clientToken: "new", take: BOB },
      { clientToken: "new", take: "nobody" as PlayerId },
      { clientToken: "d", take: CAROL },
    ];
    for (const bad of refused) {
      tables.message(31, { type: "table-join", roomId: "TABLE", from: 0, ...bad });
      expect(take().map((o) => [o.to, o.message.type]), JSON.stringify(bad)).toEqual([[31, "error"]]);
    }
    tables.message(4, { type: "table-input", roomId: "TABLE", after: null, input: { kind: "concede", player: DAVE } });
    expect(take().map((o) => o.to)).toEqual([1, 4, 9, 31]);

    // With a token of its own: the seat, and everyone is told she is there.
    tables.message(31, { type: "table-join", roomId: "TABLE", clientToken: "new", take: CAROL, from: 2 });
    const taken = take();
    expect(taken.find((o) => o.to === 31)?.message).toMatchObject({ type: "table-start", seat: CAROL, from: 2 });
    expect(taken.filter((o) => o.message.type === "table-seats").map((o) => o.to)).toEqual([1, 4, 9]);
    expect(taken.find((o) => o.message.type === "table-seats")?.message).toMatchObject({ online: [ALICE, CAROL, DAVE] });
    // Its inputs are taken, in her place at the table; it watches no more.
    tables.message(31, { type: "table-input", roomId: "TABLE", after: null, input: { kind: "concede", player: CAROL } });
    expect(take().map((o) => o.to)).toEqual([1, 31, 4, 9]);
    // The seat is that token's: a reload of the new device gets it back.
    tables.close(31);
    take();
    tables.message(32, { type: "table-join", roomId: "TABLE", clientToken: "new", from: 3 });
    expect(take()[0]).toMatchObject({ to: 32, message: { type: "table-start", seat: CAROL } });
    // In the seat, it doesn't trade its token for another; asked again by
    // the token it has, it is where it was.
    tables.message(32, { type: "table-join", roomId: "TABLE", clientToken: "newer", take: CAROL, from: 3 });
    expect(take().map((o) => [o.to, o.message.type])).toEqual([[32, "error"]]);
    tables.message(32, { type: "table-join", roomId: "TABLE", clientToken: "new", take: CAROL, from: 3 });
    expect(take().find((o) => o.to === 32)?.message).toMatchObject({ type: "table-start", seat: CAROL });

    // The device that held it, back with the token it had: it watches, and
    // is told where its seat went. The token gives nothing as a spare either.
    tables.message(3, { type: "table-join", roomId: "TABLE", clientToken: "c", from: 3 });
    const back = take().filter((o) => o.to === 3);
    expect(back.map((o) => o.message.type)).toEqual(["notice", "table-start"]);
    expect(back[0].message).toMatchObject({
      sticky: true,
      code: "seat-taken-over",
      message: expect.stringMatching(/played on another device/),
    });
    expect(back[1].message).toMatchObject({ seat: null });
    tables.message(33, { type: "table-join", roomId: "TABLE", spares: ["c"], from: 3 });
    expect(take().map((o) => [o.to, o.message.type === "table-start" ? o.message.seat : o.message.type])).toEqual([[33, null]]);
  });

  it("sends a refusal back with the copy's number the input came with", () => {
    const { tables, take } = harness();
    tables.open(opening());
    take();
    tables.message(1, { type: "table-input", roomId: "TABLE", copy: 7, after: 0, input: pass(BOB) });
    // Placed, and sent on to everyone with the copy that made it named.
    expect(take()).toEqual(
      [1, 3, 4, 9].map((to) => ({
        to,
        message: { type: "table-input", roomId: "TABLE", index: 0, from: ALICE, input: pass(BOB), copy: 7 },
      })),
    );
    // Carol's device made hers for the same place, on its fourth copy.
    tables.message(3, { type: "table-input", roomId: "TABLE", copy: 4, after: 0, input: pass(CAROL) });
    expect(take()).toEqual([{ to: 3, message: { type: "table-refused", roomId: "TABLE", after: 0, head: 1, copy: 4 } }]);
    // One that names none (an older page) gets none back.
    tables.message(4, { type: "table-input", roomId: "TABLE", after: 0, input: pass(DAVE) });
    expect(take()).toEqual([{ to: 4, message: { type: "table-refused", roomId: "TABLE", after: 0, head: 1 } }]);
  });

  it("deals a device that names no place from another device's state: the host's first, then the inputs since", () => {
    const { tables, take } = harness(0);
    tables.open(opening());
    for (let i = 0; i < 3; i += 1) tables.message(1, { type: "table-input", roomId: "TABLE", after: i, input: pass(BOB) });
    take();
    // Someone arrives to watch. The host's device is asked for the game.
    tables.message(40, { type: "table-join", roomId: "TABLE" });
    const asked = take();
    expect(asked).toEqual([{ to: 1, message: { type: "table-state-wanted", roomId: "TABLE", request: expect.any(Number) } }]);
    const request = asked[0].message.type === "table-state-wanted" ? asked[0].message.request : -1;
    // An input lands while the state is on its way: it is in the tail.
    tables.message(1, { type: "table-input", roomId: "TABLE", after: 3, input: pass(BOB) });
    expect(take().map((o) => [o.to, o.message.type])).toEqual([1, 3, 4, 9, 40].map((to) => [to, "table-input"]));
    // The host answers with its game as of two inputs in.
    tables.message(1, { type: "table-state", roomId: "TABLE", request, game: 1, at: 2, state: "{the game}" });
    const [dealt, ...rest] = take();
    expect(rest).toEqual([]);
    expect(dealt).toMatchObject({ to: 40, message: { type: "table-start", seat: null, from: 2, state: "{the game}", host: ALICE } });
    if (dealt.message.type !== "table-start") throw new Error("unreachable");
    expect(dealt.message.log.map((e) => e.index)).toEqual([2, 3]);
    expect(dealt.message.resync).toBeUndefined();
    // Answered once: a second answer, or anyone else's, deals nothing.
    tables.message(1, { type: "table-state", roomId: "TABLE", request, game: 1, at: 2, state: "{again}" });
    tables.message(3, { type: "table-state", roomId: "TABLE", request, game: 1, at: 2, state: "{not asked}" });
    expect(take()).toEqual([]);
  });

  it("asks the next device when one doesn't answer or sends nothing usable, and sends the whole log when none can", () => {
    const { tables, take, elapse } = harness(0);
    tables.open(opening());
    for (let i = 0; i < 2; i += 1) tables.message(1, { type: "table-input", roomId: "TABLE", after: i, input: pass(BOB) });
    take();
    const requestOf = (out: { to: number; message: ServerMessage }[]): number => {
      const message = out.find((o) => o.message.type === "table-state-wanted")?.message;
      return message?.type === "table-state-wanted" ? message.request : -1;
    };
    // Dave reloads: the host is asked first, and says nothing in time.
    tables.close(4);
    take();
    tables.message(41, { type: "table-join", roomId: "TABLE", clientToken: "d" });
    const first = take();
    expect(first.filter((o) => o.message.type === "table-state-wanted").map((o) => o.to)).toEqual([1]);
    expect(first.some((o) => o.message.type === "table-start")).toBe(false);
    expect(elapse()).toBe(true);
    // Then Carol's, which sends a state from a place the log hasn't reached.
    const second = take();
    expect(second.map((o) => [o.to, o.message.type])).toEqual([[3, "table-state-wanted"]]);
    tables.message(3, { type: "table-state", roomId: "TABLE", request: requestOf(second), game: 1, at: 99, state: "{}" });
    // Nobody is left to ask (Dave isn't asked for his own): the whole log.
    const dealt = take();
    expect(dealt).toHaveLength(1);
    expect(dealt[0]).toMatchObject({ to: 41, message: { type: "table-start", seat: DAVE, from: 0 } });
    expect(dealt[0].message.type === "table-start" && dealt[0].message.state).toBeUndefined();
    expect(dealt[0].message.type === "table-start" && dealt[0].message.log).toHaveLength(2);

    // A device asked that leaves: the next is asked at once.
    tables.message(42, { type: "table-join", roomId: "TABLE" });
    expect(take().map((o) => [o.to, o.message.type])).toEqual([[1, "table-state-wanted"]]);
    tables.close(1);
    const after = take().filter((o) => o.message.type === "table-state-wanted");
    expect(after.map((o) => o.to)).toEqual([3]);
    // And one that was waiting and leaves is dealt nothing.
    tables.close(42);
    tables.message(3, { type: "table-state", roomId: "TABLE", request: requestOf(after), game: 1, at: 2, state: "{}" });
    expect(take().filter((o) => o.message.type === "table-start")).toEqual([]);
  });

  it("deals a device whose fingerprint isn't the host's the host's state, and says why", () => {
    const { tables, take } = harness(0);
    tables.open(opening());
    for (let i = 0; i < 4; i += 1) tables.message(1, { type: "table-input", roomId: "TABLE", after: i, input: pass(BOB) });
    take();
    const digest = (conn: number, at: number, text: string): void =>
      tables.message(conn, { type: "table-digest", roomId: "TABLE", game: 1, at, digest: text });
    // Before the host's own arrives nothing is compared.
    digest(3, 4, "aaaa");
    digest(4, 4, "bbbb");
    expect(take()).toEqual([]);
    // The host's: Carol agrees with it, Dave doesn't, and is dealt again.
    digest(1, 4, "aaaa");
    const asked = take();
    expect(asked).toEqual([{ to: 1, message: { type: "table-state-wanted", roomId: "TABLE", request: expect.any(Number) } }]);
    const request = asked[0].message.type === "table-state-wanted" ? asked[0].message.request : -1;
    tables.message(1, { type: "table-state", roomId: "TABLE", request, game: 1, at: 4, state: "{the host's game}" });
    expect(take()).toMatchObject([
      { to: 4, message: { type: "table-start", seat: DAVE, from: 4, state: "{the host's game}", resync: true, log: [] } },
    ]);
    // Once: the same report compared again deals nothing more.
    digest(3, 4, "aaaa");
    expect(take()).toEqual([]);
    // One who watches is held to it too; another game's fingerprint, or one
    // from a place the log hasn't reached, is nobody's.
    digest(9, 4, "cccc");
    expect(take().map((o) => [o.to, o.message.type])).toEqual([[1, "table-state-wanted"]]);
    tables.message(1, { type: "table-digest", roomId: "TABLE", game: 2, at: 4, digest: "zzzz" });
    digest(3, 40, "zzzz");
    digest(77, 4, "zzzz");
    expect(take()).toEqual([]);
  });

  it("keeps the bots waiting for a host that dropped, then hands them to the next device", () => {
    const { tables, take, elapse, waiting } = harness();
    tables.open(opening());
    take();
    tables.close(1);
    // Nothing yet but that she is gone: a reload is back in a moment.
    expect(take()).toEqual(
      [3, 4, 9].map((to) => ({ to, message: { type: "table-seats", roomId: "TABLE", online: [CAROL, DAVE] } })),
    );
    expect(waiting()).toBe(true);
    expect(elapse()).toBe(true);
    expect(take()).toEqual([3, 4, 9].map((to) => ({ to, message: { type: "table-host", roomId: "TABLE", host: CAROL } })));

    // The creator comes back: the bots are hers again at once.
    tables.message(10, { type: "table-join", roomId: "TABLE", clientToken: "a", from: 0 });
    const back = take();
    expect(back.filter((o) => o.message.type === "table-host").map((o) => o.to)).toEqual([10, 3, 4, 9]);
    expect(back.find((o) => o.message.type === "table-start")).toMatchObject({
      to: 10,
      message: { type: "table-start", seat: ALICE, host: ALICE, online: [ALICE, CAROL, DAVE] },
    });
    // And everyone else is told she is back.
    expect(back.filter((o) => o.message.type === "table-seats")).toEqual(
      [3, 4, 9].map((to) => ({ to, message: { type: "table-seats", roomId: "TABLE", online: [ALICE, CAROL, DAVE] } })),
    );
  });

  it("answers a join by the room's code with an error a capable page reads as \"ask for the table\"", () => {
    const { tables, take } = harness();
    tables.open(opening());
    take();
    tables.message(20, { type: "join-room", roomId: "TABLE" });
    tables.message(21, { type: "spectate-room", roomId: "TABLE" });
    expect(take()).toMatchObject([
      { to: 20, message: { type: "error", code: "table" } },
      { to: 21, message: { type: "error", code: "table" } },
    ]);
    // Neither is at the table for having asked.
    expect(tables.summaries()[0]).toMatchObject({ connected: 3 });
  });

  it("leaves the bots where they are when the host is back within the grace", () => {
    const { tables, take, elapse, waiting } = harness();
    tables.open(opening({ creator: null }));
    take();
    // No creator at the table: the first person seated hosts.
    expect(tables.summaries()[0].host).toBe(ALICE);
    tables.close(1);
    expect(waiting()).toBe(true);
    tables.message(11, { type: "table-join", roomId: "TABLE", clientToken: "a", from: 0 });
    expect(waiting()).toBe(false);
    expect(elapse()).toBe(false);
    expect(take().map((o) => o.message.type).filter((type) => type !== "table-seats")).toEqual(["table-start"]);
    expect(tables.summaries()[0].host).toBe(ALICE);

    // With nobody at all connected there is no host; the first back has them.
    for (const conn of [11, 3, 4]) tables.close(conn);
    elapse();
    expect(tables.summaries()[0]).toMatchObject({ host: null, connected: 0 });
    take();
    tables.message(12, { type: "table-join", roomId: "TABLE", clientToken: "d", from: 0 });
    expect(take().find((o) => o.message.type === "table-start")).toMatchObject({
      to: 12,
      message: { type: "table-start", seat: DAVE, host: DAVE, online: [DAVE] },
    });
  });

  it("deals a rematch for the host: a new game number, seed and salt, an empty log", () => {
    const { tables, take } = harness();
    tables.open(opening());
    tables.message(1, { type: "table-input", roomId: "TABLE", after: 0, input: pass(BOB) });
    take();
    tables.message(3, { type: "table-rematch", roomId: "TABLE" });
    expect(take()).toMatchObject([{ to: 3, message: { type: "error", message: /only the host/ } }]);

    tables.message(1, { type: "table-rematch", roomId: "TABLE" });
    const starts = take();
    expect(starts.map((s) => s.to)).toEqual([1, 3, 4, 9]);
    const first = starts[0].message;
    if (first.type !== "table-start") throw new Error("unreachable");
    expect(first.recipe.gameNumber).toBe(2);
    expect(first.log).toEqual([]);
    expect(first.recipe.config.idSalt).not.toBe("salt");
    expect(typeof first.recipe.config.seed).toBe("number");
    expect(recipe.seats.map((s) => s.player)).toContain(first.recipe.config.startingPlayer);
    expect(first.recipe.config.decks).toBe(recipe.config.decks);
    // Everyone was dealt the same one.
    for (const { message } of starts) expect(message.type === "table-start" && message.recipe).toEqual(first.recipe);
    expect(tables.summaries()[0]).toMatchObject({ gameNumber: 2, inputs: 0 });
  });

  it("names the people a game was dealt without to every device it deals, until each is back", () => {
    const { tables, take } = harness(0);
    /** Who each `table-start` since last asked says a stand-in bot plays for. */
    const told = (): (readonly PlayerId[])[] =>
      take().flatMap(({ message }) => (message.type === "table-start" ? [message.standIns ?? []] : []));
    const watch = (conn: number): void => tables.message(conn, { type: "table-join", roomId: "TABLE", from: 0 });
    tables.open(opening());
    expect(told()).toEqual([[], [], [], []]);
    // Dave leaves a game he was dealt into: his choices wait for him.
    tables.close(4);
    watch(40);
    expect(told()).toEqual([[]]);

    // The next is dealt without him: to the three there and, once it is
    // under way, to whoever comes.
    tables.message(1, { type: "table-rematch", roomId: "TABLE" });
    expect(told()).toEqual([[DAVE], [DAVE], [DAVE], [DAVE]]);
    tables.message(1, { type: "table-input", roomId: "TABLE", after: 0, input: pass(BOB) });
    tables.message(30, { type: "table-join", roomId: "TABLE", clientToken: "c", from: 0 });
    watch(41);
    expect(told()).toEqual([[DAVE], [DAVE]]);

    // Back, his seat is his own again, though he leaves once more.
    tables.message(42, { type: "table-join", roomId: "TABLE", clientToken: "d", from: 0 });
    tables.close(42);
    watch(43);
    expect(told()).toEqual([[], []]);
  });

  it("forgets a table nobody has been at for a while, and not one with someone at it", () => {
    const { tables } = harness(0);
    tables.open(opening());
    expect(tables.reapIdle(0)).toBe(0);
    for (const conn of [1, 3, 4, 9]) tables.close(conn);
    expect(tables.reapIdle(60_000)).toBe(0);
    expect(tables.reapIdle(0)).toBe(1);
    expect(tables.has("TABLE")).toBe(false);
    expect(tables.size).toBe(0);
  });
});
