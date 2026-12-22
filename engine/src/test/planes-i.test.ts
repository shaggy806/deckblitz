/**
 * Planes about libraries, graveyards, counters on the plane itself and mana
 * (`docs/plans/planechase.md`). Every ability is reached as a game reaches it: a planeswalk and
 * chaos by rolling the planar die (rules 901.8, 311.7), an upkeep or a main phase by playing on
 * to it, on bob's turn as on alice's, since "you" is whoever's turn it is (311.5).
 */
import { describe, expect, it } from "vitest";

import { defineCard, type StaticAbility } from "../cards/define.js";
import { createDefaultRegistry } from "../cards/registry.js";
import type { Game } from "../game.js";
import { poolCounts } from "../mana.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { PlanarFace } from "../random-results.js";

import {
  A,
  B,
  C,
  activate,
  cast,
  counters,
  destroy,
  graveyard,
  hand,
  keywords,
  lands,
  life,
  named,
  nextTurn,
  pickFromZone,
  pickModes,
  pickPermanents,
  pickTargets,
  ref,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  toLibrary,
  toStep,
  tokensNamed,
  watchTargets,
  zone,
  type Table,
} from "./harness.js";

const faceUpNames = (game: Game): string[] =>
  (game.state.planechase?.faceUp ?? []).map(({ object }) => game.state.objects[object].cardName);

const lastPlanarFace = (game: Game): PlanarFace | undefined => {
  for (let i = game.state.eventLog.length - 1; i >= 0; i -= 1) {
    const e = game.state.eventLog[i];
    if (e.type === "dice-rolled" && e.planar !== undefined) return e.planar;
  }
  return undefined;
};

/** Alice rolls the planar die (901.9), and what came of it is played out. */
function roll(game: Game, face: PlanarFace): void {
  settle(game);
  game.dispatch({ type: "roll-planar-die", player: A });
  expect(lastPlanarFace(game)).toBe(face);
  settle(game);
}

const seeds = new Map<string, number>();
/** A Planechase table at alice's turn 1 main phase whose planar die comes up `faces`, one a roll:
 * the seed is searched for (the die is the game's own random stream), the last one that did it
 * tried first. A second roll costs {1} (901.9): the test brings the lands. */
function tableRolling(
  faces: readonly PlanarFace[],
  planarDeck: readonly string[],
  opts: Parameters<typeof table>[0] = {},
): Table {
  const key = faces.join();
  const known = seeds.get(key);
  for (const seed of [...(known === undefined ? [] : [known]), ...Array.from({ length: 600 }, (_, i) => i + 1)]) {
    const probe = table({ ...opts, seed, planarDeck }).game;
    lands(probe, "Wastes", 9);
    const came = faces.every((face) => {
      settle(probe);
      probe.dispatch({ type: "roll-planar-die", player: A });
      return lastPlanarFace(probe) === face;
    });
    if (came) {
      seeds.set(key, seed);
      return table({ ...opts, seed, planarDeck });
    }
  }
  throw new Error(`no seed up to 600 rolls ${key}`);
}

/** On Krosa, alice's first roll about to planeswalk to `name`. */
const beforeWalkingTo = (name: string, opts?: Parameters<typeof table>[0]): Table =>
  tableRolling(["planeswalker"], ["Krosa", name], opts);
/** On `name` since the game began, alice's first roll about to be chaos. */
const beforeChaosOn = (name: string, opts?: Parameters<typeof table>[0]): Table =>
  tableRolling(["chaos"], [name, "Krosa"], opts);
/** On `name` since the game began, on turn 1. */
const on = (name: string, opts: Parameters<typeof table>[0] = {}): Table => {
  const t = table({ ...opts, planarDeck: [name, "Krosa"] });
  settle(t.game);
  return t;
};
/** The next turn's upkeep, its triggers resolved. */
const nextUpkeep = (game: Game): void => {
  nextTurn(game, "upkeep");
  settle(game);
};

const library = (game: Game, player: PlayerId = A): readonly ObjectId[] => game.state.zones.perPlayer[player].library;
const exiled = (game: Game): readonly ObjectId[] => game.state.zones.shared.exile;
const pool = (game: Game, player: PlayerId = A): number => poolCounts(game.state.players[player].manaPool).R;

/** The face-up plane's object. */
const plane = (game: Game): ObjectId => game.state.planechase!.faceUp[0].object;

describe("Aretopolis", () => {
  it("gains you life for each scroll counter on it, one more each time", () => {
    const { game } = beforeWalkingTo("Aretopolis");
    roll(game, "planeswalker");
    expect([counters(game, plane(game), "scroll"), life(game, A), life(game, B)]).toEqual([1, 21, 20]);
    nextUpkeep(game);
    expect([counters(game, plane(game), "scroll"), life(game, A), life(game, B)]).toEqual([2, 21, 22]);
  });

  it("puts one on and draws for each on chaos", () => {
    const { game } = beforeChaosOn("Aretopolis");
    const held = hand(game).length;
    roll(game, "chaos");
    expect(counters(game, plane(game), "scroll")).toBe(2);
    expect(hand(game)).toHaveLength(held + 2);
  });

  it("planeswalks at ten, once the life that counter brings is gained, and not at nine", () => {
    const { game } = on("Aretopolis");
    const aretopolis = plane(game);
    game.state.objects[aretopolis].counters.scroll = 8;
    nextUpkeep(game);
    expect([faceUpNames(game), counters(game, aretopolis, "scroll"), life(game, B)]).toEqual([["Aretopolis"], 9, 29]);
    nextUpkeep(game);
    expect([faceUpNames(game), life(game, A)]).toEqual([["Krosa"], 31]);
    // Turned up again it's a new object, with the one counter it starts from.
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect([faceUpNames(game), counters(game, plane(game), "scroll")]).toEqual([["Aretopolis"], 1]);
  });

  it("triggers once while its ability waits, and again if that's countered (rule 603.8)", () => {
    const { game } = on("Aretopolis");
    lands(game, "Island", 1, B);
    const stifle = toHand(game, "Stifle", B);
    game.state.objects[plane(game)].counters.scroll = 9;
    const waiting = (): ObjectId[] =>
      game.state.zones.shared.stack.filter((id) => game.state.objects[id].kind === "ability");
    game.advanceUntil((s) => s.turn.number === 2 && s.turn.step === "upkeep" && s.priority.holder === B);
    expect(waiting()).toHaveLength(1);
    // Bob's upkeep ability resolves: the tenth counter, and the state trigger.
    game.dispatch({ type: "pass-priority", player: B });
    game.dispatch({ type: "pass-priority", player: A });
    game.advanceUntil((s) => s.priority.holder === B && s.awaiting === null);
    expect([counters(game, plane(game), "scroll"), life(game, B)]).toEqual([10, 30]);
    expect(waiting()).toHaveLength(1);
    const [first] = waiting();
    cast(game, stifle, { player: B, targets: [{ kind: "object", object: first }], settle: false });
    expect(waiting()).toEqual([first]);
    game.dispatch({ type: "pass-priority", player: B });
    game.dispatch({ type: "pass-priority", player: A });
    game.advanceUntil((s) => s.priority.holder === B && s.awaiting === null);
    expect(faceUpNames(game)).toEqual(["Aretopolis"]);
    expect(waiting()).toHaveLength(1);
    expect(waiting()).not.toContain(first);
    settle(game);
    expect(faceUpNames(game)).toEqual(["Krosa"]);
  });
});

