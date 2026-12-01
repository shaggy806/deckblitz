/**
 * A yes-or-no question carries the asking ability's own words — the
 * `choose-modes` offer's `context` — where the question alone doesn't say what
 * answering does: a punisher's "unless" asks only "Pay {1}", and a "you may"
 * only its own clause. Found by the prompt review (`npm run prompts`,
 * 2026-11-30): The Tabernacle at Pendrell Vale's tax showed as "Birds of
 * Paradise — Pay {1}" on every creature, never saying it's destroyed unpaid.
 */
import { describe, expect, it } from "vitest";

import type { LegalAction } from "../actions.js";
import { withKnownX, type ResolutionContext } from "../effects.js";
import { describeTargetSpec } from "../target.js";
import type { Game } from "../game.js";
import type { PlayerId } from "../primitives.js";

import { A, B, activate, cast, lands, pickModes, ref, spawn, table, toHand } from "./harness.js";

type ModesOffer = Extract<LegalAction, { kind: "choose-modes" }>;

const modesOffer = (game: Game, player: PlayerId): ModesOffer | undefined =>
  game.legalActions(player).find((a): a is ModesOffer => a.kind === "choose-modes");

const untilAsked = (game: Game, player: PlayerId): void =>
  game.advanceUntil(
    (s) => (s.awaiting?.kind === "choose-modes" && s.awaiting.player === player) || s.turn.number > 4,
  );

describe("the words behind a yes-or-no question (`context`)", () => {
  it("Esper Sentinel's opponent is told that declining draws its controller a card", () => {
    const { game } = table();
    spawn(game, "Esper Sentinel", B);
    lands(game, "Island", 2);
    cast(game, toHand(game, "Opt"), { settle: false });
    untilAsked(game, A);
    const offer = modesOffer(game, A);
    expect(offer?.modeTexts).toHaveLength(1);
    expect(offer?.context).toMatch(/draw a card unless that player pays/);
  });

  it("The Tabernacle's tax, granted to another player's creature, says it's destroyed unpaid", () => {
    const { game } = table();
    spawn(game, "The Tabernacle at Pendrell Vale", B);
    spawn(game, "Grizzly Bears");
    lands(game, "Forest", 1);
    untilAsked(game, A);
    expect(game.state.turn.step).toBe("upkeep");
    const offer = modesOffer(game, A);
    expect(offer?.context).toMatch(/destroy this creature unless you pay \{1\}/);
    // And where the ability comes from: the creature's own card doesn't say.
    expect(game.viewFor(A).decisionSource?.grantedBy).toBe("The Tabernacle at Pendrell Vale");
  });

  it("a trigger's \"you may\" carries its words too (Solemn Simulacrum)", () => {
    const { game } = table();
    game.debugSpawn("Forest", A, "library");
    lands(game, "Wastes", 4);
    cast(game, toHand(game, "Solemn Simulacrum"), { settle: false });
    untilAsked(game, A);
    const offer = modesOffer(game, A);
    expect(offer?.minModes).toBe(0);
    expect(offer?.context).toMatch(/search your library for a basic land card/);
  });
});

describe("a target slot's words carry its card's restriction (`filterWords`)", () => {
  it("words the non-types, tokens, counts and owner the reported cards print", () => {
    // Restoration Angel, Skyclave Apparition, Shield Broker, Sword of Hearth and Home.
    expect(describeTargetSpec({ kind: "permanent", whose: "you", filter: { type: "creature", notSubtypes: ["Angel"] } })).toBe(
      "non-Angel creature you control",
    );
    expect(
      describeTargetSpec({
        kind: "permanent",
        whose: "opponent",
        filter: { notTypes: ["land"], token: false, manaValue: { op: "lte", n: 4 } },
      }),
    ).toBe("nonland, nontoken permanent an opponent controls with mana value 4 or less");
    expect(describeTargetSpec({ kind: "permanent", whose: "opponent", filter: { type: "creature", isCommander: false } })).toBe(
      "noncommander creature an opponent controls",
    );
    expect(describeTargetSpec({ kind: "permanent", filter: { type: "creature", ownedBy: "you" } })).toBe("creature you own");
    expect(describeTargetSpec({ kind: "permanent", filter: { type: "creature", attacking: true } })).toBe("attacking creature");
  });

  it("lists choices as a card does, and a card in a graveyard is a card", () => {
    expect(describeTargetSpec({ kind: "permanent", filter: { typesAnyOf: ["artifact", "enchantment", "land"] } })).toBe(
      "artifact, enchantment, or land",
    );
    expect(describeTargetSpec({ kind: "card-in-graveyard", whose: "you", filter: { type: "creature" } })).toBe(
      "creature card in your graveyard",
    );
  });
});

