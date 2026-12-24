/** Reference types for spell / ability targets. Pure data, no logic. */

import { shareACreatureType } from "./actions.js";
import type { CardType, TurnStat } from "./cards.js";
import type { StaticCondition } from "./cards/define.js";
import type { EffectAmount } from "./effects.js";
import type { CardFilter, NumCompare, SpellTargetsFilter } from "./filter.js";
import type { Color } from "./mana.js";
import type { ObjectId, PlayerId } from "./primitives.js";

export type TargetRef =
  | { readonly kind: "player"; readonly player: PlayerId }
  | { readonly kind: "object"; readonly object: ObjectId };

/** What a target slot is allowed to point at. */
/** What a {@link TargetSpec} `opponent-compared` compares between players:
 * life, creatures or lands controlled, cards in hand, creature cards in the
 * graveyard. */
export type PlayerStat = "life" | "creatures" | "lands" | "cards-in-hand" | "creature-cards-in-graveyard";

export type TargetSpec =
  | "any-target"
  | "creature"
  /** A creature whose current (computed, layer 5) colours don't include black
   * — Doom Blade / Terror. */
  | "nonblack-creature"
  | "creature-you-control"
  | "creature-an-opponent-controls"
  | "player"
  /** A player other than the one choosing the target ("target opponent" —
   * Iridescent Vinelasher). */
  | "opponent"
  /** An opponent who is the active player — The Beamtown Bullies' "target
   * opponent whose turn it is". There is none on your own turn, so an
   * ability with this slot can only be activated on an opponent's. */
  | "opponent-whose-turn-it-is"
  | "creature-or-player"
  /** An opponent, or any planeswalker (Theater of Horrors' "target opponent
   * or planeswalker"). */
  | "opponent-or-planeswalker"
  /** *Any* player — yourself included — or any planeswalker (Clan Defiance's
   * "target player or planeswalker"). A different printed wording from
   * `opponent-or-planeswalker`, not a synonym. */
  | "player-or-planeswalker"
  /** Any player, yourself included, or any permanent (Ardenn, Intrepid
   * Archaeologist's "target permanent or player"). */
  | "permanent-or-player"
  | "permanent"
  | "nonland-permanent"
  | "land"
  /** A land whose controller is the one choosing — the Karoo lands' "return a
   * land you control to its owner's hand". Modelled as a target because the
   * engine has no "choose a permanent you control" for a return; the
   * divergence (targeting vs choosing) only shows on a land with hexproof or
   * shroud, of which the pool has none. */
  | "land-you-control"
  | "artifact"
  /** An artifact an opponent controls (Vandalblast: "target artifact you
   * don't control"). */
  | "artifact-an-opponent-controls"
  | "artifact-or-enchantment"
  | "creature-or-enchantment"
  /** Putrefy, Bedevil — a single slot that takes either type. */
  | "artifact-or-creature"
  /** Go for the Throat. "Nonartifact" is a restriction on the creature, not a
   * second type, so it can't be expressed by the pair above. */
  | "nonartifact-creature"
  /** A bare enchantment (Aura Mutation: "target enchantment"). */
  | "enchantment"
  /** A creature or enchantment an opponent controls (Feed the Swarm). */
  | "creature-or-enchantment-an-opponent-controls"
  /** A nonland permanent an opponent controls (Cyclonic Rift's unkicked
   * mode: "target nonland permanent you don't control"). */
  | "nonland-permanent-an-opponent-controls"
  /** A creature currently attacking or blocking (Eiganjo, Seat of the
   * Empire's Channel — "target attacking or blocking creature"). */
  | "attacking-or-blocking-creature"
  /** A creature attacking *the targeting player* or a planeswalker they
   * control (Soul Snare). Narrower than `attacking-or-blocking-creature`:
   * at a 3-4 player table someone else's attacker is not your problem. */
  | "creature-attacking-you"
  /**
   * A creature controlled by the player *this ability's source is attacking*
   * — Tyrant's Familiar's "target creature defending player controls".
   *
   * Reads `TargetSource.object` to know which creature is attacking. A
   * source that isn't (a spell: Yare) reaches a creature of any defending
   * player during the combat phase — every opponent of the attacking player
   * (rules 506.2, 508.5a, 802.2) — and none outside it. In a
   * two-player game this coincides with "a creature an opponent controls";
   * at a 3-4 player table it does not, which is why it isn't spelled that way.
   */
  | "creature-defending-player-controls"
  /** An artifact, enchantment, or nonbasic land an opponent controls
   * (Boseiju, Who Endures's Channel). */
  | "artifact-enchantment-or-nonbasic-land-an-opponent-controls"
  /** A spell on the stack (a card, not an ability). */
  | "spell"
  | "creature-spell"
  | "noncreature-spell"
  /** An instant or sorcery spell on the stack (Twincast). */
  | "instant-or-sorcery-spell"
  /** Swan Song — the three types it can counter. */
  | "enchantment-instant-or-sorcery-spell"
  /** An activated or triggered ability on the stack (Sublime Epiphany's
   * "counter target activated or triggered ability"). A mana ability never
   * is one (rule 605.3b); a Saga chapter is a triggered ability (714.2b). */
  | "activated-or-triggered-ability"
  /** An instant spell, a sorcery spell, or a triggered ability on the stack,
   * in one slot (Spider-Sense). A Saga chapter, a delayed or reflexive
   * trigger and a ward trigger are triggered abilities (rules 714.2b, 603.7,
   * 603.12, 702.21a); an activated ability isn't one. */
  | "instant-or-sorcery-spell-or-triggered-ability"
  /** An instant or sorcery card in the targeting player's graveyard
   * (Snapcaster Mage — ROADMAP Phase 6b). */
  | "instant-or-sorcery-in-your-graveyard"
  /**
   * A permanent on the battlefield matching an arbitrary `CardFilter` — the
   * general form, for the shapes that aren't worth their own literal.
   *
   * "Target creature with flying" / "without flying" (Clan Defiance), "target
   * Dragon you control", "target creature with power 4 or greater": these
   * multiply combinatorially, the way graveyard targeting does, so the string
   * literals above stop converging. The literals stay for the common shapes —
   * they read better at the call site and most of the pool already uses them.
   *
   * `whose` defaults to `"any"`. `"trigger-player"` is "that player" of a
   * triggered ability — the player its event names (`TargetSource.triggerPlayer`
   * — Alela, Cunning Conqueror's "goad target creature **that player**
   * controls", the player her Faeries dealt combat damage to).
   * `"defending-player"` is the player the ability's source is attacking, as
   * for `"creature-defending-player-controls"` (Kogla, the Titan Ape's
   * "target artifact or enchantment defending player controls") — or, once
   * it has left combat, the player it was attacking this combat (rule 508.5:
   * Armix, Filigree Thrasher's reflexive target with Armix gone).
   * `{ seat }` is one player, `seat` places after the spell's or ability's
   * controller in turn order (see {@link playerAtSeat}) — a slot bound to
   * "that player": Dismantling Wave's "for each opponent, destroy up to one
   * target artifact or enchantment that player controls" is one optional
   * slot per seat 1–3. A target that has come under anyone else's control
   * since is illegal as it resolves, as it is for the printed card. A spell
   * that changes controller has its targets moved to their players' new
   * slots (`Game.rebindSeatTargets`).
   */
  | {
      readonly kind: "permanent";
      readonly whose?: "any" | "you" | "opponent" | "trigger-player" | "defending-player" | TargetSeat;
      readonly filter: CardFilter;
      /** "…that's **attacking that player**" (Echoing Assault's "target
       * nontoken creature that's attacking that player", the player a
       * `attacks-player` trigger names): attacking that player itself — not
       * a planeswalker they control, which is a different thing to attack
       * (rules 506.3, 509.1a). Needs `TargetSource.triggerPlayer`. */
      readonly attacking?: "trigger-player";
      /** "…battle **that player protects**" (Rampaging Raptor's "target
       * planeswalker that player controls or battle that player protects",
       * a `one-of` beside a `whose: "trigger-player"` planeswalker): its
       * protector (rule 310.8) is the player the trigger names, whoever
       * controls it. Needs `TargetSource.triggerPlayer`. */
      readonly protectedBy?: "trigger-player";
      /** "…**or opponent**" / "…**or player**": a player is a legal target
       * of this slot too — Price of Betrayal's "target artifact, creature,
       * planeswalker, or opponent", Etched Slith's "another target permanent
       * or opponent" (`"opponent"`: a player other than the one choosing;
       * `"any"`: any player). `whose` and `filter` are only the permanent's, so
       * each part has its own: "any target that isn't a Dragon" (rule 115.4) is
       * `typesAnyOf` of creature, planeswalker and battle with `notSubtypes`,
       * every player still legal; "target creature token, player, or
       * planeswalker" (Coalborn Entity) is a `filter.anyOf`; "target opponent,
       * creature an opponent controls, or planeswalker an opponent controls"
       * (Nicol Bolas, God-Pharaoh) is `whose: "opponent"` with `"opponent"`. */
      readonly orPlayer?: "opponent" | "any";
      /** What the player part asks of a player, as `filter` asks of a
       * permanent: only one whose `turnStat` this turn is above 0. "Any target
       * **that was dealt damage this turn**" (Needle Drop) is the three
       * permanent types with `damagedThisTurnBy: {}`, `orPlayer: "any"` and
       * `{ turnStat: "damage-taken" }`. Part of the targeting requirement:
       * read as the target is chosen and again as it resolves (rule 608.2b). */
      readonly playerWith?: { readonly turnStat: TurnStat };
      /** A further requirement the permanent meets **only as the target is
       * chosen**: "You can't choose an untapped permanent as this spell's
       * target as you cast it" (Dream Leash: `{ tapped: true }`). Not part
       * of what the slot is, so it's not read again as the spell resolves
       * (rule 608.2b — {@link resolvingTargetSpec}), and not part of an
       * Aura's enchant ability (rule 303.4a): an Aura put onto the
       * battlefield, or one already attached whose host untaps, needs none
       * of it (the Dream Leash rulings — `Game.canEnchant` asks the slot
       * untargeted, which skips it). */
      readonly asChosen?: CardFilter;
    }
  /**
   * "Target opponent who has **more life than you do** as you activate this
   * ability" — the Keepers' "…who controls more creatures than you do",
   * "…who has at least two more cards in hand than you do". `stat` is
   * compared with the targeting player's own: the opponent's must be at
   * least `by` more (`1` is "more", `2` "at least two more"; a negative `by`
   * is "at least that many fewer"). Creatures and lands count a token
   * stack as every token in it. "As you activate this ability": the
   * comparison is judged only as the target is chosen — as the ability
   * resolves, any opponent still in the game is a legal target
   * ({@link resolvingTargetSpec}).
   */
  /**
   * "Target player **dealt damage by [this] this turn**" (Wicked Akuba): any
   * player the source dealt damage to this turn, in the stint it's in or was
   * in as it left (rule 400.7) — so a sacrificed source still knows. Read
   * from the journal's `damage` entries; checked again as it resolves
   * (608.2b).
   * - `combat`: only combat damage — "target player who was dealt combat
   *   damage by Hope of Ghirapur this turn".
   * - `ever`: on any turn of the game, not only this one — "target opponent
   *   **previously dealt damage by it**" (Diseased Vermin). Read from the
   *   journal's whole-game `damagedPlayersBy` record, which a permanent's
   *   damage to a player writes.
   * - `opponent`: only an opponent of the player choosing ("target
   *   opponent …").
   */
  | {
      readonly kind: "player-dealt-damage-by-source";
      readonly combat?: true;
      readonly ever?: true;
      readonly opponent?: true;
    }
  /**
   * "Target player **who lost life this turn**" (Rix Maadi Guildmage): a
   * living player whose `turnStat` this turn is above 0 (the journal's
   * `TURN_STAT_READS`); `opponent`, only an opponent of the player choosing.
   * Part of the targeting requirement, read as the target is chosen and
   * again as it resolves (rule 608.2b).
   */
  | {
      readonly kind: "player-with-turn-stat";
      readonly turnStat: TurnStat;
      readonly opponent?: true;
    }
  | {
      readonly kind: "opponent-compared";
      readonly stat: PlayerStat;
      readonly by: number;
      /** "At least `by` **fewer**" (Keeper of the Dead), against the player's own. */
      readonly fewer?: true;
      /** The Oaths' "that player chooses target player who controls more
       * creatures than they do and is their opponent", at each player's
       * upkeep (with `targetsChosenBy: "active-player"`): the active player's
       * own is what's compared, and the target is their opponent, its
       * ability's controller possibly among them. Part of the targeting
       * requirement, not "as you activate": as it resolves, a target for whom
       * it's no longer true is illegal (rule 608.2b; the Oaths' rulings). */
      readonly comparedTo?: "active-player";
    }
  /**
   * A card in a graveyard — the general form for a graveyard the way
   * `permanent` is for the battlefield.
   *
   * Every other spec is a string literal because the set of "permanent on the
   * battlefield" shapes is small and enumerable. Graveyard targeting isn't:
   * cards differ on *whose* graveyard and on an arbitrary card filter
   * (Withered Wretch takes any card in any graveyard; Cemetery Reaper a
   * creature card; Haven of the Spirit Dragon a Dragon creature card in
   * **your** graveyard), and spelling each combination as its own literal
   * would not converge.
   *
   * `whose` defaults to `"any"`. `filter` is matched against the card's
   * printed characteristics — layer effects don't reach a graveyard.
   */
  | {
      readonly kind: "card-in-graveyard";
      /** `"defending-player"` reads the graveyard of whoever the ability's
       * source is currently attacking (Rakshasa Debaser), and so needs
       * `TargetSource.object` — the same way
       * `"creature-defending-player-controls"` does. `{ seat }` is one
       * player's graveyard, as for `permanent` — Afterlife from the Loam's
       * "for each player, choose up to one target creature card in that
       * player's graveyard" is one optional slot per seat 0–3.
       * `"trigger-player"` is "that player's graveyard" of a trigger naming a
       * player (Skullsnatcher's "whenever this creature deals combat damage
       * to a player, exile up to two target cards from that player's
       * graveyard"), as for `permanent`. */
      readonly whose?: "any" | "you" | "opponent" | "defending-player" | "trigger-player" | TargetSeat;
      readonly filter?: CardFilter;
    }
  /**
   * A card in exile (rule 406) — Pull from Eternity's "target **face-up**
   * exiled card", Runic Repetition's "target exiled card with flashback **you
   * own**" (`whose` is its owner), Gelatinous Cube's "target creature card
   * with mana value X **exiled with this creature**" (`linked`: rule 607.2a,
   * the cards linked to the source's battlefield stint — `exiledWith`, or
   * exiled until it leaves, `exiledUntil`).
   *
   * A card exiled face down has no characteristics (rule 406.3a), so a
   * `filter` never matches one, and `faceUp` leaves them out even with no
   * filter. `filter` reads the card's printed characteristics.
   */
  | {
      readonly kind: "card-in-exile";
      /** Its owner, as `card-in-graveyard` reads it: `"trigger-player"` is
       * "target face-up card **they own** in exile" of a trigger naming a
       * player (Time Reaper). */
      readonly whose?: "any" | "you" | "opponent" | "trigger-player";
      readonly linked?: true;
      readonly faceUp?: true;
      readonly filter?: CardFilter;
      /**
       * On a `reflexive-trigger`'s slot: "when you do, choose up to one target
       * creature card **exiled this way**" (Espers to Magicite). The cards a
       * resolution exiled are known only while it resolves and the reflexive
       * ability chooses its targets after it's done (rule 603.12), so they're
       * read as it triggers and the slot is rewritten with `among`.
       */
      readonly thisWay?: "exiled";
      /** Never authored: the cards `thisWay` named as the ability triggered. */
      readonly among?: readonly ObjectId[];
    }
  /**
   * A spell on the stack matching a filter — Red Elemental Blast's "counter
   * target **blue** spell", Mental Misstep's "target spell **with mana value
   * 1**". The filter reads the spell as it is on the stack: its printed
   * colours and types, and a mana value that counts its chosen {X} (rule
   * 202.3e). The string specs above stay for the unfiltered shapes.
   */
  | {
      readonly kind: "spell";
      /** Whose spell: "target instant or sorcery spell **you control**".
       * Defaults to `"any"`. */
      readonly whose?: "any" | "you" | "opponent";
      readonly filter: CardFilter;
    }
  /**
   * A spell on the stack **or** a permanent on the battlefield, in one slot
   * — "return target spell or nonland permanent an opponent controls to its
   * owner's hand" (Sink into Stupor). `whose` is the spell's or the
   * permanent's controller: "an opponent controls" reads on both nouns, as
   * in "target creature or planeswalker an opponent controls". `filter` is
   * matched against whichever it is — a spell is never a land, so
   * `notTypes: ["land"]` narrows only the permanents.
   */
  | {
      readonly kind: "spell-or-permanent";
      readonly whose?: "any" | "you" | "opponent";
      readonly filter?: CardFilter;
    }
  /**
   * An activated or triggered ability on the stack, narrowed — the general
   * form of `"activated-or-triggered-ability"`: "target activated or
   * triggered ability **you control**" (Lithoform Engine, Vantress Visions),
   * "… you control **from an enchantment source**" (Weaver of Harmony),
   * "target **triggered** ability you control" (Strionic Resonator). A
   * mana ability never is one (rule 605.3b); a Saga chapter is a triggered
   * ability (714.2b).
   */
  | {
      readonly kind: "ability";
      /** Whose ability: its controller. Defaults to `"any"`. `"opponent"` is
       * also "you don't control" (Nimble Obstructionist): everyone else at the
       * table is an opponent. */
      readonly whose?: "any" | "you" | "opponent";
      /** Only an activated or only a triggered ability — a Saga's chapter
       * ability, a delayed or reflexive trigger and a ward trigger are all
       * triggered (rules 714.2b, 603.7, 603.12, 702.21a). Either when
       * absent. */
      readonly abilityKind?: "activated" | "triggered";
      /** Only a loyalty ability: an activated ability with a loyalty symbol
       * in its cost (rule 606.2), whatever its source is now — "target
       * loyalty ability of a planeswalker" (Verdant Command) adds
       * `sourceTypes: ["planeswalker"]`. */
      readonly loyalty?: true;
      /** Its source has one of these card types — as it is, or as it last
       * existed on the battlefield if it has left there since the ability
       * went on the stack; a card in another zone (a channel ability's) by
       * its printed types. */
      readonly sourceTypes?: readonly CardType[];
      /** Its source matches this filter, read the same way as `sourceTypes`
       * (the object while it's still the one the ability came from, else as
       * it last existed on the battlefield — rule 113.7a): "from a
       * **colorless** source" (Abstruse Archaic, `{ colorless: true }`),
       * "from another **legendary** source **that's not a commander**" (The
       * Peregrine Dynamo, `{ supertype: "legendary", isCommander: false }`).
       * An ability with no source (the monarch's) never matches. */
      readonly sourceFilter?: CardFilter;
      /** "From **another** … source" (The Peregrine Dynamo): not an ability
       * of the permanent whose ability is choosing this target. */
      readonly otherSource?: true;
      /** "Target activated ability **with a single target**" (Reroute): as
       * the `stack` spec's — exactly one target chosen as it went on the
       * stack (rule 115.9a). */
      readonly singleTarget?: true;
    }
  /**
   * A spell or an ability on the stack, in one slot — "target spell or
   * ability" (Deflecting Swat), "target instant spell, sorcery spell,
   * activated ability, or triggered ability" (Return the Favor), "target
   * spell or ability **with a single target**" (Bolt Bend). A mana ability
   * never is one (rule 605.3b); a Saga chapter, a delayed or reflexive trigger
   * and a ward trigger are triggered abilities.
   */
  | {
      readonly kind: "stack";
      /** Which spells: every one, only instants and sorceries, or none. */
      readonly spells: "any" | "instant-or-sorcery" | "none";
      /** Activated and triggered abilities too. */
      readonly abilities: boolean;
      /** "With a single target": exactly one target chosen as it went on the
       * stack (rule 115.9a — the same object twice is two), however many of
       * them are still legal. A slot its own rules filled isn't a target. */
      readonly singleTarget?: true;
      /** "With one or more targets" (Wyll's Reversal): at least one target
       * chosen as it went on the stack, counted as `singleTarget` counts. */
      readonly withTargets?: true;
      /** "…an opponent controls" (Teferi's Response): its controller. */
      readonly whose?: "any" | "you" | "opponent";
      /** "…that targets a land you control" (Teferi's Response): what it
       * targets now, as a spell filter's `targets` reads it. */
      readonly targeting?: SpellTargetsFilter;
    }
  /**
   * A slot that may be left empty — "up to one target creature" (Ajani,
   * Caller of the Pride), "up to two target creatures you don't control"
   * (Hate Mirage), "fights up to one target creature" (Primal Might).
   *
   * "Up to N" is spelled as N optional slots rather than a variable count, so
   * the shape of `targets` still matches the shape of the spec list and every
   * effect's `target:` index stays a fixed position. A skipped slot travels
   * as `null` in `Action.targets` and arrives at resolution as `undefined`,
   * which is what an effect reading `ctx.targets[i]` already checks for.
   */
  | { readonly kind: "optional"; readonly of: TargetSpec }
  /**
   * One slot over several kinds of object, each part with its own filter and
   * zone — "return target **spell or creature** to its owner's hand"
   * (Unsubstantiate), "target instant or sorcery card **from your graveyard or
   * exiled card with flashback you own**" (Sorceress's Schemes), "target
   * artifact card **in a graveyard or artifact on the battlefield**" (Daretti,
   * Ingenious Iconoclast), "target permanent **or suspended card**" (Shivan
   * Sand-Mage). A target is legal when any part accepts it. A part is a plain
   * spec: `optional`, `other` and `any-number` wrap the whole slot, not a part.
   * An effect on such a slot says what happens in each zone, as with
   * `spell-or-permanent`: a `sequence` of a return from each zone, of which
   * only the one from the zone the target is in does anything.
   */
  | { readonly kind: "one-of"; readonly of: readonly TargetSpec[] }
  /**
   * "**another** target …" / "target … **other than** …": whatever `of`
   * accepts, less one object or player — see {@link OtherThan}. Ezuri, Claw
   * of Progress's "another target creature you control" is `{ kind: "other",
   * of: "creature-you-control" }`. Nests either way round with `optional`
   * ("up to one other target creature").
   */
  | {
      readonly kind: "other";
      readonly of: TargetSpec;
      readonly than?: OtherThan;
      /** "…controlled by different players" (Protector of the Wastes): not
       * only another object than the earlier slots `than` names, but one
       * whose controller is none of theirs. Only with a slot relation. As
       * the spell or ability resolves, two such targets controlled by one
       * player are both illegal — one already illegal still lends its
       * controller, as it last existed, to that check (the Run Away Together
       * rulings). Needs {@link TargetFacts}.
       *
       * A slot's player is the player itself for a player target, as for
       * `sameController`: "target player and any number of target attacking
       * creatures **their opponents control**" (Portal Manipulator) — with no
       * teams every other player is an opponent (rule 102.3). There only this
       * slot goes illegal as it resolves; the player is still targeted.
       *
       * `{ slots }` is set by the engine, never authored: the relation to
       * those of `than`'s slots alone — a group's member past the first,
       * whose `than` also names the earlier members only to differ from them
       * ({@link concreteTargetSpecs}). */
      readonly differentController?: true | { readonly slots: readonly number[] };
      /** "…**that player** controls" / "…controlled by **the same**
       * player": the slot's player is that of every slot `than` names —
       * Mutiny's "another target creature that player controls", Goblin
       * Welder's "target artifact card in that player's graveyard",
       * Incriminate's "two target creatures controlled by the same player".
       * A slot's player is the player itself for a player target, the
       * controller of a permanent, and the owner of a card anywhere else
       * (whose graveyard it's in). Only with a slot relation. As the spell
       * or ability resolves, a slot whose player is no longer the other's is
       * illegal (rule 608.2b); one already illegal still lends its player, as
       * it last existed. Needs {@link TargetFacts}. */
      readonly sameController?: true;
      /** With `sameController`: not "another", only the same player's — the
       * slot may name the very object slot `than` names. "Target player or
       * planeswalker and … target creature that player or that planeswalker's
       * controller controls" (Searing Blaze) uses the word "target" twice, so
       * a planeswalker that's also a creature may be chosen for both (rule
       * 115.3). Mutiny's "**another** target creature" stays without it. So
       * with `controllerDamagedThisCombat` (Glen Elendra's two targets). */
      readonly sameObjectAllowed?: true;
      /** "…that **share** a card type" / "…a creature type" / "…share
       * **no** creature types": the slot shares a type of that kind with
       * every slot `than` names (see {@link TargetShare}) — Shifting
       * Loyalties' "two target permanents that share a card type",
       * Legerdemain's "another target permanent that shares one of those
       * types with it", Rivals' Duel's "two target creatures that share no
       * creature types". Only with a slot relation. Checked as targets are
       * chosen (rule 601.2c) and again as the spell or ability resolves
       * (608.2b): a pair that no longer keeps it are both illegal; one
       * already illegal is read as it last existed (Secret Tunnel's and
       * Unbury's rulings). Needs {@link TargetFacts}' `shareTypes`. */
      readonly shares?: TargetShare;
      /** "…target nonland permanent an opponent controls **with equal or
       * lesser mana value**" (Puca's Mischief), "…target creature **with
       * power less than or equal to that creature's power**" (Spawnbroker):
       * this slot's stat against every slot `than` names (see
       * {@link TargetCompare}). Only with a slot relation. Checked as targets
       * are chosen (rule 601.2c — the pair as a set, so a first target with
       * no second to match isn't offered) and again as the spell or ability
       * resolves (608.2b): this slot is illegal once it no longer keeps it
       * with a still-legal other. Needs {@link TargetFacts}' `powerOf`, `toughnessOf` or
       * `manaValueOf`. */
      readonly compares?: TargetCompare;
      /** "…target Equipment **attached to that creature**" (Fiery
       * Annihilation): the slot is attached to the permanent of every slot
       * `than` names. Only with a slot relation. As it resolves, the slot is
       * illegal if it's no longer attached to it, or if that slot is
       * illegal (the rulings; rule 608.2b) — the host stays legal either
       * way. Needs {@link TargetFacts}' `attachedTo`. */
      readonly attachedToThan?: true;
      /** "…target creature **that target Wall blocked this turn**" (Glyph of
       * Delusion, its Wall the earlier slot): this slot `"blocked"`, or was
       * `"blocked-by"`, the permanent of every slot `than` names this turn —
       * `CardFilter.blockedThisTurn`'s look-back (`TurnHistory.blocks`, rules
       * 509.1g-h), each side the object it was at the block (400.7), so it
       * holds after combat, after either has left combat, and through a band
       * blocked whole (702.22h). Only with a slot relation. Checked as targets
       * are chosen (601.2c). Not again as it resolves: a block is history,
       * which can't stop holding while this slot is the object it was (one
       * that has left is illegal anyway, 608.2b), and a Wall gone since
       * leaves the creature still one it blocked. Needs
       * {@link TargetFacts}' `blockedThisTurn`. */
      readonly blockedThisTurnWith?: "blocked" | "blocked-by";
      /** "…target creature you control that dealt combat damage to a player
       * this combat and target creature **that player** controls" (Glen
       * Elendra): this slot's player — its controller — was dealt combat
       * damage this combat by the permanent of every slot `than` names, the
       * object it is now (rule 400.7). Only with a slot relation. Checked as
       * targets are chosen (601.2c), and again as the spell or ability
       * resolves (608.2b): this slot is illegal once someone else controls
       * it; the damage is history, so the other being gone since changes
       * nothing. Needs {@link TargetFacts}' `dealtCombatDamageTo`. */
      readonly controllerDamagedThisCombat?: true;
    }
  /**
   * "Any number of target …" (rule 601.2c: none, one, or as many distinct
   * ones as there are) — Eerie Interlude's "exile any number of target
   * creatures you control". A *group*, usually its list's last slot. An
   * offer lists it as one slot with `of`'s options; a choice fills it with
   * as many distinct targets as the player picks, each one slot of the flat
   * target list from the group's place on, so the slots before it keep their
   * positions. A group anywhere else — two in one list (Filigree Vector), or
   * one with a slot after it (Kamahl's Will with both modes) — has its
   * members ended by an empty slot in the flat list ({@link targetSpans});
   * an effect reaches a later one through `for-each-target`'s `group`. The
   * count chosen is fixed
   * as the spell or ability goes on the stack — see
   * {@link concreteTargetSpecs}, which every check of a choice goes through.
   * An effect reaches the members with `for-each-target` (one at a time,
   * each bound to the group's slot) or a `{ from }` slot list.
   */
  | {
      readonly kind: "any-number";
      readonly of: TargetSpec;
      /** At most this many — Magma Opus's "4 damage divided as you choose
       * among any number of targets", where each target needs at least 1.
       * `"x"` is the spell's own X: "destroy **up to X** target artifacts"
       * (Pest Infestation). X is announced before targets are chosen (rule
       * 601.2b–c), so a choice is judged at the X it was cast with — see
       * {@link specsAtX}. On a spell or activated ability, its group the
       * only slot (Shigeki, Jukai Visionary's channel) or after fixed ones
       * ("exile X target cards from target player's graveyard" — Suffer the
       * Past, with `sameController: { slot: 0 }`). A whole
       * multiple of X is `{ product: ["x", 2] }` — "exile **up to twice X**
       * target cards from graveyards" (Erebos's Intervention), judged the
       * same way ({@link xMultiple}).
       *
       * On a spell another {@link EffectAmount} is read as it's cast, the
       * kicks already announced (rules 601.2b–c): "choose another target for
       * each time this spell was kicked" (Comet Storm: `min` and `max` one
       * plus `{ timesKicked: "source" }`), "up to X target creatures, where X
       * is … as you cast this spell" (Aether Burst).
       *
       * On a triggered or activated ability any {@link EffectAmount} will do
       * — "up to X target artifacts, where X is the number of Vampires you
       * control" (Midnight Arsonist), "up to that many" (a reflexive
       * ability's `{ triggerValue: true }`), and `"x"` the ability's own X
       * (a permanent's enters ability reads the X it was cast with). It is
       * read once, as the targets are chosen: as the ability is put on the
       * stack (rule 603.3d), or as it is activated, before its costs are
       * paid (601.2c, 602.2b — Serra's Liturgy counts its verse counters
       * before it's sacrificed). The count is fixed from then on, like any
       * group's ({@link concreteTargetSpecs}); see {@link specsWithAmounts}. */
      readonly max?: EffectAmount;
      /** On a spell, `max` reads the target chosen for this **earlier
       * slot** — Reap's "return up to X target cards from your graveyard to
       * your hand, where X is the number of black permanents **target
       * opponent** controls as you cast this spell" (`max: { countOf: {
       * colors: ["B"], controlledBy: "you" }, forTarget: 0 }`). The count is
       * read once that slot's target is announced, and fixed from then on
       * (rule 601.2c: "Once the number of targets the spell has is
       * determined, that number doesn't change" — the ruling). As the spell
       * is offered the engine reads it for each of the slot's candidates into
       * `maxFor`, so a client knows the bound for whichever it picks. */
      readonly maxReadsSlot?: number;
      /** Set by the engine, never authored: `max` read for each candidate of
       * `slot` (see `maxReadsSlot`). The group takes at most the `n` of the
       * target chosen there — none while nothing is — read by
       * {@link groupBounds} given the targets chosen so far. */
      readonly maxFor?: GroupMaxFor;
      /** At least this many: `"x"` with `max: "x"` is exactly X — Curse of
       * the Swine's "exile **X** target creatures"; on an ability, any
       * amount, as `max` (Lost in the Maze's "tap X target creatures"). */
      readonly min?: EffectAmount;
      /** "…with total power N or less" (Reunion of the House): the members'
       * powers, as they are where they're targeted, add up to at most this.
       * Checked as they're chosen and again as the spell resolves, when a
       * total over it makes every member illegal (the ruling). Needs
       * {@link TargetFacts}. */
      readonly maxTotalPower?: number;
      /** "…with total mana value N or less" (Patch Up, March from the
       * Tomb): as `maxTotalPower`, over the members' mana values. An
       * amount on an ability, read with its bounds (Orcus, Prince of
       * Undeath's "total mana value X or less"; Ancient Brass Dragon's
       * die roll, a reflexive ability's `{ triggerValue: true }`); `"x"`
       * on a spell is its X. Needs {@link TargetFacts}' `manaValueOf`. */
      readonly maxTotalManaValue?: EffectAmount;
      /** "…that each have a **different** mana value" (Agadeem's
       * Awakening): no two members share one. Checked as they're chosen
       * and again as it resolves, as the totals are. */
      readonly differentManaValues?: true;
      /** "…target creatures **with equal toughness**" (V.A.T.S.): every
       * member's toughness is the first one's. Checked as they're chosen
       * and again as it resolves, over the members still legal then: no
       * longer all equal, every member is illegal (the ruling — "none of
       * the chosen creatures will be destroyed"); a lone one never breaks
       * it. Needs {@link TargetFacts}' `toughnessOf`. */
      readonly equalToughness?: true;
      /** "…target creature cards **with different names**" (Behold the
       * Sinister Six!): no two members share a name. Checked as
       * `differentManaValues` is. Needs {@link TargetFacts}' `nameOf`. */
      readonly differentNames?: true;
      /** "…target creature cards **of the creature type of your choice**"
       * (Aphetto Dredging, Selective Snare): every member is of one creature
       * type, chosen as the spell is cast, before its targets (their
       * rulings, rule 601.2c). Judged as a set here — the members share a
       * creature type (a changeling every one, 702.73a) — and the type, the
       * one they share or the caster's pick among those, is kept as the
       * spell's `chosenCreatureType` (`Game.queueSharedTypeChoice`): the same
       * choices either way round. As it resolves, a member no longer of that
       * type is illegal (608.2b). Needs {@link TargetFacts}'
       * `creatureTypesOf`. */
      readonly oneCreatureType?: true;
      /** Every member's player is the same — "up to two target cards **from
       * a single graveyard**" (Decompose), "two target cards from **an
       * opponent's** graveyard" (Nullmage Advocate: one opponent's) — or,
       * `{ slot }`, the player of that earlier slot: "target player shuffles
       * up to four target cards **from their graveyard**" (Witness the
       * Future). Each member is an `other` slot with `sameController` (see
       * it) — {@link concreteTargetSpecs}. Needs {@link TargetFacts}. */
      readonly sameController?: true | { readonly slot: number };
      /** No two members share a controller — "any number of target tapped
       * creatures **with different controllers**" (Cloud's Limit Break). Each
       * member past the first is an `other` slot with `differentController`
       * (see it) — {@link concreteTargetSpecs} — so as it resolves, two
       * members one player controls by then are both illegal (rule 608.2b).
       * Needs {@link TargetFacts}. */
      readonly differentControllers?: true;
    };

