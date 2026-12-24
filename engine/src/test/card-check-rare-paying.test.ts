import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, activate, cast, counters, lands, life, nextTurn, pickTargets, ref, settle, spawn, table, toGraveyard, toHand, toLibrary, watchTargets, zone } from "./harness.js";

/**
 * Rare slips in casting and paying: faults found when the most played cards were
 * read against their official text and rulings (2026-12-23 and 24).
 */
type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;
/** The ways to cast `card` that `player` is offered now. */
const castsOf = (game: Game, card: ObjectId, player: PlayerId = A): CastOffer[] =>
  game.legalActions(player).filter((o): o is CastOffer => o.kind === "cast-spell" && o.card === card);

describe("a land's mana that comes at a price is taken only where its other mana won't do", () => {
  /** `land` in a red and green deck, beside `others`. */
  const board = (land: string, ...others: string[]): { game: Game; id: ObjectId } => {
    const { game } = table({ commanders: ["Xenagos, God of Revels"], life: 20 });
    for (const other of others) spawn(game, other);
    return { game, id: spawn(game, land) };
  };
  const pays = (game: Game, spell: string): void => void cast(game, toHand(game, spell));

  it("Dryad of the Ilysian Grove: Grove of the Burnwillows pays {G} as the Forest it is, and no opponent gains life", () => {
    const { game } = board("Grove of the Burnwillows", "Dryad of the Ilysian Grove");
    pays(game, "Llanowar Elves");
    expect(life(game, B)).toBe(20);
  });

  it("Yavimaya, Cradle of Growth and Chromatic Lantern do the same; the Grove's own {R} still pays where nothing else makes it", () => {
    for (const other of ["Yavimaya, Cradle of Growth", "Chromatic Lantern"]) {
      const { game } = board("Grove of the Burnwillows", other);
      for (const id of game.state.zones.shared.battlefield) if (game.state.objects[id].cardName === other) game.state.objects[id].tapped = true;
      pays(game, "Llanowar Elves");
      expect(life(game, B)).toBe(20);
    }
    const { game } = board("Grove of the Burnwillows");
    pays(game, "Goblin Guide");
    expect(life(game, B)).toBe(21);
  });

  it("generic mana comes off the land's {C}: Grove of the Burnwillows, Mogg Hollows", () => {
    const grove = board("Grove of the Burnwillows");
    pays(grove.game, "Sol Ring");
    expect(life(grove.game, B)).toBe(20);
    const hollows = board("Mogg Hollows");
    pays(hollows.game, "Sol Ring");
    expect(hollows.game.state.objects[hollows.id].tapped).toBe(true);
    expect(hollows.game.state.objects[hollows.id].skipsUntapOf).toBeUndefined();
  });

  it("Timberline Ridge gets no depletion counter as a Forest", () => {
    const { game, id } = board("Timberline Ridge", "Dryad of the Ilysian Grove");
    pays(game, "Llanowar Elves");
    expect(counters(game, id, "depletion")).toBe(0);
  });
});