describe("an X the game knows, written into the question (`withKnownX`)", () => {
  // A plain number is read without the resolution's state.
  const ctx = {} as ResolutionContext;

  it("writes it in where the words explain it, and drops the explanation", () => {
    expect(withKnownX("Discover X, where X is that creature's toughness?", { kind: "discover", amount: 4 }, ctx)).toBe(
      "Discover 4?",
    );
    expect(
      withKnownX(
        "Pay X life (X = opponents dealt combat damage this turn) to draw X cards?",
        { kind: "draw", amount: 2 },
        ctx,
        2,
      ),
    ).toBe("Pay 2 life to draw 2 cards?");
  });

  it("leaves an X paid as it's answered, or one the words don't explain", () => {
    expect(withKnownX("Pay {X} to draw X cards, where X is …?", { kind: "draw", amount: 2 }, ctx)).toBe(
      "Pay {X} to draw X cards, where X is …?",
    );
    expect(withKnownX("Put X +1/+1 counters on it?", { kind: "draw", amount: 2 }, ctx)).toBe("Put X +1/+1 counters on it?");
    // A token maker's amount is how many, not its size.
    expect(
      withKnownX("Create an X/X Dinosaur, where X is the greatest power?", { kind: "create-token", token: "Dinosaur", amount: 1 } as never, ctx),
    ).toBe("Create an X/X Dinosaur, where X is the greatest power?");
  });
});

describe("a free cast says where the card goes if it isn't cast (`ifNotCast`)", () => {
  it("discover's card goes into your hand (rule 701.57a)", () => {
    const { game } = table();
    game.advanceUntil((s) => s.priority.holder === A && s.turn.step === "precombat-main");
    const swat = game.debugSpawn("Deflecting Swat", A, "library");
    const library = game.state.zones.perPlayer[A].library;
    game.state.zones.perPlayer[A].library = [swat, ...library.filter((id) => id !== swat)];
    game.debugSpawn("Pantlaza, Sun-Favored", A, "battlefield", { announceEntry: true, summoningSick: false });
    game.advanceUntil((s) => s.awaiting !== null && s.awaiting.player === A);
    // Pantlaza's "Discover X, where X is that creature's toughness?" asks
    // with the X it has.
    expect(modesOffer(game, A)?.modeTexts[0]).toMatch(/^Discover \d+\?$/);
    if (game.state.awaiting?.kind === "choose-modes") {
      game.dispatch({ type: "choose-modes", player: A, modes: [0] });
      game.advanceUntil((s) => s.awaiting !== null && s.awaiting.player === A);
    }
    const offer = game.legalActions(A).find((a) => a.kind === "cast-now");
    expect(offer?.kind === "cast-now" ? offer.ifNotCast : undefined).toBe("hand");
  });
});

describe("a chosen card name written into a guess (Liar's Pendulum)", () => {
  it("the opponent guessing is told the name, not 'that name'", () => {
    const t = table();
    const { game, a, b } = t;
    lands(game, "Wastes", 2);
    const pendulum = spawn(game, "Liar's Pendulum");
    a.chooseCardNameFn = () => "Hill Giant";
    let offered: readonly string[] = [];
    b.chooseModesFn = (view) => {
      const awaiting = view.state.awaiting;
      if (awaiting?.kind === "choose-modes") offered = awaiting.modes.map((m) => m.text);
      return [1];
    };
    pickModes(a, 0);
    activate(game, pendulum, 0, { targets: [ref(B)] });
    expect(offered).toEqual(["A card named Hill Giant is in their hand", "No card named Hill Giant is in their hand"]);
  });
});
