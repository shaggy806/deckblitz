/** Legality checks for spell / ability targets. */

import { crimeProhibited, isCrimeTarget, targetProhibited, targetsIgnoreHexproof } from "./prohibitions.js";
import type { CardDefinition, CardRegistry, CardType } from "./cards.js";
import type { EffectAmount } from "./effects.js";
import {
  chosenProtectionQualities,
  computeCharacteristics,
  computedCacheMemo,
  effectiveSubtypes,
  effectiveSupertypes,
  effectiveTypes,
  grantedStatics,
  hasLostAbilities,
  playerHasKeyword,
  playerHasProtectionFromEverything,
  protectionPlayers,
  staticConditionMet,
  staticsBearing,
  turnStatOf,
  withComputedCache,
} from "./characteristics.js";
import { filterReadsX, manaValueOfObject, matchesFilter, stackObjectTargetsMatch } from "./filter.js";
import type { CardFilter } from "./filter.js";
import { damagedPlayersBy, dealtCombatDamageThisCombat, entriesThisTurn } from "./journal.js";
import type { Color } from "./mana.js";
import type { ObjectId, PlayerId } from "./primitives.js";
import { sortedNames } from "./primitives.js";
import { activePlayerOf, attackedBy, defenderAgainst, nameOf, printedCardName, rulesTextName } from "./state.js";
import type { GameObject, GameState, LastKnownInfo } from "./state.js";
import { EVERY_CREATURE_TYPE, hasSubtype, isCreatureType } from "./subtypes.js";
import { phaseOfStep } from "./turn.js";
import {
  anyNumberSlot,
  concreteTargetSpecs,
  targetSpans,
  groupBounds,
  groupManaValueBroken,
  groupPowerExceeded,
  groupRelationBroken,
  isOptionalSpec,
  isSlotRelation,
  otherSlotConflict,
  playerAtSeat,
  orList,
  withRequiredTarget,
} from "./target.js";
import type { OtherThan, PlayerStat, TargetFacts, TargetShare } from "./target.js";
import type { ResolvedTargets, TargetRef, TargetSpec } from "./target.js";

/** The colour/type identity of whatever is targeting / damaging / blocking —
 * a spell (its printed colours/types) or a permanent (its computed ones). */
export interface TargetSource {
  readonly colors: ReadonlySet<Color> | readonly Color[];
  readonly types: readonly CardType[];
  /** The permanent the spell/ability comes from, when there is one —
   * `"creature-defending-player-controls"` has to know which creature is
   * attacking to know who the defending player is, and an `other` slot
   * (`than: "source"`) leaves it out. */
  readonly object?: ObjectId;
  /** The battlefield stint of `object` the ability refers to
   * (`LastKnownRefs.source`), once it may have left — "dealt combat damage
   * by Hope of Ghirapur this turn" after it was sacrificed. */
  readonly sourceStint?: number;
  /** A colorless source of damage (Ghostly Flame): `colors` is empty, and a
   * protection filter reads `object` as colorless too
   * (`FilterContext.colorless`). */
  readonly colorless?: true;
  /** A card being cast as a face or half it isn't showing (rule 709.3): runs
   * a read of `object` with it as that face. Filter-based protection asks the
   * object what `colors` and `types` already answer for the half. */
  readonly asCastFace?: <T>(read: () => T) => T;
  /** For a triggered ability, the object and the player its event names —
   * what an `other` slot's `than: "trigger-object"` / `"trigger-player"`
   * leaves out. */
  readonly triggerObject?: ObjectId;
  readonly triggerPlayer?: PlayerId;
  /**
   * Answers a target filter's dynamic `NumCompare` operand (`{ amount }` —
   * see `DynamicOperand`) in the context of the spell or ability doing the
   * targeting: Clement, the Worrywort's "with lesser mana value" reads the
   * mana value of the creature whose entering fired the trigger. Supplied by
   * `Game`, which alone can evaluate an `EffectAmount`; absent ⇒ such a
   * clause matches nothing.
   */
  readonly amount?: (amount: EffectAmount) => number;
  /** The `{X}` chosen for the spell or ability doing the targeting, for a
   * target filter's `n: "x"` ("target Saga card with mana value X"). */
  readonly x?: number;
  /** The player choosing these targets, when another than the one they're
   * for chooses them (rule 601.2c — `CardDefinition.opponentChoosesTargets`):
   * what a filter's `controlledBy: "chooser"` ("of an opponent's choice
   * **they control**") reads. */
  readonly chooser?: PlayerId;
  /** The targeting is a **spell**'s (a card or copy being cast or on the
   * stack — `cardSource`), not an ability's: what a printed "can't be the
   * target of … spells" or "… of abilities" asks (`hexproofFromBlocks`). */
  readonly spell?: true;
  /** The targeting is a **triggered** ability's (a chapter ability's too,
   * rule 714.2b) — as it's put on the stack (603.3d), or as it resolves —
   * not an activated one's: what "can't be the targets of spells or
   * activated abilities" leaves alone (Peace Talks). Set by `Game`'s
   * `abilityTargetSource`. */
  readonly triggered?: true;
  /** The targets are new ones for what's on the stack already — a copy's
   * (rule 707.10c), or changed ones (115.7) — so choosing them is no crime
   * (700.13): "players can't commit crimes" leaves them alone
   * (`crimeProhibited`). */
  readonly newTargets?: true;
  /** Every target slot of the spell doing the targeting, in every mode it
   * has (`cardSource`): what "spells that can target only Walls" asks of the
   * spell as a whole (Wall of Shadows' ruling — a mode that can target a
   * non-Wall makes it not one). Absent, only the slot being filled is read. */
  readonly aims?: readonly TargetSpec[];
  /** The source as it last existed, when it has left since (rule 608.2h):
   * what protection's filter and its "from a player" read (`dealDamage`). */
  readonly lastKnown?: LastKnownInfo;
}

/** What a target filter is matched with on behalf of `source` — the
 * permanent it comes from, for a clause about it ("target creature that
 * saddled it this turn"). */
function targetFilterContext(forPlayer: PlayerId, source: TargetSource | undefined) {
  return {
    you: forPlayer,
    ...(source?.object !== undefined ? { source: source.object } : {}),
    ...(source?.sourceStint !== undefined ? { sourceStint: source.sourceStint } : {}),
    ...(source?.triggerObject !== undefined ? { triggerObject: source.triggerObject } : {}),
    ...(source?.amount !== undefined ? { amount: source.amount } : {}),
    ...(source?.x !== undefined ? { x: source.x } : {}),
    ...(source?.chooser !== undefined ? { chooser: source.chooser } : {}),
  };
}

/** Does this slot's filter read `{X}` (see `filterReadsX`)? Its options then
 * depend on the X chosen, so an ability with one is offered once per X —
 * see `Game.legalActions`. */
export function targetSpecReadsX(spec: TargetSpec): boolean {
  if (typeof spec !== "object") return false;
  if (spec.kind === "optional" || spec.kind === "other" || spec.kind === "any-number") {
    return targetSpecReadsX(spec.of);
  }
  if (spec.kind === "one-of") return spec.of.some(targetSpecReadsX);
  if (
    spec.kind === "ability" ||
    spec.kind === "stack" ||
    spec.kind === "opponent-compared" ||
    spec.kind === "player-dealt-damage-by-source" ||
    spec.kind === "player-with-turn-stat"
  ) {
    return false;
  }
  return spec.filter !== undefined && filterReadsX(spec.filter);
}

/**
 * The card types of the source of `ability`, an ability object on the stack
 * — what "an ability … from an enchantment source" asks (Weaver of Harmony).
 * The source as it is while it's still the object it was as the ability went
 * on the stack (rule 400.7), wherever that is (a channel ability's card in a
 * hand — the ruling).
 * Once it has moved, its last-known information (rule 113.7a): as it last
 * existed on the battlefield, or, from another zone, the card it still is.
 * A permanent's ability knows which stint on the battlefield its source was
 * (`lastKnownRefs.source`, read before a "Sacrifice this" cost moved it), so
 * a Mirrormade copying Mind Stone, sacrificed to draw, was an artifact — not
 * the enchantment card it is in the graveyard.
 */
export function abilitySourceTypes(
  state: GameState,
  registry: CardRegistry,
  ability: GameObject,
): readonly CardType[] {
  const as = abilitySourceAs(state, ability);
  if (as === undefined) return [];
  if (as.snapshot !== undefined) return as.snapshot.types;
  return effectiveTypes(state, registry, as.live);
}

/**
 * The source of `ability`, an ability object on the stack, as the rules read
 * it — the one answer behind "from an enchantment source" (`sourceTypes`) and
 * "from a colorless source" (`sourceFilter`): the object itself (`live`)
 * while it's still the object it was as the ability went on the stack (rule
 * 400.7), or a card that left a zone other than the battlefield (the card it
 * still is — a cycled card in a graveyard); else its last-known information
 * (rule 113.7a), a `snapshot` of it as it last existed on the battlefield.
 * Undefined for an ability with no source.
 */
function abilitySourceAs(
  state: GameState,
  ability: GameObject,
): { readonly live: GameObject; readonly snapshot?: undefined } | { readonly snapshot: LastKnownInfo } | undefined {
  const id = ability.sourceObjectId;
  if (id === null) return undefined;
  const source = state.objects[id];
  if (source === undefined) {
    const ceased = state.ceasedTokens?.[id];
    return ceased !== undefined ? { snapshot: ceased } : undefined;
  }
  const asPermanent = ability.lastKnownRefs?.source;
  if (asPermanent !== undefined) {
    if (source.zone === "battlefield" && (source.zoneChangeCount ?? 0) === asPermanent) return { live: source };
    const known = [source.lastKnown, ...(source.earlierLastKnown ?? [])].find(
      (k) => k !== undefined && k.zoneChangeCount === asPermanent,
    );
    if (known !== undefined) return { snapshot: known };
  }
  const stint = ability.sourceZoneChangeCount;
  if (stint === undefined || (source.zoneChangeCount ?? 0) === stint) return { live: source };
  const departed = [source.lastKnown, ...(source.earlierLastKnown ?? [])].find(
    (known) => known !== undefined && known.zoneChangeCount === stint,
  );
  return departed !== undefined ? { snapshot: departed } : { live: source };
}

