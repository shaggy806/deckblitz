/**
 * What a copy spell copies (`bot/copy-targets.ts`) and the synergy table it
 * looks by (`bot/entrance-table.ts`): Doppelgang took the biggest permanents
 * on the table, legends first, and tried no other set (2026-12-16).
 */

import { describe, expect, it } from "vitest";

import { chooseTogether } from "../bot/enter-together.js";
import type { EnteringSearch } from "../bot/enter-together.js";
import { entranceRow, paidFor } from "../bot/entrance-table.js";
import type { Paid } from "../bot/entrance-table.js";
import { EvalBotController } from "../bot/eval-bot.js";
import type { TargetRef } from "../target.js";
import { A, B, lands, spawn, table, toHand } from "./harness.js";

const { game: shared } = table();
const row = (name: string) => {
  const found = entranceRow(shared.registry, name);
  if (found === undefined) throw new Error(`no ${name}`);
  return found;
};

describe("the synergy table", () => {
  it("pays Terror of the Peaks by what enters, the bigger the more", () => {
    const terror = row("Terror of the Peaks");
    const entering = (name: string) => paidFor(terror, row(name), true).asItEnters;
    expect(entering("Craw Wurm")).toBeGreaterThan(entering("Grizzly Bears"));
    expect(entering("Sol Ring")).toBe(0);
    expect(paidFor(row("Craw Wurm"), terror, true)).toEqual({ asItEnters: 0, whileItStays: 0, again: 0 });
  });

  it("tells a card from a token copy of it: Miirym wants the card", () => {
    const miirym = row("Miirym, Sentinel Wyrm");
    expect(paidFor(miirym, row("Shivan Dragon"), false).asItEnters).toBeGreaterThan(0);
    expect(paidFor(miirym, row("Shivan Dragon"), true).asItEnters).toBe(0);
    // A second one of it, worth what it is.
    expect(paidFor(miirym, row("Hellkite Courser"), false).again).toBe(1);
    expect(paidFor(miirym, row("Grizzly Bears"), false).again).toBe(0);
    expect(paidFor(row("Panharmonicon"), row("Mulldrifter"), false).again).toBeGreaterThan(0);
    expect(paidFor(row("Panharmonicon"), row("Grizzly Bears"), false).again).toBe(0);
  });

  it("counts the tokens that come with it", () => {
    const tremors = row("Impact Tremors");
    // Grave Titan and its two Zombies.
    expect(paidFor(tremors, row("Grave Titan"), true).asItEnters).toBe(3 * paidFor(tremors, row("Grizzly Bears"), true).asItEnters);
  });

  it("pays an anthem for what stays", () => {
    const paid = paidFor(row("Elesh Norn, Grand Cenobite"), row("Grizzly Bears"), true);
    expect(paid.asItEnters).toBe(0);
    expect(paid.whileItStays).toBeGreaterThan(0);
  });

  it("reads a card once", () => {
    expect(row("Grave Titan")).toBe(row("Grave Titan"));
  });
});