describe("Enigma Ridges", () => {
  it("lets each player with fewer lands than the most search for up to the difference, and nobody else", () => {
    const { game, a, b, c } = beforeWalkingTo("Enigma Ridges", { players: 3 });
    lands(game, "Wastes", 5);
    lands(game, "Wastes", 3, B);
    lands(game, "Wastes", 1, C);
    const tower = toLibrary(game, "Command Tower", B);
    const forest = toLibrary(game, "Forest", B);
    const asked: { who: PlayerId; min: number; max: number; tower: boolean }[] = [];
    for (const [who, seat, take] of [
      [A, a, 0],
      [B, b, 1],
      [C, c, 4],
    ] as const) {
      seat.chooseFromZoneFn = (_view, eligible, min, max) => {
        asked.push({ who, min, max, tower: eligible.includes(tower) });
        return who === B ? [forest] : eligible.slice(0, take);
      };
    }
    const held = { a: hand(game, A).length, b: hand(game, B).length, c: hand(game, C).length };
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Enigma Ridges"]);
    expect(asked).toEqual([
      { who: B, min: 0, max: 2, tower: false },
      { who: C, min: 0, max: 4, tower: false },
    ]);
    expect(zone(game, forest)).toBe("hand");
    expect([hand(game, A).length, hand(game, B).length, hand(game, C).length]).toEqual([held.a, held.b + 1, held.c + 4]);
  });

  it("asks nobody when every player has as many lands as the most", () => {
    const { game, a, b } = beforeWalkingTo("Enigma Ridges");
    lands(game, "Wastes", 2);
    lands(game, "Forest", 2, B);
    let asked = 0;
    for (const seat of [a, b]) {
      seat.chooseFromZoneFn = (_view, eligible, min) => {
        asked += 1;
        return eligible.slice(0, min);
      };
    }
    roll(game, "planeswalker");
    expect(asked).toBe(0);
  });

  it("draws on chaos, then may put a land from your hand, the one drawn among them, onto the battlefield untapped", () => {
    const { game, a } = beforeChaosOn("Enigma Ridges");
    const forest = toLibrary(game, "Forest");
    const bears = toHand(game, "Grizzly Bears");
    const seen = pickFromZone(a, forest);
    roll(game, "chaos");
    expect(seen.offered).toContain(forest);
    expect(seen.offered).not.toContain(bears);
    expect(zone(game, forest)).toBe("battlefield");
    expect(game.state.objects[forest].tapped).toBe(false);
  });

  it("leaves the land in hand if you don't", () => {
    const { game, a } = beforeChaosOn("Enigma Ridges");
    const forest = toLibrary(game, "Forest");
    pickFromZone(a);
    roll(game, "chaos");
    expect(zone(game, forest)).toBe("hand");
  });
});

describe("Fblthp: Completely, Utterly, Totally Lost", () => {
  const FBLTHP = "Fblthp: Completely, Utterly, Totally Lost";

  it("makes a Map as you planeswalk to it, and one for the player whose upkeep it is", () => {
    const { game } = beforeWalkingTo(FBLTHP);
    roll(game, "planeswalker");
    expect([tokensNamed(game, "Map Token", A), tokensNamed(game, "Map Token", B)]).toEqual([1, 0]);
    nextUpkeep(game);
    expect([tokensNamed(game, "Map Token", A), tokensNamed(game, "Map Token", B)]).toEqual([1, 1]);
    nextUpkeep(game);
    expect([tokensNamed(game, "Map Token", A), tokensNamed(game, "Map Token", B)]).toEqual([2, 1]);
  });

  it("draws two, discards two and untaps up to three lands on chaos, whoever's they are", () => {
    const { game, a } = beforeChaosOn(FBLTHP);
    const tap = (id: ObjectId): ObjectId => {
      game.state.objects[id].tapped = true;
      return id;
    };
    const mine = lands(game, "Forest", 3).map(tap);
    const theirs = tap(spawn(game, "Island", B));
    const rock = tap(spawn(game, "Sol Ring"));
    const top = [toLibrary(game, "Grizzly Bears"), toLibrary(game, "Lightning Bolt")];
    a.chooseDiscardsFn = (_held, count) => {
      expect(count).toBe(2);
      return top;
    };
    const seen = pickPermanents(a, mine[0], theirs);
    const held = hand(game).length;
    roll(game, "chaos");
    expect(top.map((id) => zone(game, id))).toEqual(["graveyard", "graveyard"]);
    expect(hand(game)).toHaveLength(held);
    expect(seen.offered).not.toContain(rock);
    expect([mine[0], theirs, mine[1], mine[2], rock].map((id) => game.state.objects[id].tapped)).toEqual([
      false,
      false,
      true,
      true,
      true,
    ]);
  });
});

