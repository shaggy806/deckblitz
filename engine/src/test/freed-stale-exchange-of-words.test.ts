/**
 * The freed-card queue's stale records, re-read: cards whose every recorded
 * need was built after their triage.
 */
import { describe, expect, it } from "vitest";

import type { Action } from "../actions.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { TargetRef } from "../target.js";
import {
  A,
  B,
  activate,
  cast,
  counters,
  enter,
  graveyard,
  keywords,
  lands,
  nextTurn,
  pickFromZone,
  pickModes,
  pickTargets,
  ref,
  settle,
  spawn,
  table,
  toHand,
  toLibrary,
  zone,
} from "./harness.js";

const EXTRAS = ["via", "graveyardGrant", "face", "free", "kicked"];

const offered = (game: Game, card: ObjectId, player: PlayerId = A) =>
  game.legalActions(player).find((o) => o.kind === "cast-spell" && o.card === card) as
    | (Record<string, unknown> & { kind: string })
    | undefined;

function castOffered(game: Game, card: ObjectId, player: PlayerId = A): void {
  const offer = offered(game, card, player);
  if (offer === undefined) throw new Error("not offered");
  const extra = Object.fromEntries(EXTRAS.filter((k) => offer[k] !== undefined).map((k) => [k, offer[k]]));
  game.dispatch({ type: "cast-spell", player, card, targets: [], ...extra } as Action);
  settle(game);
}

/** Bob casts `name` in his main phase; Alice answers with Thranduil's Decree. */
function decreeOn(game: Game, name: string, targets: readonly TargetRef[] = []): ObjectId {
  nextTurn(game);
  lands(game, "Taiga", 3, B);
  lands(game, "Island", 6);
  const spell = toHand(game, name, B);
  cast(game, spell, { player: B, targets, settle: false });
  game.dispatch({ type: "pass-priority", player: B });
  cast(game, toHand(game, "Thranduil's Decree"), { targets: [ref(spell)] });
  return spell;
}

describe("Thranduil's Decree", () => {
  it("a permanent spell is exiled, and its counterer may cast it free while it stays there", () => {
    const { game } = table();
    const bears = decreeOn(game, "Grizzly Bears");
    expect(zone(game, bears)).toBe("exile");
    // Bob's: no permission for him.
    expect(offered(game, bears, B)).toBeUndefined();
    nextTurn(game);
    const untapped = (): number =>
      game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].controller === A && !game.state.objects[id].tapped).length;
    const before = untapped();
    castOffered(game, bears);
    expect(zone(game, bears)).toBe("battlefield");
    expect(game.state.objects[bears].controller).toBe(A);
    // Without paying its mana cost: no land was tapped, and the Bears are here untapped.
    expect(untapped()).toBe(before + 1);
  });

  it("a nonpermanent spell goes to its owner's graveyard, and nobody may cast it", () => {
    const { game } = table();
    const bolt = decreeOn(game, "Lightning Bolt", [ref(A)]);
    expect(zone(game, bolt)).toBe("graveyard");
    expect(graveyard(game, B)).toContain(bolt);
    expect(game.state.objects[bolt].playPermission).toBeUndefined();
    nextTurn(game);
    expect(offered(game, bolt)).toBeUndefined();
  });
});

describe("Mana Web", () => {
  const tapped = (game: Game, id: ObjectId): boolean => game.state.objects[id].tapped === true;
  /** Bob's turn, his lands out, Alice's Mana Web on the battlefield. */
  function board() {
    const { game } = table();
    spawn(game, "Mana Web");
    const [alicesMountain] = lands(game, "Mountain", 1);
    nextTurn(game);
    const [mountain] = lands(game, "Mountain", 1, B);
    const [taiga] = lands(game, "Taiga", 1, B);
    const [forest] = lands(game, "Forest", 1, B);
    const [island] = lands(game, "Island", 1, B);
    return { game, alicesMountain, mountain, taiga, forest, island };
  }

  it("tapping a Mountain taps that player's lands that could produce {R}, and no other", () => {
    const { game, alicesMountain, mountain, taiga, forest, island } = board();
    activate(game, mountain, 0, { player: B, settle: false });
    expect(game.state.zones.shared.stack).toHaveLength(1);
    settle(game);
    expect(tapped(game, taiga)).toBe(true);
    expect(tapped(game, forest)).toBe(false);
    expect(tapped(game, island)).toBe(false);
    expect(tapped(game, alicesMountain)).toBe(false);
    // Tapped by the ability: no mana for them (the ruling).
    expect(game.state.players[B].manaPool.length).toBe(1);
  });

  it("every type the land could produce, by any of its abilities, not only the one used (the ruling)", () => {
    const { game, mountain, taiga, forest, island } = board();
    activate(game, taiga, 0, { player: B });
    expect(tapped(game, mountain)).toBe(true);
    expect(tapped(game, forest)).toBe(true);
    expect(tapped(game, island)).toBe(false);
  });

  it("the land read as it last existed when it has left before the trigger resolves (rule 608.2h)", () => {
    const { game, mountain, taiga, forest, island } = board();
    activate(game, forest, 0, { player: B, settle: false });
    game.debugMove(forest, "graveyard");
    settle(game);
    expect(tapped(game, taiga)).toBe(true);
    expect(tapped(game, mountain)).toBe(false);
    expect(tapped(game, island)).toBe(false);
  });

  it("its controller's own lands don't trigger it", () => {
    const { game } = table();
    spawn(game, "Mana Web");
    const [mountain] = lands(game, "Mountain", 1);
    const [taiga] = lands(game, "Taiga", 1);
    activate(game, mountain, 0, { settle: false });
    expect(game.state.zones.shared.stack).toHaveLength(0);
    expect(tapped(game, taiga)).toBe(false);
  });
});