/**
 * What a relation among targets needs to know about one that the reference
 * alone can't say — who controls it, its power — supplied by whoever holds
 * the board: the engine from the state, a client from its view. A chooser
 * without them narrows nothing by these relations (the engine still refuses
 * a choice that breaks one).
 */
/** An "any number of" group's `max` read for each candidate of an earlier
 * slot (the group's `maxFor`, from its `maxReadsSlot`): Reap's count for
 * each opponent it could target. */
export interface GroupMaxFor {
  readonly slot: number;
  readonly by: readonly { readonly target: TargetRef; readonly n: number }[];
}

export interface TargetFacts {
  readonly controllerOf: (ref: TargetRef) => PlayerId | undefined;
  readonly powerOf: (ref: TargetRef) => number;
  /** Its mana value where it is — for a group's `maxTotalManaValue` and
   * `differentManaValues`. Without it those narrow nothing. */
  readonly manaValueOf?: (ref: TargetRef) => number;
  /** Its toughness where it is — for a group's `equalToughness`. Without
   * it that narrows nothing. */
  readonly toughnessOf?: (ref: TargetRef) => number;
  /** Its name — for a group's `differentNames`. Without it that narrows
   * nothing. */
  readonly nameOf?: (ref: TargetRef) => string;
  /** Its subtypes where it is, a changeling's with `EVERY_CREATURE_TYPE` —
   * for a group's `oneCreatureType`. Without it that narrows nothing. */
  readonly creatureTypesOf?: (ref: TargetRef) => readonly string[];
  /** Do `a` and `b` share a type of `share`'s kind (see
   * {@link TargetShare})? `none` isn't this one's to read: the relation
   * negates the answer. Without it an `other` slot's `shares` narrows
   * nothing. */
  readonly shareTypes?: (a: TargetRef, b: TargetRef, share: TargetShare) => boolean;
  /** The permanent it's attached to, if any — for an `other` slot's
   * `attachedToThan`. Without it that narrows nothing. */
  readonly attachedTo?: (ref: TargetRef) => ObjectId | undefined;
  /** Did `blocker` block `blocked` this turn, each the object it is now — for
   * an `other` slot's `blockedThisTurnWith`. Without it that narrows
   * nothing. */
  readonly blockedThisTurn?: (blocker: TargetRef, blocked: TargetRef) => boolean;
  /** Did `dealer`, the object it is now, deal `player` combat damage this
   * combat — for an `other` slot's `controllerDamagedThisCombat`. Without it
   * that narrows nothing. */
  readonly dealtCombatDamageTo?: (dealer: TargetRef, player: PlayerId) => boolean;
  /** How many tokens it is, for a compacted stack on the battlefield (else
   * 1). Each token is another object, so "another target" may name a stack
   * once per token (601.2c, `lockInTargets` then gives each slot its own).
   * Without it a stack is one object: the bots' `targetCombos` search. */
  readonly stackSize?: (ref: TargetRef) => number;
}