describe("Furnace Layer", () => {
  it("has a random player, you among them, discard a card, asking nobody for a target", () => {
    const picked = new Set<PlayerId>();
    for (let seed = 1; seed <= 120 && picked.size < 3; seed += 1) {
      const { game, a, players } = table({ seed, players: 3, planarDeck: ["Krosa", "Furnace Layer"] });
      const watched = watchTargets(a);
      game.dispatch({ type: "roll-planar-die", player: A });
      settle(game);
      if (faceUpNames(game)[0] !== "Furnace Layer") continue;
      expect(watched.asked).toBe(0);
      const discarded = players.filter((p) => graveyard(game, p).length === 1);
      expect(discarded).toHaveLength(1);
      // A hand of nothing but lands: they lose 3 life.
      expect(players.map((p) => life(game, p))).toEqual(players.map((p) => (p === discarded[0] ? 17 : 20)));
      picked.add(discarded[0]);
    }
    expect([...picked].sort()).toEqual([A, B, C]);
  });

  it("costs no life when the card they chose to discard isn't a land", () => {
    const { game, a, b } = beforeWalkingTo("Furnace Layer");
    const bears = [toHand(game, "Grizzly Bears", A), toHand(game, "Grizzly Bears", B)];
    for (const seat of [a, b]) {
      seat.chooseDiscardsFn = (held) => held.filter((card) => bears.includes(card.id)).map((card) => card.id);
    }
    roll(game, "planeswalker");
    expect(bears.filter((id) => zone(game, id) === "graveyard")).toHaveLength(1);
    expect([life(game, A), life(game, B)]).toEqual([20, 20]);
  });

  it("does it again at the next player's upkeep", () => {
    const { game } = on("Furnace Layer");
    const discards = (): number => graveyard(game, A).length + graveyard(game, B).length;
    expect(discards()).toBe(1);
    nextUpkeep(game);
    expect(discards()).toBe(2);
    expect(life(game, A) + life(game, B)).toBe(34);
  });

  it("may destroy target nonland permanent on chaos", () => {
    for (const yes of [true, false]) {
      const { game, a } = beforeChaosOn("Furnace Layer");
      const bears = spawn(game, "Grizzly Bears", B);
      const ring = spawn(game, "Sol Ring");
      spawn(game, "Forest", B);
      const watched = watchTargets(a, () => [bears]);
      pickModes(a, ...(yes ? [0] : []));
      roll(game, "chaos");
      expect([...watched.offered[0]].sort()).toEqual([bears, ring].sort());
      expect(zone(game, bears)).toBe(yes ? "graveyard" : "battlefield");
      expect(zone(game, ring)).toBe("battlefield");
    }
  });
});

describe("Grove of the Dreampods", () => {
  it("puts the first creature card of your library onto the battlefield as you planeswalk to it, and at each upkeep", () => {
    const { game } = beforeWalkingTo("Grove of the Dreampods");
    const bears = toLibrary(game, "Grizzly Bears");
    const bolt = toLibrary(game, "Lightning Bolt");
    const size = library(game).length;
    const elves = toLibrary(game, "Llanowar Elves", B);
    roll(game, "planeswalker");
    expect(zone(game, bears)).toBe("battlefield");
    expect(zone(game, bolt)).toBe("library");
    expect(library(game)).toHaveLength(size - 1);
    // The one other card revealed is on the bottom.
    expect(library(game)[size - 2]).toBe(bolt);
    expect(zone(game, elves)).toBe("library");
    nextUpkeep(game);
    expect(zone(game, elves)).toBe("battlefield");
    expect(game.state.objects[elves].controller).toBe(B);
  });

  it("reveals a library with no creature card in it, and keeps all of it", () => {
    const { game } = beforeWalkingTo("Grove of the Dreampods");
    const size = library(game).length;
    roll(game, "planeswalker");
    expect(library(game)).toHaveLength(size);
  });

  it("returns target creature card from your own graveyard on chaos", () => {
    const { game, a } = beforeChaosOn("Grove of the Dreampods");
    const [bears, elves] = [toGraveyard(game, "Grizzly Bears"), toGraveyard(game, "Llanowar Elves")];
    toGraveyard(game, "Lightning Bolt");
    toGraveyard(game, "Llanowar Elves", B);
    const watched = watchTargets(a, () => [bears]);
    roll(game, "chaos");
    expect([...watched.offered[0]].sort()).toEqual([bears, elves].sort());
    expect([bears, elves].map((id) => zone(game, id))).toEqual(["battlefield", "graveyard"]);
  });
});

