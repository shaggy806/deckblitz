/**
 * Combat arithmetic for the bot: how much damage an attack is *guaranteed* to
 * deal against the best blocks available, and so whether it's lethal.
 *
 * Two questions the one-ply evaluation can't answer on its own, because both
 * are about a turn that hasn't happened yet — *can I win right now by swinging
 * with everything*, and *if I swing, do I die on the way back* ("crackback").
 * Engine rollouts could answer them, but only at the cost of simulating a
 * whole opponent turn per candidate attack, so this is plain arithmetic over
 * computed characteristics instead. See "Combat: the alpha strike and
 * crackback" in `docs/plans/smarter-bots.md`.
 *
 * Blocking legality mirrors `Game.whyCannotBlock`: tapped, "can't block",
 * unblockable, "can't be blocked by" some, protection, fear, intimidate,
 * skulk, flying/reach, and menace's two blockers. What it deliberately
 * ignores — instant-speed tricks, haste creatures still in hand, removal on
 * blockers — is covered by a flat life margin instead
 * (`EvalWeights.crackbackMargin`).
 */

import type { CardType, Keyword } from "../cards/define.js";
import { manaValue, parseManaCost } from "../mana.js";
import type { Color } from "../mana.js";
import { isManaAbility } from "../abilities.js";
import {
  combatDamageOf,
  computeCharacteristics,
  computedCacheMemo,
  countValue,
  hasLostAbilities,
  invalidateComputedCache,
  lethalDamageLeft,
  lethalDamageOf,
  playerDamageLifeFloor,
  staticConditionMet,
  suspendComputedCache,
  unblockedAssignmentOf,
  withComputedCache,
} from "../characteristics.js";
import {
  blocksDespiteLandwalk,
  evadedBy,
  landTypesControlledBy,
  landwalkStopsBlocksBy,
  reachAgainstOf,
  readyToBlock,
} from "../combat/eligibility.js";
import type { CardRegistry } from "../cards.js";
import type { ObjectId, PlayerId } from "../primitives.js";
import type { GameObject, GameState } from "../state.js";
import { POISON_LETHAL, rulesTextName } from "../state.js";
import { handedRound } from "../handed-round.js";
import { creatureManaColors } from "../land-colors.js";
import { playerCantGetCounters, playerCantLoseGame, playerCantLoseLife, playerLosesNoLifeToDamage } from "../prohibitions.js";
import { LANDWALK } from "../subtypes.js";
import { goadersOf } from "../goad.js";
import { attacksAgain } from "./attack-again.js";
import { playerDamageProof } from "./damage-proof.js";
import { damageTimesBy } from "./damage-times.js";
import { goneAtEndStep } from "./gone-at-end-step.js";
import { answeredFromHand } from "./held-answer.js";
import type { ComingCommander } from "./held-answer.js";
import { skipsNextCombat, untapsMissed } from "./held-tapped.js";
import { manaOnBoard } from "./live-mana.js";
import { goneByNextCombat } from "./running-out.js";
import type { EvalWeights } from "./evaluate.js";
import { COMMANDER_DAMAGE_LETHAL } from "../view.js";

/** A creature as combat arithmetic sees it. */
export interface CombatCreature {
  readonly id: ObjectId;
  readonly power: number;
  readonly toughness: number;
  /** The combat damage it assigns (`combatDamageOf`): its power, or its
   * toughness under Doran, the Siege Tower and the like. What every
   * question here about damage dealt reads; `power` stays the real power,
   * for valuing the creature. Doubled where something doubles it (`times`). */
  readonly damage: number;
  /** How many times over the damage it assigns is dealt (`damageTimesBy`:
   * Twinflame Tyrant), where it is more than once. It is in `damage`, and
   * what blockers keep of a trampler's is told before it (rule 702.19b,
   * {@link holdsBack}). Unread, a seat on 21 stood before 14 doubled, and
   * four of the kept games' seats died of what read as short of them
   * (2026-12-30). */
  readonly times?: number;
  /** The damage that kills it (`lethalDamageOf`): its toughness, or its
   * power — at least 1 — under Zilortha, Strength Incarnate — less what is
   * marked on it, for a combat this turn (`combatCreatures`' `thisTurn`).
   * What every question here about what dies or what a blocker holds back
   * reads; `toughness` stays the real toughness, for valuing the creature. */
  readonly lethal: number;
  readonly keywords: ReadonlySet<Keyword>;
  readonly colors: ReadonlySet<Color>;
  readonly types: readonly CardType[];
  readonly protectionColors: ReadonlySet<Color>;
  readonly protectionTypes: ReadonlySet<CardType>;
  readonly canBlock: boolean;
  readonly canAttack: boolean;
  /** Something says it can't attack (a `cant-attack` restriction): not
   * defender and not dealing no damage, which a commander on its way back
   * may lift for its controller's creatures (`comingStatics`). */
  readonly cantAttack?: true;
  readonly isCommander: boolean;
  /** Land types its controller controls, which a landwalker attacking them
   * can't be blocked past (rule 702.14). */
  readonly controllerLands: ReadonlySet<string>;
  /** Who controls it, and the players whose lands its landwalk of a kind no
   * keyword names walks past (`Characteristics.landwalk`, rule 702.14c): a
   * land filter isn't a word to look up in `controllerLands`, so it's asked
   * here, only of a creature that has one. */
  readonly controller: PlayerId;
  readonly walkedPast?: ReadonlySet<PlayerId>;
  /** It can block landwalkers as though they didn't have landwalk (Street
   * Savvy, `blocksDespiteLandwalk`). */
  readonly blocksLandwalkers?: boolean;
  /** The opposing fliers it can block as though it had reach (Dragon
   * Hunter, `blocksAsThoughReach`). */
  readonly reachAgainst?: ReadonlySet<ObjectId>;
  /** The opposing creatures a restriction that names them keeps from blocking
   * it (`evadedBy`: Questing Beast's "power 2 or less", Delney). */
  readonly evadedBy?: ReadonlySet<ObjectId>;
  /** How many attackers more than one it can block at once (`blockLimitOf`:
   * Palace Guard's "any number", Brave the Sands), and on the last copy of a
   * larger token stack how many tokens it stands for beside itself. */
  readonly extraBlocks?: number;
  /** It may (or must) assign its combat damage as though it weren't blocked
   * (Thorn Elemental): a block stops none of it. */
  readonly assignsPastBlockers?: boolean;
  /** Its total toxic value (rule 702.164b), when it has any: the poison
   * counters a player it deals combat damage to gets, beside the damage.
   * Infect is a keyword (`keywords`). */
  readonly toxic?: number;
  /** Power its own "whenever this attacks, it gets +N/+0" adds as it attacks
   * (`attackBonusOf`), where there is any: Jumbo Cactuar's 9999. Beside
   * `damage`, which is what it deals as it stands, as a blocker does: what
   * reads it as an attacker adds this ({@link asAttacker}). */
  readonly attackBonus?: number;
}

const attackBonusMemo = new WeakMap<object, number>();

/**
 * The power a creature's own triggers give it as it attacks, until end of
 * turn: fixed "+N/+0" on `{ on: "attacks", who: "self" }` aimed at itself.
 * Read as it stands, Jumbo Cactuar (1/7, +9999/+0 whenever it attacks) was
 * one power to every count: v1 kept it home in the rollouts, and Rogue's
 * Passage went on a 7/7 beside it with a player on 10 (a person's turn in the
 * kept game GEEU4-1, turn 31, 2026-12-20). An opponent's reads the same in
 * the swing back.
 */
function attackBonusOf(registry: CardRegistry, object: GameObject): number {
  const name = rulesTextName(object);
  if (!registry.has(name)) return 0;
  const def = registry.get(name);
  let found = attackBonusMemo.get(def);
  if (found === undefined) {
    found = 0;
    for (const ability of def.triggered) {
      const trigger = ability.trigger as { readonly on: string; readonly who?: string };
      if (trigger.on !== "attacks" || trigger.who !== "self") continue;
      const effect = ability.effect as { readonly kind?: string; readonly target?: unknown; readonly power?: unknown } | null | undefined;
      if (effect?.kind !== "modify-pt" || effect.target !== "source" || typeof effect.power !== "number") continue;
      if (effect.power > 0) found += effect.power;
    }
    attackBonusMemo.set(def, found);
  }
  return found;
}

/** `creature` as it attacks: its damage with its own attack trigger's power
 * (`attackBonus`), and able to attack where that makes its damage positive. */
export function asAttacker(creature: CombatCreature): CombatCreature {
  const bonus = creature.attackBonus ?? 0;
  if (bonus <= 0) return creature;
  const damage = creature.damage + bonus * (creature.times ?? 1);
  return {
    ...creature,
    damage,
    attackBonus: 0,
    canAttack: creature.canAttack || (damage > 0 && creature.cantAttack !== true && !creature.keywords.has("defender")),
  };
}

/** A token stack is expanded to at most this many copies — enough for any
 * blocking question, and bounded however large the stack grows. */
const MAX_COPIES = 30;

/**
 * Every creature `player` controls on the battlefield. `untappedOnly` is what a
 * blocker needs; an attacker on a future turn will have untapped anyway.
 * `onOwnTurn` adds what is a creature only during its controller's turn
 * ({@link creatureOnItsTurn}): the attackers a turn of `player`'s will have.
 * `thisTurn` is for a combat of the turn it is now: the damage marked on a
 * creature stays until cleanup (rule 120.6), so less kills it. Left out, it is
 * a later turn's, and the creature has healed. Vein Ripper, a 6/5 that had
 * taken 4 in the turn's first combat, read as living through 4 more and
 * blocked in its third (the user's Liliana game, 352VY-1 turn 30, 2026-12-15).
 * `crewed` is a Vehicle to count as the creature a crew would make it.
 */
export function combatCreatures(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  untappedOnly: boolean,
  onOwnTurn = false,
  thisTurn = false,
  crewed?: ObjectId,
): CombatCreature[] {
  // A pure read of one state, called outside any other cache region by the
  // combat search: without one, every characteristics fold here was fresh.
  return withComputedCache(() => combatCreaturesUncached(state, registry, player, untappedOnly, onOwnTurn, thisTurn, crewed), state);
}

/**
 * Whether `object` is a creature during its controller's turn and not
 * otherwise: living metal (rule 702.161a), printed as a static on itself
 * that adds the creature type while it's "your turn" (Slicer, High-Speed
 * Antagonist). On every other player's turn the board shows an artifact, so
 * the swing back left it out: a seat at 18 commander damage from Slicer sent
 * its three Dragons out and died to the converted Slicer's 3 (a kept live
 * game, D75RS-8 turn 22, 2026-11-22).
 */
function creatureOnItsTurn(registry: CardRegistry, object: GameObject): boolean {
  const name = rulesTextName(object);
  if (!registry.has(name)) return false;
  return registry.get(name).static.some(
    (s) =>
      s.affects?.scope === "self" &&
      (s.condition as { readonly kind?: unknown } | undefined)?.kind === "your-turn" &&
      s.addTypes?.includes("creature") === true,
  );
}