/** Does the source of `ability` (see `abilitySourceAs`) match `filter`? */
function abilitySourceMatches(
  state: GameState,
  registry: CardRegistry,
  ability: GameObject,
  filter: CardFilter,
  forPlayer: PlayerId,
): boolean {
  const as = abilitySourceAs(state, ability);
  if (as === undefined || ability.sourceObjectId === null) return false;
  return matchesFilter(state, registry, ability.sourceObjectId, filter, {
    you: forPlayer,
    ...(as.snapshot !== undefined ? { snapshot: as.snapshot } : {}),
  });
}

/** Does `target`'s protection (rule 702.16) stop `source` from affecting it?
 * `enchanting` is the Aura or Equipment whose attachment is the question
 * (702.16c-d): an instance that "doesn't remove" it is left out for it
 * (702.16n, 702.16p). `by`
 * is who controls the spell or ability doing it, when that's known and needn't
 * be its source's controller (702.16k): the one targeting, the Aura's. */
export function protectionBlocks(
  state: GameState,
  registry: CardRegistry,
  target: ObjectId,
  source: TargetSource,
  enchanting?: ObjectId,
  by?: PlayerId,
): boolean {
  const object = state.objects[target];
  if (object === undefined || object.zone !== "battlefield") return false;
  const protection = computeCharacteristics(state, registry, target).protectionFrom;
  const sparing = protection.sparing;
  if (enchanting !== undefined && sparing !== undefined) {
    const colors = new Set(sparing.otherColors);
    const types = new Set(sparing.otherTypes);
    const attachment = state.objects[enchanting];
    const spared = (aura: (typeof sparing.instances)[number]["aura"]): boolean => {
      // "Doesn't remove Auras" (Spectra Ward): an Equipment still falls off.
      if (aura === "all") {
        return attachment !== undefined && hasSubtype(effectiveSubtypes(state, registry, attachment), "Aura");
      }
      if (typeof aura === "string") return aura === enchanting;
      // "Already attached" (rule 702.16p): on this permanent since no later
      // than the protection began, and that player's.
      return (
        attachment !== undefined &&
        attachment.attachedTo === target &&
        attachment.controller === aura.controller &&
        attachment.timestamp <= aura.by
      );
    };
    for (const instance of sparing.instances) {
      if (!spared(instance.aura)) {
        for (const c of instance.colors) colors.add(c);
        for (const t of instance.types) types.add(t);
      }
    }
    return qualityMatches(state, registry, object.controller, { ...protection, colors, types }, source, undefined, by);
  }
  return qualityMatches(state, registry, object.controller, protection, source, undefined, by);
}

/** {@link protectionBlocks} asked of a permanent that has left, as it last
 * existed (`LastKnownInfo.protection`): "an Aura card that could enchant it"
 * (Auratouched Mage's ruling). */
export function snapshotProtectionBlocks(
  state: GameState,
  registry: CardRegistry,
  snapshot: LastKnownInfo,
  source: TargetSource,
  by?: PlayerId,
): boolean {
  const p = snapshot.protection;
  if (p === undefined) return false;
  return qualityMatches(
    state,
    registry,
    snapshot.controller,
    { colors: new Set(p.colors), types: new Set(p.types), filters: p.filters, boundFilters: p.boundFilters, players: new Set(p.players) },
    source,
    undefined,
    by,
  );
}

/** Hexproof from a quality (rule 702.11d-e): `target` has hexproof from
 * something `source` is, and `source` is controlled by an opponent of its
 * controller (`forPlayer`, the one targeting). Matched as protection is.
 *
 * Also each printed "can't be the target of …" that isn't the keyword
 * (`hexproofFrom.qualified` — rules 601.2c, 602.2b: no illegal target may be
 * chosen), judged alone: one of `spellsOnly` / `abilitiesOnly` stops only a
 * spell's targeting (`source.spell`) or only an ability's, one with
 * `anyController` stops its own controller too, and one naming no quality
 * stops every spell or ability it covers. */
export function hexproofFromBlocks(
  state: GameState,
  registry: CardRegistry,
  target: ObjectId,
  source: TargetSource,
  forPlayer: PlayerId,
): boolean {
  const object = state.objects[target];
  if (object === undefined || object.zone !== "battlefield") return false;
  const hexproof = computeCharacteristics(state, registry, target).hexproofFrom;
  if (
    object.controller !== forPlayer &&
    qualityMatches(state, registry, object.controller, hexproof, source) &&
    // "As though it didn't have hexproof" covers "hexproof from [quality]" too
    // (rule 702.11e), and not a printed "can't be the target of ..." below.
    !targetsIgnoreHexproof(state, registry, { kind: "object", object: target }, forPlayer)
  ) {
    return true;
  }
  for (const q of hexproof.qualified) {
    if (q.anyController !== true && object.controller === forPlayer) continue;
    if (q.spellsOnly === true && source.spell !== true) continue;
    if (q.abilitiesOnly === true && source.spell === true) continue;
    const colors = new Set(q.colors ?? []);
    const types = new Set(q.types ?? []);
    const filters = q.filter === undefined ? [] : [q.filter];
    if (colors.size === 0 && types.size === 0 && filters.length === 0) return true;
    if (qualityMatches(state, registry, object.controller, { colors, types, filters }, source)) return true;
  }
  return false;
}

/** Whether `player` has hexproof from one of `source`'s qualities (rules
 * 702.11c, 702.11d), gained by an effect (`GameState.hexproofFromPlayers` —
 * Veil of Summer). The caller asks only of a targeter who isn't `player`. */
export function playerHexproofFromBlocks(state: GameState, registry: CardRegistry, player: PlayerId, source: TargetSource): boolean {
  for (const grant of state.hexproofFromPlayers ?? []) {
    if (grant.player !== player) continue;
    const quality = {
      colors: new Set(grant.from.colors ?? []),
      types: new Set(grant.from.types ?? []),
      filters: grant.from.filter === undefined ? [] : [grant.from.filter],
    };
    if (qualityMatches(state, registry, player, quality, source)) return true;
  }
  return false;
}

/** Does `player`'s protection from a quality (a `playerProtection` static of
 * a permanent they control — rule 702.16: Serra's Emissary, Runed Halo) stop
 * `source` from targeting, enchanting or damaging them (702.16b, c, e)?
 * Matched as a permanent's protection is, each static's `filter` read with
 * its own permanent as the source ("the chosen card name"). Protection from
 * everything is `playerHasProtectionFromEverything`'s. `by` as
 * `protectionBlocks`'. */
export function playerProtectionBlocks(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  source: TargetSource,
  by?: PlayerId,
): boolean {
  if (state.players[player]?.hasLost !== false) return false;
  for (const effect of state.playerEffects ?? []) {
    // Protection from a player, gained by an effect (rule 702.16k — Guardian
    // Archon's "you … gain protection from the chosen player").
    const fromPlayers = effect.protectionFromPlayers;
    if (fromPlayers !== undefined && fromPlayers.who.includes(player)) {
      const prot = { colors: new Set<Color>(), types: new Set<CardType>(), filters: [], players: new Set(fromPlayers.from) };
      if (qualityMatches(state, registry, player, prot, source, undefined, by)) return true;
    }
    // Protection from a quality, gained by an effect (Seht's Tiger's "you
    // gain protection from the color of your choice until end of turn").
    const gained = effect.protection;
    if (gained !== undefined && gained.who.includes(player)) {
      const prot = {
        colors: new Set(gained.colors ?? []),
        types: new Set(gained.types ?? []),
        filters: gained.filter === undefined ? [] : [gained.filter],
      };
      if (qualityMatches(state, registry, player, prot, source, undefined, by)) return true;
    }
  }
  for (const id of staticsBearing(state, registry, "playerProtection", true)) {
    const holder = state.objects[id];
    if (holder === undefined || holder.controller !== player) continue;
    const own = hasLostAbilities(state, registry, holder) ? [] : registry.get(rulesTextName(holder)).static;
    for (const ability of [...own, ...grantedStatics(state, registry, holder)]) {
      const p = ability.playerProtection;
      if (p === undefined) continue;
      if (ability.condition !== undefined && !staticConditionMet(state, registry, holder, ability.condition)) continue;
      const { colors, types } = chosenProtectionQualities(p, holder);
      const prot = {
        colors: new Set(colors),
        types: new Set(types ?? []),
        filters: p.filter === undefined ? [] : [p.filter],
        players: new Set(protectionPlayers(state, p.fromPlayers, holder)),
      };
      if (qualityMatches(state, registry, player, prot, source, holder.id, by)) return true;
    }
  }
  return false;
}

/** Whether `source` has one of the qualities `prot` names — a colour, a card
 * type, or a filter (see `protectionBlocks`). `filterSource` is the
 * permanent whose protection it is, for a filter that reads it. */
/** Whether protection from `from` (fixed qualities, as a `grant-protection`
 * names them) would match `source`, read from `controller`'s side as
 * `protectionBlocks` reads it — the bots' "which colour stops that?". */
