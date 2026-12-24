/**
 * One record for "can't" (rule 101.2: "can't" beats "can"). See
 * `docs/plans/need-key-themes.md`, theme 3c's design note (step 7).
 *
 * A {@link Prohibition} says what can't be done, by whom or to what. It has one
 * spelling on a static ability (`StaticAbility.prohibits`) and in an effect
 * (the `prohibit` effect, lowered to a timed static as it resolves), and one
 * read: {@link liveProhibitions}, then a player or object test at each gate.
 */

import type { CardRegistry } from "./cards/card-registry.js";
import type { StaticAbility, TurnDid } from "./cards/define.js";
import {
  computedCacheMemo,
  emblemStatics,
  grantedStatics,
  hasLostAbilities,
  playerIgnoresStatic,
  staticConditionMet,
  staticsBearing,
  turnStatOf,
} from "./characteristics.js";
import { defendingPlayerOf } from "./combat/eligibility.js";
import { entriesThisTurn } from "./journal.js";
import type { PlayerScope } from "./effects.js";
import { matchesFilter, weightedMatches, type CardFilter } from "./filter.js";
import type { ObjectRef } from "./refs.js";
import { rulesTextName } from "./state.js";
import type { ObjectId, PlayerId } from "./primitives.js";
import type { GameObject, GameState, LastKnownInfo, ZoneType } from "./state.js";
import type { TargetRef, TargetSpec } from "./target.js";

/** A static's words for who a prohibition binds, from its controller's side. */
export type StaticWho =
  | "you"
  | "opponents"
  | "each-player"
  | "enchanted-player"
  /** The controller of the permanent this Aura enchants (Brand of Ill Omen). */
  | "enchanted-controller"
  /** The player this creature is attacking, or that planeswalker's controller
   * (Wardscale Dragon). Nobody when it isn't attacking. */
  | "defending-player";

/** The players a resolved effect named (rule 611.2c: fixed as it resolves). */
export interface BoundPlayers {
  readonly players: readonly PlayerId[];
}

/**
 * "Each opponent **who cast a spell this turn** can't …" (Angelic Arbiter):
 * the players `who` names whose own {@link TurnDid} holds, each asked for
 * themselves as the gate is read. What a player did before the static's
 * source arrived counts, and nothing binds once the source is gone (the
 * Arbiter's rulings).
 */
export interface PlayersWhoDid {
  readonly who: StaticWho;
  /** `against: "you"`: only what they did to the source's controller —
   * "each opponent who **attacked you or a planeswalker you control** this
   * turn can't cast spells" (Sandswirl Wanderglyph): an attacker declared at
   * that player, or at a planeswalker they controlled as it was attacked; a
   * battle they protect isn't one (its ruling). Read from the journal's
   * `attacked` entries. */
  readonly thisTurn: TurnDid | { readonly stat: "attacked"; readonly against: "you" };
}

/**
 * "Each opponent **who controls more creatures than you** can't cast creature
 * spells" (Ward of Bones): the players `who` names who each control more
 * permanents matching `controlsMore` than the source's controller does, a
 * token stack counted as every token in it. Asked as the gate is read, so it
 * comes and goes with the board.
 */
export interface PlayersWhoControlMore {
  readonly who: StaticWho;
  readonly controlsMore: CardFilter;
}

/** What's stored: a static's words, those players by what each did this
 * turn or by what each controls, or the players an effect named. */
export type ProhibitedPlayer = StaticWho | PlayersWhoDid | PlayersWhoControlMore | BoundPlayers;

/** One permanent in the stint an effect named it (rule 400.7). */
export interface BoundObject {
  readonly object: ObjectId;
  readonly stint: number;
}

/**
 * What an object-side act reaches. `object` is a filter from the source's
 * controller's side, so `hostOfSource` ("enchanted creature"), `isSource` and
 * `inZone` ("cards in graveyards") all work; `target` is an effect's spelling
 * ("target creature"), resolved into `objects`.
 */
export interface ObjectSide {
  readonly object?: CardFilter;
  readonly target?: ObjectRef;
  readonly objects?: readonly BoundObject[];
}

/** When a cast or an activation is still allowed — "can cast spells only…". */
export type ProhibitionUnless = "sorcery-timing" | "own-turn";