describe("hexproof from a quality is hexproof to what targets as though there were none (rule 702.11e)", () => {
  /** Priority passed until `player` has it. */
  const give = (game: Game, player: PlayerId): void => {
    for (let i = 0; i < 8; i += 1) {
      const { holder } = game.state.priority;
      if (holder === null || holder === player) return;
      game.dispatch({ type: "pass-priority", player: holder });
    }
  };
  /** Bob's Murder at alice's creature, which has hexproof from blue and from black (Veil of Summer), with bob's `permanent` out. */
  const murder = (permanent: string | null): { game: Game; bears: ObjectId; at: Parameters<Game["dispatch"]>[0] } => {
    const { game } = table();
    lands(game, "Forest", 1);
    lands(game, "Swamp", 4, B);
    const bears = spawn(game, "Grizzly Bears");
    const other = permanent === null ? null : spawn(game, permanent, B);
    cast(game, toHand(game, "Veil of Summer"));
    give(game, B);
    if (other !== null && permanent === "Detection Tower") {
      activate(game, other, 1, { player: B });
      give(game, B);
    }
    return { game, bears, at: { type: "cast-spell", player: B, card: toHand(game, "Murder", B), targets: [ref(bears)] } };
  };

  it("Veil of Summer: Murder may be aimed at the creature by an opponent with Nowhere to Run, Kaya, Glaring Spotlight or a used Detection Tower", () => {
    for (const permanent of ["Nowhere to Run", "Kaya, Bane of the Dead", "Glaring Spotlight", "Detection Tower"]) {
      const { game, bears, at } = murder(permanent);
      expect([permanent, game.canDispatch(at)]).toEqual([permanent, null]);
      game.dispatch(at);
      settle(game);
      expect(zone(game, bears)).toBe("graveyard");
    }
    const without = murder(null);
    expect(without.game.canDispatch(without.at)).not.toBeNull();
  });

  it("Veil of Summer: Vampire's Kiss may be aimed at the player by an opponent with Kaya, and Knight of Grace is no safer than with hexproof", () => {
    const { game } = table();
    nextTurn(game);
    lands(game, "Forest", 1);
    lands(game, "Swamp", 6, B);
    const knight = spawn(game, "Knight of Grace");
    const kill = { type: "cast-spell", player: B, card: toHand(game, "Murder", B), targets: [ref(knight)] } as const;
    expect(game.canDispatch(kill)).not.toBeNull();
    spawn(game, "Kaya, Bane of the Dead", B);
    expect(game.canDispatch(kill)).toBeNull();
    give(game, A);
    cast(game, toHand(game, "Veil of Summer"));
    give(game, B);
    cast(game, toHand(game, "Vampire's Kiss", B), { player: B, targets: [ref(A)] });
    expect(life(game, A)).toBe(18);
  });

  it("but what can't be the target of blue or black spells isn't hexproof: Kaya changes nothing there", () => {
    const { game } = table();
    nextTurn(game);
    lands(game, "Swamp", 6, B);
    const spider = spawn(game, "Karplusan Strider");
    spawn(game, "Kaya, Bane of the Dead", B);
    expect(game.canDispatch({ type: "cast-spell", player: B, card: toHand(game, "Murder", B), targets: [ref(spider)] })).not.toBeNull();
  });
});

describe("a spell off the top of the library whose X can't be 0", () => {
  const kicked = (game: Game, card: ObjectId): (number | undefined)[] => castsOf(game, card).filter((o) => o.kicked === true).map((o) => o.xCost?.minX);

  it("The Reality Chip, Augur of Autumn and Future Sight: Thieving Skydiver is offered kicked, as from the hand", () => {
    for (const [from, ...others] of [["The Reality Chip"], ["Augur of Autumn", "Storm Crow", "Serra Angel"], ["Future Sight"]]) {
      const { game } = table();
      lands(game, "Island", 9);
      const bears = spawn(game, "Grizzly Bears");
      const source = spawn(game, from);
      for (const other of others) spawn(game, other);
      spawn(game, "Sol Ring", B);
      if (from === "The Reality Chip") activate(game, source, 0, { targets: [ref(bears)] });
      expect([from, kicked(game, toHand(game, "Thieving Skydiver"))]).toEqual([from, [1]]);
      const top = toLibrary(game, "Thieving Skydiver");
      expect(castsOf(game, top).length).toBe(2);
      expect([from, kicked(game, top)]).toEqual([from, [1]]);
    }
  });

  it("Mind Grind is offered there at X = 1 or more", () => {
    const { game } = table();
    lands(game, "Island", 3);
    lands(game, "Swamp", 2);
    spawn(game, "Future Sight");
    const top = toLibrary(game, "Mind Grind");
    expect(castsOf(game, top).map((o) => [o.xCost?.minX, o.xCost?.maxX])).toEqual([[1, 3]]);
  });
});