export function protectionQualitiesMatch(
  state: GameState,
  registry: CardRegistry,
  controller: PlayerId,
  from: {
    readonly colors?: readonly Color[];
    readonly types?: readonly CardType[];
    readonly filter?: CardFilter;
    readonly fromPlayers?: "opponents" | readonly PlayerId[];
  },
  source: TargetSource,
): boolean {
  const players = from.fromPlayers === "opponents" ? state.turnOrder.filter((p) => p !== controller) : from.fromPlayers;
  return qualityMatches(
    state,
    registry,
    controller,
    {
      colors: new Set(from.colors ?? []),
      types: new Set(from.types ?? []),
      filters: from.filter === undefined ? [] : [from.filter],
      ...(players !== undefined ? { players: new Set(players) } : {}),
    },
    source,
  );
}

/** Who controls `source` for a protection from a player (rule 702.16k): `by`,
 * the spell's or ability's controller where it's known; as it last existed;
 * the object's controller, on the battlefield or the stack; otherwise its
 * owner, an object with no controller being its owner's (the True-Name Nemesis
 * ruling). */
function sourceController(state: GameState, source: TargetSource, by: PlayerId | undefined): PlayerId | undefined {
  if (by !== undefined) return by;
  if (source.lastKnown !== undefined) return source.lastKnown.controller;
  const object = source.object === undefined ? undefined : state.objects[source.object];
  if (object === undefined) return undefined;
  return object.zone === "battlefield" || object.zone === "stack" ? object.controller : object.owner;
}

function qualityMatches(
  state: GameState,
  registry: CardRegistry,
  controller: PlayerId,
  prot: {
    readonly colors: ReadonlySet<Color>;
    readonly types: ReadonlySet<CardType>;
    readonly filters: readonly CardFilter[];
    readonly boundFilters?: readonly { readonly filter: CardFilter; readonly source: ObjectId }[];
    readonly players?: ReadonlySet<PlayerId>;
  },
  source: TargetSource,
  filterSource?: ObjectId,
  by?: PlayerId,
): boolean {
  const bound = prot.boundFilters ?? [];
  const players = prot.players;
  if (prot.colors.size === 0 && prot.types.size === 0 && prot.filters.length === 0 && bound.length === 0 && (players?.size ?? 0) === 0) {
    return false;
  }
  for (const c of source.colors) if (prot.colors.has(c)) return true;
  for (const t of source.types) if (prot.types.has(t)) return true;
  if (players !== undefined && players.size > 0) {
    const who = sourceController(state, source, by);
    if (who !== undefined && players.has(who)) return true;
  }
  // Protection from everything (rule 702.16j, an empty filter) asks nothing
  // about the source, so needs no object to ask it of.
  const everything = (filter: CardFilter): boolean => Object.keys(filter).length === 0;
  if (prot.filters.some(everything) || bound.some((b) => everything(b.filter))) return true;
  // A quality no colour or card type can name — a subtype, multicoloured, or
  // spells. `matchesFilter` needs a real object, which rules out a source the
  // caller could only describe by its characteristics; `source.object` is set
  // wherever one exists, which is every permanent and every spell on the stack.
  // Without it the colour/type clauses above have already had their say and
  // this conservatively doesn't block, rather than guessing from a summary
  // that cannot answer "is it a Human?". A source that has left is read as it
  // last existed (rule 608.2h), a spell being cast as a spell.
  if ((prot.filters.length > 0 || bound.length > 0) && source.object !== undefined) {
    const from = source.object;
    const read = {
      you: controller,
      ...(source.lastKnown !== undefined ? { snapshot: source.lastKnown } : {}),
      ...(source.spell === true ? { asSpell: true as const } : {}),
      ...(source.colorless === true ? { colorless: true as const } : {}),
    };
    const own = filterSource !== undefined ? { ...read, source: filterSource } : read;
    const matches = (): boolean =>
      prot.filters.some((filter) => matchesFilter(state, registry, from, filter, own)) ||
      bound.some((b) => matchesFilter(state, registry, from, b.filter, { ...read, source: b.source }));
    if (source.asCastFace !== undefined ? source.asCastFace(matches) : matches()) return true;
  }
  return false;
}

function isLivingCreature(
  state: GameState,
  registry: CardRegistry,
  id: ObjectId,
): boolean {
  const object = state.objects[id];
  if (object === undefined || object.zone !== "battlefield") return false;
  // Current types, not printed (rule 109.2): an animated Mishra's Factory or
  // a crewed Vehicle is a creature, and "target creature" can pick it.
  return effectiveTypes(state, registry, object).includes("creature");
}

/** A spell (a card, not an ability) currently on the stack. */
/** The player the ability's source is attacking — the controller of the
 * planeswalker it's attacking, if that — or `undefined` when it isn't
 * attacking: "defending player" of `"creature-defending-player-controls"` and
 * the `whose: "defending-player"` specs. */
function defendingPlayerOf(state: GameState, source: TargetSource | undefined): PlayerId | undefined {
  if (source?.object === undefined) return undefined;
  const of = (at: PlayerId | ObjectId): PlayerId | undefined => {
    if (state.players[at as PlayerId] !== undefined) return at as PlayerId;
    // An attacked battle's defending player is its protector (rule 310.9d).
    const attacked = state.objects[at as ObjectId];
    return attacked?.protector ?? attacked?.controller;
  };
  const from = state.objects[source.object];
  const defender = from === undefined ? null : defenderAgainst(state, from);
  if (defender !== null) return defender;
  // No longer attacking — it left the battlefield or was removed from combat
  // with its ability still to choose a target (Armix, Filigree Thrasher's
  // "when you do"): the player it was attacking before that (rule 508.5),
  // from this combat's journal entry, as an effect's "defending player" is.
  if (phaseOfStep(state.turn.step) !== "combat") return undefined;
  const combat = state.turn.combatPhases ?? 1;
  const declared = entriesThisTurn(state, "attacked")
    .filter((e) => e.object === source.object && e.combat === combat)
    .at(-1);
  if (declared?.target === undefined) return undefined;
  return declared.target.kind === "player" ? declared.target.player : of(declared.target.object);
}

/**
 * Whether `player` is "defending player" for `source`. A source that is or
 * was attacking this combat names the one it attacked
 * (`defendingPlayerOf`, rule 508.5). Any other — a spell, Yare's "target
 * creature defending player controls" — means any defending player, its
 * controller choosing which by choosing the target (rule 508.5a): during
 * the combat phase every opponent of the attacking player still in the
 * game (rules 506.2, 802.2), and nobody outside it.
 */
function isDefendingPlayerFor(state: GameState, source: TargetSource | undefined, player: PlayerId): boolean {
  const named = defendingPlayerOf(state, source);
  if (named !== undefined) return named === player;
  if (source?.object !== undefined && attackedThisCombat(state, source.object)) return false;
  if (phaseOfStep(state.turn.step) !== "combat") return false;
  return player !== activePlayerOf(state) && state.players[player]?.hasLost === false;
}

/** Whether `object` is attacking, or was declared an attacker in this
 * combat — a source whose "defending player" is the one it attacked. */
function attackedThisCombat(state: GameState, object: ObjectId): boolean {
  const attacking = state.objects[object]?.attacking;
  if (attacking !== null && attacking !== undefined) return true;
  if (phaseOfStep(state.turn.step) !== "combat") return false;
  const combat = state.turn.combatPhases ?? 1;
  return entriesThisTurn(state, "attacked").some((e) => e.object === object && e.combat === combat);
}

function isSpellOnStack(state: GameState, id: ObjectId): boolean {
  const object = state.objects[id];
  return object !== undefined && object.zone === "stack" && object.kind === "card";
}

/** A permanent on the battlefield whose current types satisfy `predicate`. */
function isPermanentOfType(
  state: GameState,
  registry: CardRegistry,
  id: ObjectId,
  predicate: (types: readonly string[]) => boolean,
): boolean {
  const object = state.objects[id];
  if (object === undefined || object.zone !== "battlefield") return false;
  return predicate(effectiveTypes(state, registry, object));
}

/** Is `ref` the one thing an `other` slot must differ from? An "other than
 * slot n" relation isn't this ref's alone to answer — `otherSlotConflict`
 * checks the pair. */
function excludedAsOther(state: GameState, than: OtherThan, ref: TargetRef, source: TargetSource | undefined): boolean {
  if (isSlotRelation(than) || source === undefined) return false;
  // Its owner never changes (rule 108.3), wherever the object is now.
  if (typeof than === "object") {
    const id = than.ownerOf === "source" ? source.object : source.triggerObject;
    if (ref.kind !== "player" || id === undefined) return false;
    const owner = state.objects[id]?.owner ?? state.ceasedTokens?.[id]?.owner;
    return owner !== undefined && ref.player === owner;
  }
  if (than === "host") {
    const host = source.object === undefined ? undefined : state.objects[source.object]?.attachedTo;
    return ref.kind === "object" && host !== undefined && host !== null && ref.object === host;
  }
  if (than === "trigger-player") {
    return ref.kind === "player" && source.triggerPlayer !== undefined && ref.player === source.triggerPlayer;
  }
  if (than === "trigger-object-controller") {
    if (ref.kind !== "player" || source.triggerObject === undefined) return false;
    const object = state.objects[source.triggerObject];
    const controller =
      object === undefined
        ? state.ceasedTokens?.[source.triggerObject]?.controller
        : object.zone === "battlefield"
          ? object.controller
          : (object.lastKnown?.controller ?? object.controller);
    return controller !== undefined && ref.player === controller;
  }
  const id = than === "source" ? source.object : source.triggerObject;
  return ref.kind === "object" && id !== undefined && ref.object === id;
}

function isLivingPlayer(state: GameState, ref: TargetRef): boolean {
  return (
    ref.kind === "player" &&
    state.players[ref.player] !== undefined &&
    !state.players[ref.player].hasLost
  );
}

/** `player`'s life, creatures or lands (a token stack counted as every
 * token in it), cards in hand, or creature cards in their graveyard — what
 * an `opponent-compared` target compares. */