describe("Search the City", () => {
  const exiledWith = (game: Game, source: ObjectId): ObjectId[] =>
    game.state.zones.shared.exile.filter((id) => game.state.objects[id].exiledWith?.source === source);

  it("exiles five; playing a card of one's name puts one back into hand, and it stays while any are left", () => {
    const { game, a } = table();
    const names = ["Grizzly Bears", "Island", "Lightning Bolt", "Ornithopter", "Llanowar Elves"];
    const top = names.map((name) => toLibrary(game, name));
    const city = enter(game, "Search the City");
    expect(exiledWith(game, city).sort()).toEqual([...top].sort());
    const thopter = top[names.indexOf("Ornithopter")];
    const offered = pickFromZone(a, thopter);
    cast(game, toHand(game, "Ornithopter"));
    // Only the exiled cards with the played card's name.
    expect(offered.offered).toEqual([thopter]);
    expect(zone(game, thopter)).toBe("hand");
    expect(zone(game, city)).toBe("battlefield");
    // A land played counts as playing a card (the ruling).
    const island = top[names.indexOf("Island")];
    pickFromZone(a, island);
    game.dispatch({ type: "play-land", player: A, card: toHand(game, "Island") });
    settle(game);
    expect(zone(game, island)).toBe("hand");
    // A card of no exiled name does nothing.
    cast(game, toHand(game, "Memnite"));
    expect(exiledWith(game, city)).toHaveLength(3);
  });

  it("emptied, it's sacrificed and you take an extra turn", () => {
    const { game, a } = table();
    game.state.zones.perPlayer[A].library.length = 0;
    const thopter = toLibrary(game, "Ornithopter");
    const city = enter(game, "Search the City");
    expect(exiledWith(game, city)).toEqual([thopter]);
    pickFromZone(a, thopter);
    cast(game, toHand(game, "Ornithopter"));
    expect(zone(game, thopter)).toBe("hand");
    expect(zone(game, city)).toBe("graveyard");
    expect(game.state.extraTurns).toEqual([A]);
  });

  it("declining leaves the card exiled, and nothing is sacrificed", () => {
    const { game, a } = table();
    game.state.zones.perPlayer[A].library.length = 0;
    const thopter = toLibrary(game, "Ornithopter");
    const city = enter(game, "Search the City");
    pickFromZone(a);
    cast(game, toHand(game, "Ornithopter"));
    expect(zone(game, thopter)).toBe("exile");
    expect(zone(game, city)).toBe("battlefield");
    expect(game.state.extraTurns ?? []).toEqual([]);
  });
});

