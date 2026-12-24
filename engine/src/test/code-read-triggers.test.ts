/**
 * What a read of the whole code found on 2026-12-23 about triggers: how a token
 * stack hears its own tokens, a thousand tokens that each hear the others
 * enter, and what it costs to make and to order a trigger.
 */
import { describe, expect, it } from "vitest";

import type { EffectSpec } from "../effects.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameObject } from "../state.js";
import { viewFor } from "../view.js";
import {
  A,
  activate,
  B,
  cast,
  counters,
  lands,
  nextTurn,
  pickModes,
  ref,
  settle,
  spawn,
  table,
  toHand,
  tokensNamed,
  toStep,
  type Table,
} from "./harness.js";

/** `player` creates `n` tokens that are copies of `model`, all at once: what
 * triggers goes on the stack, and nothing resolves. */
function copies(game: Game, model: ObjectId, n: number, player: PlayerId = A, tapped = false): void {
  const spec: EffectSpec = { kind: "create-token-copy", of: 0, count: n, who: "you", ...(tapped ? { tapped } : {}) };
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

const HAWK = "Nesting Dovehawk";
const SUNBORN = "Exalted Sunborn";
/** Nesting Dovehawk with an ability to activate, which keeps its tokens apart. */
const APART = "Dovehawk Kept Apart";

describe("a thousand tokens that each hear the others enter", () => {
  /** A table that knows `APART` too. */
  function withApart(opts: Parameters<typeof table>[0] = {}): Table {
    const made = table({ ...opts, ownRegistry: true });
    const { registry } = made.game;
    registry.register({
      ...registry.get(HAWK),
      name: APART,
      activated: [
        { cost: { mana: "{9}", tap: false }, targets: [], effect: { kind: "gain-life", amount: 1 }, resolve: null, text: "{9}: You gain 1 life." },
      ],
    });
    return made;
  }

  const objects = (game: Game, name: string): GameObject[] =>
    game.battlefield.map((id) => game.state.objects[id]).filter((o) => o.cardName === name && o.isToken);
  /** The +1/+1 counters on each token named `name`, token by token, fewest first. */
  const each = (game: Game, name: string): number[] =>
    objects(game, name)
      .flatMap((o) => Array<number>(o.stackCount ?? 1).fill(o.counters["+1/+1"] ?? 0))
      .sort((a, b) => a - b);
  const times = (n: number, value: number): number[] => Array<number>(n).fill(value);

  /** An ability on the stack of a token named `name`. */
  const abilityOf = (game: Game, name: string): ObjectId => {
    const id = game.state.zones.shared.stack.find((s) => {
      const { kind, sourceObjectId } = game.state.objects[s];
      const source = sourceObjectId === null ? undefined : game.state.objects[sourceObjectId];
      return kind === "ability" && source?.cardName === name && source.isToken;
    });
    if (id === undefined) throw new Error(`nothing of a ${name} token's is on the stack`);
    return id;
  };

  it("a player copies the Sunborn, then the Dovehawk, and the turn goes on", () => {
    const { game, a } = table({ life: 40 });
    for (const name of [HAWK, HAWK, SUNBORN, SUNBORN, SUNBORN]) game.state.objects[spawn(game, name)].isToken = true;
    const wants = [SUNBORN, HAWK];
    a.choosePermanentsFn = (view, eligible) => {
      const name = wants.shift();
      return [eligible.find((id) => view.state.objects[id].cardName === name)!];
    };
    const began = performance.now();
    nextTurn(game);
    expect(performance.now() - began).toBeLessThan(10_000);
    expect(wants).toEqual([]);
    // Eight more Sunborns, and then 2^11 Dovehawks, cut off at a thousand.
    expect(tokensNamed(game, SUNBORN)).toBe(11);
    expect(each(game, HAWK)).toEqual([...times(1000, 1000), 1008, 1008]);
  });

  it("each counts every one that entered with it, itself included, as tokens kept apart do", () => {
    const { game } = withApart();
    const already = spawn(game, HAWK);
    for (const name of [HAWK, APART]) {
      copies(game, spawn(game, name), 9);
      settle(game);
    }
    expect(objects(game, HAWK)).toHaveLength(1);
    expect(objects(game, APART)).toHaveLength(9);
    expect(each(game, HAWK)).toEqual(times(9, 18));
    expect(each(game, APART)).toEqual(times(9, 9));
    expect(counters(game, already)).toBe(18);
  });

  it("one object stands for all that one source counts of a big entry, and says how many they are", () => {
    for (const { n, tapped, waits } of [
      // The nine are one source, and the card another.
      { n: 9, tapped: false, waits: 2 },
      // Made tapped they don't share an object, and each is a source.
      { n: 9, tapped: true, waits: 10 },
      // A small entry's triggers wait one by one, as any do.
      { n: 7, tapped: false, waits: 56 },
    ]) {
      const { game } = table();
      copies(game, spawn(game, HAWK), n, A, tapped);
      expect(game.state.zones.shared.stack).toHaveLength(waits);
      expect(waiting(game)).toBe(n * (n + 1));
      const announced = game.events.flatMap((e) => (e.type === "ability-triggered" ? [e.copies ?? 1] : []));
      expect(announced.reduce((sum, k) => sum + k, 0)).toBe(n * (n + 1));
      settle(game);
      expect(each(game, HAWK)).toEqual(times(n, n));
    }
  });

  it("\"another\" is all of them but itself (Champion of Lambholt)", () => {
    const { game } = table();
    const already = spawn(game, "Champion of Lambholt");
    copies(game, already, 9);
    settle(game);
    expect(each(game, "Champion of Lambholt")).toEqual(times(9, 8));
    expect(counters(game, already)).toBe(9);
    // Nine more: the first nine hear nine, the new ones eight.
    copies(game, already, 9);
    settle(game);
    expect(each(game, "Champion of Lambholt")).toEqual([...times(9, 8), ...times(9, 17)]);
  });

  it("a trigger doubler doubles each of them (Panharmonicon), and a replacement changes what each puts (Hardened Scales)", () => {
    for (const also of ["Panharmonicon", "Hardened Scales"]) {
      const { game } = table();
      spawn(game, also);
      copies(game, spawn(game, HAWK), 9);
      settle(game);
      expect(each(game, HAWK)).toEqual(times(9, 18));
    }
  });

  it("one that triggers only once each turn has one counter each (Flying Octobot)", () => {
    const { game } = table();
    copies(game, spawn(game, "Flying Octobot"), 9);
    settle(game);
    expect(each(game, "Flying Octobot")).toEqual(times(9, 1));
  });

  /** Alice's nine new `name` tokens' triggers are on the stack; `act` does
   * something about it, and everything resolves. */
  const inResponse = (name: string, act: (t: Table) => void): Game => {
    const made = withApart();
    const { game } = made;
    for (const player of [A, B]) for (const land of ["Island", "Swamp", "Forest", "Plains"]) lands(game, land, 4, player);
    copies(game, spawn(game, name), 9);
    act(made);
    settle(game);
    return game;
  };

  it("what is done to one of them in response is done to it and its own alone", () => {
    for (const name of [HAWK, APART]) {
      const token = (game: Game): ObjectId => objects(game, name)[0].id;
      const killed = inResponse(name, ({ game }) => respond(game, B, "Murder", token(game)));
      expect(each(killed, name)).toEqual(times(8, 9));
      const grown = inResponse(name, ({ game }) => respond(game, A, "Battlegrowth", token(game)));
      expect(each(grown, name)).toEqual([...times(8, 9), 10]);
      const stolen = inResponse(name, ({ game }) => respond(game, B, "Ray of Command", token(game)));
      expect(each(stolen, name)).toEqual(times(9, 9));
      expect(objects(stolen, name).filter((o) => o.controller === B)).toHaveLength(1);
    }
  });

  it("a token that enters in response counts for the ones there, and hears nothing it wasn't there for", () => {
    for (const name of [HAWK, APART]) {
      const game = inResponse(name, ({ game: g }) => copies(g, objects(g, name)[0].id, 9));
      expect(each(game, name)).toEqual([...times(9, 9), ...times(9, 18)]);
    }
  });

  it("one trigger countered is one counter fewer on one token (Stifle)", () => {
    for (const name of [HAWK, APART]) {
      const game = inResponse(name, ({ game: g }) => respond(g, B, "Stifle", abilityOf(g, name)));
      expect(each(game, name)).toEqual([8, ...times(8, 9)]);
    }
  });

  it("one trigger copied is one counter more on one token (Strionic Resonator)", () => {
    for (const name of [HAWK, APART]) {
      const game = inResponse(name, ({ game: g }) =>
        activate(g, spawn(g, "Strionic Resonator"), 0, { targets: [ref(abilityOf(g, name))], settle: false }),
      );
      expect(each(game, name)).toEqual([...times(8, 9), 10]);
    }
  });

  it("each trigger is one to what counters every one of them, its token gone or not (Glen Elendra's Answer)", () => {
    for (const name of [HAWK, APART]) {
      const answered = inResponse(name, ({ game: g }) => respond(g, B, "Glen Elendra's Answer"));
      expect(each(answered, name)).toEqual(times(9, 0));
      expect(tokensNamed(answered, "Faerie Token (Glen Elendra's Answer)")).toBe(90);
      const late = inResponse(name, ({ game: g }) => {
        g.debugApplyEffect(B, { kind: "destroy-all", filter: { type: "creature" } }, []);
        g.dispatch({ type: "pass-priority", player: A });
        respond(g, B, "Glen Elendra's Answer");
      });
      expect(tokensNamed(late, "Faerie Token (Glen Elendra's Answer)")).toBe(90);
    }
  });

  it("each is one to what asks something for each, however many objects they are (Whirlwind Denial)", () => {
    for (const name of [HAWK, APART]) {
      const { game, a } = withApart();
      lands(game, "Island", 4, B);
      const model = spawn(game, name);
      copies(game, model, 9);
      settle(game);
      // Three more, one by one: three objects for the nine, and nine for the three.
      copies(game, model, 3);
      lands(game, "Swamp", 8);
      pickModes(a, 0);
      respond(game, B, "Whirlwind Denial");
      settle(game);
      const total = [...each(game, name), counters(game, model)].reduce((sum, k) => sum + k, 0);
      expect(total).toBe(9 * 9 + 9 + 2);
    }
  });

  it("each is one to what triggers on a triggered ability (Strict Proctor)", () => {
    const { game, a } = table();
    spawn(game, "Strict Proctor", B);
    lands(game, "Plains", 6);
    pickModes(a, 0);
    copies(game, spawn(game, HAWK), 9);
    // Ninety of theirs, and the Proctor's for each.
    expect(waiting(game)).toBe(180);
    settle(game);
    // Six lands pay {2} for three.
    expect(objects(game, HAWK).reduce((sum, o) => sum + (o.stackCount ?? 1) * (o.counters["+1/+1"] ?? 0), 0)).toBe(3);
  });

  it("so with those of a stack that was there before, one entry after another (Strict Proctor)", () => {
    const { game } = table();
    const model = spawn(game, HAWK);
    copies(game, model, 9);
    settle(game);
    game.debugMove(model, "exile");
    spawn(game, "Strict Proctor", B);
    copies(game, objects(game, HAWK)[0].id, 2);
    // Each of the two is heard by all eleven, and the Proctor hears each of those.
    expect(waiting(game)).toBe(2 * 22);
    settle(game);
    expect(each(game, HAWK)).toEqual([0, 0, ...times(9, 9)]);
  });

  it("what triggers on a counter hears every one (Stocking the Pantry)", () => {
    const { game } = table();
    const pantry = spawn(game, "Stocking the Pantry");
    copies(game, spawn(game, HAWK), 8);
    settle(game);
    expect(each(game, HAWK)).toEqual(times(8, 8));
    expect(counters(game, pantry, "supply")).toBe(72);
  });

  it("a thousand that something hears still end, each with its thousand (Stocking the Pantry, Strict Proctor)", () => {
    for (const [also, gets] of [["Stocking the Pantry", 1000], ["Strict Proctor", 0]] as const) {
      const { game } = table();
      spawn(game, also);
      copies(game, spawn(game, HAWK), 1000);
      settle(game);
      expect(each(game, HAWK)).toEqual(times(1000, gets));
    }
  });

  it("each of a stack's tokens populates", () => {
    const { game, a } = table();
    copies(game, spawn(game, HAWK), 8);
    settle(game);
    a.choosePermanentsFn = (_view, eligible) => [eligible[0]];
    // At combat, the card's own and the eight tokens'.
    toStep(game, "declare-attackers");
    expect(tokensNamed(game, HAWK)).toBe(8 + 9);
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