function playerStat(state: GameState, registry: CardRegistry, player: PlayerId, stat: PlayerStat): number {
  const zones = state.zones.perPlayer[player];
  switch (stat) {
    case "life":
      return state.players[player].life;
    case "cards-in-hand":
      return zones.hand.length;
    case "creature-cards-in-graveyard":
      return zones.graveyard.filter((id) => matchesFilter(state, registry, id, { type: "creature" }, { you: player })).length;
    case "creatures":
    case "lands": {
      const type = stat === "creatures" ? "creature" : "land";
      let n = 0;
      for (const id of state.zones.shared.battlefield) {
        const object = state.objects[id];
        if (object === undefined || object.controller !== player) continue;
        if (matchesFilter(state, registry, id, { type }, { you: player })) n += object.stackCount ?? 1;
      }
      return n;
    }
  }
}

/** {@link isLegalTargetUncached} inside a computed-value cache region (a pure read
 * of the board: its characteristics reads share one cache — see
 * `withComputedCache`). */
export function isLegalTarget(...args: Parameters<typeof isLegalTargetUncached>): boolean {
  return withComputedCache(() => isLegalTargetUncached(...args), args[0]);
}

/**
 * Whether an Aura's enchant ability — `spec`, the slot its spell targets
 * (rule 303.4a) — allows the permanent `id` as `snapshot`, its last-known
 * information, describes it: an Aura card "that could enchant" a permanent
 * that has left, read "as it most recently existed on the battlefield" (the
 * Auratouched Mage ruling). Not targeting, so hexproof and shroud don't
 * matter; the snapshot keeps no protection, so that isn't read. The
 * battlefield shapes an enchant ability takes; any other (a player, a card in
 * a graveyard, one asked of a trigger's player) allows nothing.
 */
export function enchantSlotAdmitsSnapshot(
  state: GameState,
  registry: CardRegistry,
  spec: TargetSpec,
  id: ObjectId,
  snapshot: LastKnownInfo,
  forPlayer: PlayerId,
): boolean {
  const has = (type: CardType): boolean => snapshot.types.includes(type);
  const yours = snapshot.controller === forPlayer;
  if (typeof spec === "object") {
    if (spec.kind === "one-of") return spec.of.some((part) => enchantSlotAdmitsSnapshot(state, registry, part, id, snapshot, forPlayer));
    if (spec.kind !== "permanent" || spec.attacking !== undefined || spec.protectedBy !== undefined) return false;
    const whose = spec.whose ?? "any";
    if (whose !== "any" && whose !== "you" && whose !== "opponent") return false;
    if ((whose === "you" && !yours) || (whose === "opponent" && yours)) return false;
    return matchesFilter(state, registry, id, spec.filter, { you: forPlayer, snapshot });
  }
  switch (spec) {
    case "creature":
      return has("creature");
    case "nonblack-creature":
      return has("creature") && !snapshot.colors.includes("B");
    case "nonartifact-creature":
      return has("creature") && !has("artifact");
    case "creature-you-control":
      return has("creature") && yours;
    case "creature-an-opponent-controls":
      return has("creature") && !yours;
    case "permanent":
      return true;
    case "nonland-permanent":
      return !has("land");
    case "land":
      return has("land");
    case "land-you-control":
      return has("land") && yours;
    case "artifact":
      return has("artifact");
    case "enchantment":
      return has("enchantment");
    case "artifact-or-creature":
      return has("artifact") || has("creature");
    case "artifact-or-enchantment":
      return has("artifact") || has("enchantment");
    case "creature-or-enchantment":
      return has("creature") || has("enchantment");
    default:
      return false;
  }
}

/** How many targets a spell or ability on the stack had chosen as it went
 * there — "with a single target" (rule 115.9a): each instance counted (the
 * same object twice is two), however many are still legal, and a slot its
 * own rules filled not one (115.1). */
/** Whether `forPlayer`'s spells and abilities may target `object` as though
 * it didn't have shroud (Autumn Willow — `PlayerEffect.targetsDespiteShroud`,
 * that permanent in the stint it had then, rule 400.7). */
function targetsDespiteShroud(state: GameState, object: GameObject, forPlayer: PlayerId): boolean {
  return (state.playerEffects ?? []).some(
    (e) =>
      e.owner === forPlayer &&
      e.targetsDespiteShroud !== undefined &&
      e.targetsDespiteShroud.object === object.id &&
      e.targetsDespiteShroud.zoneChangeCount === object.zoneChangeCount,
  );
}

function chosenTargetCount(object: GameObject): number {
  const auto = new Set(object.autoTargetSlots ?? []);
  return (object.targets ?? []).filter((t, i) => t !== undefined && t !== null && !auto.has(i)).length;
}

function isLegalTargetUncached(
  state: GameState,
  registry: CardRegistry,
  spec: TargetSpec,
  ref: TargetRef,
  forPlayer: PlayerId,
  source?: TargetSource,
  opts: {
    /** The slot was filled by the triggering event, not chosen: a saboteur's
     * "that player" (Hypnotic Specter). Nothing is *targeting* it, so
     * hexproof, shroud and protection don't apply — only whether the slot
     * can hold it at all. */
    readonly notTargeted?: boolean;
  } = {},
): boolean {
  // A player who has left the game took everything they own, and everything
  // they control, with them (rule 800.4a). The engine leaves those objects
  // where they are, to be seen, but none of them is in the game to target.
  if (ref.kind === "object") {
    const object = state.objects[ref.object];
    if (
      object !== undefined &&
      (state.players[object.owner]?.hasLost === true || state.players[object.controller]?.hasLost === true)
    ) {
      return false;
    }
  }
  // An optional slot accepts exactly what its inner spec accepts; whether it
  // may be left *empty* is a question for the caller, not for a given ref.
  // So does each member of an "any number of target …" group.
  if (typeof spec === "object" && (spec.kind === "optional" || spec.kind === "any-number")) {
    return isLegalTarget(state, registry, spec.of, ref, forPlayer, source, opts);
  }
  // One slot over several kinds of object: whichever part accepts it.
  if (typeof spec === "object" && spec.kind === "one-of") {
    return spec.of.some((part) => isLegalTarget(state, registry, part, ref, forPlayer, source, opts));
  }
  // "Another target …": the inner spec, less what it has to differ from.
  if (typeof spec === "object" && spec.kind === "other") {
    if (excludedAsOther(state, spec.than ?? "source", ref, source)) return false;
    return isLegalTarget(state, registry, spec.of, ref, forPlayer, source, opts);
  }
  // What the slot can hold first, then whether that may be targeted. Either
  // only ever says no, so the order changes no answer; and most of what a slot
  // is asked about it could never hold (each player, for "target creature").
  const targeted = opts.notTargeted !== true;
  return (
    slotCanHold(state, registry, spec, ref, forPlayer, source, targeted) &&
    (!targeted || mayBeTargeted(state, registry, spec, ref, forPlayer, source))
  );
}

/** Whether a spell or ability of `forPlayer`'s may target `ref` at all: no
 * hexproof, shroud, protection or prohibition (which can turn on the slot,
 * `spec`) stops it. */
function mayBeTargeted(
  state: GameState,
  registry: CardRegistry,
  spec: TargetSpec,
  ref: TargetRef,
  forPlayer: PlayerId,
  source: TargetSource | undefined,
): boolean {
  // A spell is no legal target for itself (rule 115.5), and is on the stack
  // before its targets are chosen (601.2a): Regrowth cast from a graveyard isn't
  // a card there to return.
  if (source?.spell === true && ref.kind === "object" && ref.object === source.object) return false;
  // Hexproof (rule 702.11): a permanent with hexproof can't be the target of
  // spells or abilities an opponent of its controller controls. Shroud (rule
  // 702.18 — needed-cards P15) is the same, but blocks *everyone*, including
  // its own controller.
  if (ref.kind === "object") {
    const object = state.objects[ref.object];
    if (object !== undefined && object.zone === "battlefield") {
      const keywords = computeCharacteristics(state, registry, ref.object).keywords;
      if (keywords.has("shroud") && !targetsDespiteShroud(state, object, forPlayer)) return false;
      if (object.controller !== forPlayer && keywords.has("hexproof") && !targetsIgnoreHexproof(state, registry, ref, forPlayer)) {
        return false;
      }
    }
    // Protection (rule 702.16) — can't be targeted by a matching source.
    if (source !== undefined && protectionBlocks(state, registry, ref.object, source, undefined, forPlayer)) {
      return false;
    }
    if (source !== undefined && hexproofFromBlocks(state, registry, ref.object, source, forPlayer)) {
      return false;
    }
    if (targetProhibited(state, registry, ref, forPlayer, source, spec)) return false;
  } else if (targetProhibited(state, registry, ref, forPlayer, source, spec)) {
    return false;
  } else if (playerHasKeyword(state, registry, ref.player, "shroud")) {
    return false;
  } else if (
    // A player with hexproof (Lazotep Plating's "you … gain hexproof",
    // Shalai's "you … have hexproof") can't be the target of spells or
    // abilities their opponents control, which at a multiplayer table is
    // everyone else (rule 702.11d).
    ref.player !== forPlayer &&
    playerHasKeyword(state, registry, ref.player, "hexproof") &&
    !targetsIgnoreHexproof(state, registry, ref, forPlayer)
  ) {
    return false;
  } else if (
    ref.player !== forPlayer &&
    source !== undefined &&
    playerHexproofFromBlocks(state, registry, ref.player, source) &&
    !targetsIgnoreHexproof(state, registry, ref, forPlayer)
  ) {
    return false;
  } else if (playerHasProtectionFromEverything(state, ref.player)) {
    // Protection from everything: no spell or ability targets them, their
    // own included (rule 702.16j).
    return false;
  } else if (source !== undefined && playerProtectionBlocks(state, registry, ref.player, source, forPlayer)) {
    // Protection from a quality: no spell with it, nor ability from a
    // source with it, targets them (rule 702.16b).
    return false;
  }
  return true;
}

