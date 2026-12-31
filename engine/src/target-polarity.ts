/**
 * Which side of the table a target belongs on — what a bot needs to know
 * before it can aim anything.
 *
 * Every other MTG AI has this layer and ours didn't. Forge's AI is ~150
 * per-effect classes, each deciding whom its effect should hit; our bots took
 * the first legal target (v1) or simulated the first eight combinations in
 * that same order (v2). `legalTargets` lists the players in turn order and
 * then the battlefield oldest-first, so "first" was the bot itself or its own
 * oldest permanent: v1 pacified its own creatures, Murdered its own Bears and
 * countered its own spells, and on a four-player board v2 never saw a threat
 * newer than the turn-one lands. See `docs/plans/bot-effect-knowledge.md`.
 *
 * A target slot is **harm** (bad for whoever controls the target — aim it at
 * an opponent), **help** (aim it at your own), **take** (good for you
 * whoever's it is — reanimating onto your side, copying a spell) or
 * **either** (the board decides — a blink, a transform, anything the
 * vocabulary can't read). It is derived from the declarative effect tree, so
 * it covers every card without a list of cards, through a rule per effect kind
 * that is total over `EffectSpec["kind"]`: a new kind fails the build here
 * until someone says which side of the table it belongs on.
 *
 * The strongest effect on a slot decides it. Removal and theft are decisive —
 * whatever rides along with them is a consolation to the victim (Swords to
 * Plowshares' life, Generous Gift's Elephant) — and a major effect outranks a
 * minor one (Sign in Blood's two cards outrank its two life). Effects of one
 * strength that disagree leave the slot to the board: `either`.
 *
 * Pure over card definitions and a `GameState`, with no `bot/` import, so the
 * decision modules may use it too.
 */

import { lentOut, onLoan } from "./handed-round.js";
import { insteadEffect } from "./replacements.js";
import { combatRuleHelps, combatRuleSlots } from "./combat/rules.js";
import type { ActivatedAbility, TriggeredAbility } from "./abilities.js";
import { costLosesSource, isManaAbility } from "./abilities.js";
import type { LegalAction } from "./actions.js";
import type { CardRegistry } from "./cards.js";
import type { CardDefinition, CountSpec, StaticAbility, StaticCondition } from "./cards/define.js";
import { bestowedDefinition, enchantsGraveyardCard, licidDefinition } from "./cards/define.js";
import { castTexts, definitionCast, offerTexts } from "./cast-text.js";
import type { CastText } from "./cast-text.js";
import { computeCharacteristics, countValue, lethalDamageLeft, staticConditionMet } from "./characteristics.js";

import type { CopyExceptions } from "./characteristics-patch.js";
import { playerCantLoseGame, playerCantLoseLife } from "./prohibitions.js";
import { manaValueOfObject, matchesFilter, weightedMatches } from "./filter.js";
import type { CardFilter } from "./filter.js";
import type { EffectAmount, EffectSpec, PlayerScope } from "./effects.js";
import type { ObjectRef } from "./refs.js";
import { isAttachAll } from "./attachments.js";
import { manaValue, parseManaCost } from "./mana.js";
import type { ObjectId, PlayerId } from "./primitives.js";
import type { GameObject, GameState } from "./state.js";
import { printedCardName, rulesTextName } from "./state.js";
import { targetSpans } from "./target.js";
import type { ResolvedTargets, TargetRef, TargetSpec } from "./target.js";
import { wardPrice } from "./ward-price.js";

export type Polarity = "harm" | "help" | "take" | "either";

/**
 * A deck's own reading of some effect kinds, overriding the table below for
 * every slot those kinds touch — a self-mill deck's `mill: "help"`. The
 * table says which side an effect belongs on for a deck with no plan for it;
 * `deck-bias.ts` holds the decks that have one.
 */
export type PolarityBias = Readonly<Partial<Record<EffectSpec["kind"], Polarity>>>;

/** How much one effect says about a slot — see the module comment. */
const MINOR = 0;
const MAJOR = 1;
const DECISIVE = 2;

interface Touch {
  readonly polarity: Polarity;
  readonly weight: number;
}

interface Visit {
  /** This effect does `polarity` to whatever `ref` names, if it names a
   * target slot — or `offBoard` instead to a slot whose spec is a card in a
   * graveyard, exile or a hand (`cardOffBoard`), where the slots' specs are
   * known: the same move is removal to a permanent and recursion to a card. */
  touch(
    ref: unknown,
    polarity: Polarity,
    weight: number,
    offBoard?: { readonly polarity: Polarity; readonly weight: number },
  ): void;
  /** An effect nested inside this one that reads the same target slots. */
  child(effect: EffectSpec | null | undefined): void;
  /** One done for each target from slot `from` on, as slot `from` each time
   * (`for-each-target`, Scheming Symmetry's two): what it does to that slot, it
   * does to all of them. */
  childOfGroup(from: number, effect: EffectSpec): void;
  /** One that reads them each a slot up, a card found at target 0 before them
   * (`reveal-until`'s `thenKeepsTargets`). */
  childAfterFound(effect: EffectSpec | null | undefined): void;
}

type Kind = EffectSpec["kind"];
type Of<K extends Kind> = Extract<EffectSpec, { readonly kind: K }>;
type Rule<K extends Kind> = (node: Of<K>, visit: Visit) => void;

/** Touches no target slot, and holds no effect that does. */
const none = (): void => {};

/**
 * What a sweep's filter says of the target it is written around, beyond a
 * shared name, colour or type:
 *
 * - "Target nonland permanent and each other nonland permanent with the same
 *   mana value as that permanent" (Mists of Lórien): a mana value equal to
 *   the target's own is the target's, so it goes with the rest. (One above
 *   or below it leaves the target out — Fell the Mighty only reads it.)
 * - "All Auras attached to target land" (Street Sweeper, Strip Bare): the
 *   target keeps or loses what's on it, and whose those are is the board's
 *   call, as a `for-each-permanent`'s.
 */
function sweptWithTarget(filter: CardFilter, v: Visit): void {
  const compare = filter.manaValue;
  const n: unknown = compare?.n;
  const amount: unknown = typeof n === "object" && n !== null && "amount" in n ? n.amount : undefined;
  const slot: unknown = typeof amount === "object" && amount !== null && "manaValueOf" in amount ? amount.manaValueOf : undefined;
  if (typeof slot === "number" && (compare?.op === "eq" || compare?.op === "lte" || compare?.op === "gte")) {
    v.touch(slot, "harm", DECISIVE);
  }
  v.touch(filter.attachedToObject, "either", MINOR);
  // "All creatures blocking or blocked by target creature" (Trial): the ones
  // in combat with the target are the other side's, whichever side it's on —
  // the board's call.
  const relationOf = filter.blockingRelation?.of;
  if (typeof relationOf === "number") v.touch(relationOf, "either", MINOR);
}

/** Counters that are bad to have. Everything else a targeted `add-counter`
 * puts in the pool is `+1/+1`, loyalty, a keyword counter or a resource. */
export const HARMFUL_COUNTERS: ReadonlySet<string> = new Set(["-1/-1", "blight", "flood", "stun", "slumber", "ice"]);

/** The sign of an amount: a live count is never negative unless it is scaled
 * by a negative `times`, or is a `product` with a negative factor — "-X/-X"
 * is written `{ product: ["x", -1] }` (Necropolis Fiend, Grim Hireling,
 * Defile), and read as a pump until that was handled, so those aimed their
 * shrink at their own creatures. */
export function amountSign(amount: EffectAmount): number {
  if (typeof amount === "number") return Math.sign(amount);
  if (typeof amount === "object" && amount !== null && "product" in amount) {
    return amount.product.reduce<number>((sign, factor) => sign * amountSign(factor), 1);
  }
  if (typeof amount === "object" && amount !== null && "times" in amount) {
    const times = (amount as { readonly times?: number }).times;
    if (typeof times === "number" && times < 0) return -1;
  }
  return 1;
}

/**
 * One rule per effect kind: which target slots it touches and how, and which
 * nested effects share its targets.
 *
 * Nested effects that **rebind** target 0 are deliberately not visited:
 * `look-and-choose`, `reveal-top`, `reveal-until` and `choose-permanents`
 * apply `then` to what they found or chose as target 0, a `reflexive-trigger`
 * chooses targets of its own, and a granted ability is a different ability
 * altogether. Reading their slots as the enclosing ability's would aim the
 * wrong way.
 */