/** The kinds of ability an `activate` or a paid cost leaves alone. */
export type AbilityExempt = "mana" | "loyalty";

/** One thing that can't be done. `W` is how an effect names a player before
 * it resolves; everything stored has been bound to {@link ProhibitedPlayer}. */
export type Prohibition<W = ProhibitedPlayer> =
  | ({
      /** "Can't cast spells" (rule 601.3). `limit`: only once they've cast
       * this many matching ones this turn, each read as it was cast (Rule of
       * Law). `more`: an effect's "only one more", bound into `limit` as it
       * resolves. `from`/`notFrom`: where the card is as the cast begins
       * (rule 601.2a). `unless`: "only any time they could cast a sorcery",
       * "only during their own turns". `target` (an effect's, bound into
       * `objects`): only that card, in this stint of it — "that player
       * can't play **it**" (Firestorm Phoenix, with a `play-land` beside). */
      readonly act: "cast";
      readonly who: W;
      readonly filter?: CardFilter;
      readonly from?: readonly ZoneType[];
      readonly notFrom?: readonly ZoneType[];
      readonly limit?: number;
      readonly more?: number;
      readonly unless?: ProhibitionUnless;
    } & Pick<ObjectSide, "target" | "objects">)
  | ({
      /** "Can't play lands" (rule 305.2). `target`: as `cast`'s. */
      readonly act: "play-land";
      readonly who: W;
      readonly filter?: CardFilter;
      readonly from?: readonly ZoneType[];
      readonly notFrom?: readonly ZoneType[];
    } & Pick<ObjectSide, "target" | "objects">)
  | ({
      /** "Activated abilities of [these] can't be activated" (rule 602.5).
       * `of` reaches permanents alone (rule 109.2) unless `anyZone`. No `of`,
       * no objects: every ability. `only`: just loyalty abilities, just
       * those with {T} in their costs, or just cycling abilities — "players
       * can't cycle cards" (Stabilizer; typecycling too, rule 702.29f), with
       * `anyZone`, since a card is cycled from a hand. */
      readonly act: "activate";
      readonly who: W;
      readonly of?: CardFilter;
      readonly except?: readonly AbilityExempt[];
      readonly only?: "loyalty" | "tap" | "cycling";
      readonly anyZone?: true;
      readonly unless?: ProhibitionUnless;
    } & Pick<ObjectSide, "target" | "objects">)
  | {
      /** "Can't draw more than N cards each turn"; 0 is "can't draw cards".
       * See `Game.cantDrawMore`. */
      readonly act: "draw";
      readonly who: W;
      readonly perTurn: number;
    }
  | {
      /** "Can't search libraries." `causedByThemselves`: only a search of
       * their own library by an effect they control (Ashiok, Dream Render).
       * `ignoreCost`: any player may pay this for that player to ignore this
       * effect this turn (Leonin Arbiter, rule 116.2d). */
      readonly act: "search";
      readonly who: W;
      readonly causedByThemselves?: true;
      readonly ignoreCost?: string;
    }
  | {
      /** "Can't lose the game" (rule 104.3); conceding still loses (104.3a).
       * `only: "zero-life"`: "don't lose the game for having 0 or less life",
       * which stops rule 704.5a's loss and nothing else. */
      readonly act: "lose-game";
      readonly who: W;
      readonly only?: "zero-life";
    }
  | {
      /** "Can't win the game"; being the last player left still wins (104.2a). */
      readonly act: "win-game";
      readonly who: W;
    }
  | {
      /** "Can't lose life" (rule 119.8): damage is still dealt.
       * `from: "damage"`: "damage doesn't cause you to lose life" (Archon of
       * Coronation), which stops rule 120.3a's result alone: the damage is
       * dealt, with every other result it has, and life is still lost to an
       * effect or paid as a cost. */
      readonly act: "lose-life";
      readonly who: W;
      readonly from?: "damage";
    }
  | {
      /** "Can't gain life" (rule 119.7), for a resolved effect that names its
       * player (Stigma Lasher, "for the rest of the game"). A static's "can't
       * gain life" is still a `would-gain-life` `prevent`. */
      readonly act: "gain-life";
      readonly who: W;
    }
  | {
      /** "Your life total can't change" (rules 119.7, 119.8). */
      readonly act: "change-life";
      readonly who: W;
    }
  | {
      readonly act: "become-monarch";
      readonly who: W;
    }
  | {
      /** "Can't venture into the dungeon more than `perTurn` times each
       * turn" (Keen-Eared Sentry, rule 701.49): a venture past it, Undercity's
       * included (701.49d), doesn't happen. Counted from the journal's
       * `ventured` entries. See `Game.cantVentureMore`. */
      readonly act: "venture";
      readonly who: W;
      readonly perTurn: number;
    }
  | {
      /** "Can't commit crimes" (Jace's Thuuuuunder Junction): casting a
       * spell, activating an ability or putting a triggered ability on the
       * stack, they can't choose a target that makes it a crime (rule 700.13,
       * {@link isCrimeTarget}) — so one with no other target for a slot that
       * needs one isn't cast or activated, and a triggered ability is removed
       * (603.3d). Only that choice: a target already chosen stays legal, and
       * new targets for a copy or for something on the stack are no crime.
       * Read where targets are listed and checked ({@link crimeProhibited}). */
      readonly act: "commit-crime";
      readonly who: W;
    }
  | {
      /** "Can't pay life to cast spells or activate abilities" (Angel of
       * Jubilation). Only those costs: a shock land's life is still paid. */
      readonly act: "pay-life";
      readonly who: W;
      readonly except?: readonly AbilityExempt[];
    }
  | {
      /** "…or sacrifice creatures to cast spells or activate abilities." */
      readonly act: "sacrifice-for-cost";
      readonly who: W;
      readonly filter?: CardFilter;
      readonly except?: readonly AbilityExempt[];
    }
  | {
      /** "Spells and abilities your opponents control can't cause you to
       * discard cards or sacrifice permanents" (Sigarda, Tamiyo). `who` is
       * the player protected. The cause's controller is read as an opponent
       * of the player protected. */
      readonly act: "be-caused";
      readonly who: W;
      readonly what: "discard" | "sacrifice" | "exile";
      /** `"own-triggered"`: "**triggered abilities you control** can't cause
       * you to sacrifice or exile creature tokens you control" (The Master,
       * Multiplied) — the cause is a triggered ability (a chapter ability
       * too) of the player protected, resolving; its `object` narrows what
       * it spares (a permanent they control). See {@link ownTriggerSpares}.
       * Without it, the cause is an opponent's spell or ability. */
      readonly by?: "own-triggered";
      readonly object?: CardFilter;
    }
  | ({
      /** `"be-beamed-up"`: "can't be beamed up" (Marooned) — not returned for a
       * beam me up cost. */
      readonly act: "untap" | "transform" | "phase-in" | "phase-out" | "become-suspected" | "be-beamed-up";
    } & ObjectSide)
  | ({
      /** "Can't become tapped **unless they're being declared as attackers**"
       * (Ood Sphere): no effect taps it, and no cost is paid by tapping it —
       * its own {T}, convoke, crew, enlist and the rest (its ruling). An
       * attack still taps it (rule 508.1f). See `Game.cantBecomeTapped`. */
      readonly act: "become-tapped";
    } & ObjectSide)
  | ({
      /** "Can't enter the battlefield." Without `asEntering`, `object` reads
       * the card where it is ("creature cards in graveyards" — Grafdigger's
       * Cage): it stays there. `asEntering`: the permanent it would be
       * ("**lands** can't enter the battlefield" — Worms of the Earth), read
       * as it would exist on the battlefield (rule 614.12, `judgedAsEntering`:
       * a Clone entering as a copy of a land, a card entering transformed or
       * face down). One kept out stays where it is; a permanent spell that
       * can't enter as it resolves is put into its owner's graveyard (Worms
       * of the Earth's ruling); a token that can't enter isn't created
       * (rule 111.5). */
      readonly act: "enter";
      readonly asEntering?: true;
    } & ObjectSide)
  | ({
      /** "Can't be enchanted / equipped." `other`: "by other Auras".
       * `keepsAttached`: "this effect doesn't remove Auras already attached"
       * (Guardian Beast) — one attached to the object now stays legal there
       * for rule 704.5m; attaching one anew is still barred. */
      readonly act: "be-attached";
      readonly attachment: "aura" | "equipment";
      readonly other?: true;
      readonly keepsAttached?: true;
    } & ObjectSide)
  | ({
      /** "Other players can't gain control of them" (Guardian Beast): no new
       * control effect (rule 613.1b) gives an object it reaches to a player
       * other than this prohibition's controller, and an exchange including
       * one doesn't happen at all (701.12a). One already applying stays.
       * See `Game.controlGainProhibited`. */
      readonly act: "gain-control";
      readonly by: "others";
    } & ObjectSide)
  | ({
      /** "Can't be the target of …" (rules 601.2c, 602.2b). `by`:
       * "`opponents`" is what an opponent of this prohibition's controller
       * controls. `sourceFilter`: the source's own qualities. `only`: spells,
       * or `"spells-and-activated"` — "the targets of spells or activated
       * abilities" (Peace Talks), so a triggered ability may still target it
       * (rule 603.3d: its targets are chosen as it's put on the stack).
       * `aimingOnly`: only by spells and abilities that can target nothing
       * but objects of this subtype, in any mode or slot (Wall of Shadows'
       * "spells that can target only Walls" — its ruling: a modal spell with
       * a mode that can target a non-Wall isn't one); see `aimsOnlySubtype`. */
      readonly act: "be-targeted";
      readonly who?: W;
      readonly by?: "opponents";
      readonly sourceFilter?: CardFilter;
      readonly only?: "spells" | "spells-and-activated";
      readonly aimingOnly?: string;
    } & ObjectSide)
  | ({
      /** "Damage that would be dealt to that creature this turn **can't be
       * prevented**" (rule 615.12 — Whippoorwill): every prevention effect
       * still applies to damage dealt to an object it reaches, preventing
       * none of it. `orRedirected`: "…**or dealt instead to another
       * permanent or player**" — no redirection (614.9) applies to it either.
       * See `Game.damageUnpreventable` / `Game.damageUnredirectable`. */
      readonly act: "have-damage-prevented";
      readonly orRedirected?: true;
    } & ObjectSide)
  | ({
      /** "Can't have counters put on it", "players can't get counters". */
      readonly act: "get-counters";
      readonly who?: W;
      readonly kind?: string;
    } & ObjectSide)
  | ({
      /** "Stun counters can't be removed from permanents your opponents
       * control" (Fear of Sleep Paralysis): counters of `kind` (any kind
       * without it) stay on a permanent it reaches — an effect removing
       * them, chosen or not, a move to another permanent, or the stun
       * counter's own untap replacement (rule 122.1d: it doesn't untap, and
       * the counter stays). Not yet a cost's own counter removal (no card
       * removes a locked kind for a cost). See `Game.countersLocked`. */
      readonly act: "lose-counters";
      readonly kind?: string;
    } & ObjectSide);

