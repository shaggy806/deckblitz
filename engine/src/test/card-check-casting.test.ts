import { describe, expect, it } from "vitest";

import { echoedChoices, type LegalAction } from "../actions.js";
import type { Game } from "../game.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import { viewFor } from "../view.js";
import {
  A,
  B,
  cast,
  graveyard,
  hand,
  lands,
  life,
  ref,
  settle,
  spawn,
  table,
  toExile,
  toHand,
  toLibrary,
  zone,
} from "./harness.js";

/**
 * Faults in the ways to cast a card, and in what a card being cast is, found
 * when the most played cards were read against their official text and rulings
 * (2026-12-23).
 */
type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;
/** The ways to cast `card` that `player` is offered now. */
const castsOf = (game: Game, card: ObjectId, player: PlayerId = A): CastOffer[] =>
  game.legalActions(player).filter((o): o is CastOffer => o.kind === "cast-spell" && o.card === card);

describe("Defiler of Vigor: the life may be paid for the green permanent spell being cast", () => {
  /** Alice's Defiler, `n` Forests, and `name` in her hand. */
  const under = (name: string, n: number) => {
    const { game } = table();
    const defiler = spawn(game, "Defiler of Vigor");
    lands(game, "Forest", n);
    return { game, defiler, card: toHand(game, name) };
  };

  it("offers no life on an Adventure's sorcery (rule 715.3b)", () => {
    const { game, card } = under("Lovestruck Beast", 3);
    const offers = castsOf(game, card);
    // The Beast is a green permanent spell; Heart's Desire is a sorcery.
    expect(offers.filter((o) => (o.face ?? 0) === 0).map((o) => o.optionalLife !== undefined).sort()).toEqual([false, true]);
    expect(offers.filter((o) => o.face === 1).map((o) => o.optionalLife)).toEqual([undefined]);
  });

  it("offers it on a prototyped green spell, and not on the colourless one the card is otherwise (rule 718.3b)", () => {
    const { game, defiler, card } = under("Rootwire Amalgam", 1);
    // {1}{G} prototyped: {1} and 2 life pay for it.
    expect(castsOf(game, card).map((o) => [o.prototype, o.optionalLife])).toEqual([[true, [defiler]]]);
    cast(game, card, { prototype: true, optionalLife: [defiler] });
    expect([zone(game, card), life(game)]).toEqual(["battlefield", 18]);
    // Cast whole it's {5} and no colour: nothing to pay life for.
    const whole = under("Rootwire Amalgam", 5);
    expect(castsOf(whole.game, whole.card).filter((o) => o.prototype !== true).map((o) => o.optionalLife)).toEqual([undefined]);
  });

  it("offers it on the green back face of a modal double-faced card (rule 712.11c)", () => {
    // Lisette, Dean of the Root ({2}{G}{G}) is the back of Valentin, Dean of the Vein ({B}).
    const { game, defiler, card } = under("Valentin, Dean of the Vein", 3);
    expect(castsOf(game, card).map((o) => [o.face, o.optionalLife])).toEqual([[1, [defiler]]]);
    cast(game, card, { face: 1, optionalLife: [defiler] });
    expect([zone(game, card), life(game)]).toEqual(["battlefield", 18]);
  });
});