/** How many of `ref`'s tokens `picked` hasn't yet named: 0 for anything but
 * a compacted stack with some left, so what's already picked stays out. */
function tokensLeft(
  ref: TargetRef,
  picked: readonly (TargetRef | null | undefined)[],
  facts: TargetFacts | undefined,
): number {
  const size = facts?.stackSize?.(ref) ?? 1;
  if (size <= 1) return 0;
  return Math.max(0, size - picked.filter((p) => p !== null && p !== undefined && sameTarget(ref, p)).length);
}

/** How many different objects `refs` are between them, a stack each of its
 * tokens: what an "another target" group can be filled from. */
export function targetUnits(refs: readonly TargetRef[], facts: TargetFacts | undefined): number {
  return refs.reduce((n, ref) => n + (facts?.stackSize?.(ref) ?? 1), 0);
}

/** Must slot `spec` be attached to the slots its relation names
 * (`attachedToThan`)? Looked for through an `optional` wrapper. */
export function attachedToThanOf(spec: TargetSpec): boolean {
  if (typeof spec !== "object") return false;
  if (spec.kind === "other") return spec.attachedToThan === true;
  if (spec.kind === "optional") return attachedToThanOf(spec.of);
  return false;
}

/** The block slot `spec` must have had with the slots its relation names
 * this turn (`blockedThisTurnWith`), looked for through an `optional`
 * wrapper. */
export function blockedThisTurnWithOf(spec: TargetSpec): "blocked" | "blocked-by" | undefined {
  if (typeof spec !== "object") return undefined;
  if (spec.kind === "other") return spec.blockedThisTurnWith;
  if (spec.kind === "optional") return blockedThisTurnWithOf(spec.of);
  return undefined;
}

/** Did target `ref` block (`"blocked"`) or was it blocked by (`"blocked-by"`)
 * target `other` this turn — `undefined` when the facts can't tell. */
export function blockHolds(
  ref: TargetRef,
  other: TargetRef,
  relation: "blocked" | "blocked-by",
  facts: TargetFacts,
): boolean | undefined {
  if (facts.blockedThisTurn === undefined) return undefined;
  return relation === "blocked" ? facts.blockedThisTurn(ref, other) : facts.blockedThisTurn(other, ref);
}

/** Must the player slot `spec` is about have been dealt combat damage this
 * combat by the slots its relation names (`controllerDamagedThisCombat`)?
 * Looked for through an `optional` wrapper. */
export function controllerDamagedThisCombatOf(spec: TargetSpec): boolean {
  if (typeof spec !== "object") return false;
  if (spec.kind === "other") return spec.controllerDamagedThisCombat === true;
  if (spec.kind === "optional") return controllerDamagedThisCombatOf(spec.of);
  return false;
}

/** Was target `ref`'s player dealt combat damage this combat by target
 * `dealer` — `undefined` when the facts can't tell. */
export function controllerDamagedHolds(ref: TargetRef, dealer: TargetRef, facts: TargetFacts): boolean | undefined {
  if (facts.dealtCombatDamageTo === undefined) return undefined;
  const player = playerOfTarget(ref, facts);
  return player !== undefined && facts.dealtCombatDamageTo(dealer, player);
}

/** Is target `ref` attached to target `host` — `undefined` when the facts
 * can't tell. */
export function attachedHolds(ref: TargetRef, host: TargetRef, facts: TargetFacts): boolean | undefined {
  if (facts.attachedTo === undefined) return undefined;
  return host.kind === "object" && facts.attachedTo(ref) === host.object;
}

/**
 * A relation of shared types between two targets — `other`'s `shares`.
 * `kind` is which types count: `"card"` the card types (rule 205.2a —
 * artifact, battle, creature, enchantment, kindred, land, planeswalker,
 * and instant and sorcery off the battlefield), `"creature"` the creature
 * types (205.3m — a changeling has every one, 702.73a; one with none shares
 * none). `among` narrows the card types that count to these — "shares
 * **one of those types** with it" after "target artifact, creature, or
 * land" (Gauntlets of Chaos). `none` turns it round: "share **no**
 * creature types" (Rivals' Duel).
 */
