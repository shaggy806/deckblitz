/**
 * What a read of the whole code found on 2026-12-23 about triggers: how a token
 * stack hears its own tokens, a thousand tokens that each hear the others
 * enter, and what it costs to make and to order a trigger.
 */
import { describe, expect, it } from "vitest";

import type { EffectSpec } from "../effects.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { viewFor } from "../view.js";
import { A, activate, B, cast, lands, pickModes, ref, settle, spawn, table, toHand, tokensNamed, type Table } from "./harness.js";

/** `player` creates `n` tokens that are copies of `model`, all at once: what
 * triggers goes on the stack, and nothing resolves. */
function copies(game: Game, model: ObjectId, n: number, player: PlayerId = A): void {
  const spec: EffectSpec = { kind: "create-token-copy", of: 0, count: n, who: "you" };
  game.debugApplyEffect(player, spec, [ref(model)]);
  game.advanceUntil((s) => s.awaiting !== null || (s.priority.holder !== null && s.pendingTriggers.length === 0));
}

/** `player` casts `name` with the stack as it is, nothing resolved. */
function respond(game: Game, player: PlayerId, name: string, target?: ObjectId): void {
  while (game.state.priority.holder !== player) {
    if (game.state.priority.holder === null) throw new Error("nobody has priority");
    game.dispatch({ type: "pass-priority", player: game.state.priority.holder });
  }
  cast(game, toHand(game, name, player), { player, targets: target === undefined ? [] : [ref(target)], settle: false });
}

/** How many abilities are on the stack, as its players are told. */
const waiting = (game: Game): number => {
  const view = viewFor(game.state, game.registry, A);
  return view.zones.stack.reduce((n, id) => n + (view.objects[id]?.stackCount ?? 1), 0);
};

describe("a token hears itself enter once, and the others it entered with", () => {
  it("ten that make a Soldier as they enter make ten (Attended Knight)", () => {
    const { game } = table();
    copies(game, spawn(game, "Attended Knight"), 10);
    settle(game);
    expect(tokensNamed(game, "Soldier Token")).toBe(10);
  });

  it("one more beside its twin makes one more (Attended Knight, copied three times in a turn)", () => {
    const { game } = table();
    const knight = spawn(game, "Attended Knight");
    for (const made of [1, 2, 3]) {
      copies(game, knight, 1);
      settle(game);
      expect(tokensNamed(game, "Soldier Token")).toBe(made);
    }
  });

  it("\"another\" is the rest of them to each, once a turn each (Mechan Assembler)", () => {
    const { game } = table();
    const assembler = spawn(game, "Mechan Assembler");
    copies(game, assembler, 1);
    settle(game);
    // The card hears the token, and the token the Robot made for that.
    expect(tokensNamed(game, "Robot Token")).toBe(2);
    copies(game, assembler, 9);
    settle(game);
    // Those two have had theirs, and the nine each hear the other eight.
    expect(tokensNamed(game, "Robot Token")).toBe(11);
  });

  it("\"this or another\" is each of them for each (Ganax, Astral Hunter, not legendary)", () => {
    const { game } = table({ ownRegistry: true });
    game.registry.register({ ...game.registry.get("Ganax, Astral Hunter"), name: "Common Ganax", supertypes: [] });
    copies(game, spawn(game, "Common Ganax"), 9);
    settle(game);
    // Nine tokens and the card each see nine Dragons enter.
    expect(tokensNamed(game, "Treasure Token")).toBe(90);
  });
});

it("a thousand triggers waiting at once are no loop (thirty-three Soul Wardens)", () => {
  const { game } = table();
  copies(game, spawn(game, "Soul Warden"), 33);
  // Each token hears the other thirty-two, and the card all of them.
  expect(game.state.zones.shared.stack).toHaveLength(33 * 33);
  const before = game.state.players[A].life;
  settle(game);
  expect(game.state.result).toMatchObject({ over: false });
  expect(game.state.players[A].life - before).toBe(33 * 33);
});

describe("one object on the stack that stands for the triggers of ten Scute Swarms", () => {
  /** Alice plays a land with a Scute Swarm and nine tokens of it out: ten
   * triggers, each to make an Insect. */
  const landfall = (): Table => {
    const made = table();
    const { game } = made;
    lands(game, "Island", 4, B);
    copies(game, spawn(game, "Scute Swarm"), 9);
    settle(game);
    game.dispatch({ type: "play-land", player: A, card: toHand(game, "Forest") });
    game.advanceUntil((s) => s.zones.shared.stack.length > 0 && s.priority.holder !== null);
    return made;
  };
  const insects = (game: Game): number => tokensNamed(game, "Insect Token");
  /** The nine tokens' triggers. */
  const theirs = (game: Game): ObjectId =>
    game.state.zones.shared.stack.find((id) => game.state.objects[game.state.objects[id].sourceObjectId!].isToken)!;

  it("says how many it stands for", () => {
    const { game } = landfall();
    expect(waiting(game)).toBe(10);
    expect(game.events.flatMap((e) => (e.type === "ability-triggered" ? [e.copies ?? 1] : []))).toEqual([1, 9]);
  });

  it("loses one to a Stifle", () => {
    const { game } = landfall();
    respond(game, B, "Stifle", theirs(game));
    settle(game);
    expect(insects(game)).toBe(9);
  });

  it("has one of them copied by a Strionic Resonator", () => {
    const { game } = landfall();
    lands(game, "Swamp", 2);
    activate(game, spawn(game, "Strionic Resonator"), 0, { targets: [ref(theirs(game))], settle: false });
    settle(game);
    expect(insects(game)).toBe(11);
  });

  it("is copied whole with every other ability (Ulalek, Fused Atrocity)", () => {
    const { game, a } = landfall();
    spawn(game, "Ulalek, Fused Atrocity");
    lands(game, "Wastes", 3);
    pickModes(a, 0);
    respond(game, A, "Eldritch Immunity", spawn(game, "Craw Wurm"));
    settle(game);
    expect(insects(game)).toBe(20);
  });

  it("is ten abilities to what counters them all (Glen Elendra's Answer)", () => {
    const { game } = landfall();
    respond(game, B, "Glen Elendra's Answer");
    settle(game);
    expect(insects(game)).toBe(0);
    expect(tokensNamed(game, "Faerie Token (Glen Elendra's Answer)")).toBe(10);
  });

  it("is ten to what asks something for each (Whirlwind Denial)", () => {
    const { game, a } = landfall();
    // Eight more lands pay {4} for two of them, each then to make a Scute Swarm.
    lands(game, "Swamp", 8);
    pickModes(a, 0);
    respond(game, B, "Whirlwind Denial");
    settle(game);
    expect(tokensNamed(game, "Scute Swarm")).toBe(9 + 2);
  });
});

it("hundreds of abilities that nobody can pay for are countered one after another (Whirlwind Denial)", () => {
  const { game } = table();
  lands(game, "Island", 4, B);
  copies(game, spawn(game, "Soul Warden"), 20);
  const before = game.state.players[A].life;
  respond(game, B, "Whirlwind Denial");
  settle(game);
  expect(game.state.players[A].life).toBe(before);
});