describe("Horizon Boughs", () => {
  const tapped = (game: Game, ids: readonly ObjectId[]): (boolean | undefined)[] => ids.map((id) => game.state.objects[id].tapped);

  it("untaps every player's permanents during each player's untap step", () => {
    const { game } = on("Horizon Boughs", { players: 3 });
    const all = [
      spawn(game, "Forest", A, { tapped: true }),
      spawn(game, "Grizzly Bears", B, { tapped: true }),
      spawn(game, "Sol Ring", C, { tapped: true }),
    ];
    const tapAll = (): void => {
      for (const id of all) game.state.objects[id].tapped = true;
    };
    for (let turn = 0; turn < 3; turn += 1) {
      nextUpkeep(game);
      expect(tapped(game, all)).toEqual([false, false, false]);
      tapAll();
    }
  });

  it("untaps in another player's step what doesn't untap in its controller's own", () => {
    const { game } = on("Horizon Boughs");
    const monolith = spawn(game, "Basalt Monolith", A, { tapped: true });
    nextUpkeep(game);
    expect(tapped(game, [monolith])).toEqual([false]);
    game.state.objects[monolith].tapped = true;
    nextUpkeep(game);
    expect(tapped(game, [monolith])).toEqual([true]);
    nextUpkeep(game);
    expect(tapped(game, [monolith])).toEqual([false]);
  });

  it("stops once the game planeswalks away", () => {
    const { game } = table({ planarDeck: ["Krosa", "Horizon Boughs"] });
    const mine = spawn(game, "Forest", A, { tapped: true });
    // Still on Krosa: only bob's own untap.
    nextUpkeep(game);
    expect(tapped(game, [mine])).toEqual([true]);
    game.debugApplyEffect(B, { kind: "planeswalk" });
    settle(game);
    expect(faceUpNames(game)).toEqual(["Horizon Boughs"]);
    const theirs = spawn(game, "Forest", B, { tapped: true });
    nextUpkeep(game);
    expect(tapped(game, [mine, theirs])).toEqual([false, false]);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    game.state.objects[mine].tapped = true;
    nextUpkeep(game);
    expect(tapped(game, [mine])).toEqual([true]);
  });

  it("leaves Seedborn Muse to its controller's permanents, and Unwinding Clock to their artifacts", () => {
    const { game } = table({ players: 3 });
    spawn(game, "Seedborn Muse");
    spawn(game, "Unwinding Clock", C);
    const mine = spawn(game, "Forest", A, { tapped: true });
    const land = spawn(game, "Forest", C, { tapped: true });
    const ring = spawn(game, "Sol Ring", C, { tapped: true });
    nextTurn(game, "upkeep");
    expect(tapped(game, [mine, land, ring])).toEqual([false, true, false]);
  });

  it("may search for up to three basic lands on chaos, and puts them in tapped", () => {
    for (const searches of [true, false]) {
      const { game, a } = beforeChaosOn("Horizon Boughs");
      const tower = toLibrary(game, "Command Tower");
      const found = [toLibrary(game, "Forest"), toLibrary(game, "Island")];
      const size = library(game).length;
      pickModes(a, ...(searches ? [0] : []));
      let most = 0;
      a.chooseFromZoneFn = (_view, eligible, _min, max) => {
        expect(eligible).not.toContain(tower);
        most = max;
        return found;
      };
      roll(game, "chaos");
      expect(most).toBe(searches ? 3 : 0);
      expect(found.map((id) => zone(game, id))).toEqual(Array(2).fill(searches ? "battlefield" : "library"));
      expect(library(game)).toHaveLength(searches ? size - 2 : size);
      if (searches) expect(tapped(game, found)).toEqual([true, true]);
    }
  });
});

describe("Hotel of Fears", () => {
  it("exiles the top card at your upkeep, costs its mana value in life, and lets you play it that turn", () => {
    const { game } = on("Hotel of Fears");
    const bears = toLibrary(game, "Grizzly Bears", B);
    lands(game, "Forest", 2, B);
    nextUpkeep(game);
    expect(zone(game, bears)).toBe("exile");
    expect([life(game, A), life(game, B)]).toEqual([20, 18]);
    toStep(game, "precombat-main", B);
    cast(game, bears, { player: B, via: "impulse" });
    expect(zone(game, bears)).toBe("battlefield");
  });

  it("lets you play a land it exiled, for no life, and nothing once the turn is over", () => {
    const { game } = on("Hotel of Fears");
    const forest = toLibrary(game, "Forest", B);
    const bears = toLibrary(game, "Grizzly Bears");
    nextUpkeep(game);
    expect(life(game, B)).toBe(20);
    toStep(game, "precombat-main", B);
    game.dispatch({ type: "play-land", player: B, card: forest });
    expect(zone(game, forest)).toBe("battlefield");
    // Alice's upkeep exiles the Bears; by her turn after that, they're out of reach.
    nextUpkeep(game);
    expect(zone(game, bears)).toBe("exile");
    lands(game, "Forest", 2);
    const casting = { type: "cast-spell", player: A, card: bears, via: "impulse", targets: [] } as const;
    toStep(game, "precombat-main");
    expect(game.canDispatch(casting)).toBeNull();
    toStep(game, "precombat-main");
    expect(game.canDispatch(casting)).not.toBeNull();
    expect(zone(game, bears)).toBe("exile");
  });

  it("does nothing as you planeswalk to it", () => {
    const { game } = beforeWalkingTo("Hotel of Fears");
    const size = library(game).length;
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual(["Hotel of Fears"]);
    expect([library(game).length, exiled(game).length]).toEqual([size, 0]);
  });

  it("grows the target by your devotion to the chosen color on chaos, then you sacrifice another creature", () => {
    const { game, a } = beforeChaosOn("Hotel of Fears");
    const target = spawn(game, "Grizzly Bears");
    const other = spawn(game, "Grizzly Bears");
    const elves = spawn(game, "Llanowar Elves");
    spawn(game, "Llanowar Elves", B);
    pickTargets(a, target);
    a.chooseCreatureTypeFn = (_view, _source, options) => {
      expect([...options].sort()).toEqual(["B", "G", "R", "U", "W"]);
      return "G";
    };
    let offered: readonly ObjectId[] = [];
    a.chooseSacrificesFn = (_view, eligible) => {
      offered = eligible;
      return [elves];
    };
    roll(game, "chaos");
    expect(counters(game, target)).toBe(3);
    expect([...offered].sort()).toEqual([other, elves].sort());
    expect([target, other, elves].map((id) => zone(game, id))).toEqual(["battlefield", "battlefield", "graveyard"]);
  });

  it("puts no counters for a color you have no devotion to, and still has you sacrifice another", () => {
    const { game, a } = beforeChaosOn("Hotel of Fears");
    const target = spawn(game, "Grizzly Bears");
    const other = spawn(game, "Grizzly Bears");
    pickTargets(a, target);
    a.chooseCreatureTypeFn = () => "U";
    roll(game, "chaos");
    expect(counters(game, target)).toBe(0);
    expect([target, other].map((id) => zone(game, id))).toEqual(["battlefield", "graveyard"]);
  });

  it("sacrifices nothing when the target is the only creature you have, or is gone", () => {
    const alone = beforeChaosOn("Hotel of Fears");
    const only = spawn(alone.game, "Grizzly Bears");
    pickTargets(alone.a, only);
    alone.a.chooseCreatureTypeFn = () => "G";
    roll(alone.game, "chaos");
    expect([zone(alone.game, only), counters(alone.game, only)]).toEqual(["battlefield", 1]);

    const { game, a } = beforeChaosOn("Hotel of Fears");
    const target = spawn(game, "Grizzly Bears");
    const other = spawn(game, "Grizzly Bears");
    pickTargets(a, target);
    game.dispatch({ type: "roll-planar-die", player: A });
    game.advanceUntil((s) => s.zones.shared.stack.length === 1 && s.priority.holder === A);
    destroy(game, target);
    expect([target, other].map((id) => zone(game, id))).toEqual(["graveyard", "battlefield"]);
  });
});