function combatCreaturesUncached(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  untappedOnly: boolean,
  onOwnTurn: boolean,
  thisTurn: boolean,
  crewed: ObjectId | undefined,
): CombatCreature[] {
  const out: CombatCreature[] = [];
  const controllerLands = landTypesControlledBy(state, registry, player);
  const noCombat = skipsNextCombat(state, player);
  const times = damageTimesBy(state, registry, player);
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || object.controller !== player) continue;
    // Tapped, it can't block — unless it can as though it were untapped
    // (Masako the Humorless).
    const ready = readyToBlock(state, registry, object);
    if (untappedOnly && !ready) continue;
    const c = computeCharacteristics(state, registry, id);
    if (!c.types.includes("creature") && id !== crewed && !(onOwnTurn && creatureOnItsTurn(registry, object))) continue;
    // Nor will it have untapped to attack next turn (`held-tapped.ts`), or be
    // here to (`running-out.ts`).
    const stays = noCombat || untapsMissed(state, registry, object) > 0 || goneByNextCombat(state, registry, object);
    const evaded = evadedBy(state, registry, object);
    const creature: CombatCreature = {
      id,
      power: c.power,
      toughness: c.toughness,
      damage: combatDamageOf(c) * times,
      ...(times === 1 ? {} : { times }),
      lethal: thisTurn ? lethalDamageLeft(c, object.damageMarked) : lethalDamageOf(c),
      keywords: c.keywords,
      colors: c.colors,
      types: c.types,
      protectionColors: c.protectionFrom.colors,
      protectionTypes: c.protectionFrom.types,
      canBlock: ready && !c.restrictions.has("cant-block"),
      canAttack:
        (!c.keywords.has("defender") || c.canAttackAsThoughNoDefender) &&
        !c.restrictions.has("cant-attack") &&
        !stays &&
        combatDamageOf(c) > 0,
      ...(c.restrictions.has("cant-attack") || stays ? { cantAttack: true as const } : {}),
      isCommander: object.isCommander,
      controllerLands,
      controller: player,
      ...(c.landwalk.length > 0
        ? {
            walkedPast: new Set(
              state.turnOrder.filter(
                (other) => other !== player && landwalkStopsBlocksBy(state, registry, c.landwalk, other),
              ),
            ),
          }
        : {}),
      ...(blocksDespiteLandwalk(state, registry, object) ? { blocksLandwalkers: true } : {}),
      ...withReachAgainst(reachAgainstOf(state, registry, object)),
      ...(evaded !== undefined ? { evadedBy: evaded } : {}),
      ...(c.extraBlocks !== undefined ? { extraBlocks: c.extraBlocks === "any" ? Infinity : c.extraBlocks } : {}),
      ...(unblockedAssignmentOf(state, registry, id) !== null ? { assignsPastBlockers: true } : {}),
      ...(c.toxic > 0 ? { toxic: c.toxic } : {}),
      // Not once it is attacking: its trigger has given it the power already.
      ...(object.attacking !== null || hasLostAbilities(state, registry, object)
        ? {}
        : withAttackBonus(attackBonusOf(registry, object))),
    };
    const stack = object.stackCount ?? 1;
    const copies = Math.min(stack, MAX_COPIES);
    for (let i = 0; i < copies; i += 1) out.push(creature);
    // The tokens left out still block, one attacker each: eighty Soldiers read
    // as thirty let sixty attackers through (2026-12-23).
    if (stack > copies) out[out.length - 1] = { ...creature, extraBlocks: (creature.extraBlocks ?? 0) + stack - copies };
  }
  return out;
}

function withAttackBonus(bonus: number): { readonly attackBonus?: number } {
  return bonus > 0 ? { attackBonus: bonus } : {};
}

function withReachAgainst(set: ReadonlySet<ObjectId> | undefined): { readonly reachAgainst?: ReadonlySet<ObjectId> } {
  return set === undefined ? {} : { reachAgainst: set };
}

/**
 * What the permanent `id` hits for as an attacker: the combat damage it
 * assigns (rule 510.1a, `combatDamageOf`), every token of a stack counted;
 * nothing for a defender that stays home, or for no creature. What a board is
 * sized by, for the danger or the clock it is. By power, six Walls of Stone
 * behind Arcades, the Strategist were none: Wrath of God was held at 40 life
 * in front of 51 damage a turn (2026-12-23).
 */
export function hitsFor(state: GameState, registry: CardRegistry, id: ObjectId): number {
  const object = state.objects[id];
  if (object === undefined) return 0;
  const c = computeCharacteristics(state, registry, id);
  if (!c.types.includes("creature")) return 0;
  if (object.attacking === null && c.keywords.has("defender") && !c.canAttackAsThoughNoDefender) return 0;
  return Math.max(0, combatDamageOf(c)) * (object.stackCount ?? 1) * damageTimesBy(state, registry, object.controller);
}

/** Can `blocker` legally block `attacker`, menace aside? */
export function canBlock(blocker: CombatCreature, attacker: CombatCreature): boolean {
  if (!blocker.canBlock) return false;
  const a = attacker.keywords;
  if (a.has("unblockable")) return false;
  for (const color of blocker.colors) if (attacker.protectionColors.has(color)) return false;
  for (const type of blocker.types) if (attacker.protectionTypes.has(type)) return false;
  if (attacker.evadedBy?.has(blocker.id) === true) return false;
  const artifact = blocker.types.includes("artifact");
  if (a.has("fear") && !artifact && !blocker.colors.has("B")) return false;
  if (a.has("intimidate") && !artifact) {
    let shares = false;
    for (const color of attacker.colors) if (blocker.colors.has(color)) shares = true;
    if (!shares) return false;
  }
  if (
    a.has("flying") &&
    !blocker.keywords.has("flying") &&
    !blocker.keywords.has("reach") &&
    blocker.reachAgainst?.has(attacker.id) !== true
  ) {
    return false;
  }
  // Skulk (rule 702.118b): no blocker with greater power.
  if (a.has("skulk") && blocker.power > attacker.power) return false;
  // Shadow (rule 702.28b): only shadow blocks shadow, and only shadow.
  if (a.has("shadow") !== blocker.keywords.has("shadow")) return false;
  // Horsemanship (rule 702.31b): only horsemanship blocks it.
  if (a.has("horsemanship") && !blocker.keywords.has("horsemanship")) return false;
  if (blocker.blocksLandwalkers === true) return true;
  for (const [keyword, landType] of LANDWALK) {
    if (a.has(keyword) && blocker.controllerLands.has(landType)) return false;
  }
  if (attacker.walkedPast?.has(blocker.controller) === true) return false;
  return true;
}

/** Its damage to a creature is that many -1/-1 counters: wither and infect
 * (rule 120.3d). */
export const dealsCounters = (creature: { readonly keywords: ReadonlySet<Keyword> }): boolean =>
  creature.keywords.has("wither") || creature.keywords.has("infect");

/** Deals its combat damage in the first combat damage step (rule 510.4). */
const strikesFirst = (c: CombatCreature): boolean =>
  c.keywords.has("first-strike") || c.keywords.has("double-strike");

/** Whether `dealt` damage from `one` kills `other`: lethal to it, or any of
 * it from a source with deathtouch (rule 704.5h). Neither destroys an
 * indestructible creature (702.12b), which dies only to -1/-1 counters for
 * all its toughness (704.5f). */
const kills = (one: CombatCreature, dealt: number, other: CombatCreature): boolean =>
  other.keywords.has("indestructible")
    ? dealsCounters(one) && dealt >= other.toughness
    : dealt >= other.lethal || (dealt > 0 && one.keywords.has("deathtouch"));

/** Whether `one` kills `other` in the first combat damage step. */
const killsFirst = (one: CombatCreature, other: CombatCreature): boolean => strikesFirst(one) && kills(one, one.damage, other);

/** Whether `one`'s combat damage alone kills `other`, in a fight between the
 * two: a double striker's twice over, and none that `other`, striking first,
 * doesn't leave it alive to deal. */
export const killsAlone = (one: CombatCreature, other: CombatCreature): boolean => {
  const struck = killsFirst(other, one);
  if (struck && !strikesFirst(one)) return false;
  return kills(one, one.keywords.has("double-strike") && !struck ? 2 * one.damage : one.damage, other);
};

/** Damage an attacker deals if nothing blocks it. */
const unblockedDamage = (attacker: CombatCreature): number =>
  Math.max(0, attacker.damage) * (attacker.keywords.has("double-strike") ? 2 : 1);

/** The life a player loses to `dealt` combat damage from `attacker`: none
 * from a source with infect, whose damage is poison counters instead (rule
 * 702.90b). */
const lifeLost = (attacker: CombatCreature, dealt: number): number => (attacker.keywords.has("infect") ? 0 : dealt);

/** The poison counters a player gets from `dealt` combat damage by
 * `attacker`: that many from a source with infect (rule 702.90b); its total
 * toxic value each time it deals any (rule 702.164c), so twice from a double
 * striker. */
const poisonGiven = (attacker: CombatCreature, dealt: number): number =>
  dealt <= 0
    ? 0
    : attacker.keywords.has("infect")
      ? dealt
      : (attacker.toxic ?? 0) * (attacker.keywords.has("double-strike") ? 2 : 1);

export interface DamageThrough {
  /** Total damage to the defending player that costs them life: a source
   * with infect deals none (`poison`). */
  readonly damage: number;
  /** The poison counters the defending player can't block their way out of
   * (infect, toxic): the least the attackers give when the blocks are chosen
   * against poison rather than damage. Left out when there are none.
   * {@link isLethal} reads it beside the damage; a defender dead to neither
   * alone but to the two together, on different blocks, isn't seen. */
  readonly poison?: number;
  /** Of that, how much each commander dealt. */
  readonly commanderDamage: ReadonlyMap<ObjectId, number>;
  /** Life the defending player gains in the same combat from blockers with
   * lifelink (rule 702.15b: gained as the damage is dealt, so before
   * state-based actions look at their life). `isLethal` takes it off the
   * damage. Left out when a first or double striker gets damage through:
   * that damage lands a step before the blockers' does. Not read: a player
   * who can't gain life (rule 119.7). */
  readonly gained?: number;
}

/** What `attackers` deal a player with nothing in their way: the most
 * {@link damageThrough} can come to, which most attacks haven't the damage
 * to kill with at all. */
function unblockedThrough(attackers: readonly CombatCreature[]): DamageThrough {
  let damage = 0;
  let poison = 0;
  const commanderDamage = new Map<ObjectId, number>();
  for (const given of attackers) {
    const attacker = asAttacker(given);
    const full = unblockedDamage(attacker);
    damage += lifeLost(attacker, full);
    poison += poisonGiven(attacker, full);
    if (attacker.isCommander) commanderDamage.set(attacker.id, (commanderDamage.get(attacker.id) ?? 0) + full);
  }
  return { damage, commanderDamage, poison };
}

/** The life a lifelink `blocker` gains its controller by blocking
 * `attacker`: its damage, unless the attacker strikes first and kills it
 * before it deals any. */
function lifelinkGain(blocker: CombatCreature, attacker: CombatCreature): number {
  if (!blocker.keywords.has("lifelink") || blocker.damage <= 0) return 0;
  return killsFirst(attacker, blocker) && !strikesFirst(blocker) ? 0 : blocker.damage;
}

/** The trample damage `blocker` keeps off its controller: what is lethal to
 * it (rule 702.19b), 1 from a source with deathtouch (702.2c), as often as
 * the attacker's is dealt. */
export const holdsBack = (blocker: CombatCreature, attacker: CombatCreature): number =>
  (attacker.keywords.has("deathtouch") ? Math.min(1, Math.max(0, blocker.lethal)) : Math.max(0, blocker.lethal)) * (attacker.times ?? 1);

/** Whether `on`, blocking `attacker`, kill it in the first combat damage
 * step: one of them alone, or their damage together. */
function diesFirst(attacker: CombatCreature, on: readonly CombatCreature[]): boolean {
  const strikers = on.filter(strikesFirst);
  return (
    strikers.some((b) => killsFirst(b, attacker)) ||
    (!attacker.keywords.has("indestructible") && strikers.length > 1 && strikers.reduce((sum, b) => sum + Math.max(0, b.damage), 0) >= attacker.lethal)
  );
}

/** The combat damage an attacker deals the player: in the step first and
 * double strikers deal theirs in, and in the one after (rule 510.4). */