const RULES: { readonly [K in Kind]: Rule<K> } = {
  // A rummage or a loot — the same player discarding and drawing the same
  // number, one straight after the other — is card filtering, leaving that
  // player's hand the size it was: neither the draw's card nor the discard's
  // loss, and whatever else the ability does outweighs it (Memory Worm's 2
  // damage, then "that player discards a card, then draws a card"). Alone it
  // is still that player's gain, a small one: the card thrown away is theirs
  // to pick, so the hand is as large and better ("target player draws a
  // card, then discards a card" — Cephalid Looter, Dack Fayden's +1). Not
  // when the discard is at random, which picks nothing.
  sequence: (n, v) => {
    const filtering = new Set<number>();
    n.effects.forEach((e, i) => {
      const next = n.effects[i + 1];
      if (next === undefined || filtering.has(i)) return;
      const pair =
        (e.kind === "discard" && next.kind === "draw") || (e.kind === "draw" && next.kind === "discard");
      if (
        pair &&
        "target" in e &&
        "target" in next &&
        e.target !== undefined &&
        e.target === next.target &&
        typeof e.amount === "number" &&
        e.amount === next.amount
      ) {
        filtering.add(i).add(i + 1);
        const thrown = e.kind === "discard" ? e : next.kind === "discard" ? next : undefined;
        if (thrown !== undefined && thrown.random !== true) v.touch(e.target, "help", MINOR);
      }
    });
    n.effects.forEach((e, i) => {
      if (filtering.has(i)) return;
      // Exiled to come back with what the next step puts in (Sword of Hearth
      // and Home): a flicker, of our own creature. Read as an exile it was
      // turned down, and the attacker it untaps stayed home for the swing
      // back it wasn't there to block (a hunt game, p04 turn 27, 2026-12-24).
      const next = n.effects[i + 1];
      if (e.kind === "exile" && next?.kind === "search-library" && next.alongExiledThisWay === true) v.touch(e.target, "help", DECISIVE);
      else v.child(e);
    });
  },
  "for-each-target": (n, v) => v.childOfGroup(n.from, n.effect),
  "for-each-player": (n, v) => {
    v.child(n.before);
    v.child(n.effect);
    // "Target player puts cards from their hand on their library" (Stunted
    // Growth): what they'd have played, drawn again.
    if (
      typeof n.who === "object" &&
      "target" in n.who &&
      n.effect.kind === "look-and-choose" &&
      n.effect.zone === "hand" &&
      n.effect.destination.startsWith("library")
    ) {
      v.touch(slotOfPlayer(n.who), "harm", MINOR);
    }
    // "Target opponent exiles a card from their hand" (Unscrupulous Agent).
    if (
      typeof n.who === "object" &&
      "target" in n.who &&
      n.effect.kind === "look-and-choose" &&
      n.effect.zone === "hand" &&
      n.effect.destination === "exile"
    ) {
      v.touch(slotOfPlayer(n.who), "harm", MAJOR);
    }
    // "Target player exiles a card from their graveyard" (Scrabbling Claws):
    // a card they might have used again.
    if (
      typeof n.who === "object" &&
      "target" in n.who &&
      n.effect.kind === "look-and-choose" &&
      n.effect.zone === "graveyard" &&
      n.effect.destination === "exile"
    ) {
      v.touch(slotOfPlayer(n.who), "harm", MINOR);
    }
  },
  // A vote names no target, unless it's a targeted player's own choice ("target
  // opponent chooses a creature they control": Wei Assassins). What's done with
  // the choice says which way that goes, and a `for-each-voted`'s slot 0 is a
  // permanent voted for, not the spell's target 0.
  vote: (n, v) => {
    if (n.choose === true && typeof n.who === "object" && "target" in n.who) v.touch(slotOfPlayer(n.who), "either", MINOR);
  },
  "cast-vote": none,
  // Everyone may pay or bid: what follows says who it helps.
  "players-pay-any-amount": (n, v) => {
    v.child(n.then);
    v.child(n.each);
  },
  "bid-life": (n, v) => {
    v.child(n.then);
    v.child(n.ifYouWin);
  },
  // A guess targets nothing of its own: either outcome says who it helps.
  guess: (n, v) => {
    v.child(n.ifRight);
    v.child(n.ifWrong);
  },
  // Whoever exiles the greatest mana value: anyone, no target.
  "exile-top-contest": none,
  "for-each-vote": (n, v) => v.child(n.effect),
  "with-choices": (n, v) => v.child(n.effect),
  repeat: (n, v) => v.child(n.effect),
  // Every player takes from one pile: it helps whoever chooses, no target.
  "take-turns-choosing": none,
  "for-each-voted": none,
  "for-target": (n, v) => v.child(n.effect),
  // Its slot `as` is each permanent in turn, not the spell's target, so a
  // single-target polarity inside says nothing about a target when `as` is 0.
  // What's done to each is done to the player whose permanents they are
  // (Polymorphist's Jest), and a target whose attachments they are could be
  // anyone's (Disarm).
  "for-each-permanent": (n, v) => {
    const as = n.as ?? 0;
    const each = slotStrengths(n.effect, as + 1)[as];
    if (each !== null && each !== undefined) v.touch(n.controlledByTarget, each.polarity, each.weight);
    v.touch(n.filter.attachedToObject, "either", MINOR);
    if (n.as !== undefined) v.child(n.effect);
  },
  "for-permanent": none,
  // Its objects aren't targets, and a slot only names who answers (Sirocco) —
  // unless they're the spell's own targets (Decoy Gambit): what a decline
  // does to the object in slot `as`, it may do to each of them.
  "for-each-unless": (n, v) => {
    if (typeof n.asks === "object" && "target" in n.asks) v.touch(n.asks.target, "harm", MAJOR);
    if ("targets" in n.of) {
      const as = n.as ?? 0;
      const each = slotStrengths(n.otherwise, as + 1)[as];
      if (each !== null && each !== undefined) for (const slot of n.of.targets) v.touch(slot, each.polarity, each.weight);
    }
  },
  "for-found": none,
  "discard-card": none,
  // Whoever's in `who`'s slot is doing it: what that means for them is the
  // inner effect's to say, and with nothing inner naming the slot it's the
  // board's call (Encircling Fissure's "creatures target opponent controls").
  "as-player": (n, v) => {
    if (typeof n.who === "object" && "target" in n.who) v.touch(slotOfPlayer(n.who), "either", MINOR);
    v.child(n.effect);
  },
  // Their slot 0 is a convoking creature, not the spell's target 0.
  "for-each-convoker": none,
  "for-convoker": none,
  "choose-opponent": (n, v) => {
    v.child(n.then);
    if (n.thenAnother !== undefined) v.child(n.thenAnother);
  },
  "about-player": (n, v) => v.child(n.effect),
  "remember-chosen-permanent": none,
  // Its counters go on permanents chosen as it resolves, never a target.
  "keyword-counters": none,
  "for-each-counter-kind": (n, v) => v.child(n.effect),
  "offer-decision": none,
  // `keepTargets`: `then` reads the chosen permanent at 0 and the targets from
  // slot 1 (Crush Underfoot).
  "choose-permanents": (n, v) => {
    if (n.keepTargets === true) v.childAfterFound(n.then);
    // "Target opponent destroys four lands they control" (Burning of Xinye).
    if (typeof n.chooser === "object" && "target" in n.chooser) v.touch(n.chooser.target, "either", MINOR);
    // A bare slot is the same player (ChooserRef's number): Juxtapose's "you
    // and target player", the second choice made by that player.
    if (typeof n.chooser === "number") v.touch(n.chooser, "either", MINOR);
    // Chosen among a targeted player's permanents ("return half the creatures
    // they control to their owner's hand" — Split the Party): what's done to
    // each chosen one (`then`'s slot 0) is done to that player, as a
    // `for-each-permanent`'s is.
    const whose = n.controlledByPlayer;
    if (typeof whose === "object" && "target" in whose) {
      const each = slotStrengths(n.then, 1)[0];
      if (each !== null && each !== undefined) v.touch(whose.target, each.polarity, Math.min(each.weight, MAJOR));
    }
  },
  // Its `then` reads the blighted creature as target 0. "Target opponent
  // blights 2" harms the player in that slot.
  blight: (n, v) => {
    if (typeof n.who === "object") v.touch(slotOfPlayer(n.who), "harm", MAJOR);
  },
  // Its `then` reads the beheld card or permanent as target 0.
  behold: none,
  bolster: none,
  // Its `then` reads the card it picked as target 0. A card taken from a
  // targeted player's graveyard onto your battlefield costs that player it —
  // Tariel, Reckoner of Souls.
  // A card shown or taken from a targeted player's hand costs them its
  // secrecy at least (Hired Torturer, Wand of Ith).
  // A top card taken from a targeted player's graveyard costs them that card:
  // onto your battlefield, or out of the game (Phyrexian Furnace). Guiding
  // Spirit, putting it on their library, has no plain side.
  "top-of-graveyard": (n, v) => {
    if (typeof n.whose !== "number") return;
    if (n.then.kind === "exile" || n.then.kind === "put-onto-battlefield") v.touch(n.whose, "harm", MINOR);
  },
  "reorder-graveyard": none,
  // Its `then` reads the bottom card as target 0. A targeted player's bottom
  // card put into their graveyard (Cellar Door) is no plain harm or help: a
  // card milled from an opponent, or a creature card of your own for its
  // Zombie and your graveyard.
  "bottom-of-library": (n, v) => {
    if (typeof n.whose === "number") v.touch(n.whose, "either", MINOR);
  },
  "choose-random-card": (n, v) => {
    // Picked among its own targets (Sinister Waltz): any of them may be the
    // one `then` does its thing to, so what it does to its slot 0 it does to
    // them all.
    if (n.zone === "targets") {
      if (n.then !== undefined) v.childOfGroup(0, n.then);
      return;
    }
    // The card picked goes in a slot beside the ability's own (`slot`), which
    // `then` still reads as they were: Cursed Scroll's 2 damage to its "any
    // target", Friendly Fire's to the creature whose controller showed the
    // card. (Without `slot` the card is `then`'s target 0, and its slots
    // aren't the ability's.)
    if (n.slot !== undefined && n.slot > 0) v.child(n.then);
    if (typeof n.whose !== "number") return;
    if (n.zone === "hand" || (n.then?.kind === "put-onto-battlefield" && n.then.underYourControl === true)) {
      v.touch(n.whose, "harm", MINOR);
    }
  },
  "empower-jace": none,
  damage: (n, v) => {
    v.touch(n.target, "harm", MAJOR);
    v.touch(n.toControllerOfTarget, "harm", MINOR);
    // "Target creature you control deals damage" — the dealer is yours.
    // Not when it deals that damage to its own controller (Traitor's Roar,
    // Ana Battlemage): then the dealer is the opponent's.
    const toOwnController = typeof n.from === "number" && n.from === n.toControllerOfTarget;
    if (!toOwnController && typeof n.from === "number") v.touch(n.from, "help", MINOR);
  },
  "damage-divided-evenly": (n, v) => v.touch(n.from, "harm", MAJOR),
  // "Target player adds …" (The Warring Triad): mana for them.
  "add-mana": (n, v) => v.touch(n.target, "help", MINOR),
  draw: (n, v) => v.touch(n.target, "help", MAJOR),
  "discard-hand": (n, v) => v.touch(n.who, "harm", MAJOR),
  "gain-life": (n, v) => v.touch(n.toControllerOfTarget, "help", MINOR),
  "lose-unspent-mana": (n, v) => v.touch(n.target, "harm", MINOR),
  // "Target player activates a mana ability of each land they control"
  // (Drain Power): their lands tapped, their mana lost after.
  "activate-mana-of-each-land": (n, v) => v.touch(n.target, "harm", MINOR),
  "lose-life": (n, v) => {
    v.touch(n.target, "harm", MINOR);
    if (typeof n.who === "object" && "target" in n.who) v.touch(slotOfPlayer(n.who), "harm", MINOR);
    v.touch(n.toControllerOfTarget, "harm", MINOR);
  },
  // A total this low is a blow to whoever it's aimed at (Magister Sphinx's 10,
  // Vraska's 1, half the starting total); a high one may lift a player instead
  // (Blessed Wind's 20), which the board decides.
  "set-life-total": (n, v) => v.touch(n.who, typeof n.amount === "number" && n.amount >= 20 ? "either" : "harm", MAJOR),
  tap: (n, v) => v.touch(n.target, "harm", MINOR),
  untap: (n, v) => v.touch(n.target, "help", MINOR),
  "become-prepared": (n, v) => v.touch(n.target, "help", MINOR),
  "become-unprepared": (n, v) => v.touch(n.target, "harm", MINOR),
  destroy: (n, v) => v.touch(n.target, "harm", DECISIVE),
  "exile-if-dies-this-turn": (n, v) => v.touch(n.target, "harm", MINOR),
  "adapt-as-though-no-counters": (n, v) => v.touch(n.target, "help", MINOR),
  adapt: none,
  "shuffle-into-library": (n, v) => v.touch(n.target, "harm", DECISIVE),
  // "… target player controls": that player is the one hurt. "Target X and
  // all other Xs with the same name" (`sameNameWith`), or radiance's
  // "and each other X that shares a color with it" (`sharesColorWith`):
  // the target is.
  "destroy-all": (n, v) => {
    v.touch(n.controlledByTarget, "harm", MAJOR);
    v.touch(n.filter.sameNameWith, "harm", DECISIVE);
    v.touch(n.filter.sharesColorWith, "harm", DECISIVE);
    v.touch(n.filter.sharesCreatureTypeWith, "harm", DECISIVE);
    sweptWithTarget(n.filter, v);
    // "All creatures that blocked or were blocked by it" (Venomous Breath):
    // the target's the creature whose opponents in combat die, so your own.
    v.touch(n.filter.blockedThisTurn?.of, "help", MAJOR);
  },
  regenerate:(n, v) => v.touch(n.target, "help", MINOR),
  "regenerate-all": none,
  "damage-all": (n, v) => {
    v.touch(n.from, "help", MINOR);
    // "Each creature target player controls": that player is the one hurt.
    v.touch(n.controlledByTarget, "harm", MAJOR);
    v.touch(n.filter.sameNameWith, "harm", MAJOR);
    v.touch(n.filter.sharesColorWith, "harm", MAJOR);
    // Killer's "target creature and each other creature that shares a
    // creature type with it" (a slot number; other references touch none).
    v.touch(n.filter.sharesCreatureTypeWith, "harm", MAJOR);
  },
  // "Each creature you control deals damage equal to its power to target
  // creature you don't control" (Moonlight Hunt): the target is the victim.
  // Alpha Brawl's "each other creature that player controls … to that
  // creature": that player's creatures do the damage to their own.
  "each-deals-damage": (n, v) => {
    if (typeof n.to === "number") v.touch(n.to, "harm", MAJOR);
    v.touch(n.controlledByTarget, "harm", MAJOR);
  },
  // An edict: the targeted player picks what goes, so it is major rather
  // than decisive — nothing in particular is removed.
  sacrifice: (n, v) => v.touch(n.who === "target" ? 0 : undefined, "harm", MAJOR),
  "sacrifice-target": (n, v) => v.touch(n.target, "harm", DECISIVE),
  "sacrifice-source": (n, v) => v.child(n.then),
  // "Target creature you control fights target creature you don't control":
  // the fighter is the best creature you have, the victim theirs.
  fight: (n, v) => {
    v.touch(n.a, "help", MINOR);
    v.touch(n.b, "harm", MAJOR);
  },
  "return-to-hand": (n, v) => {
    const from = n.from ?? "battlefield";
    // A bounce or a spell sent back is removal; a card back from a
    // graveyard or exile is recursion for its owner.
    if (from === "battlefield" || from === "stack") v.touch(n.target, "harm", DECISIVE);
    else v.touch(n.target, "help", MAJOR);
  },
  "return-to-hand-all": (n, v) => {
    v.touch(n.controlledByTarget, "harm", MAJOR);
    v.touch(n.filter.sameNameWith, "harm", DECISIVE);
    v.touch(n.filter.sharesColorWith, "harm", DECISIVE);
    sweptWithTarget(n.filter, v);
  },
  // "Target opponent exiles a card from their hand or a permanent they
  // control": aimed at an opponent, as a discard or an edict is.
  "exile-from-zones": (n, v) => v.touch(n.who, "harm", MAJOR),
  "exile-all": (n, v) => {
    v.touch(n.controlledByTarget, "harm", MAJOR);
    v.touch(n.filter.sameNameWith, "harm", DECISIVE);
    v.touch(n.filter.sharesColorWith, "harm", DECISIVE);
    sweptWithTarget(n.filter, v);
    // "Choose up to one target creature, then airbend all other creatures"
    // (Avatar's Wrath): the one the sweep spares.
    v.touch(n.exceptTarget, "help", MAJOR);
  },
  exile: (n, v) => {
    v.touch(n.target, "harm", DECISIVE);
    // Haunt (rule 702.55): the creature haunted is the one whose death
    // fires the card again — best an opponent's, the one likelier to die.
    if (n.haunting !== undefined) v.touch(n.haunting, "harm", MINOR);
    // "Until target enchantment you control leaves" (Calix): it holds the
    // exile, so it's one of your own you'd keep.
    if (typeof n.until === "object") v.touch(n.until.targetLeaves, "help", MINOR);
  },
  "choose-creature-type": (n, v) => v.child(n.then),
  "choose-card-name": (n, v) => {
    if (n.then !== undefined) v.child(n.then);
  },
  // The choice itself touches nothing: what `then` does with it does.
  "choose-value": (n, v) => v.child(n.then),
  "return-exiled-by-source": none,
  "put-onto-battlefield": (n, v) => {
    if (n.underYourControl === true) v.touch(n.target, "take", MAJOR);
    else if (n.under !== undefined && n.under !== "you") v.touch(n.target, "either", MAJOR);
    else v.touch(n.target, "help", MAJOR);
    if (n.under !== undefined && typeof n.under === "object") v.touch(n.under, "help", MINOR);
  },
  "exile-graveyard": (n, v) => {
    v.touch(n.target, "harm", MINOR);
    // "Exile target card from a graveyard and all others of its name"
    // (Moratorium Stone): the target is hurt with them.
    v.touch(n.filter?.sameNameWith, "harm", MAJOR);
  },
  // A blink helps; exiled until a watch fires (Tawnos's Coffin's "when this
  // artifact becomes untapped") is removal for as long as its controller likes.
  flicker: (n, v) =>
    n.returnAt !== undefined && "whenever" in n.returnAt ? v.touch(n.target, "harm", MAJOR) : v.touch(n.target, "help", MINOR),
  "return-flickered": none,
  // Melding (rule 701.42) targets nothing: both cards are your own.
  meld: none,
  counter: (n, v) => v.touch(n.target, "harm", DECISIVE),
  // "Target spell can't be countered" (Vexing Shusher): for your own.
  "spell-cant-be-countered": (n, v) => v.touch(n.target, "help", MINOR),
  // Over the stack, nobody targeted.
  "for-each-on-stack": none,
  "gain-control": (n, v) => {
    v.touch(n.target, "harm", DECISIVE);
    // "Target opponent gains control of target permanent you control"
    // (Zedruu): the player slot is the one getting something.
    if (n.who !== undefined && typeof n.who === "object") v.touch(n.who, "help", MINOR);
  },
  // "Gain control of all creatures target player controls" (Call for Aid).
  "gain-control-all": (n, v) => v.touch(n.controlledByTarget, "harm", DECISIVE),
  "rotate-control": none,
  "distribute-control": none,
  // Each one leaves its controller, as `gain-control`'s target does: the
  // permanent of yours you give up and the one of theirs you take.
  "exchange-control": (n, v) => {
    v.touch(n.objects[0], "harm", DECISIVE);
    v.touch(n.objects[1], "harm", DECISIVE);
    v.child(n.then);
    v.child(n.otherwise);
  },
  "exchange-control-all": (n, v) => {
    v.touch(n.with, "harm", DECISIVE);
    // Cultural Exchange's first player: yours is the side to be on.
    if (n.between !== undefined) v.touch(n.between, "help", DECISIVE);
  },
  "cant-be-sacrificed": (n, v) => {
    if (n.target !== undefined) v.touch(n.target, "help", MINOR);
  },
  "block-additional": (n, v) => v.touch(n.target, "help", MINOR),
  "loyalty-activations": (n, v) => v.touch(n.target, "help", MINOR),
  "attack-despite-defender": (n, v) => {
    if (n.target !== undefined) v.touch(n.target, "help", MINOR);
  },
  "damage-by-toughness": (n, v) => v.touch(n.target, "help", MINOR),
  // Its damage gets past its blockers (Outmaneuver).
  "assign-as-though-unblocked": (n, v) => {
    if (n.target !== undefined) v.touch(n.target, "help", MINOR);
  },
  // Usually the price of an "if you do" (Farrel's Zealot): a cost to the
  // creature's own controller.
  "assigns-no-combat-damage": (n, v) => v.touch(n.target, "harm", MINOR),
  "attack-random-opponent": (n, v) => {
    v.touch(n.target, "either", MINOR);
    v.child(n.else);
  },
  // Put into the attack (Midnight Crusader Shuttle's stolen creature): one
  // more attacker for its controller.
  "is-attacking": (n, v) => v.touch(n.target, "help", MINOR),
  // A commander a delayed trigger takes home (Hellkite Courser): the
  // controller's own, sent back as the card says, never a choice to weigh.
  "put-in-command-zone": (n, v) => v.touch(n.target, "either", MINOR),
  // Its own source in print (Tree of Redemption); which way it cuts turns
  // on the numbers, not the side of the table.
  "exchange-life-stat": (n, v) => {
    v.touch(n.target, "either", MINOR);
    // Tree of Perdition's target opponent: a life total of 13 is a cut
    // from 40 and a gift at 5.
    if (n.player !== undefined && typeof n.player === "object") v.touch(n.player, "either", MAJOR);
  },
  // Two creatures' powers swapped (Serene Master): which way it cuts turns on
  // the numbers, for each of them.
  "exchange-stat": (n, v) => {
    v.touch(n.first, "either", MINOR);
    v.touch(n.second, "either", MINOR);
  },
  // Which way it cuts is whose life total is the higher, for each of them.
  "exchange-life-totals": (n, v) => {
    if (n.first !== undefined && typeof n.first === "object") v.touch(n.first, "either", MAJOR);
    if (typeof n.second === "object") v.touch(n.second, "either", MAJOR);
  },
  // No targets: the controller gives out the totals as it resolves.
  "redistribute-life-totals": none,
  mill: (n, v) => v.touch(n.target, "harm", MINOR),
  // A refill for a self-mill deck, an answer to a graveyard deck: either way.
  "shuffle-graveyard-into-library": (n, v) => v.touch(n.target, "either", MINOR),
  // A whole library in hand: a refill, but nothing left to draw. A graveyard
  // for a library: a refill for a graveyard deck, or none left to draw.
  "exchange-zones": (n, v) => v.touch(n.who, "either", MINOR),
  "skip-next-untap": (n, v) => v.touch(n.who, "harm", MINOR),
  // Undiscovered Paradise's own return, on its mana ability: no target.
  "return-to-hand-during-next-untap": none,
  "skip-untap-step": (n, v) => v.touch(n.who, "harm", MINOR),
  "skip-step": (n, v) => v.touch(n.who, "harm", MINOR),
  "exile-from-library": (n, v) => v.touch(n.whose, "harm", MINOR),
  // "Return target creature card and all other cards with the same name"
  // (Echoing Return): the card you want back.
  "return-from-graveyard": (n, v) => v.touch(n.filter.sameNameWith, "help", MAJOR),
  // A delayed ability acts on the targets its creator chose (rule 603.7c): it
  // has none of its own, its text not saying "target" (115.10a).
  // One watching a target leave and bringing it back ("when that creature
  // dies this turn, return that card to the battlefield" — Graceful
  // Reprieve) is a save for that slot.
  "delayed-trigger": (n, v) => {
    const at = n.at;
    if (typeof at === "object" && "leaves" in at && typeof at.leaves === "number") {
      // Saffi Eriksdotter's return is under an "if it's yours": the same save.
      const does = n.effect.kind === "conditional" && n.effect.else === undefined ? n.effect.then : n.effect;
      const back = does.kind === "put-onto-battlefield" || does.kind === "return-to-hand";
      if (back) v.touch(at.leaves, "help", MAJOR);
    }
    // Watching a target ("whenever target creature deals damage this turn, you
    // gain that much life") does nothing to it: whose to watch is the board's call.
    if (typeof at === "object" && "watching" in at && at.watching !== undefined) {
      v.touch(at.watching === "targets" ? EVERY_SLOT : at.watching, "either", MINOR);
    }
    // One with targets of its own (Swooping Pteranodon's "target land",
    // chosen as it triggers — rule 603.3d): its effect's slots are those, not
    // its creator's, and are judged when it's put on the stack.
    if (typeof at === "object" && "targets" in at && at.targets !== undefined) return;
    v.child(n.effect);
  },
  "enters-with-counters": (n, v) => v.touch(n.target, "help", MINOR),
  // A permission over a card, a slot or a set: one from a graveyard of your
  // own is a gift to you; another's card is taken.
  "grant-play": (n, v) => {
    if (typeof n.cards === "number") v.touch(n.cards, "help", MAJOR);
  },
  "turn-exiled-face-up": () => {},
  "cast-now": (n, v) => {
    v.touch(n.from === "targets" ? EVERY_SLOT : n.target, "take", MAJOR);
    // "Target opponent … may cast a spell … without paying its mana cost" (Cmdr.
    // Troi): a free spell for the player it names.
    if (typeof n.by === "object" && "target" in n.by) v.touch(n.by.target, "help", MINOR);
    v.child(n.then);
    v.child(n.else);
  },
  earthbend: (n, v) => v.touch(n.target, "help", MAJOR),
  ninjutsu: none,
  "gain-class-level": none,
  "unlock-door": (n, v) => v.touch(n.target, "help", MINOR),
  "set-door": none,
  "learn-instead": none,
  // Its targets are its own, but an `about` slot is the enclosing ability's,
  // and takes what the reflexive ability does to it (Behemoth of Vault 0's
  // "destroy that permanent").
  "reflexive-trigger": (n, v) => {
    if (typeof n.about !== "number") return;
    for (const { polarity, weight } of slotTouches(n.effect, 1, undefined, true)[0]) v.touch(n.about, polarity, weight);
  },
  // A permanent off the battlefield into its owner's library is removal, as
  // `shuffle-into-library` (Wan Shi Tong, All-Knowing's enters trigger: read
  // as help, the bot tucked its own creature, 2026-11-25); a card from a
  // graveyard on top of a library is recursion (Academy Ruins), told apart
  // by the slot's spec where it's known.
  "put-on-library": (n, v) => v.touch(n.target, "harm", DECISIVE, { polarity: "help", weight: MINOR }),
  // Lands or artifacts off the battlefield onto their owners' libraries are
  // removal (Plow Under, Rebuking Ceremony). "Target creature cards from your
  // graveyard" back on top of yours (Forever Young) is recursion, but there
  // the card has chosen the side itself (`whose: "you"`).
  "put-on-libraries": (n, v) => {
    if ("targetsFrom" in n.what) v.touch(EVERY_SLOT, "harm", MAJOR);
    // A whole graveyard is a cost to one player and a refill to another, as
    // `shuffle-graveyard-into-library`.
    else if ("graveyardOf" in n.what) v.touch(n.what.graveyardOf, "either", MINOR);
  },
  discard: (n, v) => v.touch(n.target, "harm", MAJOR),
  "discard-chosen": (n, v) => v.touch(n.target, "harm", MAJOR),
  // Seeing a hidden hand: point it at an opponent.
  "look-at-hand": (n, v) => v.touch(n.target, "harm", MINOR),
  "look-at-library-top": (n, v) => v.touch(n.target, "harm", MINOR),
  // Showing everyone a hidden hand, as `look-at-hand`.
  "reveal-hand": (n, v) => v.touch(n.who, "harm", MINOR),
  "modify-pt": (n, v) => {
    const power = amountSign(n.power);
    const toughness = amountSign(n.toughness);
    if (toughness < 0) v.touch(n.target, "harm", MAJOR);
    else if (power < 0) v.touch(n.target, "harm", MINOR);
    else if (power > 0 || toughness > 0) v.touch(n.target, "help", MAJOR);
  },
  "modify-pt-all": (n, v) => {
    const shrinks = amountSign(n.toughness) < 0 || amountSign(n.power) < 0;
    v.touch(n.controlledByTarget, shrinks ? "harm" : "help", MINOR);
    v.touch(n.filter.sameNameWith, shrinks ? "harm" : "help", MAJOR);
    v.touch(n.filter.sharesColorWith, shrinks ? "harm" : "help", MAJOR);
  },
  "double-pt-all": none,
  // A switch kills a 0-power wall or lets a 1/4 hit for 4: which side it
  // belongs on is the creature's.
  "switch-pt": (n, v) => v.touch(n.target, "either", MAJOR),
  "double-counters-all": none,
  "double-counters": (n, v) => (n.target === "you" ? undefined : v.touch(n.target, "help", MAJOR)),
  // Taking a +1/+1 counter off an opponent's creature is as good as adding
  // one to your own.
  "another-counter-of-each-kind": (n, v) => v.touch(n.target, n.orRemove === true ? "either" : "help", MAJOR),
  // Radiance's "target creature and each other creature that shares a color
  // with it gain haste" (Surge of Zeal) leans as `grant-keyword` does.
  "grant-keyword-all": (n, v) => {
    const lean = n.keyword === "defender" ? "harm" : "help";
    v.touch(n.filter.sameNameWith, lean, MAJOR);
    v.touch(n.filter.sharesColorWith, lean, MAJOR);
    v.touch(n.controlledByTarget, lean, MINOR);
  },
  "add-counter": (n, v) =>
    v.touch(n.target, HARMFUL_COUNTERS.has(n.counter) ? "harm" : "help", MAJOR),
  // "On each creature target player controls" (Meadowboon): that player's.
  "add-counter-all": (n, v) =>
    v.touch(n.controlledByTarget, HARMFUL_COUNTERS.has(n.counter) ? "harm" : "help", MINOR),
  // Untargeted shares among a player's permanents (Invoke Justice's "target
  // player controls"): that player's, as a mass placement is.
  "counters-distributed": (n, v) =>
    v.touch(n.controlledByTarget, HARMFUL_COUNTERS.has(n.counter) ? "harm" : "help", MINOR),
  // Damage dealt by `from` among untargeted permanents (Master of the Wild
  // Hunt's target creature dividing its damage among the Wolves): what it
  // touches is never a target, and dealing damage neither helps nor harms
  // the one dealing it.
  "damage-distributed": none,
  // The reverse of `add-counter`: losing a harmful counter helps.
  // Every kind at once (`"any"` — Vampire Hexmage) reads as the loyalty and
  // +1/+1 counters it nearly always takes: a harm, like a good kind's.
  "remove-counter": (n, v) =>
    v.touch(n.target, n.counter !== "any" && HARMFUL_COUNTERS.has(n.counter) ? "help" : "harm", MAJOR),
  "remove-counter-all": none,
  // Chosen counters off a target (Gremlin Mine): the same lean.
  "remove-counters": (n, v) => {
    if (n.target !== undefined) v.touch(n.target, HARMFUL_COUNTERS.has(n.counter) ? "help" : "harm", MAJOR);
  },
  // A counter taken from one onto the other: the kind chosen as it resolves
  // when unnamed, read as a good one.
  "move-counters": (n, v) => {
    const harmful = n.counter !== undefined && HARMFUL_COUNTERS.has(n.counter);
    v.touch(n.from, harmful ? "help" : "harm", MINOR);
    v.touch(n.to, harmful ? "harm" : "help", MAJOR);
    v.child(n.ifMoved);
  },
  // Whatever it had — read as the +1/+1 counters it nearly always is.
  "put-counters-of": (n, v) => v.touch(n.target, "help", MAJOR),
  // Card selection and maybe a counter, for the conniving permanent's side.
  connive: (n, v) => v.touch(n.target, "help", MAJOR),
  // A land to its controller's hand or a +1/+1 counter on it: theirs.
  explore: (n, v) => v.touch(n.target, "help", MAJOR),
  "grant-player-hexproof": none,
  "grant-spells-this-turn": none,
  populate: none,
  amass: none,
  monstrosity: none,
  harness: none,
  renown: none,
  // It won't untap: a cost when it's your own, a drawback on someone else's.
  exert: (n, v) => v.touch(n.target, "harm", MINOR),
  proliferate: (n, v) => v.child(n.then),
  "time-travel": none,
  "double-x": none,
  "set-x": none,
  // X read once; the effect's targets are its own to say.
  "with-x": (n, v) => v.child(n.effect),
  conjure: none,
  // Its card is never a target: a card found, the spell itself, or the
  // cards exiled this way.
  "give-suspend": none,
  "remove-time-counters-in-exile": none,
  "reverse-turn-order": none,
  "grant-keyword": (n, v) =>
    n.keyword === "defender"
      ? v.touch(n.target, "harm", MINOR)
      : v.touch(n.target, "help", MAJOR),
  "grant-toxic": (n, v) => v.touch(n.target, "help", MINOR),
  "grant-protection": (n, v) => {
    v.touch(n.target, "help", MAJOR);
    // A target only read for its colours (Samite Elder's "choose target
    // permanent you control"): one of your own, whose colours you want.
    if (!("choose" in n.from) && n.from.colorsOf !== undefined) v.touch(n.from.colorsOf, "help", MINOR);
  },
  incubate: none,
  // Out of combat: an opponent's attacker or blocker, or one's own attacker
  // saved from a block — the board's call, or the card's own `whose`.
  // Having it block something else is the board's call (False Orders).
  "remove-from-combat": (n, v) => {
    if (n.thenMayBlock === true || n.thenMustBlock === true) v.touch(n.target, "either", MINOR);
  },
  "block-attacker": none,
  // Who blocks what, traded: the board's call (Sorrow's Path, General Jarkeld).
  "swap-blocks": (n, v) => {
    v.touch(n.first, "either", MINOR);
    v.touch(n.second, "either", MINOR);
  },
  "enter-blocking": none,
  // Its damage kept from what it's attacking: an opponent's attacker's harm.
  "become-blocked": (n, v) => {
    if (n.target !== undefined) v.touch(n.target, "harm", MAJOR);
  },
  // An attacker sent elsewhere: an opponent's, away from us, or our own at
  // whoever's open. The board's call.
  "reselect-attack": (n, v) => {
    if (n.target !== undefined) v.touch(n.target, "either", MAJOR);
    // "Now attacking that player" (Portal Manipulator): the attackers turned
    // on them.
    if (n.to !== undefined && typeof n.to === "object" && "target" in n.to) v.touch(n.to.target, "harm", MAJOR);
  },
  // "Spells target player casts cost {2} less" (Will Kenrith): theirs.
  "player-effect": (n, v) => v.touch(n.to, "help", MINOR),
  // What a resolved replacement will do is what its targets get (Words of
  // War's 2 damage).
  heal: (n, v) => v.touch(n.target, "help", MINOR),
  "replacement-effect": (n, v) => {
    const instead = "instead" in n.replacement ? n.replacement.instead : undefined;
    const replaced = insteadEffect(instead);
    if (replaced !== undefined) v.child(replaced.effect);
    const event: string = n.replacement.event;
    // "If that creature would deal combat damage …, it deals triple that
    // damage instead" (Jeska, Thrice Reborn): the creature whose damage grows.
    // One whose damage is prevented for something else (Ria Ivor's Mites) is
    // the board's call, and left.
    const modify = typeof instead === "object" && instead !== null && "modify" in instead ? instead.modify : undefined;
    const times = typeof modify === "object" && modify !== null && "times" in modify ? modify.times : undefined;
    if (event === "would-deal-damage" && typeof times === "number" && times > 1) v.touch(n.fromObject, "help", MAJOR);
    // "If target player would draw a card, instead that player skips that
    // draw and you draw a card" (Plagiarize): the player whose draws go.
    if (event === "would-draw" && replaced !== undefined && typeof n.players === "object") {
      v.touch(slotOfPlayer(n.players), "harm", MAJOR);
    }
    // "The next time target player would roll …, you choose one of those
    // rolls to ignore" (Bamboozling Beeble): the controller picks which die
    // goes, so it serves on anyone's roll, theirs to help, another's to spoil.
    if (event === "would-roll-dice" && "ignoreChosen" in n.replacement && typeof n.players === "object") {
      v.touch(slotOfPlayer(n.players), "either", MINOR);
    }
  },
  // "You win" has no target; "target opponent loses the game" harms it.
  "win-game": none,
  "game-is-a-draw": none,
  "lose-game": (n, v) => v.touch(n.target, "harm", MAJOR),
  // Restarting the game (Karn Liberated's −14) has no target.
  "restart-game": none,
  "roll-dice": (n, v) => {
    for (const row of n.table ?? []) v.child(row.effect);
    if (n.then) v.child(n.then);
  },
  // Rerolls its own stored results: no target.
  "reroll-stored-results": none,
  planeswalk: none,
  "chaos-ensues": none,
  "reset-commander-casts": none,
  "reveal-planar-deck": none,
  // Only on something its controller owns (rule 123.3b), and the
  // sticker's reward is theirs.
  "put-sticker": (n, v) => {
    v.touch(n.on, "help", MINOR);
    if (n.then) v.child(n.then);
  },
  "flip-coin": (n, v) => {
    v.child(n.won);
    v.child(n.lost);
    v.child(n.heads);
    v.child(n.tails);
    v.child(n.then);
  },
  clash: (n, v) => {
    v.child(n.won);
    v.child(n.lost);
    v.child(n.repeat);
    v.child(n.winner);
  },
  prohibit: (n, v) => {
    for (const p of n.prohibits) {
      v.touch((p as { readonly target?: ObjectRef }).target, "harm", MINOR);
      const who = (p as { readonly who?: unknown }).who;
      if (typeof who === "object" && who !== null && "target" in who) v.touch((who as { readonly target: number }).target, "harm", MINOR);
    }
  },
  "cant-regenerate": (n, v) => v.touch(n.target, "harm", MINOR),
  detain: (n, v) => v.touch(n.target, "harm", MINOR),
  // Bound to block, or to attack (and at whom), as a goad is: a drawback on its
  // creature or its player's creatures. The player attacked is the one it's
  // aimed at. A creature that must be blocked, or can't be, is the opposite.
  restrict: (n, v) => {
    const helps = n.restrictions.some(combatRuleHelps);
    const hurts = n.restrictions.some((r) => !combatRuleHelps(r));
    for (const slot of n.restrictions.flatMap(combatRuleSlots)) v.touch(slot, "harm", MINOR);
    // "Target creature blocks [or can't block] target creature" (Hunt Down,
    // Rimehorn Aurochs): the attacker it names is the one the rule serves.
    for (const rule of n.restrictions) {
      if (typeof rule === "object" && (rule.kind === "must-block" || rule.kind === "cant-block") && typeof rule.attacker === "number") {
        v.touch(rule.attacker, "help", MINOR);
      }
    }
    const side = helps && hurts ? "either" : helps ? "help" : "harm";
    v.touch(n.target, side, MINOR);
    // Radiance's "target creature and each other creature that shares a
    // color with it" (Incite Hysteria's "can't block"): the target is bound
    // with them.
    v.touch(n.filter?.sharesColorWith, side, MINOR);
    // "Creatures target player controls can't block this turn" (Headliner
    // Scarlett): the same lean, on the player whose creatures it binds.
    if (n.controlledByTarget !== undefined) v.touch(n.controlledByTarget, side, MINOR);
  },
  "grant-flashback":(n, v) => v.touch(n.target, "help", MAJOR),
  "grant-flashback-all": none,
  "grant-mutate": (n, v) => v.touch(n.target, "help", MINOR),
  "grant-graveyard-keyword": (n, v) => {
    if (n.target !== undefined) v.touch(n.target, "help", MAJOR);
  },
  "grant-triggered": (n, v) => v.touch(n.target, "help", MAJOR),
  gift: none,
  // An ability that sacrifices the permanent is little consolation beside
  // what a `sequence` did to it first (Vraska, Betrayal's Sting's Treasure).
  "grant-activated": (n, v) => v.touch(n.target, "help", costLosesSource(n.ability.cost) ? MINOR : MAJOR),
  // Only reads its target, whose abilities it may want whoever's it is.
  "grant-activated-of": (n, v) => v.touch(n.of, "either", MINOR),
  // A gained static is a gift ("can't be blocked by more than one creature")
  // unless it ties the creature down ("doesn't untap", "loses flying").
  "grant-static": (n, v) => {
    const a = n.ability;
    const harms =
      (a.restrictions ?? []).some((r) => !combatRuleHelps(r)) ||
      (a.loseKeywords ?? []).length > 0 ||
      (a.cantHaveKeywords ?? []).length > 0 ||
      a.doesntUntap === true ||
      // A cost to attack or block with it (Whipgrass Entangler's grant);
      // one on blocking it is evasion.
      (a.combatTax !== undefined && !a.combatTax.on.includes("be-blocked"));
    v.touch(n.target, harms ? "harm" : "help", MAJOR);
  },
  "grant-activated-all": none,
  "grant-triggered-all": none,
  "take-extra-turn": (n, v) => v.touch(n.target, "help", MAJOR),
  "skip-turn": (n, v) => v.touch(n.who, "harm", MAJOR),
  // Taking their turn is the worst of it; being handed the other one is a turn
  // of someone else's (Cruel Entertainment's slots read as a fair trade).
  "control-player": (n, v) => {
    v.touch(n.target, "harm", MAJOR);
    if (n.controller !== undefined) v.touch(n.controller, "harm", MINOR);
  },
  "choose-combat": none,
  storm: none,
  cascade: none,
  discover: (n, v) => v.child(n.then),
  "craft-return": none,
  // Its `then` sees the card found as target 0, not the enclosing slot 0 —
  // with `thenKeepsTargets`, the enclosing slots a place up (Erratic
  // Explosion's damage to its target).
  "reveal-until": (n, v) => {
    v.touch(n.whose, "harm", MINOR);
    if (n.thenKeepsTargets === true) v.childAfterFound(n.then);
  },
  // The copy is yours whoever cast the original. A copy aimed at a target
  // slot (Zada's order) aims it at your own permanent.
  "copy-spell": (n, v) => {
    v.touch(n.target, "take", MAJOR);
    if (typeof n.retargetTo === "number") v.touch(n.retargetTo, "help", MAJOR);
  },
  // An ability you'd want twice is yours: every card copying one says "you
  // control".
  "copy-ability": (n, v) => v.touch(n.target, "help", MAJOR),
  // Your own spells and abilities, none targeted.
  "copy-all": none,
  // Turning a spell or ability aside is done to someone else's — the removal
  // aimed at your creature (Bolt Bend, Deflecting Swat, Spellskite).
  "change-targets": (n, v) => v.touch(n.target, "harm", MAJOR),
  // Someone else's spell, made yours (Commandeer): your own is already.
  "gain-control-spell": (n, v) => v.touch(n.target, "harm", DECISIVE),
  "exile-spell-as-it-resolves": none,
  // A plotted card is its owner's to cast free: always one's own card.
  "become-plotted": (n, v) => {
    if (n.target !== "exiled-this-way") v.touch(n.target, "help", MINOR);
  },
  // A card a delay held back, put back onto the stack: never aimed, it's
  // what the delay set up (Ertai's Meddling's upkeep ability).
  "put-on-stack-as-spell": none,
  // Its owner's to cast later, and never aimed: a card just exiled.
  "become-foretold": none,
  // A look at what an opponent's hiding, as `look-at-hand` is.
  "look-at-face-down": (n, v) => {
    if (n.target !== undefined) v.touch(n.target, "harm", MINOR);
  },
  // Its `then` names the exiled cards, never a target.
  "collect-evidence": none,
  solve: none,
  "additional-combat": none,
  "end-the-turn": none,
  "end-the-combat-phase": none,
  "limit-blockers": none,
  "additional-upkeep-steps": none,
  "additional-end-step": none,
  "additional-upkeep-step": none,
  reflicker: none,
  "additional-beginning-phase": none,
  "additional-land-drop": none,
  // Your own library thinned, or an opponent's known top undone.
  "shuffle-library": (n, v) => v.touch(n.target, "either", MINOR),
  foraged: none,
  "dread-manifested": none,
  // The split's targets take the damage (Inferno Titan, Electrolyze).
  "damage-divided": (n, v) => v.touch(n.from, "harm", MAJOR),
  // +1/+1 counters help; a stun counter (Crashing Wave) harms.
  "prevent-damage-divided": (n, v) => v.touch(n.from, "help", MINOR),
  "counters-divided": (n, v) => v.touch(n.from, n.counter === "+1/+1" ? "help" : "harm", MAJOR),
  "untap-all": (n, v) => {
    v.touch(n.controlledByTarget, "help", MINOR);
    v.touch(n.filter.sharesColorWith, "help", MINOR);
  },
  "tap-all": (n, v) => {
    v.touch(n.controlledByTarget, "harm", MINOR);
    v.touch(n.filter.sharesColorWith, "harm", MINOR);
    // "Tap each creature that was blocked by one of those creatures"
    // (Triton Tactics): a slot's are your own creature's opponents.
    v.touch(n.filter.blockedThisTurn?.of, "help", MINOR);
  },
  // Phasing out is a blocker gone for a turn when it's theirs (rule
  // 702.26b) — read as that, a minor harm; one that can only be yours says
  // so in its spec (Guardian of Faith, Haystack), and a counter put on first
  // outranks it (Slip Out the Back). "Each creature target player
  // controls": theirs.
  "phase-out": (n, v) => {
    for (const target of [n.target, ...(n.also ?? [])]) v.touch(target, "harm", MINOR);
    v.touch(n.controlledByTarget, "harm", MINOR);
  },
  // Only ever a delayed ability's, which targets nothing (The Pandorica).
  "phase-in": none,
  // Untargeted: every creature on both sides.
  "phasing-swap": none,
  // Turn to Frog is removal; a man-land, Suit Up or Water Wings a boost. What
  // says which: losing abilities or a tiny base (Multiply by Zero's 0/0) is
  // harm; keywords, a big base or becoming a creature is help. A middling
  // base on a creature (Fractalize's X+1) is still the board's call.
  // What a "becomes" does to its target, by what it changes: see
  // `becomeTouch`. A slot its P/T only reads ("equal to the power and
  // toughness of target creature" — Halfdane) is the board's call.
  become: (n, v) => {
    const { side, weight } = becomeTouch(n);
    if (n.filter !== undefined) {
      // A target player's creatures changed together (Mass Diminish's 1/1s,
      // Quick Draw's "lose first strike", Sudden Spoiling): a small body or a
      // loss is the only way this aims at them.
      const small = typeof n.toughness === "number" && n.toughness <= 2;
      if (n.loseAbilities === true || small || n.loseKeywords !== undefined) v.touch(n.controlledByTarget, side, MINOR);
      // A target player's permanents made creatures ("all lands target player
      // controls become 3/3 creatures" — Jolrael) are an army for them or a
      // board to sweep: the board's call.
      else if ((n.addTypes ?? []).includes("creature")) v.touch(n.controlledByTarget, "either", MINOR);
      return;
    }
    if (n.target !== undefined) v.touch(n.target, side, weight);
    for (const slot of slotsReadBy([n.power, n.toughness])) if (slot !== n.target) v.touch(slot, "either", MINOR);
  },
  // "Its controller creates a 3/3 Beast" rides on the removal it follows.
  // Reality Shift's manifest is the consolation for the creature exiled: it
  // aims at nothing.
  manifest: none,
  "manifest-dread": none,
  // Your own creature hidden among face-down 2/2s: a save, like a flicker.
  "cloak-exiled-pile": (_n, v) => v.touch(EVERY_SLOT, "help", MINOR),
  // Turning a creature face down makes it a vanilla 2/2 (or a Cyberman) that
  // its controller can't turn back without a morph cost: removal-like
  // (Cyber Conversion, Backslide); a morph's own "turn this face down" aims
  // at itself, to be turned up again (Wall of Deceit).
  "turn-face-down": (n, v) => v.touch(n.target, "harm", MAJOR),
  // A free turn up, its cost saved and its card's abilities on (Ixidor);
  // a card that makes it an opponent's says so in its target (Break Open).
  "turn-face-up": (n, v) => v.touch(n.target, "help", MINOR),
  // Tokens for each player but the one in a slot (Death by Dragons' "each
  // player other than target player creates a 5/5 Dragon"): the target is
  // the one left out, so it's an opponent's.
  "create-token": (n, v) =>
    typeof n.who === "object" && "otherThan" in n.who
      ? v.touch(slotOfPlayer(n.who.otherThan), "harm", MINOR)
      : v.touch(n.who === "target-controller" ? 0 : undefined, "help", MINOR),
  // A copy goes to the copied permanent's controller unless the card says
  // it's yours (Hate Mirage), or hands it to the player in a slot (Wedding
  // Ring, Arcane Artisan).
  "create-token-copy": (n, v) => {
    v.touch(n.of, n.who === "you" ? "take" : "help", MAJOR);
    if (typeof n.who === "object" && "target" in n.who) v.touch(slotOfPlayer(n.who), "help", MAJOR);
  },
  // The Aura or Equipment moved is put to work for whoever it ends up on
  // (Swordsman, Sharp Scoundrel's "attach target Equipment you control").
  attach: (n, v) => {
    v.touch(n.target, "help", MINOR);
    v.touch(n.attachment, "help", MINOR);
    // "Attach all Auras enchanting target permanent to another" (Glamer
    // Spinners): whose side it's aimed at depends on those Auras.
    if (isAttachAll(n.attachment) && typeof n.attachment.all.inSet === "object" && "attachmentsOf" in n.attachment.all.inSet) {
      v.touch(n.attachment.all.inSet.attachmentsOf, "either", MINOR);
    }
  },
  // Reconfigure's unattach is its own source: no target to place.
  unattach: none,
  // Animate Dead's enchant swap touches only its own source.
  "swap-enchant": none,
  // A Licid's: which way depends on what the Aura does — `offerPolarities`
  // reads its statics for that (`auraPolarity`).
  "become-licid-aura": (n, v) => v.touch(n.target, "either", MINOR),
  transform: (n, v) => v.touch(n.target, "either", MINOR),
  flip: (n, v) => v.touch(n.target, "either", MINOR),
  // What becomes the copy, and what it copies: either may be anyone's
  // (Mirage Mirror copies an opponent's best; Shuri, two of your own). What
  // the source itself becomes a copy of is the best of anyone's (Muddle).
  "become-copy": (n, v) => {
    v.touch(n.target, "either", MINOR);
    v.touch(n.of, n.target === "source" ? "take" : "either", MINOR);
  },
  "day-night": none,
  "cumulative-upkeep-unpaid": none,
  "cumulative-upkeep-paid": none,
  note: none,
  // "Target opponent becomes the monarch" (Jared Carthalion) gives them a card a turn.
  "become-monarch": (n, v) => v.touch(n.who, "help", MINOR),
  "take-initiative": none,
  "mutate-merge": none,
  venture: none,
  "open-attraction": none,
  "roll-to-visit": none,
  "claim-the-prize": (n, v) => v.child(n.prize),
  // Its controller's own speed: no slot.
  "increase-speed": none,
  // A step back from max speed for the player it names (Spikeshell Harrier's
  // "that opponent", the controller of slot 0).
  "reduce-speed": (n, v) => v.touch(slotOfPlayer(n.who), "harm", MINOR),
  "the-ring-tempts-you": none,
  // Slot 0 is the creature chosen, not the enclosing ability's target.
  "become-ring-bearer": none,
  pair: none,
  "ring-tempted": none,
  // Poison and rad counters hurt their player (rad mills and drains, rule
  // 728.1); experience helps.
  "add-player-counters": (n, v) =>
    n.counter === "poison" || n.counter === "rad"
      ? v.touch(n.target, "harm", MAJOR)
      : v.touch(n.target, "help", MINOR),
  "remove-player-counters": (n, v) =>
    n.counter === "experience" ? v.touch(n.target, "harm", MINOR) : v.touch(n.target, "help", MINOR),
  "get-energy": none,
  "pay-energy": none,
  "cost-paid": none,
  // "Target player gets an emblem with …": a boon (Will Kenrith's copies)
  // or a curse (Ob Nixilis Reignited's), which only the emblem's own
  // abilities say — the board's call.
  "create-emblem": (n, v) => v.touch(n.to, "either", MINOR),
  // "Players can't gain life this turn": no target of its own.
  "timed-static": none,
  epic: none,
  paradigm: none,
  "prevent-all-combat-damage": none,
  "prevent-damage-to-you": none,
  // The damage prevented is dealt to `redirectTo` instead (Nomads en-Kor,
  // Outrider en-Kor): that slot takes the hit.
  "prevent-damage": (n, v) => {
    v.touch(n.target, "help", MINOR);
    if (n.redirectTo !== undefined) v.touch(n.redirectTo, "harm", MINOR);
  },
  // Where the damage goes instead takes the hit, as `prevent-damage`'s
  // `redirectTo` (Kor Chant's "another target creature", General's Regalia's
  // creature of yours), and what's done once it's prevented reads the same
  // slots (Refraction Trap's "deals that much damage to any target").
  "prevent-damage-from-chosen-source": (n, v) => {
    if (typeof n.to === "number") v.touch(n.to, "help", MINOR);
    if (typeof n.redirectTo === "number") v.touch(n.redirectTo, "harm", MINOR);
    v.child(n.then);
  },
  "damage-cant-be-prevented": none,
  // Damage kept off a target helps it; damage a target would deal, stopped,
  // hurts it (Kor Haven's attacker); where a redirection sends it takes the
  // hit.
  // Damage sent from a target to its redirector's own face is kept off the
  // target as much as damage prevented is (Sivvi's Valor: "dealt to you
  // instead"). And where every creature's damage but the target's is
  // stopped (Terrifying Presence), the target is the one still dealing it.
  "damage-rule": (n, v) => {
    if (n.redirectTo !== undefined) {
      if (typeof n.redirectTo === "number") v.touch(n.redirectTo, "harm", MINOR);
      else if (n.redirectTo === "you" && n.to?.target !== undefined) v.touch(n.to.target, "help", MINOR);
    } else if (n.to?.target !== undefined) {
      v.touch(n.to.target, "help", MINOR);
    }
    // Radiance's "target creature and each other creature that shares a
    // color with it" (Wojek Apothecary): the target is shielded too.
    if (n.redirectTo === undefined) v.touch(n.to?.permanents?.sharesColorWith, "help", MINOR);
    if (n.by?.target !== undefined) v.touch(n.by.target, "harm", MINOR);
    if (n.by !== undefined && "exceptTarget" in n.by) v.touch(n.by.exceptTarget, "help", MINOR);
    v.child(n.then);
  },
  // A colour isn't good or bad by itself: what it's for (dodging a Circle of
  // Protection, or walking into one) decides.
  // Whether a colour helps depends on what it dodges or walks into.
  // Which side a changed word helps depends on the words — it's the search
  // that tells (the choices are a resolving menu).
  "change-text": (n, v) => v.touch(n.target, "either", MINOR),
  // Either side may be the one that gains: which depends on both texts.
  "exchange-text-boxes": (n, v) => {
    v.touch(n.objects[0], "either", MINOR);
    v.touch(n.objects[1], "either", MINOR);
  },
  // An announced modal ability's modes bring targets of their own, known
  // only once chosen — see `pendingTargetPolarities`.
  modal: (n, v) => {
    if (n.announced === true) return;
    n.modes.forEach((mode) => v.child(mode.effect));
  },
  conditional: (n, v) => {
    v.child(n.then);
    v.child(n.else);
  },
  may: (n, v) => {
    v.child(n.effect);
    v.child(n.then);
    v.child(n.else);
  },
  // A punisher: whoever chooses pays or suffers.
  unless: (n, v) => {
    v.touch(typeof n.chooser === "number" ? n.chooser : undefined, "harm", MINOR);
    v.child(n.otherwise);
  },
  // Guardian Angel's "you may pay {1} … prevent the next 1 damage that would
  // be dealt to that permanent or player": what paying does, to its slots.
  "pay-any-time": (n, v) => v.child(n.effect),
  "each-player-may": (n, v) => {
    // "Target player may …" (partner with's search): the choice is theirs,
    // so being offered it is help — minor, so a punisher in `ifDidnt`
    // outranks it.
    if (typeof n.who === "object") v.touch(slotOfPlayer(n.who), "help", MINOR);
    v.child(n.effect);
    v.child(n.ifDid);
    v.child(n.ifDidnt);
    (n.choices ?? []).forEach((choice) => v.child(choice.effect));
  },
  ward: none,
  // "That player sacrifices all but that many" (Choice of Damnations).
  "sacrifice-all-but": (n, v) => {
    if (typeof n.who === "object" && "target" in n.who) v.touch(slotOfPlayer(n.who), "harm", MAJOR);
  },
  "keep-total-power": none,
  "choose-one-of-each": none,
  // Chosen, not targeted: what `each` does goes to the controller's own.
  "choose-for-each-slot": none,
  // Separating a targeted player's permanents (Liliana of the Veil) takes
  // from them; a targeted separator or chooser (Fortune's Favor's opponent)
  // is only asked.
  "separate-into-piles": (n, v) => {
    if (typeof n.objects === "object" && "whose" in n.objects && typeof n.objects.whose === "object" && "target" in n.objects.whose) {
      v.touch(n.objects.whose.target, "harm", MAJOR);
    }
    if (n.objects === "targets") v.touch(EVERY_SLOT, "help", MINOR);
    if (typeof n.chosen === "object" && "effect" in n.chosen) v.child(n.chosen.effect);
    if (typeof n.rest === "object" && "effect" in n.rest) v.child(n.rest.effect);
  },
  // Off the library's top: it aims at nothing.
  "exile-into-piles": none,
  // Whichever target is picked gets one fate and the others the other
  // (Barrin's Spite: sacrificed or bounced), so every slot gets what the
  // fates do to their objects — read off each fate's slot 0 — and a return
  // to the battlefield (Wake to Slaughter) takes the card.
  "choose-among-targets": (n, v) => {
    for (const fate of [n.chosen, n.rest]) {
      if (fate === "battlefield") v.touch(EVERY_SLOT, "take", MAJOR);
      if (typeof fate !== "object" || !("effect" in fate)) continue;
      const read = slotStrengths(fate.effect, 1)[0];
      if (read !== null) v.touch(EVERY_SLOT, read.polarity, read.weight);
    }
  },
  "sacrifice-all": none,
  "choose-exiled-to-play": none,
  "choose-exiled-card": none,
  "put-exiled-this-way-onto-battlefield": none,
  "move-exiled-this-way": none,
  "put-arrived-onto-battlefield": none,
  "link-exiled-to-created": none,
  "created-tokens-fight": none,
  "reveal-until-count": (n, v) => v.touch(n.whose, "harm", MINOR),
  encore: none,
  goad: (n, v) => v.touch(n.target, "harm", MINOR),
  // Menace and can't block: a drawback on a blocker, a boon on an attacker.
  suspect: (n, v) => v.touch(n.target, "either", MINOR),
  unsuspect: (n, v) => v.touch(n.target, "either", MINOR),
  ungoad: () => {},
  // Saddled only switches on its own Mount's "while saddled" abilities.
  "become-saddled": (n, v) => v.touch(n.target, "help", MINOR),
  // Exiling the top of a targeted player's library (Rashmi and Ragavan) is
  // taken from them; one its owner may then play (Casey & Raph, Hotheads'
  // "they may play that card without paying its mana cost") is a gift.
  "impulse-exile": (n, v) => v.touch(n.whose, n.byOwner === true ? "help" : "harm", MINOR),
  scry: (n, v) => v.child(n.then),
  "reveal-top": none,
  "reveal-drawn": none,
  "put-into-graveyard": none,
  surveil: (n, v) => v.child(n.then),
  // "Its controller may search their library for a basic land" (Path to
  // Exile) — a consolation, like the life of Swords to Plowshares.
  // Searching a targeted player's library, or the zones of a target's owner
  // or controller (Extract, Surgical Extraction), takes from them.
  "search-library": (n, v) => {
    v.touch(typeof n.who === "object" ? slotOfPlayer(n.who) : undefined, "help", MINOR);
    const whose = n.whose;
    // "Search your library for a card with the same name as target nontoken
    // creature" (Mask of the Mimic): your own deck holds your own creature's
    // namesakes.
    if (whose === undefined) v.touch(n.filter.sameNameWith, "help", MINOR);
    // Yavimaya Dryad's Forest under target player's control.
    if (typeof n.enterUnder === "object" && "target" in n.enterUnder) v.touch(n.enterUnder.target, "help", MINOR);
    // "Search your library for a Curse card, put it onto the battlefield
    // attached to target player" (Bitterheart Witch): a Curse enchants the
    // player it punishes, as `auraPolarity` reads one cast. Any other Aura
    // found is known only by its card, which this table doesn't see.
    if (n.filter.subtype === "Curse") v.touch(n.attachedTo, "harm", MAJOR);
    if (typeof whose !== "object") return;
    v.touch(slotOfPlayer(whose), "harm", MINOR);
  },
  // Choosing among its own targets (Sepulchral Primordial's cards from
  // opponents' graveyards, put onto the battlefield under your control).
  "look-and-choose": (n, v) => {
    if (n.zone === "targets") v.touch(EVERY_SLOT, "take", MAJOR);
    // Another player's library: what's taken from it ("put one of them into
    // their graveyard", "exile one of them") is a loss for them; a look or
    // reorder alone (Portent) is anyone's to use.
    if (n.from !== undefined && (n.destination === "graveyard" || n.destination.startsWith("exile"))) {
      v.touch(n.from, "harm", MAJOR);
    } else {
      v.touch(n.from, "either", MINOR);
    }
  },
};