describe("Ketria", () => {
  it("puts the counter you choose on target creature you control as you planeswalk to it", () => {
    (["vigilance", "menace", "trample"] as const).forEach((keyword, mode) => {
      const { game, a } = beforeWalkingTo("Ketria");
      const [bears, elves] = [spawn(game, "Grizzly Bears"), spawn(game, "Llanowar Elves")];
      spawn(game, "Grizzly Bears", B);
      const watched = watchTargets(a, () => [bears]);
      pickModes(a, mode);
      roll(game, "planeswalker");
      expect([...watched.offered[0]].sort()).toEqual([bears, elves].sort());
      expect(game.state.objects[bears].counters).toEqual({ [keyword]: 1 });
      expect(keywords(game, bears).has(keyword)).toBe(true);
    });
  });

  it("does it at each player's upkeep, for a creature of theirs", () => {
    const { game, b } = on("Ketria");
    const theirs = spawn(game, "Grizzly Bears", B);
    pickTargets(b, theirs);
    pickModes(b, 1);
    nextUpkeep(game);
    expect(keywords(game, theirs).has("menace")).toBe(true);
  });

  it("exiles down to a nonland permanent card on chaos, onto the battlefield or into your hand", () => {
    for (const enters of [true, false]) {
      const { game, a } = beforeChaosOn("Ketria");
      const bears = toLibrary(game, "Grizzly Bears");
      const over = [toLibrary(game, "Lightning Bolt"), toLibrary(game, "Forest")];
      pickModes(a, ...(enters ? [0] : []));
      roll(game, "chaos");
      expect(zone(game, bears)).toBe(enters ? "battlefield" : "hand");
      expect(over.map((id) => zone(game, id))).toEqual(["exile", "exile"]);
    }
  });
});

describe("Kilnspire District", () => {
  it("adds {R} for each charge counter on it, one more each time", () => {
    const { game } = beforeWalkingTo("Kilnspire District");
    roll(game, "planeswalker");
    expect([counters(game, plane(game), "charge"), pool(game)]).toEqual([1, 1]);
    // Not on alice's second main phase; on bob's first, for bob.
    toStep(game, "postcombat-main");
    settle(game);
    expect([counters(game, plane(game), "charge"), pool(game)]).toEqual([1, 0]);
    nextTurn(game);
    settle(game);
    expect([counters(game, plane(game), "charge"), pool(game, A), pool(game, B)]).toEqual([2, 0, 2]);
  });

  it("deals the X you pay to any target on chaos, or nothing", () => {
    for (const pays of [true, false]) {
      const { game, a } = beforeChaosOn("Kilnspire District");
      settle(game);
      expect(pool(game)).toBe(1);
      const mountains = lands(game, "Mountain", 2);
      pickTargets(a, B);
      pickModes(a, ...(pays ? [0] : []));
      roll(game, "chaos");
      expect(life(game, B)).toBe(pays ? 17 : 20);
      expect(mountains.map((id) => game.state.objects[id].tapped)).toEqual([pays, pays]);
    }
  });
});

describe("Lair of the Ashen Idol", () => {
  const LAIR = "Lair of the Ashen Idol";

  it("has you sacrifice a creature at your upkeep, and planeswalks when you have none", () => {
    const { game, b } = beforeWalkingTo(LAIR);
    roll(game, "planeswalker");
    expect(faceUpNames(game)).toEqual([LAIR]);
    const mine = spawn(game, "Grizzly Bears");
    const [first, second] = [spawn(game, "Grizzly Bears", B), spawn(game, "Grizzly Bears", B)];
    b.chooseSacrificesFn = () => [second];
    nextUpkeep(game);
    expect([mine, first, second].map((id) => zone(game, id))).toEqual(["battlefield", "battlefield", "graveyard"]);
    expect(faceUpNames(game)).toEqual([LAIR]);
    destroy(game, mine);
    nextUpkeep(game);
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    expect(zone(game, first)).toBe("battlefield");
  });

  it("gives each of the target players a Zombie on chaos: some, all or none", () => {
    for (const picked of [[A, C], [A, B, C], []]) {
      const { game, a } = tableRolling(["planeswalker", "chaos"], ["Krosa", LAIR], { players: 3 });
      lands(game, "Wastes", 1);
      roll(game, "planeswalker");
      a.chooseTargetsFn = () => picked.map((player) => ({ kind: "player", player }) as const);
      roll(game, "chaos");
      expect([A, B, C].filter((p) => tokensNamed(game, "Zombie Token", p) === 1)).toEqual(picked);
    }
  });
});