type DamageBySteps = readonly [first: number, then: number];

/** {@link poisonGiven}, a double striker's toxic only for the steps it gets
 * damage past its blockers in. */
const poisonBySteps = (attacker: CombatCreature, [first, then]: DamageBySteps): number =>
  attacker.keywords.has("infect") ? first + then : (attacker.toxic ?? 0) * (Number(first > 0) + Number(then > 0));

/** What `attacker` deals the player with `on` blocking it: nothing without
 * trample, else what their {@link holdsBack} leaves of each step's damage.
 * First strikers that kill it stop what it would deal in the second step:
 * a Ghalta blocked by Glissa Sunslayer, a 3/3 with first strike and
 * deathtouch, tramples over for nothing (rules 510.4, 704.5h). */
function damagePast(attacker: CombatCreature, on: readonly CombatCreature[]): DamageBySteps {
  const hit = Math.max(0, attacker.damage);
  const first = strikesFirst(attacker) ? hit : 0;
  const then = first > 0 && !attacker.keywords.has("double-strike") ? 0 : hit;
  if (on.length < fewestBlockers(attacker)) return [first, then];
  const held = attacker.assignsPastBlockers === true
    ? 0
    : attacker.keywords.has("trample")
      ? on.reduce((sum, b) => sum + holdsBack(b, attacker), 0)
      : Infinity;
  return [Math.max(0, first - held), diesFirst(attacker, on) ? 0 : Math.max(0, then - Math.max(0, held - first))];
}

/** Menace takes two (rule 702.111b). */
const fewestBlockers = (attacker: CombatCreature): number => (attacker.keywords.has("menace") ? 2 : 1);

/**
 * `untapped` as blockers of `attackers`, and which of them each attacker may
 * be blocked by. One that can block several attackers at once is there again
 * for each more, after all the others, so that places in `untapped` are kept.
 * There again it isn't a second creature: it can't help with menace, and a
 * second trampler has nothing more to assign it (rule 702.19b).
 */
function couldBlock(
  attackers: readonly CombatCreature[],
  untapped: readonly CombatCreature[],
): { readonly blockers: readonly CombatCreature[]; readonly legal: readonly (readonly number[])[] } {
  const again = untapped.flatMap((b) =>
    b.extraBlocks === undefined ? [] : Array<CombatCreature>(Math.min(b.extraBlocks, Math.max(0, attackers.length - 1))).fill(b),
  );
  const blockers = again.length === 0 ? untapped : [...untapped, ...again];
  const legal = attackers.map((attacker) => {
    const all = attacker.keywords.has("menace") || attacker.keywords.has("trample") ? untapped.length : blockers.length;
    const by: number[] = [];
    for (let i = 0; i < all; i += 1) if (canBlock(blockers[i], attacker)) by.push(i);
    return by;
  });
  return { blockers, legal };
}

/** How many attackers each blocker could block (`legal`: the blockers each
 * attacker may be blocked by), as a lookup: counted once, not in every
 * comparison of the sort that reads it — a rescan of every attacker's list
 * each time, seconds a turn on a board of a hundred attackers (2026-11-29). */
function usefulnessOf(blockers: number, legal: readonly (readonly number[])[]): (b: number) => number {
  const useful = new Array<number>(blockers).fill(0);
  for (const l of legal) for (const b of l) useful[b] += 1;
  return (b) => useful[b];
}

/** The blocks a defending player makes ({@link blocksAgainst}). */
interface Blocks {
  /** The damage each attacker it costs anything to let through still deals the
   * player, by its place among the attackers. */
  readonly past: ReadonlyMap<number, number>;
  /** The attackers blocked. */
  readonly blocked: readonly number[];
  /** The blockers in front of nothing. */
  readonly free: ReadonlySet<number>;
  /** The life those with lifelink gain by their blocks. */
  readonly gained: number;
}

/**
 * The blocks of a player who would lose the least by them, `cost` being what
 * an attacker's damage to that player costs them: the damage, or the poison
 * counters it gives.
 *
 * Greedy rather than an exact assignment: the attackers that would cost the
 * most are blocked first (ties to the one with fewer legal blockers), and each
 * takes the blocker useful against the fewest other attackers — so a reach
 * creature is saved for a flyer when a ground blocker would do. A trampler
 * takes the one with the most toughness instead, since only what's lethal to
 * it holds it back (`lethal`: toughness, or power under Zilortha), and the
 * blockers left over at the end join against the tramplers still getting
 * through. Menace needs two. Close to exact at the board sizes that come up.
 *
 * `dying`, when given, is filled with the blockers the blocks lose: each
 * one the attacker it blocks deals lethal damage to (deathtouch: any), in
 * the order they were chosen, unless indestructible.
 */
function blocksAgainst(
  attackers: readonly CombatCreature[],
  blockers: readonly CombatCreature[],
  legal: readonly (readonly number[])[],
  cost: (attacker: CombatCreature, dealt: number) => number,
  dying?: Set<number>,
): Blocks {
  const free = new Set(blockers.map((_, i) => i));
  const unblocked = attackers.map((attacker) => cost(attacker, unblockedDamage(attacker)));
  const order = attackers
    .map((_, i) => i)
    .filter((i) => unblocked[i] > 0)
    .sort((x, y) => unblocked[y] - unblocked[x] || legal[x].length - legal[y].length);
  const usefulness = usefulnessOf(blockers.length, legal);

  let gained = 0;
  const blocked: number[] = [];
  // What each attacker still gets through, and for a blocked trampler the
  // damage it has left for a blocker that joins.
  const past = new Map<number, number>();
  for (const index of order) {
    const attacker = attackers[index];
    const full = unblockedDamage(attacker);
    const trample = attacker.keywords.has("trample");
    const needed = fewestBlockers(attacker);
    const available = legal[index]
      .filter((b) => free.has(b))
      .sort((x, y) =>
        trample
          ? blockers[y].lethal - blockers[x].lethal
          : usefulness(x) - usefulness(y) || blockers[x].lethal - blockers[y].lethal,
      );

    let through = full;
    if (available.length >= needed && attacker.assignsPastBlockers !== true) {
      const chosen = available.slice(0, needed);
      // Blocking only stops a trampler's damage up to what's lethal to the
      // blockers (702.19b): their toughness, or their power under Zilortha,
      // and 1 each from a source with deathtouch (702.2c).
      const absorbed = chosen.reduce((sum, b) => sum + holdsBack(blockers[b], attacker), 0);
      const excess = trample ? Math.max(0, full - absorbed) : 0;
      // Worth spending the blockers only if they actually stop something.
      if (cost(attacker, excess) < unblocked[index]) {
        let left = full;
        for (const b of chosen) {
          free.delete(b);
          gained += lifelinkGain(blockers[b], attacker);
          // The blockers the attacker's damage kills, in the order chosen.
          const kills = attacker.keywords.has("deathtouch") ? 1 : Math.max(1, blockers[b].lethal);
          if (dying !== undefined && left >= kills && !blockers[b].keywords.has("indestructible")) dying.add(b);
          left -= kills;
        }
        blocked.push(index);
        through = excess;
      }
    }
    past.set(index, through);
  }
  // **Blockers left over join against a trampler still getting through**, the
  // sturdiest first: each takes its own toughness off what does. One blocker
  // each, a 14/7 trampler read as 10 damage past a board with ten more to
  // put in front of it, and the line that had made them was refused as
  // leaving us dead (`bot:regret`, The Necrobloom's turn 40, 2026-12-17). Or
  // block it together where one alone stopped nothing: a toxic trampler gives
  // all its counters for a single damage (rule 702.164c).
  for (const index of order) {
    let left = past.get(index) ?? 0;
    const attacker = attackers[index];
    if (left <= 0 || free.size === 0 || !attacker.keywords.has("trample") || attacker.assignsPastBlockers === true) continue;
    const able = legal[index]
      .filter((b) => free.has(b) && blockers[b].lethal > 0)
      .sort((x, y) => blockers[y].lethal - blockers[x].lethal);
    if (!blocked.includes(index) && able.length < (attacker.keywords.has("menace") ? 2 : 1)) continue;
    const joining: number[] = [];
    let after = left;
    for (const b of able) {
      if (after <= 0) break;
      joining.push(b);
      after -= holdsBack(blockers[b], attacker);
    }
    if (cost(attacker, Math.max(0, after)) >= cost(attacker, left)) continue;
    for (const b of joining) {
      const held = holdsBack(blockers[b], attacker);
      free.delete(b);
      gained += lifelinkGain(blockers[b], attacker);
      if (dying !== undefined && left >= held && !blockers[b].keywords.has("indestructible")) dying.add(b);
      left -= held;
    }
    if (!blocked.includes(index)) blocked.push(index);
    past.set(index, Math.max(0, left));
  }
  return { past, blocked, free, gained };
}

/**
 * The least damage `attackers` are guaranteed to deal to a player defending
 * with `blockers`, who blocks to take as little as possible
 * ({@link blocksAgainst}, which also fills `dying`).
 *
 * Blockers with lifelink gain their controller life as they deal damage
 * (`gained`), and one left over joins a block already made for that alone.
 * Ten 1/1 lifelink Soldiers in front of seventeen attackers read as dead at
 * 12 life without it, and so "dead either way": the bot tapped eight of them
 * for Nullmage Shepherd and died to the attack (a watched game, 2026-11-15).
 *
 * The poison is the same question asked of poison: the fewest counters they are
 * sure to give a player who blocks against those first. The blocks differ:
 * sixteen 1/1s with toxic 1 beside one 8/8 are sixteen blocks to make on poison
 * and one on life. On 199 life, a bot read sixteen toxic Mites as 15 damage to
 * shrug off and died on ten poison (the tooling precons, 2026-11-16). Counted by
 * a copy of the blocks, it missed what they had learned since: ten 1/1s in
 * front of Blightsteel Colossus read as one, and ten poison (2026-12-23).
 */
export function damageThrough(
  given: readonly CombatCreature[],
  untapped: readonly CombatCreature[],
  dying?: Set<number>,
): DamageThrough {
  // As they attack: with what their own attack triggers add (`asAttacker`).
  const attackers = given.some((a) => (a.attackBonus ?? 0) > 0) ? given.map(asAttacker) : given;
  const { blockers, legal } = couldBlock(attackers, untapped);
  const { past, blocked, free, gained: byBlocks } = blocksAgainst(attackers, blockers, legal, (_attacker, dealt) => dealt, dying);
  let damage = 0;
  let gained = byBlocks;
  let firstStrikeThrough = false;
  const commanderDamage = new Map<ObjectId, number>();
  for (const [index, through] of past) {
    const attacker = attackers[index];
    damage += lifeLost(attacker, through);
    if (through > 0 && strikesFirst(attacker)) firstStrikeThrough = true;
    // Counted as combat damage dealt, infect or not (rule 903.10a).
    if (attacker.isCommander && through > 0) {
      commanderDamage.set(attacker.id, (commanderDamage.get(attacker.id) ?? 0) + through);
    }
  }
  // A lifelink blocker with nothing left to stop joins a block for its life.
  if (blocked.length > 0 && !firstStrikeThrough) {
    for (const b of free) {
      if (!blockers[b].keywords.has("lifelink")) continue;
      let best = 0;
      for (const index of blocked) {
        if (legal[index].includes(b)) best = Math.max(best, lifelinkGain(blockers[b], attackers[index]));
      }
      gained += best;
    }
  }
  const through: DamageThrough =
    gained > 0 && !firstStrikeThrough ? { damage, commanderDamage, gained } : { damage, commanderDamage };
  if (!attackers.some((attacker) => poisonGiven(attacker, 1) > 0)) return through;
  let poison = 0;
  for (const [index, dealt] of blocksAgainst(attackers, blockers, legal, poisonGiven).past) poison += poisonGiven(attackers[index], dealt);
  return poison > 0 ? { ...through, poison } : through;
}

