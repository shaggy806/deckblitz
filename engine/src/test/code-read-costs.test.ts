/**
 * What a read of the whole code found on 2026-12-23 about costs, prohibitions,
 * faces, and types off the battlefield: a rule asked in several places and
 * forgotten in one of them.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import {
  A,
  attack,
  B,
  C,
  cast,
  counters,
  enter,
  hand,
  lands,
  life,
  named,
  nextTurn,
  pickTargets,
  ref,
  spawn,
  table,
  toGraveyard,
  toHand,
  tokensNamed,
  zone,
  type Table,
} from "./harness.js";

const TAMIYO = "Tamiyo, Collector of Tales";
const SIGARDA = "Sigarda, Host of Herons";

/** Everyone who is asked to choose a mode (a "may" and an "unless" are), with
 * what they're offered, each saying yes to the first. */
function eager(t: Table): { player: PlayerId; modes: readonly string[] }[] {
  const asked: { player: PlayerId; modes: readonly string[] }[] = [];
  for (const seat of [t.a, t.b, t.c, t.d]) {
    seat.chooseModesFn = (view) => {
      const offer = view.state.awaiting;
      asked.push({ player: seat.playerId, modes: offer?.kind === "choose-modes" ? offer.modes.map((m) => m.text) : [] });
      return [0];
    };
  }
  return asked;
}

describe("what an opponent's spell or ability can't cause you to do", () => {
  it("each opponent discards a card, Tamiyo's player none (Burglar Rat, three players)", () => {
    const { game, b, c } = table({ players: 3 });
    spawn(game, TAMIYO, B);
    const asked: PlayerId[] = [];
    for (const seat of [b, c]) {
      const discard = seat.chooseDiscardsFn;
      seat.chooseDiscardsFn = (...args) => {
        asked.push(seat.playerId);
        return discard(...args);
      };
    }
    const before = [hand(game, B).length, hand(game, C).length];
    enter(game, "Burglar Rat");
    expect([hand(game, B).length, hand(game, C).length]).toEqual([before[0], before[1] - 1]);
    expect(asked).toEqual([C]);
  });

  it("a card revealed is discarded unless they pay, and Tamiyo's player keeps it for nothing (Sirocco)", () => {
    const { game } = table();
    spawn(game, TAMIYO, B);
    const brainstorm = toHand(game, "Brainstorm", B);
    lands(game, "Mountain", 2);
    cast(game, toHand(game, "Sirocco"), { targets: [ref(B)] });
    expect([zone(game, brainstorm), life(game, B)]).toEqual(["hand", 20]);
  });

  it("lose 5 life unless you discard: no such way out for Tamiyo's player (Painful Quandary)", () => {
    const t = table();
    spawn(t.game, "Painful Quandary", B);
    spawn(t.game, TAMIYO);
    const asked = eager(t);
    lands(t.game, "Plains", 1);
    const before = hand(t.game).length;
    cast(t.game, toHand(t.game, "Savannah Lions"));
    expect(asked).toEqual([]);
    expect([life(t.game), hand(t.game).length]).toEqual([15, before]);
  });

  it("counter it unless you discard your hand: only an empty one (Perplex)", () => {
    for (const cards of [0, 2]) {
      const t = table();
      t.game.debugApplyEffect(A, { kind: "discard-hand", who: "you" });
      spawn(t.game, TAMIYO);
      const asked = eager(t);
      lands(t.game, "Plains", 1);
      const lions = toHand(t.game, "Savannah Lions");
      for (let i = 0; i < cards; i += 1) toHand(t.game, "Wastes");
      lands(t.game, "Underground Sea", 3, B);
      cast(t.game, lions, { settle: false });
      t.game.dispatch({ type: "pass-priority", player: A });
      cast(t.game, toHand(t.game, "Perplex", B), { player: B, targets: [ref(lions)] });
      expect(asked.length).toBe(cards === 0 ? 1 : 0);
      expect([zone(t.game, lions), hand(t.game).length]).toEqual([cards === 0 ? "battlefield" : "graveyard", cards]);
    }
  });

  it("ward—discard a card can't be paid by Tamiyo's player (Maha, Its Feathers Night)", () => {
    const t = table();
    const maha = spawn(t.game, "Maha, Its Feathers Night", B);
    spawn(t.game, TAMIYO);
    const asked = eager(t);
    lands(t.game, "Swamp", 3);
    const murder = toHand(t.game, "Murder");
    const before = hand(t.game).length;
    cast(t.game, murder, { targets: [ref(maha)] });
    expect(asked).toEqual([]);
    expect([zone(t.game, maha), zone(t.game, murder), hand(t.game).length]).toEqual(["battlefield", "graveyard", before - 1]);
  });

  it("ward—sacrifice can't be paid by Sigarda's player, though a cost of their own can", () => {
    const t = table();
    const sauron = spawn(t.game, "Sauron, the Dark Lord", B);
    const sigarda = spawn(t.game, SIGARDA);
    const asked = eager(t);
    lands(t.game, "Swamp", 3);
    cast(t.game, toHand(t.game, "Murder"), { targets: [ref(sauron)] });
    expect(asked).toEqual([]);
    expect([zone(t.game, sauron), zone(t.game, sigarda)]).toEqual(["battlefield", "battlefield"]);
    // "You may still sacrifice permanents to pay the costs of spells you cast"
    // (Tajuru Preserver's ruling).
    const bears = spawn(t.game, "Grizzly Bears");
    lands(t.game, "Swamp", 2);
    cast(t.game, toHand(t.game, "Altar's Reap"), { sacrifice: bears });
    expect(zone(t.game, bears)).toBe("graveyard");
  });

  it("2 damage unless you sacrifice a creature: Sigarda's player takes it (Mogis, God of Slaughter)", () => {
    const t = table();
    spawn(t.game, "Mogis, God of Slaughter", B);
    const sigarda = spawn(t.game, SIGARDA);
    const asked = eager(t);
    nextTurn(t.game);
    nextTurn(t.game);
    expect(asked).toEqual([]);
    expect([zone(t.game, sigarda), life(t.game)]).toEqual(["battlefield", 18]);
  });

  it("any opponent may sacrifice a creature: Sigarda's player isn't asked, another is (Desecration Demon)", () => {
    const t = table({ players: 3 });
    const demon = spawn(t.game, "Desecration Demon");
    spawn(t.game, SIGARDA, B);
    const bears = spawn(t.game, "Grizzly Bears", C);
    const asked = eager(t);
    t.game.advanceUntil((s) => s.turn.step === "postcombat-main");
    expect(asked.map((q) => q.player)).toEqual([C]);
    expect([zone(t.game, bears), counters(t.game, demon)]).toEqual(["graveyard", 1]);
  });

  it("only the way they can take is offered (Torment of Hailfire: Sigarda's player may discard)", () => {
    const t = table();
    spawn(t.game, SIGARDA, B);
    const asked = eager(t);
    lands(t.game, "Swamp", 3);
    const before = hand(t.game, B).length;
    cast(t.game, toHand(t.game, "Torment of Hailfire"), { x: 1 });
    expect(asked).toEqual([{ player: B, modes: ["Discard a card"] }]);
    expect([hand(t.game, B).length, life(t.game, B)]).toEqual([before - 1, 20]);
  });

  it("you may discard your hand and draw five: Tamiyo's player can't, so draws none (Will of the Jeskai)", () => {
    const t = table({ players: 3 });
    spawn(t.game, TAMIYO, B);
    const asked = eager(t);
    lands(t.game, "Mountain", 4);
    const before = [...hand(t.game, B)];
    cast(t.game, toHand(t.game, "Will of the Jeskai"), { modes: [0] });
    expect(asked.map((q) => q.player)).toEqual([A, C]);
    expect(hand(t.game, B)).toEqual(before);
    expect([hand(t.game, A).length, hand(t.game, C).length]).toEqual([5, 5]);
  });

  it("its controller may sacrifice it: not Sigarda's player, who takes the 5 (Star Athlete)", () => {
    const t = table();
    const athlete = spawn(t.game, "Star Athlete");
    spawn(t.game, SIGARDA, B);
    const bears = spawn(t.game, "Grizzly Bears", B);
    const asked = eager(t);
    pickTargets(t.a, bears);
    attack(t.game, t.a, [athlete]);
    expect(asked).toEqual([]);
    // 5 from the ability and 3 from the attack.
    expect([zone(t.game, bears), life(t.game, B)]).toEqual(["battlefield", 12]);
  });
});