/** A prohibition as an effect writes it, before it resolves. */
export type EffectProhibition = Prohibition<PlayerScope>;

/** Every act's name. */
export type ProhibitionAct = Prohibition["act"];

/** The record for one act. */
export type ProhibitionOf<A extends ProhibitionAct> = Extract<Prohibition, { readonly act: A }>;

/** A live prohibition: what says so, and on what. */
export interface LiveProhibition<A extends ProhibitionAct = ProhibitionAct> {
  readonly source: GameObject;
  readonly ability: StaticAbility;
  readonly prohibition: ProhibitionOf<A>;
}

/** Every static with `field` set on the battlefield (granted ones too) and the
 * emblems' — and others of the same permanents', which `visit` passes over. */
function eachStatic(
  state: GameState,
  registry: CardRegistry,
  field: keyof StaticAbility,
  visit: (source: GameObject, ability: StaticAbility) => void,
): void {
  for (const id of staticsBearing(state, registry, field, true)) {
    const source = state.objects[id];
    if (source === undefined || state.players[source.controller]?.hasLost === true) continue;
    if (!hasLostAbilities(state, registry, source)) {
      for (const ability of registry.get(rulesTextName(source)).static) visit(source, ability);
    }
    for (const ability of grantedStatics(state, registry, source)) visit(source, ability);
  }
  for (const { source, ability } of emblemStatics(state)) visit(source, ability);
}

