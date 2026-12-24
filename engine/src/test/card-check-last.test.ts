/**
 * What a check of the most played cards against their text and rulings found
 * (2026-12-23) about tokens created instead of others, damage and searches
 * that are one event, and one token of a stack.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import { B, cast, D, enter, lands, life, ref, settle, spawn, table, toHand } from "./harness.js";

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

describe("tokens one instruction creates for each of several are asked about once, all of them (rules 608.2f, 614.1a)", () => {
  /** Twinflame on Grizzly Bears and Craw Wurm beside `by`, alice giving `answer` whenever asked, and a Hill Giant to copy. */
  const twinflame = (by: string, answer: number): { asked: number; tokens: string[] } => {
    const { game, a } = table();
    lands(game, "Mountain", 5);
    const giant = spawn(game, "Hill Giant");
    replacer(game, by, giant);
    const targets = [spawn(game, "Grizzly Bears"), spawn(game, "Craw Wurm")];
    let asked = 0;
    a.chooseModesFn = () => {
      asked += 1;
      return [answer];
    };
    a.choosePermanentsFn = () => [giant];
    cast(game, toHand(game, "Twinflame"), { targets: targets.map(ref) });
    return { asked, tokens: tokens(game) };
  };

  it("Twinflame's two copies are one creation: Jinnie Fay is asked once", () => {
    expect(twinflame(JINNIE, 0)).toEqual({ asked: 1, tokens: ["Craw Wurm", "Grizzly Bears"] });
    expect(twinflame(JINNIE, 1)).toEqual({ asked: 1, tokens: times(2, CAT) });
  });

  it("Twinflame's two copies are both the turn's first: Esix, Moonlit Meditation and Mirrormind Crown take both", () => {
    for (const by of ["Esix, Fractal Bloom", "Moonlit Meditation", "Mirrormind Crown"]) {
      expect([by, twinflame(by, 1)]).toEqual([by, { asked: 1, tokens: times(2, "Hill Giant") }]);
      expect([by, twinflame(by, 0)]).toEqual([by, { asked: 1, tokens: ["Craw Wurm", "Grizzly Bears"] }]);
    }
  });

  it("Clone Legion: every creature of the player, and 'Create the tokens' still has them enter together", () => {
    const legion = (by: string, answer: number): string[] => {
      const { game, a } = table();
      lands(game, "Island", 9);
      const giant = spawn(game, "Hill Giant");
      replacer(game, by, giant);
      spawn(game, "Grizzly Bears", B);
      spawn(game, "Soul Warden", B);
      a.chooseModesFn = () => [answer];
      cast(game, toHand(game, "Clone Legion"), { targets: [ref(B)] });
      // The Warden's token sees the Bears' enter with it.
      expect(life(game)).toBe(answer === 0 ? 21 : 20);
      return tokens(game);
    };
    expect(legion("Moonlit Meditation", 0)).toEqual(["Grizzly Bears", "Soul Warden"]);
    expect(legion("Moonlit Meditation", 1)).toEqual(times(2, "Hill Giant"));
    expect(legion(JINNIE, 0)).toEqual(["Grizzly Bears", "Soul Warden"]);
  });

  it("Faerie Slumber Party: two for each opponent whose creature was returned, four in all", () => {
    const party = (answer: number): { asked: number; tokens: string[] } => {
      const { game, a } = table({ players: 4 });
      lands(game, "Island", 6);
      replacer(game, "Moonlit Meditation", spawn(game, "Sol Ring"));
      for (const player of [B, D]) spawn(game, "Grizzly Bears", player);
      let asked = 0;
      a.chooseModesFn = () => {
        asked += 1;
        return [answer];
      };
      cast(game, toHand(game, "Faerie Slumber Party"));
      return { asked, tokens: tokens(game) };
    };
    expect(party(1)).toEqual({ asked: 1, tokens: times(4, "Sol Ring") });
    const plain = party(0);
    expect([plain.asked, plain.tokens.length, new Set(plain.tokens).size]).toEqual([1, 4, 1]);
  });
});