/** One set of blocks in the making: the creatures blocking each attacker so
 * far, and the blockers still free. */
interface BlockPlan {
  readonly attackers: readonly CombatCreature[];
  readonly blockers: readonly CombatCreature[];
  /** The blockers each attacker may be blocked by. */
  readonly legal: readonly (readonly number[])[];
  readonly on: CombatCreature[][];
  readonly free: Set<number>;
}

const emptyPlan = (attackers: BlockPlan["attackers"], blockers: BlockPlan["blockers"], legal: BlockPlan["legal"]): BlockPlan => ({
  attackers,
  blockers,
  legal,
  on: attackers.map(() => []),
  free: new Set(blockers.keys()),
});

/** What `dealt` combat damage from `attacker` costs the player it hits, in
 * one kind: life ({@link lifeLost}), poison counters ({@link poisonBySteps}) or
 * a commander's damage. */
type DamageCost = (attacker: CombatCreature, dealt: DamageBySteps) => number;

/**
 * Blocks made against one kind of cost, and what the attackers still come to
 * in it: whatever costs the most for each blocker that stops it is blocked
 * first, then those left over join in front of the tramplers still getting
 * through, until it is down to `most`. The blockers not needed stay free, for
 * the next kind ({@link attackKills}).
 *
 * No blocker is spent where it saves nothing. One point of damage past them
 * gives all of a toxic trampler's poison (rule 702.164c), so it is blocked by
 * enough to hold the whole of it, or by none. With one blocker each,
 * Contaminant Grafter, a 5/5, had killed a player on nine poison counters with
 * three untapped creatures (kept game T8URU-1, turn 27).
 */
function holdTo({ attackers, blockers, legal, on, free }: BlockPlan, most: number, cost: DamageCost): number {
  let total = attackers.reduce((sum, attacker, i) => sum + cost(attacker, damagePast(attacker, on[i])), 0);
  if (total <= most) return total;
  const usefulness = usefulnessOf(blockers.length, legal);
  // The blockers `i` would take and what they stop: as few as stop any of its
  // cost, or with `all` as stop the whole. `null` for none.
  const blocksOn = (i: number, all: boolean): { readonly by: readonly number[]; readonly stopped: number } | null => {
    const attacker = attackers[i];
    const before = cost(attacker, damagePast(attacker, on[i]));
    if (before === 0) return null;
    const needed = Math.max(1, fewestBlockers(attacker) - on[i].length);
    const there = legal[i].filter((b) => free.has(b));
    if (attacker.keywords.has("trample") || attacker.assignsPastBlockers === true) {
      // What each alone lets past, the least first: a wall, or a first
      // striker that kills it.
      const past = new Map(there.map((b) => [b, damagePast(attacker, [blockers[b]]).reduce((sum, dealt) => sum + dealt)]));
      there.sort((x, y) => past.get(x)! - past.get(y)! || blockers[x].lethal - blockers[y].lethal);
    } else {
      there.sort((x, y) => usefulness(x) - usefulness(y) || blockers[x].lethal - blockers[y].lethal);
    }
    const by: number[] = [];
    const now = [...on[i]];
    let stopped = 0;
    for (const b of there) {
      if (by.length >= needed && stopped > 0 && (!all || stopped === before || total - stopped <= most)) break;
      by.push(b);
      now.push(blockers[b]);
      stopped = before - cost(attacker, damagePast(attacker, now));
    }
    return by.length >= needed && stopped > 0 ? { by, stopped } : null;
  };
  const order = attackers
    .flatMap((_, i) => {
      const first = blocksOn(i, false);
      return first === null ? [] : [{ i, each: first.stopped / first.by.length }];
    })
    .sort((x, y) => y.each - x.each || legal[x.i].length - legal[y.i].length);
  for (const all of [false, true]) {
    for (const { i } of order) {
      if (total <= most) return total;
      const blocks = blocksOn(i, all);
      if (blocks === null) continue;
      for (const b of blocks.by) {
        free.delete(b);
        on[i].push(blockers[b]);
      }
      total -= blocks.stopped;
    }
  }
  return total;
}

/**
 * The life a plan leaves a player on `life`, with what their lifelink
 * blockers gain them (rule 702.15b), each in the step it deals its damage in
 * (510.4): what one without first strike gains comes too late for a player
 * the first strikers kill. One with nothing left to stop joins a block for
 * the life alone.
 */
function lifeLeft({ attackers, blockers, legal, on, free }: BlockPlan, life: number): number {
  let first = life;
  let then = 0;
  const gain = (blocker: CombatCreature, gained: number): void => {
    if (strikesFirst(blocker)) first += gained;
    if (!strikesFirst(blocker) || blocker.keywords.has("double-strike")) then += gained;
  };
  attackers.forEach((attacker, i) => {
    const past = damagePast(attacker, on[i]);
    first -= lifeLost(attacker, past[0]);
    then -= lifeLost(attacker, past[1]);
    if (on[i].length >= fewestBlockers(attacker)) for (const blocker of on[i]) gain(blocker, lifelinkGain(blocker, attacker));
  });
  for (const b of free) {
    if (!blockers[b].keywords.has("lifelink")) continue;
    const joins = attackers.filter((attacker, i) => legal[i].includes(b) && on[i].length + 1 >= fewestBlockers(attacker));
    gain(blockers[b], Math.max(0, ...joins.map((attacker) => lifelinkGain(blockers[b], attacker))));
  }
  return first <= 0 ? first : first + then;
}

/**
 * Does `through` kill `defender` — on life, on 21 damage from any one
 * commander counting what they've already taken, or on ten poison counters
 * counting the ones they have (rule 704.5c), where they can get any (Solemnity;
 * Melira, Sylvok Outcast)? `margin` is life the defender is assumed to find
 * from somewhere (a trick, a blocker from hand); poison is counted to the
 * counter.
 */
export function isLethal(
  state: GameState,
  registry: CardRegistry,
  defender: PlayerId,
  through: DamageThrough,
  margin = 0,
): boolean {
  const p = state.players[defender];
  if (p === undefined || p.hasLost) return false;
  if (through.damage - (through.gained ?? 0) >= p.life + margin) return true;
  for (const [commander, amount] of through.commanderDamage) {
    if ((p.commanderDamageTaken[commander] ?? 0) + amount >= COMMANDER_DAMAGE_LETHAL) return true;
  }
  const poison = through.poison ?? 0;
  return (
    poison > 0 &&
    (p.counters.poison ?? 0) + poison >= POISON_LETHAL &&
    !playerCantGetCounters(state, registry, defender, "poison")
  );
}

/**
 * Whether `given`, attacking `defender`, kill them however they block with
 * `untapped`: on life, by 21 from one commander or by ten poison counters.
 *
 * {@link damageThrough}'s blocks keep the most life, and nobody blocks for
 * life with a commander about to kill them: on 19 from Isamaru, their one Hill
 * Giant goes in front of it and not of the Craw Wurm beside it. So where those
 * blocks lose, the ones such a player makes are tried too: against each
 * commander, as few as hold it under 21, then against poison, then for life
 * with who is left. Both bots took that Isamaru for a kill and sent everything
 * (2026-12-23). And where there are few enough ways to block, every one is
 * ({@link anyBlocks}): of the kills called on random boards of up to four a
 * side, the engine playing out all the blocks, one in eleven wasn't there by
 * the first alone, one in 120 by both, and none by all.
 *
 * Nor does it kill a player it can't ({@link attackCantKill}): four times in
 * one kept game a team went for the last 3 life of a player with Platinum
 * Emperion (NHUCG-1, from turn 32).
 */
export function attackKills(
  state: GameState,
  registry: CardRegistry,
  defender: PlayerId,
  given: readonly CombatCreature[],
  untapped: readonly CombatCreature[],
): boolean {
  if (!isLethal(state, registry, defender, unblockedThrough(given))) return false;
  if (!isLethal(state, registry, defender, damageThrough(given, untapped))) return false;
  const harmless = attackCantKill(state, registry, defender);
  if (harmless === "all") return false;
  const { commanderDamageTaken, counters } = state.players[defender];
  const life = harmless === "life" ? Infinity : state.players[defender].life;
  const poison = playerCantGetCounters(state, registry, defender, "poison") ? -Infinity : (counters.poison ?? 0);
  const attackers = given.map(asAttacker);
  const { blockers, legal } = couldBlock(attackers, untapped);
  const plan = emptyPlan(attackers, blockers, legal);
  const total = ([first, then]: DamageBySteps): number => first + then;
  for (const { id, isCommander } of attackers) {
    if (!isCommander) continue;
    const left = COMMANDER_DAMAGE_LETHAL - (commanderDamageTaken[id] ?? 0);
    holdTo(plan, left - 1, (attacker, dealt) => (attacker.id === id ? total(dealt) : 0));
  }
  holdTo(plan, POISON_LETHAL - poison - 1, poisonBySteps);
  holdTo(plan, life - 1, (attacker, dealt) => lifeLost(attacker, total(dealt)));
  const lives = (): boolean => {
    const past = attackers.map((attacker, i) => damagePast(attacker, plan.on[i]));
    return (
      attackers.every(({ id, isCommander }, i) => !isCommander || (commanderDamageTaken[id] ?? 0) + total(past[i]) < COMMANDER_DAMAGE_LETHAL) &&
      poison + attackers.reduce((sum, attacker, i) => sum + poisonBySteps(attacker, past[i]), 0) < POISON_LETHAL &&
      lifeLeft(plan, life) > 0
    );
  };
  return !lives() && !anyBlocks(plan, lives);
}

/** The most ways to block that {@link anyBlocks} tries: four blockers that can
 * each block any of four attackers have 256. */
const BLOCKS_TRIED = 300;

/** Whether `lives` of any way to block, each blocker in front of one attacker
 * it may block, as leaving one out stops nothing more. `false` unasked where
 * there are more than {@link BLOCKS_TRIED}. */
function anyBlocks({ blockers, legal, on, free }: BlockPlan, lives: () => boolean): boolean {
  const each = blockers.map((blocker) => ({ blocker, may: [] as number[] }));
  legal.forEach((by, i) => by.forEach((b) => each[b].may.push(i)));
  const able = each.filter(({ may }) => may.length > 0);
  if (able.reduce((ways, { may }) => ways * may.length, 1) > BLOCKS_TRIED) return false;
  free.clear();
  for (const blocking of on) blocking.length = 0;
  const from = (n: number): boolean =>
    n === able.length
      ? lives()
      : able[n].may.some((i) => {
          on[i].push(able[n].blocker);
          const found = from(n + 1);
          on[i].pop();
          return found;
        });
  return from(0);
}

/** The steps of a turn in which its player's attack is still to be declared. */
export const ATTACK_TO_COME: ReadonlySet<string> = new Set(["untap", "upkeep", "draw", "precombat-main", "begin-combat"]);

/**
 * The generic mana each creature costs its controller to attack `player`
 * (rule 508.1h): Ghostly Prison's and Windborn Muse's {2}, Sphere of
 * Safety's {X}, added up. Only a tax paid in mana alone: one with a life or
 * Phyrexian part is left out, as is a temporary one (a player effect).
 */
