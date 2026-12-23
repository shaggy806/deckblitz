/**
 * What a read of the whole code found on 2026-12-23: places where one rule is
 * asked in several places and one of them forgets something.
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";
import { A, activate, attack, B, C, cast, counters, enter, hand, lands, nextTurn, pickFromZone, pickTargets, pt, ref, spawn, table, toHand, zone } from "./harness.js";

/** State-based actions, as the active player would get priority. */
const check = (game: Game): void => (game as unknown as { prepareForPriority(player: PlayerId): void }).prepareForPriority(A);

describe("a stack of tokens", () => {
  it("gives its static once for each token (Goblin Chieftain, copied ten times)", () => {
    const { game } = table();
    lands(game, "Island", 9);
    spawn(game, "Doubling Season", A);
    const chieftain = spawn(game, "Goblin Chieftain", A);
    const goblin = spawn(game, "Raging Goblin", A);
    cast(game, toHand(game, "Rite of Replication"), { targets: [ref(chieftain)], kicked: true });
    expect(pt(game, goblin)).toEqual({ power: 12, toughness: 12 });
  });

  it("takes {1} off for each token (Goblin Electromancer, copied ten times)", () => {
    const { game } = table();
    lands(game, "Island", 9);
    spawn(game, "Doubling Season", A);
    const electromancer = spawn(game, "Goblin Electromancer", A);
    cast(game, toHand(game, "Rite of Replication"), { targets: [ref(electromancer)], kicked: true });
    lands(game, "Mountain", 1);
    const rift = toHand(game, "Lava Axe");
    expect(game.legalActions(A).some((l) => l.kind === "cast-spell" && l.card === rift)).toBe(true);
  });

  /** The objects `name` is, and how many permanents they stand for. */
  const objects = (game: Game, name: string): readonly number[] =>
    game.state.zones.shared.battlefield
      .map((id) => game.state.objects[id]!)
      .filter((object) => object.cardName === name)
      .map((object) => object.stackCount ?? 1);

  it("of token doublers is one object, and still doubles once for each (Exalted Sunborn)", () => {
    const { game } = table();
    lands(game, "Island", 9);
    const sunborn = spawn(game, "Exalted Sunborn", A);
    cast(game, toHand(game, "Rite of Replication"), { targets: [ref(sunborn)], kicked: true });
    expect(objects(game, "Exalted Sunborn")).toEqual([1, 10]);
    // Five of the ten, so that the next token stays under the most one event makes.
    const stack = game.state.zones.shared.battlefield.map((id) => game.state.objects[id]!).find((object) => object.stackCount === 10)!;
    stack.stackCount = 5;
    lands(game, "Forest", 1);
    lands(game, "Plains", 1);
    cast(game, toHand(game, "Call of the Conclave"));
    expect(objects(game, "3/3 Centaur Token").reduce((n, each) => n + each, 0)).toBe(2 ** 6);
  });

  it("of counter raisers is one object, and still adds one for each (Winding Constrictor)", () => {
    const { game } = table();
    lands(game, "Island", 9);
    spawn(game, "Anointed Procession", A);
    const constrictor = spawn(game, "Winding Constrictor", A);
    const bear = spawn(game, "Grizzly Bears", A);
    cast(game, toHand(game, "Rite of Replication"), { targets: [ref(constrictor)], kicked: true });
    expect(objects(game, "Winding Constrictor")).toEqual([1, 10]);
    lands(game, "Forest", 1);
    cast(game, toHand(game, "Battlegrowth"), { targets: [ref(bear)] });
    expect(counters(game, bear)).toBe(12);
  });

  it("isn't made of what costs a life each (Blood Scrivener)", () => {
    const { game } = table();
    lands(game, "Island", 9);
    spawn(game, "Anointed Procession", A);
    const scrivener = spawn(game, "Blood Scrivener", A);
    cast(game, toHand(game, "Rite of Replication"), { targets: [ref(scrivener)], kicked: true });
    expect(objects(game, "Blood Scrivener")).toHaveLength(11);
  });
});

describe("a player who leaves the game", () => {
  it("lets go of a card exiled until their creature leaves (Kitesail Freebooter)", () => {
    const { game, b } = table({ players: 3, openingHandSize: 0 });
    const card = toHand(game, "Divination", C);
    pickTargets(b, C);
    pickFromZone(b, card);
    enter(game, "Kitesail Freebooter", B);
    expect(zone(game, card)).toBe("exile");
    game.state.players[B]!.life = 0;
    check(game);
    expect(game.state.players[B]!.hasLost).toBe(true);
    expect(zone(game, card)).toBe("hand");
  });

  it("no longer counts among a Phyrexian's opponents (Vishgraz, the Doomhive)", () => {
    const { game } = table({ players: 3 });
    const vishgraz = spawn(game, "Vishgraz, the Doomhive", A);
    const before = pt(game, vishgraz);
    game.state.players[C]!.counters.poison = 10;
    check(game);
    expect(game.state.players[C]!.hasLost).toBe(true);
    expect(pt(game, vishgraz)).toEqual(before);
  });
});