export interface TargetShare {
  readonly kind: "card" | "creature";
  readonly among?: readonly CardType[];
  readonly none?: true;
}

/** Slot `spec`'s shared-types relation with the slots its relation names,
 * if it has one — through an `optional` wrapper. */
export function sharesOf(spec: TargetSpec): TargetShare | undefined {
  if (typeof spec !== "object") return undefined;
  if (spec.kind === "other") return spec.shares;
  if (spec.kind === "optional") return sharesOf(spec.of);
  return undefined;
}

/**
 * A comparison of one stat between two targets — `other`'s `compares`: the
 * slot's `stat` stands `op` to that of the slot `than` names ("lte": "with
 * equal or lesser mana value", Puca's Mischief).
 */
export interface TargetCompare {
  readonly stat: "mana-value" | "power" | "toughness";
  readonly op: "lt" | "lte" | "eq" | "gte" | "gt";
}

/** Slot `spec`'s stat comparison with the slots its relation names, if it
 * has one — through an `optional` wrapper. */
export function comparesOf(spec: TargetSpec): TargetCompare | undefined {
  if (typeof spec !== "object") return undefined;
  if (spec.kind === "other") return spec.compares;
  if (spec.kind === "optional") return comparesOf(spec.of);
  return undefined;
}

/** Whether two stat values keep a {@link TargetCompare}'s `op`, `mine`
 * the comparing slot's. */
export function compareStats(mine: number, theirs: number, op: TargetCompare["op"]): boolean {
  switch (op) {
    case "lt":
      return mine < theirs;
    case "lte":
      return mine <= theirs;
    case "eq":
      return mine === theirs;
    case "gte":
      return mine >= theirs;
    case "gt":
      return mine > theirs;
  }
}

/** Does target `a` keep a `compares` relation with target `b` — `undefined`
 * when the facts can't tell (a chooser without that stat's read). */
export function comparesHold(
  a: TargetRef,
  b: TargetRef,
  compare: TargetCompare,
  facts: TargetFacts,
): boolean | undefined {
  const read =
    compare.stat === "power" ? facts.powerOf : compare.stat === "toughness" ? facts.toughnessOf : facts.manaValueOf;
  if (read === undefined) return undefined;
  return compareStats(read(a), read(b), compare.op);
}

/** Do targets `a` and `b` keep a `shares` relation — `undefined` when the
 * facts can't tell (a chooser without `shareTypes`). */
export function sharesHold(
  a: TargetRef,
  b: TargetRef,
  share: TargetShare,
  facts: TargetFacts,
): boolean | undefined {
  if (facts.shareTypes === undefined) return undefined;
  const shared = facts.shareTypes(a, b, share);
  return share.none === true ? !shared : shared;
}

/** Is slot `spec` "…controlled by different players" from the slots its
 * relation names? Looked for through an `optional` wrapper. */
export function differentControllerOf(spec: TargetSpec): boolean {
  return differentControllerSlots(spec).length > 0;
}

/** The earlier slots whose players slot `spec` must not share
 * (`differentController`): every slot its relation names, or the `{ slots }`
 * among them. None for a slot without it. Looked for through an `optional`
 * wrapper. */
export function differentControllerSlots(spec: TargetSpec): readonly number[] {
  if (typeof spec !== "object") return [];
  if (spec.kind === "optional") return differentControllerSlots(spec.of);
  if (spec.kind !== "other" || spec.differentController === undefined || !isSlotRelation(spec.than)) return [];
  const named = otherThanSlots(spec.than);
  const which = spec.differentController;
  return which === true ? named : named.filter((slot) => which.slots.includes(slot));
}

/** Must slot `spec` share its player with the slots its relation names
 * (`sameController`)? Looked for through an `optional` wrapper. */
export function sameControllerOf(spec: TargetSpec): boolean {
  if (typeof spec !== "object") return false;
  if (spec.kind === "other") return spec.sameController === true;
  if (spec.kind === "optional") return sameControllerOf(spec.of);
  return false;
}

/** May slot `spec` name the very object its relation names — two instances of
 * the word "target" (`sameObjectAllowed`, rule 115.3)? Looked for through an
 * `optional` wrapper. */
export function sameObjectAllowedOf(spec: TargetSpec): boolean {
  if (typeof spec !== "object") return false;
  if (spec.kind === "other") return spec.sameObjectAllowed === true;
  if (spec.kind === "optional") return sameObjectAllowedOf(spec.of);
  return false;
}

/** The player a target is about, for a `sameController` relation: a player
 * target's own, an object's controller (a card off the battlefield: its
 * owner, which {@link TargetFacts} answers). */
export function playerOfTarget(ref: TargetRef, facts: TargetFacts): PlayerId | undefined {
  return ref.kind === "player" ? ref.player : facts.controllerOf(ref);
}

/** A group's "total power N or less", if it has one. */
export function groupMaxTotalPower(spec: TargetSpec | undefined): number | undefined {
  return typeof spec === "object" && spec.kind === "any-number" ? spec.maxTotalPower : undefined;
}

/** A group's "total mana value N or less", once fixed at a number — an
 * unread amount caps nothing yet ({@link specsWithAmounts}). */
export function groupMaxTotalManaValue(spec: TargetSpec | undefined): number | undefined {
  return typeof spec === "object" && spec.kind === "any-number" && typeof spec.maxTotalManaValue === "number"
    ? spec.maxTotalManaValue
    : undefined;
}

/** Does this list have an "any number of target …" group whose size is tied
 * to the spell's X (`min` or `max` of `"x"`)? */
export function groupReadsX(specs: readonly TargetSpec[]): boolean {
  return specs.some(
    (spec) => isGroupSpec(spec) && (xMultiple(spec.max) !== undefined || xMultiple(spec.min) !== undefined),
  );
}

/** How many times the spell's own X a group's bound is, when it is nothing
 * else: 1 for `"x"`, 2 for "twice X" (`{ product: ["x", 2] }`, either order,
 * a whole number of times). `undefined` for a number or any other amount. */
export function xMultiple(amount: EffectAmount | undefined): number | undefined {
  if (amount === "x") return 1;
  if (typeof amount !== "object" || !("product" in amount) || amount.product.length !== 2) return undefined;
  const [a, b] = amount.product;
  const times = a === "x" ? b : b === "x" ? a : undefined;
  return typeof times === "number" && Number.isInteger(times) && times >= 1 ? times : undefined;
}

/** `specs` with an "any number of target …" group's `"x"` bounds (and a
 * `"x"` total mana value) fixed at `x` — what a choice made at that X is
 * judged against (rule 601.2c). */
export function specsAtX(specs: readonly TargetSpec[], x: number): readonly TargetSpec[] {
  if (!groupReadsX(specs) && !specs.some((spec) => isGroupSpec(spec) && spec.maxTotalManaValue === "x")) {
    return specs;
  }
  return specs.map((spec) =>
    typeof spec === "object" && spec.kind === "any-number"
      ? {
          ...spec,
          ...(xMultiple(spec.max) !== undefined ? { max: x * (xMultiple(spec.max) ?? 1) } : {}),
          ...(xMultiple(spec.min) !== undefined ? { min: x * (xMultiple(spec.min) ?? 1) } : {}),
          ...(spec.maxTotalManaValue === "x" ? { maxTotalManaValue: x } : {}),
        }
      : spec,
  );
}

/** Does this list's "any number of target …" group have a bound or a total
 * that isn't a number yet — an amount (or `"x"`) an ability reads as its
 * targets are chosen? */
export function groupReadsAmount(specs: readonly TargetSpec[]): boolean {
  return specs.some(
    (spec) =>
      isGroupSpec(spec) &&
      [spec.max, spec.min, spec.maxTotalManaValue].some((a) => a !== undefined && typeof a !== "number"),
  );
}

/** Does this list's group have a bound or a total that's an amount other
 * than a spell's `"x"`, which a spell reads as it's cast? */
export function groupReadsCastAmount(specs: readonly TargetSpec[]): boolean {
  return specs.some(
    (spec) =>
      isGroupSpec(spec) &&
      [spec.max, spec.min, spec.maxTotalManaValue].some(
        (a) => a !== undefined && typeof a !== "number" && xMultiple(a) === undefined,
      ),
  );
}

/**
 * `specs` with every amount in its "any number of target …" group — `max`,
 * `min`, `maxTotalManaValue` — read by `value` into a number: a triggered
 * ability's as it's put on the stack, an activated one's as it's activated
 * (see the group's `max`). Everything from there judges a choice against the
 * numbers, and the ability on the stack keeps the count it was given. An
 * amount `value` answers `undefined` for stays as it is.
 */
export function specsWithAmounts(
  specs: readonly TargetSpec[],
  value: (amount: EffectAmount) => number | undefined,
): readonly TargetSpec[] {
  if (!groupReadsAmount(specs)) return specs;
  // `undefined` from `value` leaves that amount unread.
  const read = (a: EffectAmount | undefined) => (a === undefined || typeof a === "number" ? a : (value(a) ?? a));
  return specs.map((spec) => {
    if (typeof spec !== "object" || spec.kind !== "any-number") return spec;
    // A `max` read from another slot's target waits for that target
    // (`maxReadsSlot` — the cast reads it into `maxFor`).
    const max = spec.maxReadsSlot !== undefined ? spec.max : read(spec.max);
    const min = read(spec.min);
    const total = read(spec.maxTotalManaValue);
    return {
      ...spec,
      ...(max !== undefined ? { max } : {}),
      ...(min !== undefined ? { min } : {}),
      ...(total !== undefined ? { maxTotalManaValue: total } : {}),
    };
  });
}

/** A group's numeric bounds; an unfixed `"x"` bounds nothing. A bound read
 * from an earlier slot's target (`maxFor` — Reap) is the chosen target's,
 * `chosen` being the targets chosen so far in the list's own order; nothing
 * chosen there yet, it takes none. Without `chosen`, the most any candidate
 * allows — the most the group could ever hold. */
export function groupBounds(
  spec: TargetSpec,
  chosen?: readonly (TargetRef | null | undefined)[],
): { readonly min: number; readonly max: number } {
  if (typeof spec !== "object" || spec.kind !== "any-number") return { min: 0, max: Number.POSITIVE_INFINITY };
  const min = typeof spec.min === "number" ? spec.min : 0;
  if (spec.maxFor !== undefined) {
    const { slot, by } = spec.maxFor;
    if (chosen === undefined) return { min, max: by.reduce((most, entry) => Math.max(most, entry.n), 0) };
    const at = chosen[slot];
    const entry = at === null || at === undefined ? undefined : by.find((e) => sameTargetRef(e.target, at));
    return { min, max: entry?.n ?? 0 };
  }
  return { min, max: typeof spec.max === "number" ? spec.max : Number.POSITIVE_INFINITY };
}

/** Where a list's "any number of target …" group is (see the `any-number`
 * {@link TargetSpec}), or -1 for a list without one. */
export function anyNumberSlot(specs: readonly TargetSpec[]): number {
  return specs.findIndex((spec) => typeof spec === "object" && spec.kind === "any-number");
}

/** Whether `spec` is an "any number of target …" group. */
function isGroupSpec(spec: TargetSpec | undefined): spec is Extract<TargetSpec, { kind: "any-number" }> {
  return typeof spec === "object" && spec.kind === "any-number";
}

/** Whether a list has a group that isn't its last slot — two groups
 * (Filigree Vector), or one with a slot after it (Kamahl's Will with both
 * modes). Such a group's members end at an empty slot ({@link targetSpans}). */
export function hasClosedGroup(specs: readonly TargetSpec[]): boolean {
  return specs.some((spec, i) => i < specs.length - 1 && isGroupSpec(spec));
}

/**
 * Where one declared slot of a target list sits in the flat list a choice
 * fills — see {@link targetSpans}.
 */
export interface SlotSpan {
  /** Its first place in the flat list. */
  readonly start: number;
  /** How many targets it holds there: 1 for a plain slot (a hole where an
   * optional one was skipped), a group's members for a group. */
  readonly members: number;
  /** A group that isn't its list's last slot whose members have ended: the
   * empty slot that ends them follows them, at `start + members`. */
  readonly closed: boolean;
}

/**
 * Where each declared slot of `specs` sits in the flat target list `chosen`
 * (or, where every group is its list's last slot, a list of that length).
 * A plain slot is one place. An "any number of target …" group is as many
 * as it has members (rule 601.2c): as the list's last slot, every place from
 * its start on; anywhere else — two groups in one list (Filigree Vector's
 * "on each of any number of target creatures and … on each of any number of
 * target artifacts"), or a group with a slot after it (Kamahl's Will's first
 * mode with its second) — its members run to the first empty slot, which
 * ends them and is no target. A partly filled list leaves a group it hasn't
 * ended open, holding everything after its start, and the slots after it
 * not reached (`start` the list's length, no members).
 */
export function targetSpans(
  specs: readonly TargetSpec[],
  chosen: number | readonly (TargetRef | null | undefined)[],
): readonly SlotSpan[] {
  const length = typeof chosen === "number" ? chosen : chosen.length;
  const empty = (i: number): boolean => typeof chosen !== "number" && (chosen[i] === null || chosen[i] === undefined);
  const out: SlotSpan[] = [];
  let at = 0;
  specs.forEach((spec, slot) => {
    const start = Math.min(at, length);
    if (!isGroupSpec(spec)) {
      out.push({ start, members: at < length ? 1 : 0, closed: false });
      at += 1;
      return;
    }
    if (slot === specs.length - 1) {
      out.push({ start, members: Math.max(0, length - at), closed: false });
      at = Math.max(at, length);
      return;
    }
    let end = at;
    while (end < length && !empty(end)) end += 1;
    const closed = end < length;
    out.push({ start, members: Math.max(0, end - at), closed });
    // An open group holds the rest, so nothing after it is reached.
    at = closed ? end + 1 : Number.POSITIVE_INFINITY;
  });
  return out;
}

/** Each group of `specs` with the targets `chosen` gave it — its members,
 * in the order chosen, holes (a member found illegal) left out — and where
 * they sit (`start`, `count`). `shape` is the list as it was chosen, for a
 * `chosen` with members blanked since (rule 608.2b), whose holes would
 * otherwise read as the empty slot that ends a group. */
