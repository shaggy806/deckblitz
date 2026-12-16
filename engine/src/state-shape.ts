/**
 * One fixed form for the records a game's state is made of: every object has
 * the same fields in the same order, set or not, and so does every player,
 * the turn and the state itself.
 *
 * It's for speed alone. JavaScript engines read a field quickly from records
 * built alike, and slowly from one built its own way; a record that had a
 * field deleted, or was filled in by name one field after another, becomes a
 * small hash table and is slowest of all. A bot looks ahead on copies of the
 * game and does little but read them, and every object of every copy was such
 * a table: with one form, a late game's decisions take a quarter less time
 * (2026-12-15).
 *
 * What it asks of the rest of the engine:
 *
 * - a field listed here may be there and `undefined`: what isn't set is asked
 *   with `=== undefined`, never with `in`, and the state's digest, its JSON
 *   and `toEqual` read such a field as missing already;
 * - an optional field of one of these records is cleared with {@link unset},
 *   never `delete` (`test/state-shape.test.ts`).
 *
 * A field missing from a list here costs a little speed where it's set, and
 * nothing else; one that most games set belongs in it. Each list stays under
 * 128 names, past which an object literal loses its fixed form.
 */

import type { GameObject, GameState, PlayerState, TurnState } from "./state.js";
import { WORK, noteWork } from "./work-meter.js";

type Shape<T> = { readonly [K in keyof T]?: undefined };

const u = undefined;

/** A game object's: what every one has, then what cards that have moved,
 * fought or been cast carry. */
const OBJECT: Shape<GameObject> = {
  id: u, cardName: u, faces: u, face: u, owner: u, controller: u, zone: u, tapped: u, damageMarked: u,
  markedByDeathtouch: u, enteredBattlefieldOnTurn: u, summoningSick: u, targets: u, attacking: u, blocking: u,
  blockedBy: u, blocked: u, kind: u, abilityKind: u, sourceObjectId: u, abilityIndex: u, counters: u, modifiers: u,
  timestamp: u, isToken: u, attachedTo: u, isCommander: u, xValue: u, controlEndsAtCleanup: u, copyOf: u,
  phasedOut: u, merged: u, melded: u, textFrom: u, faceDown: u, stackCount: u, zoneChangeCount: u,
  chosenCreatureType: u, grantedFlashback: u, suspended: u, exileAtEndStep: u, foretold: u, foretoldOnTurn: u,
  enteredKicked: u, enteredTimesKicked: u, enteredKickedWith: u, enteredSpectacle: u, enteredSurge: u, enteredDevoured: u,
  enteredConvokedBy: u, enteredPhyrexianPaidWithLife: u, enteredGiftTo: u, enterChoice: u, chosenOnEnter: u,
  onAdventure: u, castVia: u, castFrom: u, playPermission: u, playUses: u, hastyUntilItLeaves: u, controlChanges: u,
  ringBearer: u,
  controlSinceSeq: u, entry: u, untaps: u, tally: u, manaSpent: u, stormCount: u, lastStackManaValue: u,
  lastStackManaSpent: u, lastStackController: u, lastOnStack: u, lastKnown: u, earlierLastKnown: u,
  putIntoGraveyardOn: u, drawnOnTurn: u, milledOnTurn: u, discardedOnTurn: u, handArrivalSeq: u,
  attackedThisTurn: u, attacksThisTurn: u, attackedPlayersThisTurn: u, attackedOnTurns: u, lastAttack: u,
  lostBlockerIn: u, combatDamagedPlayersThisTurn: u, dealtDamage: u, damageThisTurn: u, damageMarkedBy: u,
  dealtDamageToCreatureOnTurn: u, splitFromStack: u, splitFrom: u, exiledByPlayer: u, exiledWith: u, createdWith: u,
  controlEffects: u, goadedBy: u, regenerationShields: u, counterTimestamps: u, blockingAlso: u,
  targetZones: u, targetStints: u, sourceStackedStint: u, sourceZoneChangeCount: u, triggerValue: u, triggerObject: u,
  stackedAtSeq: u, lastKnownRefs: u, grantedAbility: u,
};

