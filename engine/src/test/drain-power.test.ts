/**
 * Drain Power: "Target player activates a mana ability of each land they
 * control. Then that player loses all unspent mana and you add the mana lost
 * this way." — the `activate-mana-of-each-land` effect (rule 605.3a: the
 * target player chooses, land by land, which mana ability and colour, asked
 * as a `choose-modes` of each different one, lands alike one answer) and
 * `lose-unspent-mana`'s `addLostTo`. Pygmy Hippo shares the question, its
 * player the defending one (`who`), the amount lost read as X (`then`).
 */
import { describe, expect, it } from "vitest";

import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";

import { A, B, attack, cast, lands, life, pickModes, settle, spawn, table, toHand } from "./harness.js";

const pool = (game: Game, player: PlayerId): string =>
  game.state.players[player].manaPool
    .flatMap((unit) => Array.from({ length: unit.count ?? 1 }, () => unit.type))
    .sort()
    .join("");

/** Drain Power cast by A at B, with A's Islands to pay for it. */
function drain(game: Game): void {
  lands(game, "Island", 2, A);
  const spell = toHand(game, "Drain Power");
  cast(game, spell, { targets: [{ kind: "player", player: B }] });
}

describe("Drain Power", () => {
  it("taps each of their lands for mana, and you get it", () => {
    const { game, b } = table();
    const asked: (readonly string[])[] = [];
    b.chooseModesFn = (_view, _min, _max, texts) => {
      asked.push(texts);
      return [0];
    };
    const theirs = [...lands(game, "Forest", 2, B), ...lands(game, "Island", 1, B)];
    drain(game);
    expect(theirs.every((id) => game.state.objects[id].tapped)).toBe(true);
    expect(pool(game, B)).toBe("");
    expect(pool(game, A)).toBe("GGU");
    // Forest or Island, twice: then one way is left and nothing is asked.
    expect(asked.length).toBe(2);
    expect(asked[0]).toHaveLength(2);
  });

  it("they choose the colour of a land that makes either", () => {
    const { game, b } = table();
    const tundra = spawn(game, "Tundra", B);
    let offered: readonly string[] = [];
    b.chooseModesFn = (_view, _min, _max, texts) => {
      offered = texts;
      return [texts.findIndex((text) => text.includes("{W}"))];
    };
    drain(game);
    expect(offered).toHaveLength(2);
    expect(game.state.objects[tundra].tapped).toBe(true);
    expect(pool(game, A)).toBe("W");
  });

  it("they choose the order: a filter land paid from a land's mana first", () => {
    const { game, b } = table();
    const plains = spawn(game, "Plains", B);
    const gate = spawn(game, "Mystic Gate", B);
    b.chooseModesFn = (_view, _min, _max, texts) => {
      // The Plains first; then the Gate's filter, for {W}{W}.
      const first = texts.findIndex((text) => text.startsWith("Plains"));
      return [first >= 0 ? first : texts.findIndex((text) => text.includes("{W}{W}"))];
    };
    drain(game);
    expect(game.state.objects[plains].tapped).toBe(true);
    expect(game.state.objects[gate].tapped).toBe(true);
    expect(pool(game, A)).toBe("WW");
  });

  it("a cost's choice is theirs: Lake of the Dead sacrificing a Swamp", () => {
    const { game, b } = table();
    const lake = spawn(game, "Lake of the Dead", B);
    const swamp = spawn(game, "Swamp", B);
    let offered: readonly string[] = [];
    b.chooseModesFn = (_view, _min, _max, texts) => {
      if (offered.length === 0) offered = texts;
      return [Math.max(0, texts.findIndex((text) => text.includes("sacrificing Swamp")))];
    };
    drain(game);
    expect(offered.some((text) => text.includes("Add {B}{B}{B}{B}. (sacrificing Swamp)"))).toBe(true);
    expect(game.state.objects[lake].tapped).toBe(true);
    expect(game.state.objects[swamp].zone).toBe("graveyard");
    expect(pool(game, A)).toBe("BBBB");
  });

  it("which creature a land's cost taps is theirs: Survivors' Encampment", () => {
    const { game, b } = table();
    const camp = spawn(game, "Survivors' Encampment", B);
    const bears = spawn(game, "Grizzly Bears", B);
    const elves = spawn(game, "Llanowar Elves", B);
    game.state.objects[bears].summoningSick = false;
    game.state.objects[elves].summoningSick = false;
    let offered: readonly string[] = [];
    b.chooseModesFn = (_view, _min, _max, texts) => {
      offered = texts;
      return [Math.max(0, texts.findIndex((text) => text.includes("{R}") && text.includes("tapping Grizzly Bears")))];
    };
    drain(game);
    expect(offered.some((text) => text.includes("tapping Llanowar Elves"))).toBe(true);
    expect(game.state.objects[camp].tapped).toBe(true);
    expect(game.state.objects[bears].tapped).toBe(true);
    expect(game.state.objects[elves].tapped).toBe(false);
    expect(pool(game, A)).toBe("R");
  });

  it("cast at yourself: your lands, though you hold priority as it resolves", () => {
    const { game, a } = table();
    let asked = 0;
    a.chooseModesFn = () => {
      asked += 1;
      return [0];
    };
    const mine = [spawn(game, "Plains", A), spawn(game, "Forest", A)];
    lands(game, "Island", 2, A);
    const spell = toHand(game, "Drain Power");
    cast(game, spell, { targets: [{ kind: "player", player: A }] });
    expect(asked).toBe(1);
    expect(mine.every((id) => game.state.objects[id].tapped)).toBe(true);
    expect(pool(game, A)).toBe("GW");
  });

  it("mana they had floating is lost to you too", () => {
    const { game } = table();
    game.state.players[B].manaPool = [{ type: "R" }];
    lands(game, "Mountain", 1, B);
    drain(game);
    expect(pool(game, B)).toBe("");
    expect(pool(game, A)).toBe("RR");
  });

  it("a tapped land is passed over; with nothing to tap, nothing is asked or added", () => {
    const { game, b } = table();
    let asked = false;
    b.chooseModesFn = () => {
      asked = true;
      return [0];
    };
    lands(game, "Forest", 2, B).forEach((id) => (game.state.objects[id].tapped = true));
    drain(game);
    expect(asked).toBe(false);
    expect(pool(game, A)).toBe("");
  });
});