describe("a library's new top card isn't seen until the play that changed it is done (rule 401.5)", () => {
  /** The card on top of alice's library, as `viewer`'s screen shows it. */
  const topSeenBy = (game: Game, viewer: PlayerId): ObjectId | null =>
    viewFor(game.state, game.registry, viewer).revealedLibraryTop[A] ?? null;

  it("Courser of Kruphix: a land played off the top, while its 2 life is asked for (its 2021-03-19 ruling)", () => {
    const { game } = table();
    spawn(game, "Courser of Kruphix");
    const next = toLibrary(game, "Hill Giant");
    const land = toLibrary(game, "Stomping Ground");
    expect([topSeenBy(game, A), topSeenBy(game, B)]).toEqual([land, land]);
    game.dispatch({ type: "play-land", player: A, card: land });
    expect(game.state.awaiting?.kind).toBe("pay-life-for-untapped");
    expect([topSeenBy(game, A), topSeenBy(game, B)]).toEqual([null, null]);
    settle(game);
    expect([topSeenBy(game, A), topSeenBy(game, B)]).toEqual([next, next]);
  });

  it("Endurance evoked off the top, while the green card to exile is chosen", () => {
    const { game, a } = table();
    spawn(game, "Courser of Kruphix");
    spawn(game, "Vizier of the Menagerie");
    const next = toLibrary(game, "Hill Giant");
    const endurance = toLibrary(game, "Endurance");
    toHand(game, "Grizzly Bears");
    toHand(game, "Llanowar Elves");
    const seen: (ObjectId | null)[] = [];
    a.chooseFromZoneFn = (_view, eligible) => {
      seen.push(topSeenBy(game, A), topSeenBy(game, B));
      return [eligible[0]];
    };
    cast(game, endurance, { evoke: true, via: "library-top", settle: false });
    game.advanceUntil((s) => s.awaiting === null || s.awaiting.kind !== "choose-from-zone");
    expect(seen).toEqual([null, null]);
    // Cast: its trigger's target and all that follows are chosen with the next card in sight (601.2i).
    expect(zone(game, endurance)).toBe("stack");
    expect(topSeenBy(game, B)).toBe(next);
  });

  it("a card on top that stays there is seen all the while, and so is one a resolution brings up", () => {
    const { game, a } = table();
    spawn(game, "Future Sight");
    const [top, second] = [toLibrary(game, "Hill Giant"), toLibrary(game, "Grizzly Bears")].reverse();
    lands(game, "Mountain", 2);
    toHand(game, "Swamp");
    let seen: ObjectId | null = null;
    a.chooseDiscardsFn = (inHand) => {
      seen = topSeenBy(game, B);
      return [inHand[0].id];
    };
    // From the hand: the discard is asked for with the library untouched.
    const voice = toHand(game, "Tormenting Voice");
    cast(game, voice, { settle: false });
    game.advanceUntil((s) => s.awaiting === null);
    expect(seen).toBe(top);
    settle(game);
    // Its two cards drawn, whatever is third is on top, and shown.
    expect([zone(game, top), zone(game, second)]).toEqual(["hand", "hand"]);
    expect(topSeenBy(game, B)).toBe(game.state.zones.perPlayer[A].library[0]);
  });

  it("an action refused leaves nothing under way", () => {
    const { game } = table();
    spawn(game, "Future Sight");
    const top = toLibrary(game, "Hill Giant");
    expect(() => game.dispatch({ type: "cast-spell", player: A, card: top, targets: [], via: "library-top" })).toThrow();
    expect(game.state.libraryTopsBefore).toBeUndefined();
    expect(topSeenBy(game, B)).toBe(top);
  });
});

describe("a cast made as something resolves is carried out with all that its offer names", () => {
  it("a card spliced onto it is paid for and its text added (rule 702.47a)", () => {
    const { game, a } = table();
    // Reach Through Mists, "Draw a card", an Arcane instant; Glacial Ray, "splice onto Arcane {1}{R}", 2 damage.
    const reach = toExile(game, "Reach Through Mists");
    const ray = toHand(game, "Glacial Ray");
    lands(game, "Mountain", 2);
    a.chooseCastNowFn = (_view, offer) => {
      const way = offer.casts.find((o) => o.splice !== undefined);
      return way === undefined ? null : { type: "cast-spell", player: A, card: reach, targets: [ref(B)], ...echoedChoices(way) };
    };
    game.debugApplyEffect(A, { kind: "cast-now", target: 0, free: true }, [ref(reach)]);
    settle(game);
    expect([zone(game, reach), zone(game, ray), life(game, B)]).toEqual(["graveyard", "hand", 18]);
    expect(game.state.zones.shared.battlefield.filter((id) => game.state.objects[id].tapped)).toHaveLength(2);
  });

  it("the second of two alternative costs is the one paid when it's picked", () => {
    // Force of Will exiled with Jodah out: a blue card and 1 life, or {W}{U}{B}{R}{G}.
    const { game, a } = table();
    const spell = toExile(game, "Force of Will");
    spawn(game, "Jodah, Archmage Eternal");
    for (const land of ["Plains", "Island", "Swamp", "Mountain", "Forest"]) spawn(game, land);
    const opt = toHand(game, "Opt");
    const shock = toHand(game, "Shock", B);
    spawn(game, "Mountain", B);
    game.dispatch({ type: "pass-priority", player: A });
    cast(game, shock, { player: B, targets: [ref(A)], settle: false });
    a.chooseCastNowFn = (_view, offer) => {
      expect(offer.casts.map((o) => o.altCostIndex)).toEqual([undefined, 1]);
      return { type: "cast-spell", player: A, card: spell, targets: [ref(shock)], via: "effect", altCost: true, altCostIndex: 1 };
    };
    game.debugApplyEffect(A, { kind: "cast-now", target: 0, free: false }, [ref(spell)]);
    settle(game);
    expect([zone(game, spell), zone(game, shock), zone(game, opt), life(game)]).toEqual(["graveyard", "graveyard", "hand", 20]);
  });
});
