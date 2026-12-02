/**
 * Freed-card queue (stale records), authored once the engine ran their whole
 * text: Grimoire Thief, …
 */

import { describe, expect, it } from "vitest";

import type { CastVia, LegalAction } from "../actions.js";
import { invalidateComputedCache } from "../characteristics.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { activePlayerOf } from "../state.js";
import {
  A,
  B,
  C,
  activate,
  attack,
  cast,
  destroy,
  enter,
  graveyard,
  hand,
  keywords,
  lands,
  life,
  named,
  nextTurn,
  pickPermanents,
  pickTargets,
  pt,
  ref,
  settle,
  spawn,
  table,
  toHand,
  toLibrary,
  zone,
} from "./harness.js";

/** Whether `viewer` is shown what's in exile as `card`. */
type AttackOffer = Extract<LegalAction, { kind: "declare-attackers" }>;

const attackOffer = (game: Game, player: PlayerId): AttackOffer | undefined =>
  game.legalActions(player).find((o): o is AttackOffer => o.kind === "declare-attackers");

const sees = (game: Game, viewer: PlayerId, card: ObjectId): boolean => game.viewFor(viewer).objects[card] !== undefined;

describe("Grimoire Thief", () => {
  it("exiles the top three of the opponent's library face down as it taps; only its controller looks", () => {
    const { game, a } = table();
    const thief = spawn(game, "Grimoire Thief");
    for (const name of ["Divination", "Lightning Bolt", "Wastes"]) toLibrary(game, name, B);
    pickTargets(a, B);
    attack(game, a, [thief], B);
    const exiled = game.state.zones.shared.exile;
    expect(exiled).toHaveLength(3);
    for (const card of exiled) {
      expect(game.state.objects[card].exiledWith?.source).toBe(thief);
      expect(sees(game, A, card)).toBe(true);
      expect(sees(game, B, card)).toBe(false);
    }
  });

  it("another player who takes it may look too", () => {
    const { game, a } = table();
    const thief = spawn(game, "Grimoire Thief");
    for (const name of ["Divination", "Lightning Bolt", "Wastes"]) toLibrary(game, name, B);
    pickTargets(a, B);
    attack(game, a, [thief], B);
    game.debugApplyEffect(B, { kind: "gain-control", target: 0, untilEndOfTurn: false }, [ref(thief)]);
    settle(game);
    for (const card of game.state.zones.shared.exile) expect(sees(game, B, card)).toBe(true);
  });

  it("sacrificed: turns them face up and counters every spell of those names, whoever controls it", () => {
    const { game, a } = table();
    const thief = spawn(game, "Grimoire Thief");
    const bears = spawn(game, "Grizzly Bears");
    for (const name of ["Divination", "Lightning Bolt", "Wastes"]) toLibrary(game, name, B);
    pickTargets(a, B);
    attack(game, a, [thief], B);
    const exiled = [...game.state.zones.shared.exile];
    expect(exiled).toHaveLength(3);

    const theirs = toHand(game, "Divination", B);
    const mine = toHand(game, "Lightning Bolt", A);
    const other = toHand(game, "Giant Growth", A);
    lands(game, "Island", 3, B);
    lands(game, "Island", 1);
    lands(game, "Mountain", 1);
    lands(game, "Forest", 1);
    nextTurn(game);
    cast(game, theirs, { player: B, settle: false });
    game.advanceUntil((s) => s.priority.holder === A);
    cast(game, mine, { targets: [ref(B)], settle: false });
    cast(game, other, { targets: [ref(bears)], settle: false });
    activate(game, thief, 0, { settle: false });
    expect(zone(game, thief)).toBe("graveyard");
    // Resolve just the Thief's ability.
    expect(game.state.zones.shared.stack).toHaveLength(4);
    game.advanceUntil((s) => s.zones.shared.stack.length < 4);
    expect(game.state.zones.shared.stack).toEqual([other]);
    expect(graveyard(game, B)).toContain(theirs);
    expect(graveyard(game, A)).toContain(mine);
    expect(zone(game, other)).toBe("stack");
    // Face up now: everyone sees them.
    for (const card of exiled) expect(sees(game, B, card)).toBe(true);
  });
});

