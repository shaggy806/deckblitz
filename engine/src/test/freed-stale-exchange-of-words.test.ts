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
  graveyard,
  keywords,
  lands,
  nextTurn,
  pickModes,
  pickTargets,
  ref,
  settle,
  spawn,
  table,
  toHand,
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