describe("choosing a set to copy", () => {
  const ref = (object: string): TargetRef => ({ kind: "object", object }) as TargetRef;
  const none: Paid = { asItEnters: 0, whileItStays: 0, again: 0 };
  /** Eight permanents worth their own number, two of which, `a` and `b`, are
   * worth a hundred together. */
  function search(extra: Partial<EnteringSearch> = {}): { search: EnteringSearch; sets: string[][] } {
    const sets: string[][] = [];
    const options = ["h8", "g7", "f6", "e5", "d4", "c3", "b2", "a1"].map(ref);
    const id = (t: TargetRef) => (t.kind === "object" ? (t.object as string) : "");
    const worth = (t: TargetRef) => Number(id(t).slice(1));
    return {
      sets,
      search: {
        options,
        most: 2,
        copies: (n) => n,
        onlyOne: () => false,
        likely: worth,
        alone: worth,
        paid: () => none,
        play: (members) => {
          const named = members.map(id);
          sets.push(named);
          return members.reduce((sum, m) => sum + worth(m), 0) + (named.includes("a1") && named.includes("b2") ? 100 : 0);
        },
        done: () => false,
        ...extra,
      },
    };
  }

  it("finds a pair the table knows of in the first set it plays", () => {
    const pair = (there: TargetRef, entering: TargetRef): Paid =>
      JSON.stringify([there, entering]) === JSON.stringify([ref("a1"), ref("b2")]) ? { asItEnters: 20, whileItStays: 0, again: 0 } : none;
    const { search: s, sets } = search({ paid: pair });
    const found = chooseTogether(s, { members: [], score: 0 });
    expect(new Set(found.members)).toEqual(new Set([ref("a1"), ref("b2")]));
    expect(new Set(sets[0])).toEqual(new Set(["a1", "b2"]));
  });

  it("counts one copy of a legend", () => {
    // Worth eight as a legend, its second copy gone at once; the seven isn't.
    const { search: s, sets } = search({ onlyOne: (t) => t.kind === "object" && t.object === ("h8" as string) });
    chooseTogether(s, { members: [], score: 0 });
    expect(sets[0]).not.toContain("h8");
  });

  it("builds the next set without what the fatal ones shared", () => {
    const base = search();
    const { sets } = base;
    const found = chooseTogether(
      { ...base.search, play: (members) => (members.some((m) => m.kind === "object" && m.object === ("h8" as string)) ? (sets.push(["fatal"]), null) : base.search.play(members)) },
      { members: [], score: 0 },
    );
    expect(sets[0]).toEqual(["fatal"]);
    expect(sets[1]).toEqual(["f6", "e5"]);
    expect(found.members.some((m) => m.kind === "object" && m.object === ("h8" as string))).toBe(false);
  });

  it("keeps the leading set by its average, not by one lucky shuffle", () => {
    // Alone worth the same; on the shuffle first seen `a` and `c` come out far
    // ahead, and on every other `a` and `b` do.
    const { search: s } = search({
      alone: () => 5,
      paid: (there, entering) =>
        JSON.stringify([there, entering]) === JSON.stringify([ref("a1"), ref("b2")]) ? { asItEnters: 1, whileItStays: 0, again: 0 } : none,
      play: (members) => (new Set(members.map((m) => JSON.stringify(m))).has(JSON.stringify(ref("c3"))) ? 60 : 50),
      again: (members) => (members.every((m) => m.kind === "object" && ["a1", "b2"].includes(m.object as string)) ? 55 : 10),
    });
    expect(new Set(chooseTogether(s, { members: [], score: 0 }).members)).toEqual(new Set([ref("a1"), ref("b2")]));
  });

  it("keeps the start where nothing beats it, and stops when told", () => {
    const start = { members: [ref("c3")], score: 1000 };
    expect(chooseTogether(search().search, start)).toBe(start);
    const { search: s, sets } = search({ done: () => true });
    expect(chooseTogether(s, start)).toBe(start);
    expect(sets).toEqual([]);
  });
});

describe("v2 and Doppelgang", () => {
  it("copies what wins together, not what is biggest", () => {
    const { game } = table({ life: 30 });
    lands(game, "Forest", 4);
    lands(game, "Island", 4);
    game.state.zones.perPlayer[A].hand = [];
    const card = toHand(game, "Doppelgang");
    // Two Terrors of the Peaks see each other and two Craw Wurms: thirty-four.
    const terror = spawn(game, "Terror of the Peaks", B);
    const wurm = spawn(game, "Craw Wurm", B);
    for (const name of ["Ghalta, Primal Hunger", "Etali, Primal Storm", "Serra Angel", "Sol Ring", "Grizzly Bears"]) spawn(game, name, B);
    const action = new EvalBotController(A, game.registry).act(game.controllerView(A));
    if (action.type !== "cast-spell") throw new Error(`chose ${action.type}`);
    expect(action.card).toBe(card);
    expect(action.xValue).toBe(2);
    const named = (action.targets ?? []).map((t) => (t?.kind === "object" ? t.object : null));
    expect(named).toContain(terror);
    expect([wurm, ...game.battlefield.filter((id) => ["Ghalta, Primal Hunger", "Etali, Primal Storm"].includes(game.state.objects[id].cardName))]).toContain(
      named.find((id) => id !== terror),
    );
  });
});