export function attackTaxAt(state: GameState, registry: CardRegistry, player: PlayerId): number {
  let tax = 0;
  for (const id of state.zones.shared.battlefield) {
    const source = state.objects[id];
    if (source === undefined || source.controller !== player) continue;
    const name = rulesTextName(source);
    if (!registry.has(name)) continue;
    const statics = registry.get(name).static;
    if (!statics.some((s) => s.attackTax !== undefined)) continue;
    if (hasLostAbilities(state, registry, source)) continue;
    for (const s of statics) {
      const t = s.attackTax;
      if (t === undefined || t.life !== undefined || t.phyrexian !== undefined || t.covers === "planeswalkers") continue;
      if (s.condition !== undefined && !staticConditionMet(state, registry, source, s.condition)) continue;
      const generic = t.generic ?? 0;
      tax += typeof generic === "number" ? generic : countValue(generic, state, registry, player, id);
    }
  }
  return tax;
}

/** The mana `controller` could pay an attack tax with on its next turn: the
 * most its permanents come to, once untapped (`manaOnBoard`). Kept with the
 * swing back's other reads, which ask it of each opponent more than once. */
export function manaToAttackWith(state: GameState, registry: CardRegistry, controller: PlayerId): number {
  return computedCacheMemo(`mana-to-attack:${controller}`, () =>
    manaOnBoard(state, registry, controller, { nextTurn: true, most: true }),
  );
}

/**
 * How many of `attackers` their controller can pay `tax` for, the hardest
 * hitters kept: all the mana it could make on its next turn
 * ({@link manaToAttackWith}) spent on the attack. The generous reading, so a
 * board is called safe behind a tax only when it is.
 */
export function payableAttackers(
  state: GameState,
  registry: CardRegistry,
  attackers: readonly CombatCreature[],
  controller: PlayerId,
  tax: number,
): CombatCreature[] {
  if (tax <= 0 || attackers.length === 0) return [...attackers];
  const most = Math.floor(manaToAttackWith(state, registry, controller) / tax);
  if (most >= attackers.length) return [...attackers];
  const worth = (c: CombatCreature): number => c.damage * (c.keywords.has("double-strike") ? 2 : 1);
  return [...attackers].sort((a, b) => worth(b) - worth(a)).slice(0, most);
}

/**
 * `opponent`'s commanders in the command zone that it can pay for on its
 * next turn, commander tax and all, with every land and mana permanent it
 * has and one land more: each with the face its mana reaches (Slicer's
 * cheaper back face for More Than Meets the Eye when the front is out of
 * reach), and the mana it would have left.
 */
function commandersCastable(state: GameState, registry: CardRegistry, opponent: PlayerId): ComingCommander[] {
  const out: ComingCommander[] = [];
  let mana: number | null = null;
  for (const id of state.zones.shared.command) {
    const object = state.objects[id];
    if (object === undefined || !object.isCommander || object.owner !== opponent) continue;
    if (!registry.has(object.cardName)) continue;
    const front = registry.get(object.cardName);
    if (front.manaCost === null) continue;
    mana ??= manaToAttackWith(state, registry, opponent) + 1;
    const tax = 2 * (state.players[opponent].commanderCastCounts[object.cardName] ?? 0);
    const backName = front.moreThanMeetsTheEye !== undefined ? front.faces?.[1] : undefined;
    const spare = mana - manaValue(parseManaCost(front.manaCost)) - tax;
    const converted = backName === undefined ? -1 : mana - manaValue(parseManaCost(front.moreThanMeetsTheEye!.cost)) - tax;
    if (spare >= 0) out.push({ id, face: front, spare });
    else if (converted >= 0 && registry.has(backName!)) out.push({ id, face: registry.get(backName!), spare: converted });
  }
  return out;
}

/** What a commander on its way back does to the creatures its controller
 * already has out, of the statics the swing reads. */
interface ComingStatic {
  readonly byToughness?: "always" | "if-toughness-greater";
  readonly defendersAttack?: true;
  readonly withKeyword?: Keyword;
  readonly withoutKeyword?: Keyword;
}

/**
 * The statics of `coming`, an opponent's commanders on their way back
 * ({@link commandersCastable}), that change what its other creatures do in
 * combat: damage assigned by toughness, and attacking despite defender, over
 * "creatures you control" or every creature (Felothar the Steadfast, Arcades,
 * the Strategist, Doran, the Siege Tower). Cast before combat, they hold for
 * that turn's attack, haste or none.
 *
 * The count of what could swing back read the battlefield alone, where a
 * wall has no power. A Lathliss seat on 8 life killed Felothar on its own
 * turn and read the four creatures left behind as no threat; Felothar came
 * back two turns later, on ten mana, and three of them dealt 13 (a kept live
 * game, BHWWH turns 33-35, 2026-12-19). A static narrowed in a way a
 * creature here doesn't show (a subtype, a counter, tokens only) or under a
 * condition other than "your turn" is left out.
 */
function comingStatics(coming: readonly ComingCommander[]): readonly ComingStatic[] {
  const out: ComingStatic[] = [];
  for (const { face } of coming) {
    for (const ability of face.static) {
      const affects = ability.affects;
      if (affects === undefined || (affects.scope !== "creatures-you-control" && affects.scope !== "all-creatures")) continue;
      if (affects.subtype !== undefined || affects.chosenColorOnly === true) continue;
      if (affects.scope === "creatures-you-control" && (affects.withCounter !== undefined || affects.tokenOnly === true)) continue;
      const condition = ability.condition as { readonly kind?: unknown } | undefined;
      if (condition !== undefined && condition.kind !== "your-turn") continue;
      const byToughness = ability.combatDamageByToughness;
      const defendersAttack = ability.canAttackAsThoughNoDefender === true;
      if (byToughness === undefined && !defendersAttack) continue;
      out.push({
        ...(byToughness !== undefined ? { byToughness } : {}),
        ...(defendersAttack ? { defendersAttack: true as const } : {}),
        ...(affects.withKeyword !== undefined ? { withKeyword: affects.withKeyword } : {}),
        ...(affects.scope === "all-creatures" && affects.withoutKeyword !== undefined
          ? { withoutKeyword: affects.withoutKeyword }
          : {}),
      });
    }
  }
  return out;
}

/** `creature` as it attacks with `statics` in force ({@link comingStatics}):
 * the damage it assigns, and whether it can attack at all. */
function underComing(creature: CombatCreature, statics: readonly ComingStatic[]): CombatCreature {
  let damage = creature.damage;
  let pastDefender = false;
  for (const s of statics) {
    if (s.withKeyword !== undefined && !creature.keywords.has(s.withKeyword)) continue;
    if (s.withoutKeyword !== undefined && creature.keywords.has(s.withoutKeyword)) continue;
    if (s.byToughness === "always" || (s.byToughness === "if-toughness-greater" && creature.toughness > creature.power)) {
      damage = creature.toughness * (creature.times ?? 1);
    }
    if (s.defendersAttack === true) pastDefender = true;
  }
  const canAttack =
    damage > 0 &&
    creature.cantAttack !== true &&
    (creature.canAttack || !creature.keywords.has("defender") || pastDefender);
  return damage === creature.damage && canAttack === creature.canAttack ? creature : { ...creature, damage, canAttack };
}

/**
 * Those of `coming`, `opponent`'s commanders it can pay for on its next turn
 * ({@link commandersCastable}), that will attack from the command zone: a
 * creature with haste. As printed: no Equipment, no counters.
 *
 * A commander that has been dealt with is still on its way back. A seat at
 * 15 commander damage from Slicer, Slicer in the command zone and its owner
 * on six lands, tapped its only blocker and took the last 6 a turn later (a
 * kept live game, 8WNCA-2 turn 21, 2026-11-22).
 */
function commandersToCome(
  state: GameState,
  registry: CardRegistry,
  opponent: PlayerId,
  coming: readonly ComingCommander[],
): CombatCreature[] {
  const out: CombatCreature[] = [];
  for (const { id, face } of coming) {
    if (!face.keywords.includes("haste")) continue;
    // A creature, or one on its controller's turn (the back face's living metal).
    const attacks = face.types.includes("creature") || face.static.some((s) => s.addTypes?.includes("creature") === true);
    if (!attacks) continue;
    const power = typeof face.power === "number" ? face.power : 0;
    const toughness = typeof face.toughness === "number" ? face.toughness : 0;
    if (power <= 0) continue;
    out.push({
      id,
      power,
      toughness,
      damage: power,
      lethal: toughness,
      keywords: new Set(face.keywords),
      colors: new Set(face.colors),
      types: face.types,
      protectionColors: new Set(),
      protectionTypes: new Set(),
      canBlock: false,
      canAttack: true,
      isCommander: true,
      controllerLands: landTypesControlledBy(state, registry, opponent),
      controller: opponent,
    });
  }
  return out;
}

/** The steps of a combat phase: the second main phase is still to come. */
const COMBAT_STEPS: ReadonlySet<string> = new Set([
  "begin-combat",
  "declare-attackers",
  "declare-blockers",
  "combat-damage",
  "end-combat",
]);

/**
 * The creature cards in `me`'s hand it can cast in its second main phase
 * with the untapped lands and noncreature mana permanents it has now, as
 * blockers for the swing back: as many as that mana pays for, the cheapest
 * first. Read narrowly, so a board is never called safer than it is: each
 * source a single mana, a creature's mana (it may be summoning sick) left out,
 * and only a plain cost (no {X}, hybrid, Phyrexian, snow or {C}) with a
 * printed power and toughness.
 *
 * Without it, a seat on 4 life read its board as lost whatever stayed home,
 * three blockers against six attackers, and raced for 19 short; the Setessan
 * Champion in hand, cast after combat, was the fourth blocker and the game
 * (a random-deck hunt, 2026-12-11, `docs/bot-misplays.md`).
 */
export function blockersInHand(state: GameState, registry: CardRegistry, me: PlayerId): CombatCreature[] {
  const hand = state.zones.perPlayer[me]?.hand ?? [];
  if (hand.length === 0) return [];
  const sources: Set<Color>[] = [];
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || object.controller !== me || object.tapped) continue;
    const c = computeCharacteristics(state, registry, id);
    if (c.types.includes("creature")) continue;
    const name = rulesTextName(object);
    const makes = c.types.includes("land") || (registry.has(name) && registry.get(name).activated.some(isManaAbility));
    if (!makes) continue;
    const colors = creatureManaColors(state, registry, id);
    for (let i = 0; i < (object.stackCount ?? 1); i += 1) sources.push(colors);
  }
  if (sources.length === 0) return [];
  const candidates: { id: ObjectId; def: ReturnType<CardRegistry["get"]>; cost: ReturnType<typeof parseManaCost>; value: number }[] = [];
  for (const id of hand) {
    const object = state.objects[id];
    if (object === undefined || !registry.has(object.cardName)) continue;
    const def = registry.get(object.cardName);
    if (!def.types.includes("creature") || def.types.includes("land") || def.manaCost === null) continue;
    if (typeof def.power !== "number" || typeof def.toughness !== "number") continue;
    const cost = parseManaCost(def.manaCost);
    if (cost.x > 0 || cost.hybrid.length > 0 || cost.snow > 0 || cost.colorless > 0) continue;
    candidates.push({ id, def, cost, value: manaValue(cost) });
  }
  candidates.sort((a, b) => a.value - b.value || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const used = new Array<boolean>(sources.length).fill(false);
  const out: CombatCreature[] = [];
  const controllerLands = landTypesControlledBy(state, registry, me);
  for (const { id, def, cost, value } of candidates) {
    if (value > used.filter((u) => !u).length) break;
    // Each coloured pip from a source that makes its colour, the sources that
    // make the fewest colours first; the generic part from any left.
    const taken: number[] = [];
    let paid = true;
    for (const [color, n] of Object.entries(cost.colored) as [Color, number][]) {
      for (let k = 0; k < n; k += 1) {
        let best = -1;
        for (let i = 0; i < sources.length; i += 1) {
          if (used[i] || taken.includes(i) || !sources[i].has(color)) continue;
          if (best < 0 || sources[i].size < sources[best].size) best = i;
        }
        if (best < 0) {
          paid = false;
          break;
        }
        taken.push(best);
      }
      if (!paid) break;
    }
    if (!paid) continue;
    let generic = cost.generic;
    for (let i = 0; i < sources.length && generic > 0; i += 1) {
      if (used[i] || taken.includes(i)) continue;
      taken.push(i);
      generic -= 1;
    }
    if (generic > 0) continue;
    for (const i of taken) used[i] = true;
    const power = def.power as number;
    const toughness = def.toughness as number;
    out.push({
      id,
      power,
      toughness,
      damage: power,
      lethal: toughness,
      keywords: new Set(def.keywords),
      colors: new Set(def.colors),
      types: def.types,
      protectionColors: new Set(),
      protectionTypes: new Set(),
      canBlock: true,
      canAttack: false,
      isCommander: false,
      controllerLands,
      controller: me,
    });
  }
  return out;
}