export function groupMembers(
  specs: readonly TargetSpec[],
  chosen: readonly (TargetRef | null | undefined)[],
  shape: readonly (TargetRef | null | undefined)[] = chosen,
): readonly {
  readonly slot: number;
  readonly spec: TargetSpec;
  readonly start: number;
  readonly count: number;
  readonly members: readonly TargetRef[];
}[] {
  const spans = targetSpans(specs, shape);
  return specs.flatMap((spec, slot) => {
    if (!isGroupSpec(spec)) return [];
    const { start, members } = spans[slot];
    return [
      {
        slot,
        spec,
        start,
        count: members,
        members: chosen
          .slice(start, start + members)
          .filter((ref): ref is TargetRef => ref !== null && ref !== undefined),
      },
    ];
  });
}

/**
 * The declared slot the next pick into a partly filled list `picked` fills,
 * and where in the flat list it goes (`at`, `picked`'s length) — for a
 * group, where its members `start`. A group not yet ended takes the next
 * pick, as another member or the empty slot that ends it. `slot` is
 * `specs.length` once every slot is filled.
 */
export function nextTargetSlot(
  specs: readonly TargetSpec[],
  picked: readonly (TargetRef | null | undefined)[],
): { readonly slot: number; readonly start: number } {
  const spans = targetSpans(specs, picked);
  for (let slot = 0; slot < specs.length; slot += 1) {
    const span = spans[slot];
    if (isGroupSpec(specs[slot])) {
      if (span.closed) continue;
      // An open group takes the next pick — the last slot's always does.
      if (span.start + span.members >= picked.length) return { slot, start: span.start };
      continue;
    }
    if (span.start >= picked.length) return { slot, start: span.start };
  }
  return { slot: specs.length, start: picked.length };
}

/**
 * A spec list as the chosen targets fill it ({@link targetSpans}): each
 * plain slot as declared, then for a group one slot per member — each of its
 * `of` spec, and each after the first "other than" the members before it,
 * since one instance of the word "target" names an object once (rule
 * 601.2c) — and, for a group that isn't the list's last slot, the empty
 * slot that ends it (optional, never filled). A slot's relation to an
 * earlier slot follows that slot to where it sits. A list without a group
 * comes back as it is.
 *
 * `chosen` is the chosen target list — at a cast, an activation or a
 * trigger's choice, and again as it resolves, from the targets it went on
 * the stack with — so every check of a choice judges it against specs of its
 * own shape, and a resolution never re-derives its shape from the board. Its
 * length will do where every group is its list's last slot.
 */
export function concreteTargetSpecs(
  specs: readonly TargetSpec[],
  chosen: number | readonly (TargetRef | null | undefined)[],
): readonly TargetSpec[] {
  const group = anyNumberSlot(specs);
  if (group < 0) return specs;
  const spans = targetSpans(specs, chosen);
  // Where each declared slot now starts, for the relations that name one.
  const moved = new Map(spans.map((span, slot) => [slot, span.start] as const));
  const shifted = spans.some((span, slot) => span.start !== slot);
  const out: TargetSpec[] = [];
  specs.forEach((spec, slot) => {
    const span = spans[slot];
    if (!isGroupSpec(spec)) {
      out.push(shifted && slot > group ? renumberOtherSlots(spec, moved) : spec);
      return;
    }
    // "From a single graveyard": each member shares its player with the ones
    // before it — and, tied to a slot, with that slot's.
    const same = spec.sameController;
    const anchor = typeof same === "object" ? [moved.get(same.slot) ?? same.slot] : [];
    // A group `other` than an earlier slot ("…and up to one other target
    // creature", Graceful Takedown): every member differs from that slot too,
    // in the one `than` a slot's relation is read from.
    const tiedTo = otherThan(spec.of);
    const tied = isSlotRelation(tiedTo) ? otherThanSlots(tiedTo).map((s) => moved.get(s) ?? s) : [];
    for (let member = 0; member < span.members; member += 1) {
      const before = Array.from({ length: member }, (_unused, i) => span.start + i);
      const tiedIn = anchor.length + before.length > 0;
      const than = [...anchor, ...(tiedIn ? tied : []), ...before];
      // "With different controllers": none controlled by an earlier member's
      // controller. "…their opponents control", tied to a player's slot
      // (Portal Manipulator): none that slot's player controls, whoever
      // controls the other members.
      const differ = [
        ...(tiedIn && differentControllerOf(spec.of) ? tied : []),
        ...(spec.differentControllers === true ? before : []),
      ];
      out.push(
        than.length === 0
          ? spec.of
          : {
              kind: "other",
              of: spec.of,
              than: { slots: than },
              ...(same !== undefined ? { sameController: true } : {}),
              ...(differ.length === 0
                ? {}
                : { differentController: differ.length === than.length ? true : { slots: differ } }),
            },
      );
    }
    // The empty slot that ends a group with a slot after it.
    if (span.closed) out.push({ kind: "optional", of: spec.of });
  });
  return out;
}

/** A target slot bound to one player by where they sit — see
 * {@link playerAtSeat}. */
export interface TargetSeat {
  readonly seat: number;
  /** "For each graveyard **with** an instant or sorcery card in it, exile
   * target instant or sorcery card from that graveyard" (Mysterious
   * Stranger): the text defines a target only for a seat whose player has
   * something there to target (rule 601.2c) — one with nothing needs none,
   * where a plain seat slot's live player with nothing to target leaves the
   * spell uncastable or the ability removed (603.3d). Read as the targets are
   * chosen; a slot it defines is required. */
  readonly ifAny?: true;
  /** "For each opponent **who has three or more poison counters as you cast
   * this spell**, put up to one target creature card from that player's
   * graveyard …" (Geth's Summons): the text defines this seat's target only
   * while its player meets the condition — read with that player as "that
   * player" (`who: "that-player"`), as the targets are chosen (rule 601.2c;
   * 603.3d for a trigger). A seat whose player doesn't defines no target: the
   * slot offers nothing. Fixed from then on: a target chosen for it stays
   * defined as the spell resolves, whatever the condition reads by then. */
  readonly onlyIf?: StaticCondition;
}

/**
 * The player `seat` places after `player` in turn order — 0 is `player`
 * themself, 1 the next player, and so on — or `undefined` past the table.
 * What a `{ seat }` target spec is bound to. Turn order keeps a player who
 * has left the game in it, so the others' seats don't shift (a departed
 * player has nothing left to target). A game seats at most four, so seats
 * 1–3 are every opponent and 0–3 every player.
 */
/** The spec a target is judged by as its spell or ability resolves: the
 * same, except that an `opponent-compared` slot's comparison was only "as
 * you activate this ability" — then any opponent will do — and a permanent
 * slot's `asChosen` requirement was only as it was chosen. */
export function resolvingTargetSpec(spec: TargetSpec): TargetSpec {
  if (typeof spec === "object" && spec.kind === "opponent-compared" && spec.comparedTo === undefined) return "opponent";
  return withoutAsChosen(spec);
}

/** `spec` without a permanent slot's `asChosen` requirement (through an
 * `optional`), the slot itself: what's judged as it resolves, and what an
 * Aura's enchant ability allows (rule 303.4a). */
export function withoutAsChosen(spec: TargetSpec): TargetSpec {
  if (typeof spec !== "object") return spec;
  if (spec.kind === "optional") {
    const of = withoutAsChosen(spec.of);
    return of === spec.of ? spec : { ...spec, of };
  }
  if (spec.kind !== "permanent" || spec.asChosen === undefined) return spec;
  const { asChosen: _asChosen, ...rest } = spec;
  return rest;
}

export function playerAtSeat(
  turnOrder: readonly PlayerId[],
  player: PlayerId,
  seat: number,
): PlayerId | undefined {
  const at = turnOrder.indexOf(player);
  if (at < 0 || seat < 0 || seat >= turnOrder.length) return undefined;
  return turnOrder[(at + seat) % turnOrder.length];
}

/** The seat a target spec's slot is bound to, through its `optional`: a
 * `{ seat }` permanent or graveyard card; undefined for any other. */
export function seatOfTargetSpec(spec: TargetSpec): number | undefined {
  const inner = typeof spec === "object" && spec.kind === "optional" ? spec.of : spec;
  if (typeof inner !== "object" || (inner.kind !== "permanent" && inner.kind !== "card-in-graveyard")) return undefined;
  return typeof inner.whose === "object" ? inner.whose.seat : undefined;
}

/** How a `{ seat }` spec names its player in a prompt. */
function seatWords(seat: number, possessive: boolean): string {
  if (seat === 0) return possessive ? "your" : "you";
  const who = seat === 1 ? "the next opponent" : `the opponent ${seat} seats on`;
  return possessive ? `${who}'s` : who;
}

/**
 * What an `other` slot must differ from:
 * - `"source"` (the default) — the spell's or ability's own source, the
 *   usual "another target …" (Brash Taunter's "fights another target
 *   creature").
 * - `"trigger-object"` — the object whose event fired the trigger ("target
 *   creature other than that creature").
 * - `"trigger-player"` — the player the triggering event names (The Lord of
 *   Pain's "another target player": other than the one who cast the spell).
 * - `{ slot }` — the target chosen for an earlier slot of the same spell or
 *   ability (Ulvenwald Tracker's "target creature you control fights
 *   **another** target creature"). A relation between two slots, so each
 *   slot's options still list everything and the pair is checked together;
 *   choosers narrow a slot's options by what they already picked
 *   (`slotOptions`). Not for a trigger whose slots the event fills.
 * - `{ slots }` — every one of several earlier slots. "Two target lands" is
 *   one instance of the word "target", and the same object can be chosen
 *   only once for it (rule 601.2c): each slot after the first differs from
 *   all the slots before it. The `distinctTargets` card helper builds them.
 */
export type OtherThan =
  | "source"
  | "trigger-object"
  | "trigger-player"
  /** The controller of the object whose event fired the trigger, as it last
   * existed if it has left — Lucy MacLean, Positively Armed's "Whenever a
   * token enters, you may have target player **other than its controller**
   * create a token that's a copy of it". Only for a player slot. */
  | "trigger-object-controller"
  /** The permanent the source is attached to — Pain for All's "any **other**
   * target" of its enchanted creature's damage. */
  | "host"
  /** The owner of that object — the ability's source or the trigger's
   * object — which never changes (rule 108.3), the `PlayerRef` accessor's
   * shape: Crown of Doom's "target player **other than this artifact's
   * owner** gains control of it" is `{ ownerOf: "source" }`. Only for a
   * player slot. */
  | { readonly ownerOf: "source" | "trigger-object" }
  | { readonly slot: number }
  | { readonly slots: readonly number[] };

/** An `other` relation to earlier target slots (`{ slot }` / `{ slots }`),
 * rather than to an object or player the source or trigger names. */
export function isSlotRelation(
  than: OtherThan | undefined,
): than is { readonly slot: number } | { readonly slots: readonly number[] } {
  return typeof than === "object" && ("slot" in than || "slots" in than);
}

/** The earlier slots an `other` relation names — none for one that is about
 * the source, the trigger object or the trigger player. */
export function otherThanSlots(than: OtherThan): readonly number[] {
  if (!isSlotRelation(than)) return [];
  return "slot" in than ? [than.slot] : than.slots;
}

/**
 * `spec` with its "other than slot n" relation renumbered through `kept`
 * (old slot → new) — for a choice offered over only some of a spell's slots,
 * a copy's new targets (rule 707.10c). A slot left out isn't offered, so the
 * relation to it goes; with none left, the plain spec it wraps.
 */
export function renumberOtherSlots(spec: TargetSpec, kept: ReadonlyMap<number, number>): TargetSpec {
  if (typeof spec !== "object") return spec;
  if (spec.kind === "optional") return { ...spec, of: renumberOtherSlots(spec.of, kept) };
  if (spec.kind !== "other" || !isSlotRelation(spec.than)) return spec;
  const renumber = (from: readonly number[]): number[] =>
    from.flatMap((slot) => {
      const to = kept.get(slot);
      return to === undefined ? [] : [to];
    });
  const slots = renumber(otherThanSlots(spec.than));
  if (slots.length === 0) return spec.of;
  const differ = spec.differentController;
  if (typeof differ !== "object") return { ...spec, than: { slots } };
  // The relation to some of them only: to those still offered.
  const { differentController: _differ, ...rest } = spec;
  const apart = renumber(differ.slots);
  return { ...rest, than: { slots }, ...(apart.length > 0 ? { differentController: { slots: apart } } : {}) };
}

/**
 * `spec` with every slot it relates to moved `by` places on — the `than`
 * slots of an `other` relation and a group's `sameController: { slot }`,
 * through `optional`, `other` and `any-number` wrappers. A mode's slot
 * numbers are its own (Amazing Acrobatics' second mode "other than slot 0"
 * is its own first slot), so each mode's specs are moved by where its
 * slots begin in the chosen modes' list (`concatModeSpecs`).
 */
export function offsetSlotRelations(spec: TargetSpec, by: number): TargetSpec {
  if (by === 0 || typeof spec !== "object") return spec;
  if (spec.kind === "optional") return { ...spec, of: offsetSlotRelations(spec.of, by) };
  if (spec.kind === "any-number") {
    const same = spec.sameController;
    return {
      ...spec,
      of: offsetSlotRelations(spec.of, by),
      ...(typeof same === "object" ? { sameController: { slot: same.slot + by } } : {}),
    };
  }
  if (spec.kind !== "other") return spec;
  const of = offsetSlotRelations(spec.of, by);
  const than = spec.than;
  if (!isSlotRelation(than)) return { ...spec, of };
  const differ = spec.differentController;
  return {
    ...spec,
    of,
    than: "slot" in than ? { slot: than.slot + by } : { slots: than.slots.map((s) => s + by) },
    ...(typeof differ === "object" ? { differentController: { slots: differ.slots.map((s) => s + by) } } : {}),
  };
}

/** The slots of several modes (or a base list then modes) as one list, each
 * part's slot relations moved to where its slots now sit
 * ({@link offsetSlotRelations}). */