describe("Selesnya Loft Gardens", () => {
  const LOFT = "Selesnya Loft Gardens";
  /** The types of mana `player` has, in order. */
  const mana = (game: Game, player: PlayerId = A): string =>
    game.state.players[player].manaPool
      .map((unit) => unit.type)
      .sort()
      .join("");

  it("doubles the tokens an effect creates, whoever's effect it is and whoever's tokens, until you planeswalk away", () => {
    const { game } = on(LOFT, { players: 3 });
    lands(game, "Plains", 4);
    cast(game, toHand(game, "Raise the Alarm"));
    expect(tokensNamed(game, "Soldier Token", A)).toBe(4);
    // Carol's spell on alice's turn, and the tokens it makes are bob's.
    lands(game, "Forest", 3, C);
    const [within, ring] = [toHand(game, "Beast Within", C), spawn(game, "Sol Ring", B)];
    game.dispatch({ type: "pass-priority", player: A });
    game.dispatch({ type: "pass-priority", player: B });
    cast(game, within, { player: C, targets: [ref(ring)] });
    expect([A, B, C].map((p) => tokensNamed(game, "3/3 Beast Token", p))).toEqual([0, 2, 0]);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    cast(game, toHand(game, "Raise the Alarm"));
    expect(tokensNamed(game, "Soldier Token", A)).toBe(6);
  });

  it("doubles on top of a Parallel Lives, its controller's tokens alone", () => {
    const { game } = on(LOFT);
    spawn(game, "Parallel Lives");
    for (const player of [A, B]) {
      game.debugApplyEffect(player, { kind: "create-token", token: "Soldier Token", count: 1 });
      settle(game);
    }
    expect([A, B].map((p) => tokensNamed(game, "Soldier Token", p))).toEqual([4, 2]);
  });

  it("doubles the counters an effect puts on anyone's permanent, or it enters with, until you planeswalk away", () => {
    const { game } = on(LOFT);
    lands(game, "Forest", 3);
    const theirs = spawn(game, "Grizzly Bears", B);
    cast(game, toHand(game, "Battlegrowth"), { targets: [ref(theirs)] });
    expect(counters(game, theirs)).toBe(2);
    const servant = toHand(game, "Servant of the Scale");
    cast(game, servant);
    expect(counters(game, servant)).toBe(2);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    cast(game, toHand(game, "Battlegrowth"), { targets: [ref(theirs)] });
    expect(counters(game, theirs)).toBe(3);
  });

  it("doubles no counter put as a cost, nor one put on a player (rule 614.16)", () => {
    const { game } = on(LOFT);
    const druid = spawn(game, "Devoted Druid", undefined, { tapped: true });
    activate(game, druid, 1);
    expect(counters(game, druid, "-1/-1")).toBe(1);
    lands(game, "Island", 3);
    cast(game, toHand(game, "Prologue to Phyresis"));
    expect(game.state.players[B].counters.poison).toBe(1);
  });

  it("has the permanent's controller say whether it or a Hardened Scales applies first (rule 616.1)", () => {
    const { game, a, b } = on(LOFT);
    spawn(game, "Hardened Scales", B);
    const bears = spawn(game, "Grizzly Bears", B);
    lands(game, "Forest", 1);
    const asked: string[][] = [];
    a.chooseReplacementOrderFn = () => {
      throw new Error("alice was asked");
    };
    b.chooseReplacementOrderFn = (_view, offer) => {
      asked.push(offer.options.map((o) => o.name).sort());
      return offer.options.findIndex((o) => o.name === LOFT);
    };
    cast(game, toHand(game, "Battlegrowth"), { targets: [ref(bears)] });
    expect(asked).toEqual([["Hardened Scales", LOFT]]);
    // One doubled and one more, where the other way round is four.
    expect(counters(game, bears)).toBe(3);
  });

  it("adds one more mana of a type your land made on chaos, none for a nonland or another's land", () => {
    const { game } = beforeChaosOn(LOFT);
    roll(game, "chaos");
    activate(game, spawn(game, "Mountain"), 0, { settle: false });
    expect(mana(game)).toBe("RR");
    // A land that made two types: one more of either, and of nothing else.
    const turf = spawn(game, "Gruul Turf");
    game.state.objects[turf].tapped = false;
    const ways = game.legalActions(A).flatMap((x) => (x.kind === "activate-ability" && x.source === turf ? [x.manaColors] : []));
    expect(ways).toEqual([["R"], ["G"]]);
    game.dispatch({ type: "activate-ability", player: A, source: turf, abilityIndex: 0, targets: [], manaColors: ["G"] });
    expect(mana(game)).toBe("GGRRR");
    // Not something that's no land, nor a land of bob's.
    activate(game, spawn(game, "Sol Ring"), 0, { settle: false });
    expect(mana(game)).toBe("CCGGRRR");
    const theirs = spawn(game, "Mountain", B);
    game.dispatch({ type: "pass-priority", player: A });
    activate(game, theirs, 0, { player: B, settle: false });
    expect(mana(game, B)).toBe("R");
  });

  it("goes on adding it on another plane, and stops with the turn", () => {
    const { game } = beforeChaosOn(LOFT);
    roll(game, "chaos");
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    // Two from the one Mountain pay for a {1}{R} spell.
    lands(game, "Mountain", 1);
    const piker = toHand(game, "Goblin Piker");
    cast(game, piker);
    expect(zone(game, piker)).toBe("battlefield");
    nextTurn(game);
    nextTurn(game);
    activate(game, spawn(game, "Mountain"), 0, { settle: false });
    expect(mana(game)).toBe("R");
  });

  it("has a face-up plane's other token replacements read too, each until it's turned face down", () => {
    const testPlane = (name: string, text: string, replacement: NonNullable<StaticAbility["replacement"]>) =>
      defineCard({ name, colors: [], types: ["plane"], text, static: [{ affects: { scope: "self" }, replacement, text }] });
    const registry = createDefaultRegistry()
      .register(
        testPlane("Test Pantry", "If you would create one or more tokens, instead create those tokens plus an additional Food token.", {
          event: "would-create-token",
          plusOneToken: "Food Token",
        }),
      )
      .register(
        testPlane("Test Kitchen", "If you would create one or more tokens, you may instead create that many Food tokens.", {
          event: "would-create-token",
          mayTokensInsteadOneOf: [{ token: "Food Token", text: "Create that many Food tokens" }],
        }),
      );
    const { game, a, b } = table({ registry, planarDeck: ["Test Pantry", "Test Kitchen", "Krosa"] });
    pickModes(a, 1);
    pickModes(b, 1);
    /** The Soldiers and the Foods that "create two Soldier tokens" makes `player`. */
    const made = (player: PlayerId): number[] => {
      const count = (): number[] => ["Soldier Token", "Food Token"].map((name) => tokensNamed(game, name, player));
      const before = count();
      game.debugApplyEffect(player, { kind: "create-token", token: "Soldier Token", count: 2 });
      settle(game);
      return count().map((n, i) => n - before[i]);
    };
    // "You" is alice, on her turn (rule 311.5).
    expect([made(A), made(B)]).toEqual([[2, 1], [2, 0]]);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect([made(A), made(B)]).toEqual([[0, 2], [2, 0]]);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    expect([made(A), made(B)]).toEqual([[2, 0], [2, 0]]);
  });
});