/** Each static's prohibitions. Their conditions are read by
 * {@link liveProhibitions}, never cached here. */
function prohibitionTable(state: GameState, registry: CardRegistry): readonly LiveProhibition[] {
  return computedCacheMemo("prohibitions", () => {
    const out: LiveProhibition[] = [];
    eachStatic(state, registry, "prohibits", (source, ability) => {
      for (const prohibition of ability.prohibits ?? []) out.push({ source, ability, prohibition });
    });
    return out;
  });
}

/** The prohibitions of `act` in force now. */
export function liveProhibitions<A extends ProhibitionAct>(
  state: GameState,
  registry: CardRegistry,
  act: A,
): readonly LiveProhibition<A>[] {
  const out: LiveProhibition<A>[] = [];
  for (const entry of prohibitionTable(state, registry)) {
    if (entry.prohibition.act !== act) continue;
    if (entry.ability.condition !== undefined && !staticConditionMet(state, registry, entry.source, entry.ability.condition)) {
      continue;
    }
    out.push(entry as unknown as LiveProhibition<A>);
  }
  return out;
}

/** Whether `player` declared an attacker this turn at `you` or at a
 * planeswalker `you` controlled as it was attacked (the journal's `attacked`
 * entries; a battle isn't one). */
function attackedPlayerThisTurn(state: GameState, player: PlayerId, you: PlayerId): boolean {
  return entriesThisTurn(state, "attacked").some(
    (e) =>
      e.player === player &&
      (e.target?.kind === "player"
        ? e.target.player === you
        : e.targetWas?.controller === you && e.targetWas.types.includes("planeswalker")),
  );
}