export function concatModeSpecs(parts: readonly (readonly TargetSpec[])[]): readonly TargetSpec[] {
  const out: TargetSpec[] = [];
  for (const part of parts) {
    const at = out.length;
    for (const spec of part) out.push(offsetSlotRelations(spec, at));
  }
  return out;
}

/**
 * Targets as the engine carries them internally, once a dispatched action has
 * been normalized: a **hole** (`undefined`) where an optional slot was
 * skipped. `undefined` rather than `null` on purpose — every effect already
 * guards `ctx.targets[i]` with an `undefined` check, because an out-of-range
 * index reads that way, so skipped slots need no new handling anywhere.
 */
export type ResolvedTargets = readonly (TargetRef | undefined)[];

/**
 * An amount "divided as you choose" among the targets of a group (rule
 * 601.2d, for a spell; 602.2b for an activated ability, 603.3d for a
 * triggered one): the targets from `divided.slot` on share `divided.total`.
 * Announced as the spell or ability goes on the stack — `chosen`, checked:
 * one share per target of the group, each a whole number of at least 1, all
 * of `total` — or, when its controller didn't say, as evenly as it goes with
 * the earlier targets taking the remainder (the only split there is when the
 * total leaves no choice: 2 among two targets). No targets in the group
 * divide nothing. A string says what's wrong.
 */
export function divisionOf(
  divided: { readonly total: number; readonly slot: number; readonly upTo?: true },
  targets: ResolvedTargets,
  chosen: readonly number[] | undefined,
): readonly number[] | string {
  const members = targets.slice(divided.slot).filter((t) => t !== undefined).length;
  if (members === 0) return chosen === undefined || chosen.length === 0 ? [] : "no targets to divide among";
  if (members > divided.total) return `${divided.total} can't be divided among ${members} targets`;
  if (chosen === undefined) {
    const base = Math.floor(divided.total / members);
    return Array.from({ length: members }, (_unused, i) => base + (i < divided.total % members ? 1 : 0));
  }
  if (chosen.length !== members) return `the division names ${chosen.length} shares for ${members} targets`;
  if (chosen.some((n) => !Number.isInteger(n) || n < 1)) return "each target must get at least 1";
  const sum = chosen.reduce((a, b) => a + b, 0);
  if (divided.upTo === true ? sum > divided.total : sum !== divided.total) {
    return divided.upTo === true ? `the division may total at most ${divided.total}` : `the division must total ${divided.total}`;
  }
  return [...chosen];
}

/**
 * `specs` with the divided group at `divide.slot` capped at `divide.total`
 * members: each target gets at least 1 of what's divided (rule 601.2d), so
 * no more targets than there is to divide — Volcanic Wind's "any number of
 * target creatures" with three creatures on the battlefield is three at
 * most. A bound that is a number already keeps the smaller; one that isn't
 * a number yet (an unread `"x"`) is left as it is.
 */
export function specsCappedByDivision(
  specs: readonly TargetSpec[],
  divide: { readonly total: number; readonly slot: number },
): readonly TargetSpec[] {
  const spec = specs[divide.slot];
  if (typeof spec !== "object" || spec.kind !== "any-number") return specs;
  if (spec.max !== undefined && typeof spec.max !== "number") return specs;
  const max = Math.min(spec.max ?? Number.POSITIVE_INFINITY, divide.total);
  if (max === spec.max) return specs;
  return specs.map((s, i) => (i === divide.slot ? { ...spec, max } : s));
}

/** Whether two target references name the same player or object. */
export function sameTargetRef(a: TargetRef, b: TargetRef): boolean {
  return a.kind === "player"
    ? b.kind === "player" && a.player === b.player
    : b.kind === "object" && a.object === b.object;
}

/** Turn a dispatched action's `null` holes into `undefined` ones. */
export function normalizeTargets(
  chosen: readonly (TargetRef | null)[] | undefined,
): ResolvedTargets {
  return (chosen ?? []).map((ref) => ref ?? undefined);
}

/** The underlying spec a (possibly optional) slot accepts — for an "any
 * number of target …" group, what each of its members accepts. */
export function requiredSpec(spec: TargetSpec): TargetSpec {
  if (typeof spec !== "object") return spec;
  if (spec.kind === "optional" || spec.kind === "any-number") return requiredSpec(spec.of);
  if (spec.kind === "other") return { ...spec, of: requiredSpec(spec.of) };
  return spec;
}

/** May this slot be left empty? An "any number of target …" group may:
 * none is a number. */
export function isOptionalSpec(spec: TargetSpec): boolean {
  if (typeof spec !== "object") return false;
  if (spec.kind === "optional" || spec.kind === "any-number") return true;
  return spec.kind === "other" && isOptionalSpec(spec.of);
}

/** What this slot must differ from, if it's an "another …" slot — looked for
 * through an `optional` wrapper too. See {@link OtherThan}. */
export function otherThan(spec: TargetSpec): OtherThan | undefined {
  if (typeof spec !== "object") return undefined;
  if (spec.kind === "other") return spec.than ?? "source";
  if (spec.kind === "optional") return otherThan(spec.of);
  return undefined;
}

const sameTarget = (a: TargetRef, b: TargetRef): boolean =>
  a.kind === "player"
    ? b.kind === "player" && a.player === b.player
    : b.kind === "object" && a.object === b.object;

/**
 * Slot `i`'s options once an "other than slot n" relation (see
 * {@link OtherThan}) has been applied against the targets already `picked`
 * for the slots before it — what a chooser filling the slots in order should
 * offer. Every other slot's options come back as they are.
 */
/**
 * For a list with a group that isn't its last slot ({@link hasClosedGroup}):
 * the list the next pick into `picked` is judged in — every place already
 * filled as its own slot ({@link concreteTargetSpecs}), then the declared
 * slot the pick fills ({@link nextTargetSlot}), its relations moved to where
 * the slots they name now sit. That slot is the list's last, so a group
 * there is read as any last group is, and a plain one by its place. `null`
 * once every slot is filled.
 */
function localTargetList(
  specs: readonly TargetSpec[],
  options: readonly (readonly TargetRef[])[],
  head: readonly (TargetRef | null | undefined)[],
): { readonly specs: readonly TargetSpec[]; readonly options: readonly (readonly TargetRef[])[] } | null {
  const { slot, start } = nextTargetSlot(specs, head);
  const spec = specs[slot];
  if (spec === undefined) return null;
  const moved = new Map(targetSpans(specs, head).map((span, s) => [s, span.start] as const));
  const before = concreteTargetSpecs(specs, head).slice(0, start);
  let here: TargetSpec = renumberOtherSlots(spec, moved);
  if (isGroupSpec(spec)) {
    const same = spec.sameController;
    here = {
      ...spec,
      of: renumberOtherSlots(spec.of, moved),
      ...(typeof same === "object" ? { sameController: { slot: moved.get(same.slot) ?? same.slot } } : {}),
    };
  }
  return {
    specs: [...before, here],
    options: [...Array.from({ length: start }, (): readonly TargetRef[] => []), options[slot] ?? []],
  };
}

/** {@link targetsFillable} for a list with a group that isn't its last
 * slot: a search over the picks in order, each group ended as soon as it
 * has its fewest members. */
function closedTargetsFillable(
  specs: readonly TargetSpec[],
  options: readonly (readonly TargetRef[])[],
  picked: readonly (TargetRef | null)[],
  facts: TargetFacts | undefined,
): boolean {
  const { slot, start } = nextTargetSlot(specs, picked);
  const spec = specs[slot];
  if (spec === undefined) return true;
  if (isGroupSpec(spec)) {
    const members = picked.length - start;
    if (members >= groupBounds(spec).min) {
      return slot === specs.length - 1 || closedTargetsFillable(specs, options, [...picked, null], facts);
    }
  }
  for (const ref of slotOptions(specs, options, picked.length, picked, facts)) {
    if (closedTargetsFillable(specs, options, [...picked, ref], facts)) return true;
  }
  return !isGroupSpec(spec) && isOptionalSpec(spec) && closedTargetsFillable(specs, options, [...picked, null], facts);
}

export function slotOptions(
  specs: readonly TargetSpec[],
  options: readonly (readonly TargetRef[])[],
  i: number,
  picked: readonly (TargetRef | null | undefined)[],
  facts?: TargetFacts,
): readonly TargetRef[] {
  // A group that isn't the last slot: the pick at `i` judged in a list of
  // its own, one slot per place before it, as it was filled, then the slot
  // it fills — last, so read as below.
  if (hasClosedGroup(specs)) {
    const local = localTargetList(specs, options, picked.slice(0, i));
    if (local === null) return [];
    return slotOptions(local.specs, local.options, i, picked.slice(0, i), facts);
  }
  // Past an "any number of target …" group's start, every pick is another
  // member of that one group: its options, less what it has already named.
  const group = anyNumberSlot(specs);
  if (group >= 0 && i >= group) {
    const taken = picked
      .slice(group)
      .filter((ref): ref is TargetRef => ref !== null && ref !== undefined);
    // A group already at its `max` takes no more — the max of the target
    // an earlier slot named, where it's read from one (Reap).
    const spec = specs[group];
    if (taken.length >= groupBounds(spec, picked).max) {
      return [];
    }
    let left = (options[group] ?? []).filter(
      (ref) => !taken.some((t) => sameTarget(ref, t)) || tokensLeft(ref, picked, facts) > 0,
    );
    // A group `other` than an earlier slot offers nothing that slot named
    // (rule 601.2c): its member's spec, judged as a plain slot over what's left.
    if (typeof spec === "object" && spec.kind === "any-number" && isSlotRelation(otherThan(spec.of))) {
      left = [...slotOptions([...specs.slice(0, group), spec.of], [...options.slice(0, group), left], group, picked, facts)];
    }
    if (facts === undefined) return left;
    // "From a single graveyard": the player of the first member (or of the
    // slot the group is tied to) is every member's.
    const same = typeof spec === "object" && spec.kind === "any-number" ? spec.sameController : undefined;
    if (same !== undefined) {
      const anchorRef = typeof same === "object" ? picked[same.slot] : taken[0];
      const player = anchorRef === null || anchorRef === undefined ? undefined : playerOfTarget(anchorRef, facts);
      if (anchorRef !== null && anchorRef !== undefined) {
        left = left.filter((ref) => player !== undefined && playerOfTarget(ref, facts) === player);
      }
    }
    // "With different controllers": none whose controller a member has.
    if (typeof spec === "object" && spec.kind === "any-number" && spec.differentControllers === true) {
      const controllers = new Set(taken.map((t) => facts.controllerOf(t)));
      left = left.filter((ref) => !controllers.has(facts.controllerOf(ref)));
    }
    // "With total power 10 or less": only what still fits.
    const most = groupMaxTotalPower(spec);
    if (most !== undefined) {
      const budget = most - taken.reduce((n, t) => n + facts.powerOf(t), 0);
      left = left.filter((ref) => facts.powerOf(ref) <= budget);
    }
    // "With equal toughness": only the first member's; "with different
    // names": none already named.
    if (typeof spec === "object" && spec.kind === "any-number") {
      const toughnessOf = facts.toughnessOf;
      if (spec.equalToughness === true && toughnessOf !== undefined && taken.length > 0) {
        const toughness = toughnessOf(taken[0]);
        left = left.filter((ref) => toughnessOf(ref) === toughness);
      }
      const nameOf = facts.nameOf;
      if (spec.differentNames === true && nameOf !== undefined) {
        const used = new Set(taken.map(nameOf));
        left = left.filter((ref) => !used.has(nameOf(ref)));
      }
      // "Of the creature type of your choice": only one sharing a type with
      // every member taken so far, all of them at once.
      const creatureTypesOf = facts.creatureTypesOf;
      if (spec.oneCreatureType === true && creatureTypesOf !== undefined && taken.length > 0) {
        const lists = taken.map(creatureTypesOf);
        left = left.filter((ref) => shareACreatureType([...lists, creatureTypesOf(ref)]));
      }
    }
    // So for "total mana value 3 or less", and "each a different mana value".
    const manaValueOf = facts.manaValueOf;
    if (manaValueOf === undefined) return left;
    const mostMv = groupMaxTotalManaValue(spec);
    if (mostMv !== undefined) {
      const budget = mostMv - taken.reduce((n, t) => n + manaValueOf(t), 0);
      left = left.filter((ref) => manaValueOf(ref) <= budget);
    }
    if (typeof spec === "object" && spec.kind === "any-number" && spec.differentManaValues === true) {
      const used = new Set(taken.map(manaValueOf));
      left = left.filter((ref) => !used.has(manaValueOf(ref)));
    }
    return left;
  }
  const all = options[i] ?? [];
  const than = specs[i] === undefined ? undefined : otherThan(specs[i]);
  if (than === undefined) return all;
  const earlier = otherThanSlots(than)
    .map((slot) => picked[slot])
    .filter((ref): ref is TargetRef => ref !== null && ref !== undefined);
  if (earlier.length === 0) return all;
  const mayRepeat = specs[i] !== undefined && sameObjectAllowedOf(specs[i]);
  let distinct = mayRepeat
    ? all
    : all.filter((ref) => !earlier.some((e) => sameTarget(ref, e)) || tokensLeft(ref, picked, facts) > 0);
  if (facts === undefined || specs[i] === undefined) return distinct;
  // "…that share a card type", "…share no creature types": only those
  // keeping it with every earlier one.
  const share = sharesOf(specs[i]);
  if (share !== undefined) {
    distinct = distinct.filter((ref) => earlier.every((e) => sharesHold(ref, e, share, facts) !== false));
  }
  // "…with equal or lesser mana value": only those keeping it with every
  // earlier one.
  const compare = comparesOf(specs[i]);
  if (compare !== undefined) {
    distinct = distinct.filter((ref) => earlier.every((e) => comparesHold(ref, e, compare, facts) !== false));
  }
  // "…attached to that creature": only what's attached to it.
  if (attachedToThanOf(specs[i])) {
    distinct = distinct.filter((ref) => earlier.every((e) => attachedHolds(ref, e, facts) !== false));
  }
  // "…that target Wall blocked this turn": only those it blocked.
  const block = blockedThisTurnWithOf(specs[i]);
  if (block !== undefined) {
    distinct = distinct.filter((ref) => earlier.every((e) => blockHolds(ref, e, block, facts) !== false));
  }
  // "…a player this combat and target creature that player controls": only
  // those of a player it dealt combat damage to.
  if (controllerDamagedThisCombatOf(specs[i])) {
    distinct = distinct.filter((ref) => earlier.every((e) => controllerDamagedHolds(ref, e, facts) !== false));
  }
  // "…that player controls": only those whose player is every earlier one's.
  if (sameControllerOf(specs[i])) {
    const players = new Set(earlier.map((e) => playerOfTarget(e, facts)));
    return distinct.filter((ref) => {
      const player = playerOfTarget(ref, facts);
      return player !== undefined && players.size === 1 && players.has(player);
    });
  }
  // "…controlled by different players": none whose controller is taken — a
  // player target's being that player ("…their opponents control").
  const apart = differentControllerSlots(specs[i])
    .map((slot) => picked[slot])
    .filter((ref): ref is TargetRef => ref !== null && ref !== undefined);
  if (apart.length === 0) return distinct;
  const controllers = new Set(apart.map((e) => playerOfTarget(e, facts)));
  return distinct.filter((ref) => !controllers.has(playerOfTarget(ref, facts)));
}