/**
 * The swing back as the turns to come will find the board, not as it stands:
 * who attacks `me` with what, and what `me` has home to block with.
 *
 * - A creature **handed round the table** ({@link handedRound}) is in the
 *   swing of every opponent still to act, and never among `me`'s blockers:
 *   whoever holds it now, each of them holds it on their own turn. Never
 *   against its owner (Slicer is goaded by them, rule 701.15b; Alexios can't
 *   attack them). Counted once, on the side it stood, a seat at 9 commander
 *   damage from Slicer read two more attacks of 6 as none and tapped its only
 *   blocker; ten of the fourteen seats that died that way in one day's kept
 *   games had the hits to count (2026-11-22).
 * - A creature `me` controls only until end of turn (Act of Treason, a
 *   borrowed Slicer) is no blocker on a turn of `me`'s own: it's gone at
 *   cleanup, and back in its owner's swing.
 * - A permanent that is a creature only on its controller's turn (living
 *   metal) is among that controller's attackers.
 * - One `me` has goaded (rule 701.15b) is in no swing at `me` while there is
 *   another player for it to attack. Queen Marchesa's seat goaded the table
 *   with Disrupt Decorum and still kept a 1/1 token home from the two cards
 *   its Skullclamp would have drawn, as a blocker it couldn't spare (a game
 *   read by eye, 2026-12-22).
 * - A hasty commander in the command zone its owner can pay for
 *   ({@link commandersToCome}) is in its owner's swing, and, handed round,
 *   in the swing of each opponent who acts after its owner. Not one `me`
 *   holds an answer for, with the mana open (`answeredFromHand`).
 * - In `me`'s own combat, a creature card in its hand that its untapped
 *   lands pay for ({@link blockersInHand}) is among its blockers: the second
 *   main phase is still to come.
 */
function swingBack(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  lost: ReadonlySet<ObjectId> | "all" | undefined,
): { readonly blockers: CombatCreature[]; readonly attackersOf: (opponent: PlayerId) => CombatCreature[] } {
  const active = state.turnOrder[state.turn.activePlayerIndex];
  const myTurn = active === me;
  const roaming: CombatCreature[] = [];
  const returning = new Map<PlayerId, CombatCreature[]>();
  const leaving = new Set<ObjectId>();
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || state.players[object.controller]?.hasLost !== false) continue;
    // By the face that is up: a converted Slicer has no such trigger.
    const roams = handedRound(registry, rulesTextName(object));
    const borrowed = myTurn && object.controller === me && object.controlEndsAtCleanup && object.owner !== me;
    // Sacrificed or exiled at this turn's end step (`goneAtEndStep`): no
    // blocker of `me`'s on a turn of its own, and in no later swing of an
    // opponent's. The active opponent's is in the attack still to come.
    const fleeting =
      !roams && !borrowed && (myTurn || object.controller !== active) && goneAtEndStep(state, registry, object);
    if (fleeting) {
      leaving.add(id);
      continue;
    }
    if (!roams && !borrowed) continue;
    leaving.add(id);
    if (object.owner === me) continue;
    const creature = combatCreatures(state, registry, object.controller, false).find((c) => c.id === id);
    if (creature === undefined || !creature.canAttack) continue;
    if (roams) roaming.push(creature);
    else returning.set(object.owner, [...(returning.get(object.owner) ?? []), creature]);
  }
  const blockers =
    lost === "all"
      ? []
      : [
          ...combatCreatures(state, registry, me, true).filter((c) => !leaving.has(c.id) && (lost === undefined || !lost.has(c.id))),
          ...(myTurn && COMBAT_STEPS.has(state.turn.step) ? blockersInHand(state, registry, me) : []),
        ];
  // Behind an attack tax (Ghostly Prison), only as many as the opponent can
  // pay for come: a seat with Prison, Windborn Muse and seven mana read the
  // same eight creatures as before and cast neither (a kept live game,
  // 2026-11-22: it died with both in hand).
  const tax = attackTaxAt(state, registry, me);
  // Commanders on their way back, by the opponent who casts each; one that
  // is handed round then attacks under whoever acts after its owner too.
  const order = opponentsToAct(state, me);
  const castable = new Map(order.map((opponent) => [opponent, commandersCastable(state, registry, opponent)] as const));
  // Of those that change the swing, the ones we have an answer for don't.
  const felt = order.flatMap((opponent) =>
    (castable.get(opponent) ?? []).filter(
      (one) => comingStatics([one]).length > 0 || commandersToCome(state, registry, opponent, [one]).length > 0,
    ),
  );
  const answered = answeredFromHand(state, registry, me, felt);
  const toCome = (opponent: PlayerId): readonly ComingCommander[] => {
    const theirs = castable.get(opponent) ?? commandersCastable(state, registry, opponent);
    return answered.size === 0 ? theirs : theirs.filter(({ id }) => !answered.has(id));
  };
  const coming = new Map(order.map((opponent) => [opponent, commandersToCome(state, registry, opponent, toCome(opponent))] as const));
  const comingTo = (opponent: PlayerId): CombatCreature[] => {
    const at = order.indexOf(opponent);
    return order.flatMap((owner, i) => {
      const theirs = coming.get(owner) ?? [];
      if (i === at) return theirs;
      if (at < 0 || i > at) return [];
      return theirs.filter((c) => handedRound(registry, state.objects[c.id]?.cardName ?? ""));
    });
  };
  const others = state.turnOrder.filter((p) => p !== me && state.players[p]?.hasLost === false).length > 1;
  const attackersOf = (opponent: PlayerId): CombatCreature[] => {
    // With a commander on its way back, as its statics leave them.
    const statics = comingStatics(toCome(opponent));
    const theirs = combatCreatures(state, registry, opponent, false, true);
    const out = statics.length === 0 ? theirs : theirs.map((c) => underComing(c, statics));
    return payableAttackers(
      state,
      registry,
      [
        ...out.filter((c) => c.canAttack && !leaving.has(c.id) && !(others && goadersOf(state, registry, c.id).includes(me))),
        ...roaming,
        ...(returning.get(opponent) ?? []),
        ...comingTo(opponent),
      ],
      opponent,
      tax,
    );
  };
  return { blockers, attackersOf };
}

/** An extra combat that comes on this share of its controller's turns is one
 * to be ready for: a Combat Celebrant that can be exerted, a Port Razer that
 * has to connect. */
const COMES_AGAIN = 0.5;

/**
 * What `attackers`, all of `opponent`'s swing, get through `blockers` in a
 * whole turn: {@link damageThrough}, and once more for those that attack again
 * in each combat its permanents add (`attacksAgain`), past the blockers the
 * combats before leave alive. Added to `dying`, those that aren't.
 *
 * Counted as one combat, Aurelia, the Warleader's team of 12 power was no
 * danger at 18 life: the bot sent both its Craw Wurms and was dead to the
 * second (2026-12-28). Not one the opponent has to pay for: with Najeela's
 * five mana read as spent on us, an attack that killed a player was given up
 * as unsafe, 31 ± 5 points of win chance worse over 16 deals (4H47Q-4 turn 17).
 */
function throughInATurn(
  state: GameState,
  registry: CardRegistry,
  opponent: PlayerId,
  attackers: readonly CombatCreature[],
  blockers: readonly CombatCreature[],
  dying?: Set<number>,
): DamageThrough {
  const again = attacksAgain(state, registry, opponent, true);
  if (again === null) return damageThrough(attackers, blockers, dying);
  const gone = dying ?? new Set<number>();
  let all = damageThrough(attackers, blockers, gone);
  for (let more = 0; ; more += 1) {
    const next = attackers.filter((c) => (again.get(c.id) ?? 0) >= more + COMES_AGAIN);
    if (next.length === 0) return all;
    const home = [...blockers.keys()].filter((b) => !gone.has(b));
    const lost = new Set<number>();
    all = addedTo(all, damageThrough(next, home.map((b) => blockers[b]), lost));
    for (const b of lost) gone.add(home[b]);
  }
}

/**
 * Crackback: before `me` untaps again, every living opponent gets a turn. If
 * each swings every creature able to attack into the blockers `me` has
 * untapped right now, how much gets through?
 *
 * Blockers are reused across opponents — blocking doesn't tap — but not one
 * that dies blocking an earlier swing, and each
 * opponent's damage is weighted by `paranoia`, except the one whose turn is
 * next, which always counts in full: at a four-player table the others have
 * each other to attack as well. Commander damage is summed per commander.
 * A later opponent whose swing would kill `me` at the life the earlier
 * swings leave, as counted (life within `margin` of it, or 21 from one
 * commander), counts at least `killShot`: a player who can take an
 * elimination mostly does, whoever else is at the table.
 *
 * Both of those are the cautious reading, right for calling a board safe.
 * `cautious: false` is the older one, for calling a board lost (dead
 * whatever stays home, so race): blockers reused against every swing, and a
 * kill shot only one that kills alone at today's life. Read cautiously, the
 * bot took more boards for lost and raced on them (`bot:judge --kind
 * attacks`, 2026-12-09: three lines out of the game only under the new
 * answer, among them a seat on 9 that sent every token).
 *
 * `lost` are blockers to count as gone — ones a cost is about to tap or
 * sacrifice — or `"all"`, for the crackback with nothing left home.
 *
 * In another player's turn the opponents who have had their turn since `me`
 * last untapped are out of it: what is left is the turn's player, while its
 * attack is still to be declared ({@link ATTACK_TO_COME}), and the players
 * between it and `me`. On the turn of the player before `me`, with its
 * attack made, nothing is.
 */
export function crackback(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  paranoia: number,
  lost?: ReadonlySet<ObjectId> | "all",
  killShot: { readonly weight: number; readonly margin: number } = { weight: 0, margin: 0 },
  cautious = true,
): DamageThrough {
  let through: DamageThrough = { damage: 0, commanderDamage: new Map() };
  crackbackByOpponent(state, registry, me, paranoia, lost, killShot, cautious, (_opponent, sofar) => {
    through = sofar;
    return true;
  });
  return through;
}

/**
 * Whether the swing back kills `me`: the {@link crackback} by `weights`, the
 * later opponents' share and the kill shot, against our life less `reserve`
 * (`crackbackMargin`). What every "dead to the swing back" asks, v1's too: a
 * discard and v1's taps read it without the kill shot, so removal was thrown
 * away on a board the search it was part of called lost, and an only blocker
 * was tapped for a card with a player to come who had enough alone
 * (2026-12-23).
 *
 * `grown` scales what comes through up by `crackbackGrowth`, and `gained` is
 * life the play asked about gives us on the way. `lost` and `cautious` are
 * {@link crackback}'s.
 */