it("nobody pays to attack because they must (Seeker of Slaanesh and Norn's Annex at 1 life)", () => {
  const { game } = table({ life: 1 });
  spawn(game, "Seeker of Slaanesh", B);
  spawn(game, "Norn's Annex", B);
  spawn(game, "Grizzly Bears", A);
  game.advanceUntil((s) => s.awaiting?.kind === "attackers" || s.turn.step === "postcombat-main");
  const offer = game.legalActions(A).find((o): o is Extract<LegalAction, { kind: "declare-attackers" }> => o.kind === "declare-attackers");
  if (offer !== undefined) game.dispatch({ type: "declare-attackers", player: A, attackers: [] });
  expect(game.state.awaiting?.kind).not.toBe("attackers");
});

it("nor for the third of three that must, where two may go free (Crawlspace beside Norn's Annex)", () => {
  const { game } = table({ players: 3 });
  spawn(game, "Norn's Annex", B);
  spawn(game, "Crawlspace", C);
  const juggernauts = [1, 2, 3].map(() => spawn(game, "Juggernaut", A));
  game.advanceUntil((s) => s.awaiting?.kind === "attackers");
  game.dispatch({ type: "declare-attackers", player: A, attackers: juggernauts.slice(0, 2).map((attacker) => ({ attacker, defender: C })) });
  expect(juggernauts.map((id) => game.state.objects[id]!.attacking)).toEqual([C, C, null]);
});

it("Torpor Orb silences a delayed ability too (Rite of Harmony)", () => {
  const { game } = table({ openingHandSize: 0 });
  lands(game, "Forest", 2);
  lands(game, "Plains", 1);
  cast(game, toHand(game, "Rite of Harmony"));
  const before = hand(game).length;
  enter(game, "Grizzly Bears", A);
  expect(hand(game).length).toBe(before + 1);
  spawn(game, "Torpor Orb", B);
  enter(game, "Grizzly Bears", A);
  expect(hand(game).length).toBe(before + 1);
});

it("Hushbringer silences a delayed death ability (Graceful Reprieve)", () => {
  for (const hushed of [false, true]) {
    const { game } = table();
    lands(game, "Plains", 2);
    lands(game, "Mountain", 1);
    if (hushed) spawn(game, "Hushbringer", B);
    const bears = spawn(game, "Grizzly Bears", A);
    cast(game, toHand(game, "Graceful Reprieve"), { targets: [ref(bears)] });
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(bears)] });
    expect(zone(game, bears)).toBe(hushed ? "graveyard" : "battlefield");
  }
});

it("Elesh Norn speaks of permanents' abilities, so not of one a spell set up (Rite of Harmony)", () => {
  const { game } = table({ openingHandSize: 0 });
  lands(game, "Forest", 2);
  lands(game, "Plains", 1);
  spawn(game, "Elesh Norn, Mother of Machines", B);
  cast(game, toHand(game, "Rite of Harmony"));
  const before = hand(game).length;
  enter(game, "Grizzly Bears", A);
  expect(hand(game).length).toBe(before + 1);
});

it("Steel Hellkite forgets whom it hit as the turn ends", () => {
  const { game, a } = table({ players: 2 });
  const hellkite = spawn(game, "Steel Hellkite", A);
  attack(game, a, [hellkite], B);
  const bears = spawn(game, "Grizzly Bears", B);
  lands(game, "Mountain", 4);
  nextTurn(game);
  game.advanceUntil((s) => s.priority.holder === A);
  activate(game, hellkite, 1, { x: 2 });
  expect(zone(game, bears)).toBe("battlefield");
});

it("Sigarda's player keeps everything from All Is Dust", () => {
  const { game } = table();
  lands(game, "Wastes", 7);
  const sigarda = spawn(game, "Sigarda, Host of Herons", B);
  const giant = spawn(game, "Hill Giant", B);
  cast(game, toHand(game, "All Is Dust"));
  expect([zone(game, sigarda), zone(game, giant)]).toEqual(["battlefield", "battlefield"]);
});

it("Quantum Riddler draws two in the draw step", () => {
  const { game } = table({ openingHandSize: 0 });
  spawn(game, "Quantum Riddler", A);
  const before = hand(game).length;
  expect(before).toBeLessThanOrEqual(1);
  nextTurn(game);
  nextTurn(game);
  expect(hand(game).length).toBe(before + 2);
});

it("Vorinclex doubles the lore counter a Saga gets each turn, and Doubling Season doesn't", () => {
  for (const [card, lore] of [["Vorinclex, Monstrous Raider", 2], ["Doubling Season", 1]] as const) {
    const { game } = table();
    spawn(game, card, A);
    const saga = spawn(game, "History of Benalia", A);
    const entered = counters(game, saga, "lore");
    nextTurn(game);
    nextTurn(game);
    expect(counters(game, saga, "lore") - entered).toBe(lore);
  }
});
