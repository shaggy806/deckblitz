/**
 * Batch 348: Exchange of Words — exchanging two creatures' text boxes for as
 * long as it remains on the battlefield (rules 612.5, 701.12h; the
 * `exchange-text-boxes` effect, `PtModifier.textBox`).
 */
import { describe, expect, it } from "vitest";

import { A, B, destroy, enter, keywords, pickTargets, pt, settle, spawn, subtypes, table } from "./harness.js";

const WORDS = "Exchange of Words";

describe("Exchange of Words (rules 612.5, 701.12h)", () => {
  it("swaps the two creatures' abilities, never their P/T or types, until it leaves", () => {
    const { game, a } = table();
    const angel = spawn(game, "Serra Angel", B);
    const bears = spawn(game, "Grizzly Bears");
    pickTargets(a, angel, bears);
    const words = enter(game, WORDS);

    expect([...keywords(game, bears)].sort()).toEqual(["flying", "vigilance"]);
    expect(keywords(game, angel).size).toBe(0);
    expect(pt(game, bears)).toEqual({ power: 2, toughness: 2 });
    expect(subtypes(game, angel)).toEqual(["Angel"]);
    expect(game.viewFor(A).objects[angel]?.text ?? "").not.toMatch(/Flying/);

    destroy(game, words);
    expect(keywords(game, bears).size).toBe(0);
    expect([...keywords(game, angel)].sort()).toEqual(["flying", "vigilance"]);
  });

  it("keeps one creature's new text after the other leaves (the ruling)", () => {
    const { game, a } = table();
    const angel = spawn(game, "Serra Angel", B);
    const bears = spawn(game, "Grizzly Bears");
    pickTargets(a, angel, bears);
    enter(game, WORDS);

    destroy(game, angel);
    expect([...keywords(game, bears)].sort()).toEqual(["flying", "vigilance"]);
  });

  it("exchanges nothing if it leaves before its trigger resolves (611.2b)", () => {
    const { game, a } = table();
    const angel = spawn(game, "Serra Angel", B);
    const bears = spawn(game, "Grizzly Bears");
    pickTargets(a, angel, bears);
    const words = enter(game, WORDS, A, { settle: false });
    game.advanceUntil((s) => s.zones.shared.stack.length > 0 || (s.pendingTriggers.length === 0 && s.awaiting === null));
    expect(game.state.zones.shared.stack.length).toBe(1);

    destroy(game, words);
    settle(game);
    expect(keywords(game, bears).size).toBe(0);
    expect([...keywords(game, angel)].sort()).toEqual(["flying", "vigilance"]);
  });

  it("hands over the text as it then was, an older text change included, and that change comes back with it (613.7)", () => {
    const { game, a } = table();
    const knight = spawn(game, "Black Knight", B);
    const bears = spawn(game, "Grizzly Bears");
    // Magical Hack's change: "white" becomes "red" in the Knight's text.
    game.debugApplyEffect(
      A,
      { kind: "change-text", target: 0, words: "color", from: "white", to: "red", duration: "permanent" },
      [{ kind: "object", object: knight }],
    );
    settle(game);
    expect(game.viewFor(A).objects[knight]?.text ?? "").toMatch(/protection from red/i);

    pickTargets(a, knight, bears);
    const words = enter(game, WORDS);
    // The Bears hold the changed text; the Knight's change applied to the
    // text it no longer has.
    expect(game.viewFor(A).objects[bears]?.text ?? "").toMatch(/protection from red/i);
    expect(keywords(game, bears).has("first-strike")).toBe(true);
    expect(keywords(game, knight).has("first-strike")).toBe(false);
    // A newer change reaches the text the Bears hold now, on top of the old.
    game.debugApplyEffect(
      A,
      { kind: "change-text", target: 0, words: "color", from: "red", to: "green", duration: "end-of-turn" },
      [{ kind: "object", object: bears }],
    );
    settle(game);
    expect(game.viewFor(A).objects[bears]?.text ?? "").toMatch(/protection from green/i);

    destroy(game, words);
    expect(game.viewFor(A).objects[knight]?.text ?? "").toMatch(/protection from red/i);
    expect(game.viewFor(A).objects[bears]?.text ?? "").not.toMatch(/protection/i);
    expect(keywords(game, knight).has("first-strike")).toBe(true);
    expect(keywords(game, bears).has("first-strike")).toBe(false);
  });

  it("doesn't let an older text change reach the text a creature takes in the exchange (613.7)", () => {
    const { game, a } = table();
    const knight = spawn(game, "Black Knight", B);
    const bears = spawn(game, "Grizzly Bears");
    // A change of a word the Bears' own text hasn't got (rule 612.2).
    game.debugApplyEffect(
      A,
      { kind: "change-text", target: 0, words: "color", from: "white", to: "red", duration: "permanent" },
      [{ kind: "object", object: bears }],
    );
    settle(game);
    pickTargets(a, knight, bears);
    enter(game, WORDS);
    expect(game.viewFor(A).objects[bears]?.text ?? "").toMatch(/protection from white/i);
  });
});
