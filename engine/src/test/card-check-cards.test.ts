import { describe, expect, it } from "vitest";

import type { TriggeredAbility } from "../abilities.js";
import { BUILTIN_CARDS } from "../cards/generated.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { A, B, activate, cast, lands, life, pickModes, pickTargets, pt, ref, settle, spawn, table, toHand, zone } from "./harness.js";

/**
 * Faults in cards' own definitions, found when the most played cards were read
 * against their official text and rulings (2026-12-23).
 */
const refusal = (game: Game, source: ObjectId, abilityIndex: number, player: PlayerId = A): string | null =>
  game.canDispatch({ type: "activate-ability", player, source, abilityIndex, targets: [] });

/** Every triggered ability of the pool, printed or given by another, with the card that has it. */
const TRIGGERS: readonly { readonly card: string; readonly ability: TriggeredAbility }[] = BUILTIN_CARDS.flatMap((def) => {
  const found: { card: string; ability: TriggeredAbility }[] = [];
  const visit = (node: unknown): void => {
    if (node === null || typeof node !== "object") return;
    if ("trigger" in node && "effect" in node) found.push({ card: def.name, ability: node as TriggeredAbility });
    for (const child of Object.values(node)) visit(child);
  };
  visit(def);
  return found;
});

/** What an ability's effect says, without what the abilities it makes or gives say: a reflexive, a delayed or a granted one. */
const ownText = (effect: unknown): string =>
  JSON.stringify(effect ?? null, (_key, value: unknown) => {
    if (value === null || typeof value !== "object") return value;
    const { kind } = value as { readonly kind?: unknown };
    return "trigger" in value || kind === "reflexive-trigger" || kind === "delayed-trigger" ? null : value;
  });

describe("Karn, the Great Creator: activated abilities of artifacts your opponents control can't be activated", () => {
  it("stops an opponent's Sol Ring and leaves its controller's own alone", () => {
    const { game } = table();
    const theirs = spawn(game, "Sol Ring", A);
    expect(refusal(game, theirs, 0)).toBeNull();
    spawn(game, "Karn, the Great Creator", B);
    expect(refusal(game, theirs, 0)).not.toBeNull();

    const { game: own } = table();
    const mine = spawn(own, "Sol Ring", A);
    spawn(own, "Karn, the Great Creator", A);
    expect(refusal(own, mine, 0)).toBeNull();
  });

  it("no other static whose text names only your opponents stops you", () => {
    const wrong = BUILTIN_CARDS.flatMap((def) =>
      (def.static ?? []).flatMap((s) => {
        const text = s.text?.replace(/\([^)]*\)/g, "") ?? "";
        const opponentsAlone = /opponent/i.test(text) && !/\byou\b|\byour (?!opponents)/i.test(text);
        // A count of each such player's own permanents is written from their side (Lavinia, Azorius Renegade).
        const spec = JSON.stringify(s.prohibits ?? null);
        return opponentsAlone && spec.includes('"you"') && !spec.includes("forEachPlayer") ? [def.name] : [];
      }),
    );
    expect(wrong).toEqual([]);
  });
});

describe("Terror of the Peaks: the damage is the entering creature's power as the ability resolves (its ruling)", () => {
  /** `source` in play, a Serra Angel or Grizzly Bears just entered under it, its trigger on the stack, and Giant Growth resolved on the newcomer in response. */
  const grown = (source: string, newcomer: string) => {
    const t = table();
    const { game, a } = t;
    spawn(game, source);
    lands(game, "Forest", 3);
    lands(game, "Plains", 3);
    pickTargets(a, B);
    pickModes(a, 0);
    const creature = toHand(game, newcomer);
    const growth = toHand(game, "Giant Growth");
    const triggered = (): void =>
      game.advanceUntil((s) => s.objects[creature].zone === "battlefield" && s.zones.shared.stack.length === 1 && s.priority.holder === A);
    cast(game, creature, { settle: false });
    triggered();
    cast(game, growth, { targets: [ref(creature)], settle: false });
    triggered();
    return { ...t, creature };
  };

  it("Bears grown to 5/5 in response deal 5, not 2", () => {
    const { game, creature } = grown("Terror of the Peaks", "Grizzly Bears");
    expect(pt(game, creature).power).toBe(5);
    settle(game);
    expect(life(game, B)).toBe(15);
  });

  it("gone before it resolves, its power is the one it last had", () => {
    const { game, creature } = grown("Terror of the Peaks", "Grizzly Bears");
    activate(game, spawn(game, "Viscera Seer"), 0, { sacrifice: creature });
    expect(zone(game, creature)).toBe("graveyard");
    expect(life(game, B)).toBe(15);
  });

  it("Archon of Redemption's life is counted the same way", () => {
    const { game } = grown("Archon of Redemption", "Serra Angel");
    settle(game);
    expect(life(game, A)).toBe(27);
  });

  it("no card takes a creature's power as its ability triggers", () => {
    // `{ triggerValue: true }` is a number of the event's own, and one creature entering or attacking has none: only "one or more" are counted.
    const wrong = TRIGGERS.filter(
      ({ ability: { trigger, effect } }) =>
        (trigger.on === "enters-battlefield" || trigger.on === "attacks") &&
        !("batched" in trigger && trigger.batched === true) &&
        ownText(effect).includes('"triggerValue"'),
    ).map(({ card }) => card);
    expect(wrong).toEqual([]);
  });
});

describe("Otawara, Soaring City: target artifact, creature, enchantment, or planeswalker", () => {
  it("a land that is one of those too, and no battle", () => {
    const { game } = table();
    lands(game, "Island", 4);
    const otawara = toHand(game, "Otawara, Soaring City");
    const aims = (name: string): boolean =>
      game.canDispatch({ type: "activate-ability", player: A, source: otawara, abilityIndex: 1, targets: [ref(spawn(game, name, B))] }) === null;
    expect(["Arcane Signet", "Urza's Saga", "Darksteel Citadel", "Dryad Arbor", "Jace Beleren"].filter((name) => !aims(name))).toEqual([]);
    expect(["Wastes", "Invasion of Zendikar"].filter(aims)).toEqual([]);

    const saga = spawn(game, "Urza's Saga", B);
    activate(game, otawara, 1, { targets: [ref(saga)] });
    expect(zone(game, saga)).toBe("hand");
  });

  it("only a card that says \"nonland permanent\" aims at one", () => {
    const wrong = BUILTIN_CARDS.flatMap((def) => {
      const found: string[] = [];
      const visit = (node: unknown, text: string): void => {
        if (node === null || typeof node !== "object") return;
        const own = "text" in node && typeof node.text === "string" ? node.text : text;
        if ("targets" in node && JSON.stringify(node.targets).includes('"nonland-permanent') && !/nonland permanent/i.test(own)) found.push(def.name);
        for (const child of Object.values(node)) visit(child, own);
      };
      visit(def, "");
      return found;
    });
    expect(wrong).toEqual([]);
  });
});