/** How many permanents matching `filter` `player` controls, from their side;
 * a token stack is every token in it. */
function controlledMatching(state: GameState, registry: CardRegistry, player: PlayerId, filter: CardFilter): number {
  return weightedMatches(
    state,
    state.zones.shared.battlefield,
    (id) => state.objects[id].controller === player && matchesFilter(state, registry, id, filter, { you: player }),
  ).reduce((n, m) => n + m.weight, 0);
}

/** Whether `who`, as `source`'s controller reads it, names `player`. */
export function whoBinds(
  state: GameState,
  registry: CardRegistry,
  source: GameObject,
  who: ProhibitedPlayer,
  player: PlayerId,
): boolean {
  if (typeof who === "object") {
    if ("players" in who) return who.players.includes(player);
    if ("controlsMore" in who) {
      return (
        whoBinds(state, registry, source, who.who, player) &&
        controlledMatching(state, registry, player, who.controlsMore) >
          controlledMatching(state, registry, source.controller, who.controlsMore)
      );
    }
    const did = who.thisTurn;
    return (
      whoBinds(state, registry, source, who.who, player) &&
      ("against" in did
        ? attackedPlayerThisTurn(state, player, source.controller)
        : turnStatOf(state, player, did.stat) >= (did.atLeast ?? 1))
    );
  }
  switch (who) {
    case "each-player":
      return true;
    case "you":
      return player === source.controller;
    case "opponents":
      return player !== source.controller;
    case "enchanted-player":
      return player === source.attachedToPlayer;
    case "enchanted-controller": {
      const host = source.attachedTo == null ? undefined : state.objects[source.attachedTo];
      return host?.zone === "battlefield" && host.controller === player;
    }
    case "defending-player": {
      const attacking = source.attacking;
      return attacking != null && defendingPlayerOf(state, attacking) === player;
    }
  }
}

/** The prohibitions of `act` binding `player` now. */
export function prohibitionsOnPlayer<A extends ProhibitionAct>(
  state: GameState,
  registry: CardRegistry,
  act: A,
  player: PlayerId,
): readonly LiveProhibition<A>[] {
  return liveProhibitions(state, registry, act).filter(({ source, prohibition }) => {
    const who = (prohibition as { readonly who?: ProhibitedPlayer }).who;
    return who !== undefined && whoBinds(state, registry, source, who, player);
  });
}