/** Every target slot an effect over "its targets" can name — more than any
 * card has. */
const EVERY_SLOT: readonly number[] = Array.from({ length: 8 }, (_, i) => i);

/** The target slots `ref` names: a slot index, several, an "any number of"
 * group's first slot, a player slot (`{ target }`), or an edict's
 * `"target"`, which is its one player slot. */
function slotsOf(ref: unknown): readonly number[] {
  if (typeof ref === "number") return [ref];
  if (Array.isArray(ref)) return ref.filter((x): x is number => typeof x === "number");
  if (typeof ref === "object" && ref !== null) {
    const held = ref as { readonly from?: unknown; readonly target?: unknown; readonly controllerOf?: unknown; readonly ownerOf?: unknown };
    const slot = held.from ?? held.target ?? held.controllerOf ?? held.ownerOf;
    return typeof slot === "number" ? [slot] : [];
  }
  return [];
}

/** The target slot a player ref's player comes from, if it does: "target
 * player", "that creature's controller", "its owner". Harm to that player is
 * harm to whoever holds the slot, so a target for it is an opponent's. */
function slotOfPlayer(who: PlayerScope): number | undefined {
  if (typeof who !== "object" || "otherThan" in who) return undefined;
  if ("youAnd" in who) return slotOfPlayer(who.youAnd);
  if ("target" in who) return who.target;
  // Who helped pay isn't the slot's holder.
  if ("assistantOf" in who || "lastToDamageYou" in who) return undefined;
  const of = "controllerOf" in who ? who.controllerOf : "ownerOf" in who ? who.ownerOf : who.defendingPlayerOf;
  return typeof of === "number" ? of : undefined;
}