describe("a spell given a new target is what was cast, not the whole card (rules 115.7a, 709.3b, 715.3b)", () => {
  it("Imp's Mischief: Ice is a blue spell, and can be sent to a creature with protection from red", () => {
    const { game, a } = table();
    lands(game, "Island", 2, B);
    lands(game, "Swamp", 2);
    const giant = spawn(game, "Hill Giant");
    const knight = spawn(game, "Silver Knight", B);
    const ice = toHand(game, "Fire // Ice", B);
    const mischief = toHand(game, "Imp's Mischief");
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, ice, { player: B, face: 2, targets: [ref(giant)], settle: false });
    game.dispatch({ type: "pass-priority", player: B });
    const seen = watchTargets(a, ([slot]) => [slot.includes(knight) ? knight : slot[0]]);
    cast(game, mischief, { targets: [ref(ice)] });
    expect(seen.offered[0]).toContain(knight);
    expect(game.state.objects[knight].tapped).toBe(true);
  });

  it("Imp's Mischief: Rip the Seams is a white spell, and stays where a creature with protection from white is all there is", () => {
    const { game } = table();
    lands(game, "Plains", 3, B);
    lands(game, "Swamp", 2);
    const giant = spawn(game, "Hill Giant", A, { tapped: true });
    const knight = spawn(game, "Black Knight", B, { tapped: true });
    const rip = toHand(game, "Threadbind Clique", B);
    const mischief = toHand(game, "Imp's Mischief");
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, rip, { player: B, face: 1, targets: [ref(giant)], settle: false });
    game.dispatch({ type: "pass-priority", player: B });
    cast(game, mischief, { targets: [ref(rip)] });
    expect([zone(game, knight), zone(game, giant)]).toEqual(["battlefield", "graveyard"]);
  });
});

describe("a spell cast from a graveyard isn't a card there for itself to target (rules 115.5, 601.2a)", () => {
  it("Snapcaster Mage: Regrowth, alone in the graveyard, can't return itself", () => {
    const { game, a } = table();
    const regrowth = toGraveyard(game, "Regrowth");
    lands(game, "Island", 2);
    lands(game, "Forest", 4);
    pickTargets(a, regrowth);
    cast(game, toHand(game, "Snapcaster Mage"));
    const at = (target: ObjectId): Parameters<Game["dispatch"]>[0] => ({ type: "cast-spell", player: A, card: regrowth, targets: [ref(target)], via: "flashback" });
    expect(castsOf(game, regrowth)).toEqual([]);
    expect(game.canDispatch(at(regrowth))).not.toBeNull();
    const elves = toGraveyard(game, "Llanowar Elves");
    expect(castsOf(game, regrowth).map((o) => o.targetOptions)).toEqual([[[ref(elves)]]]);
    expect(game.canDispatch(at(elves))).toBeNull();
  });

  it("Conduit of Worlds: Alter Fate, the Adventure of Order of Midnight, isn't offered with no other creature card to return", () => {
    for (const others of [[], ["Grizzly Bears"]]) {
      const { game, a } = table();
      const conduit = spawn(game, "Conduit of Worlds");
      lands(game, "Swamp", 6);
      for (const other of others) toGraveyard(game, other);
      const order = toGraveyard(game, "Order of Midnight");
      let names: string[] = [];
      a.chooseCastNowFn = (_view, offered) => {
        names = offered.casts.map((x) => x.cardName);
        return null;
      };
      activate(game, conduit, 0, { targets: [ref(order)] });
      expect(names).toEqual(others.length === 0 ? ["Order of Midnight"] : ["Order of Midnight", "Alter Fate"]);
    }
  });
});

describe("an ability that costs less, its {2/U} symbols paid with generic mana (rules 107.4e, 601.2f)", () => {
  /** Whether Tazri, Beacon of Unity's {2/U}{2/B}{2/R}{2/G} is offered with `n` Wastes beside `others`, and activates. */
  const tazri = (n: number, ...others: string[]): boolean => {
    const { game } = table();
    for (const other of others) spawn(game, other);
    const source = spawn(game, "Tazri, Beacon of Unity");
    const wastes = lands(game, "Wastes", n);
    const at = { type: "activate-ability", player: A, source, abilityIndex: 0, targets: [] } as const;
    const offered = game.legalActions(A).some((o) => o.kind === "activate-ability" && o.source === source);
    expect(game.canDispatch(at) === null).toBe(offered);
    if (offered) {
      game.dispatch(at);
      expect(wastes.every((id) => game.state.objects[id].tapped)).toBe(true);
    }
    return offered;
  };

  it("Training Grounds, Heartstone and Biomancer's Familiar: Tazri's {8} is that much less, and never less than one mana", () => {
    expect([7, 8].map((n) => tazri(n))).toEqual([false, true]);
    expect([5, 6].map((n) => tazri(n, "Training Grounds"))).toEqual([false, true]);
    expect([6, 7].map((n) => tazri(n, "Heartstone"))).toEqual([false, true]);
    expect([5, 6].map((n) => tazri(n, "Biomancer's Familiar"))).toEqual([false, true]);
    expect([0, 1].map((n) => tazri(n, ...Array<string>(4).fill("Training Grounds")))).toEqual([false, true]);
  });
});