describe("Swindler's Scheme", () => {
  /** Bob, on his turn, casts Grizzly Bears from his hand. */
  function bobCastsBears(game: Game): ObjectId {
    nextTurn(game);
    lands(game, "Forest", 2, B);
    const bears = toHand(game, "Grizzly Bears", B);
    cast(game, bears, { player: B });
    return bears;
  }

  it("a revealed creature counters the creature spell, and its caster may cast the revealed card free", () => {
    const { game, a, b } = table();
    spawn(game, "Swindler's Scheme");
    const wurm = toLibrary(game, "Craw Wurm");
    pickModes(a, 0);
    let offeredTo: readonly ObjectId[] = [];
    b.chooseCastNowFn = (_v, offer) => {
      offeredTo = offer.cards;
      return offer.casts.length === 0 ? null : { type: "cast-spell", player: B, card: wurm, targets: [], via: "effect", free: true };
    };
    const bears = bobCastsBears(game);
    expect(offeredTo).toEqual([wurm]);
    expect(zone(game, bears)).toBe("graveyard");
    expect(zone(game, wurm)).toBe("battlefield");
    expect(game.state.objects[wurm].controller).toBe(B);
    expect(game.state.objects[wurm].owner).toBe(A);
  });

  it("a revealed card of no shared type does nothing", () => {
    const { game, a } = table();
    spawn(game, "Swindler's Scheme");
    const island = toLibrary(game, "Island");
    pickModes(a, 0);
    const bears = bobCastsBears(game);
    expect(zone(game, bears)).toBe("battlefield");
    expect(zone(game, island)).toBe("library");
  });

  it("not revealing does nothing", () => {
    const { game, a } = table();
    spawn(game, "Swindler's Scheme");
    toLibrary(game, "Craw Wurm");
    pickModes(a);
    const bears = bobCastsBears(game);
    expect(zone(game, bears)).toBe("battlefield");
  });
});

const faceName = (game: Game, id: ObjectId): string => {
  const object = game.state.objects[id];
  return object.faces?.[object.face ?? 0] ?? object.cardName;
};

describe("Blaster, Combat DJ // Blaster, Morale Booster", () => {
  it("other nontoken artifact creatures you control enter with modular 1's counter; a token and Blaster itself don't", () => {
    const { game } = table();
    const blaster = spawn(game, "Blaster, Combat DJ");
    const thopter = toHand(game, "Ornithopter");
    cast(game, thopter);
    expect(counters(game, thopter)).toBe(1);
    expect(counters(game, blaster)).toBe(0);
    game.debugApplyEffect(A, { kind: "create-token", token: "Thopter Token", count: 1 }, []);
    settle(game);
    const token = game.state.zones.shared.battlefield.find((id) => game.state.objects[id].isToken);
    expect(token).toBeDefined();
    expect(counters(game, token as ObjectId)).toBe(0);
  });

  it("a granted modular's dies trigger moves the counters — also when Blaster dies with it (the ruling)", () => {
    const { game, a } = table();
    spawn(game, "Blaster, Combat DJ");
    const thopter = toHand(game, "Ornithopter");
    cast(game, thopter);
    const bobs = spawn(game, "Ornithopter", B);
    pickModes(a, 0);
    pickTargets(a, bobs);
    game.debugApplyEffect(A, { kind: "destroy-all", filter: { type: "creature", controlledBy: "you" } }, []);
    settle(game);
    expect(zone(game, thopter)).toBe("graveyard");
    expect(counters(game, bobs)).toBe(1);
  });

  it("converts when you put +1/+1 counters on it; the back face moves X of them, gives haste and converts back once empty", () => {
    const { game } = table();
    const blaster = spawn(game, "Blaster, Combat DJ");
    game.debugApplyEffect(A, { kind: "add-counter", target: 0, counter: "+1/+1", amount: 2 }, [ref(blaster)]);
    settle(game);
    expect(faceName(game, blaster)).toBe("Blaster, Morale Booster");
    const thopter = spawn(game, "Ornithopter", A, { sick: true });
    lands(game, "Taiga", 2);
    activate(game, blaster, 0, { x: 1, targets: [ref(thopter)] });
    expect(counters(game, thopter)).toBe(1);
    expect(counters(game, blaster)).toBe(1);
    expect(keywords(game, thopter).has("haste")).toBe(true);
    expect(faceName(game, blaster)).toBe("Blaster, Morale Booster");
    nextTurn(game);
    nextTurn(game);
    lands(game, "Taiga", 2);
    // X more than it has: all of them move (the ruling), and it converts.
    activate(game, blaster, 0, { x: 2, targets: [ref(thopter)] });
    expect(counters(game, thopter)).toBe(2);
    expect(counters(game, blaster)).toBe(0);
    expect(faceName(game, blaster)).toBe("Blaster, Combat DJ");
  });

  it("cast converted, it enters as Morale Booster with modular 3's counters", () => {
    const { game } = table();
    lands(game, "Taiga", 3);
    const blaster = toHand(game, "Blaster, Combat DJ");
    const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === blaster && o.face === 1);
    expect(offer).toBeDefined();
    if (offer?.kind !== "cast-spell") return;
    const { kind: _kind, ...fields } = offer;
    game.dispatch({ ...fields, type: "cast-spell", player: A, card: blaster, targets: [] } as Action);
    settle(game);
    expect(faceName(game, blaster)).toBe("Blaster, Morale Booster");
    expect(counters(game, blaster)).toBe(3);
  });
});