/** Whether `who` is the accessor `key` of `object`. */
function isRefTo(who: PlayerScope | undefined, key: "controllerOf" | "ownerOf", object: ObjectRef): boolean {
  return typeof who === "object" && key in who && (who as { readonly [K in typeof key]?: ObjectRef })[key] === object;
}

function resolveSlot(touches: readonly Touch[]): Polarity {
  if (touches.length === 0) return "either";
  const top = Math.max(...touches.map((t) => t.weight));
  const agreed = new Set(touches.filter((t) => t.weight === top).map((t) => t.polarity));
  if (agreed.size === 1) return [...agreed][0];
  // Helped once it's ours (Fated Return's indestructible creature): taken.
  return agreed.size === 2 && agreed.has("take") && agreed.has("help") ? "take" : "either";
}

/**
 * The polarity of each of `count` target slots of `effect`, by slot index.
 * A slot no effect touches is `either`.
 */
export function slotPolarities(
  effect: EffectSpec | null | undefined,
  count: number,
  bias?: PolarityBias,
  /** The slots' target specs, where the caller has them: a move into a
   * library reads by whether its slot is a permanent or a card elsewhere. */
  specs?: readonly TargetSpec[],
): readonly Polarity[] {
  return slotTouches(effect, count, bias, false, specs).map(resolveSlot);
}

/** Whether a target spec names a card off the battlefield and the stack — in
 * a graveyard, in exile or in a hand — rather than a permanent or a spell. */
function cardOffBoard(spec: TargetSpec | undefined): boolean {
  if (spec === undefined) return false;
  if (typeof spec === "object") {
    switch (spec.kind) {
      case "optional":
      case "other":
      case "any-number":
        return cardOffBoard(spec.of);
      case "one-of":
        return spec.of.every(cardOffBoard);
      case "card-in-graveyard":
      case "card-in-exile":
        return true;
      default:
        return false;
    }
  }
  return /graveyard|exile|hand/.test(spec);
}

/** How much a slot's deciding effect weighs: 0 minor (a tap, two life), 1
 * major (a card, a pump), 2 decisive (removal, theft). */
export type SlotStrength = 0 | 1 | 2;

/**
 * Each slot's polarity with the weight of the effects that decided it, or
 * `null` for a slot no effect touches — what `effect-worth.ts` needs to say
 * how much a target on the wrong side costs, not just which side it is.
 */
export function slotStrengths(
  effect: EffectSpec | null | undefined,
  count: number,
  bias?: PolarityBias,
  specs?: readonly TargetSpec[],
): readonly ({ readonly polarity: Polarity; readonly weight: SlotStrength } | null)[] {
  return slotTouches(effect, count, bias, false, specs).map((touches) =>
    touches.length === 0
      ? null
      : {
          polarity: resolveSlot(touches),
          weight: Math.max(...touches.map((t) => t.weight)) as SlotStrength,
        },
  );
}

function slotTouches(
  effect: EffectSpec | null | undefined,
  count: number,
  bias?: PolarityBias,
  /** Read `"trigger-object"` as slot 0, and no slot as itself: what a
   * reflexive ability does to its `about`. */
  triggerObjectOnly = false,
  /** The slots' specs, for a touch with an `offBoard` reading. */
  specs?: readonly TargetSpec[],
): Touch[][] {
  const touches: Touch[][] = Array.from({ length: count }, () => []);
  // The kind whose rule is touching right now, for `bias`. A child's walk
  // sets its own and puts this one back.
  let kind: Kind | null = null;
  // How many cards found sit before the enclosing slots here.
  let shift = 0;
  // The slot a `for-each-target` here is binding each of its members to.
  let group: number | null = null;
  const visit: Visit = {
    touch(ref, polarity, weight, offBoard) {
      const side = (kind !== null ? bias?.[kind] : undefined) ?? polarity;
      if (triggerObjectOnly) {
        if (ref === "trigger-object") touches[0].push({ polarity: side, weight });
        return;
      }
      for (const read of slotsOf(ref)) {
        const slot = read - shift;
        const last = slot === group ? count - 1 : slot;
        for (let s = slot; s >= 0 && s <= last && s < count; s += 1) {
          touches[s].push(
            offBoard !== undefined && cardOffBoard(specs?.[s])
              ? { polarity: (kind !== null ? bias?.[kind] : undefined) ?? offBoard.polarity, weight: offBoard.weight }
              : { polarity: side, weight },
          );
        }
      }
    },
    child(nested) {
      if (nested !== null && nested !== undefined) walk(nested);
    },
    childOfGroup(from, nested) {
      const outer = group;
      group = from;
      walk(nested);
      group = outer;
    },
    childAfterFound(nested) {
      if (nested === null || nested === undefined) return;
      shift += 1;
      walk(nested);
      shift -= 1;
    },
  };
  const walk = (node: EffectSpec): void => {
    const outer = kind;
    kind = node.kind;
    (RULES[node.kind] as (n: EffectSpec, v: Visit) => void)(node, visit);
    kind = outer;
  };
  if (effect !== null && effect !== undefined && count > 0) walk(effect);
  return touches;
}

/**
 * What an Aura does to the permanent (or player) it enchants — slot 0 of
 * casting it. Read off its `attached` statics: a combat restriction, a
 * shrink, a lost untap step or "defender" hurts; a pump, a keyword or a
 * granted ability helps. A Curse enchants the player it punishes, and an Aura
 * that steals what it enchants (Mind Control) is theft.
 */
/** The target slots an amount reads a permanent's P/T or mana value from. */
function slotsReadBy(amount: unknown): number[] {
  if (Array.isArray(amount)) return amount.flatMap(slotsReadBy);
  if (typeof amount !== "object" || amount === null) return [];
  return Object.entries(amount).flatMap(([key, value]) =>
    (key === "powerOf" || key === "toughnessOf" || key === "basePowerOf" || key === "toxicOf" || key === "manaValueOf") &&
      typeof value === "number"
      ? [value]
      : slotsReadBy(value),
  );
}

/** How much a `become` points at its target, by what it changes: only
 * keywords lost is a small harm (a small help for defender, Jaded Analyst);
 * losing every ability, or a new body, is a major one either way; a change of
 * type or colour alone is the board's call. */
function becomeTouch(n: Extract<EffectSpec, { kind: "become" }>): { side: Polarity; weight: number } {
  if (n.loseAbilities === true) return { side: "harm", weight: MAJOR };
  const body = n.power !== undefined || n.toughness !== undefined || n.keywords !== undefined || (n.addTypes ?? []).includes("creature");
  if (body) return { side: becomePolarity(n), weight: MAJOR };
  if (n.loseKeywords !== undefined) return { side: n.loseKeywords.every((k) => k === "defender") ? "help" : "harm", weight: MINOR };
  // A static lost by its text (Glittering Lynx's prevention).
  if (n.loseStatics !== undefined) return { side: "harm", weight: MINOR };
  // Keywords and protection shared from other permanents (Concerted Effort).
  if (n.sharesKeywords !== undefined) return { side: "help", weight: MINOR };
  return { side: "either", weight: MINOR };
}

/** Which way a `become` that gives a new body points at its target. */
function becomePolarity(n: Extract<EffectSpec, { kind: "become" }>): Polarity {
  const fixed = (a: unknown): number | null => (typeof a === "number" ? a : null);
  const power = fixed(n.power);
  const toughness = fixed(n.toughness);
  const keywords = (n.keywords ?? []).filter((k) => k !== "defender");
  if (power !== null && toughness !== null && power + toughness <= 2 && keywords.length === 0) return "harm";
  // Base power or toughness alone (Island of Wak-Wak's "base power 0",
  // Chariot of the Sun's "base toughness 1"): a small one is a shrink, unless
  // keywords come with it (Chariot's flying).
  if (n.toughness === undefined && power !== null && power <= 1 && keywords.length === 0) return "harm";
  if (n.power === undefined && toughness !== null && toughness <= 1 && keywords.length === 0) return "harm";
  if (keywords.length > 0) return "help";
  if (power !== null && power >= 4) return "help";
  if ((n.addTypes ?? []).includes("creature")) return "help";
  return "either";
}

/** A granted triggered ability that costs the creature's controller — Clawing
 * Torment's "at the beginning of your upkeep, you lose 1 life". */
function grantedTriggerHarms(ability: { readonly effect: EffectSpec | null }): boolean {
  const e = ability.effect;
  if (e === null) return false;
  if (e.kind === "lose-life") return !("target" in e) || e.target === undefined;
  return e.kind === "damage" && (e as { who?: unknown }).who === "you";
}

/**
 * What one static ability does to the permanents it affects: harms them (a
 * shrink, "doesn't untap", a lost keyword, a tax to attack with them), helps
 * them (a pump, a keyword, protection, an ability granted), or both. Read for
 * an Aura's own statics (`auraPolarity`), and by the bots for the creatures
 * of a type named as a permanent enters (Plague Engineer, Shared Triumph).
 */
