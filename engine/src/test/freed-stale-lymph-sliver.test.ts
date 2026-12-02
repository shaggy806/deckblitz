/**
 * Freed-queue cards authored on machinery already built.
 *
 * Lymph Sliver: "All Sliver creatures have absorb 1" — a granted static
 * prevention (rule 702.64a), one instance per Lymph Sliver (702.64c), each
 * source's damage prevented separately (702.64b), gone with a Sliver's
 * abilities.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";

import { A, B, C, activate, attack, cast, hand, lands, life, ref, settle, spawn, table, toHand, toStep } from "./harness.js";

const marked = (game: Game, id: ObjectId): number => game.state.objects[id].damageMarked;

describe("Lymph Sliver", () => {
  it("prevents 1 of a spell's damage to each Sliver, any controller's, and none to others", () => {
    const { game } = table();
    lands(game, "Mountain", 1);
    const sliver = spawn(game, "Lymph Sliver", A);
    const bobsSliver = spawn(game, "Sliver Construct", B);
    const bears = spawn(game, "Grizzly Bears", B);
    cast(game, toHand(game, "Shock"), { targets: [ref(sliver)] });
    expect(marked(game, sliver)).toBe(1);
    lands(game, "Mountain", 1);
    cast(game, toHand(game, "Shock"), { targets: [ref(bobsSliver)] });
    expect(marked(game, bobsSliver)).toBe(1);
    lands(game, "Mountain", 1);
    cast(game, toHand(game, "Shock"), { targets: [ref(bears)] });
    expect(game.state.objects[bears].zone).toBe("graveyard");
  });

  it("two Lymph Slivers give two instances: 2 prevented", () => {
    const { game } = table();
    lands(game, "Mountain", 3);
    const one = spawn(game, "Lymph Sliver", A);
    spawn(game, "Lymph Sliver", A);
    cast(game, toHand(game, "Lightning Bolt"), { targets: [ref(one)] });
    expect(marked(game, one)).toBe(1);
  });

  it("prevents 1 from each of two blockers' combat damage", () => {
    const { game, a, b } = table();
    const sliver = spawn(game, "Lymph Sliver", A);
    const x = spawn(game, "Grizzly Bears", B);
    const y = spawn(game, "Grizzly Bears", B);
    b.declareBlockersFn = () => [
      { blocker: x, attacker: sliver },
      { blocker: y, attacker: sliver },
    ];
    attack(game, a, [sliver]);
    // 2 + 2, less 1 from each source.
    expect(marked(game, sliver)).toBe(2);
    expect(game.state.objects[sliver].zone).toBe("battlefield");
  });

  it("a Sliver that loses all its abilities loses absorb", () => {
    const { game } = table();
    lands(game, "Mountain", 1);
    const sliver = spawn(game, "Lymph Sliver", A);
    const other = spawn(game, "Sliver Construct", A);
    game.debugApplyEffect(B, { kind: "become", loseAbilities: true, target: 0, duration: "end-of-turn" }, [ref(other)]);
    cast(game, toHand(game, "Shock"), { targets: [ref(other)] });
    expect(game.state.objects[other].zone).toBe("graveyard");
    expect(marked(game, sliver)).toBe(0);
  });
});

describe("Touch of Moonglove", () => {
  it("a creature that creature dealt damage dies: its controller loses 2, even as the target dies too", () => {
    const { game, a, b } = table();
    lands(game, "Swamp", 1);
    const bears = spawn(game, "Grizzly Bears", A);
    const blocker = spawn(game, "Grizzly Bears", B);
    cast(game, toHand(game, "Touch of Moonglove"), { targets: [ref(bears)] });
    b.declareBlockersFn = () => [{ blocker, attacker: bears }];
    attack(game, a, [bears]);
    expect(game.state.objects[blocker].zone).toBe("graveyard");
    expect(game.state.objects[bears].zone).toBe("graveyard");
    expect(life(game, B)).toBe(18);
    expect(life(game, A)).toBe(20);
  });

  it("a creature another source dealt damage to dies: nothing", () => {
    const { game } = table();
    lands(game, "Swamp", 1);
    lands(game, "Mountain", 1);
    const bears = spawn(game, "Grizzly Bears", A);
    const other = spawn(game, "Grizzly Bears", B);
    cast(game, toHand(game, "Touch of Moonglove"), { targets: [ref(bears)] });
    cast(game, toHand(game, "Shock"), { targets: [ref(other)] });
    expect(game.state.objects[other].zone).toBe("graveyard");
    expect(life(game, B)).toBe(20);
  });

  it("lapses at end of turn", () => {
    const { game, a, b } = table();
    lands(game, "Swamp", 1);
    lands(game, "Mountain", 1, B);
    const bears = spawn(game, "Grizzly Bears", A);
    const blocker = spawn(game, "Hill Giant", B);
    cast(game, toHand(game, "Touch of Moonglove"), { targets: [ref(bears)] });
    game.debugApplyEffect(B, { kind: "grant-keyword", target: 0, keyword: "indestructible", duration: "end-of-turn" }, [ref(blocker)]);
    b.declareBlockersFn = () => [{ blocker, attacker: bears }];
    attack(game, a, [bears]);
    expect(game.state.objects[blocker].zone).toBe("battlefield");
    toStep(game, "precombat-main", B);
    game.debugApplyEffect(B, { kind: "destroy", target: 0 }, [ref(blocker)]);
    settle(game);
    expect(game.state.objects[blocker].zone).toBe("graveyard");
    expect(life(game, B)).toBe(20);
  });
});

describe("Widespread Panic", () => {
  it("a player's own spell or ability shuffles their library: they put a card from hand on top", () => {
    const { game, b } = table();
    spawn(game, "Widespread Panic", A);
    const card = toHand(game, "Grizzly Bears", B);
    toHand(game, "Hill Giant", B);
    b.chooseFromZoneFn = () => [card];
    const held = hand(game, B).length;
    game.debugApplyEffect(B, { kind: "shuffle-library" }, []);
    settle(game);
    expect(game.state.zones.perPlayer[B].library[0]).toBe(card);
    expect(hand(game, B)).toHaveLength(held - 1);
  });

  it("a shuffle another player's spell makes them do doesn't trigger it", () => {
    const { game, b } = table();
    spawn(game, "Widespread Panic", A);
    toHand(game, "Grizzly Bears", B);
    let asked = false;
    b.chooseFromZoneFn = (_view, eligible) => {
      asked = true;
      return [eligible[0]];
    };
    // Alice's effect shuffles Bob's library.
    const shuffled = game.state.eventLog.length;
    const held = hand(game, B).length;
    game.debugApplyEffect(A, { kind: "shuffle-library", target: 0 }, [ref(B)]);
    settle(game);
    expect(game.state.eventLog.slice(shuffled).some((e) => e.type === "library-shuffled" && e.player === B)).toBe(true);
    expect(asked).toBe(false);
    expect(hand(game, B)).toHaveLength(held);
  });

  it("Darksteel Colossus shuffling itself in counts as its controller's ability, whoever's spell moved it", () => {
    const { game, a } = table();
    spawn(game, "Widespread Panic", B);
    const colossus = spawn(game, "Darksteel Colossus", A);
    const card = toHand(game, "Grizzly Bears", A);
    a.chooseFromZoneFn = () => [card];
    game.debugApplyEffect(B, { kind: "sacrifice-target", target: 0, byItsController: true }, [ref(colossus)]);
    settle(game);
    expect(game.state.objects[colossus].zone).toBe("library");
    expect(game.state.zones.perPlayer[A].library[0]).toBe(card);
  });
});

describe("Vortex Elemental", () => {
  const toBlockers = (game: Game, who: PlayerId): void =>
    game.advanceUntil(
      (s) => s.turn.step === "declare-blockers" && s.priority.holder === who && s.awaiting === null && s.zones.shared.stack.length === 0,
    );

  it("attacking: it and each creature blocking it go into their owners' libraries", () => {
    const { game, a, b } = table();
    lands(game, "Island", 1);
    const vortex = spawn(game, "Vortex Elemental", A);
    const x = spawn(game, "Grizzly Bears", B);
    const y = spawn(game, "Grizzly Bears", B);
    const bystander = spawn(game, "Llanowar Elves", B);
    a.declareAttackersFn = () => [{ attacker: vortex, defender: B }];
    b.declareBlockersFn = () => [
      { blocker: x, attacker: vortex },
      { blocker: y, attacker: vortex },
    ];
    toBlockers(game, A);
    activate(game, vortex, 0);
    expect([vortex, x, y].map((id) => game.state.objects[id].zone)).toEqual(["library", "library", "library"]);
    expect(game.state.objects[bystander].zone).toBe("battlefield");
    expect(game.state.zones.perPlayer[A].library).toContain(vortex);
    expect(game.state.zones.perPlayer[B].library).toEqual(expect.arrayContaining([x, y]));
  });

  it("blocking: it and the creature it blocks go", () => {
    const { game, a, b } = table();
    lands(game, "Island", 1, B);
    const bears = spawn(game, "Grizzly Bears", A);
    const vortex = spawn(game, "Vortex Elemental", B);
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    b.declareBlockersFn = () => [{ blocker: vortex, attacker: bears }];
    toBlockers(game, B);
    activate(game, vortex, 0, { player: B });
    expect([vortex, bears].map((id) => game.state.objects[id].zone)).toEqual(["library", "library"]);
  });

  it("outside combat it goes alone (the ruling)", () => {
    const { game } = table();
    lands(game, "Island", 1);
    const vortex = spawn(game, "Vortex Elemental", A);
    const bears = spawn(game, "Grizzly Bears", B);
    activate(game, vortex, 0);
    expect(game.state.objects[vortex].zone).toBe("library");
    expect(game.state.objects[bears].zone).toBe("battlefield");
  });

  it("gone before it resolves, the creatures blocking it as it left still go (the ruling)", () => {
    const { game, a, b } = table();
    lands(game, "Island", 1);
    const vortex = spawn(game, "Vortex Elemental", A);
    const x = spawn(game, "Grizzly Bears", B);
    a.declareAttackersFn = () => [{ attacker: vortex, defender: B }];
    b.declareBlockersFn = () => [{ blocker: x, attacker: vortex }];
    toBlockers(game, A);
    activate(game, vortex, 0, { settle: false });
    game.debugApplyEffect(B, { kind: "return-to-hand", target: 0 }, [ref(vortex)]);
    settle(game);
    expect(game.state.objects[x].zone).toBe("library");
    expect(hand(game, A)).toContain(vortex);
  });
});

const payOffers = (game: Game, player: PlayerId) =>
  game.legalActions(player).flatMap((a) => (a.kind === "pay-delayed-deadline" ? [a] : []));

describe("Quenchable Fire", () => {
  it("unpaid, deals 3 more at the beginning of the caster's next upkeep, not the target's", () => {
    const { game } = table();
    lands(game, "Mountain", 4);
    cast(game, toHand(game, "Quenchable Fire"), { targets: [ref(B)] });
    expect(life(game, B)).toBe(17);
    toStep(game, "upkeep", B);
    settle(game);
    expect(life(game, B)).toBe(17);
    toStep(game, "upkeep", A);
    settle(game);
    expect(life(game, B)).toBe(14);
    expect(game.state.delayedTriggers).toHaveLength(0);
  });

  it("the targeted player may pay {U} before that step; then no more damage", () => {
    const { game } = table();
    lands(game, "Mountain", 4);
    lands(game, "Island", 1, B);
    cast(game, toHand(game, "Quenchable Fire"), { targets: [ref(B)] });
    expect(payOffers(game, A)).toHaveLength(0);
    toStep(game, "upkeep", B);
    const offers = payOffers(game, B);
    expect(offers.map((o) => o.cost)).toEqual(["{U}"]);
    game.dispatch({ type: "pay-delayed-deadline", player: B, delayed: offers[0].delayed });
    toStep(game, "upkeep", A);
    settle(game);
    expect(life(game, B)).toBe(17);
  });

  it("aimed at a planeswalker: its controller may pay, and the 3 more go to the planeswalker", () => {
    const { game } = table();
    lands(game, "Mountain", 4);
    lands(game, "Island", 1, B);
    const jace = spawn(game, "Jace Beleren", B);
    game.state.objects[jace].counters.loyalty = 10;
    cast(game, toHand(game, "Quenchable Fire"), { targets: [ref(jace)] });
    expect(game.state.objects[jace].counters.loyalty).toBe(7);
    toStep(game, "upkeep", B);
    expect(payOffers(game, B)).toHaveLength(1);
    toStep(game, "upkeep", A);
    settle(game);
    expect(game.state.objects[jace].counters.loyalty).toBe(4);
    expect(life(game, B)).toBe(20);
  });

  it("the planeswalker's controller is read when paying: control moves, so does the payment", () => {
    const { game } = table({ players: 3 });
    lands(game, "Mountain", 4);
    lands(game, "Island", 1, B);
    lands(game, "Island", 1, C);
    const jace = spawn(game, "Jace Beleren", B);
    game.state.objects[jace].counters.loyalty = 10;
    cast(game, toHand(game, "Quenchable Fire"), { targets: [ref(jace)] });
    // Carol takes Jace before Alice's next upkeep: hers to pay now, not Bob's.
    game.debugApplyEffect(C, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(jace)]);
    settle(game);
    expect(game.state.objects[jace].controller).toBe(C);
    toStep(game, "upkeep", B);
    expect(payOffers(game, B)).toHaveLength(0);
    const id = game.state.delayedTriggers[0].id;
    expect(game.canDispatch({ type: "pay-delayed-deadline", player: B, delayed: id })).toMatch(/can't pay/);
    toStep(game, "upkeep", C);
    const offers = payOffers(game, C);
    expect(offers).toHaveLength(1);
    game.dispatch({ type: "pay-delayed-deadline", player: C, delayed: offers[0].delayed });
    toStep(game, "upkeep", A);
    settle(game);
    expect(game.state.objects[jace].counters.loyalty).toBe(7);
  });

  it("with the planeswalker gone, nobody is offered the payment", () => {
    const { game } = table();
    lands(game, "Mountain", 4);
    lands(game, "Island", 1, B);
    const jace = spawn(game, "Jace Beleren", B);
    game.state.objects[jace].counters.loyalty = 10;
    cast(game, toHand(game, "Quenchable Fire"), { targets: [ref(jace)] });
    game.debugApplyEffect(A, { kind: "return-to-hand", target: 0 }, [ref(jace)]);
    settle(game);
    toStep(game, "upkeep", B);
    expect(payOffers(game, B)).toHaveLength(0);
    toStep(game, "upkeep", A);
    settle(game);
    expect(life(game, B)).toBe(20);
  });
});