const PLAYER: Shape<PlayerState> = {
  id: u, life: u, manaPool: u, maxHandSize: u, hasLost: u, lossReason: u, attemptedDrawFromEmptyLibrary: u,
  commanderCastCounts: u, commanderDamageTaken: u, spellsCastThisTurn: u, usedGraveyardThisTurn: u, energy: u,
  counters: u, printings: u, commanderIdentity: u, commanders: u, startingDeckSize: u, extraLandsThisTurn: u,
  drewInDrawStepThisTurn: u, wouldDrawThisTurn: u, spellsCastThisTurnAs: u, spellNamesCastThisGame: u,
  combatDamageCreatureTypesThisTurn: u, lastTurnTaken: u, turnsTaken: u, turnTakenBefore: u, lastUpkeepSeq: u,
  previousUpkeepSeq: u, currentCombat: u, previousCombat: u, lastAttackedBy: u, attackedByOnTurn: u,
  attackedInCombat: u, attackedThisCombat: u, attackedWithCommanderOnTurn: u, lostOnTurn: u, ringTemptations: u,
  ringChosen: u, enduringStory: u, citysBlessing: u, speed: u, speedAbility: u, radAbility: u, dungeon: u,
  completedDungeons: u, attractionDeck: u, junkyard: u, stickerSheets: u, paradigmResolved: u, untapSkips: u,
  untapSkipsAnyController: u, untapReturns: u, untapStepsToSkip: u, turnsToSkip: u, stepsToSkip: u, noCombatNextTurn: u,
};

const TURN: Shape<TurnState> = {
  number: u, beganAtSeq: u, round: u, activePlayerIndex: u, step: u, isExtra: u, combatPhases: u, mainPhases: u,
  endSteps: u, upkeepSteps: u, extraEndSteps: u, extraUpkeepSteps: u, addedUpkeep: u, addedBeginning: u, addedMain: u,
  addedCombat: u, endsAfterAddedCombat: u, cleanupHadPriority: u, skipsThisTurn: u, skipsEachThisTurn: u, noCombat: u,
  rotationIndex: u,
};

/** The state's own, but for what only a few cards or formats set. */
const STATE: Shape<GameState> = {
  seed: u, rngState: u, rules: u, turnOrder: u, startingPlayer: u, players: u, objects: u, zones: u, phasedOut: u,
  turn: u, priority: u, result: u, pregame: u, revealedThisTurn: u, publicStints: u, ceasedTokens: u,
  tokensLeftBattlefield: u, modesChosenEver: u, standingModeAnswers: u, loopMark: u, awaiting: u, delayedTriggers: u,
  decisionSource: u, pendingBlockerDeclarations: u, pendingTriggers: u, pendingTargetedTrigger: u,
  pendingModalTrigger: u, pendingChooserTrigger: u, pendingCopyTargets: u, pendingRetarget: u, copyTargetsQueue: u,
  spellCopyPlacements: u, departedAbilities: u, pendingDestruction: u, pendingDestructionNoRegen: u,
  pendingDiscards: u, pendingDiscardsToLibrary: u, pendingExerts: u, pendingEnlist: u, pendingAttackCost: u,
  keptByChoice: u, replacementAnswers: u, pendingDraws: u, pendingGraveyardOrders: u, pendingEnterAttacking: u,
  pendingSacrifices: u, pendingSacrificeVictims: u, heldChoices: u, searchShufflesOwed: u, pendingCostSacrifice: u,
  pendingTurnFaceUp: u, pendingAsTurnedFaceUp: u, pendingAsBecomesAttached: u, pendingDayNightTransforms: u,
  deferredCommanderMove: u, pendingCommanderMoves: u, pendingOptionalGraveyardMoves: u, optionalGraveyardGroup: u,
  commanderArrivals: u, pendingPayLifeForUntapped: u, pendingRollShifts: u, suspendedResolutions: u,
  legendRuleKeeps: u, heldCheck: u, ordersOwnTriggers: u, ordersTriggersWhenItMatters: u, permanentPreferences: u,
  takeBacks: u, resolutionSince: u, namedOffSlot: u, repeatSince: u, repeatPass: u, resolvingSource: u,
  resolvingSpell: u, resolvingTargets: u, resolvingController: u, resolvingTriggered: u, endingPhase: u,
  combatBlockLimits: u, playerEffects: u, laterPlayerEffects: u, whileSourceIds: u, whileItControlIds: u,
  playerControl: u, combatChoices: u, attackChoiceRefused: u, turnDefenderAttacks: u, turnUnblockedAssignments: u,
  phasesAfterThisCombat: u, pendingCasualty: u, pendingConspire: u, pendingGifts: u, pendingAlsoCosts: u,
  hexproofPlayers: u, hexproofFromPlayers: u, spellGrantsThisTurn: u, activeReplacements: u, costPriorityTo: u,
  extraTurns: u, extraCombats: u, spellsCastThisTurn: u, spellsCastLastTurn: u, dayNight: u, monarch: u,
  monarchBecameAt: u, monarchAbility: u, emblems: u, combatDamage: u, timestampSeq: u, journal: u, eventLog: u,
  eventSeq: u, nextObjectSeq: u,
};