/** Whether a prohibition's object side reaches `id`. Naming none, nothing. */
export function reachesObject(
  state: GameState,
  registry: CardRegistry,
  { source, prohibition }: { readonly source: GameObject; readonly prohibition: ObjectSide },
  id: ObjectId,
): boolean {
  const object = state.objects[id];
  if (object === undefined) return false;
  if (prohibition.objects !== undefined) {
    return prohibition.objects.some((b) => b.object === id && b.stint === (object.zoneChangeCount ?? 0));
  }
  if (prohibition.object === undefined) return false;
  return matchesFilter(state, registry, id, prohibition.object, { you: source.controller, source: source.id });
}

/** Whether `act` can't happen to `id`. */
export function objectProhibited(
  state: GameState,
  registry: CardRegistry,
  act: "untap" | "transform" | "phase-in" | "phase-out" | "enter" | "become-suspected" | "be-beamed-up" | "become-tapped",
  id: ObjectId,
): boolean {
  return liveProhibitions(state, registry, act).some((live) => reachesObject(state, registry, live, id));
}

/** Whether `player` can't lose the game right now (rule 104.3). `reason`:
 * "zero-life" when it's rule 704.5a's loss, the one `only: "zero-life"`
 * stops. Conceding isn't stopped by either (rule 104.3a). */
export function playerCantLoseGame(
  state: GameState,
  registry: CardRegistry,
  player: PlayerId,
  reason?: "zero-life",
): boolean {
  return prohibitionsOnPlayer(state, registry, "lose-game", player).some(
    ({ prohibition }) => prohibition.only === undefined || prohibition.only === reason,
  );
}

/** Whether `player` can't win the game right now; the last player left still
 * wins (rule 104.2a). */
export function playerCantWinGame(state: GameState, registry: CardRegistry, player: PlayerId): boolean {
  return prohibitionsOnPlayer(state, registry, "win-game", player).length > 0;
}

/** Whether `player`'s life total can't change (rules 119.7, 119.8). */
export function playerLifeCantChange(state: GameState, registry: CardRegistry, player: PlayerId): boolean {
  return prohibitionsOnPlayer(state, registry, "change-life", player).length > 0;
}

/** Whether a prohibition stops `player` gaining life (rule 119.7). A life
 * total that can't change can't go up either. */
export function playerGainLifeProhibited(state: GameState, registry: CardRegistry, player: PlayerId): boolean {
  return (
    prohibitionsOnPlayer(state, registry, "gain-life", player).length > 0 ||
    playerLifeCantChange(state, registry, player)
  );
}

/** Whether `player` can't lose life (rule 119.8). A life total that can't
 * change can't lose it either. */
export function playerCantLoseLife(state: GameState, registry: CardRegistry, player: PlayerId): boolean {
  return (
    prohibitionsOnPlayer(state, registry, "lose-life", player).some(({ prohibition }) => prohibition.from === undefined) ||
    playerLifeCantChange(state, registry, player)
  );
}

/** Whether `player` can't get counters of `kind`: any, under Solemnity, or
 * poison ones, with Melira, Sylvok Outcast. */
export function playerCantGetCounters(state: GameState, registry: CardRegistry, player: PlayerId, kind: string): boolean {
  return prohibitionsOnPlayer(state, registry, "get-counters", player).some(
    ({ prohibition }) => prohibition.kind === undefined || prohibition.kind === kind,
  );
}

/** Whether damage dealt to `player` doesn't cause them to lose life (a
 * `lose-life` prohibition `from: "damage"`): rule 120.3a's result is the one
 * thing that doesn't happen. */
export function playerLosesNoLifeToDamage(state: GameState, registry: CardRegistry, player: PlayerId): boolean {
  return prohibitionsOnPlayer(state, registry, "lose-life", player).some(({ prohibition }) => prohibition.from === "damage");
}

/** Whether `source` is a colorless source of damage (Ghostly Flame's
 * `StaticAbility.colorlessDamageSources`): a permanent or a spell on the
 * stack matching a live one's filter from that static's controller's side,
 * or, given `lastKnown`, a source that has left read as it last existed. */