describe("a payment by sacrificing", () => {
  /** `count` tokens named `name` made at once: one stack. */
  function stackOf(game: Game, name: string, count: number, player: PlayerId = A): ObjectId {
    game.debugApplyEffect(player, { kind: "create-token", token: name, count });
    const [stack] = named(game, name, player);
    expect(game.state.objects[stack].stackCount).toBe(count);
    return stack;
  }

  it("counts every token of a stack (Phyrexian Soulgorger's third upkeep, ten Goblins)", () => {
    const t = table();
    const soulgorger = spawn(t.game, "Phyrexian Soulgorger");
    t.game.state.objects[soulgorger].counters.age = 2;
    stackOf(t.game, "Goblin Token", 10);
    const asked = eager(t);
    t.a.chooseSacrificesFn = (_view, eligible, count) => {
      const goblins = eligible.find((id) => id !== soulgorger)!;
      return Array<ObjectId>(count).fill(goblins);
    };
    nextTurn(t.game);
    nextTurn(t.game);
    expect(asked.length).toBe(1);
    expect(zone(t.game, soulgorger)).toBe("battlefield");
    expect(tokensNamed(t.game, "Goblin Token", A)).toBe(7);
  });

  it("counts them for a spell's cost too (Betrayal of Flesh's three lands, ten Saprolings under Life and Limb)", () => {
    const { game, a } = table();
    spawn(game, "Life and Limb");
    lands(game, "Gilded Lotus", 2);
    const saprolings = stackOf(game, "Saproling Token", 10);
    const bears = spawn(game, "Grizzly Bears", B);
    const giant = toGraveyard(game, "Hill Giant");
    a.chooseSacrificesFn = (_view, _eligible, count) => Array<ObjectId>(count).fill(saprolings);
    cast(game, toHand(game, "Betrayal of Flesh"), { kicked: true, modes: [0, 1], targets: [ref(bears), ref(giant)] });
    expect([zone(game, bears), zone(game, giant)]).toEqual(["graveyard", "battlefield"]);
    expect(tokensNamed(game, "Saproling Token")).toBe(7);
  });

  it("isn't offered of what can't be sacrificed (Curse Artifact, an Ornithopter in Assault Suit)", () => {
    const t = table();
    const thopter = spawn(t.game, "Ornithopter", B);
    const suit = spawn(t.game, "Assault Suit", B);
    t.game.state.objects[suit].attachedTo = thopter;
    lands(t.game, "Swamp", 4);
    cast(t.game, toHand(t.game, "Curse Artifact"), { targets: [ref(thopter)] });
    const asked = eager(t);
    nextTurn(t.game);
    expect(asked).toEqual([]);
    expect([zone(t.game, thopter), life(t.game, B)]).toEqual(["battlefield", 18]);
  });
});