type Fields = Record<string, unknown>;

/** `value` with `shape`'s fields first, whichever of them it sets; its own
 * values, not copies of them. */
function fitted<T extends object>(shape: Shape<T>, value: T): T {
  const out = { ...shape } as Fields;
  for (const key in value) {
    const field = value[key];
    if (field !== undefined) out[key] = field;
  }
  return out as T;
}

export const gameObjectOf = (fields: GameObject): GameObject => fitted(OBJECT, fields);
export const playerStateOf = (fields: PlayerState): PlayerState => fitted(PLAYER, fields);
export const gameStateOf = (fields: GameState): GameState => {
  const state = fitted(STATE, fields);
  state.turn = fitted(TURN, state.turn);
  return state;
};

let freezeShared = false;

/** Freeze every snapshot {@link copyOfState} shares, so a write into one
 * throws (fuzzing only: `MTG_FREEZE_SNAPSHOTS=1`). */
export function setFreezeSharedSnapshots(on: boolean): void {
  freezeShared = on;
}

function deepFreeze(value: unknown): void {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) return;
  Object.freeze(value);
  for (const key in value) deepFreeze((value as Fields)[key]);
}

/** History, only ever replaced whole: shared between copies (`cloneGameState`). */
function shared(field: object): object {
  if (freezeShared) deepFreeze(field);
  return field;
}

const isSnapshot = (key: string): boolean =>
  key === "lastKnown" || key === "earlierLastKnown" || key === "lastOnStack" || key === "turnStarts";

/** A deep copy of a plain tree (no class instances, `Map`/`Set`, cycles or
 * functions), each record of it built as the one it copies was. */
export function copyPlain(value: unknown): unknown {
  return value !== null && typeof value === "object" ? copyNested(value) : value;
}

function copyNested(value: object): object {
  if (Array.isArray(value)) {
    const out = value.slice() as unknown[];
    for (let i = 0; i < out.length; i += 1) {
      const item = out[i];
      if (item !== null && typeof item === "object") out[i] = copyNested(item);
    }
    return out;
  }
  const out = { ...value } as Fields;
  for (const key in out) {
    const field = out[key];
    if (field !== null && typeof field === "object") out[key] = isSnapshot(key) ? shared(field) : copyNested(field);
  }
  return out;
}

function copyObject(value: GameObject): GameObject {
  noteWork(WORK.copied);
  const out = { ...OBJECT } as Fields;
  for (const key in value) {
    const field = value[key as keyof GameObject] as unknown;
    if (field === undefined) continue;
    out[key] = field !== null && typeof field === "object" ? (isSnapshot(key) ? shared(field) : copyNested(field)) : field;
  }
  return out as unknown as GameObject;
}

/** `cloneGameState`'s work. */
export function copyOfState(state: GameState): GameState {
  const out = gameStateOf(state) as unknown as Fields;
  for (const key in out) {
    const field = out[key];
    if (field !== null && typeof field === "object" && key !== "objects" && key !== "players" && key !== "journal") {
      out[key] = copyNested(field);
    }
  }
  const objects: Record<string, GameObject> = {};
  for (const id in state.objects) objects[id] = copyObject(state.objects[id as keyof typeof state.objects]);
  out.objects = objects;
  const players: Record<string, PlayerState> = {};
  for (const id in state.players) players[id] = playerStateOf(copyNested(state.players[id as keyof typeof state.players]) as PlayerState);
  out.players = players;
  if (state.journal !== undefined) {
    // Its entries and turns are written once and never into again.
    const { entries, turns, ...kept } = state.journal;
    if (freezeShared) {
      entries.forEach(deepFreeze);
      turns.forEach(deepFreeze);
    }
    out.journal = { ...(copyNested(kept) as typeof kept), entries: entries.slice(), turns: turns.slice() };
  }
  return out as unknown as GameState;
}

type OptionalKey<T> = { [K in keyof T]-?: undefined extends T[K] ? K : never }[keyof T];

/** Clear an optional field of one of the state's records: what `delete` would
 * do, without the record losing its fixed form. */
export function unset<T extends object>(from: T, field: OptionalKey<T>): void {
  if (from[field] !== undefined) from[field] = undefined as T[OptionalKey<T>];
}