export function isColorlessDamageSource(
  state: GameState,
  registry: CardRegistry,
  source: ObjectId,
  lastKnown: LastKnownInfo | undefined,
): boolean {
  const rules = computedCacheMemo("colorless-damage-sources", () => {
    const out: { readonly source: GameObject; readonly ability: StaticAbility; readonly filter: CardFilter }[] = [];
    eachStatic(state, registry, "colorlessDamageSources", (from, ability) => {
      if (ability.colorlessDamageSources !== undefined) out.push({ source: from, ability, filter: ability.colorlessDamageSources });
    });
    return out;
  });
  if (rules.length === 0) return false;
  const live = state.objects[source];
  if (lastKnown === undefined && (live === undefined || (live.zone !== "battlefield" && live.zone !== "stack"))) return false;
  return rules.some(
    ({ source: from, ability, filter }) =>
      (ability.condition === undefined || staticConditionMet(state, registry, from, ability.condition)) &&
      matchesFilter(state, registry, source, filter, {
        you: from.controller,
        source: from.id,
        ...(lastKnown !== undefined ? { snapshot: lastKnown } : {}),
      }),
  );
}

/** Whether `searcher` can't search `owner`'s library right now, for a search
 * `causedBy` a spell or ability that player controls, unless they paid to
 * ignore that permanent's effect this turn (rule 116.2d). */
export function playerCantSearchLibrary(
  state: GameState,
  registry: CardRegistry,
  searcher: PlayerId,
  owner: PlayerId,
  causedBy: PlayerId,
): boolean {
  return prohibitionsOnPlayer(state, registry, "search", searcher).some(({ source, prohibition }) => {
    if (prohibition.causedByThemselves === true && (causedBy !== searcher || owner !== searcher)) return false;
    return !playerIgnoresStatic(state, searcher, source);
  });
}

/** Whether a spell or ability `causedBy` that player can't make `player` do
 * `what` (Sigarda, Tamiyo). Nothing causes a cost the player pays themself. */
export function causeProhibited(
  state: GameState,
  registry: CardRegistry,
  what: "discard" | "sacrifice",
  player: PlayerId,
  causedBy: PlayerId | undefined,
): boolean {
  if (causedBy === undefined || causedBy === player) return false;
  return prohibitionsOnPlayer(state, registry, "be-caused", player).some(
    ({ source, prohibition }) => prohibition.by === undefined && prohibition.what === what && causedBy !== source.controller,
  );
}

/** Whether the triggered ability resolving now can't make its controller
 * sacrifice or exile `id`, a permanent they control (The Master,
 * Multiplied — a `be-caused` of `by: "own-triggered"`). */
export function ownTriggerSpares(
  state: GameState,
  registry: CardRegistry,
  what: "sacrifice" | "exile",
  id: ObjectId,
): boolean {
  if (state.resolvingTriggered !== true) return false;
  const object = state.objects[id];
  if (object === undefined || object.zone !== "battlefield" || state.resolvingController !== object.controller) return false;
  return prohibitionsOnPlayer(state, registry, "be-caused", object.controller).some(
    ({ source, prohibition }) =>
      prohibition.by === "own-triggered" &&
      prohibition.what === what &&
      (prohibition.object === undefined ||
        matchesFilter(state, registry, id, prohibition.object, { you: source.controller, source: source.id })),
  );
}

/** Whether a cost of this kind is exempted by `except`. */
export function costExempt(
  except: readonly AbilityExempt[] | undefined,
  mana: boolean,
  loyalty = false,
): boolean {
  return except !== undefined && ((mana && except.includes("mana")) || (loyalty && except.includes("loyalty")));
}

/** Whether targeting `ref` is a crime of `by`'s (rule 700.13): an opponent; a
 * permanent, spell or ability an opponent controls; or a card in an opponent's
 * graveyard, which is its owner's (404.1). */
export function isCrimeTarget(state: GameState, ref: TargetRef, by: PlayerId): boolean {
  if (ref.kind === "player") return ref.player !== by;
  const object = state.objects[ref.object];
  if (object === undefined) return false;
  if (object.zone === "battlefield" || object.zone === "stack") return object.controller !== by;
  return object.zone === "graveyard" && object.owner !== by;
}

/** Whether `player` "can't commit crimes" now: none of what
 * {@link isCrimeTarget} names may be chosen as they cast, activate or put a
 * triggered ability on the stack. */
export function crimeProhibited(state: GameState, registry: CardRegistry, player: PlayerId): boolean {
  return prohibitionsOnPlayer(state, registry, "commit-crime", player).length > 0;
}

/** Whether a prohibition stops `forPlayer`, by way of `spell` or `object`,
 * from targeting `ref` (rules 601.2c, 602.2b). */
