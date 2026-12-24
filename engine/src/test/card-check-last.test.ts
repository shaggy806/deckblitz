/**
 * What a check of the most played cards against their text and rulings found
 * (2026-12-23) about tokens created instead of others, damage and searches
 * that are one event, and one token of a stack.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import {
  A,
  attack,
  B,
  C,
  cast,
  counters,
  D,
  destroy,
  enter,
  keywords,
  lands,
  life,
  named,
  nextTurn,
  pickModes,
  pickPermanents,
  pt,
  ref,
  settle,
  spawn,
  table,
  toGraveyard,
  toHand,
  tokensNamed,
  toStep,
  zone,
} from "./harness.js";

/** Every token on the battlefield, a stack once per token, by name. */
const tokens = (game: Game): string[] =>
  game.battlefield
    .map((id) => game.state.objects[id])
    .filter((o) => o.isToken)
    .flatMap((o) => Array.from({ length: o.stackCount ?? 1 }, () => o.cardName))
    .sort();

const JINNIE = "Jinnie Fay, Jetmir's Second";
const CAT = "2/2 Green Cat Token (Haste)";
const times = (n: number, name: string): string[] => Array.from({ length: n }, () => name);

/** `by` on alice's side, on `host` where it is attached to something. */
const replacer = (game: Game, by: string, host: ObjectId): void => {
  const id = spawn(game, by);
  if (by === "Moonlit Meditation" || by === "Mirrormind Crown") game.state.objects[id].attachedTo = host;
};

describe("an effect asked whether its tokens are created goes on as it was (rules 608.2c, 614.1a)", () => {
  /** What alice has made beside `by`, a Hill Giant hers to copy, once `made` has happened and she has given `answer`. */
  const beside = (by: string, answer: number, made: (game: Game) => void): string[] => {
    const { game, a } = table();
    const giant = spawn(game, "Hill Giant");
    replacer(game, by, giant);
    a.chooseModesFn = () => [answer];
    a.choosePermanentsFn = () => [giant];
    made(game);
    return tokens(game);
  };

  it("Miirym, Sentinel Wyrm: 'a token that's a copy of it', the Dragon that entered", () => {
    const dragon = (game: Game): void => {
      spawn(game, "Miirym, Sentinel Wyrm");
      enter(game, "Shivan Dragon");
    };
    expect(beside(JINNIE, 0, dragon)).toEqual(["Shivan Dragon"]);
    expect(beside(JINNIE, 1, dragon)).toEqual([CAT]);
    expect(beside("Moonlit Meditation", 0, dragon)).toEqual(["Shivan Dragon"]);
    expect(beside("Moonlit Meditation", 1, dragon)).toEqual(["Hill Giant"]);
  });

  it("Hornet Nest: 'that many' tokens, the damage it was dealt", () => {
    const hornets = (game: Game): void => {
      const nest = spawn(game, "Hornet Nest");
      game.debugApplyEffect(B, { kind: "damage", target: 0, amount: 3 }, [ref(nest)], { source: spawn(game, "Prodigal Sorcerer", B) });
      settle(game);
    };
    expect(beside(JINNIE, 0, hornets)).toEqual(times(3, "Insect Token (Flying, Deathtouch)"));
    expect(beside(JINNIE, 1, hornets)).toEqual(times(3, CAT));
    expect(beside("Moonlit Meditation", 1, hornets)).toEqual(times(3, "Hill Giant"));
  });
});