export function staticLeans(ability: StaticAbility): { readonly harm: boolean; readonly help: boolean } {
  let harm = false;
  let help = false;
  // "Gets +2/+2 and can't block" (Maniacal Rage): an attacker's Aura — the
  // pump is the point, the lost block its price.
  const pumped = ability.grantPt !== undefined && ability.grantPt[0] + ability.grantPt[1] > 0;
  for (const restriction of ability.restrictions ?? []) {
    if (combatRuleHelps(restriction)) help = true;
    else if (!(restriction === "cant-block" && pumped)) harm = true;
  }
  if (ability.grantPt !== undefined) {
    const sum = ability.grantPt[0] + ability.grantPt[1];
    if (sum < 0) harm = true;
    else if (sum > 0) help = true;
  }
  for (const keyword of ability.grantKeywords ?? []) {
    if (keyword === "defender") harm = true;
    else help = true;
  }
  // "Enchanted creature loses flying" (Grounded).
  if ((ability.loseKeywords ?? []).length > 0 || (ability.cantHaveKeywords ?? []).length > 0) harm = true;
  // A granted "untap this permanent" is the way out of the Aura's own lock
  // (Psychic Overload's "discard two artifact cards: untap this"), not a gift.
  const escapes = (ability.grantsActivated ?? []).every(
    (granted) => granted.effect?.kind === "untap" && granted.effect.target === "source",
  );
  if ((ability.grantsActivated ?? []).length > 0 && !escapes) help = true;
  for (const granted of ability.grantsTriggered ?? []) {
    if (grantedTriggerHarms(granted)) harm = true;
    else help = true;
  }
  // A count-scaled bonus helps or hurts by its sign: Kagemaro's Clutch's
  // "-X/-X, where X is the number of cards in your hand" is a shrink.
  if (ability.grantPtPerCount !== undefined) {
    if (ability.grantPtPerCount.pt[0] + ability.grantPtPerCount.pt[1] < 0) harm = true;
    else help = true;
  }
  if (ability.protection !== undefined || ability.cantBeSacrificed === true) help = true;
  if (ability.doesntUntap === true) harm = true;
  // A cost to attack or block with it (Brainwash) hurts; one on blocking it
  // (Awesome Presence) is evasion.
  if (ability.combatTax !== undefined) {
    if (ability.combatTax.on.includes("be-blocked")) help = true;
    else harm = true;
  }
  if (ability.prohibits !== undefined) harm = true;
  return { harm, help };
}

export function auraPolarity(def: CardDefinition): Polarity {
  // "Enchant creature card in a graveyard" (Animate Dead): the card comes
  // back under our control, whoever's graveyard it's in — a reanimation's
  // pick, whatever its statics then do to it.
  if (enchantsGraveyardCard(def)) return "take";
  if (def.controlEnchanted) return "harm";
  if ((def.subtypes ?? []).includes("Curse")) return "harm";
  let harm = false;
  let help = false;
  for (const ability of def.static ?? []) {
    // An Aura on a player that isn't a Curse by name (Grievous Wound's "can't
    // gain life"): each of these is a penalty on the player it enchants.
    const replacement = ability.replacement;
    if (replacement?.event === "would-gain-life" && replacement.who === "enchanted-player" && replacement.prevent === true) {
      return "harm";
    }
    // The Magemarks' "creatures you control that are enchanted get …": the
    // Aura's own creature is one of them only while it's yours, so it reads
    // as an Aura on what it enchants.
    const ownEnchanted =
      ability.affects.scope === "filter" &&
      ability.affects.filter.enchanted === true &&
      ability.affects.filter.controlledBy === "you";
    if (ability.affects.scope !== "attached" && !ownEnchanted) continue;
    // Goad is the point of an Aura that goads: its pump is the consolation
    // that sends the creature at someone else (Psychic Impetus).
    if (ability.goads === true) return "harm";
    // "Enchanted creature loses all abilities and is a 1/1 Frog" (Frogify,
    // Lignify): whatever it gets beside, the loss is the point — even a 3/3
    // Elk (Kenrith's Transformation) is a lock on a commander.
    if (ability.loseAllAbilities === true) return "harm";
    // "Enchanted permanent is a Vehicle artifact with crew 5 and it loses all
    // other card types" (Swift Reconfiguration), or "a colorless Forest land"
    // (Song of the Dryads): no creature any more. Read as neither, it went on
    // its own caster's best one.
    if (ability.setTypes !== undefined && !ability.setTypes.includes("creature")) return "harm";
    // A Zendikon's "enchanted land is a 3/3 black Ooze creature": a land
    // made a creature fights for its controller, whatever it can't do —
    // Guardian Zendikon's defender is a wall's, not a penalty.
    if ((ability.addTypes ?? []).includes("creature") && ability.setBasePt !== undefined) return "help";
    const lean = staticLeans(ability);
    if (lean.harm) harm = true;
    if (lean.help) help = true;
  }
  // Nothing in its statics: what its own "enchanted creature" triggers do to
  // that creature — Bestial Fury's "+4/+0 and trample when it becomes
  // blocked", False Demise's "return that card under your control".
  if (!harm && !help) {
    for (const ability of def.triggered ?? []) {
      // Any trigger that destroys what it enchants — Yoke of the Damned's
      // "when a creature dies, destroy enchanted creature" — or has its
      // controller sacrifice it, among other things: Parasitic Implant's upkeep
      // "enchanted creature's controller sacrifices it and you create a Myr".
      const steps = ability.effect?.kind === "sequence" ? ability.effect.effects : ability.effect ? [ability.effect] : [];
      if (steps.some((e) => (e.kind === "destroy" || e.kind === "sacrifice-target") && e.target === "attached")) harm = true;
      // Or offers to, as one mode — Quiet Disrepair's upkeep "destroy
      // enchanted permanent; or you gain 2 life".
      if (
        ability.effect?.kind === "modal" &&
        ability.effect.modes.some((m) => m.effect.kind === "destroy" && m.effect.target === "attached")
      ) {
        harm = true;
      }
      // Each upkeep of the enchanted permanent's controller, that player is
      // hurt — Parasitic Bond's 2 damage, Power Taint's "loses 2 life unless
      // they pay {2}".
      if (enchantedControllersTurn(ability.whileCondition) && hurtsActivePlayer(ability.effect)) harm = true;
      // "This Aura deals 2 damage to enchanted artifact's controller" (Gremlin
      // Infestation): that player is hurt, whenever it comes.
      if (
        (ability.effect?.kind === "damage" || ability.effect?.kind === "lose-life") &&
        isRefTo(ability.effect.who, "controllerOf", "attached")
      ) {
        harm = true;
      }
      // "The upkeep of enchanted creature's controller, that player draws a
      // card" (Super Intelligence): a gift to them.
      if (
        ability.trigger.on === "step-begins" &&
        ability.trigger.who === "attached" &&
        ability.effect?.kind === "draw" &&
        ability.effect.who === "active-player"
      ) {
        help = true;
      }
      if (!("who" in ability.trigger) || ability.trigger.who !== "attached") continue;
      // "Whenever enchanted creature deals damage to a creature, destroy
      // that creature" (Venomous Fangs), or tap or exile it: a weapon for it.
      if (
        (ability.effect?.kind === "destroy" || ability.effect?.kind === "tap" || ability.effect?.kind === "exile") &&
        ability.effect.target === "trigger-recipient"
      ) {
        help = true;
      }
      // The enchanted permanent's controller pays — Corrupted Roots' "whenever
      // enchanted land becomes tapped, its controller loses 2 life".
      if (ability.effect?.kind === "lose-life" && ability.effect.who === "trigger-controller") harm = true;
      // The enchanted creature changes hands — Fractured Loyalty's "whenever
      // enchanted creature becomes the target of a spell or ability, that
      // spell or ability's controller gains control of that creature": its
      // controller is the one who stands to lose it.
      if (
        ability.effect?.kind === "gain-control" &&
        (ability.effect.target === "attached" || ability.effect.target === "trigger-object")
      ) {
        harm = true;
      }
      const lean = attachedTriggerLean(ability.effect);
      if (lean === "help") help = true;
      else if (lean === "harm") harm = true;
      // Otherwise a reward for the enchanted creature connecting — Necromantic
      // Thirst's "whenever enchanted creature deals combat damage to a player,
      // you may return target creature card": an attacker's Aura.
      else if (ability.trigger.on === "deals-combat-damage-to-player") help = true;
      // And for any damage it deals an opponent — Curiosity's and Ophidian
      // Eye's "whenever enchanted creature deals damage to an opponent, you
      // may draw a card". The opponent is the Aura's controller's, so on an
      // opponent's creature it draws only when that creature hits someone
      // else: a bot with no creature of its own put both on its opponents'
      // (watched in a bot game, 2026-11-14).
      else if (ability.trigger.on === "deals-damage" && "to" in ability.trigger && ability.trigger.to === "opponent") help = true;
    }
  }
  // Still nothing: what its triggers give the enchanted permanent whatever
  // sets them off — Forced Adaptation's upkeep +1/+1 counter, Verdant
  // Haven's extra mana — and, failing that, an Aura that may enchant only
  // its caster's own permanent (Dying Wish, Murder Investigation).
  if (!harm && !help) {
    for (const ability of def.triggered ?? []) {
      const effect = ability.effect;
      if (effect?.kind === "add-counter" && effect.target === "attached" && effect.counter === "+1/+1") help = true;
      if (effect?.kind === "add-mana" && "who" in ability.trigger && ability.trigger.who === "attached") help = true;
    }
    const slot = def.targets[0];
    if (slot === "creature-you-control" || (typeof slot === "object" && "whose" in slot && slot.whose === "you")) help = true;
  }
  // Still nothing: what its activated abilities and other triggers do to "enchanted creature" —
  // Crown of Flames' "{R}: enchanted creature gets +1/+0", Sadistic Glee's
  // "whenever a creature dies, put a +1/+1 counter on enchanted creature".
  if (!harm && !help) {
    for (const ability of [...(def.activated ?? []), ...(def.triggered ?? [])]) {
      const lean = enchantedLean(ability.effect);
      if (lean === "help") help = true;
      else if (lean === "harm") harm = true;
    }
  }
  return harm === help ? "either" : harm ? "harm" : "help";
}

/** A trigger condition that holds only on the turn of whoever controls what
 * the source enchants: "the upkeep of enchanted creature's controller". */
function enchantedControllersTurn(condition: TriggeredAbility["whileCondition"]): boolean {
  if (condition === undefined || condition.kind !== "source") return false;
  const host = condition.filter.attachedTo;
  return typeof host === "object" && host !== null && "controlledBy" in host && host.controlledBy === "active-player";
}

/** Damage to, or life lost by, the active player — paid off or not. */
function hurtsActivePlayer(effect: EffectSpec | null): boolean {
  if (effect === null) return false;
  if (effect.kind === "unless") return hurtsActivePlayer(effect.otherwise);
  return (effect.kind === "damage" || effect.kind === "lose-life") && "who" in effect && effect.who === "active-player";
}

/** Which way an effect aimed at the Aura's `attached` permanent leans, or
 * null when it doesn't touch it (a pump or a +1/+1 counter helps, a shrink
 * or a -1/-1 counter harms). */
function enchantedLean(effect: EffectSpec | null): "help" | "harm" | null {
  if (effect === null) return null;
  if (effect.kind === "sequence") {
    // Taking the enchanted permanent is the point, whatever comes with it —
    // Frenzied Fugue's and Wellspring's "untap it" serve the thief.
    if (effect.effects.some((e) => e.kind === "gain-control" && e.target === "attached")) return "harm";
    const leans = effect.effects.map(enchantedLean).filter((l) => l !== null);
    return leans.length > 0 && leans.every((l) => l === leans[0]) ? leans[0] : null;
  }
  if (!("target" in effect) || effect.target !== "attached") return null;
  switch (effect.kind) {
    case "modify-pt": {
      const sum = (typeof effect.power === "number" ? effect.power : 0) + (typeof effect.toughness === "number" ? effect.toughness : 0);
      return sum > 0 ? "help" : sum < 0 ? "harm" : null;
    }
    case "add-counter":
      return effect.counter === "+1/+1" ? "help" : effect.counter === "-1/-1" ? "harm" : null;
    case "destroy":
      return "harm";
    // Narcolepsy's upkeep "tap enchanted creature"; an Aura that can do both
    // (Second Wind) stays the board's call.
    case "tap":
      return "harm";
    case "untap":
      return "help";
    // Strands of Undeath's "{B}: regenerate enchanted creature".
    case "regenerate":
      return "help";
    default:
      return null;
  }
}

/** Which way an Aura's `who: "attached"` trigger leans on the enchanted
 * creature (its trigger object), or null when it doesn't touch it. */
function attachedTriggerLean(effect: EffectSpec | null): "help" | "harm" | null {
  if (effect === null) return null;
  if (effect.kind === "sequence") {
    const leans = effect.effects.map(attachedTriggerLean).filter((l) => l !== null);
    return leans.length > 0 && leans.every((l) => l === leans[0]) ? leans[0] : null;
  }
  // Its controller pays, inside a sequence too — Death Watch's "its
  // controller loses life equal to its power, and you gain life …".
  if (effect.kind === "lose-life" && (effect as { who?: unknown }).who === "trigger-controller") return "harm";
  if (!("target" in effect) || effect.target !== "trigger-object") return null;
  switch (effect.kind) {
    case "modify-pt": {
      const sum = (typeof effect.power === "number" ? effect.power : 0) + (typeof effect.toughness === "number" ? effect.toughness : 0);
      return sum > 0 ? "help" : sum < 0 ? "harm" : null;
    }
    case "grant-keyword":
      return effect.keyword === "defender" ? "harm" : "help";
    case "grant-protection":
      return "help";
    // The Ordeals' "whenever enchanted creature attacks, put a +1/+1 counter
    // on it".
    case "add-counter":
      return effect.counter === "+1/+1" ? "help" : effect.counter === "-1/-1" ? "harm" : null;
    case "put-onto-battlefield":
      return "help";
    case "destroy":
    case "tap":
      return "harm";
    default:
      return null;
  }
}

/** Memos for one bias (or none): every definition reads the same under it,
 * and the biases are a fixed table, so there are only ever a handful. */
interface Memos {
  readonly cast: WeakMap<CardDefinition, readonly Polarity[]>;
  readonly ability: WeakMap<object, readonly Polarity[]>;
  readonly mode: WeakMap<object, readonly Polarity[]>;
}

const UNBIASED: PolarityBias = {};
const memosByBias = new WeakMap<PolarityBias, Memos>();

function memosFor(bias: PolarityBias = UNBIASED): Memos {
  let memos = memosByBias.get(bias);
  if (memos === undefined) {
    memos = { cast: new WeakMap(), ability: new WeakMap(), mode: new WeakMap() };
    memosByBias.set(bias, memos);
  }
  return memos;
}

/** The polarity of each target slot of casting `def` — an Aura's slot 0
 * from its statics, the rest from its effect. */
export function castPolarities(def: CardDefinition, bias?: PolarityBias): readonly Polarity[] {
  const memo = memosFor(bias).cast;
  let found = memo.get(def);
  if (found === undefined) {
    const slots = slotPolarities(def.effect, def.targets.length, bias, def.targets);
    found = (def.subtypes ?? []).includes("Aura") && slots.length > 0
      ? [auraPolarity(def), ...slots.slice(1)]
      : slots;
    memo.set(def, found);
  }
  return found;
}

/** A slot nothing touches whose spec is only a gate on which opponent may
 * be chosen — the Keepers' "target opponent who has more life than you do"
 * — reads as aimed at that opponent: the card picked the side. */
function gatedOpponents(specs: readonly TargetSpec[], polarities: readonly Polarity[]): readonly Polarity[] {
  return polarities.map((p, i) => {
    const spec = specs[i];
    return p === "either" && typeof spec === "object" && spec.kind === "opponent-compared" ? "harm" : p;
  });
}

/** The polarity of each target slot of an activated or triggered ability. */
export function abilityPolarities(
  ability: Pick<ActivatedAbility | TriggeredAbility, "targets" | "effect">,
  bias?: PolarityBias,
): readonly Polarity[] {
  const memo = memosFor(bias).ability;
  let found = memo.get(ability);
  if (found === undefined) {
    found = gatedOpponents(ability.targets, slotPolarities(ability.effect, ability.targets.length, bias, ability.targets));
    memo.set(ability, found);
  }
  return found;
}

type CastOffer = Extract<LegalAction, { kind: "cast-spell" }>;
type ActivateOffer = Extract<LegalAction, { kind: "activate-ability" }>;

/**
 * The polarity of each target slot of a cast or activation `legalActions`
 * offered, or `null` when there's no telling: a targeted modal spell (its
 * slots depend on the modes picked), an ability that isn't printed on the card
 * (granted — the grant isn't in the definition), a card the registry doesn't
 * know.
 */
export function offerPolarities(
  registry: CardRegistry,
  offer: CastOffer | ActivateOffer,
  bias?: PolarityBias,
): readonly Polarity[] | null {
  if (!registry.has(offer.cardName)) return null;
  const def = registry.get(offer.cardName);
  if (offer.kind === "activate-ability") {
    const ability = def.activated[offer.abilityIndex];
    if (ability === undefined) return null;
    // A Licid's ability makes it the Aura on its target: that slot leans as
    // the Aura's "enchanted creature" abilities do.
    if (ability.licid === true) return [auraPolarity(licidDefinition(def))];
    // A modal ability's slots are its chosen modes' targets, in listed order
    // (rule 700.2b), as an announced trigger's are.
    const modal = ability.effect?.kind === "modal" ? ability.effect : null;
    if (modal !== null && modal.announced === true && offer.modes !== undefined) {
      return offer.modes.flatMap((index) => {
        const mode = modal.modes[index];
        return mode === undefined ? [] : [...slotPolarities(mode.effect, mode.targets?.length ?? 0, bias, mode.targets)];
      });
    }
    return abilityPolarities(ability, bias);
  }
  if (offer.castModal !== undefined) return null;
  // Cast bestowed, it's an Aura with enchant creature (rule 702.103b): its
  // one slot's polarity is its "enchanted creature" statics'.
  if (offer.overload === true && def.overload?.keyword === "bestow") return castPolarities(bestowedDefinition(def), bias);
  const cast = definitionCast(registry, offer.cardName, offer.face);
  if (cast === undefined) return null;
  // By its plain text, but for a cast that has another or more than one: an
  // awaken cast's last slot is a land of ours, a kicked Goblin Barrage's a player.
  const plain = offer.overload !== true && offer.kicked !== true && offer.splice === undefined && !cast.fuse;
  const texts = plain ? [] : offerTexts(registry, offer);
  if (texts.length === 0) return castPolarities(cast, bias);
  return texts.flatMap(({ effect, targets }) => slotPolarities(effect, targets.length, bias, targets));
}

/**
 * For a targeted modal spell `legalActions` offered (`castModal` — "choose one
 * or more —", each mode with targets of its own): the polarity of each target
 * slot of each mode, in the offer's mode order. `null` when the definition
 * can't be matched to the offer.
 */
export function modalPolarities(
  registry: CardRegistry,
  offer: CastOffer,
  bias?: PolarityBias,
): readonly (readonly Polarity[])[] | null {
  if (offer.castModal === undefined || !registry.has(offer.cardName)) return null;
  let def = registry.get(offer.cardName);
  const face = offer.face !== undefined ? def.faces?.[offer.face] : undefined;
  if (face !== undefined && face !== def.name) {
    if (!registry.has(face)) return null;
    def = registry.get(face);
  }
  const modes = def.castModal?.modes;
  if (modes === undefined || modes.length !== offer.castModal.modes.length) return null;
  const memo = memosFor(bias).mode;
  return modes.map((mode) => {
    let found = memo.get(mode);
    if (found === undefined) {
      found = slotPolarities(mode.effect, mode.targets?.length ?? 0, bias, mode.targets);
      memo.set(mode, found);
    }
    return found;
  });
}

/**
 * The polarity of each slot a pending `choose-targets` decision asks about,
 * in answer order — a triggered ability's (or its reflexive trigger's, or a
 * Saga chapter's), or a spell being cast for free. Slots filled automatically
 * (a saboteur's victim) come first and aren't asked, so they're dropped.
 */