/** A slot of its own, not one made of others. */
type SlotShape = Exclude<TargetSpec, { readonly kind: "optional" | "any-number" | "one-of" | "other" }>;

/** Whether the slot `spec` can hold `ref`, whatever stops it being targeted
 * ({@link mayBeTargeted}). `targeted`: it's being chosen as a target, which is
 * when a slot's `asChosen` is asked. */
function slotCanHold(
  state: GameState,
  registry: CardRegistry,
  spec: SlotShape,
  ref: TargetRef,
  forPlayer: PlayerId,
  source: TargetSource | undefined,
  targeted: boolean,
): boolean {
  // A filtered battlefield permanent (see `TargetSpec`). Like the graveyard
  // spec below, handled ahead of the string switch rather than inside it.
  if (typeof spec === "object" && spec.kind === "permanent") {
    // "…or opponent" / "…or player": a living player, as `orPlayer` allows.
    if (ref.kind === "player") {
      return (
        spec.orPlayer !== undefined &&
        isLivingPlayer(state, ref) &&
        (spec.orPlayer === "any" || ref.player !== forPlayer) &&
        // "…that was dealt damage this turn": the player's side of it.
        (spec.playerWith === undefined || turnStatOf(state, ref.player, spec.playerWith.turnStat) > 0)
      );
    }
    if (ref.kind !== "object") return false;
    const object = state.objects[ref.object];
    if (object === undefined || object.zone !== "battlefield") return false;
    const whose = spec.whose ?? "any";
    // "…that player controls", for one player by seat (Dismantling Wave).
    if (typeof whose === "object") {
      const seated = playerAtSeat(state.turnOrder, forPlayer, whose.seat);
      if (seated === undefined || object.controller !== seated) return false;
    }
    if (whose === "you" && object.controller !== forPlayer) return false;
    if (whose === "opponent" && object.controller === forPlayer) return false;
    if (whose === "trigger-player" && (source?.triggerPlayer === undefined || object.controller !== source.triggerPlayer)) {
      return false;
    }
    if (whose === "defending-player" && !isDefendingPlayerFor(state, source, object.controller)) return false;
    if (
      spec.attacking === "trigger-player" &&
      (source?.triggerPlayer === undefined || object.attacking !== source.triggerPlayer)
    ) {
      return false;
    }
    if (
      spec.protectedBy === "trigger-player" &&
      (source?.triggerPlayer === undefined || object.protector !== source.triggerPlayer)
    ) {
      return false;
    }
    // "You can't choose an untapped permanent as this spell's target as you
    // cast it" (Dream Leash): asked only as the target is chosen —
    // resolution judges the slot without it (`resolvingTargetSpec`), and
    // nothing chooses a slot read untargeted: an Aura's enchant ability
    // (`Game.canEnchant`, rule 303.4a), a slot the event filled.
    if (
      targeted &&
      spec.asChosen !== undefined &&
      !matchesFilter(state, registry, ref.object, spec.asChosen, targetFilterContext(forPlayer, source))
    ) {
      return false;
    }
    return matchesFilter(state, registry, ref.object, spec.filter, targetFilterContext(forPlayer, source));
  }
  // A filtered spell on the stack.
  if (typeof spec === "object" && spec.kind === "spell") {
    if (ref.kind !== "object" || !isSpellOnStack(state, ref.object)) return false;
    const whose = spec.whose ?? "any";
    const controller = state.objects[ref.object].controller;
    if (whose === "you" && controller !== forPlayer) return false;
    if (whose === "opponent" && controller === forPlayer) return false;
    return matchesFilter(state, registry, ref.object, spec.filter, targetFilterContext(forPlayer, source));
  }
  // A spell on the stack or a permanent on the battlefield, whichever it is.
  if (typeof spec === "object" && spec.kind === "spell-or-permanent") {
    if (ref.kind !== "object") return false;
    const object = state.objects[ref.object];
    if (object === undefined) return false;
    if (!isSpellOnStack(state, ref.object) && object.zone !== "battlefield") return false;
    const whose = spec.whose ?? "any";
    if (whose === "you" && object.controller !== forPlayer) return false;
    if (whose === "opponent" && object.controller === forPlayer) return false;
    return (
      spec.filter === undefined ||
      matchesFilter(state, registry, ref.object, spec.filter, targetFilterContext(forPlayer, source))
    );
  }
  // A spell or an ability on the stack, in one slot.
  if (typeof spec === "object" && spec.kind === "stack") {
    if (ref.kind !== "object") return false;
    const object = state.objects[ref.object];
    if (object === undefined || object.zone !== "stack") return false;
    if (object.kind === "ability") {
      if (!spec.abilities) return false;
    } else {
      if (object.kind !== "card" || spec.spells === "none") return false;
      if (spec.spells === "instant-or-sorcery") {
        const t = registry.get(printedCardName(object)).types;
        if (!t.includes("instant") && !t.includes("sorcery")) return false;
      }
    }
    if (spec.singleTarget === true && chosenTargetCount(object) !== 1) return false;
    if (spec.withTargets === true && chosenTargetCount(object) === 0) return false;
    if (spec.whose === "you" && object.controller !== forPlayer) return false;
    if (spec.whose === "opponent" && object.controller === forPlayer) return false;
    if (spec.targeting !== undefined && !stackObjectTargetsMatch(state, registry, object, spec.targeting, targetFilterContext(forPlayer, source))) {
      return false;
    }
    return true;
  }
  // "Target opponent who has more life than you do" (the Keepers).
  if (typeof spec === "object" && spec.kind === "opponent-compared") {
    const base = spec.comparedTo === "active-player" ? activePlayerOf(state) : forPlayer;
    if (!isLivingPlayer(state, ref) || ref.kind !== "player" || ref.player === base) return false;
    const lead = playerStat(state, registry, ref.player, spec.stat) - playerStat(state, registry, base, spec.stat);
    return spec.fewer === true ? -lead >= spec.by : lead >= spec.by;
  }
  // A narrowed activated or triggered ability on the stack.
  if (typeof spec === "object" && spec.kind === "ability") {
    if (ref.kind !== "object") return false;
    const ability = state.objects[ref.object];
    if (ability === undefined || ability.zone !== "stack" || ability.kind !== "ability") return false;
    if (spec.whose === "you" && ability.controller !== forPlayer) return false;
    if (spec.whose === "opponent" && ability.controller === forPlayer) return false;
    // A chapter ability is a triggered ability (rule 714.2b).
    if (spec.abilityKind !== undefined) {
      const kind = ability.abilityKind === "chapter" ? "triggered" : ability.abilityKind;
      if (kind !== spec.abilityKind) return false;
    }
    // A loyalty ability is one activated for a loyalty cost (rule 606.2).
    if (spec.loyalty === true && ability.loyaltyAbility !== true) return false;
    if (spec.sourceTypes !== undefined) {
      const types = abilitySourceTypes(state, registry, ability);
      if (!spec.sourceTypes.some((t) => types.includes(t))) return false;
    }
    // "From another … source": not the source of the ability choosing.
    if (spec.otherSource === true && source?.object !== undefined && ability.sourceObjectId === source.object) {
      return false;
    }
    if (spec.sourceFilter !== undefined && !abilitySourceMatches(state, registry, ability, spec.sourceFilter, forPlayer)) {
      return false;
    }
    return spec.singleTarget !== true || chosenTargetCount(ability) === 1;
  }
  // A card in exile (rule 406): face down, it has no characteristics (406.3a).
  if (typeof spec === "object" && spec.kind === "card-in-exile") {
    if (ref.kind !== "object") return false;
    const object = state.objects[ref.object];
    if (object === undefined || object.zone !== "exile" || object.kind !== "card") return false;
    const whose = spec.whose ?? "any";
    if (whose === "you" && object.owner !== forPlayer) return false;
    if (whose === "opponent" && object.owner === forPlayer) return false;
    if (whose === "trigger-player" && (source?.triggerPlayer === undefined || object.owner !== source.triggerPlayer)) {
      return false;
    }
    const faceDown = object.exiledFaceDown !== undefined;
    if (faceDown && (spec.faceUp === true || spec.filter !== undefined)) return false;
    if (spec.linked === true && !exiledWithTargetSource(state, object, source)) return false;
    // `thisWay` is rewritten to `among` as the reflexive ability triggers.
    if (spec.thisWay !== undefined && spec.among === undefined) return false;
    if (spec.among !== undefined && !spec.among.includes(ref.object)) return false;
    return (
      spec.filter === undefined ||
      matchesFilter(state, registry, ref.object, spec.filter, targetFilterContext(forPlayer, source))
    );
  }
  // "Target player who lost life this turn" (Rix Maadi Guildmage).
  if (typeof spec === "object" && spec.kind === "player-with-turn-stat") {
    if (ref.kind !== "player" || !isLivingPlayer(state, ref)) return false;
    if (spec.opponent === true && ref.player === forPlayer) return false;
    return turnStatOf(state, ref.player, spec.turnStat) > 0;
  }
  // "Target player who was dealt combat damage by [this] this turn" (Hope
  // of Ghirapur), "…dealt damage by this creature this turn" (Wicked Akuba),
  // "target opponent previously dealt damage by it" (Diseased Vermin): by the
  // source in the stint it's in, or was in as it left (rule 400.7) — a
  // sacrificed source still knows.
  if (typeof spec === "object" && spec.kind === "player-dealt-damage-by-source") {
    if (ref.kind !== "player" || !isLivingPlayer(state, ref) || source?.object === undefined) return false;
    if (spec.opponent === true && ref.player === forPlayer) return false;
    const live = state.objects[source.object];
    const stint =
      source.sourceStint ??
      (live?.zone === "battlefield" ? (live.zoneChangeCount ?? 0) : source.lastKnown?.zoneChangeCount);
    if (stint === undefined) return false;
    if (spec.ever === true) {
      return damagedPlayersBy(state, source.object, stint, spec.combat === true).includes(ref.player);
    }
    return entriesThisTurn(state, "damage").some(
      (entry) =>
        (spec.combat !== true || entry.combat !== undefined) &&
        entry.object === source.object &&
        entry.stint === stint &&
        entry.target?.kind === "player" &&
        entry.target.player === ref.player,
    );
  }
  // The structured graveyard spec.
  if (typeof spec === "object") {
    if (ref.kind !== "object") return false;
    const object = state.objects[ref.object];
    if (object === undefined || object.zone !== "graveyard" || object.kind !== "card") {
      return false;
    }
    const whose = spec.whose ?? "any";
    // "…in that player's graveyard", for one player by seat (Afterlife from
    // the Loam).
    if (typeof whose === "object") {
      const seated = playerAtSeat(state.turnOrder, forPlayer, whose.seat);
      if (seated === undefined || object.owner !== seated) return false;
    }
    if (whose === "you" && object.owner !== forPlayer) return false;
    if (whose === "opponent" && object.owner === forPlayer) return false;
    if (whose === "defending-player" && !isDefendingPlayerFor(state, source, object.owner)) return false;
    if (whose === "trigger-player" && (source?.triggerPlayer === undefined || object.owner !== source.triggerPlayer)) {
      return false;
    }
    // Printed characteristics: layer effects don't reach a graveyard, and
    // `matchesFilter` degrades to printed values off the battlefield anyway.
    return (
      spec.filter === undefined ||
      matchesFilter(state, registry, ref.object, spec.filter, targetFilterContext(forPlayer, source))
    );
  }
  switch (spec) {
    case "player":
      return isLivingPlayer(state, ref);
    case "opponent":
      return isLivingPlayer(state, ref) && ref.kind === "player" && ref.player !== forPlayer;
    case "opponent-whose-turn-it-is":
      return (
        isLivingPlayer(state, ref) &&
        ref.kind === "player" &&
        ref.player !== forPlayer &&
        ref.player === state.turnOrder[state.turn.activePlayerIndex]
      );
    case "creature":
      return ref.kind === "object" && isLivingCreature(state, registry, ref.object);
    case "nonblack-creature":
      return (
        ref.kind === "object" &&
        isLivingCreature(state, registry, ref.object) &&
        !computeCharacteristics(state, registry, ref.object).colors.has("B")
      );
    case "creature-you-control":
      return (
        ref.kind === "object" &&
        isLivingCreature(state, registry, ref.object) &&
        state.objects[ref.object].controller === forPlayer
      );
    case "land-you-control":
      return (
        ref.kind === "object" &&
        isPermanentOfType(state, registry, ref.object, (t) => t.includes("land")) &&
        state.objects[ref.object].controller === forPlayer
      );
    case "creature-an-opponent-controls":
      return (
        ref.kind === "object" &&
        isLivingCreature(state, registry, ref.object) &&
        state.objects[ref.object].controller !== forPlayer
      );
    case "permanent":
      return (
        ref.kind === "object" &&
        state.objects[ref.object]?.zone === "battlefield"
      );
    case "nonland-permanent":
      return (
        ref.kind === "object" &&
        isPermanentOfType(state, registry, ref.object, (t) => !t.includes("land"))
      );
    case "land":
      return (
        ref.kind === "object" &&
        isPermanentOfType(state, registry, ref.object, (t) => t.includes("land"))
      );
    case "artifact":
      return (
        ref.kind === "object" &&
        isPermanentOfType(state, registry, ref.object, (t) => t.includes("artifact"))
      );
    case "artifact-an-opponent-controls":
      return (
        ref.kind === "object" &&
        isPermanentOfType(state, registry, ref.object, (t) => t.includes("artifact")) &&
        state.objects[ref.object].controller !== forPlayer
      );
    case "nonland-permanent-an-opponent-controls":
      return (
        ref.kind === "object" &&
        isPermanentOfType(state, registry, ref.object, (t) => !t.includes("land")) &&
        state.objects[ref.object].controller !== forPlayer
      );
    case "enchantment":
      return (
        ref.kind === "object" &&
        isPermanentOfType(state, registry, ref.object, (t) => t.includes("enchantment"))
      );
    case "creature-or-enchantment-an-opponent-controls":
      return (
        ref.kind === "object" &&
        isPermanentOfType(
          state,
          registry,
          ref.object,
          (t) => t.includes("creature") || t.includes("enchantment"),
        ) &&
        state.objects[ref.object].controller !== forPlayer
      );
    case "artifact-or-enchantment":
      return (
        ref.kind === "object" &&
        isPermanentOfType(
          state,
          registry,
          ref.object,
          (t) => t.includes("artifact") || t.includes("enchantment"),
        )
      );
    case "artifact-or-creature":
      return (
        ref.kind === "object" &&
        isPermanentOfType(
          state,
          registry,
          ref.object,
          (t) => t.includes("artifact") || t.includes("creature"),
        )
      );
    case "nonartifact-creature":
      return (
        ref.kind === "object" &&
        isPermanentOfType(
          state,
          registry,
          ref.object,
          (t) => t.includes("creature") && !t.includes("artifact"),
        )
      );
    case "creature-or-enchantment":
      return (
        ref.kind === "object" &&
        isPermanentOfType(
          state,
          registry,
          ref.object,
          (t) => t.includes("creature") || t.includes("enchantment"),
        )
      );
    case "creature-defending-player-controls": {
      if (ref.kind !== "object") return false;
      return (
        isLivingCreature(state, registry, ref.object) &&
        isDefendingPlayerFor(state, source, state.objects[ref.object].controller)
      );
    }
    case "creature-attacking-you": {
      if (ref.kind !== "object" || !isLivingCreature(state, registry, ref.object)) return false;
      const attacking = attackedBy(state.objects[ref.object]);
      if (attacking === null) return false;
      // `attacking` is a player, or a planeswalker that player controls.
      return (
        attacking === forPlayer ||
        state.objects[attacking as ObjectId]?.controller === forPlayer
      );
    }
    case "attacking-or-blocking-creature":
      return (
        ref.kind === "object" &&
        isLivingCreature(state, registry, ref.object) &&
        (state.objects[ref.object].attacking !== null ||
          state.objects[ref.object].blocking !== null)
      );
    case "artifact-enchantment-or-nonbasic-land-an-opponent-controls": {
      if (ref.kind !== "object") return false;
      const object = state.objects[ref.object];
      if (object === undefined || object.zone !== "battlefield" || object.controller === forPlayer) {
        return false;
      }
      const types = effectiveTypes(state, registry, object);
      if (types.includes("artifact") || types.includes("enchantment")) return true;
      return types.includes("land") && !effectiveSupertypes(state, registry, object).includes("basic");
    }
    case "spell":
      return ref.kind === "object" && isSpellOnStack(state, ref.object);
    // A spell's types are those of the face on the stack (an Adventure cast as
    // its instant half is an instant spell, not a creature spell, rule 715.3b;
    // a copy of a spell is what it copies), as they are now: Grist, the Hunger
    // Tide is a creature spell, and one cast for its bestow cost isn't.
    case "creature-spell":
      return (
        ref.kind === "object" &&
        isSpellOnStack(state, ref.object) &&
        effectiveTypes(state, registry, state.objects[ref.object]).includes("creature")
      );
    case "noncreature-spell":
      return (
        ref.kind === "object" &&
        isSpellOnStack(state, ref.object) &&
        !effectiveTypes(state, registry, state.objects[ref.object]).includes("creature")
      );
    case "instant-or-sorcery-spell": {
      if (ref.kind !== "object" || !isSpellOnStack(state, ref.object)) return false;
      const t = registry.get(printedCardName(state.objects[ref.object])).types;
      return t.includes("instant") || t.includes("sorcery");
    }
    case "enchantment-instant-or-sorcery-spell": {
      if (ref.kind !== "object" || !isSpellOnStack(state, ref.object)) return false;
      const t = effectiveTypes(state, registry, state.objects[ref.object]);
      return t.includes("enchantment") || t.includes("instant") || t.includes("sorcery");
    }
    case "activated-or-triggered-ability":
      return (
        ref.kind === "object" &&
        state.objects[ref.object]?.zone === "stack" &&
        state.objects[ref.object]?.kind === "ability"
      );
    case "instant-or-sorcery-spell-or-triggered-ability": {
      if (ref.kind !== "object") return false;
      const object = state.objects[ref.object];
      if (object === undefined || object.zone !== "stack") return false;
      if (object.kind === "ability") return object.abilityKind === "triggered" || object.abilityKind === "chapter";
      if (object.kind !== "card") return false;
      const t = registry.get(printedCardName(object)).types;
      return t.includes("instant") || t.includes("sorcery");
    }
    case "instant-or-sorcery-in-your-graveyard": {
      if (ref.kind !== "object") return false;
      const object = state.objects[ref.object];
      if (
        object === undefined ||
        object.zone !== "graveyard" ||
        object.owner !== forPlayer ||
        object.kind !== "card"
      ) {
        return false;
      }
      const types = registry.get(printedCardName(object)).types;
      return types.includes("instant") || types.includes("sorcery");
    }
    case "opponent-or-planeswalker":
      return (
        (isLivingPlayer(state, ref) && ref.kind === "player" && ref.player !== forPlayer) ||
        (ref.kind === "object" &&
          isPermanentOfType(state, registry, ref.object, (t) => t.includes("planeswalker")))
      );
    case "player-or-planeswalker":
      // "**any** player" — including yourself (Clan Defiance). The narrower
      // `opponent-or-planeswalker` above is a different printed wording.
      return (
        isLivingPlayer(state, ref) ||
        (ref.kind === "object" &&
          isPermanentOfType(state, registry, ref.object, (t) => t.includes("planeswalker")))
      );
    case "permanent-or-player":
      return (
        isLivingPlayer(state, ref) || (ref.kind === "object" && state.objects[ref.object]?.zone === "battlefield")
      );
    // `any-target` deliberately falls through — keep them adjacent.
    case "any-target":
      // Rule 115.4: a creature, a player, a planeswalker or a battle.
      // `dealDamage` takes loyalty off a planeswalker it damages and defense
      // counters off a battle (310.6).
      return (
        isLivingPlayer(state, ref) ||
        (ref.kind === "object" &&
          (isLivingCreature(state, registry, ref.object) ||
            isPermanentOfType(state, registry, ref.object, (t) => t.includes("planeswalker") || t.includes("battle"))))
      );
    case "creature-or-player":
      return (
        isLivingPlayer(state, ref) ||
        (ref.kind === "object" && isLivingCreature(state, registry, ref.object))
      );
    default:
      return false;
  }
}