describe("The Aether Flues", () => {
  it("trades a creature you sacrifice for the first in your library, shuffling the rest back in", () => {
    const { game, a } = beforeWalkingTo("The Aether Flues");
    const elves = spawn(game, "Llanowar Elves");
    const bears = toLibrary(game, "Grizzly Bears");
    const bolt = toLibrary(game, "Lightning Bolt");
    const size = library(game).length;
    pickModes(a, 0);
    roll(game, "planeswalker");
    expect([elves, bears, bolt].map((id) => zone(game, id))).toEqual(["graveyard", "battlefield", "library"]);
    expect(library(game)).toHaveLength(size - 1);
  });

  it("reveals nothing if you don't sacrifice one", () => {
    const { game, a } = beforeWalkingTo("The Aether Flues");
    const elves = spawn(game, "Llanowar Elves");
    const bears = toLibrary(game, "Grizzly Bears");
    pickModes(a);
    roll(game, "planeswalker");
    expect([elves, bears].map((id) => zone(game, id))).toEqual(["battlefield", "library"]);
  });

  it("asks at each player's upkeep, about a creature of theirs, and does nothing for one with none", () => {
    const { game, a, b } = on("The Aether Flues");
    pickModes(a, 0);
    pickModes(b, 0);
    const elves = spawn(game, "Llanowar Elves", B);
    const bears = toLibrary(game, "Grizzly Bears", B);
    const mine = toLibrary(game, "Grizzly Bears");
    nextUpkeep(game);
    expect([elves, bears].map((id) => zone(game, id))).toEqual(["graveyard", "battlefield"]);
    nextUpkeep(game);
    expect(zone(game, mine)).toBe("library");
  });

  it("may put a creature card from your hand onto the battlefield on chaos", () => {
    for (const puts of [true, false]) {
      const { game, a } = beforeChaosOn("The Aether Flues");
      const bears = toHand(game, "Grizzly Bears");
      const seen = pickFromZone(a, ...(puts ? [bears] : []));
      roll(game, "chaos");
      expect(seen.offered).toEqual([bears]);
      expect(zone(game, bears)).toBe(puts ? "battlefield" : "hand");
    }
  });
});

describe("The Dining Car", () => {
  const investigate = (game: Game, player: PlayerId): ObjectId => {
    const had = named(game, "Clue Token", player);
    game.debugApplyEffect(player, { kind: "create-token", token: "Clue Token", count: 1, investigate: true });
    settle(game);
    return named(game, "Clue Token", player).find((id) => !had.includes(id))!;
  };
  /** Whether `player` could activate `source`'s first ability now. */
  const can = (game: Game, source: ObjectId, player = A): boolean =>
    game.canDispatch({ type: "activate-ability", player, source, abilityIndex: 0, targets: [] }) === null;

  it("gives each player a Food as you planeswalk to it, and none at an upkeep", () => {
    const { game } = beforeWalkingTo("The Dining Car", { players: 3 });
    const foods = (): number[] => [A, B, C].map((p) => tokensNamed(game, "Food Token", p));
    roll(game, "planeswalker");
    expect(foods()).toEqual([1, 1, 1]);
    nextUpkeep(game);
    expect(foods()).toEqual([1, 1, 1]);
  });

  it("takes one of your creatures with the least toughness at your upkeep, then investigates", () => {
    const { game, b } = on("The Dining Car");
    // Alice's own upkeep, on turn 1: no creature, and she investigated all the same.
    expect(tokensNamed(game, "Clue Token", A)).toBe(1);
    const elves = [spawn(game, "Llanowar Elves", B), spawn(game, "Llanowar Elves", B)];
    const bears = spawn(game, "Grizzly Bears", B);
    const mine = spawn(game, "Llanowar Elves");
    let offered: readonly ObjectId[] = [];
    b.chooseSacrificesFn = (_view, eligible) => {
      offered = eligible;
      return [elves[1]];
    };
    nextUpkeep(game);
    expect([...offered].sort()).toEqual([...elves].sort());
    expect([...elves, bears, mine].map((id) => zone(game, id))).toEqual([
      "battlefield",
      "graveyard",
      "battlefield",
      "battlefield",
    ]);
    expect([tokensNamed(game, "Clue Token", A), tokensNamed(game, "Clue Token", B)]).toEqual([1, 1]);
  });

  it("takes {2} off the abilities of your artifact tokens on chaos, one made later that turn too", () => {
    const { game } = beforeChaosOn("The Dining Car");
    settle(game);
    const [clue] = named(game, "Clue Token", A);
    expect(can(game, clue)).toBe(false);
    roll(game, "chaos");
    const held = hand(game).length;
    activate(game, clue);
    expect(hand(game)).toHaveLength(held + 1);
    expect(can(game, investigate(game, A))).toBe(true);
    // {4} less {2} would be payable: a nontoken artifact's ability isn't reduced.
    lands(game, "Wastes", 2);
    expect(can(game, spawn(game, "Jayemdae Tome"))).toBe(false);
    // Nor an opponent's token's.
    const theirs = investigate(game, B);
    game.dispatch({ type: "pass-priority", player: A });
    expect(game.state.priority.holder).toBe(B);
    expect(can(game, theirs, B)).toBe(false);
  });

  it("keeps the discount as you planeswalk away, and only for that turn", () => {
    const { game } = beforeChaosOn("The Dining Car");
    roll(game, "chaos");
    const [clue] = named(game, "Clue Token", A);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    expect(can(game, clue)).toBe(true);
    game.advanceUntil((s) => s.turn.number === 2 && s.priority.holder === A);
    expect(can(game, clue)).toBe(false);
  });

  it("reads such a discount off a face-up plane itself, for whoever's turn it is, until it's turned face down", () => {
    const DEPOT = "Test Depot";
    const text = "Activated abilities of artifacts you control cost {2} less to activate.";
    const registry = createDefaultRegistry().register(
      defineCard({
        name: DEPOT,
        colors: [],
        types: ["plane"],
        text,
        static: [
          {
            affects: { scope: "self" },
            abilityCostModification: { applies: { type: "artifact", controlledBy: "you" }, reduceGeneric: 2 },
            text,
          },
        ],
      }),
    );
    const { game } = table({ registry, planarDeck: [DEPOT, "Krosa"] });
    const [mine, theirs] = [investigate(game, A), investigate(game, B)];
    expect(can(game, mine)).toBe(true);
    nextTurn(game);
    expect(can(game, theirs, B)).toBe(true);
    game.dispatch({ type: "pass-priority", player: B });
    expect(game.state.priority.holder).toBe(A);
    expect(can(game, mine)).toBe(false);
    nextTurn(game);
    expect(can(game, mine)).toBe(true);
    game.debugApplyEffect(A, { kind: "planeswalk" });
    settle(game);
    expect(faceUpNames(game)).toEqual(["Krosa"]);
    expect(can(game, mine)).toBe(false);
  });
});