export function pendingTargetPolarities(
  state: GameState,
  registry: CardRegistry,
  bias?: PolarityBias,
): readonly Polarity[] | null {
  const pending = state.pendingTargetedTrigger;
  if (pending === null) return null;
  let all: readonly Polarity[] | null = null;
  if (pending.reflexive !== undefined) {
    all = slotPolarities(pending.reflexive.effect, pending.reflexive.targets.length, bias, pending.reflexive.targets);
  } else if (pending.grantedAbility === undefined && registry.has(pending.cardName)) {
    const def = registry.get(pending.cardName);
    if (pending.abilityKind === "chapter") {
      const chapter = def.chapters?.[pending.abilityIndex];
      all = chapter === undefined ? null : slotPolarities(chapter.effect, chapter.targets.length, bias, chapter.targets);
    } else {
      const ability = def.triggered[pending.abilityIndex];
      const modal = ability?.effect?.kind === "modal" ? ability.effect : null;
      if (modal !== null && modal.announced === true && pending.modes !== undefined) {
        // An announced modal ability's slots are its chosen modes' targets,
        // in the order the modes are listed (rules 603.3c, 700.2b).
        all = pending.modes.flatMap((index) => {
          const mode = modal.modes[index];
          return mode === undefined ? [] : [...slotPolarities(mode.effect, mode.targets?.length ?? 0, bias, mode.targets)];
        });
      } else if (ability !== undefined) {
        all = abilityPolarities(ability, bias);
      }
    }
  }
  if (all === null) return null;
  const asked: Polarity[] = [];
  pending.slots.forEach((slot, index) => {
    if ("spec" in slot) asked.push(all[index] ?? "either");
  });
  return asked;
}

/** Whose side a target spec already restricts it to, if any. When it does,
 * the card chose the side and a bot shouldn't second-guess it — "target
 * creature you control" with a harmful effect is a cost, not a mistake. */
export type SpecSide = "you" | "opponent" | "any";

export function specSide(spec: TargetSpec): SpecSide {
  if (typeof spec === "object") {
    switch (spec.kind) {
      case "optional":
      case "other":
      case "any-number":
        return specSide(spec.of);
      case "one-of": {
        // Parts on one side are that side's; a mix could be either's.
        const sides = new Set(spec.of.map(specSide));
        return sides.size === 1 ? spec.of.map(specSide)[0] : "any";
      }
      case "permanent":
        // A seat-bound slot (Dismantling Wave): seat 0 is you, the rest
        // opponents.
        if (typeof spec.whose === "object") return spec.whose.seat === 0 ? "you" : "opponent";
        return spec.whose === "you"
          ? "you"
          : spec.whose === "opponent" || spec.whose === "trigger-player" || spec.whose === "defending-player"
            ? "opponent"
            : "any";
      case "spell":
        return spec.whose === "you" ? "you" : spec.whose === "opponent" ? "opponent" : "any";
      case "ability":
        return spec.whose === "you" ? "you" : spec.whose === "opponent" ? "opponent" : "any";
      case "opponent-compared":
        return "opponent";
      case "spell-or-permanent":
        return spec.whose === "you" ? "you" : spec.whose === "opponent" ? "opponent" : "any";
      case "card-in-exile":
        return spec.whose === "you"
          ? "you"
          : spec.whose === "opponent" || spec.whose === "trigger-player"
            ? "opponent"
            : "any";
      case "card-in-graveyard":
        if (typeof spec.whose === "object") return spec.whose.seat === 0 ? "you" : "opponent";
        return spec.whose === "you"
          ? "you"
          : spec.whose === "opponent" || spec.whose === "defending-player" || spec.whose === "trigger-player"
            ? "opponent"
            : "any";
    }
  }
  switch (spec) {
    case "creature-you-control":
    case "land-you-control":
    case "instant-or-sorcery-in-your-graveyard":
      return "you";
    case "creature-an-opponent-controls":
    case "opponent":
    case "opponent-whose-turn-it-is":
    case "opponent-or-planeswalker":
    case "artifact-an-opponent-controls":
    case "creature-or-enchantment-an-opponent-controls":
    case "nonland-permanent-an-opponent-controls":
    case "creature-attacking-you":
    case "creature-defending-player-controls":
    case "artifact-enchantment-or-nonbasic-land-an-opponent-controls":
      return "opponent";
    default:
      return "any";
  }
}

/** Whose side a target is on, from `me`'s seat: a permanent or spell by its
 * controller, a card anywhere else by its owner. */
export function sideOf(state: GameState, ref: TargetRef, me: PlayerId): "own" | "opponent" | null {
  if (ref.kind === "player") return ref.player === me ? "own" : "opponent";
  const object = state.objects[ref.object];
  if (object === undefined) return null;
  const whose =
    object.zone === "battlefield" || object.zone === "stack" ? object.controller : object.owner;
  return whose === me ? "own" : "opponent";
}

function printedManaValue(registry: CardRegistry, name: string): number {
  if (!registry.has(name)) return 0;
  const cost = registry.get(name).manaCost;
  return cost === null ? 0 : manaValue(parseManaCost(cost));
}

/**
 * A cheap, static sense of how much a target is worth having — or of taking
 * away. Not the evaluation: it only has to order a handful of options so the
 * obvious one comes first. A creature by its stats (the commander counting
 * extra, as the one card always coming back), a planeswalker by its loyalty,
 * a land barely, anything else by its mana value.
 *
 * A player is worth more the closer they are to losing — the one a burn
 * spell should finish — on a scale that puts a healthy opponent's face below
 * a real creature and a dying one's above it.
 */
export function targetValue(state: GameState, registry: CardRegistry, ref: TargetRef): number {
  if (ref.kind === "player") {
    const life = state.players[ref.player]?.life ?? 0;
    return 3 + Math.max(0, 40 - life) / 4;
  }
  const object = state.objects[ref.object];
  if (object === undefined) return 0;
  const printed = printedManaValue(registry, printedCardName(object));
  if (object.zone !== "battlefield") return printed;
  const c = computeCharacteristics(state, registry, ref.object);
  if (c.types.includes("creature")) {
    return 1.5 * c.power + c.toughness + 0.5 * printed + c.keywords.size + (object.isCommander ? 5 : 0);
  }
  if (c.types.includes("planeswalker")) return 2 * (object.counters.loyalty ?? 0) + printed;
  if (c.types.includes("land")) return 0.5;
  // A mana rock by the mana it makes, two a mana: Sol Ring is 4, over a
  // vanilla 1/1's 3. By its mana value alone it was 1, and Braids, Cabal
  // Minion's upkeep sacrifice took it over Eager Cadet, as annihilator and
  // Deadly Dispute's cost did (probes, 2026-12-11).
  const def = registry.has(rulesTextName(object)) ? registry.get(rulesTextName(object)) : undefined;
  return Math.max(1, printed, def === undefined ? 0 : 2 * manaPerTurn(def));
}

/** Mana one activation of an `add-mana` effect makes: Sol Ring's `{C}` twice
 * is 2, a Signet's `{W}{U}` is 2. A live amount (Gaea's Cradle) counts 1 —
 * enough to say it makes mana without guessing how much. */
export function manaMade(effect: EffectSpec | null | undefined): number {
  if (effect === null || effect === undefined) return 0;
  if (effect.kind === "sequence") return effect.effects.reduce((sum, e) => sum + manaMade(e), 0);
  if (effect.kind !== "add-mana") return 0;
  const units = typeof effect.amount === "number" ? effect.amount : 1;
  const mana = effect.mana;
  return units * (typeof mana === "object" && "all" in mana ? mana.all.length : 1);
}

const manaMemo = new WeakMap<CardDefinition, number>();

/**
 * The mana a permanent adds each turn, net of what the ability costs: Sol
 * Ring 2, a Signet 1 (two for `{1}`), a dork 1. Its best `{T}` mana ability,
 * since it taps once a turn; a sacrifice (a Treasure) is one mana once, not a
 * mana source. The bots' `nonlandMana` (`bot/features.ts`) and
 * {@link targetValue} read it.
 */
export function manaPerTurn(def: CardDefinition): number {
  let found = manaMemo.get(def);
  if (found === undefined) {
    found = 0;
    for (const ability of def.activated) {
      if (!ability.cost.tap || ability.cost.sacrifice !== undefined || !isManaAbility(ability)) continue;
      const cost = ability.cost.mana === null ? 0 : manaValue(parseManaCost(ability.cost.mana));
      found = Math.max(found, manaMade(ability.effect) - cost);
    }
    found += turnTriggerMana(def);
    manaMemo.set(def, found);
  }
  return found;
}

const turnManaMemo = new WeakMap<CardDefinition, number>();

/**
 * The mana a permanent's triggers add for its controller on each of their
 * own turns, where they can spend it: at the beginning of a main phase, or
 * at any step when it lasts the turn (Sakura-Tribe Springcaller's upkeep
 * {G}). Karolina Dean, Runaway's {W}{U}{B}{R}{G} each first main phase is 5.
 * Part of {@link manaPerTurn}; alone, what makes such a permanent an engine
 * (`engineScore`): it pays out again every turn it lives, tapped or not.
 *
 * Not mana every player gets (Eladamri's Vineyard), nor a "you may" with a
 * cost. A restriction on what it pays for isn't read, as a tap ability's
 * isn't. Read as no mana at all, Karolina was a 3/3 flier to an opponent's
 * removal, which went at the 2/4 beside her: 41 points worse two rounds on,
 * by the judge (the kept decks of ZHTSY, seed 2, turn 42; 2026-12-19).
 */
export function turnTriggerMana(def: CardDefinition): number {
  let found = turnManaMemo.get(def);
  if (found === undefined) {
    found = 0;
    for (const ability of def.triggered) {
      const trigger = ability.trigger as { readonly on: string; readonly step?: string; readonly who?: string };
      if (trigger.on !== "step-begins" || trigger.who !== "you") continue;
      const effect = ability.effect;
      if (effect === null || effect === undefined || effect.kind !== "add-mana" || effect.who !== undefined) continue;
      const inMain = trigger.step === "precombat-main" || trigger.step === "postcombat-main";
      if (!inMain && effect.persists !== true) continue;
      found += manaMade(effect);
    }
    turnManaMemo.set(def, found);
  }
  return found;
}

/**
 * Whether an Aura's whole gift to what it enchants is an ability with {T} in
 * its cost (Karametra's Favor, Multani's Harmony; Utopia Vow, which also
 * stops it attacking): a creature can tap once a turn, so the ability costs
 * that creature's attack and block every time it's used. Not an Aura that
 * pumps as well, or grants an ability that doesn't tap.
 */
export function grantsOnlyTapAbility(def: CardDefinition): boolean {
  if (!def.subtypes.includes("Aura")) return false;
  const attached = (def.static ?? []).filter((s) => s.affects?.scope === "attached");
  if (!attached.some((s) => (s.grantsActivated?.length ?? 0) > 0)) return false;
  return attached.every((s) => {
    const keys = Object.keys(s).filter((k) => k !== "affects" && k !== "text");
    if (keys.every((k) => k === "restrictions")) return true;
    return keys.every((k) => k === "grantsActivated") && (s.grantsActivated ?? []).every((a) => a.cost.tap === true);
  });
}

/** Whether the spell `card` is cast as such an Aura (its printed name, as a
 * card in hand or on the stack has it). */
export function tapGrantAura(state: GameState, registry: CardRegistry, card: ObjectId): boolean {
  const object = state.objects[card];
  if (object === undefined) return false;
  const name = printedCardName(object);
  return registry.has(name) && grantsOnlyTapAbility(registry.get(name));
}

/**
 * How a slot for {@link grantsOnlyTapAbility}'s Aura prices our own
 * creatures: least worth first, since the tap gives up what `value` measures
 * (a live game, 2026-11-29, room CHH2A: Karametra's Favor on a 10/10 Eldrazi
 * beside two 1/1 Soldiers, then the Eldrazi tapped for mana in place of an
 * attack). One that can't use a {T} ability until its controller's next turn
 * (rule 302.6, `summoningSick`) or already has one of its own (a second
 * would share the one tap) comes after the rest.
 */
export function tapGrantValue(
  value: (state: GameState, registry: CardRegistry, ref: TargetRef) => number = targetValue,
): (state: GameState, registry: CardRegistry, ref: TargetRef) => number {
  return (state, registry, ref) => {
    if (ref.kind !== "object") return value(state, registry, ref);
    const object = state.objects[ref.object];
    if (object === undefined) return 0;
    const def = registry.has(rulesTextName(object)) ? registry.get(rulesTextName(object)) : undefined;
    const ownTap = def?.activated?.some((a) => a.cost.tap === true) === true;
    return -value(state, registry, ref) - (object.summoningSick ? 1000 : 0) - (ownTap ? 500 : 0);
  };
}

/**
 * `options` best-first for a slot of this polarity, from `me`'s seat: the
 * right side first, most valuable first; then the wrong side, least valuable
 * first (the least bad, when only the wrong side is legal). `take` ranks
 * everything by value, whoever's it is; `either` leaves the offer's order
 * alone. Ties keep the offer's order, so a replay is exact. `value` is how
 * an option is priced — {@link targetValue}, or a caller's richer sense of it
 * (v2 adds how much of an engine a permanent is, `bot/features.ts`).
 */
export function rankTargets(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  options: readonly TargetRef[],
  polarity: Polarity,
  value: (state: GameState, registry: CardRegistry, ref: TargetRef) => number = targetValue,
  damage?: number,
  /** Given where these are the targets of a spell or ability, and not only a
   * choice among permanents: the mana left to pay an opponent's ward with
   * (rule 702.21a). One that can't be paid counters what is aimed there, so
   * its permanent comes after the rest; another costs what it asks
   * (`ward-price.ts`). */
  openForWards?: () => number,
): TargetRef[] {
  if (polarity === "either" || options.length < 2) return [...options];
  const wardOf = (ref: TargetRef): number =>
    openForWards === undefined || polarity === "help" || ref.kind !== "object"
      ? 0
      : wardPrice(state, registry, me, ref.object, openForWards, (object) => value(state, registry, { kind: "object", object }));
  const want = polarity === "harm" ? "opponent" : "own";
  // Damage that doesn't kill is gone at cleanup (rule 514.2): among the
  // targets a harmful slot's damage is aimed at, what it kills, and players,
  // come before what it only scratches (capture NZP7Q t26: Explosion for 3 at
  // a 6/6 with a 3-loyalty Kiora beside it). The rest stay, just later.
  // Damage already on its way to a permanent (`damageOnStack`) adds to this:
  // a second Terror of the Peaks trigger finishes what the first started, and
  // a permanent already dead to what's coming is a waste (the user,
  // 2026-10-07).
  let pending: ReadonlyMap<ObjectId, number> | undefined;
  const pendingAt = (ref: TargetRef): number =>
    ref.kind === "object" ? ((pending ??= damageOnStack(state, registry)).get(ref.object) ?? 0) : 0;
  // The same at a player (`damageOnStackAtPlayers`): damage that makes up
  // their life with what's already aimed at them ends them, and a player
  // already dead to what's coming takes no more.
  let pendingPlayers: ReadonlyMap<PlayerId, number> | undefined;
  const comingAt = (player: PlayerId): number =>
    state.zones.shared.stack.length === 0
      ? 0
      : ((pendingPlayers ??= damageOnStackAtPlayers(state, registry)).get(player) ?? 0);
  const mortal = (player: PlayerId): boolean =>
    player !== me && !playerCantLoseLife(state, registry, player) && !playerCantLoseGame(state, registry, player);
  // Dead to what's on the stack already: nothing more at them does anything,
  // nor at a permanent of theirs, which leaves with them (rule 800.4a). A
  // Dragon Tempest trigger behind the ones that ended a player went at that
  // player's commander (`bot:diff`, 2026-11-16).
  const ended = (player: PlayerId | undefined): boolean =>
    player !== undefined && mortal(player) && comingAt(player) >= (state.players[player]?.life ?? Infinity);
  const lands = (ref: TargetRef): boolean => {
    if (damage === undefined || polarity !== "harm") return true;
    if (ref.kind === "player") return !ended(ref.player);
    if (ended(state.objects[ref.object]?.controller)) return false;
    const already = pendingAt(ref);
    if (already > 0 && ref.kind === "object" && damageLands(state, registry, ref, already)) return false;
    return damageLands(state, registry, ref, damage + already);
  };
  // Damage an opponent's life total meets ends them (rule 704.5a), and their
  // whole board leaves with them (rule 800.4a): no creature of theirs, nor
  // anyone else's, is worth more (a live misplay, 2026-10-14: Terror of the
  // Peaks' 7 at the Avenger of Zendikar of a player on 4).
  const lethal = (ref: TargetRef): boolean => {
    if (damage === undefined || polarity !== "harm" || ref.kind !== "player" || !mortal(ref.player)) return false;
    const life = state.players[ref.player]?.life ?? Infinity;
    // With what's already on the stack at them; not once that alone is enough.
    const coming = comingAt(ref.player);
    return coming < life && life <= damage + coming;
  };
  // And a permanent the stack already takes (`leavingByOurStack`) is no
  // target for more harm while another is.
  const leaving =
    polarity === "harm" && state.zones.shared.stack.length > 0
      ? leavingByOurStack(state, registry, me, (pending ??= damageOnStack(state, registry)))
      : null;
  const scored = options.map((ref, index) => ({
    ref,
    index,
    ward: wardOf(ref),
    stays: leaving === null || ref.kind !== "object" || !leaving.has(ref.object),
    // A permanent we only have for now (`onLoan`) is its owner's again by
    // their turn: right for a harmful slot as well as a helpful one. With a
    // borrowed Slicer about to deal its last 3, Clan Defiance went at
    // another player's commander (a kept live game, 2026-11-22).
    // And one of ours another player only has for now (`lentOut`) is ours
    // to help: ranked as the holder's, the most valuable of the wrong side,
    // it came last (kept games CMZMH-1 and YPHL5-1, 2026-11-27: Welding Jar
    // out while the Slicer lent for the turn was destroyed).
    right:
      polarity === "take" ||
      sideOf(state, ref, me) === want ||
      (polarity === "harm" && ref.kind === "object" && state.objects[ref.object] !== undefined && onLoan(registry, state.objects[ref.object], me)) ||
      (polarity === "help" && ref.kind === "object" && state.objects[ref.object] !== undefined && lentOut(registry, state.objects[ref.object], me)),
    lethal: lethal(ref),
    lands: lands(ref),
    value: value(state, registry, ref),
  }));
  scored.sort((a, b) => {
    if (a.right !== b.right) return a.right ? -1 : 1;
    if (a.lethal !== b.lethal) return a.lethal ? -1 : 1;
    if (a.right && a.stays !== b.stays) return a.stays ? -1 : 1;
    const countered = a.ward === Infinity;
    if (countered !== (b.ward === Infinity)) return countered ? 1 : -1;
    if (a.right && a.lands !== b.lands) return a.lands ? -1 : 1;
    const byValue = a.right ? (countered ? b.value - a.value : b.value - b.ward - (a.value - a.ward)) : a.value - b.value;
    return byValue !== 0 ? byValue : a.index - b.index;
  });
  return scored.map((s) => s.ref);
}

/** Whether `amount` damage to `ref` does something that lasts: a player
 * (life lost stays lost), or a permanent it destroys — a creature whose
 * lethal damage it meets (`lethalDamageLeft`: toughness, or power under
 * Zilortha, less damage already marked), not indestructible; a
 * planeswalker's loyalty or a battle's defence it removes. */
export function damageLands(state: GameState, registry: CardRegistry, ref: TargetRef, amount: number): boolean {
  if (ref.kind === "player") return true;
  const object = state.objects[ref.object];
  if (object === undefined || object.zone !== "battlefield") return true;
  const c = computeCharacteristics(state, registry, ref.object);
  if (c.types.includes("planeswalker") && (object.counters.loyalty ?? 0) <= amount) return true;
  if (c.types.includes("battle") && (object.counters.defense ?? 0) <= amount) return true;
  return (
    c.types.includes("creature") &&
    !c.keywords.has("indestructible") &&
    lethalDamageLeft(c, object.damageMarked ?? 0) <= amount
  );
}

/** The texts of an offered cast (`cast-text.ts`) or activation, each with where
 * its first target slot is among the offer's. None of a targeted modal
 * spell's, whose slots turn on the modes chosen. */