export function crackbackLethal(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  weights: EvalWeights,
  {
    grown = false,
    lost,
    reserve = weights.crackbackMargin,
    cautious = true,
    gained = 0,
  }: {
    readonly grown?: boolean;
    readonly lost?: ReadonlySet<ObjectId> | "all";
    readonly reserve?: number;
    readonly cautious?: boolean;
    readonly gained?: number;
  } = {},
): boolean {
  const killShot = { weight: weights.crackbackKillShot, margin: weights.crackbackMargin - gained };
  const through = crackback(state, registry, me, weights.crackbackParanoia, lost, killShot, cautious);
  const scale = grown ? 1 + weights.crackbackGrowth : 1;
  const scaled =
    scale === 1
      ? through
      : {
          ...through,
          damage: through.damage * scale,
          commanderDamage: new Map([...through.commanderDamage].map(([c, n]) => [c, n * scale] as const)),
          ...(through.poison !== undefined ? { poison: through.poison * scale } : {}),
        };
  return isLethal(state, registry, me, scaled, gained - reserve);
}

/**
 * `state` as it stands once `me`'s own turn is over: without the changes
 * "until end of turn" on its permanents, which the swing back never sees (a
 * creature pumped, a land animated, "can't block this turn"). The state
 * itself when there are none, or it isn't `me`'s turn. The safety check of a
 * planned line read an opponent's creature pumped six times this turn as a
 * 14/7 with deathtouch in the swing after it (2026-12-17).
 */
function pastOurTurn(state: GameState, me: PlayerId): GameState {
  if (state.turnOrder[state.turn.activePlayerIndex] !== me) return state;
  const changed = state.zones.shared.battlefield.filter((id) => state.objects[id]?.modifiers.some((m) => m.untilEndOfTurn) === true);
  if (changed.length === 0) return state;
  const objects = { ...state.objects };
  for (const id of changed) {
    const object = objects[id];
    if (object !== undefined) objects[id] = { ...object, modifiers: object.modifiers.filter((m) => !m.untilEndOfTurn) };
  }
  return { ...state, objects };
}

/** What `read` says of the board the swing back meets ({@link pastOurTurn}),
 * in one computed-value cache region of that board's own. Every count of the
 * swing back reads it: an animated Mutavault was nobody's blocker to the
 * crackback, and a blocker still to {@link opponentsLethalAlone} (2026-12-24). */
function onceOurTurnEnds<T>(state: GameState, me: PlayerId, read: (state: GameState) => T): T {
  const later = pastOurTurn(state, me);
  if (later === state) return withComputedCache(() => read(state), state);
  return suspendComputedCache(() => {
    invalidateComputedCache();
    return withComputedCache(() => read(later), later);
  });
}

/** The opponents whose attack is still to come before `me` untaps again, in
 * the order they act: every living one from a turn of our own; in another
 * player's turn, that player while its attack is still to be declared
 * ({@link ATTACK_TO_COME}) and the players between it and `me`. */
function opponentsToAct(state: GameState, me: PlayerId): PlayerId[] {
  const order = state.turnOrder.filter((p) => !state.players[p].hasLost);
  const mine = order.indexOf(me);
  const opponents = [...order.slice(mine + 1), ...order.slice(0, Math.max(0, mine))];
  const active = state.turnOrder[state.turn.activePlayerIndex];
  const acting = active === undefined ? -1 : opponents.indexOf(active);
  return acting >= 0 ? opponents.slice(ATTACK_TO_COME.has(state.turn.step) ? acting : acting + 1) : opponents;
}

/**
 * {@link crackback}'s sum, one opponent at a time in the order they act:
 * `each` is told the opponent whose swing was just added and the damage
 * through so far, and stops the count by returning `false`. An opponent
 * whose swing counts for nothing (no paranoia, no kill shot) is still told,
 * with the sum unchanged.
 *
 * Read in one computed-value cache region, as {@link swingFrom} and
 * {@link opponentsLethalAlone} are: each asks of one board that nothing
 * changes meanwhile, usually a look-ahead's that has ended, where no value is
 * kept. Without one, "who has goaded this creature" looked through the whole
 * battlefield for each creature that could swing, and each opponent's
 * permanents were worked out again for its mana and its attackers
 * (2026-12-23).
 */
function crackbackByOpponent(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  paranoia: number,
  lost: ReadonlySet<ObjectId> | "all" | undefined,
  killShot: { readonly weight: number; readonly margin: number },
  cautious: boolean,
  each: (opponent: PlayerId, sofar: DamageThrough) => boolean,
): void {
  onceOurTurnEnds(state, me, (state) => {
    const home = swingBack(state, registry, me, lost);
    const attackersOf = home.attackersOf;
    let blockers = home.blockers;
    const opponents = opponentsToAct(state, me);
    const harmless = damageCantKill(state, registry, me);

    let damage = 0;
    let gained = 0;
    let poison = 0;
    const commanderDamage = new Map<ObjectId, number>();
    const shared = Math.max(0, Math.min(1, paranoia));
    const killWeight = Math.max(0, Math.min(1, killShot.weight));
    // The one map throughout: `each` reads it as it stands, and the last
    // record told is the whole sum.
    const sofar = (): DamageThrough => ({
      damage,
      commanderDamage,
      ...(gained > 0 ? { gained } : {}),
      ...(poison > 0 ? { poison } : {}),
    });
    // A combat we can fog for nothing (Spore Frog) isn't counted: the worst.
    const fogs = freeFogs(state, registry, me);
    const fogged = new Set(
      fogs === 0
        ? []
        : opponents
            .map((opponent) => ({ opponent, hit: throughInATurn(state, registry, opponent, attackersOf(opponent), blockers).damage }))
            .filter(({ hit }) => hit > 0)
            .sort((a, b) => b.hit - a.hit)
            .slice(0, fogs)
            .map(({ opponent }) => opponent),
    );
    for (const [i, opponent] of opponents.entries()) {
      if (!fogged.has(opponent) && !(i > 0 && shared === 0 && killWeight === 0)) {
        const dying = cautious ? new Set<number>() : undefined;
        const swing = throughInATurn(state, registry, opponent, attackersOf(opponent), blockers, dying);
        const through = withActivatedReach(state, registry, opponent, swing, harmless);
        // A later swing is a kill shot at the life the earlier ones leave, as
        // they are counted: three swings in a row that kill only together
        // still end with the last one lethal (a random-deck hunt, 2026-12-09:
        // Numa's seat at 26 sent everything but Lotus Cobra at a player on 32,
        // took 4 and 3, and Arno's 19 found it on 19).
        const weight =
          i === 0
            ? 1
            : killWeight > shared && isLethal(state, registry, me, cautious ? addedTo(sofar(), through) : through, -killShot.margin)
              ? killWeight
              : shared;
        if (weight !== 0) {
          // A blocker that dies blocking this swing isn't home for the next.
          if (dying !== undefined && dying.size > 0) blockers = blockers.filter((_, b) => !dying.has(b));
          gained += (through.gained ?? 0) * weight;
          damage += through.damage * weight;
          poison += (through.poison ?? 0) * weight;
          for (const [commander, amount] of through.commanderDamage) {
            commanderDamage.set(commander, (commanderDamage.get(commander) ?? 0) + amount * weight);
          }
        }
      }
      if (!each(opponent, sofar())) return;
    }
  });
}

/** Whether an activated ability prevents all combat damage for nothing but
 * its own permanent or counters on it (Spore Frog, Kami of False Hope, Spore
 * Flower): how many counters a use takes, 0 for the permanent itself, `null`
 * for any other ability. */
function freeFogOf(ability: {
  readonly cost?: object;
  readonly targets?: readonly unknown[];
  readonly effect?: unknown;
}): { readonly counter?: string; readonly count: number } | null {
  const effect = ability.effect as { readonly kind?: string } | null | undefined;
  if (effect?.kind !== "prevent-all-combat-damage" || Object.keys(effect).length > 1 || (ability.targets?.length ?? 0) > 0) return null;
  const cost = (ability.cost ?? {}) as Record<string, unknown>;
  const paid = Object.entries(cost).filter(([, value]) => value !== undefined && value !== null && value !== false);
  if (paid.length !== 1) return null;
  const [[key, value]] = paid as [[string, unknown]];
  if (key === "sacrifice" && value === "self") return { count: 0 };
  const counters = value as { readonly kind?: unknown; readonly count?: unknown };
  if (key === "removeCounter" && typeof counters.kind === "string" && typeof counters.count === "number" && counters.count > 0) {
    return { counter: counters.kind, count: counters.count };
  }
  return null;
}

/** {@link freeFogOf} of each ability of a definition, read once. */
const fogsByDef = new WeakMap<object, readonly { readonly counter?: string; readonly count: number }[]>();

/** How many combats `player` can have deal no damage for nothing, off the
 * permanents it has ({@link freeFogOf}). At 7 life in front of Emrakul, with
 * Spore Frog castable from its graveyard, a seat cast Swiftfoot Boots: the
 * Frog read as no more than a 1/1 (`bot:regret`, 2026-12-17). */
function freeFogs(state: GameState, registry: CardRegistry, player: PlayerId): number {
  let fogs = 0;
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || object.controller !== player) continue;
    const name = rulesTextName(object);
    if (!registry.has(name)) continue;
    const def = registry.get(name);
    let its = fogsByDef.get(def);
    if (its === undefined) {
      its = def.activated.map(freeFogOf).filter((fog) => fog !== null);
      fogsByDef.set(def, its);
    }
    if (its.length === 0) continue;
    const each = its.reduce(
      (most, fog) => Math.max(most, fog.counter === undefined ? 1 : Math.floor((object.counters[fog.counter] ?? 0) / fog.count)),
      0,
    );
    if (each > 0 && !hasLostAbilities(state, registry, object)) fogs += each * (object.stackCount ?? 1);
  }
  return fogs;
}

/** Two swings' damage through, added in full. */
function addedTo(a: DamageThrough, b: DamageThrough): DamageThrough {
  const commanderDamage = new Map(a.commanderDamage);
  for (const [commander, amount] of b.commanderDamage) {
    commanderDamage.set(commander, (commanderDamage.get(commander) ?? 0) + amount);
  }
  const gained = (a.gained ?? 0) + (b.gained ?? 0);
  const poison = (a.poison ?? 0) + (b.poison ?? 0);
  return {
    damage: a.damage + b.damage,
    commanderDamage,
    ...(gained > 0 ? { gained } : {}),
    ...(poison > 0 ? { poison } : {}),
  };
}

/** A definition's triggered "deals N damage to / loses N life, each
 * opponent" abilities, each as its N and whether it waits on its controller
 * casting a spell. Read once per definition. */
const pingsByDefinition = new WeakMap<object, readonly { readonly amount: number; readonly onCast: boolean }[]>();

function pingsOf(def: { readonly triggered?: readonly unknown[] }): readonly { readonly amount: number; readonly onCast: boolean }[] {
  const known = pingsByDefinition.get(def);
  if (known !== undefined) return known;
  const found: { amount: number; onCast: boolean }[] = [];
  const amountIn = (effect: unknown): number => {
    if (typeof effect !== "object" || effect === null) return 0;
    const e = effect as { kind?: string; amount?: unknown; who?: unknown; effects?: readonly unknown[] };
    if (e.kind === "sequence") return (e.effects ?? []).reduce<number>((n, step) => n + amountIn(step), 0);
    if ((e.kind === "damage" || e.kind === "lose-life") && e.who === "each-opponent" && typeof e.amount === "number") return e.amount;
    return 0;
  };
  for (const ability of def.triggered ?? []) {
    const a = ability as { trigger?: { on?: string }; effect?: unknown };
    const amount = amountIn(a.effect);
    if (amount > 0) found.push({ amount, onCast: a.trigger?.on === "cast-spell" });
  }
  pingsByDefinition.set(def, found);
  return found;
}

