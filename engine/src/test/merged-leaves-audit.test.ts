import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import { A, B, cast, destroy, enter, lands, pickModes, pickTargets, ref, settle, spawn, table, toHand, toStep } from "./harness.js";

/**
 * A rules audit (2026-11-26): what follows a merged permanent as it leaves
 * the battlefield finds every card it became (rule 730.3c), and a
 * replacement of its move applies to all of them (730.3d).
 */

/** Every object of that name, by zone. */
const where = (game: Game, name: string): string[] =>
  Object.values(game.state.objects)
    .filter((o) => o.cardName === name)
    .map((o) => o.zone)
    .sort();

/** Alice's Glowstone Recluse mutated on top of her Grizzly Bears. */
function merged(): ReturnType<typeof table> & { bears: ReturnType<typeof spawn> } {
  const t = table();
  const bears = spawn(t.game, "Grizzly Bears");
  lands(t.game, "Forest", 4);
  pickModes(t.a, 0);
  cast(t.game, toHand(t.game, "Glowstone Recluse"), { overload: true, targets: [ref(bears)] });
  return { ...t, bears };
}

describe("a merged permanent leaving, audited", () => {
  it("exiled until a Banisher Priest leaves: every card it was comes back, each its own permanent (rule 730.3c)", () => {
    const { game, b, bears } = merged();
    pickTargets(b, bears);
    const priest = enter(game, "Banisher Priest", B);
    expect(where(game, "Grizzly Bears")).toEqual(["exile"]);
    expect(where(game, "Glowstone Recluse")).toEqual(["exile"]);
    destroy(game, priest, A);
    settle(game);
    expect(where(game, "Grizzly Bears")).toEqual(["battlefield"]);
    expect(where(game, "Glowstone Recluse")).toEqual(["battlefield"]);
    const onField = game.state.zones.shared.battlefield.filter((id) =>
      ["Grizzly Bears", "Glowstone Recluse"].includes(game.state.objects[id].cardName),
    );
    expect(onField.length).toBe(2);
    expect(onField.every((id) => game.state.objects[id].controller === A)).toBe(true);
  });

  it("exiled by a Hostage Taker: its controller may cast every card it was (rule 730.3c)", () => {
    const { game, b, bears } = merged();
    pickTargets(b, bears);
    enter(game, "Hostage Taker", B);
    const exiled = Object.values(game.state.objects).filter(
      (o) => o.zone === "exile" && ["Grizzly Bears", "Glowstone Recluse"].includes(o.cardName),
    );
    expect(exiled.length).toBe(2);
    for (const card of exiled) {
      expect(card.playPermission, card.cardName).toBeDefined();
      expect(card.exiledByPlayer, card.cardName).toBe(B);
    }
  });

  it("swept up by Temporary Lockdown: every card it was comes back as the Lockdown leaves (rule 730.3c)", () => {
    const t = table();
    const bears = spawn(t.game, "Grizzly Bears");
    lands(t.game, "Forest", 4);
    // Mutated under the Bears: the merged permanent has mana value 2.
    pickModes(t.a, 1);
    cast(t.game, toHand(t.game, "Glowstone Recluse"), { overload: true, targets: [ref(bears)] });
    expect(t.game.state.zones.shared.battlefield.filter((id) => t.game.state.objects[id].cardName === "Grizzly Bears").length).toBe(1);
    const lockdown = enter(t.game, "Temporary Lockdown", B);
    expect(where(t.game, "Grizzly Bears")).toEqual(["exile"]);
    expect(where(t.game, "Glowstone Recluse")).toEqual(["exile"]);
    destroy(t.game, lockdown, A);
    settle(t.game);
    expect(where(t.game, "Grizzly Bears")).toEqual(["battlefield"]);
    expect(where(t.game, "Glowstone Recluse")).toEqual(["battlefield"]);
  });

  it("put on top of its owner's library: the owner arranges its cards there (rule 730.3a)", () => {
    const { game, a, bears } = merged();
    lands(game, "Island", 4);
    let offered: readonly string[] = [];
    a.chooseFromZoneFn = (_view, eligible) => {
      offered = eligible.map((id) => game.state.objects[id].cardName).sort();
      // The Recluse on top.
      return [...eligible].sort((x, y) => (game.state.objects[x].cardName === "Glowstone Recluse" ? -1 : game.state.objects[y].cardName === "Glowstone Recluse" ? 1 : 0));
    };
    cast(game, toHand(game, "Griptide"), { targets: [ref(bears)] });
    settle(game);
    expect(offered).toEqual(["Glowstone Recluse", "Grizzly Bears"]);
    const library = game.state.zones.perPlayer[A].library;
    expect(library.slice(0, 2).map((id) => game.state.objects[id].cardName)).toEqual(["Glowstone Recluse", "Grizzly Bears"]);
  });

  it("put into a graveyard whose order is read: the owner arranges its cards there (rule 730.3a)", () => {
    const { game, a, bears } = merged();
    spawn(game, "Soldevi Digger");
    let offered: readonly string[] = [];
    a.chooseFromZoneFn = (_view, eligible) => {
      offered = eligible.map((id) => game.state.objects[id].cardName).sort();
      // The Bears on top: picked first.
      return [...eligible].sort((x, y) => (game.state.objects[x].cardName === "Grizzly Bears" ? -1 : game.state.objects[y].cardName === "Grizzly Bears" ? 1 : 0));
    };
    lands(game, "Swamp", 3);
    cast(game, toHand(game, "Murder"), { targets: [ref(bears)] });
    expect(offered).toEqual(["Glowstone Recluse", "Grizzly Bears"]);
    const pile = game.state.zones.perPlayer[A].graveyard;
    // Murder lands on top once it has finished resolving.
    expect(pile.map((id) => game.state.objects[id].cardName).slice(-3)).toEqual(["Glowstone Recluse", "Grizzly Bears", "Murder"]);
  });

  it("blinked: every card it was returns, each its own permanent (rule 730.3c)", () => {
    const { game, bears } = merged();
    lands(game, "Plains", 1);
    cast(game, toHand(game, "Cloudshift"), { targets: [ref(bears)] });
    expect(where(game, "Grizzly Bears")).toEqual(["battlefield"]);
    expect(where(game, "Glowstone Recluse")).toEqual(["battlefield"]);
  });

  it("dying under Rest in Peace: every card it was is exiled (rule 730.3d)", () => {
    const { game, bears } = merged();
    spawn(game, "Rest in Peace", B);
    destroy(game, bears);
    toStep(game, "postcombat-main");
    expect(where(game, "Grizzly Bears")).toEqual(["exile"]);
    expect(where(game, "Glowstone Recluse")).toEqual(["exile"]);
  });

  it("a merged commander exiled until a Priest leaves: the commander goes home, the other card returns alone (rules 903.9a, 730.3c)", () => {
    const { game, a, b } = table({ commanders: ["Brokkos, Apex of Forever"] });
    const brokkos = game.state.zones.shared.command.find((id) => game.state.objects[id].cardName === "Brokkos, Apex of Forever")!;
    const bears = spawn(game, "Grizzly Bears");
    lands(game, "Forest", 3);
    lands(game, "Swamp", 2);
    pickModes(a, 0);
    cast(game, brokkos, { overload: true, targets: [ref(bears)] });
    pickTargets(b, bears);
    const priest = enter(game, "Banisher Priest", B);
    toStep(game, "postcombat-main");
    expect(where(game, "Brokkos, Apex of Forever")).toEqual(["command"]);
    expect(where(game, "Grizzly Bears")).toEqual(["exile"]);
    destroy(game, priest, A);
    settle(game);
    expect(where(game, "Grizzly Bears")).toEqual(["battlefield"]);
    expect(where(game, "Brokkos, Apex of Forever")).toEqual(["command"]);
  });
});
