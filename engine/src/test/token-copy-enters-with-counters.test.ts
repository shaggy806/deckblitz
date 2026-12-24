/**
 * `create-token-copy`'s `withCounters`: the copies enter with counters the
 * effect names, beside whatever else they enter with (rule 122.6) — an
 * additional effect of the copy effect, not a copiable value (707.9e).
 * Littjara Mirrorlake's "except it enters with an additional +1/+1 counter
 * on it" and Ochre Jelly's "the token enters with half that many +1/+1
 * counters on it, rounded down".
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";

import { A, activate, cast, counters, destroy, lands, named, nextTurn, pt, ref, spawn, table, toHand, zone } from "./harness.js";

/** The tokens named `name` alice controls. */
const tokens = (game: Game, name: string): ObjectId[] => named(game, name, A).filter((id) => game.state.objects[id].isToken === true);

/** A Mirrorlake with the lands to pay for it, at alice's main phase. */
function mirrorlake(game: Game): ObjectId {
  lands(game, "Forest", 3);
  lands(game, "Island", 2);
  const lake = spawn(game, "Littjara Mirrorlake");
  game.state.objects[lake].tapped = false; // it entered tapped
  return lake;
}

describe("Littjara Mirrorlake", () => {
  it("makes a copy that enters with a +1/+1 counter, and is sacrificed for it", () => {
    const { game } = table();
    const lake = mirrorlake(game);
    const bears = spawn(game, "Grizzly Bears");
    activate(game, lake, 1, { targets: [ref(bears)] });
    expect(zone(game, lake)).toBe("graveyard");
    const [token] = tokens(game, "Grizzly Bears");
    expect(counters(game, token)).toBe(1);
    expect(pt(game, token)).toEqual({ power: 3, toughness: 3 });
    expect(counters(game, bears)).toBe(0);
    // One placement, as it entered.
    const put = game.events.filter((e) => e.type === "counter-added" && e.object === token);
    expect(put).toHaveLength(1);
  });

  it("adds to what the copy enters with of its own, as one placement a replacement sees", () => {
    const { game } = table();
    const lake = mirrorlake(game);
    spawn(game, "Hardened Scales");
    const shimmerer = spawn(game, "Adaptive Shimmerer"); // silently: no counters of its own
    activate(game, lake, 1, { targets: [ref(shimmerer)] });
    const [token] = tokens(game, "Adaptive Shimmerer");
    // Three of its own and the additional one, plus Hardened Scales' one.
    expect(counters(game, token)).toBe(5);
    expect(game.events.filter((e) => e.type === "counter-added" && e.object === token)).toHaveLength(1);
  });

  it("a copy that chooses as it enters still gets the counter", () => {
    const { game, a } = table();
    const lake = mirrorlake(game);
    const automaton = spawn(game, "Adaptive Automaton");
    a.chooseCreatureTypeFn = () => "Elf";
    activate(game, lake, 1, { targets: [ref(automaton)] });
    const [token] = tokens(game, "Adaptive Automaton");
    expect(game.state.objects[token].chosenCreatureType).toBe("Elf");
    expect(counters(game, token)).toBe(1);
  });

  it("isn't a copiable value: a copy of the token enters with none", () => {
    const { game } = table();
    const lake = mirrorlake(game);
    const bears = spawn(game, "Grizzly Bears");
    activate(game, lake, 1, { targets: [ref(bears)] });
    const [token] = tokens(game, "Grizzly Bears");
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 1 }, [ref(token)]);
    const second = tokens(game, "Grizzly Bears").find((id) => id !== token);
    expect(second).toBeDefined();
    expect(counters(game, second as ObjectId)).toBe(0);
  });

  it("a doubler's extra copy has the counter too, and so does Chatterfang's Squirrel (its ruling)", () => {
    const doubled = table();
    const lake = mirrorlake(doubled.game);
    spawn(doubled.game, "Parallel Lives");
    const bears = spawn(doubled.game, "Grizzly Bears");
    activate(doubled.game, lake, 1, { targets: [ref(bears)] });
    const copies = tokens(doubled.game, "Grizzly Bears");
    expect(copies).toHaveLength(2);
    expect(copies.map((id) => counters(doubled.game, id))).toEqual([1, 1]);

    const { game } = table();
    const second = mirrorlake(game);
    spawn(game, "Chatterfang, Squirrel General");
    const giant = spawn(game, "Hill Giant");
    activate(game, second, 1, { targets: [ref(giant)] });
    const [copy] = tokens(game, "Hill Giant");
    expect(counters(game, copy)).toBe(1);
    const squirrels = game.battlefield.filter((id) => game.state.objects[id].isToken === true && id !== copy);
    expect(squirrels).toHaveLength(1);
    expect(counters(game, squirrels[0])).toBe(1);
    expect(pt(game, squirrels[0])).toEqual({ power: 2, toughness: 2 });
  });

  it("an Angel made in the copy's place enters with the counter; with Chatterfang too, both do", () => {
    const { game } = table();
    const lake = mirrorlake(game);
    spawn(game, "Divine Visitation");
    const bears = spawn(game, "Grizzly Bears");
    activate(game, lake, 1, { targets: [ref(bears)] });
    expect(tokens(game, "Grizzly Bears")).toHaveLength(0);
    const angels = game.battlefield.filter((id) => game.state.objects[id].isToken === true);
    expect(angels).toHaveLength(1);
    expect(counters(game, angels[0])).toBe(1);
    expect(pt(game, angels[0])).toEqual({ power: 5, toughness: 5 });

    // The Squirrel beside the copy becomes an Angel too.
    const both = table();
    const second = mirrorlake(both.game);
    spawn(both.game, "Divine Visitation");
    spawn(both.game, "Chatterfang, Squirrel General");
    const giant = spawn(both.game, "Hill Giant");
    activate(both.game, second, 1, { targets: [ref(giant)] });
    const made = both.game.battlefield.filter((id) => both.game.state.objects[id].isToken === true);
    expect(made.map((id) => counters(both.game, id))).toEqual([1, 1]);
  });

  it("is only at sorcery speed", () => {
    const { game } = table({ step: "upkeep" });
    const lake = mirrorlake(game);
    const bears = spawn(game, "Grizzly Bears");
    expect(() => activate(game, lake, 1, { targets: [ref(bears)] })).toThrow();
  });
});