/**
 * Can every required slot be filled at once, from `options`, with every
 * "other than slot n" relation kept — given the targets already `picked` for
 * the slots before `from`? Each slot having an option on its own isn't enough:
 * "target creature you control fights another target creature you control"
 * lists your one creature in both slots (Wayta, Trainer Prodigy with nothing
 * else out), and no legal choice fills both (rule 601.2c).
 *
 * A search over the slots in order; slot counts are a handful, so this is
 * cheap — and it stops at the first complete assignment.
 */
export function targetsFillable(
  specs: readonly TargetSpec[],
  options: readonly (readonly TargetRef[])[],
  picked: readonly (TargetRef | null)[] = [],
  from = picked.length,
  facts?: TargetFacts,
): boolean {
  if (hasClosedGroup(specs)) return closedTargetsFillable(specs, options, picked.slice(0, from), facts);
  const group = anyNumberSlot(specs);
  // At or partway through an "any number of" group with a floor: the members
  // so far and what's still offered must reach it — "two target cards from an
  // opponent's graveyard" with one picked from a graveyard holding no other,
  // or a group `other` than a slot that just took one of its few candidates.
  if (group >= 0 && from >= group && facts !== undefined) {
    const spec = specs[group];
    const { min } = spec === undefined ? { min: 0 } : groupBounds(spec);
    const taken = picked.slice(group).filter((ref) => ref !== null).length;
    if (taken < min) {
      // A stack counts each token not yet named.
      const left = slotOptions(specs, options, from, picked, facts).reduce(
        (n, ref) => n + Math.max(1, tokensLeft(ref, picked, facts)),
        0,
      );
      if (taken + left < min) return false;
    }
  }
  if (from >= options.length) return true;
  // The cheap answers first: a required slot with nothing at all, or no
  // relation between slots to get in the way.
  for (let i = from; i < options.length; i += 1) {
    if (options[i].length === 0 && !isOptionalSpec(specs[i] ?? "creature")) return false;
  }
  // An "any number of" group with a floor — "X target cards" at a fixed X,
  // "one, two, or three targets" — needs that many distinct to pick from.
  if (group >= from && group < options.length) {
    const spec = specs[group];
    const min = spec === undefined ? 0 : groupBounds(spec).min;
    if (spec !== undefined && targetUnits(options[group], facts) < min) return false;
    // "From a single graveyard": that many in one player's — or, tied to a
    // slot, in the graveyard of a player that slot could be.
    const same = typeof spec === "object" && spec.kind === "any-number" ? spec.sameController : undefined;
    if (same !== undefined && min > 1 && facts !== undefined) {
      const counts = new Map<PlayerId | undefined, number>();
      for (const ref of options[group]) {
        const player = playerOfTarget(ref, facts);
        counts.set(player, (counts.get(player) ?? 0) + (facts.stackSize?.(ref) ?? 1));
      }
      const enough = (player: PlayerId | undefined): boolean => player !== undefined && (counts.get(player) ?? 0) >= min;
      if (same === true && ![...counts.keys()].some(enough)) return false;
      if (typeof same === "object") {
        const anchor = same.slot < from ? picked[same.slot] : undefined;
        const anchors = anchor !== undefined && anchor !== null ? [anchor] : (options[same.slot] ?? []);
        if (!anchors.some((ref) => enough(playerOfTarget(ref, facts)))) return false;
      }
    }
  }
  const related = (s: TargetSpec): boolean =>
    isSlotRelation(otherThan(typeof s === "object" && s.kind === "any-number" ? s.of : s));
  if (!specs.some((s, i) => i >= from && related(s))) return true;
  const chosen = [...picked.slice(0, from)];
  for (const ref of slotOptions(specs, options, from, chosen, facts)) {
    if (targetsFillable(specs, options, [...chosen, ref], from + 1, facts)) return true;
  }
  return (
    isOptionalSpec(specs[from] ?? "creature") && targetsFillable(specs, options, [...chosen, null], from + 1, facts)
  );
}

/**
 * `chosen`, a cast's or an activation's targets, with one of `required`
 * among them — what an opponent's "must choose at least one Flagbearer on the
 * battlefield if able" asks of them (Standard Bearer, rule 601.2c; the offer's
 * `mustTargetOneOf`). As it stands when one already is; else the first fit, in
 * this order: an empty optional slot filled, a member added at the end of an
 * "any number of" group, then each chosen target in turn replaced — each
 * place taking the first of `required` its slot's `options` list, so a driver
 * that ranks its options keeps its order. Every other pick must still be one
 * `slotOptions` allows after the change. `null` when nothing fits: the
 * requirement can't be met ("if able"), and `chosen` stands.
 */
export function withRequiredTarget(
  specs: readonly TargetSpec[],
  options: readonly (readonly TargetRef[])[],
  chosen: readonly (TargetRef | null | undefined)[],
  required: readonly ObjectId[],
  facts?: TargetFacts,
): (TargetRef | null)[] | null {
  const isRequired = (ref: TargetRef | null | undefined): boolean =>
    ref !== null && ref !== undefined && ref.kind === "object" && required.includes(ref.object);
  const list = chosen.map((ref) => ref ?? null);
  if (required.length === 0 || list.some(isRequired)) return list;
  const fits = (candidate: readonly (TargetRef | null)[]): boolean =>
    candidate.every(
      (ref, q) => ref === null || slotOptions(specs, options, q, candidate.slice(0, q), facts).some((o) => sameTarget(o, ref)),
    );
  const tryAt = (at: number, insert: boolean): (TargetRef | null)[] | null => {
    const { slot } = nextTargetSlot(specs, list.slice(0, at));
    for (const ref of options[slot] ?? []) {
      if (!isRequired(ref)) continue;
      const candidate = insert ? [...list.slice(0, at), ref, ...list.slice(at)] : list.map((r, q) => (q === at ? ref : r));
      if (fits(candidate)) return candidate;
    }
    return null;
  };
  const spans = targetSpans(specs, list);
  for (const [slot, spec] of specs.entries()) {
    const at = spans[slot].start;
    if (isGroupSpec(spec) || at >= list.length || list[at] !== null) continue;
    const filled = tryAt(at, false);
    if (filled !== null) return filled;
  }
  for (const [slot, spec] of specs.entries()) {
    if (!isGroupSpec(spec)) continue;
    const { start, members } = spans[slot];
    if (start > list.length) continue;
    const added = tryAt(Math.min(list.length, start + members), true);
    if (added !== null) return added;
  }
  for (let at = 0; at < list.length; at += 1) {
    if (list[at] === null) continue;
    const replaced = tryAt(at, false);
    if (replaced !== null) return replaced;
  }
  return null;
}

/** The first pair of slots whose "other than slot n" relation `chosen`
 * breaks — the later slot and the one it must differ from — or `null`.
 * `passOver`: the pairs not asked about, two targets both left as they were
 * where others are changed (rule 115.7d). */
export function otherSlotConflict(
  specs: readonly TargetSpec[],
  chosen: readonly (TargetRef | null | undefined)[],
  facts?: TargetFacts,
  passOver?: (slot: number, than: number) => boolean,
): { readonly slot: number; readonly than: number } | null {
  for (let i = 0; i < specs.length; i += 1) {
    const than = otherThan(specs[i]);
    if (than === undefined) continue;
    const mine = chosen[i];
    if (mine === null || mine === undefined) continue;
    const apart = facts === undefined ? [] : differentControllerSlots(specs[i]);
    const sharing = facts !== undefined && sameControllerOf(specs[i]);
    const share = sharesOf(specs[i]);
    const compare = comparesOf(specs[i]);
    for (const slot of otherThanSlots(than)) {
      const theirs = chosen[slot];
      if (theirs === null || theirs === undefined || passOver?.(i, slot) === true) continue;
      if (sameTarget(mine, theirs) && !sameObjectAllowedOf(specs[i])) {
        // One token of a stack each, while it has that many (601.2c).
        if (tokensLeft(mine, chosen.slice(0, i), facts) === 0) return { slot: i, than: slot };
      }
      // "…that share a card type" (Shifting Loyalties, Rivals' Duel).
      if (share !== undefined && facts !== undefined && sharesHold(mine, theirs, share, facts) === false) {
        return { slot: i, than: slot };
      }
      // "…with equal or lesser mana value" (Puca's Mischief, Spawnbroker).
      if (compare !== undefined && facts !== undefined && comparesHold(mine, theirs, compare, facts) === false) {
        return { slot: i, than: slot };
      }
      // "…attached to that creature" (Fiery Annihilation).
      if (facts !== undefined && attachedToThanOf(specs[i]) && attachedHolds(mine, theirs, facts) === false) {
        return { slot: i, than: slot };
      }
      // "…that target Wall blocked this turn" (Glyph of Delusion).
      const block = blockedThisTurnWithOf(specs[i]);
      if (facts !== undefined && block !== undefined && blockHolds(mine, theirs, block, facts) === false) {
        return { slot: i, than: slot };
      }
      // "…target creature that player controls", dealt combat damage by the
      // earlier one this combat (Glen Elendra).
      if (
        facts !== undefined &&
        controllerDamagedThisCombatOf(specs[i]) &&
        controllerDamagedHolds(mine, theirs, facts) === false
      ) {
        return { slot: i, than: slot };
      }
      // "…controlled by different players" (Protector of the Wastes), "…their
      // opponents control" (Portal Manipulator: a player target's is that player).
      if (facts !== undefined && apart.includes(slot) && playerOfTarget(mine, facts) === playerOfTarget(theirs, facts)) {
        return { slot: i, than: slot };
      }
      // "…that player controls", "from a single graveyard" (Mutiny, Decompose).
      if (sharing) {
        const player = playerOfTarget(mine, facts);
        if (player === undefined || player !== playerOfTarget(theirs, facts)) return { slot: i, than: slot };
      }
    }
  }
  return null;
}

/** Whether one group's `members` break a limit of its `spec` — "total
 * power N or less" (Reunion of the House), "total mana value N or less"
 * (Patch Up), "each a different mana value" (Agadeem's Awakening), "with
 * equal toughness" (V.A.T.S.), "with different names" (Behold the Sinister
 * Six!) — or, with `only`, one kind of them. `false` without the facts to
 * tell. */
export function groupBroken(
  spec: TargetSpec,
  members: readonly TargetRef[],
  facts: TargetFacts | undefined,
  only?: "mana-value" | "relation",
): boolean {
  if (facts === undefined || !isGroupSpec(spec)) return false;
  const most = groupMaxTotalPower(spec);
  if (only === undefined && most !== undefined && members.reduce((n, ref) => n + facts.powerOf(ref), 0) > most) {
    return true;
  }
  const manaValueOf = facts.manaValueOf;
  if (only !== "relation" && manaValueOf !== undefined) {
    const values = members.map(manaValueOf);
    const mostMv = groupMaxTotalManaValue(spec);
    if (mostMv !== undefined && values.reduce((n, v) => n + v, 0) > mostMv) return true;
    if (spec.differentManaValues === true && new Set(values).size < values.length) return true;
  }
  if (only === "mana-value") return false;
  const toughnessOf = facts.toughnessOf;
  if (spec.equalToughness === true && toughnessOf !== undefined && new Set(members.map(toughnessOf)).size > 1) {
    return true;
  }
  const creatureTypesOf = facts.creatureTypesOf;
  if (spec.oneCreatureType === true && creatureTypesOf !== undefined && !shareACreatureType(members.map(creatureTypesOf))) {
    return true;
  }
  const nameOf = facts.nameOf;
  return spec.differentNames === true && nameOf !== undefined && new Set(members.map(nameOf)).size < members.length;
}

/** Whether a group of `chosen` breaks a limit ({@link groupBroken}) — always
 * `false` without one, or without the facts to tell. Holes are left out: as
 * it resolves, only the members still legal count (V.A.T.S.'s ruling). */
export function groupPowerExceeded(
  specs: readonly TargetSpec[],
  chosen: readonly (TargetRef | null | undefined)[],
  facts?: TargetFacts,
): boolean {
  return groupMembers(specs, chosen).some(({ spec, members }) => groupBroken(spec, members, facts));
}

/** Whether `chosen`'s groups break "with equal toughness" or "with
 * different names" ({@link groupBroken}). */
export function groupRelationBroken(
  specs: readonly TargetSpec[],
  chosen: readonly (TargetRef | null | undefined)[],
  facts?: TargetFacts,
): boolean {
  return groupMembers(specs, chosen).some(({ spec, members }) => groupBroken(spec, members, facts, "relation"));
}

/** Whether `chosen`'s groups break a total or "different" mana value
 * ({@link groupBroken}). */
