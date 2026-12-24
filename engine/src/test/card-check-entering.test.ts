/**
 * What the check of the most played cards found about how things enter: token
 * copies of double-faced permanents, life paid and counters put as a permanent
 * enters, copies that copy again, and what a token made attacking attacks.
 */
import { describe, expect, it } from "vitest";

import { manaValueOfObject } from "../filter.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { printedCardName } from "../state.js";
import {
  A,
  activate,
  B,
  cast,
  destroy,
  lands,
  named,
  nextTurn,
  pickPermanents,
  pickTargets,
  pt,
  ref,
  registryOf,
  settle,
  spawn,
  supertypes,
  table,
  toGraveyard,
  toHand,
  tokensNamed,
  toStep,
  types,
} from "./harness.js";

const tokens = (game: Game): readonly ObjectId[] => game.battlefield.filter((id) => game.state.objects[id].isToken);
/** The name a permanent goes by: its up face's, or what it's a copy of. */
const shown = (game: Game, id: ObjectId): string => printedCardName(game.state.objects[id]);
const manaValue = (game: Game, id: ObjectId): number => manaValueOfObject(registryOf(game), game.state.objects[id]);

describe("a token copy of a double-faced permanent has both its faces (rule 707.8a)", () => {
  /** `id` told to transform by an effect that isn't its own. */
  const transform = (game: Game, id: ObjectId): void => {
    game.debugApplyEffect(A, { kind: "transform", target: 0 }, [ref(id)]);
    settle(game);
  };
  /** A token that's a copy of `id`, made by an effect of no card in particular. */
  const copyOf = (game: Game, id: ObjectId): ObjectId => {
    const before = new Set(tokens(game));
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 1, who: "you" }, [ref(id)]);
    settle(game);
    const made = tokens(game).filter((token) => !before.has(token));
    expect(made).toHaveLength(1);
    return made[0];
  };

  it("Reflection of Kiki-Jiki: the copy of Bloodline Keeper turns into Lord of Lineage", () => {
    const { game } = table();
    const fable = spawn(game, "Fable of the Mirror-Breaker");
    transform(game, fable);
    expect(shown(game, fable)).toBe("Reflection of Kiki-Jiki");
    const keeper = spawn(game, "Bloodline Keeper");
    const vampires = [1, 2, 3, 4].map(() => spawn(game, "Vampire Noble"));
    lands(game, "Swamp", 2);
    activate(game, fable, 0, { targets: [ref(keeper)] });
    const token = named(game, "Bloodline Keeper").find((id) => id !== keeper)!;
    expect(shown(game, token)).toBe("Bloodline Keeper");
    expect(pt(game, vampires[0])).toEqual({ power: 3, toughness: 2 });
    activate(game, token, 1);
    expect(shown(game, token)).toBe("Lord of Lineage");
    expect(pt(game, token)).toEqual({ power: 5, toughness: 5 });
    expect(pt(game, vampires[0])).toEqual({ power: 5, toughness: 4 });
    expect(shown(game, keeper)).toBe("Bloodline Keeper");
  });

  it("Helm of the Host: the token Sephiroth is transformed by its own trigger's fourth time", () => {
    const { game, a } = table();
    pickTargets(a, B);
    const sephiroth = spawn(game, "Sephiroth, Fabled SOLDIER");
    const helm = spawn(game, "Helm of the Host");
    game.debugApplyEffect(A, { kind: "attach", target: 0 }, [ref(sephiroth)], { source: helm });
    expect(game.state.objects[helm].attachedTo).toBe(sephiroth);
    a.chooseModesFn = () => []; // sacrifices nothing as it enters
    toStep(game, "begin-combat");
    settle(game);
    const [token] = tokens(game);
    expect(shown(game, token)).toBe("Sephiroth, Fabled SOLDIER");
    expect(supertypes(game, token)).not.toContain("legendary");
    for (let i = 0; i < 4; i += 1) destroy(game, spawn(game, "Grizzly Bears", B));
    expect(shown(game, sephiroth)).toBe("Sephiroth, One-Winged Angel");
    expect(shown(game, token)).toBe("Sephiroth, One-Winged Angel");
    // The Helm's exception is part of both faces.
    expect(supertypes(game, token)).not.toContain("legendary");
  });

  it("made of one with its back face up, it has its back face up, and can turn back", () => {
    const { game } = table();
    const delver = spawn(game, "Delver of Secrets");
    transform(game, delver);
    const token = copyOf(game, delver);
    expect(shown(game, token)).toBe("Insectile Aberration");
    // A double-faced permanent with its back up: its front's mana cost (712.8e).
    expect(manaValue(game, token)).toBe(1);
    transform(game, token);
    expect(shown(game, token)).toBe("Delver of Secrets");
    expect(pt(game, token)).toEqual({ power: 1, toughness: 1 });
    expect(shown(game, delver)).toBe("Insectile Aberration");
  });

  it("a copy of the copy has them too, and a Clone of either has not", () => {
    const { game, a } = table();
    const first = copyOf(game, spawn(game, "Bloodline Keeper"));
    transform(game, first);
    const second = copyOf(game, first);
    expect(shown(game, second)).toBe("Lord of Lineage");
    transform(game, second);
    expect(shown(game, second)).toBe("Bloodline Keeper");
    // "Clone is not a double-faced card, so a token that is created as a copy
    // of a Clone is not a double-faced token" (the rule's example).
    a.chooseCopyFn = () => first;
    lands(game, "Island", 4);
    const clone = toHand(game, "Clone");
    cast(game, clone);
    const third = copyOf(game, clone);
    for (const id of [clone, third]) {
      expect(shown(game, id)).toBe("Lord of Lineage");
      transform(game, id);
      expect(shown(game, id)).toBe("Lord of Lineage");
    }
  });

  it("as any other copy effect has changed both of them", () => {
    const { game, a } = table();
    const keeper = spawn(game, "Bloodline Keeper");
    const prodigal = spawn(game, "Prodigal Pyromancer");
    lands(game, "Forest", 2);
    lands(game, "Island", 1);
    pickPermanents(a, prodigal);
    cast(game, toHand(game, "Cytoshape"), { targets: [ref(keeper)] });
    const token = copyOf(game, keeper);
    for (const id of [keeper, token]) transform(game, id);
    nextTurn(game);
    // The card's copy effect ends with the turn; what the token was made with doesn't.
    expect(shown(game, keeper)).toBe("Lord of Lineage");
    expect(shown(game, token)).toBe("Prodigal Pyromancer");
  });

  it("so has one of a double-faced card that isn't on the battlefield, front face up", () => {
    const { game } = table();
    const feldon = spawn(game, "Feldon of the Third Path");
    lands(game, "Mountain", 3);
    activate(game, feldon, 0, { targets: [ref(toGraveyard(game, "Bloodline Keeper"))] });
    const [token] = tokens(game);
    expect(shown(game, token)).toBe("Bloodline Keeper");
    transform(game, token);
    expect(shown(game, token)).toBe("Lord of Lineage");
    // Feldon's exception is part of both faces.
    expect(types(game, token)).toContain("artifact");
  });

  it("and one of a creature that has died, with the face up that it last had up (rule 608.2h)", () => {
    const { game } = table();
    spawn(game, "Ratadrabik of Urborg");
    const sephiroth = spawn(game, "Sephiroth, Fabled SOLDIER");
    transform(game, sephiroth);
    destroy(game, sephiroth);
    const [token] = tokens(game);
    expect(shown(game, token)).toBe("Sephiroth, One-Winged Angel");
    transform(game, token);
    expect(shown(game, token)).toBe("Sephiroth, Fabled SOLDIER");
    expect(supertypes(game, token)).not.toContain("legendary");
    // A token that ceased to exist too: only what it last was is left of it.
    const keeper = copyOf(game, spawn(game, "Bloodline Keeper"));
    transform(game, keeper);
    lands(game, "Swamp", 3);
    const before = new Set(tokens(game));
    cast(game, toHand(game, "Saw in Half"), { targets: [ref(keeper)] });
    expect(game.battlefield).not.toContain(keeper);
    const halves = tokens(game).filter((id) => !before.has(id));
    expect(halves).toHaveLength(2);
    expect(halves.map((id) => shown(game, id))).toEqual(["Lord of Lineage", "Lord of Lineage"]);
    transform(game, halves[0]);
    expect(shown(game, halves[0])).toBe("Bloodline Keeper");
    // Half of 5/5 rounded up on either face, and +2/+2 from the other Lord.
    expect(pt(game, halves[0])).toEqual({ power: 5, toughness: 5 });
    expect(pt(game, halves[1])).toEqual({ power: 3, toughness: 3 });
  });

  it("a stack of them turns over token by token, each hearing of it, as night falls", () => {
    const { game } = table();
    game.debugApplyEffect(A, { kind: "day-night", value: "day" });
    const watch = spawn(game, "Village Watch");
    const cult = spawn(game, "Cult of the Waxing Moon"); // a Wolf for each that transforms into a non-Human creature
    game.debugApplyEffect(A, { kind: "create-token-copy", of: 0, count: 10, who: "you" }, [ref(watch)]);
    settle(game);
    expect(tokensNamed(game, "Village Watch")).toBe(10);
    game.debugApplyEffect(A, { kind: "day-night", value: "night" });
    settle(game);
    expect(types(game, cult)).toContain("creature");
    expect(tokensNamed(game, "Wolf Token")).toBe(11);
    const watches = named(game, "Village Watch");
    expect(watches.map((id) => shown(game, id))).toEqual(watches.map(() => "Village Reavers"));
  });

  it("a daybound one made of a card at night turns over at once, and makes it day when it's neither (rules 702.145c-d)", () => {
    const board = (value: "night" | null): { up: string; dayNight: string | null } => {
      const { game } = table();
      if (value !== null) game.debugApplyEffect(A, { kind: "day-night", value });
      const feldon = spawn(game, "Feldon of the Third Path");
      lands(game, "Mountain", 3);
      activate(game, feldon, 0, { targets: [ref(toGraveyard(game, "Village Watch"))] });
      return { up: shown(game, tokens(game)[0]), dayNight: game.state.dayNight };
    };
    expect(board("night")).toEqual({ up: "Village Reavers", dayNight: "night" });
    expect(board(null)).toEqual({ up: "Village Watch", dayNight: "day" });
  });

  it("a Clone of a back face has mana value 0, which a copy with both faces hasn't (rule 202.3b)", () => {
    const { game, a } = table();
    const delver = spawn(game, "Delver of Secrets");
    transform(game, delver);
    a.chooseCopyFn = () => delver;
    lands(game, "Island", 4);
    const clone = toHand(game, "Clone");
    cast(game, clone);
    expect([delver, clone, copyOf(game, delver)].map((id) => [shown(game, id), manaValue(game, id)])).toEqual([
      ["Insectile Aberration", 1],
      ["Insectile Aberration", 0],
      ["Insectile Aberration", 1],
    ]);
    // The rule's own example: a back face that becomes a copy of another card's.
    const ravager = spawn(game, "Huntmaster of the Fells");
    transform(game, ravager);
    expect(manaValue(game, ravager)).toBe(4);
    game.debugApplyEffect(A, { kind: "become-copy", target: 0, of: 1 }, [ref(delver), ref(ravager)]);
    expect([shown(game, delver), manaValue(game, delver)]).toEqual(["Ravager of the Fells", 0]);
  });

  it("Jin-Gitaxias: the copy of a double-faced spell becomes a double-faced token (rule 707.10g)", () => {
    const { game } = table();
    spawn(game, "Jin-Gitaxias, Progress Tyrant");
    lands(game, "Island", 8);
    const compass = toHand(game, "Thaumatic Compass");
    cast(game, compass);
    const token = named(game, "Thaumatic Compass").find((id) => game.state.objects[id].isToken)!;
    expect(token).toBeDefined();
    // "At the beginning of your end step, if you control seven or more lands, transform this artifact."
    nextTurn(game);
    expect(shown(game, compass)).toBe("Spires of Orazca");
    expect(shown(game, token)).toBe("Spires of Orazca");
  });
});