describe("Lumbering Battlement", () => {
  it("exiles any number of other nontoken creatures you control until it leaves, +2/+2 for each", () => {
    const { game, a } = table();
    const bears = spawn(game, "Grizzly Bears");
    const elf = spawn(game, "Llanowar Elves");
    const kept = spawn(game, "Savannah Lions");
    game.debugApplyEffect(A, { kind: "create-token", token: "Soldier Token", count: 1 }, []);
    settle(game);
    const seen = pickPermanents(a, bears, elf);
    const wall = enter(game, "Lumbering Battlement");
    expect(seen.offered).toEqual(expect.arrayContaining([bears, elf, kept]));
    expect(seen.offered).not.toContain(wall);
    // A token isn't offered.
    expect(seen.offered).toHaveLength(3);
    expect(zone(game, bears)).toBe("exile");
    expect(zone(game, elf)).toBe("exile");
    expect(zone(game, kept)).toBe("battlefield");
    expect(pt(game, wall)).toEqual({ power: 8, toughness: 9 });
    expect(keywords(game, wall).has("vigilance")).toBe(true);

    destroy(game, wall);
    expect(named(game, "Grizzly Bears", A)).toHaveLength(1);
    expect(game.state.zones.shared.exile).toHaveLength(0);
  });

  it("a card that leaves exile no longer counts", () => {
    const { game, a } = table();
    const bears = spawn(game, "Grizzly Bears");
    pickPermanents(a, bears);
    const wall = enter(game, "Lumbering Battlement");
    expect(pt(game, wall)).toEqual({ power: 6, toughness: 7 });
    const [exiled] = game.state.zones.shared.exile;
    game.debugMove(exiled, "graveyard");
    expect(pt(game, wall)).toEqual({ power: 4, toughness: 5 });
  });
});

describe("Oracle en-Vec", () => {
  it("the target opponent's chosen creatures attack in their next turn, the rest can't; a chosen one that didn't is destroyed", () => {
    const { game, b } = table({ players: 3 });
    const oracle = spawn(game, "Oracle en-Vec");
    const chosen = spawn(game, "Grizzly Bears", B);
    const wall = spawn(game, "Wall of Stone", B);
    const other = spawn(game, "Savannah Lions", B);
    const carols = spawn(game, "Hill Giant", C);
    const seen = pickPermanents(b, chosen, wall);
    activate(game, oracle, 0, { targets: [ref(B)] });
    // Only the target opponent's creatures are offered, and they choose.
    expect([...seen.offered].sort()).toEqual([chosen, other, wall].sort());
    expect(game.state.objects[oracle].tapped).toBe(true);
    // Nothing yet in this turn.
    expect(game.state.zones.shared.battlefield).toContain(other);

    // One that comes under their control before then can't attack either.
    const later = spawn(game, "Hill Giant", B);
    // Not this turn's end step: theirs.
    game.advanceUntil((s) => activePlayerOf(s) === B);
    expect(zone(game, wall)).toBe("battlefield");
    game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === B);
    const offer = attackOffer(game, B);
    expect(offer?.mustAttack).toEqual([chosen]);
    expect(offer?.eligible).toEqual([chosen]);
    expect(offer?.eligible).not.toContain(other);
    expect(offer?.eligible).not.toContain(later);
    b.declareAttackersFn = () => [{ attacker: chosen, defender: A }];
    game.advanceUntil((s) => s.turn.step === "cleanup" || activePlayerOf(s) !== B);
    // The Wall couldn't attack and is destroyed; the one that attacked and
    // the unchosen ones are untouched.
    expect(zone(game, wall)).toBe("graveyard");
    expect(zone(game, chosen)).toBe("battlefield");
    expect(zone(game, other)).toBe("battlefield");
    expect(zone(game, later)).toBe("battlefield");
    expect(zone(game, carols)).toBe("battlefield");

    // Carol's turn is untouched.
    game.advanceUntil((s) => s.awaiting?.kind === "attackers" && s.awaiting.player === C);
    expect(attackOffer(game, C)?.eligible).toEqual([carols]);
  });

  it("only during your turn", () => {
    const { game } = table();
    const oracle = spawn(game, "Oracle en-Vec");
    spawn(game, "Grizzly Bears", B);
    game.advanceUntil((s) => activePlayerOf(s) === B && s.priority.holder === A);
    expect(game.legalActions(A).some((o) => o.kind === "activate-ability" && o.source === oracle)).toBe(false);
  });

  it("choosing none: none of their creatures may attack", () => {
    const { game, b } = table();
    const oracle = spawn(game, "Oracle en-Vec");
    spawn(game, "Grizzly Bears", B);
    pickPermanents(b);
    activate(game, oracle, 0, { targets: [ref(B)] });
    game.advanceUntil(
      (s) => activePlayerOf(s) === B && ((s.awaiting?.kind === "attackers" && s.awaiting.player === B) || s.turn.step === "end"),
    );
    expect(attackOffer(game, B)?.eligible ?? []).toEqual([]);
    expect(life(game, A)).toBe(20);
  });
});

