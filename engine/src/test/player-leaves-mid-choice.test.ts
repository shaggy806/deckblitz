import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { A, B, C, cast, lands, ref, settle, spawn, table, toHand, zone } from "./harness.js";

/**
 * Rule 800.4a: what a player owns leaves the game with them, so a choice
 * another player has open as they concede stops offering it — whatever kind
 * of choice it is, and even where that leaves nothing to choose.
 */
const quietOrPile = (s: Game["state"]): boolean =>
  s.result.over || s.awaiting?.kind === "choose-pile" || (s.awaiting === null && s.zones.shared.stack.length === 0 && s.priority.active);
const awaitingKind = (game: Game): string | undefined => game.state.awaiting?.kind;

describe("a player concedes while another player is choosing", () => {
  it("a sacrifice left with nothing to sacrifice sacrifices nothing", () => {
    // Alice controls only bob's creatures (Threaten); Innocent Blood asks her
    // to sacrifice one, and bob concedes: what she'd sacrifice left with him.
    const { game } = table({ players: 3 });
    const bears = spawn(game, "Grizzly Bears", B);
    const giant = spawn(game, "Hill Giant", B);
    const carols = spawn(game, "Grizzly Bears", C);
    lands(game, "Mountain", 6);
    lands(game, "Swamp", 1);
    cast(game, toHand(game, "Threaten"), { targets: [ref(bears)] });
    cast(game, toHand(game, "Threaten"), { targets: [ref(giant)] });
    cast(game, toHand(game, "Innocent Blood"), { settle: false });
    game.advanceUntil((s) => s.awaiting?.kind === "sacrifice" && s.awaiting.player === A);
    const from = game.state.eventLog.length;
    game.concede(B);
    expect(game.state.awaiting?.kind === "sacrifice" && game.state.awaiting.player === A).toBe(false);
    settle(game);
    expect(game.state.eventLog.slice(from).filter((e) => e.type === "permanent-sacrificed")).toHaveLength(1);
    expect(zone(game, carols)).toBe("graveyard");
    expect(game.state.zones.shared.stack).toHaveLength(0);
  });

  it("a choice from a hand stops offering the cards of the player who left (Thoughtseize)", () => {
    const { game, a } = table({ players: 3 });
    lands(game, "Swamp", 1);
    const bolt = toHand(game, "Lightning Bolt", B);
    let offered: readonly ObjectId[] | undefined;
    a.chooseFromZoneFn = (_view, eligible) => {
      offered = eligible;
      return eligible.slice(0, 1);
    };
    cast(game, toHand(game, "Thoughtseize"), { targets: [ref(B)], settle: false });
    game.advanceUntil((s) => s.awaiting?.kind === "choose-from-zone");
    expect(game.state.awaiting).toMatchObject({ eligible: [bolt] });
    const from = game.state.eventLog.length;
    game.concede(B);
    settle(game);
    expect(offered ?? []).not.toContain(bolt);
    expect(game.state.eventLog.slice(from).some((e) => e.type === "cards-discarded")).toBe(false);
    expect(awaitingKind(game)).toBeUndefined();
  });
  it("a removal of counters that must remove some comes down to what's left", () => {
    // "Remove three +1/+1 counters from among creatures on the battlefield":
    // bob's two counters leave with him, carol's one is all there is.
    const { game } = table({ players: 3 });
    const bobs = spawn(game, "Grizzly Bears", B);
    const carols = spawn(game, "Grizzly Bears", C);
    game.state.objects[bobs].counters = { "+1/+1": 2 };
    game.state.objects[carols].counters = { "+1/+1": 1 };
    game.debugApplyEffect(A, {
      kind: "remove-counters",
      from: { type: "creature" },
      anyController: true,
      counter: "+1/+1",
      count: 3,
      among: true,
    });
    expect(game.state.awaiting).toMatchObject({ kind: "remove-counters", min: 3, max: 3 });
    game.concede(B);
    expect(game.state.awaiting).toMatchObject({ kind: "remove-counters", eligible: [carols], min: 1, max: 1 });
    game.dispatch({ type: "remove-counters", player: A, removals: [{ object: carols, kind: "+1/+1", count: 1 }] });
    expect(game.state.objects[carols].counters?.["+1/+1"] ?? 0).toBe(0);
  });
  it("an attack declared at them after they left as it was being declared is refused", () => {
    const { game } = table({ players: 3 });
    const bears = spawn(game, "Grizzly Bears");
    game.advanceUntil((s) => s.awaiting?.kind === "attackers");
    game.concede(B);
    expect(game.canDispatch({ type: "declare-attackers", player: A, attackers: [{ attacker: bears, defender: B }] })).not.toBeNull();
    expect(game.canDispatch({ type: "declare-attackers", player: A, attackers: [{ attacker: bears, defender: C }] })).toBeNull();
  });

  it("a block declared against the attacking player's creatures once they've left is refused", () => {
    const { game, a } = table({ players: 3 });
    const bears = spawn(game, "Grizzly Bears");
    const wall = spawn(game, "Grizzly Bears", B);
    a.declareAttackersFn = () => [{ attacker: bears, defender: B }];
    game.advanceUntil((s) => s.awaiting?.kind === "blockers");
    game.concede(A);
    expect(game.canDispatch({ type: "declare-blockers", player: B, blocks: [{ blocker: wall, attacker: bears }] })).not.toBeNull();
    expect(game.canDispatch({ type: "declare-blockers", player: B, blocks: [] })).toBeNull();
  });
  it("the pile an opponent would choose goes to another opponent once they've left (Steam Augury, rule 800.4g)", () => {
    const { game } = table({ players: 3 });
    lands(game, "Island", 3);
    lands(game, "Mountain", 2);
    cast(game, toHand(game, "Steam Augury"), { settle: false });
    game.advanceUntil((s) => s.awaiting?.kind === "separate-piles");
    const separating = game.state.awaiting;
    if (separating?.kind !== "separate-piles") throw new Error("not separating");
    const leaving = separating.chooser === A ? B : separating.chooser;
    game.concede(leaving);
    const piles: string[] = [];
    game.advanceUntil((s) => {
      if (s.awaiting?.kind === "choose-pile") piles.push(s.awaiting.player);
      return quietOrPile(s);
    });
    expect(piles.length).toBeGreaterThan(0);
    expect(piles).not.toContain(leaving);
    expect(piles).not.toContain(A);
  });

  it("a spell whose controller leaves while another player separates its piles does nothing more (Fact or Fiction, rule 800.4a)", () => {
    const { game, b } = table({ players: 3 });
    lands(game, "Island", 4);
    let separated = false;
    b.separatePilesFn = (_view, offer) => {
      separated = true;
      return [offer.objects, []];
    };
    cast(game, toHand(game, "Fact or Fiction"), { settle: false });
    game.advanceUntil((s) => s.awaiting?.kind === "separate-piles");
    expect(game.state.awaiting).toMatchObject({ player: B });
    game.concede(A);
    expect(game.state.awaiting?.kind).not.toBe("separate-piles");
    settle(game);
    expect(separated).toBe(false);
  });
});