function offerParts(
  registry: CardRegistry,
  offer: CastOffer | ActivateOffer,
): readonly { readonly effect: EffectSpec; readonly at: number }[] {
  if (offer.kind === "activate-ability") {
    const effect = registry.has(offer.cardName) ? registry.get(offer.cardName).activated[offer.abilityIndex]?.effect : null;
    return effect === null || effect === undefined ? [] : [{ effect, at: 0 }];
  }
  if (offer.castModal !== undefined) return [];
  let at = 0;
  return offerTexts(registry, offer).map(({ effect, targets }) => {
    const part = { effect, at };
    at += targets.length;
    return part;
  });
}

/**
 * The damage each target slot of an offered cast or activation is dealt —
 * a `damage` effect aimed at that slot, at a fixed amount or X at the most
 * the offer can pay — or `undefined` where there's no telling (a live
 * amount, divided damage, no damage at all). Read as `offerPolarities` reads
 * it; an "if … instead" in it as `you` stand on `state` now.
 */
export function offerDamage(
  registry: CardRegistry,
  offer: CastOffer | ActivateOffer,
  state: GameState,
  you: PlayerId,
): readonly (number | undefined)[] {
  const source = state.objects[offer.kind === "activate-ability" ? offer.source : offer.card];
  const context = { x: offer.xCost?.maxX, asked: askedOf(state, registry, source, you) };
  const out: (number | undefined)[] = [];
  for (const { effect, at } of offerParts(registry, offer)) {
    slotDamage(effect, context).forEach((amount, slot) => {
      out[at + slot] = amount;
    });
  }
  return out;
}

/** The most damage `effect` deals to one of its targets, where it can be
 * told from the definition alone (a fixed amount), or `undefined`. */
export function effectTargetDamage(effect: EffectSpec | null | undefined): number | undefined {
  const amounts = slotDamage(effect, {}, "most").filter((d): d is number => d !== undefined);
  return amounts.length === 0 ? undefined : Math.max(...amounts);
}

/**
 * The target slots of an offered cast or activation that a `tap` effect is
 * aimed at ("tap target permanent", "doesn't untap during its controller's
 * next untap step"). Read as {@link offerDamage} reads the definition.
 */
export function offerTapSlots(registry: CardRegistry, offer: CastOffer | ActivateOffer): ReadonlySet<number> {
  return new Set(slotsNamed(registry, offer, "tap", "target").keys());
}

/** The target slots of `offer` that an effect of `kind` in it names as its
 * `field`, wherever it stands, each with that effect. */
function slotsNamed(
  registry: CardRegistry,
  offer: CastOffer | ActivateOffer,
  kind: Kind,
  field: string,
): ReadonlyMap<number, Readonly<Record<string, unknown>>> {
  const slots = new Map<number, Readonly<Record<string, unknown>>>();
  const walk = (node: unknown, at: number): void => {
    if (node === null || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, at);
      return;
    }
    const record = node as Readonly<Record<string, unknown>>;
    if (record.kind === kind && typeof record[field] === "number") slots.set(at + record[field], record);
    for (const value of Object.values(node)) walk(value, at);
  };
  for (const { effect, at } of offerParts(registry, offer)) walk(effect, at);
  return slots;
}

/**
 * How a slot a `tap` effect is aimed at ({@link offerTapSlots}) prices a
 * permanent: one that never taps — a planeswalker, or an artifact or
 * enchantment with no {T} ability — loses nothing to being tapped or kept
 * tapped, so it is the least worth of all. Ajani Vengeant's +1 with no
 * opponent's permanent to aim at froze its own land, and the four-drop in
 * hand missed a turn, where Ajani himself was a target (a probe,
 * 2026-12-11).
 */
export function tapSlotValue(
  value: (state: GameState, registry: CardRegistry, ref: TargetRef) => number = targetValue,
): (state: GameState, registry: CardRegistry, ref: TargetRef) => number {
  return (state, registry, ref) => {
    if (ref.kind !== "object") return value(state, registry, ref);
    const object = state.objects[ref.object];
    if (object === undefined || object.zone !== "battlefield") return value(state, registry, ref);
    const c = computeCharacteristics(state, registry, ref.object);
    if (c.types.includes("creature") || c.types.includes("land")) return value(state, registry, ref);
    const def = registry.has(rulesTextName(object)) ? registry.get(rulesTextName(object)) : undefined;
    const taps = def?.activated?.some((a) => a.cost.tap === true) === true;
    return taps ? value(state, registry, ref) : -1000;
  };
}

/**
 * The target slots a cast's effect makes a token copy of (`create-token-copy`'s
 * `of`), with what each copy is "except …": a copy of a legend of ours may meet
 * the legend rule (`bot/copy-targets.ts`'s `legendWouldGo`), and one of the two
 * goes at once. A modal spell's slots aren't read.
 */
export function offerCopySlots(registry: CardRegistry, offer: CastOffer): ReadonlyMap<number, CopyExceptions<unknown> | undefined> {
  const copies = slotsNamed(registry, offer, "create-token-copy", "of");
  return new Map([...copies].map(([slot, effect]) => [slot, effect.exceptions as CopyExceptions<unknown> | undefined]));
}

/** The pairs of an effect's parts of which only one happens: "if … ,
 * otherwise …", a coin's two sides, a guess right or wrong, "if you did … if
 * you didn't". */
const ONE_OF_TWO = [
  ["then", "else"],
  ["then", "otherwise"],
  ["won", "lost"],
  ["heads", "tails"],
  ["ifRight", "ifWrong"],
  ["ifDid", "ifDidnt"],
] as const;
const NO_ALTERNATIVES: { readonly groups: readonly (readonly unknown[])[]; readonly keys: ReadonlySet<string> } = { groups: [], keys: new Set() };

/**
 * The parts of the effect `node` of which only one happens, in groups (a pair
 * of {@link ONE_OF_TWO}, the rows of a die roll's table, the modes of a
 * "choose one"), and the keys they are under. What adds an effect up takes one
 * of each: walked like any other part, Galvanic Blast's 4 or 2 damage was 6,
 * and Mysteries of the Deep's 3 or 2 cards were 5 (2026-12-23).
 */
export function alternativesIn(node: Readonly<Record<string, unknown>>): typeof NO_ALTERNATIVES {
  const found: { readonly parts: readonly unknown[]; readonly keys: readonly string[] }[] = [];
  for (const pair of ONE_OF_TWO) {
    if (node[pair[0]] !== undefined && node[pair[1]] !== undefined) found.push({ parts: [node[pair[0]], node[pair[1]]], keys: pair });
  }
  if (Array.isArray(node.table)) found.push({ parts: node.table, keys: ["table"] });
  if (Array.isArray(node.modes) && node.maxModes === 1) found.push({ parts: node.modes, keys: ["modes"] });
  if (found.length === 0) return NO_ALTERNATIVES;
  return { groups: found.map(({ parts }) => parts), keys: new Set(found.flatMap(({ keys }) => keys)) };
}

/** What a damage amount reads that can be told without resolving it. */
interface DamageContext {
  readonly x?: number;
  /** A trigger's snapshotted quantity (`{ triggerValue: true }`). */
  readonly triggerValue?: number;
  /** For a `countOf` amount: the board, and whose "you" it counts from. */
  readonly board?: { readonly state: GameState; readonly registry: CardRegistry; readonly you: PlayerId };
  /** For an "if … instead": the board to ask, and the spell or permanent the
   * condition is of ({@link askedOf}), with what set a trigger off. */
  readonly asked?: {
    readonly state: GameState;
    readonly registry: CardRegistry;
    readonly source: GameObject;
    readonly triggerObject?: ObjectId;
  };
}

/** `source`'s conditions asked on `state` as `you` control it: a card in
 * another player's graveyard we may cast asks about our board. */
function askedOf(
  state: GameState,
  registry: CardRegistry,
  source: GameObject | undefined,
  you: PlayerId,
  triggerObject?: ObjectId,
): DamageContext["asked"] {
  if (source === undefined) return undefined;
  return { state, registry, source: source.controller === you ? source : { ...source, controller: you }, triggerObject };
}

/** A damage amount, where it can be told: a fixed number, X, a trigger's
 * snapshotted value, the power of what set the trigger off (Terror of the
 * Peaks: the entering creature's, as it is now) or of the source itself, the
 * mana value of the spell that set it off, the counters on the source, a count
 * of permanents (Scourge of Valkas: the Dragons you control, each token of a
 * stack one, counted now; all are read again as it resolves) or of cards in
 * graveyards, devotion, or a sum, a product or a difference of these
 * (Stonesplitter Bolt's "twice X" once bargained). Not a count that turns on
 * what it is aimed at (Anathemancer's "nonbasic lands that player controls").
 *
 * Unread, a trigger is aimed with no idea what it kills: Thor, God of
 * Thunder's three, "equal to that spell's mana value", went at a 2/10, and
 * nobody asked whether his triggers between them finish a player
 * (`bot/finishing.ts`; kept game CHU9L-1 turn 32, 2026-12-28). So was the aimed
 * damage of 93 cards of the pool. */
function knownAmount(amount: unknown, ctx: DamageContext): number | undefined {
  if (typeof amount === "number") return amount;
  if (amount === "x") return ctx.x;
  if (amount === null || typeof amount !== "object") return undefined;
  const live = amount as {
    readonly triggerValue?: unknown;
    readonly powerOf?: unknown;
    readonly manaValueOf?: unknown;
    readonly countersOn?: unknown;
    readonly counter?: string;
    readonly sum?: readonly unknown[];
    readonly product?: readonly unknown[];
    readonly difference?: readonly unknown[];
    readonly countOf?: CardFilter;
    readonly countInGraveyard?: CardFilter;
    readonly devotionTo?: unknown;
    readonly times?: number;
  };
  /** Whether it says nothing besides `keys`. */
  const only = (...keys: string[]): boolean => Object.keys(live).every((key) => keys.includes(key));
  if (live.triggerValue === true) return ctx.triggerValue;
  if (live.powerOf === "trigger-object") return powerIn(ctx.asked, ctx.asked?.triggerObject);
  if (live.powerOf === "source" && only("powerOf")) return powerIn(ctx.asked, ctx.asked?.source.id);
  if (live.manaValueOf === "trigger-object" && only("manaValueOf")) {
    const id = ctx.asked?.triggerObject;
    const spell = id === undefined ? undefined : ctx.asked?.state.objects[id];
    return ctx.asked === undefined || spell === undefined ? undefined : manaValueOfObject(ctx.asked.registry, spell);
  }
  if (live.countersOn === "source" && only("countersOn", "counter")) {
    const source = ctx.asked?.state.objects[ctx.asked.source.id];
    const counters = source?.zone === "battlefield" ? source.counters : source?.lastKnown?.counters;
    if (counters === undefined) return undefined;
    return live.counter !== undefined ? (counters[live.counter] ?? 0) : Object.values(counters).reduce((n, count) => n + count, 0);
  }
  const all = (parts: readonly unknown[]): readonly number[] | undefined => {
    const known = parts.map((part) => knownAmount(part, ctx));
    return known.every((n) => n !== undefined) ? known : undefined;
  };
  if (live.sum !== undefined) return all(live.sum)?.reduce((total, n) => total + n, 0);
  if (live.product !== undefined && only("product")) return all(live.product)?.reduce((total, n) => total * n, 1);
  if (live.difference !== undefined && only("difference")) {
    const [from, less] = all(live.difference) ?? [];
    return from === undefined || less === undefined ? undefined : Math.max(0, from - less);
  }
  if (ctx.board !== undefined && ((live.countInGraveyard !== undefined && only("countInGraveyard")) || (live.devotionTo !== undefined && only("devotionTo")))) {
    return countValue(live as CountSpec, ctx.board.state, ctx.board.registry, ctx.board.you, ctx.asked?.source.id);
  }
  if (live.countOf !== undefined && ctx.board !== undefined) {
    if (Object.keys(live).some((key) => key !== "countOf" && key !== "times")) return undefined;
    const { state, registry, you } = ctx.board;
    const filter = live.countOf;
    const found = weightedMatches(state, state.zones.shared.battlefield, (id) => matchesFilter(state, registry, id, filter, { you }));
    return (live.times ?? 1) * found.reduce((n, { weight }) => n + weight, 0);
  }
  return undefined;
}

/** The power of the creature `id`, a trigger's source or what set it off: what
 * it has now or, once it has left, what it last had (rule 608.2h). */
function powerIn(asked: DamageContext["asked"], id: ObjectId | undefined): number | undefined {
  const object = id === undefined ? undefined : asked?.state.objects[id];
  if (asked === undefined || object === undefined) return undefined;
  return object.zone === "battlefield" ? computeCharacteristics(asked.state, asked.registry, object.id).power : object.lastKnown?.power;
}

/** Whether `condition` holds as the board stands: false where only a
 * resolution can answer it ("if that creature has toxic"). */
function holds(condition: StaticCondition, { asked, x }: DamageContext): boolean {
  if (asked === undefined) return false;
  const { state, registry, source, triggerObject } = asked;
  return staticConditionMet(state, registry, source, condition, { includeSelf: true, outsideFold: true, x, triggerObject });
}

/**
 * The damage each target slot of `effect` is dealt (a `damage` effect aimed
 * at that slot, not divided), or `undefined` where there's no telling.
 *
 * Of parts of which only one happens ({@link alternativesIn}), an "if …
 * instead" whose condition holds as the board stands is what it says, and
 * otherwise the least of those that deal the slot any: a kill counted on has
 * to happen. With `take` `"most"`, the most of them: what it could do.
 */
function slotDamage(effect: unknown, ctx: DamageContext, take: "least" | "most" = "least"): (number | undefined)[] {
  const out: (number | undefined)[] = [];
  const add = (slot: number, amount: number): void => {
    out[slot] = (out[slot] ?? 0) + amount;
  };
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const child of node) visit(child);
      return;
    }
    if (node === null || typeof node !== "object") return;
    const spec = node as { kind?: unknown; target?: unknown; amount?: unknown; divided?: unknown; condition?: StaticCondition; then?: unknown };
    if (spec.kind === "damage" && typeof spec.target === "number" && spec.divided === undefined) {
      const amount = knownAmount(spec.amount, ctx);
      if (amount !== undefined) add(spec.target, amount);
    }
    const either = alternativesIn(node as Readonly<Record<string, unknown>>);
    if (either.groups.length > 0 && spec.kind === "conditional" && spec.condition !== undefined && holds(spec.condition, ctx)) visit(spec.then);
    else {
      for (const parts of either.groups) {
        const each = parts.map((part) => slotDamage(part, ctx, take));
        for (let slot = 0; slot < Math.max(...each.map((dealt) => dealt.length)); slot += 1) {
          const amounts = each.flatMap((dealt) => dealt[slot] ?? []);
          if (amounts.length > 0) add(slot, take === "most" ? Math.max(...amounts) : Math.min(...amounts));
        }
      }
    }
    for (const [key, child] of Object.entries(node)) if (!either.keys.has(key)) visit(child);
  };
  visit(effect);
  return out;
}

/** The damage `effect`, `card`'s, deals each of its target slots when cast
 * with `x` ({@link slotDamage}: a `damage` aimed at the slot, by an amount
 * that can be told before it resolves), for a spell still in hand: whether its
 * burn would kill what it is aimed at (`removesTooLittle`). */
export function effectSlotDamage(
  effect: EffectSpec | null | undefined,
  x: number,
  board: { readonly state: GameState; readonly registry: CardRegistry; readonly you: PlayerId },
  card: ObjectId,
): readonly (number | undefined)[] {
  if (effect === null || effect === undefined) return [];
  return slotDamage(effect, { x, board, asked: askedOf(board.state, board.registry, board.state.objects[card], board.you) });
}

/** What a stack object is of, for its conditions: the spell itself, or the
 * permanent whose ability it is. */
const stackSource = (state: GameState, object: GameObject): GameObject | undefined =>
  object.kind === "card" || object.sourceObjectId === null ? object : state.objects[object.sourceObjectId];

/** What a thing on the stack says: the texts of a spell as it was cast
 * (`cast-text.ts`), or the ability it is. A delayed or a reflexive one is on no
 * card and carries its own (rules 603.7, 603.12): looked up by its index it was
 * its card's first trigger. None for one another permanent granted, which its
 * card doesn't print either. */
function stackTexts(registry: CardRegistry, object: GameObject): readonly CastText[] {
  if (object.kind === "card") {
    const name = rulesTextName(object);
    return registry.has(name) ? castTexts(registry, registry.get(name), object) : [];
  }
  if (object.delayedTrigger !== undefined) return [{ effect: object.delayedTrigger.effect, targets: [] }];
  if (object.reflexiveTrigger !== undefined) return [object.reflexiveTrigger];
  if (object.grantedAbility !== undefined || object.sourceObjectId === null || object.abilityIndex === null) return [];
  if (object.abilityKind === null || !registry.has(object.cardName)) return [];
  const { activated, triggered, chapters } = registry.get(object.cardName);
  const ability = { activated, triggered, chapter: chapters }[object.abilityKind]?.[object.abilityIndex];
  if (ability === undefined || ability.effect === null) return [];
  const { effect, targets } = ability;
  // Modes chosen as it went on the stack bring targets of their own (603.3c).
  if (effect.kind !== "modal" || effect.announced !== true || targets.length > 0 || object.chosenModes === undefined) return [{ effect, targets }];
  return object.chosenModes.flatMap((i) => effect.modes[i] ?? []).map((mode) => ({ effect: mode.effect, targets: mode.targets ?? [] }));
}

/** What a thing on the stack does as it resolves, or `undefined` where there's
 * no telling ({@link stackTexts}). Several texts are the steps of one effect,
 * each counting its targets from its own first ({@link aimedTexts}). */
export function stackEffectOf(registry: CardRegistry, object: GameObject): EffectSpec | undefined {
  const texts = stackTexts(registry, object);
  return texts.length > 1 ? { kind: "sequence", effects: texts.map((text) => text.effect) } : texts[0]?.effect;
}

/** {@link stackTexts}, each with its own of the targets chosen, or of those a
 * delayed trigger carries: what it calls target 0 is the first of them. */
function aimedTexts(registry: CardRegistry, object: GameObject): readonly (CastText & { readonly chosen: ResolvedTargets })[] {
  const texts = stackTexts(registry, object);
  const chosen = object.targets ?? [];
  const spans = targetSpans(texts.flatMap((text) => text.targets), chosen);
  let slot = 0;
  return texts.map((text, i) => {
    const start = i === 0 ? 0 : (spans[slot]?.start ?? chosen.length);
    slot += text.targets.length;
    return { ...text, chosen: chosen.slice(start, i === texts.length - 1 ? undefined : spans[slot]?.start) };
  });
}

/**
 * Whether the spell or ability `id` on the stack does nothing but copy another
 * one there (Twincast, Flare of Duplication, Lithoform Engine). Aimed at such
 * a one, a copier makes a copy of it, which copies what lies underneath: no
 * more than aiming there at once, and a copy aimed back at the copier it came
 * from goes round for ever.
 */
export function onlyCopies(state: GameState, registry: CardRegistry, id: ObjectId): boolean {
  const object = state.objects[id];
  if (object === undefined || object.zone !== "stack") return false;
  const effect = stackEffectOf(registry, object);
  return (effect?.kind === "copy-spell" || effect?.kind === "copy-ability") && typeof effect.target === "number";
}

/** The damage the spells and abilities on the stack are already sending at
 * each of their targets, where it can be told ({@link slotDamage}): read off
 * what each says, its X and its trigger's snapshotted value. */
function dealtByStack(state: GameState, registry: CardRegistry): { readonly target: TargetRef; readonly amount: number }[] {
  return state.zones.shared.stack.flatMap((id) => {
    const object = state.objects[id];
    if (object === undefined || object.targets === null) return [];
    return aimedTexts(registry, object).flatMap(({ effect, chosen }) =>
      slotDamage(effect, {
        x: object.xValue ?? 0,
        triggerValue: object.triggerValue,
        board: { state, registry, you: object.controller },
        asked: askedOf(state, registry, stackSource(state, object), object.controller, object.triggerObject),
      }).flatMap((amount, slot) => {
        const target = chosen[slot];
        return amount === undefined || amount <= 0 || target === undefined ? [] : [{ target, amount }];
      }),
    );
  });
}