describe("Speedball, New Warrior", () => {
  /** Bob casts a Shock at Speedball in Alice's main phase; the trigger waits. */
  const shockAt = (game: Game, speedball: ObjectId): ObjectId => {
    const shock = toHand(game, "Shock", B);
    lands(game, "Mountain", 1, B);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, shock, { player: B, targets: [ref(speedball)], settle: false });
    for (let i = 0; i < 12 && game.state.awaiting?.kind !== "choose-targets"; i += 1) {
      const holder = game.state.priority.holder;
      if (holder === null) break;
      game.dispatch({ type: "pass-priority", player: holder });
    }
    return shock;
  };

  it("a spell that targets him: +2/+2, and his controller may send it elsewhere", () => {
    const { game } = table();
    const speedball = spawn(game, "Speedball, New Warrior");
    const shock = shockAt(game, speedball);
    expect(pt(game, speedball)).toEqual({ power: 4, toughness: 4 });
    const awaiting = game.state.awaiting;
    expect(awaiting?.kind).toBe("choose-targets");
    if (awaiting?.kind !== "choose-targets") return;
    expect(awaiting.player).toBe(A);
    expect(awaiting.source).toBe(shock);
    game.dispatch({ type: "choose-targets", player: A, targets: [ref(B)] });
    settle(game);
    expect(life(game, B)).toBe(18);
    expect(game.state.objects[speedball].damageMarked).toBe(0);
  });

  it("keeping the target, he takes it as a 4/4", () => {
    const { game } = table();
    const speedball = spawn(game, "Speedball, New Warrior");
    shockAt(game, speedball);
    game.dispatch({ type: "choose-targets", player: A, targets: [ref(speedball)] });
    settle(game);
    expect(zone(game, speedball)).toBe("battlefield");
    expect(game.state.objects[speedball].damageMarked).toBe(2);
  });

  it("a spell that doesn't target him does nothing", () => {
    const { game } = table();
    const speedball = spawn(game, "Speedball, New Warrior");
    const bears = spawn(game, "Grizzly Bears");
    const shock = toHand(game, "Shock");
    lands(game, "Mountain", 1);
    cast(game, shock, { targets: [ref(bears)] });
    expect(pt(game, speedball)).toEqual({ power: 2, toughness: 2 });
    expect(zone(game, bears)).toBe("graveyard");
  });
});

describe("Spelljack", () => {
  const playable = (game: Game, card: ObjectId, player: PlayerId = A): boolean =>
    game.legalActions(player).some((o) => (o.kind === "cast-spell" || o.kind === "play-land") && o.card === card);

  it("counters and exiles the spell; its caster may play it free for as long as it stays exiled", () => {
    const { game } = table();
    const theirs = toHand(game, "Divination", B);
    lands(game, "Island", 3, B);
    const jack = toHand(game, "Spelljack");
    lands(game, "Island", 6);
    nextTurn(game);
    cast(game, theirs, { player: B, settle: false });
    game.advanceUntil((s) => s.priority.holder === A);
    cast(game, jack, { targets: [ref(theirs)] });
    expect(zone(game, theirs)).toBe("exile");
    expect(zone(game, jack)).toBe("graveyard");
    // Not at instant speed: a sorcery still waits for Alice's main phase.
    expect(playable(game, theirs)).toBe(false);
    nextTurn(game);
    expect(playable(game, theirs)).toBe(true);
    expect(playable(game, theirs, B)).toBe(false);
    // Free: Alice's lands are all tapped, and it still resolves for her.
    const before = hand(game, A).length;
    for (const id of game.state.zones.shared.battlefield) {
      if (game.state.objects[id].controller === A) game.state.objects[id].tapped = true;
    }
    invalidateComputedCache();
    const offer = game.legalActions(A).find((o) => o.kind === "cast-spell" && o.card === theirs) as
      | { readonly via?: CastVia; readonly free?: boolean }
      | undefined;
    expect(offer?.via).toBe("impulse");
    cast(game, theirs, { via: "impulse", ...(offer?.free === true ? { free: true } : {}) });
    expect(hand(game, A).length).toBe(before + 2);
    expect(zone(game, theirs)).toBe("graveyard");
  });

  it("a land face may be played from it too", () => {
    const { game } = table();
    const jack = toHand(game, "Spelljack");
    lands(game, "Island", 6);
    const mdfc = toHand(game, "Valakut Awakening", B);
    lands(game, "Mountain", 3, B);
    nextTurn(game);
    cast(game, mdfc, { player: B, settle: false });
    game.advanceUntil((s) => s.priority.holder === A);
    cast(game, jack, { targets: [ref(mdfc)] });
    expect(zone(game, mdfc)).toBe("exile");
    nextTurn(game);
    expect(game.legalActions(A).some((o) => o.kind === "play-land" && o.card === mdfc)).toBe(true);
  });
});