export function groupManaValueBroken(
  specs: readonly TargetSpec[],
  chosen: readonly (TargetRef | null | undefined)[],
  facts?: TargetFacts,
): boolean {
  return groupMembers(specs, chosen).some(({ spec, members }) => groupBroken(spec, members, facts, "mana-value"));
}

/** The nouns a target label is built from: the word a count makes plural. */
const TARGET_NOUNS = new Set([
  "creature", "permanent", "artifact", "enchantment", "land", "planeswalker", "battle", "spell", "card",
  "player", "opponent", "token", "ability", "source", "target", "commander",
]);

/** Where a label's noun phrase ends and what narrows it begins: "creature |
 * you control", "card | in a graveyard", "opponent | with more life than you". */
const LABEL_TAIL = / (?:you |an opponent |that |with |without |in |from |of |other than |\().*$/;

const pluralWord = (word: string): string =>
  /(?:s|x|ch|sh)$/.test(word) ? `${word}es` : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`;

/**
 * A target label for several of them: "creatures you control", "artifacts or
 * creatures", "instant or sorcery spells", "other creatures". The noun
 * phrase's last word takes the plural, and so does each alternative before
 * it that ends in a noun ("creature or planeswalker"), where "instant or
 * sorcery spell" keeps its two adjectives.
 */
export function pluralTargetLabel(label: string): string {
  if (label.startsWith("another ")) return `other ${pluralTargetLabel(label.slice("another ".length))}`;
  const tail = LABEL_TAIL.exec(label)?.[0] ?? "";
  const head = tail === "" ? label : label.slice(0, label.length - tail.length);
  const parts = head.split(" or ");
  const plural = parts.map((part, i) => {
    const words = part.split(" ");
    const last = words[words.length - 1];
    if (i < parts.length - 1 && !TARGET_NOUNS.has(last)) return part;
    return [...words.slice(0, -1), pluralWord(last)].join(" ");
  });
  return `${plural.join(" or ")}${tail}`;
}

/**
 * A short human label for a target slot, for a UI prompt ("choose a
 * creature"). The string specs are already their own label; the structured
 * one needs building.
 */
export function describeTargetSpec(spec: TargetSpec | string): string {
  // A named spec reads as words: "any target", "creature you control".
  if (typeof spec === "string") return spec.replace(/-/g, " ");
  if (spec.kind === "optional") return `${describeTargetSpec(spec.of)} (optional)`;
  if (spec.kind === "one-of") return orList(spec.of.map((part) => describeTargetSpec(part)));
  if (spec.kind === "any-number") {
    // Fireball's "any number of targets", not "any number of any target".
    const times = xMultiple(spec.max) ?? 1;
    const many =
      times > 1
        ? `up to ${times === 2 ? "twice" : `${times} times`} X`
        : spec.max === "x"
        ? spec.min === "x"
          ? "X"
          : "up to X"
        : typeof spec.max === "number"
          ? spec.min === spec.max
            ? `${spec.max}`
            : // "One, two, or three targets" (Inferno Titan): at least one.
              typeof spec.min === "number" && spec.min > 0
              ? `${spec.min} to ${spec.max}`
              : `up to ${spec.max}`
          : spec.max !== undefined
            ? "up to X"
            : "any number of";
    if (spec.of !== "any-target") {
      const one = many === "1" || many === "up to 1";
      return `${many} ${one ? describeTargetSpec(spec.of) : pluralTargetLabel(describeTargetSpec(spec.of))}`;
    }
    return many === "1" || many === "up to 1" ? `${many} target` : `${many} targets`;
  }
  if (spec.kind === "other") {
    const than = spec.than ?? "source";
    const inner = describeTargetSpec(spec.of);
    if (isSlotRelation(than)) {
      const slots = otherThanSlots(than).map((slot) => slot + 1);
      // "… other than that creature that player controls" (Cloak and Dagger,
      // Entwined): a slot held to the first's controller says so, and one held
      // to the player the first dealt combat damage to (Glen Elendra).
      const whose =
        spec.sameController === true
          ? `, controlled by target ${slots[0]}'s controller`
          : spec.controllerDamagedThisCombat === true
            ? `, controlled by a player target ${slots[0]} dealt combat damage this combat`
            : "";
      return `${inner} other than target${slots.length > 1 ? "s" : ""} ${slots.join(" and ")}${whose}`;
    }
    if (typeof than === "object") return `${inner} other than its owner`;
    return than === "source"
      ? // "Any other target", not "another any target" (Screaming Nemesis).
        inner === "any target"
        ? "any other target"
        : `another ${inner}`
      : than === "trigger-object"
        ? `${inner} other than that one`
        : than === "host"
          ? `${inner} other than the one it's attached to`
          : than === "trigger-object-controller"
            ? `${inner} other than its controller`
            : `${inner} other than that player`;
  }
  if (spec.kind === "opponent-compared") {
    const what = {
      life: "life",
      creatures: "creatures",
      lands: "lands",
      "cards-in-hand": "cards in hand",
      "creature-cards-in-graveyard": "creature cards in their graveyard",
    }[spec.stat];
    const more = spec.by < 0 ? "fewer" : "more";
    const n = Math.abs(spec.by);
    if (spec.comparedTo === "active-player") {
      return `opponent of the active player with ${n > 1 ? `at least ${n} ` : ""}${more} ${what} than them`;
    }
    return `opponent with ${n > 1 ? `at least ${n} ` : ""}${more} ${what} than you`;
  }
  if (spec.kind === "spell-or-permanent") {
    const nonland = spec.filter?.notTypes?.includes("land") === true ? "nonland " : "";
    const whose = spec.whose === "you" ? " you control" : spec.whose === "opponent" ? " an opponent controls" : "";
    return `spell or ${nonland}permanent${whose}`;
  }
  if (spec.kind === "stack") {
    const spells =
      spec.spells === "none" ? null : spec.spells === "instant-or-sorcery" ? "instant or sorcery spell" : "spell";
    const nouns = [spells, spec.abilities ? "ability" : null].filter((n) => n !== null).join(" or ");
    const whose = spec.whose === "you" ? " you control" : spec.whose === "opponent" ? " an opponent controls" : "";
    return `${nouns}${whose}${spec.singleTarget === true ? " with a single target" : ""}${spec.withTargets === true ? " with one or more targets" : ""}`;
  }
  if (spec.kind === "ability") {
    const from = spec.sourceTypes === undefined ? "" : ` from ${spec.sourceTypes.join(" or ")} source`;
    const noun = spec.abilityKind === undefined ? "activated or triggered" : spec.abilityKind;
    const whose = spec.whose === "you" ? " you control" : spec.whose === "opponent" ? " an opponent controls" : "";
    return `${noun} ability${whose}${from}${spec.singleTarget === true ? " with a single target" : ""}`;
  }
  if (spec.kind === "spell") {
    const colour = spec.filter.colors?.length === 1 ? `${COLOUR_WORD[spec.filter.colors[0]]} ` : "";
    const type = spec.filter.type === undefined ? "" : `${spec.filter.type} `;
    const mv = spec.filter.manaValue;
    const withMv = mv?.op === "eq" && typeof mv.n === "number" ? ` with mana value ${mv.n}` : "";
    return `${colour}${type}spell${withMv}`;
  }
  if (spec.kind === "permanent") {
    const { head: noun, tail } = filterParts(spec.filter, "permanent");
    const owned =
      typeof spec.whose === "object"
        ? spec.whose.seat === 0
          ? `${noun} you control`
          : `${noun} ${seatWords(spec.whose.seat, false)} controls`
        : spec.whose === "you"
          ? `${noun} you control`
          : spec.whose === "opponent"
            ? `${noun} an opponent controls`
            : spec.whose === "defending-player"
              ? `${noun} defending player controls`
              : noun;
    // "…, or opponent" / "…, or player", whichever permanents those are.
    const either =
      spec.orPlayer === undefined
        ? `${owned}${tail}`
        : `${owned}${tail} or ${spec.orPlayer === "opponent" ? "opponent" : "player"}`;
    return spec.playerWith?.turnStat === "damage-taken" && spec.filter.damagedThisTurnBy !== undefined
      ? `${either} that was dealt damage this turn`
      : either;
  }
  if (spec.kind === "player-with-turn-stat") {
    const who = spec.opponent === true ? "opponent" : "player";
    const did: Partial<Record<TurnStat, string>> = {
      "life-lost": "who lost life",
      "life-gained": "who gained life",
      "damage-taken": "who was dealt damage",
      "cards-drawn": "who drew a card",
      "spells-cast": "who cast a spell",
    };
    return `${who} ${did[spec.turnStat] ?? `with ${spec.turnStat.replace(/-/g, " ")}`} this turn`;
  }
  if (spec.kind === "player-dealt-damage-by-source") {
    const who = spec.opponent === true ? "opponent" : "player";
    const what = spec.combat === true ? "combat damage" : "damage";
    return spec.ever === true ? `${who} previously dealt ${what} by this` : `${who} dealt ${what} by this this turn`;
  }
  if (spec.kind === "card-in-exile") {
    const what = spec.filter === undefined ? "card" : filterWords(spec.filter, "card");
    const up = spec.faceUp === true ? "face-up " : "";
    if (spec.linked === true) return `${up}${what} exiled with this`;
    return `${up}exiled ${what}${spec.whose === "you" ? " you own" : spec.whose === "opponent" ? " an opponent owns" : ""}`;
  }
  const whose =
    typeof spec.whose === "object"
      ? `${seatWords(spec.whose.seat, true)} graveyard`
      : spec.whose === "you"
        ? "your graveyard"
        : spec.whose === "opponent"
          ? "an opponent's graveyard"
          : spec.whose === "trigger-player"
            ? "that player's graveyard"
            : "a graveyard";
  const what = spec.filter === undefined ? "card" : filterWords(spec.filter, "card");
  return `${what} in ${whose}`;
}

/** Choices as a list a card would print: "a or b", "a, b, or c". */
export function orList(items: readonly string[]): string {
  return items.length <= 2 ? items.join(" or ") : `${items.slice(0, -1).join(", ")}, or ${items[items.length - 1]}`;
}

/** A count compared ("4 or less", "less than X"), or null for one these words
 * can't say (compared with another object's value). */
function compareWords(c: NumCompare): string | null {
  const n = typeof c.n === "number" ? `${c.n}` : c.n === "x" ? "X" : null;
  if (n === null) return null;
  return { eq: n, ne: `other than ${n}`, lt: `less than ${n}`, lte: `${n} or less`, gt: `greater than ${n}`, gte: `${n} or greater` }[c.op];
}

/**
 * A filter in a card's words, around the noun it narrows ("permanent",
 * "card"): its qualities before the noun ("attacking", "nontoken", "non-Angel",
 * "red", "legendary"), its counts and owner after ("with mana value 4 or
 * less", "you own"). What these words can't say (a power compared with this
 * creature's, a history) is left to the choices lit on the board. Found by the
 * prompt review (2026-11-30): "choose target creature you control" for
 * Restoration Angel's non-Angel left a player wondering why one was dark.
 */
export function filterWords(filter: CardFilter, noun: string): string {
  const { head, tail } = filterParts(filter, noun);
  return `${head}${tail}`;
}

/** `filterWords` in two: the noun with its qualities ("nonland, nontoken
 * permanent") and what follows ("with mana value 4 or less"), so a
 * controller's words go between, as a card prints them. */
function filterParts(filter: CardFilter, noun: string): { readonly head: string; readonly tail: string } {
  const nounOf = (f: CardFilter): string =>
    f.subtype !== undefined && f.type !== undefined
      ? `${f.subtype} ${f.type}`
      : f.types !== undefined && f.types.length > 0
        ? f.types.join(" ")
        : (f.type ??
          f.subtype ??
          (f.subtypes !== undefined && f.subtypes.length > 0 ? orList(f.subtypes) : undefined) ??
          (f.typesAnyOf !== undefined ? orList(f.typesAnyOf) : undefined) ??
          (f.anyOf !== undefined ? orList(f.anyOf.map((part) => filterWords(part, noun))) : undefined) ??
          noun);
  const before: string[] = [];
  if (filter.attacking === true) before.push("attacking");
  if (filter.blocking === true) before.push("blocking");
  if (filter.tapped === true) before.push("tapped");
  if (filter.tapped === false) before.push("untapped");
  if (filter.supertype !== undefined) before.push(filter.supertype);
  if (filter.notSupertype !== undefined) before.push(`non${filter.notSupertype}`);
  if (filter.colors !== undefined && filter.colors.length > 0) before.push(orList(filter.colors.map((c) => COLOUR_WORD[c])));
  for (const c of filter.notColors ?? []) before.push(`non${COLOUR_WORD[c]}`);
  if (filter.colorless === true) before.push("colorless");
  if (filter.multicolored === true) before.push("multicolored");
  for (const t of filter.notTypes ?? []) before.push(`non${t}`);
  for (const s of filter.notSubtypes ?? []) before.push(`non-${s}`);
  if (filter.token === false) before.push("nontoken");
  if (filter.isCommander === false) before.push("noncommander");
  if (filter.isCommander === true) before.push("commander");
  const after: string[] = [];
  if (filter.token === true) after.push("token");
  for (const [field, word] of [
    ["manaValue", "mana value"],
    ["power", "power"],
    ["toughness", "toughness"],
  ] as const) {
    const c = filter[field];
    const said = c === undefined ? null : compareWords(c);
    if (said !== null) after.push(`with ${word} ${said}`);
  }
  if (filter.keyword !== undefined) after.push(`with ${filter.keyword}`);
  if (filter.notKeyword !== undefined) after.push(`without ${filter.notKeyword}`);
  if (filter.ownedBy === "you") after.push("you own");
  // A card is a "creature card", a permanent just a "creature".
  const base = nounOf(filter);
  const named = noun === "card" && base !== "card" && filter.anyOf === undefined ? `${base} card` : base;
  const head = [before.join(before.length > 1 && before.every((b) => b.startsWith("non")) ? ", " : " "), named]
    .filter((s) => s !== "")
    .join(" ");
  return { head, tail: after.map((a) => ` ${a}`).join("") };
}

const COLOUR_WORD: Readonly<Record<Color, string>> = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green",
};