/** Every currently-legal target for `spec` — read inside a computed-value
 * cache region (a pure read of the board: its characteristics reads share one
 * cache — see `withComputedCache`). None that would be a crime, for a player
 * who can't commit one (`crimeProhibited`): that is about the choice, so it's
 * asked here and in {@link invalidTargetReason}, not of {@link isLegalTarget},
 * which a target is judged by again as the spell or ability resolves. */
export function legalTargets(...args: Parameters<typeof legalTargetsUncached>): TargetRef[] {
  return withComputedCache(() => {
    const [state, registry, , forPlayer, source] = args;
    const found = legalTargetsUncached(...args);
    if (found.length === 0 || source?.newTargets === true || !crimeProhibited(state, registry, forPlayer)) return found;
    return found.filter((ref) => !isCrimeTarget(state, ref, forPlayer));
  }, args[0]);
}

/** {@link legalTargets}, outside a region of its own. */
function legalTargetsUncached(
  state: GameState,
  registry: CardRegistry,
  spec: TargetSpec,
  forPlayer: PlayerId,
  source?: TargetSource,
): TargetRef[] {
  // An optional slot offers the same candidates; skipping it isn't a
  // `TargetRef`, so it can't be one of them (see `isOptionalSpec`). An
  // "any number of target …" group offers what each member may be.
  if (typeof spec === "object" && (spec.kind === "optional" || spec.kind === "any-number")) {
    return legalTargets(state, registry, spec.of, forPlayer, source);
  }
  // Each part's candidates, an object two parts accept once.
  if (typeof spec === "object" && spec.kind === "one-of") {
    const seen = new Set<string>();
    return spec.of.flatMap((part) =>
      legalTargets(state, registry, part, forPlayer, source).filter((ref) => {
        const key = ref.kind === "player" ? `p:${ref.player}` : `o:${ref.object}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
    );
  }
  if (typeof spec === "object" && spec.kind === "other") {
    const than = spec.than ?? "source";
    return legalTargets(state, registry, spec.of, forPlayer, source).filter(
      (ref) => !excludedAsOther(state, than, ref, source),
    );
  }
  const out: TargetRef[] = [];
  for (const player of state.turnOrder) {
    const ref: TargetRef = { kind: "player", player };
    if (isLegalTarget(state, registry, spec, ref, forPlayer, source)) out.push(ref);
  }
  for (const id of state.zones.shared.battlefield) {
    const ref: TargetRef = { kind: "object", object: id };
    if (isLegalTarget(state, registry, spec, ref, forPlayer, source)) out.push(ref);
  }
  for (const id of state.zones.shared.stack) {
    const ref: TargetRef = { kind: "object", object: id };
    if (isLegalTarget(state, registry, spec, ref, forPlayer, source)) out.push(ref);
  }
  // Graveyard-targeting specs — only these need the scan, so don't pay it for
  // every other target. `instant-or-sorcery-in-your-graveyard` (Snapcaster
  // Mage) looks only at the targeting player's own graveyard; the structured
  // `card-in-graveyard` spec may reach any of them.
  if (spec === "instant-or-sorcery-in-your-graveyard") {
    for (const id of state.zones.perPlayer[forPlayer].graveyard) {
      const ref: TargetRef = { kind: "object", object: id };
      if (isLegalTarget(state, registry, spec, ref, forPlayer, source)) out.push(ref);
    }
  } else if (typeof spec === "object" && spec.kind === "card-in-graveyard") {
    // Only the graveyards `whose` can reach: a "your graveyard" spell in hand
    // is enumerated on every `legalActions` call, and late in a game each
    // graveyard holds dozens of cards.
    const whose = spec.whose ?? "any";
    const seated = typeof whose === "object" ? playerAtSeat(state.turnOrder, forPlayer, whose.seat) : undefined;
    for (const player of state.turnOrder) {
      if (typeof whose === "object" && player !== seated) continue;
      if (whose === "you" && player !== forPlayer) continue;
      if (whose === "opponent" && player === forPlayer) continue;
      for (const id of state.zones.perPlayer[player].graveyard) {
        const ref: TargetRef = { kind: "object", object: id };
        if (isLegalTarget(state, registry, spec, ref, forPlayer, source)) out.push(ref);
      }
    }
  } else if (typeof spec === "object" && spec.kind === "card-in-exile") {
    for (const id of state.zones.shared.exile) {
      const ref: TargetRef = { kind: "object", object: id };
      if (isLegalTarget(state, registry, spec, ref, forPlayer, source)) out.push(ref);
    }
  }
  return out;
}

/**
 * Is `card` (in exile) linked to the targeting source's battlefield stint —
 * "exiled with this creature" (rule 607.2a: `exiledWith`, or exiled until it
 * leaves, `exiledUntil`)? The stint is the source's current one, or the one
 * it last had on the battlefield if it has left (an ability of it that's
 * still on the stack, rule 608.2h). No source object, no link.
 */
function exiledWithTargetSource(state: GameState, card: GameObject, source: TargetSource | undefined): boolean {
  const id = source?.object;
  const holder = id === undefined ? undefined : state.objects[id];
  if (holder === undefined) return false;
  const stint = holder.zone === "battlefield" ? (holder.zoneChangeCount ?? 0) : holder.lastKnown?.zoneChangeCount;
  if (stint === undefined) return false;
  return [card.exiledWith, card.exiledUntil].some((l) => l !== undefined && l.source === holder.id && l.zoneChangeCount === stint);
}

/**
 * The colour/type identity of a permanent (its computed values), as a
 * {@link TargetSource}.
 *
 * The source may be gone by the time an ability it put on the stack resolves
 * (rule 608.2b — e.g. a creature Saw-in-Half'd, or a Miirym copy exiled at
 * end step, in response to its own trigger). We don't retain last-known
 * characteristics, so degrade to a neutral source (no colours / types — no
 * protection or DEBT clause matches).
 */
export function permanentSource(
  state: GameState,
  registry: CardRegistry,
  id: ObjectId,
): TargetSource {
  if (state.objects[id] === undefined) return { colors: new Set(), types: [] };
  const c = computeCharacteristics(state, registry, id);
  // `object` is carried so a spec can ask about the source itself — see
  // `"creature-defending-player-controls"`.
  return { colors: c.colors, types: c.types, object: id };
}

/** The colour/type identity of a card that isn't on the battlefield — a spell
 * on the stack, or one being cast. Its printed characteristics are the whole
 * story, which is what makes this the two-line sibling of
 * {@link permanentSource}. */
export function cardSource(def: CardDefinition, object?: ObjectId): TargetSource {
  return {
    colors: def.colors,
    types: def.types,
    // Carried when the caller knows which object the card *is* — a spell on
    // the stack, or a card being cast. Only filter-based protection reads it
    // (see `protectionBlocks`): "protection from multicolored" has to ask
    // about the spell itself, and printed colours alone can't answer it once
    // something has changed them.
    ...(object !== undefined ? { object } : {}),
    spell: true,
    aims:
      def.castModal === undefined || def.castModal === null
        ? def.targets
        : [...def.targets, ...def.castModal.modes.flatMap((mode) => mode.targets ?? [])],
  };
}

/**
 * Why `chosen` isn't a valid filling of `specs`, or `null` if it is.
 *
 * The one place that decides a **hole** is allowed: a slot declared
 * `{ kind: "optional" }` ("up to one target creature") may be left empty,
 * every other slot must be filled with a currently-legal target, and the
 * arity must match either way — "up to two" is two optional slots, not a
 * variable count, so the shape of `targets` always mirrors the spec list
 * and each effect's `target:` index stays a fixed position. The one
 * variable count, an "any number of target …" group, is judged against the
 * specs its own choice gives it (`concreteTargetSpecs`): one slot per
 * member, each a distinct legal target.
 */
export function invalidTargetReason(
  state: GameState,
  registry: CardRegistry,
  specs: readonly TargetSpec[],
  chosen: ResolvedTargets,
  player: PlayerId,
  name: string,
  source?: TargetSource,
): string | null {
  const declared = specs;
  if (anyNumberSlot(specs) >= 0) {
    // A group tied to X is judged at the X chosen (`specsAtX`) — by then its
    // bounds are numbers. Each group that isn't the list's last slot ends at
    // an empty slot (`targetSpans`).
    const spans = targetSpans(specs, chosen);
    for (const [slot, spec] of specs.entries()) {
      if (typeof spec !== "object" || spec.kind !== "any-number") continue;
      const { min, max } = groupBounds(spec, chosen);
      const members = spans[slot].members;
      if (members > max) return `${name} takes at most ${max} of those targets`;
      if (members < min) return `${name} takes at least ${min} of those targets`;
      if (slot < specs.length - 1 && !spans[slot].closed) return `${name}'s group of targets ${slot + 1} isn't ended`;
    }
  }
  specs = concreteTargetSpecs(specs, chosen);
  if (chosen.length !== specs.length) {
    return `${name} takes ${specs.length} target(s), got ${chosen.length}`;
  }
  for (let i = 0; i < specs.length; i += 1) {
    const ref = chosen[i];
    if (ref === undefined) {
      if (isOptionalSpec(specs[i])) continue;
      return `${name} needs a target for slot ${i}`;
    }
    if (!isLegalTarget(state, registry, specs[i], ref, player, source)) {
      return `illegal target for ${name}`;
    }
    if (source?.newTargets !== true && isCrimeTarget(state, ref, player) && crimeProhibited(state, registry, player)) {
      return `illegal target for ${name}: it would be a crime`;
    }
  }
  const facts = stateTargetFacts(state, registry);
  const conflict = otherSlotConflict(specs, chosen, facts);
  if (conflict !== null) {
    return `${name}'s target ${conflict.slot + 1} must be another than its target ${conflict.than + 1}`;
  }
  // The group's "total power N or less" — judged on the spec list as
  // declared, whose group carries it.
  if (groupManaValueBroken(declared, chosen, facts)) {
    return `${name}'s targets break their mana value limit`;
  }
  if (groupRelationBroken(declared, chosen, facts)) {
    return `${name}'s targets must have equal toughness, different names or a creature type in common`;
  }
  if (groupPowerExceeded(declared, chosen, facts)) return `${name}'s targets have too much total power`;
  return null;
}

/**
 * The permanents `player` must name at least one of while choosing targets
 * as they cast a spell or activate an ability: each matching an
 * `opponentsMustTarget` static (Standard Bearer's "that player must choose
 * at least one Flagbearer on the battlefield if able", rule 601.2c) of a
 * permanent one of their opponents controls, read from that permanent's
 * controller's side. Empty when no such static is in force.
 */
export function mustTargetCandidates(state: GameState, registry: CardRegistry, player: PlayerId): ObjectId[] {
  // Read on every cast and activation judged (the bots judge many): once a
  // cache region.
  return computedCacheMemo(`must-target ${player}`, () => mustTargetCandidatesUncached(state, registry, player));
}

function mustTargetCandidatesUncached(state: GameState, registry: CardRegistry, player: PlayerId): ObjectId[] {
  const filters: { readonly filter: CardFilter; readonly you: PlayerId; readonly source: ObjectId }[] = [];
  for (const id of state.zones.shared.battlefield) {
    const holder = state.objects[id];
    if (holder === undefined || holder.controller === player) continue;
    if (state.players[holder.controller]?.hasLost === true) continue;
    const own = hasLostAbilities(state, registry, holder) ? [] : registry.get(rulesTextName(holder)).static;
    for (const ability of [...own, ...grantedStatics(state, registry, holder)]) {
      const filter = ability.opponentsMustTarget;
      if (filter === undefined) continue;
      if (ability.condition !== undefined && !staticConditionMet(state, registry, holder, ability.condition)) continue;
      filters.push({ filter, you: holder.controller, source: holder.id });
    }
  }
  if (filters.length === 0) return [];
  return state.zones.shared.battlefield.filter((id) =>
    filters.some(({ filter, you, source }) => matchesFilter(state, registry, id, filter, { you, source })),
  );
}

/**
 * Of {@link mustTargetCandidates}, those a legal target for some slot of
 * `specs` — what a cast or activation by `player` must name one of (the
 * offer's `mustTargetOneOf`). Empty when the requirement asks nothing.
 */
export function requiredTargetsFor(
  state: GameState,
  registry: CardRegistry,
  specs: readonly TargetSpec[],
  player: PlayerId,
  source?: TargetSource,
): ObjectId[] {
  if (specs.length === 0) return [];
  const candidates = mustTargetCandidates(state, registry, player);
  if (candidates.length === 0) return [];
  const options = specs.map((spec) => legalTargets(state, registry, spec, player, source));
  return candidates.filter((id) => options.some((slot) => slot.some((ref) => ref.kind === "object" && ref.object === id)));
}

/**
 * Why `chosen` — already a valid filling of `specs` ({@link
 * invalidTargetReason}) — breaks a "must choose at least one Flagbearer if
 * able" requirement (Standard Bearer; rules 601.2c, 602.2b), or `null`. It
 * does when it names none of the required permanents and some choice that
 * does would be valid: `withRequiredTarget`'s fit, the one the bots make, so
 * a driver that fits its choice that way is never refused. Casting and
 * activating only: a triggered ability's targets (603.3d) and a copy's new
 * ones (707.10c) aren't chosen while casting or activating.
 */
export function requiredTargetUnmet(
  state: GameState,
  registry: CardRegistry,
  specs: readonly TargetSpec[],
  chosen: ResolvedTargets,
  player: PlayerId,
  name: string,
  source?: TargetSource,
): string | null {
  const required = requiredTargetsFor(state, registry, specs, player, source);
  if (required.length === 0) return null;
  if (chosen.some((ref) => ref !== undefined && ref.kind === "object" && required.includes(ref.object))) return null;
  const options = specs.map((spec) => legalTargets(state, registry, spec, player, source));
  const facts = stateTargetFacts(state, registry);
  const fitted = withRequiredTarget(specs, options, chosen, required, facts);
  if (fitted === null) return null;
  const asResolved = fitted.map((ref) => ref ?? undefined);
  if (invalidTargetReason(state, registry, specs, asResolved, player, name, source) !== null) return null;
  const names = sortedNames(required.map((id) => nameOf(state.objects[id])));
  return `${name} must target ${orList([...new Set(names)])} if able`;
}

/**
 * The {@link TargetFacts} the board answers: who controls an object now
 * (a card off the battlefield, its owner), and its power where it is — a
 * creature card in a graveyard "as it exists in your graveyard" (Reunion of
 * the House's ruling), counting a characteristic-defining ability.
 */
export function stateTargetFacts(state: GameState, registry: CardRegistry): TargetFacts {
  return {
    stackSize: (ref) => {
      const object = ref.kind === "object" ? state.objects[ref.object] : undefined;
      return object?.zone === "battlefield" ? (object.stackCount ?? 1) : 1;
    },
    controllerOf: (ref) => (ref.kind === "object" ? state.objects[ref.object]?.controller : undefined),
    powerOf: (ref) =>
      ref.kind === "object" && state.objects[ref.object] !== undefined
        ? computeCharacteristics(state, registry, ref.object).power
        : 0,
    manaValueOf: (ref) =>
      ref.kind === "object" && state.objects[ref.object] !== undefined
        ? manaValueOfObject(registry, state.objects[ref.object])
        : 0,
    toughnessOf: (ref) =>
      ref.kind === "object" && state.objects[ref.object] !== undefined
        ? computeCharacteristics(state, registry, ref.object).toughness
        : 0,
    nameOf: (ref) =>
      ref.kind === "object" && state.objects[ref.object] !== undefined ? nameOf(state.objects[ref.object]) : "",
    creatureTypesOf: (ref) =>
      ref.kind === "object" && state.objects[ref.object] !== undefined
        ? effectiveSubtypes(state, registry, state.objects[ref.object])
        : [],
    shareTypes: (a, b, share) => {
      const typesOf = (ref: TargetRef): SharedTypeFacts | undefined =>
        ref.kind === "object" && state.objects[ref.object] !== undefined
          ? {
              types: computeCharacteristics(state, registry, ref.object).types,
              subtypes: effectiveSubtypes(state, registry, state.objects[ref.object]),
            }
          : undefined;
      const one = typesOf(a);
      const other = typesOf(b);
      return one !== undefined && other !== undefined && typesShare(one, other, share);
    },
    attachedTo: (ref) => {
      const object = ref.kind === "object" ? state.objects[ref.object] : undefined;
      return object?.zone === "battlefield" ? (object.attachedTo ?? undefined) : undefined;
    },
    // Each side the object it is now: `blockedThisTurn` reads the journal's
    // blocks by stint (rule 400.7).
    blockedThisTurn: (blocker, blocked) => {
      if (blocker.kind !== "object" || blocked.kind !== "object") return false;
      const one = state.objects[blocker.object];
      const other = state.objects[blocked.object];
      if (one === undefined || other === undefined) return false;
      const filter: CardFilter = {
        blockedThisTurn: { relation: "blocked", with: [{ object: other.id, stint: other.zoneChangeCount ?? 0 }] },
      };
      return matchesFilter(state, registry, one.id, filter, { you: one.controller });
    },
    dealtCombatDamageTo: (dealer, player) => {
      const object = dealer.kind === "object" ? state.objects[dealer.object] : undefined;
      return object !== undefined && dealtCombatDamageThisCombat(state, object.id, object.zoneChangeCount ?? 0, player);
    },
  };
}

/** An object's types, for {@link typesShare}: its card types and its
 * subtypes, a changeling's every-creature-type marker included — as it is
 * now, or as it last existed (`LastKnownInfo` has both). */
export interface SharedTypeFacts {
  readonly types: readonly CardType[];
  readonly subtypes: readonly string[];
}

/**
 * Do two objects share a type of `share`'s kind (`none` aside — the
 * relation negates this)? A card type among `share.among` when it names
 * some (rule 205.2a); a creature type (205.3m) through `hasSubtype`, so a
 * changeling on either side shares one with anything that has one
 * (702.73a), and one with no creature type shares none.
 */
export function typesShare(a: SharedTypeFacts, b: SharedTypeFacts, share: TargetShare): boolean {
  if (share.kind === "card") {
    return a.types.some((t) => (share.among === undefined || share.among.includes(t)) && b.types.includes(t));
  }
  return a.subtypes.some((s) => (s === EVERY_CREATURE_TYPE || isCreatureType(s)) && hasSubtype(b.subtypes, s));
}