/**
 * Damage and life loss `opponent` can send at each of its opponents in
 * answer to something on the stack, as its battlefield shows it: each
 * triggered "each opponent" ping or drain on its controller casting a spell
 * (Y'shtola, Night's Blessed's 2), once, while they hold a card to cast. A
 * floor, not a forecast — which cards they hold isn't known — and once is
 * what a player left at 2 life dies to (a watched Bracket 4 game,
 * 2026-11-29: Liesa paid Aetherflux Reservoir's 50 life down to 2 for 50
 * damage her Bloodthirsty Conqueror would give back, and Y'shtola's
 * Teferi's Protection, cast with the gain still on the stack, pinged her
 * out). Pings on other events (a creature dying) aren't counted: no one can
 * be sure to set those off at will.
 */
export function noncombatReach(state: GameState, registry: CardRegistry, opponent: PlayerId): number {
  if ((state.zones.perPlayer[opponent]?.hand.length ?? 0) === 0) return 0;
  let reach = 0;
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || object.controller !== opponent) continue;
    const name = rulesTextName(object);
    if (!registry.has(name)) continue;
    const pings = pingsOf(registry.get(name));
    if (pings.length === 0 || hasLostAbilities(state, registry, object)) continue;
    for (const ping of pings) if (ping.onCast) reach += ping.amount * (object.stackCount ?? 1);
  }
  return reach;
}

/** A definition's activated "deals N damage to / loses N life" abilities that
 * can be pointed at a player and cost nothing but mana and a tap. Read once
 * per definition. */
interface ActivatedBurn {
  readonly amount: number;
  /** Mana value of the cost; 0 for none. */
  readonly mana: number;
  readonly tap: boolean;
  /** "Target player who lost life this turn": only after damage got through. */
  readonly afterLoss: boolean;
}

const burnByDefinition = new WeakMap<object, readonly ActivatedBurn[]>();
const BURN_ABILITY_KEYS: ReadonlySet<string> = new Set(["cost", "targets", "effect", "resolve", "text"]);
const PLAYER_TARGETS: ReadonlySet<string> = new Set(["any-target", "player", "opponent", "player-or-planeswalker"]);

function burnOf(def: { readonly activated?: readonly unknown[] }): readonly ActivatedBurn[] {
  const known = burnByDefinition.get(def);
  if (known !== undefined) return known;
  const found: ActivatedBurn[] = [];
  for (const ability of def.activated ?? []) {
    const a = ability as {
      cost?: Record<string, unknown>;
      targets?: readonly unknown[];
      effect?: { kind?: string; amount?: unknown; target?: unknown; who?: unknown } | null;
    };
    const e = a.effect;
    if (e === null || e === undefined || (e.kind !== "damage" && e.kind !== "lose-life")) continue;
    if (typeof e.amount !== "number" || e.amount <= 0) continue;
    // Any rider (a condition, sorcery timing, a loyalty cost) or cost beyond
    // mana and a tap is left uncounted: a floor, as `noncombatReach` is.
    if (Object.keys(a as object).some((key) => !BURN_ABILITY_KEYS.has(key))) continue;
    const cost = a.cost ?? {};
    if (Object.entries(cost).some(([key, value]) => key !== "mana" && key !== "tap" && value !== undefined && value !== false)) continue;
    const mana = typeof cost.mana === "string" ? cost.mana : null;
    if (mana !== null && mana.includes("X")) continue;
    let afterLoss = false;
    if (e.who !== "each-opponent") {
      if (typeof e.target !== "number") continue;
      const spec = a.targets?.[e.target] as string | { kind?: string; turnStat?: string } | undefined;
      if (typeof spec === "string") {
        if (!PLAYER_TARGETS.has(spec)) continue;
      } else if (spec?.kind === "player-with-turn-stat" && spec.turnStat === "life-lost") afterLoss = true;
      else continue;
    }
    found.push({ amount: e.amount, mana: mana === null ? 0 : manaValue(parseManaCost(mana)), tap: cost.tap === true, afterLoss });
  }
  burnByDefinition.set(def, found);
  return found;
}

/**
 * Damage and life loss `opponent`'s activated abilities can add to its swing
 * at `me` on its next turn, as its battlefield shows it: each ability that
 * can name a player for nothing but mana and a tap, the free ones once a
 * permanent and the rest in order of what a mana buys, out of
 * {@link manaToAttackWith} (a permanent uses one such ability; one with no
 * tap in its cost, as often as the mana lasts). `landed` is whether the
 * swing itself took life, which "target player who lost life this turn"
 * waits on. A floor: the mana may go elsewhere, but a player a few
 * activations from an elimination mostly makes them (a random-deck game,
 * 2026-12-09: a seat at 20 sent its one blocker out against 17 power and a
 * Rix Maadi Guildmage with seven lands, and lost 17 and then 3).
 */
export function activatedReach(state: GameState, registry: CardRegistry, opponent: PlayerId, landed: boolean): number {
  const paid: { amount: number; mana: number; times: number }[] = [];
  let reach = 0;
  for (const id of state.zones.shared.battlefield) {
    const object = state.objects[id];
    if (object === undefined || object.controller !== opponent) continue;
    const name = rulesTextName(object);
    if (!registry.has(name)) continue;
    const burns = burnOf(registry.get(name)).filter((burn) => landed || !burn.afterLoss);
    if (burns.length === 0 || hasLostAbilities(state, registry, object)) continue;
    const count = object.stackCount ?? 1;
    const free = burns.filter((burn) => burn.mana === 0 && burn.tap);
    if (free.length > 0) {
      reach += Math.max(...free.map((burn) => burn.amount)) * count;
      continue;
    }
    const best = burns
      .filter((burn) => burn.mana > 0)
      .sort((x, y) => y.amount / y.mana - x.amount / x.mana)[0];
    if (best !== undefined) paid.push({ amount: best.amount, mana: best.mana, times: best.tap ? count : Infinity });
  }
  if (paid.length === 0) return reach;
  let mana = manaToAttackWith(state, registry, opponent);
  for (const burn of paid.sort((x, y) => y.amount / y.mana - x.amount / x.mana)) {
    const times = Math.min(burn.times, Math.floor(mana / burn.mana));
    reach += times * burn.amount;
    mana -= times * burn.mana;
  }
  return reach;
}

/** `through` with `opponent`'s {@link activatedReach} added to its damage. */
function withActivatedReach(
  state: GameState,
  registry: CardRegistry,
  opponent: PlayerId,
  through: DamageThrough,
  harmless: "life" | "all" | null = null,
): DamageThrough {
  // Life to spare, so no reserve asked of it (`isLethal`'s margin) is missing.
  if (harmless === "all") return { damage: 0, commanderDamage: new Map(), gained: UNTOUCHED };
  if (harmless === "life") return { ...through, damage: 0, gained: UNTOUCHED };
  const reach = activatedReach(state, registry, opponent, through.damage > 0);
  return reach === 0 ? through : { ...through, damage: through.damage + reach };
}

/** The life a swing that can't kill is read as giving back. */
const UNTOUCHED = 1000;

/**
 * What damage can't do to `player`, by what is on the battlefield: cost life
 * (Platinum Emperion's "your life total can't change"; poison and a
 * commander's 21 still count) or kill at all (Platinum Angel's "you can't
 * lose the game"). Unread, a player on 3 life with nine mana and Platinum
 * Emperion in hand saw nothing in it, and a bot asked at their table died
 * with it there (a live game, NHUCG-1 turn 31, 2026-12-14).
 */
function damageCantKill(state: GameState, registry: CardRegistry, player: PlayerId): "life" | "all" | null {
  if (playerCantLoseGame(state, registry, player)) return "all";
  return playerCantLoseLife(state, registry, player) ? "life" : null;
}

/**
 * What an attack made now can't do to `player`: {@link damageCantKill}'s, and
 * what holds for the one combat. All the damage may be kept off them
 * ({@link playerDamageProof}), or none of it be the end of them: Phyrexian
 * Unlife and Lich have them play on at 0 life (rule 704.5a's loss alone), and
 * Worship, Ali from Cairo and Elderscale Wurm stop damage short of it. A kill
 * was called at a player on 4 life with Phyrexian Unlife out on two turns of a
 * kept game (6CRVC-1, turns 53 and 55). Not asked of a swing back at us: over
 * three opponents' turns what stands in the way may go.
 */
export function attackCantKill(state: GameState, registry: CardRegistry, player: PlayerId): "life" | "all" | null {
  return computedCacheMemo(`attack-cant-kill:${player}`, () => {
    const harmless = damageCantKill(state, registry, player);
    if (harmless === "all" || playerDamageProof(state, registry, player)) return "all";
    return harmless === "life" ||
      playerCantLoseGame(state, registry, player, "zero-life") ||
      playerLosesNoLifeToDamage(state, registry, player) ||
      playerDamageLifeFloor(state, registry, player) !== null
      ? "life"
      : null;
  });
}

/** What `opponent`'s swing alone gets through the blockers `me` has home:
 * the crackback's reading of one opponent, counted in full. */
export function swingFrom(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  opponent: PlayerId,
  lost?: ReadonlySet<ObjectId> | "all",
): DamageThrough {
  return onceOurTurnEnds(state, me, (state) => {
    const { blockers, attackersOf } = swingBack(state, registry, me, lost);
    const swing = throughInATurn(state, registry, opponent, attackersOf(opponent), blockers);
    return withActivatedReach(state, registry, opponent, swing, damageCantKill(state, registry, me));
  });
}

/**
 * The opponents still to act before `me` untaps whose swing kills it alone:
 * each one's creatures able to attack into the blockers home, counted in
 * full and by itself, with `margin` life in reserve (none by default).
 *
 * {@link crackback} adds the opponents up, the later ones at a weight, which
 * is the cautious reading and right for calling a board safe. It is the
 * wrong one for calling a board lost: three boards that kill only together
 * rarely all swing at one player. A seat no single opponent can kill has
 * something to protect, however the sum reads.
 */
export function opponentsLethalAlone(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  lost?: ReadonlySet<ObjectId> | "all",
  margin = 0,
): PlayerId[] {
  return onceOurTurnEnds(state, me, (state) => {
    const { blockers, attackersOf } = swingBack(state, registry, me, lost);
    const harmless = damageCantKill(state, registry, me);
    return opponentsToAct(state, me).filter((opponent) => {
      const swing = throughInATurn(state, registry, opponent, attackersOf(opponent), blockers);
      return isLethal(state, registry, me, withActivatedReach(state, registry, opponent, swing, harmless), margin);
    });
  });
}

/**
 * The opponents `me` lives through before it untaps again, in the order they
 * act: {@link crackback}'s sum taken one opponent further at a time, up to
 * the first whose swing (added to the ones before it) is lethal by
 * {@link isLethal} with `margin` life kept in reserve. All of them when the
 * whole crackback isn't lethal, none when the next swing alone is.
 *
 * "Dead to the table" isn't one thing: a player dead to the third opponent to
 * act and safe from the first two still has two turns of other people's play
 * to live through, and an attack that taps the blockers keeping it alive
 * through those dies sooner than it had to.
 */
export function opponentsOutlived(
  state: GameState,
  registry: CardRegistry,
  me: PlayerId,
  paranoia: number,
  lost?: ReadonlySet<ObjectId> | "all",
  killShot: { readonly weight: number; readonly margin: number } = { weight: 0, margin: 0 },
  margin = 0,
  cautious = true,
): PlayerId[] {
  const outlived: PlayerId[] = [];
  crackbackByOpponent(state, registry, me, paranoia, lost, killShot, cautious, (opponent, sofar) => {
    if (isLethal(state, registry, me, sofar, margin)) return false;
    outlived.push(opponent);
    return true;
  });
  return outlived;
}
