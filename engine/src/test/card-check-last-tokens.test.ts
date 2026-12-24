/**
 * The last of what a check of the most played cards against their text and
 * rulings found (2026-12-24): tokens created instead of others, one token of a
 * stack, one damage event, one search, and what isn't a target.
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { ObjectId } from "../primitives.js";
import {
  A, B, cast, counters, keywords, lands, named, nextTurn, pickModes, pickPermanents, pt, ref, settle, spawn, table, toHand, tokensNamed, toStep,
} from "./harness.js";

describe("\"create that many tokens\" of a `create-token-copy` of `{ each }`", () => {
  it("Second Harvest over three Goblins under Moonlit Meditation makes three copies of the enchanted creature", () => {
    const { game, a } = table();
    lands(game, "Forest", 4);
    const giant = spawn(game, "Hill Giant");
    game.debugApplyEffect(A, { kind: "create-token", token: "Goblin Token", count: 3 }, []);
    // Her next turn: its first tokens are Second Harvest's.
    nextTurn(game);
    nextTurn(game);
    game.state.objects[spawn(game, "Moonlit Meditation")].attachedTo = giant;
    a.chooseModesFn = () => [1];
    cast(game, toHand(game, "Second Harvest"));
    expect(tokensNamed(game, "Hill Giant", A)).toBe(3);
  });
});

describe("Tokens created instead: what else the effect says of its tokens still applies to them", () => {
  const YES = 1;
  /** Alice, on her turn, with a Hill Giant to copy in the place of the first tokens she would create, and lands for anything here. */
  const board = (by: "Esix, Fractal Bloom" | "Moonlit Meditation"): { game: Game; giant: ObjectId } => {
    const { game, a } = table();
    for (const land of ["Island", "Swamp", "Mountain", "Forest"]) lands(game, land, 8);
    const giant = spawn(game, "Hill Giant");
    if (by === "Moonlit Meditation") cast(game, toHand(game, by), { targets: [ref(giant)] });
    else spawn(game, by);
    pickModes(a, YES);
    pickPermanents(a, giant);
    return { game, giant };
  };
  /** The copies of Hill Giant made: how many, and what was said of them besides. */
  const made = (game: Game): readonly string[] => [
    ...new Set(
      named(game, "Hill Giant", A)
        .filter((id) => game.state.objects[id].isToken)
        .map((id) => `${game.state.objects[id].tapped ? "tapped" : "untapped"} ${pt(game, id).power}/${pt(game, id).toughness} ${[...keywords(game, id)].join(" ")}`.trim()),
    ),
  ];
  const copies = (game: Game): number => tokensNamed(game, "Hill Giant", A);

  for (const by of ["Moonlit Meditation", "Esix, Fractal Bloom"] as const) {
    const control = by === "Moonlit Meditation" ? "control: " : "";

    it(`${control}Army of the Damned, "thirteen tapped" tokens: tapped under ${by} too`, () => {
      const { game } = board(by);
      cast(game, toHand(game, "Army of the Damned"));
      expect(copies(game)).toBe(13);
      expect(made(game)).toEqual(["tapped 3/3"]);
    });

    it(`${control}Molten Duplication, "It gains haste until end of turn. Sacrifice it at the beginning of the next end step": ${by}`, () => {
      const { game } = board(by);
      cast(game, toHand(game, "Molten Duplication"), { targets: [ref(spawn(game, "Sol Ring"))] });
      expect(made(game)).toEqual(["untapped 3/3 haste"]);
      toStep(game, "end");
      settle(game);
      expect(copies(game)).toBe(0);
    });

    it(`${control}Fractal Summoning, "Put X +1/+1 counters on it": ${by}`, () => {
      const { game } = board(by);
      cast(game, toHand(game, "Fractal Summoning"), { x: 3 });
      expect(copies(game)).toBe(1);
      expect(made(game)).toEqual(["untapped 6/6"]);
    });
  }
});

describe("a copy another player's effect has you create is your token event (rule 614.1a)", () => {
  /** Alice, on her turn, casts `name` on her own Hill Giant beside `by`, taking its copies of bob's Craw Wurm wherever she is asked. */
  const beside = (name: string, who: typeof A): { asked: number; copies: number } => {
    const { game, a } = table();
    lands(game, "Swamp", 3);
    lands(game, "Island", 1);
    spawn(game, "Esix, Fractal Bloom", A);
    const giant = spawn(game, "Hill Giant", who);
    pickPermanents(a, spawn(game, "Craw Wurm", B));
    let asked = 0;
    a.chooseModesFn = () => {
      asked += 1;
      return [1];
    };
    cast(game, toHand(game, name), { targets: [ref(giant)] });
    return { asked, copies: tokensNamed(game, "Craw Wurm", A) };
  };

  it("Saw in Half, \"its controller creates two tokens\": asked of their own Esix, as by Pongify's Ape", () => {
    expect(beside("Pongify", A)).toEqual({ asked: 1, copies: 1 });
    expect(beside("Saw in Half", A)).toEqual({ asked: 1, copies: 2 });
  });

  it("Saw in Half on bob's creature: bob creates them, so alice isn't asked", () => {
    expect(beside("Saw in Half", B)).toEqual({ asked: 0, copies: 0 });
  });
});