describe("The Maelstrom", () => {
  /** Walk to The Maelstrom with `card` on top of alice's library, answering its two questions. */
  const walk = (card: string, ...answers: readonly boolean[]) => {
    const { game, a } = beforeWalkingTo("The Maelstrom");
    const top = toLibrary(game, card);
    const left = [...answers];
    a.chooseModesFn = () => (left.shift() === true ? [0] : []);
    roll(game, "planeswalker");
    const order = library(game);
    const at = order[0] === top ? "top" : order[order.length - 1] === top ? "bottom" : zone(game, top);
    return { at, left };
  };

  it("may put a revealed permanent card onto the battlefield, a land too", () => {
    for (const card of ["Grizzly Bears", "Forest"]) {
      expect(walk(card, true, true)).toEqual({ at: "battlefield", left: [] });
    }
  });

  it("puts a revealed card it didn't put onto the battlefield on the bottom of your library", () => {
    expect(walk("Grizzly Bears", true, false)).toEqual({ at: "bottom", left: [] });
    // An instant is never offered the battlefield; an Aura is, and has nothing to enchant.
    expect(walk("Lightning Bolt", true, true)).toEqual({ at: "bottom", left: [true] });
    expect(walk("Pacifism", true, true)).toEqual({ at: "bottom", left: [] });
    // One you don't reveal stays where it is.
    expect(walk("Grizzly Bears", false, true)).toEqual({ at: "top", left: [true] });
  });

  it("asks at each player's upkeep, about their own library", () => {
    const { game, b } = on("The Maelstrom");
    const bears = toLibrary(game, "Grizzly Bears", B);
    pickModes(b, 0);
    nextUpkeep(game);
    expect(zone(game, bears)).toBe("battlefield");
    expect(game.state.objects[bears].controller).toBe(B);
  });

  it("returns target permanent card from your graveyard on chaos, a land too", () => {
    const { game, a } = beforeChaosOn("The Maelstrom");
    const forest = toGraveyard(game, "Forest");
    const ring = toGraveyard(game, "Sol Ring");
    toGraveyard(game, "Lightning Bolt");
    toGraveyard(game, "Grizzly Bears", B);
    const watched = watchTargets(a, () => [forest]);
    roll(game, "chaos");
    expect([...watched.offered[0]].sort()).toEqual([forest, ring].sort());
    expect(zone(game, forest)).toBe("battlefield");
  });
});

describe("The Pyramid of Mars", () => {
  it("surveils 2 as you planeswalk to it, and for each player at their upkeep", () => {
    const { game, a, b } = beforeWalkingTo("The Pyramid of Mars");
    const bolt = toLibrary(game, "Lightning Bolt");
    const bears = toLibrary(game, "Grizzly Bears");
    const seen: { mode: string; cards: string[] }[] = [];
    for (const seat of [a, b]) {
      seat.chooseScryFn = (view, cards, mode) => {
        seen.push({ mode, cards: cards.map((id) => view.state.objects[id].cardName).sort() });
        return cards.filter((id) => view.state.objects[id].cardName === "Lightning Bolt");
      };
    }
    roll(game, "planeswalker");
    expect(zone(game, bolt)).toBe("graveyard");
    expect(zone(game, bears)).toBe("library");
    const theirs = toLibrary(game, "Lightning Bolt", B);
    nextUpkeep(game);
    expect(zone(game, theirs)).toBe("graveyard");
    expect(seen).toEqual([
      { mode: "surveil", cards: ["Grizzly Bears", "Lightning Bolt"] },
      { mode: "surveil", cards: ["Lightning Bolt", "Wastes"] },
    ]);
  });

  it("returns target creature card from your graveyard to the battlefield on chaos", () => {
    const { game, a } = beforeChaosOn("The Pyramid of Mars");
    const [bears, elves] = [toGraveyard(game, "Grizzly Bears"), toGraveyard(game, "Llanowar Elves")];
    toGraveyard(game, "Sol Ring");
    const watched = watchTargets(a, () => [bears]);
    roll(game, "chaos");
    expect([...watched.offered[0]].sort()).toEqual([bears, elves].sort());
    expect([bears, elves].map((id) => zone(game, id))).toEqual(["battlefield", "graveyard"]);
  });
});