// Counters an effect puts on the tokens it made, once they're there
// (`thenCounters`): on what a replacement made in a token's place or beside it
// too. "Anything else specified in the effect creating the token … applies to
// both the original tokens and the Squirrels" (Chatterfang's ruling, and Divine
// Visitation's of its Angels), and the counters put on a Fractal are among it
// (Adrix and Nev, Twincasters's ruling).
describe("thenCounters and a would-create-token replacement", () => {
  const made = (game: Game): ObjectId[] => game.battlefield.filter((id) => game.state.objects[id].isToken === true);

  it("a token copy's go on the copy and on Chatterfang's Squirrel beside it", () => {
    const { game } = table();
    spawn(game, "Chatterfang, Squirrel General");
    const giant = spawn(game, "Hill Giant");
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 1, thenCounters: { kind: "+1/+1", amount: 2 } }, [ref(giant)]);
    const [copy] = tokens(game, "Hill Giant");
    expect(counters(game, copy)).toBe(2);
    const squirrels = made(game).filter((id) => id !== copy);
    expect(squirrels).toHaveLength(1);
    expect(counters(game, squirrels[0])).toBe(2);
  });

  it("a token copy's go on the Angel made in its place; with Chatterfang too, on both", () => {
    const { game } = table();
    spawn(game, "Divine Visitation");
    const bears = spawn(game, "Grizzly Bears");
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 1, thenCounters: { kind: "+1/+1", amount: 2 } }, [ref(bears)]);
    expect(made(game).map((id) => counters(game, id))).toEqual([2]);

    const both = table();
    spawn(both.game, "Divine Visitation");
    spawn(both.game, "Chatterfang, Squirrel General");
    const giant = spawn(both.game, "Hill Giant");
    both.game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 1, thenCounters: { kind: "+1/+1", amount: 2 } }, [ref(giant)]);
    expect(made(both.game).map((id) => counters(both.game, id))).toEqual([2, 2]);
  });

  it("Fractal Summoning's go on the Fractal and on Chatterfang's Squirrel", () => {
    const { game } = table();
    spawn(game, "Chatterfang, Squirrel General");
    lands(game, "Forest", 5);
    cast(game, toHand(game, "Fractal Summoning"), { x: 3 });
    const [fractal] = tokens(game, "Fractal Token");
    expect(counters(game, fractal)).toBe(3);
    const squirrels = made(game).filter((id) => id !== fractal);
    expect(squirrels).toHaveLength(1);
    expect(counters(game, squirrels[0])).toBe(3);
  });

  it("Fractal Summoning's go on the Angel made in the Fractal's place", () => {
    const { game } = table();
    spawn(game, "Divine Visitation");
    lands(game, "Forest", 5);
    cast(game, toHand(game, "Fractal Summoning"), { x: 3 });
    expect(made(game).map((id) => counters(game, id))).toEqual([3]);
  });
});

describe("Ochre Jelly", () => {
  it("splits at the next end step into a copy with half its counters, rounded down, again and again", () => {
    const { game } = table();
    lands(game, "Forest", 6);
    const jelly = toHand(game, "Ochre Jelly");
    cast(game, jelly, { x: 5 });
    expect(counters(game, jelly)).toBe(5);
    destroy(game, jelly);
    expect(tokens(game, "Ochre Jelly")).toHaveLength(0);

    nextTurn(game);
    const [first] = tokens(game, "Ochre Jelly");
    expect(counters(game, first)).toBe(2);
    expect(pt(game, first)).toEqual({ power: 2, toughness: 2 });

    // The token, which ceases to exist as it dies, splits too: two is enough.
    destroy(game, first);
    nextTurn(game);
    const [second] = tokens(game, "Ochre Jelly");
    expect(second).not.toBe(first);
    expect(counters(game, second)).toBe(1);

    // One counter isn't two or more.
    destroy(game, second);
    nextTurn(game);
    expect(tokens(game, "Ochre Jelly")).toHaveLength(0);
  });

  it("with fewer than two counters it doesn't split", () => {
    const { game } = table();
    lands(game, "Forest", 2);
    const jelly = toHand(game, "Ochre Jelly");
    cast(game, jelly, { x: 1 });
    destroy(game, jelly);
    nextTurn(game);
    expect(tokens(game, "Ochre Jelly")).toHaveLength(0);
  });
});