describe("Pygmy Hippo", () => {
  it("unblocked: defending player taps their lands and loses it; {C} that much in your next main phase", () => {
    const { game, a, b } = table();
    const hippo = spawn(game, "Pygmy Hippo");
    const theirs = [...lands(game, "Forest", 2, B), ...lands(game, "Island", 1, B)];
    let asked = 0;
    b.chooseModesFn = () => {
      asked += 1;
      return [0];
    };
    pickModes(a, 0);
    attack(game, a, [hippo]);
    expect(theirs.every((id) => game.state.objects[id].tapped)).toBe(true);
    expect(asked).toBeGreaterThan(0);
    // It assigned no combat damage.
    expect(life(game, B)).toBe(20);
    expect(pool(game, B)).toBe("");
    // The {C} at the beginning of the postcombat main phase, resolved.
    settle(game);
    expect(pool(game, A)).toBe("CCC");
  });

  it("declined: it deals its damage and their lands stay untapped", () => {
    const { game, a } = table();
    const hippo = spawn(game, "Pygmy Hippo");
    const theirs = lands(game, "Forest", 2, B);
    pickModes(a);
    attack(game, a, [hippo]);
    expect(theirs.some((id) => game.state.objects[id].tapped)).toBe(false);
    expect(life(game, B)).toBe(18);
    expect(pool(game, A)).toBe("");
  });
});