/** The damage already on its way to each permanent ({@link dealtByStack}): two
 * Terror of the Peaks triggers, or two of Scourge of Valkas's, aimed at one
 * creature add up. */
export function damageOnStack(state: GameState, registry: CardRegistry): Map<ObjectId, number> {
  const out = new Map<ObjectId, number>();
  for (const { target, amount } of dealtByStack(state, registry)) {
    if (target.kind === "object") out.set(target.object, (out.get(target.object) ?? 0) + amount);
  }
  return out;
}

/** The damage already on its way to each player ({@link dealtByStack}): three
 * Terror of the Peaks triggers of 3 aimed at a player on 9 are their whole
 * life between them, though none is alone. */
export function damageOnStackAtPlayers(state: GameState, registry: CardRegistry): Map<PlayerId, number> {
  const out = new Map<PlayerId, number>();
  for (const { target, amount } of dealtByStack(state, registry)) {
    if (target.kind === "player") out.set(target.player, (out.get(target.player) ?? 0) + amount);
  }
  return out;
}

/**
 * The permanents the stack is already taking off the battlefield: the targets
 * of what a spell or ability of `me`'s there does for good or for now
 * (`slotStrengths`' decisive harm: a destroy, an exile, a bounce), a Saga
 * chapter's and a "when you do"'s among them, and any the damage there kills,
 * whoever's it is ({@link damageOnStack}). One more removal at such a
 * permanent is a card for nothing, and, resolving first, makes the one under
 * it a spell with no target (rule 608.2b): Swords to Plowshares was on the
 * stack at Ms. Bumbleflower when Special Move's damage went at her too (an
 * EDHREC average deck, 2026-12-19), and two Summon: Bahamut chapters went at
 * one Serra Angel (a live misplay, 2026-10-07). v1 and v2 asked this of two
 * lists until 2026-12-23: one had no bounce, the other no chapter and no damage.
 */
export function leavingByOurStack(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  damages: ReadonlyMap<ObjectId, number> = damageOnStack(state, registry),
): Set<ObjectId> {
  const out = new Set<ObjectId>();
  for (const id of state.zones.shared.stack) {
    const object = state.objects[id];
    if (object === undefined || object.controller !== me || object.targets === null) continue;
    for (const { effect, targets, chosen } of aimedTexts(registry, object)) {
      slotStrengths(effect, chosen.length, undefined, targets).forEach((strength, slot) => {
        const target = chosen[slot];
        if (strength?.polarity === "harm" && strength.weight === 2 && target?.kind === "object") out.add(target.object);
      });
    }
  }
  for (const [id, damage] of damages) {
    if (state.objects[id]?.zone === "battlefield" && damageLands(state, registry, { kind: "object", object: id }, damage)) out.add(id);
  }
  return out;
}

/**
 * The permanents a spell or ability of `me`'s on the stack is aimed at,
 * whatever it does to them. An effect that makes such a permanent a new
 * object before it resolves (a flicker, a bounce: rule 400.7) leaves it with
 * no target: Displacer Kitten's trigger blinked the Atraxa that the Cloudshift
 * which set it off was cast at (an EDHREC average deck, 2026-12-19).
 */
export function aimedAtByOurStack(state: GameState, me: PlayerId): Set<ObjectId> {
  const out = new Set<ObjectId>();
  for (const id of state.zones.shared.stack) {
    const object = state.objects[id];
    if (object === undefined || object.controller !== me || object.targets === null) continue;
    for (const target of object.targets ?? []) {
      if (target !== null && target !== undefined && target.kind === "object") out.add(target.object);
    }
  }
  return out;
}

/** Effects that take their target off the battlefield or bring it back a
 * new object (rule 400.7): what {@link pendingTargetRemakes} looks for. */
const REMAKES: ReadonlySet<string> = new Set(["flicker", "return-to-hand", "exile", "put-on-library", "phase-out"]);

/**
 * For each slot a pending `choose-targets` decision asks about, in answer
 * order (as {@link pendingTargetPolarities} lists them): whether the
 * triggered ability's effect on that slot makes its target a new object or
 * takes it off the battlefield. Null for anything but a plain triggered
 * ability (a reflexive trigger, a chapter, an announced modal).
 */
export function pendingTargetRemakes(state: GameState, registry: CardRegistry): readonly boolean[] | null {
  return pendingSlotsWith(state, registry, (node) => typeof node.kind === "string" && REMAKES.has(node.kind));
}

/**
 * `slots`, what a pending trigger's targets may be, without the permanents a
 * +1/+1 counter does nothing on, where it is one and something else may be
 * chosen: those that are no creatures, nor printed as one (Heliod short of his
 * devotion, a Vehicle). Heliod, Sun-Crowned's may go on any enchantment, and
 * eleven went on Ghostly Prison (a hunt game, a07 turn 27, 2026-12-24).
 */
export function withoutIdleCounters(
  state: GameState,
  registry: CardRegistry,
  slots: readonly (readonly TargetRef[])[],
): readonly (readonly TargetRef[])[] {
  const grown = pendingSlotsWith(state, registry, (node) => node.kind === "add-counter" && node.counter === "+1/+1");
  if (grown === null || !grown.some(Boolean)) return slots;
  const printed = (name: string): boolean => {
    if (!registry.has(name)) return false;
    const { types, subtypes } = registry.get(name);
    return types.includes("creature") || subtypes?.includes("Vehicle") === true;
  };
  return slots.map((slot, i) => {
    if (grown[i] !== true) return slot;
    const able = slot.filter(
      (ref) =>
        ref.kind === "object" &&
        (computeCharacteristics(state, registry, ref.object).types.includes("creature") || printed(state.objects[ref.object].cardName)),
    );
    return able.length > 0 ? able : slot;
  });
}

/** The slots a pending trigger asks about, in answer order: whether an effect
 * of it that `which` says yes to is on that one. See
 * {@link pendingTargetRemakes} for what it reads. */
function pendingSlotsWith(
  state: GameState,
  registry: CardRegistry,
  which: (node: { readonly kind?: unknown; readonly counter?: unknown }) => boolean,
): readonly boolean[] | null {
  const pending = state.pendingTargetedTrigger;
  if (pending === null || pending.reflexive !== undefined || pending.grantedAbility !== undefined) return null;
  if (pending.abilityKind === "chapter" || !registry.has(pending.cardName)) return null;
  const ability = registry.get(pending.cardName).triggered[pending.abilityIndex];
  if (ability === undefined || ability.effect === null || ability.effect.kind === "modal") return null;
  const moved = new Set<number>();
  const walk = (node: unknown): void => {
    if (node === null || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const record = node as { readonly kind?: unknown; readonly target?: unknown; readonly counter?: unknown };
    if (typeof record.target === "number" && which(record)) moved.add(record.target);
    for (const value of Object.values(node)) walk(value);
  };
  walk(ability.effect);
  const asked: boolean[] = [];
  pending.slots.forEach((slot, index) => {
    if ("spec" in slot) asked.push(moved.has(index));
  });
  return asked;
}

/**
 * How much more damage ends `player` (rule 704.5a): their life less the
 * damage already on its way to them. Null where damage can't (they can't
 * lose life, or the game), and where what's on the stack is their whole life
 * already — more at them would be wasted, as it is at a creature already
 * dead to what's coming. Life is all it reads: prevention isn't seen.
 */
function damageToEnd(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  pending: ReadonlyMap<PlayerId, number>,
): number | null {
  const info = state.players[player];
  if (info === undefined || info.hasLost) return null;
  if (playerCantLoseLife(state, registry, player) || playerCantLoseGame(state, registry, player)) return null;
  const need = info.life - (pending.get(player) ?? 0);
  return need > 0 ? need : null;
}

/** The cheapest set of the `free` chunks (bit `i` is `chunks[i]`) that adds
 * up to `need`, the earliest such set where several cost the same, or 0. */
function cheapestCover(chunks: readonly number[], free: number, need: number): number {
  let best = 0;
  let bestSum = Infinity;
  for (let mask = 1; mask < 1 << chunks.length; mask += 1) {
    if ((mask & free) !== mask) continue;
    let sum = 0;
    for (let i = 0; i < chunks.length; i += 1) if (mask & (1 << i)) sum += chunks[i];
    if (sum >= need && sum < bestSum) {
      best = mask;
      bestSum = sum;
    }
  }
  return best;
}

/** Most waiting triggers a damage plan weighs (`planDamage` tries every
 * subset of them for each target). */
const MAX_PLANNED_CHUNKS = 8;

/**
 * The damage of each trigger of `controller`'s still waiting to go on the
 * stack (`pendingTriggers`) behind the one being aimed — Terror of the Peaks
 * triggers from creatures that entered together, Scourge of Valkas's from
 * Dragons that did — where it's one target slot dealt damage that can be
 * told. Their targets aren't chosen yet, so the one being aimed can plan for
 * them (`planDamage`).
 */
export function waitingTriggerDamage(state: GameState, registry: CardRegistry, controller: PlayerId): number[] {
  const out: number[] = [];
  for (const trigger of state.pendingTriggers) {
    if (trigger.controller !== controller || trigger.grantedAbility !== undefined) continue;
    if (trigger.autoTargets !== undefined || !registry.has(trigger.cardName)) continue;
    const def = registry.get(trigger.cardName);
    const ability = trigger.chapter === true ? def.chapters?.[trigger.abilityIndex] : def.triggered[trigger.abilityIndex];
    if (ability === undefined || ability.targets.length !== 1) continue;
    const amount = slotDamage(ability.effect, {
      x: trigger.x ?? 0,
      triggerValue: trigger.triggerValue,
      board: { state, registry, you: controller },
      asked: askedOf(state, registry, state.objects[trigger.sourceObjectId], controller, trigger.triggerObject),
    })[0];
    if (amount !== undefined && amount > 0) out.push(amount);
  }
  return out.slice(0, MAX_PLANNED_CHUNKS - 1);
}

/** How much more damage kills `ref` (what's left of a creature's lethal
 * damage — `lethalDamageLeft`, toughness or power under Zilortha — less the
 * damage on its way, a planeswalker's loyalty, a battle's defence), or
 * null when damage can't kill it or it's dead already. */
function damageToKill(
  state: GameState,
  registry: CardRegistry,
  ref: TargetRef,
  pending: ReadonlyMap<ObjectId, number>,
): number | null {
  if (ref.kind !== "object") return null;
  const object = state.objects[ref.object];
  if (object === undefined || object.zone !== "battlefield") return null;
  const c = computeCharacteristics(state, registry, ref.object);
  const already = pending.get(ref.object) ?? 0;
  let need: number | null = null;
  if (c.types.includes("creature") && !c.keywords.has("indestructible")) {
    need = lethalDamageLeft(c, object.damageMarked ?? 0);
  } else if (c.types.includes("planeswalker")) {
    need = object.counters.loyalty ?? 0;
  } else if (c.types.includes("battle")) {
    need = object.counters.defense ?? 0;
  }
  if (need === null) return null;
  need -= already;
  return need > 0 ? need : null;
}

/**
 * Where the first of several damage chunks dealt together should go —
 * `chunks[0]` the trigger being aimed, the rest its siblings still waiting
 * (`waitingTriggerDamage`) — so that between them they kill the most (the
 * user, 2026-10-07: simultaneous damage triggers plan together). Most
 * valuable first, each opposing permanent the chunks left can kill takes the
 * cheapest set of them that does, with the damage already on the stack
 * counted; the first chunk goes where that puts it. Null when the plan
 * leaves the first chunk free, for the usual aim to place. Each later
 * trigger plans again with the damage before it on the stack, so the plan
 * holds as they go on.
 *
 * An opponent the chunks end comes before every permanent (their whole
 * board leaves with them, rule 800.4a), the one who takes the least first:
 * their life less the damage already on the stack at them
 * (`damageOnStackAtPlayers`). The plan counted only permanents, so three
 * triggers of 3 killed the creatures of a player on 9, and v2, whose
 * rollouts aim the triggers still to come by this plan, never played the
 * line that ends them (live games, the user, 2026-11-16). Asked of a lone
 * chunk too: the last trigger finishes what the ones on the stack started.
 */
export function planDamage(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  options: readonly TargetRef[],
  chunks: readonly number[],
  value: (state: GameState, registry: CardRegistry, ref: TargetRef) => number = targetValue,
): TargetRef | null {
  if (chunks.length === 0) return null;
  let free = (1 << chunks.length) - 1;
  const atPlayers = damageOnStackAtPlayers(state, registry);
  const endable = options
    .flatMap((ref) => (ref.kind === "player" && ref.player !== me ? [ref] : []))
    .map((ref) => ({ ref, need: damageToEnd(state, registry, ref.player, atPlayers) }))
    .filter((t): t is { ref: TargetRef & { kind: "player" }; need: number } => t.need !== null)
    .sort((a, b) => a.need - b.need);
  // Whoever the plan ends, or the stack's damage already does: their
  // permanents leave with them, so no chunk is spent on one.
  const ended = new Set<PlayerId>();
  for (const ref of options) {
    if (ref.kind !== "player" || ref.player === me) continue;
    const info = state.players[ref.player];
    if (
      info !== undefined &&
      !info.hasLost &&
      (atPlayers.get(ref.player) ?? 0) >= info.life &&
      !playerCantLoseLife(state, registry, ref.player) &&
      !playerCantLoseGame(state, registry, ref.player)
    ) {
      ended.add(ref.player);
    }
  }
  for (const target of endable) {
    const best = cheapestCover(chunks, free, target.need);
    if (best === 0) continue;
    if (best & 1) return target.ref;
    free &= ~best;
    ended.add(target.ref.player);
  }
  if (chunks.length < 2) return null;
  const pending = damageOnStack(state, registry);
  const killable = options
    .filter((ref) => sideOf(state, ref, me) === "opponent")
    .filter((ref) => {
      const controller = ref.kind === "object" ? state.objects[ref.object]?.controller : undefined;
      return controller === undefined || !ended.has(controller);
    })
    .map((ref) => ({ ref, need: damageToKill(state, registry, ref, pending), worth: value(state, registry, ref) }))
    .filter((t): t is { ref: TargetRef; need: number; worth: number } => t.need !== null)
    .sort((a, b) => b.worth - a.worth);
  for (const target of killable) {
    const best = cheapestCover(chunks, free, target.need);
    if (best === 0) continue;
    if (best & 1) return target.ref;
    free &= ~best;
  }
  return null;
}

/** The damage each asked slot of the trigger being put on the stack
 * (`pendingTargetedTrigger`) deals, in the order its slots are asked, so its
 * target is aimed at what that damage kills as a cast's is (`offerDamage`).
 * Empty when there's no telling. */
export function pendingTargetDamage(state: GameState, registry: CardRegistry): readonly (number | undefined)[] {
  const pending = state.pendingTargetedTrigger;
  if (pending === null || pending.reflexive !== undefined || pending.grantedAbility !== undefined) return [];
  if (!registry.has(pending.cardName)) return [];
  const def = registry.get(pending.cardName);
  const effect =
    pending.abilityKind === "chapter"
      ? def.chapters?.[pending.abilityIndex]?.effect
      : def.triggered[pending.abilityIndex]?.effect;
  if (effect === undefined || effect === null) return [];
  const all = slotDamage(effect, {
    x: pending.x ?? 0,
    triggerValue: pending.triggerValue,
    board: { state, registry, you: pending.controller },
    asked: askedOf(state, registry, state.objects[pending.sourceObjectId], pending.controller, pending.triggerObject),
  });
  const asked: (number | undefined)[] = [];
  pending.slots.forEach((slot, index) => {
    if ("spec" in slot) asked.push(all[index]);
  });
  return asked;
}

/**
 * Whether the trigger being put on the stack (`pendingTargetedTrigger`) also
 * stops the players it damages from gaining life — Screaming Nemesis's "If a
 * player is dealt damage this way, they can't gain life for the rest of the
 * game" (a `prohibit` of `gain-life`). Its target is then worth more as a
 * player the more life that player gains ({@link lifeGainWorth}).
 */
export function pendingTargetStopsLifeGain(state: GameState, registry: CardRegistry): boolean {
  const pending = state.pendingTargetedTrigger;
  if (pending === null || pending.reflexive !== undefined || pending.grantedAbility !== undefined) return false;
  if (!registry.has(pending.cardName)) return false;
  const def = registry.get(pending.cardName);
  const effect =
    pending.abilityKind === "chapter" ? def.chapters?.[pending.abilityIndex]?.effect : def.triggered[pending.abilityIndex]?.effect;
  return effect !== undefined && effect !== null && JSON.stringify(effect).includes('"act":"gain-life"');
}

const gainsLifeMemo = new WeakMap<CardRegistry, Map<string, boolean>>();

/** Whether a card's own abilities gain life (a `gain-life` effect anywhere
 * in its triggered, activated or static abilities): Oloro, Soul Warden. */
function gainsLife(registry: CardRegistry, name: string): boolean {
  let memo = gainsLifeMemo.get(registry);
  if (memo === undefined) gainsLifeMemo.set(registry, (memo = new Map()));
  let found = memo.get(name);
  if (found === undefined) {
    const def = registry.has(name) ? registry.get(name) : null;
    found =
      def !== null &&
      JSON.stringify([def.triggered.map((a) => a.effect), def.activated.map((a) => a.effect), def.static]).includes(
        '"kind":"gain-life"',
      );
    memo.set(name, found);
  }
  return found;
}

/** Points one source of life gain adds to a player's worth as the target of
 * damage that stops their life gain ({@link lifeGainWorth}). */
const LIFE_GAIN_SOURCE_WORTH = 3;
/** The most sources counted. */
const LIFE_GAIN_SOURCES_COUNTED = 3;

/**
 * What stopping `player`'s life gain for the rest of the game is worth, on
 * {@link targetValue}'s scale: {@link LIFE_GAIN_SOURCE_WORTH} for each
 * permanent of theirs that gains life (its own abilities, or lifelink), up to
 * {@link LIFE_GAIN_SOURCES_COUNTED}, and a quarter of what they're above their
 * starting life (up to 6), which is life they have gained. Nothing for a
 * player who gains no life: against them the damage still kills a 2/2. A
 * friend of the user's (2026-11-28): the bots' Screaming Nemesis "tends to
 * point the damage at creatures first", its rider priced at nothing.
 */
export function lifeGainWorth(state: GameState, registry: CardRegistry, player: PlayerId): number {
  const info = state.players[player];
  if (info === undefined || info.hasLost) return 0;
  let sources = 0;
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || object.controller !== player) continue;
    if (gainsLife(registry, rulesTextName(object)) || computeCharacteristics(state, registry, id).keywords.has("lifelink")) {
      sources += object.stackCount ?? 1;
    }
  }
  const above = Math.max(0, info.life - state.rules.startingLife);
  return LIFE_GAIN_SOURCE_WORTH * Math.min(sources, LIFE_GAIN_SOURCES_COUNTED) + Math.min(6, above / 4);
}

/**
 * Whether this slot's legal options are all on the side its polarity says to
 * avoid — a Murder with only your own creatures to kill, a counterspell with
 * only your own spell on the stack. Only asked of a slot whose spec leaves
 * the side open: one that names it ("target creature you control") is the
 * card choosing, not the bot. With `registry`, a permanent of ours another
 * player only holds for now (`lentOut`) is on our side of a helpful slot.
 */
export function onlyWrongSide(
  state: GameState,
  me: PlayerId,
  options: readonly TargetRef[],
  polarity: Polarity,
  spec: TargetSpec,
  registry?: CardRegistry,
): boolean {
  if (polarity !== "harm" && polarity !== "help") return false;
  if (specSide(spec) !== "any" || options.length === 0) return false;
  const want = polarity === "harm" ? "opponent" : "own";
  return options.every((ref) => sideOf(state, ref, me) !== want && !(polarity === "help" && lentOutRef(state, registry, ref, me)));
}

/** Whether `ref` is a permanent of `me`'s that another player only holds for
 * now (`lentOut`); `false` without a registry to read it by. */
export function lentOutRef(state: GameState, registry: CardRegistry | undefined, ref: TargetRef, me: PlayerId): boolean {
  if (registry === undefined || ref.kind !== "object") return false;
  const object = state.objects[ref.object];
  return object !== undefined && lentOut(registry, object, me);
}