export function targetProhibited(
  state: GameState,
  registry: CardRegistry,
  ref: TargetRef,
  forPlayer: PlayerId,
  by:
    | { readonly object?: ObjectId; readonly spell?: true; readonly triggered?: true; readonly aims?: readonly TargetSpec[] }
    | undefined,
  spec?: TargetSpec,
): boolean {
  return liveProhibitions(state, registry, "be-targeted").some((live) => {
    const { source, prohibition } = live;
    if (prohibition.by === "opponents" && forPlayer === source.controller) return false;
    if (prohibition.only === "spells" && by?.spell !== true) return false;
    if (prohibition.only === "spells-and-activated" && by?.triggered === true) return false;
    if (prohibition.aimingOnly !== undefined) {
      // The slot asked about, and every other slot of every mode the spell
      // or ability has, can hold only objects of this subtype.
      const subtype = prohibition.aimingOnly;
      if (spec === undefined || ![spec, ...(by?.aims ?? [])].every((aim) => aimsOnlySubtype(aim, subtype))) return false;
    }
    if (
      prohibition.sourceFilter !== undefined &&
      (by?.object === undefined ||
        !matchesFilter(state, registry, by.object, prohibition.sourceFilter, { you: source.controller, source: source.id }))
    ) {
      return false;
    }
    return ref.kind === "object"
      ? reachesObject(state, registry, live, ref.object)
      : prohibition.who !== undefined && whoBinds(state, registry, source, prohibition.who, ref.player);
  });
}

/**
 * Whether the target slot `spec` can hold nothing but objects of `subtype`:
 * every object it could name is required to have it (a filter's `subtype`,
 * a `subtypes` list of that one, or every branch of an `anyOf`). A player, a
 * stack ability, a bare word ("target creature") or a slot with any branch
 * that could hold something else can target a non-Wall. Wall of Shadows'
 * "spells that can target only Walls".
 */
export function aimsOnlySubtype(spec: TargetSpec, subtype: string): boolean {
  if (typeof spec !== "object") return false;
  switch (spec.kind) {
    case "optional":
    case "other":
    case "any-number":
      return aimsOnlySubtype(spec.of, subtype);
    case "one-of":
      return spec.of.every((part) => aimsOnlySubtype(part, subtype));
    case "permanent":
    case "card-in-graveyard":
    case "card-in-exile":
    case "spell":
    case "spell-or-permanent":
      return spec.filter !== undefined && filterRequiresSubtype(spec.filter, subtype);
    default:
      return false;
  }
}

function filterRequiresSubtype(filter: CardFilter, subtype: string): boolean {
  if (filter.subtype === subtype) return true;
  if (filter.subtypes !== undefined && filter.subtypes.length > 0 && filter.subtypes.every((s) => s === subtype)) return true;
  return filter.anyOf !== undefined && filter.anyOf.length > 0 && filter.anyOf.every((f) => filterRequiresSubtype(f, subtype));
}

/** Whether `forPlayer` may target `ref` as though it didn't have hexproof
 * (`targetsIgnoringHexproof`, rule 702.11). */
export function targetsIgnoreHexproof(
  state: GameState,
  registry: CardRegistry,
  ref: TargetRef,
  forPlayer: PlayerId,
): boolean {
  const statics = computedCacheMemo("targets-ignoring-hexproof", () => {
    const out: { readonly source: GameObject; readonly ability: StaticAbility }[] = [];
    eachStatic(state, registry, "targetsIgnoringHexproof", (source, ability) => {
      if (ability.targetsIgnoringHexproof !== undefined) out.push({ source, ability });
    });
    return out;
  });
  return statics.some(({ source, ability }) => {
    const rule = ability.targetsIgnoringHexproof;
    if (rule === undefined) return false;
    if (rule.anyController !== true && forPlayer !== source.controller) return false;
    if (ability.condition !== undefined && !staticConditionMet(state, registry, source, ability.condition)) return false;
    if (ref.kind === "player") return rule.players === "opponents" && ref.player !== source.controller;
    return (
      rule.object !== undefined &&
      matchesFilter(state, registry, ref.object, rule.object, { you: source.controller, source: source.id })
    );
  });
}
