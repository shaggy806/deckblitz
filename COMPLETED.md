# COMPLETED.md

What `BACKLOG.md` listed as to do and has since landed: one line each, newest first, under the
same sections as the backlog, with the date and the commit (`git show <hash>` for the detail).
When a backlog item lands, its line moves here; when part of one lands, that part moves and the
rest stays there.

**Check here before building something.** A feature, card family or fix may already exist,
perhaps under another name. Search this file and `top-commanders-gaps.json`'s `built` array,
then `git log --grep`, before starting. This file starts on 2026-10-14; anything older is in
`git log` and `ROADMAP.md` (the engine's phases and the P0–P20 passes).

## Commander gap

- **Malik, Grim Manipulator: all 1000 of the top 1000** (2026-11-22, B339, with the flagged Expert-Level Safe): `mechanic:secret-choice` was already secret council — a `vote` with `choose` and `secret` — once its `who` took "you and target opponent": `{ youAnd: { target: 0 } }` had been read as a single player and asked nobody (`isPlayerSlotRef`). `asap-b339.test.ts`; two manual checks.
- **Clara Oswald and The Prismatic Piper: 999 of the top 1000** (2026-11-20): `mechanic:commander-chosen-color-pregame` — "choose a color before the game begins" is the deck's choice (rule 903.4b): `chooseColorAsCommander`, `DeckList`/`WireDeck`/`SavedDeck.commanderColors`, in the colour identity (`commandersIdentity`) and the commander's colour in every zone (`GameObject.commanderColor`, layer 5 first), read off the deck's cards when it doesn't say (`settleCommanderColors`). The deck editor's pips and the blitz popup ask when the cards don't settle it; the importer reports `commanderColorOpen`. `test/commanders-chosen-color.test.ts`, server `commander-colors.test.ts`.
- **The Celestial Toymaker: 998 of the top 1000** (2026-11-20): `amount:pile-or-guess-effects-this-turn` — the journal's `piled-or-guessed` kind, one entry per player a spell or ability made guess or group into piles (rule 700.3), keyed by the resolution, read as `{ pileOrGuessEffectsThisTurn: true }` (each spell or ability once); `separate-into-piles`' `exilePiles` exiles the piles as they're made, the face-down one face down (406.3), before the defending player chooses. Liar's Pendulum's guess is marked (`each-player-may`'s `guess`) so it counts. `test/commanders-pile-or-guess.test.ts`.
- **Tetsuo, Imperial Champion and The Fourteenth Doctor: 997 of the top 1000** (2026-11-18): `amount:aggregate-over-attached-equipment` — Tetsuo's "the greatest mana value among Equipment attached to it" is an aggregate `max` over `wasAttachedTo: "source"`, and a compare's `{ amount }` operand (its free cast's mana-value limit) now has its own references bound before it's read, where `wasAttachedTo` in it had matched nothing. The Fourteenth Doctor: `copyOnEnter.gainsHaste`, "If you do, it gains haste until end of turn" (rule 707.9e, only if it copies). Scaffolder templates for both. The three left (Clara Oswald, Malik, The Celestial Toymaker) each wait on a major the user hasn't approved.
- **Jorn, God of Winter // Kaldring, the Rimestaff, and a graveyard land that enters tapped** (2026-11-14): `zone:play-from-graveyard-this-turn-enters-tapped`, the first of the commander gap's greedy order. Kaldring is `grant-play` with `play`, `entersTapped` and `landsEnterTapped`; the engine change was a land played under a graveyard grant reading `landsEnterTapped` (rule 614.1d), which only exile and the library did. The scaffolder reads the line and "snow" as a supertype.
- **Coram, the Undertaker, and "a land and a spell from among cards in graveyards"** (2026-11-13): `static:cast-from-any-graveyard-put-from-library-this-turn`, the first of the commander gap's greedy order. `StaticPlay.anyGraveyard` reaches every player's graveyard (rule 601.3) and `StaticPlay.landAndSpell` gives one land and one spell a turn, spent apart (305.2; its rulings). Scaffolder template; `commanders-any-graveyard-land-and-spell.test.ts`.
- **Indominus Rex, Alpha, and "as this enters, discard any number of creature cards"** (2026-11-13): `replacement:as-enters-discard-any-number`, the first of the commander gap's greedy order. `AsEntersAction.discard: { filter, keywordCounters? }` asks a `choose-from-zone` over the matching cards in hand before it moves (rule 614.12), discards them as one event, and it enters with one counter of each listed keyword among them (rule 122.1b; one each, its ruling). Scaffolder template for the line. 493 of the 500.
- **Ob Nixilis, Captive Kingpin, and "each lose exactly 1 life"** (2026-11-12): `trigger:opponents-lose-exactly-n-life`, the first of the commander gap's greedy order. `loses-life`'s `batched` with `exactly` sums each opponent's loss over the simultaneous batch (rule 603.2c) and triggers once if some one lost exactly N — three 1/1s connecting are 3 life, no trigger (its ruling). Scaffolder template for "one or more opponents (each) lose (exactly N) life".
- **Omnath, Locus of All, and mana in any combination of a card's colours** (2026-11-12): `effect:add-mana-combination-of-card-colors`, the first of the commander gap's greedy order. `add-mana`'s `mana: { colorsOfTarget }` adds mana over the colours of a target slot's object, split as any "in any combination" (rule 608.2d); a `look-and-choose`'s `then` reads its chosen card. Omnath's reveal condition (`coloredManaSymbols`) and black unspent mana (`unspentManaBecomes`) were already there. 491 of the 500.
- **Tevesh Szat, Doom of Fools** (2026-11-12, `d48e4eabe`): `effect:put-commanders-onto-battlefield` — `return-from-graveyard`'s `from: "command-zone"` puts every player's commanders from the command zone onto the battlefield under its controller's control.
- **Jaws, Relentless Predator, and an "is destroyed" trigger** (2026-11-10): `trigger:destroyed`, the first of the commander gap's greedy order. A `destroyed` trigger (`who`, `filter?`, `otherOnly?`) for a permanent destroyed by a "destroy" effect, lethal damage or deathtouch damage (rules 701.8b, 704.5g-h), read off the `permanent-destroyed` event's reason, since the legend rule, 0 loyalty and an unattached Aura share the event without being a destroy; it looks back in time (603.10a). Jaws's "sacrificed or destroyed" is a `sacrifice` trigger and a `destroyed` one. 489 of the 500 commanders; the scaffolder writes the line.
- **The originals behind the strong decks' stand-ins** (2026-11-10, B295; four agents, asked for by name): all ten authored, with two cards that shared their keys. Three small engine features: a "can't" on each player by what that player did this turn (`TurnDid` on a prohibition's `who` and `CardFilter.controllerThisTurn`; Angelic Arbiter); a Saga chapter that divides an amount (`SagaChapter.divided`; Vorinclex // The Grand Evolution, Revival of the Ancestors); a player effect for as long as you control its source (`PlayerDuration` `"while-you-control-source"` / `"while-source"`, ended by `Game.endPlayerWhileSource`; Jin-Gitaxias // The Great Synthesis). Seven needed no engine code, their records out of date: Scion of the Ur-Dragon, Savage Order and Instrument of the Bards (`search-library`'s `then`), Gaea's Blessing, Tyvar Kell, Celestial Mantle, Green Sun's Twilight, Welcome to . . . // Jurassic Park. The decks' substitution tables are on the local `strong-decks-pilot` branch and still name the stand-ins.

- **The blocked top cards, re-attempted** (2026-11-09, B294, `ae44d67bf`): all 245 cards still missing from the top 5,000 and the top 500 commanders (231 + 18, 4 on both), read against today's vocabulary before building anything (`docs/plans/after-the-themes.md` step 2). 120 authored (Minsc & Boo, Protean Hulk, Mr. House, Noctis, Hazel, Orvar, Elesh Norn, Kozilek, Elspeth Conquers Death, ...), 125 blocked on 124 narrow keys, 10 of them new. The fuzzer's one timeout (Ascend from Avernus beside 70 Treasures) was the mana planner rebuilding every source's colours for each unit of generic: cached per plan, 59 s to 2 s, 301 scenarios' results unchanged. Six of the 18 commanders landed, 488 of 500. The fresh reader's three findings checked against the code: Brainstealer Dragon and Satoru fixed, Rise of the Witch-king blocked; Firion's would-be fix turned out to need a filter-binding change, blocked too. BACKLOG's commander section and the gaps file's stale needs corrected.
- **The freed queue, emptied again** (2026-11-09, B293): the 20 cards theme 15 and the last engine gaps freed, 19 authored (Forth Eorlingas!, Skirge Familiar, Screeching Scorchbeast, Xira, Evil Twin, Callidus Assassin, Human Torch, Gaddock Teeg, Acolyte of Bahamut, ...), Sanctum Prelate blocked on a number with no upper bound. A delayed ability's `if` now reads what left as it last existed (rule 603.10a).
- **Need-key themes step 7, the last piece: delayed triggers** (2026-11-09, B292): `DelayedAt` / `DelayedStepWatch` (`delayed-at.ts`) replace `DelayedTriggerTiming`, `turnOf` and `turnBegan`; `until: WatchDuration` on the watch replaces four flags; one intervening `if` on any delayed ability replaces `onlyIf`; `flicker`'s `{ all }`. 12 cards: Fight for the Throne and Loki Laufeyson (flagged), Ghostway, Season of the Bold, Storm King's Thunder, Phytotitan and 6 more; 11 keys.
- **The freed queue, emptied** (2026-11-09, B291, `author-freed overnight`): the last 145, 109 authored (Atarka's Command, Fires of Invention, Dack Fayden, Elder Brain, Restore Balance, Balancing Act, Blood Clock, …), 36 blocked on 32 narrow keys. Found on the way: `emit` journalled before invalidating the computed cache; `card:digest` had thrown since themes 3 and 4 and listed no triggers; Inscription of Ruin's kicked minimum was 1 where "any number" includes zero (rule 107.1c).
- **Need-key themes step 7, tenth piece: one prohibition record** (2026-11-09, B290): `Prohibition` (`prohibitions.ts`) in place of the `prohibits` bag, `turnProhibitions`, `cantCastSpellsForGame` and eight `PlayerEffect` fields; new gates for untap, transform, phasing, entering, attaching, targeting by side, life and sacrifice costs, causes; `targetsIgnoringHexproof`, `playerKeywords`. 33 cards: Frozen in Ice (flagged), Grafdigger's Cage, Angel of Jubilation, Sigarda, Lich's Tomb and 28 more; 24 keys. A "this turn" prohibition now outlasts a player who left (rule 800.4a).
- **Need-key themes step 7, ninth piece: keyword values and a doubler by any event** (2026-11-08, B289): `KeywordValue` (`keyword-values.ts`) through `grantsToHand.keywordValues` and `grantsToSpells.keywordValues`, replacing `grantsWarpInHand`, `grantsNinjutsuInHand`, `grantsCyclingInHand`, `grantsForetellInHand`, `grantsBlitzInHand`, `grantsOffspringToSpells`, `grantsEvokeToSpells`; replicate off `kicker` onto `def.replicate` and the cast's `keywordCosts`; `keywordOf` on vanishing and soulbond for copy exceptions; `doubleTriggers.cause` takes any `TRIGGER_EVENTS` row, leaves, face-up and rooms, with a `source` filter. 18 cards: Djinn Illuminatus, Hatchery Sliver, Herigast, Flesh Duplicate, Mirage Phalanx and 13 more.
- **Need-key themes step 7, eighth piece: one `attach`, what and where** (2026-11-08, B288): `attachment` (`ObjectRef`, `{ all }`, `{ choose }`) and `target` (`ObjectRef`, `{ player }`, `{ among, optional?, another?, chooser? }`) replacing `attachments`, `choose`, `ontoChosen`, `onto` and `attaching` (`attachments.ts`); legality read as the permanent is (`Game.attachmentKind`), Fortifications and `fortify`; `unattach` takes a choice with `{ thisWay: "unattached-from" }`; `becomes-attached` takes `onto` and `attachment`. 16 cards (Akiri, Dragonfire Blade, Armed with Proof, Darksteel Garrison, Fumble, Glamer Spinners, …), 16 keys built.
- **Need-key themes step 7, seventh piece: one characteristics patch** (2026-11-08, B287): `CharacteristicsPatch` and one `become` effect (`characteristics-patch.ts`) replacing `animate`, `add-types`, `animate-all`, `lose-abilities`, `lose-abilities-all`, `become-color` and `lose-keywords`, with copy exceptions, `EnterTypes` and the static layer-4/5 words on the same declarations; `removeSupertypes`, `ifCopied`, one static base P/T value, `outsideBattlefield` for colours and every player's cards. 18 cards; 13 keys.
- **Need-key themes step 7, sixth piece: flips and rolls as records** (2026-11-08, B286): `FlipLanding` / `RollRecord` (`random-results.ts`) on the events and the journal, replacing `GameState.lastRoll` and `flip-coin`'s `untilLose`; counts this way, `would-flip-coin` and `would-roll-dice`, `rolls-die` per-die triggers; 14 cards including Ral Zarek, Guest Lecturer; 15 keys marked built.
- **Need-key themes step 7, fifth piece: three reads of mana** (2026-11-08, B285): `SpentMana` / `spentManaCount` (`mana.ts`) replace the parallel spent-mana fields and four filter clauses and cover activated abilities; `ManaProductionRule` replaces `landManaInstead` and the `tap-for-mana` replacement; one `Game.loseUnspentMana`; the pool as an amount, a P/T count and a condition. 20 cards, Squandered Resources and Omnath, Locus of the Void among them; 11 keys built.
- **Need-key themes step 7, fourth piece: one combat rule** (2026-11-08, B284): `CombatRule` (`combat/rules.ts`) replaces the eleven static combat fields, `block-if-able`, `attack-requirement`, `turnRestrictions`, `blockRequirements`, `attackRequirements` and the per-creature combat fields, kept in `StaticAbility.restrictions`, `PtModifier.restrictions` or `PlayerEffect.combat` and read through `recordsOn`; 14 cards (Galactus and Silver Surfer flagged, Brimaz, the shadow blockers), 6 keys.
- **Need-key themes step 7, third piece: one `instead` and one resolved record** (2026-11-08, B283): `AmountChange` / `Instead` (`replacements.ts`) and `ActiveReplacement` replace the nine amount spellings, `DrawReplacedByEffect`, `PreventionShield`, the Fog flags and the `PlayerEffect` replacement fields; `would-lose-game`, `would-scry`, `heal`, and an effect `instead` on damage, draws and life gain. Moonlit Meditation, Wolverine, Doc Samson, Quantum Riddler (flagged) and 14 proving cards; 18 keys marked built.
- **Need-key themes step 7, second piece: one play-permission record** (2026-11-08, B282): `PlayTerms` / `Game.playOptions` (`play-permission.ts`) replace `GameObject.impulse`, the graveyard and linked permissions, the five `PlayerEffect` and five `StaticAbility` fields and the three card fields, about 430 files moved; every rider now works from every zone; 10 cards, four flagged; `docs/plans/need-key-themes.md`, theme 10.
- **Need-key themes step 7, first piece: refs and relational filters** (2026-11-08, B281, commit 68c6eff02): one `ObjectRef` / `PlayerRef` algebra (`refs.ts`, read vs act: 608.2h, 400.7) in every ref slot, six parallel unions deleted; relational clauses (`sameNameWith`, `sharesColorWith`, `attachedToObject`, `controlledByRef`, `least`, `hasKeyword`, `hasActivatedAbility`) and one `object-matches` condition; 18 cards, 18 keys. `controlledByTarget`, `CardFilter.controlledBy` and `TargetSpec.whose` stay (the plan's *As built*).
- **Need-key themes step 6: the cost pipeline and one chooser type** (2026-11-08, B280): cost modifiers read an `EffectAmount` and one spell clause, effects can be costs (`cost-acts.ts`), and one `ChooserRef` replaces the six spellings; 23 cards, 20 keys.
- **Need-key themes step 5: object sets and one aggregate** (2026-11-08, B279): one
  `ObjectSetRef` (`engine/src/object-sets.ts`) for every set of objects a card names — what was
  done this way, what the cost took, the cards exiled with the source, the trigger's batch, what's
  attached to the source, a target group, what a delayed or reflexive ability remembered — each
  member read as it was (608.2h) and acted on only in its stint (400.7), taken by the aggregate
  (`in`, and `"min"`), the filter (`inSet`), the share clauses, the one-object amounts and
  `create-token-copy`. Nine `LastKnownRefs` fields, five `AmountRef`s, the `thisWay` amount's
  `sumOf` / `greatestOf`, `triggerBatch`, `sameNameAsThisWay`, the aggregate zone `"attackers"`,
  the exiled-with-source amounts and `CountSpec`'s `exiledWithThis` deleted, ~200 card sites moved.
  The player aggregate `amongPlayers` (replacing `greatestAmongPlayers` / `lowestLifeTotal`, and
  in a CDA); theme 15's captured context (a delayed ability keeps its creator's X, "that player"
  and `remember`ed sets). 19 cards (Synthetic Destiny, Thorin, Mountain-king, Brass Infiniscope,
  Captain Marvel, Apex Avenger, Balance, Malignus, Unlicensed Hearse and 10 more), 13 keys built,
  four flagged cards unflagged.

- **Need-key themes step 4: declarative event triggers and one timing wrapper** (2026-11-07,
  B278): the generic `{ on: "event", event, who?, filter?, by? }` trigger over a table of event
  words (`engine/src/trigger-events.ts`), which absorbed 19 hand-written kinds and the unused
  `predicate` hatch; one `TriggerTiming` (`firstTimeEachTurn` / `nthEachTurn`) on every trigger,
  counted from the journal, in place of ten per-kind flags and five event-carried ones; 603.2h's
  "do this only once each turn" now stops the trigger itself; the per-ability usage limits
  (602.5b, 603.2, "resolved N times", modes chosen, "did its thing") moved onto journal entries,
  six fields and `targetedThisTurn` / `tappedOnTurn` deleted. Also `activates-ability`'s
  `orMana`, the `connived`, `became-crewed` and `bent` events, Leader's connive replacement,
  the batched damage trigger's "those creatures", transform's "if you do". 24 cards (Glorious
  Purpose, Ultron, Unlimited, Iron Monger, Leader, Super-Genius, Elrond, Moon-Reader, Avatar
  Aang, Way of the Mind Sculptor, Tamiyo, Upriser Crowned and 16 of the theme's), 17 keys built,
  eight flagged cards unflagged.

- **Need-key themes step 3: one turn journal in game state** (2026-11-07, B277):
  `engine/src/journal.ts` and `GameState.journal`, one normalised entry per event kept as it was
  (603.10a), read through windows (this turn, last turn, their last turn, since your last turn,
  this game) and pruned to one round; `TurnHistory` and ten `*ThisTurn` counters deleted with
  their readers, the new `journaled` filter clause, token folding by each token's own record.
  13 cards (Kid Loki, Kiora of Salt and Sand, Kíli the Resourceful, Captain America, Living
  Legend and nine of the theme's), seven keys built, four flagged cards unflagged. Clone cost
  unchanged, the bench 5% faster. The fields not moved yet are listed in the plan's theme 6.

- **Need-key themes step 2: one `Duration`, one `Expiry`, the timed static** (2026-11-07, B276):
  `engine/src/duration.ts` replaces `PtDuration`, `UntilPointDuration`, `CopyUntil`,
  `ImpulseDuration`, `EffectDuration`, `PlayerEffect.expires`' private kinds and six field-local
  unions (140 card files and the scaffolder renamed); any player's next turn as an anchor
  (`untilTurnOf`/`throughTurnOf`/`duringTurnOf`, `GameState.laterPlayerEffects`); the `timed-static`
  effect on emblem machinery (`EmblemState.expires`, one expiry pass with player effects); bots count
  only lasting emblems. 12 cards: Teferi's Reproach, Willie Lumpkin, Zagorka, Emrakul, the Exigent
  Doom, Hall of Echoes, Jace's Machinations (flagged), Skullcrack, Call In a Professional, Roiling
  Vortex, Sphinx's Decree, Azor, the Lawbringer, Master of Cruelties; seven keys built.
- **Need-key themes step 1: key clean-up, and the freed cards** (2026-11-07, B275, `author-freed`):
  13 duplicate need keys merged (aliases, records re-pointed); nine keys built, six of them with no
  engine code and three with one switch each (`costModification.notFromCastersHand`, an `orPlayer`
  counters trigger's `who` reading the player, `counters-removed`'s `perCounter`); 33 cards
  authored, Bilbo, Thief in the Night and Advanced Reconstruction (flagged ASAP) among them, and 16
  given narrow keys; `--stale` emptied. Theme counts re-measured: 2,265 cards on 1,783 open keys,
  no theme moved more than 6 keys. Commits 301fc828e, 6d8a35214, ca60466bc and the record after.
- **Build ASAP overnight, round 5 and the run's end** (2026-11-07, B274, `/author-flagged
  overnight`, stopped at the user's call after twelve agents: 36 flagged cards and six proving cards
  authored, Moonlit Meditation blocked): Zenos yae Galvus (`choose-permanents`' `remember`, `who:
  "chosen"`, `choosePlayerOnTransform`, rule 712.20, a `player-loses-game` trigger, 104.3a), Captain
  America's Shield with Elite Scaleguard and Esper Origins, Terra and Sothera (no engine code),
  Everlasting Torment (`damageAsThoughSourceHad`), Xu-Ifit (`EnterTypes.loseAbilities`), Ulalek
  (`{C/W}` hybrid pips and `copy-all`; devoid needed no code), Waterbending Lesson ("unless you
  waterbend", rule 701.67a), Call the Spirit Dragons (`choose-for-each-slot`, 608.2f) and Ancient
  Adamantoise (`keepsDamageInCleanup`).
- **Build ASAP overnight, round 4** (2026-11-07, B274, `/author-flagged overnight`): Collective
  Effort with Collective Brutality (escalate's non-mana costs, `castModal.alsoPerExtraMode`, the tap
  offer's `perExtraMode`; escalate's mode cap fixed to judge only the cost; `cost:escalate-nonmana`),
  Planetarium of Wan Shi Tong (`cast-now`'s `marksAbilityDone`;
  `effect:cast-now-once-each-turn-if-cast`), Gogo, Master of Mimicry with See Double (`copy-ability`'s
  `count`, `cantBeCopied` on abilities and spells, rule 707.10; `effect:copy-ability-count`,
  `static:spell-cant-be-copied`), Empowered Autogenerator (`add-mana`'s `first`, an effect before the
  mana that the auto-payer sizes, rules 605.1a, 605.3b; `effect:mana-ability-effect-before-mana`),
  and Ultron, Artificial Malevolence and Dance with Calamity with no engine code.
- **Build ASAP overnight, round 3** (2026-11-07, B274, `/author-flagged overnight`): Locke,
  Treasure Hunter with Unlucky Witness (`GameState.permissionGroups`: one play shared across
  graveyard and exile permissions, `upTo` on `grant-graveyard-cast` and `impulse-exile`;
  `zone:cast-one-from-milled-until-end-of-turn`, `zone:impulse-play-only-one`), The Ur-Sphinx and
  Ark of Hunger (no engine code), Slicer (More Than Meets the Eye, living metal and convert, rule
  702.162a; a transforming card's back face can't be cast without a permission, 712.11),
  Bumi, Unleashed (`additional-combat`'s `onlyAttackers`, 508.1c; the key's other four cards need
  narrower keys) and Kefka, Dancing Mad (`thisWay`'s `byOwner`).
- **Build ASAP overnight, round 2** (2026-11-07, B274, `/author-flagged overnight`): The Warring
  Triad and Radiant Lotus (`add-mana`'s player `target`, not a mana ability, rule 605.5a;
  `effect:add-mana-target-player`), Wizard's Staff (`doubleTriggersOf`'s `host`, the equipped
  creature's triggers; `static:double-triggers-of-attached`), Gwenom, Remorseless with The
  Belligerent (`player-effect`'s library-top permissions until end of turn, paying life too;
  `effect:play-from-library-top-this-turn`, `cost:pay-life-equal-mv-instead-of-mana`), Plargg and
  Nassari (`cast-now`'s `exceptChosen`; `effect:opponent-chooses-exiled-this-way-excluded`), Y'shtola
  Rhul (`additional-end-step`, rule 500.9, the `endStep` turn-structure clause and
  `DelayedTrigger.createdInEndStep`; `effect:additional-end-step`), and Heroic Sacrifice and
  Currency Converter with no engine code (`effect:linked-exile-from-discard`).
- **Build ASAP overnight, round 1** (2026-11-07, B274, `/author-flagged overnight`): Gluntch, the
  Bestower, Mana Sculpt, Doc Aurlock, Grizzled Genius, Zack Fair (with Rhuk, Hexgold Nabber) and
  Unbound Flourishing. `choose-opponent`'s `thenAnother` (a further choice among the players not
  yet chosen in the chain) and `purpose` (`decision:choose-different-players`); mana spent on a
  countered spell read as it last was on the stack, rule 608.2h (`stat:countered-spell-mana-spent`);
  a static's `plotCostReduction` (`cost:plot-cost-reduction`); a leaving permanent's
  `LastKnownInfo.attachments` and the filter's `wasAttachedTo` (`effect:attach-equipment-that-was-attached`;
  Cass, Hand of Vengeance's Aura cards from the graveyard still need their own key); `double-x` and
  the `activates-ability` trigger's `xInCost` (`effect:double-x-on-cast`).
- **Three more Build ASAP cards** (2026-11-07, B273, `/author-flagged`): Loading Zone, Tablet of
  Discovery and Nahiri's Lithoforming. `grant-graveyard-cast`'s `cards: "milled-this-way"` and
  `play`: "mill a card. You may play that card this turn", a land card played with the land drop
  (`graveyardCastPermission.play`), and a milled card a replacement exiled instead (Rest in Peace)
  still that card (rule 701.17c), given the same permission from exile. `additional-land-drop`
  takes any amount ("you may play X additional lands this turn"). `player-effect`'s
  `entersTapped`: "lands you control enter tapped this turn" (rule 614.1d). Loading Zone needed
  nothing new (a `would-add-counter` multiplier with an `anyOf` filter). The scaffolder reads the
  land-drop, enters-tapped-this-turn and play-the-milled-card lines. Keys:
  `replacement:counter-multiplier-on-costs`, `zone:play-milled-card-this-turn`,
  `amount:additional-land-drop-amount`, `effect:temporary-permanents-enter-tapped`; they free Due
  Respect and Pir, Imaginative Rascal for `author-freed`. Locke, Treasure Hunter and Squandered
  Resources were looked at and stay blocked (B273's record says why); 12 flagged cards still wait.
- **The next four Build ASAP cards** (2026-11-06, B272, `/author-flagged`): Dragonhawk, Fate's
  Tempest, Improvisation Capstone, Gonti, Night Minister and Animist's Awakening, with Tasha's
  Hideous Laughter. An `objectTargets` amount: how many of the resolving ability's object targets
  are still the objects they were (rule 400.7) — a delayed trigger `about: "exiled"` counts "those
  cards that are still exiled". `reveal-until-count`'s `measure: "mana-value"`: until the cards
  found total mana value N (rule 202.3). A `notOwnedByController` card filter ("a spell they don't
  own", rule 108.4). Gonti's other key and Animist's Awakening's needed nothing new (`as-player`
  around a face-down `impulse-exile`; a take-all `look-and-choose`, then `untap-all` of the lands
  put there this way). Keys: `effect:delayed-count-still-exiled`,
  `effect:reveal-until-total-mana-value`, `zone:cast-spell-not-owned-by-caster`,
  `effect:impulse-exile-for-creature-controller`, `effect:reveal-x-put-all-matching`; they free
  Dream Harvest and Over the Top for `author-freed`. 15 flagged cards still wait.
- **The Build ASAP mill cards** (2026-11-06, B271, `/author-flagged`): Mirelurk Queen, The Wise
  Mothman and Tato Farmer. A `mills` trigger off the existing `cards-milled` event (rule 701.17):
  once per mill when a card matches its filter, its trigger value the matching count ("where X is
  the number of nonland cards milled this way"). Milled cards are marked `milledOnTurn` where the
  mill put them, cleared on a zone change (400.7), read by the `milledThisTurn` filter — narrower
  than put-there-from-a-library, as Tato Farmer's ruling says a surveilled land isn't a target.
  The scaffolder reads the trigger line. Keys: `trigger:mills-trigger`,
  `trigger:trigger-mills-nonland-card`, `stat:milled-this-turn-mill-only`; they free five more for
  `author-freed` (Glowing One, Infesting Radroach, Screeching Scorchbeast, The Master,
  Transcendent, Zellix). 19 flagged cards still wait.
- **The first Build ASAP cards** (2026-11-06, B270, `/author-flagged`): four of the 26 cards the
  user flagged in the library. Liliana of the Dark Realms (her −3's "+X/+X or −X/−X" is a
  resolution-time `modal`, as the ruling says) and Dracogenesis (an `alternativeCostForSpells`
  filtered to Dragons; beside Jodah the caster already picks which) needed no engine code. Planar
  Nexus: `alsoSubtypes` on a land, its twelve nonbasic land types as a CDA in every zone (rules
  205.3i, 604.3). Aettir and Priwen: a static's `setBasePtFromSourceCount`, a live layer-7b base
  P/T read from the source's side (rule 613.4b). The scaffolder reads both lines. Keys:
  `decision:choose-plus-or-minus`, `cost:multiple-alternative-costs`,
  `static:every-nonbasic-land-type`, `static:set-base-pt-to-life-total`. Squandered Resources was
  checked and stays blocked (the payment planner can't read a sacrificed land's last-known mana).
- **Twelve need keys by EDHREC rank, from five agents** (2026-11-06, `/build-family overnight`):
  Shatterskull Smashing and Meteor Shower (a divided total read from X, re-landed with the fix that
  reverted it: the X-group cast offer now carries `maxXUnreduced`, so X past what's payable is offered
  only with the cost-reducing target); Defiler of Vigor and Defiler of Dreams (an optional life
  payment as an additional cost, each way to pay its own cast offer, rules 118.3 and 119.4); Norn's
  Annex (an attack tax in {W/P}, `declare-attackers`' `phyrexianLife`, rule 107.4f); Winds of Abandon
  (`for-each-player`'s `whoseAmount`; a search's amount read for its searcher); The Last Agni Kai
  (`player-effect`'s `keepsUnspentMana`, emptying as cleanup ends, rule 500.5); Abundance, Pavel
  Chekov, First Posting and Obstinate Familiar (an optional `would-draw` replacement, asked draw by
  draw, rule 616.1); Skrelv's Hive (a filter scoped by toxic, granted toxic included, rule 613.8);
  and, needing no engine code, Inti, Seneschal of the Sun, Aven Interrupter, Thirst for Knowledge,
  Temur Sabertooth, Summon: Fenrir, Mutational Advantage, Tempt with Bunnies, Wild Magic Surge and
  Reweave. A fix with them: the "discard two unless one of a kind" prompt names its kind, and the bots
  see the one-card answer. Keys: `effect:divided-total-reading-x`,
  `cost:optional-life-additional-cost-for-spells`, `cost:attack-tax-phyrexian-mana`,
  `keyword:overload-per-controller-search`, `replacement:keep-unspent-mana-until-end-of-turn`,
  `trigger:discards-batch-trigger`, `replacement:draw-replacement-optional-skip`,
  `static:static-scoped-by-has-toxic`, `effect:exile-target-spell-plotted`,
  `effect:discard-unless-land`, `effect:may-return-if-you-do`,
  `effect:next-creature-enters-with-counter`, `effect:prevent-damage-each-matching-at-resolution`,
  `effect:tempting-offer`, `effect:reveal-until-shares-type`. Freed for `author-freed`: Defiler of
  Faith, Flesh and Instinct, and Chaotic Transformation.

- **Four more need keys by EDHREC rank** (2026-11-05), each card's own: Ugin, Eye of the Storms and
  Chandra, Heart of Fire (`search-library`'s `playable` takes any exile permission, so a search's
  exiled finds are castable later this turn, free only for Ugin, rule 118.9); The Eternal Wanderer
  (`flicker`'s `returnOnOwnersTurn`: one delayed return per owner, each at that owner's next end
  step, rule 603.7e; a new Samurai token); Malcolm, Alluring Scoundrel (`cast-now`'s `from:
  "discarded-this-way"`, offering the discarded card in its public zone, madness's exile included,
  rules 400.7j and 702.35a); Caduceus, Staff of Hermes (`Game.staticsOfSource` lists granted statics
  after a permanent's own, so prevention and replacements read them, rule 613.7 for one granted after
  the abilities were lost). Keys: `effect:search-finds-castable-this-turn`,
  `effect:flicker-return-at-owners-next-end-step`, `effect:cast-discarded-card-exiled-by-madness`,
  `static:granted-static-replacement`; no other cards freed.

- **Seven need keys by EDHREC rank, from three agents** (2026-11-05), each card's own keys:
  Bolas's Citadel (`castFromLibraryTop.payLifeManaValue`, the only way to cast from the top unless
  another permission reaches the card, X 0 by rule 107.3b); Archway of Innovation (`improvise` on
  `grant-spells-this-turn`); Plumb the Forbidden (`additionalCost.copyForEachSacrificed`, one
  reflexive trigger copying the spell X times through replicate's `queuePaidCostCopy`, no new
  targets by 707.10c); Carpet of Flowers (the `this-ability-did-this-turn` condition over
  `GameState.abilitiesDoneThisTurn`, which `add-mana`'s `marksAbilityDone` sets only when at least one
  mana was added — rule 107.1b); The Darkness Crystal and Gisa, Glorious Resurrector (a graveyard-exile
  replacement's `linked`, setting `exiledWith` from the permanent's last stint, rules 607.2b and 616.1);
  Valgavoth, Terror Eater (`playFromExile.payLifeManaValue`, `Game.exileStaticLifeCast`; "a card you
  didn't control" is `controlledBy: "opponent"`, rule 108.4a). Also a fix: an impulse's pay-life-only
  cast of a card with its own alternative cost (Gush under Inside Information) paid the card's cost, not
  the life. Keys: `zone:cast-from-library-top-pay-life-mana-value`, `effect:next-spell-has-improvise`,
  `cost:sacrifice-any-number-copy-for-each`, `condition:this-ability-did-this-turn`,
  `replacement:exile-instead-linked`, `zone:linked-exile-play-pay-life-alternative`,
  `replacement:exile-instead-cards-you-didnt-control`; no other cards freed.

- **An Aura on a graveyard card, and an enchant ability an effect gives** (2026-11-05), by EDHREC rank: "enchant creature card in a graveyard" (`enchantsGraveyardCard` — entered attached to the card, cast or chosen as it's put onto the battlefield, the client's `choose-enchant` popup for graveyard cards), `swap-enchant` (`GameObject.enchantSwap`: "enchant creature put onto the battlefield with this" or any spec, `becomeAura`): Animate Dead, Dance of the Dead, Necromancy, Cloudform, Lightform, Rageform.
- **Card definitions share a hidden class again** (2026-11-04), a regression from that morning: `defineCard`'s literal reached 128 entries, so the pool's import went from 1.2 s to 5.5 s and a fuzzer game cost 40-45% more per event. Its rare fields moved to `rareCardFields` (import 0.85 s), pinned by `card-definition-shape.test.ts`.
- **Stealing a spell** (2026-11-04), `gain-control-spell`, `putOnStackBy` and `spellCaster` read by what asks who cast it, seat targets rebound to the new controller (a bug for another player's copy too): Commandeer, Aethersnatch.
- **Exile, then return it transformed** (2026-11-04), no engine code: Urabrask, Sheoldred. **The greatest among discarded cards**, no engine code: Jace's Archivist, Scythe Specter, Ill-Timed Explosion.
- **A cost of untapping others** (2026-11-04), `untapOthers`: Halo Fountain, Crackleburr. **A cost increase except on the caster's turn**, `exceptOnCastersTurn`: Defense Grid. No engine code: Mutavault, Anticausal Vestige.
- **A token copy handed to another player** (2026-11-04), `create-token-copy`'s `who` and `goadedForGame`, `whileCondition` reading "that player": Wedding Ring, Fractured Identity, Life of the Party.
- **A doubled trigger by a player drawing** (2026-11-04), `doubleTriggers`' `"draws"`: Krang, the All-Powerful. No engine code: Traveling Chocobo, Contagion Engine, Lazotep Quarry.
- **An any-number group "other" than an earlier slot offers nothing that slot took** (2026-11-04), a bug since the card landed: Graceful Takedown could be offered, or silently cast with, an illegal target.
- **Two players searching, each in turn** (2026-11-04), `for-each-target` over `search-library`, the bots' polarity reading every member: Scheming Symmetry.
- **Repeated searches with one shuffle** (2026-11-04), no engine code: Claim Jumper.
- **A permanent that can't be attacked** (2026-11-04), `cant-be-attacked`, not binding a creature put onto the battlefield attacking (rule 508.4c): The Aetherspark.
- **A comparison with each other player** (2026-11-04), no engine code: Battle Angels of Tyr.
- **All colors, and P/T per card of the same name** (2026-11-04), no engine code: Leyline of the Guildpact, Mirror Box.
- **A spell copied an additional time, placed among the copies** (2026-11-04), `would-copy-spell`, `choose-number`'s `placeCopy`: Twinning Staff.
- **Copies of tokens that entered this turn** (2026-11-04), no engine code: Renewed Solidarity.
- **A one-use graveyard cast permission, and mana from this source** (2026-11-04), no engine code: Chainer, Nightmare Adept; Brass's Tunnel-Grinder.
- **Cards from hand taking {2} off a spell** (2026-11-04), `additionalCost.exileFromHandReduces`, the popup allowing only a legal mix with delve: March of Swirling Mist, March of Wretched Sorrow, March of Otherworldly Light.
- **What a source exiled into the graveyard as one event** (2026-11-04), `return-exiled-by-source`'s `linked: "graveyard"`: Valakut Exploration, Pinnacle Starcage, Gravegouger.
- **A die row that may roll again** (2026-11-04), `mayRollAgain` (rule 706.3c), the bots reading a roll's average: Delina, Wild Mage.
- **Devotion in a defining ability, fame or fortune, is-chosen-type** (2026-11-04), no engine code: Daxos, Seize the Spotlight, Adaptive Automaton.
- **A spell's own ceiling on X** (2026-11-04), `maxX` and `{ playersInGame: true }`: Open the Way.
- **"Do this only once each turn"** (2026-11-04), no engine code: Ondu Spiritdancer.
- **The total power of the creatures that died together** (2026-11-04), a batched `dies`'s `batchValue`, and a token's base P/T unclamped (rule 107.1b): The Skullspore Nexus.
- **A board condition read against its source** (2026-11-04), so `controls` reads `blockingRelation`: Sting, the Glinting Dagger.
- **What a flicker's delayed return does once the card's back** (2026-11-04), `flicker.returnThen`: Phelia, Obzedat, Hallowed Respite.
- **A spell's copy as a trigger, and mana kept by colour** (2026-11-04), no engine code: Ashling, Flame Dancer.
- **Annihilator X, and a card entering from exile seeing itself there** (2026-11-04), `annihilator(amount, text)`, `stillInExile`: Ulamog, the Defiler.
- **A discard cost of mana value X** (2026-11-04), `cost.discard.manaValueX`: Kozilek, the Great Distortion; Knollspine Invocation.
- **A spell's own triggers doubled** (2026-11-04), `doubleTriggersOf`'s `spells`: Echoes of Eternity.
- **One or more leaving, once per event** (2026-11-04), `leaves-battlefield`'s `batched`, a commander's 903.9b move part of it: Dour Port-Mage, Nefarious Imp.
- **Counters put on one permanent at once fire `counters-put` once** (2026-11-04), a bug: proliferating two kinds, or two wither sources, fired it per kind or source.
- **Counters put on players as a trigger** (2026-11-04), `counters-put`'s `orPlayer`: All Will Be One.
- **A spell being countered as a trigger** (2026-11-04), `counters-spell` and `spell-countered`: Baral, Lullmage Mentor, Multani's Presence.
- **Tokens made this way stay out of older stacks while the effect reads them** (2026-11-04), a bug in `thisWay: "created"` and `about: "created"` with an identical token made earlier the same turn: Retrieve the Esper, Gilt-Leaf Ambush and Force of Rage among those it hit (`readsCreatedTokens`).
- **A spell's target count read from an amount as it's cast** (2026-11-04): Comet Storm, Strength of the Tajuru, Aether Burst.
- **`look-and-choose`'s `exiled-this-way`** (2026-11-04), a commander asked 903.9b before anything moves: Scroll Rack.
- **The tokens an effect just created, referred to again** (2026-11-04), no engine code: Feldon of the Third Path, Case of the Stashed Skeleton.
- **A conditional look at the top card** (2026-11-04), no engine code: Case of the Locked Hothouse, Ranger Class.
- **A target filter read against its object's controller** (2026-11-04), `forItsController`: Drown in the Loch.
- **A cost reduced by the most any one opponent controls** (2026-11-04): Cavern-Hoard Dragon.
- **A commander declining 903.9b lands in the random order** (2026-11-04), a bug in cascade, discover and `reveal-until`'s exile: it always landed last.
- **A whole graveyard onto the bottom of a library in a random order** (2026-11-04), `put-on-libraries`' `graveyardOf` and `bottom-random`: Endurance.
- **An extra turn's end-step loss from another player's turn** (2026-11-04), no engine code: Final Fortune.
- **A delayed ability on each combat this turn** (2026-11-04), no engine code: Full Throttle.
- **A static prevention's follow-up on its recipient** (2026-11-04): Vigor.
- **One or more creatures attack you and aren't blocked** (2026-11-04): Coveted Jewel.
- **An intervening-if comparing two amounts** (2026-11-04): Liberator, Urza's Battlethopter; ED-E, Lonesome Eyebot.
- **As this transforms, applied while it transforms** (2026-11-04): Sephiroth, Fabled SOLDIER // Sephiroth, One-Winged Angel.
- **A target player's counters as an amount** (2026-11-04, `0c49db356`): Vraska, Betrayal's Sting.
- **"Put them onto the battlefield", every card a batched trigger fired on** (2026-11-04, `ff3b74496`): Hedge Shredder.
- **Token and counter doublers for every player** (2026-11-04, `96233e142`): Primal Vigor.
- **Equip at instant speed, and its other costs** (2026-11-04, `ca91e8836`): Forge Anew, Leonin Shikari, Bloodthorn Flail, Gavel of the
  Righteous.
- **Tokens that each fight a different creature** (2026-11-04, `46ed6653f`, `50d606799`): Ezuri's Predation.
- **A token multiplier of only some tokens** (2026-11-04, `16eb49d52`): Ojer Taq, Deepest Foundation // Temple of Civilization.
- **Proliferating several times for one** (2026-11-04, `f8262fe1a`): Tekuthal, Inquiry Dominus.
- **A target per opponent, on the seat slots already there** (2026-11-04, `f01524617`): Grasp of Fate.
- **Life for a coloured pip in every mana cost, and life that takes a player to exactly 0 (rule 119.4)** (2026-11-04, `a8f857b7b`,
  `558d93be9`): K'rrik, Son of Yawgmoth; Phyrexian pips share it.
- **A "may" a player can't do isn't offered, tapping and untapping included** (2026-11-04, `e86886e41`): Charismatic Conqueror.
- **Mana spendable only by the chosen color, and a mana trigger on any ability** (2026-11-04, `b6a1d586c`): Throne of Eldraine, Caged Sun.
- **A repeat's conditions read across its passes** (2026-11-04, `2dad94d7d`): Tainted Pact, Helm of Obedience.
- **Library searches by several players together, finds held until all enter** (2026-11-04, `ca9a88a27`): Tempt with Discovery, Field of
  Ruin, Veteran Explorer; every card of that shape (Hired Giant, New Frontiers) changed with them.
- **Harness and the infinity abilities it switches on** (2026-11-04, `a406e7323`): The Soul Stone, The Mind Stone.
- **A win on eight artifacts with one name** (2026-11-04, `311574dd6`): Mechanized Production; the machinery was already there.
- **A creature's own count of attacks this turn, additional combats with "at the beginning of that combat", and an added combat from the
  precombat main running before the turn's own** (2026-11-04, `24c92ed26`): Moraug, Fury of Akoum, World at War. One stand-in gone
  (`6902c560e`).
- **A kept creature with a counter, bound for as long as it has one** (2026-11-04, `278e18781`): Promise of Loyalty.
- **A live maximum as an intervening if** (2026-11-04, `dc0b8d7eb`): Padeem, Consul of Innovation.
- **A copied spell's delayed whenever outlives the copy** (2026-11-04, `0c10d9529`): Twincast on Glimpse of Nature draws twice.
- **A loss of life replaced, whatever caused it** (2026-11-04, `3bf2c4744`): Bloodletter of Aclazotz.
- **A delayed triggered mana ability** (2026-11-04, `e140cfb14`): High Tide, Bubbling Muck, Pyre Rhymer // Molten Tide.
- **A permanent of each permanent type, and the caster choosing for each player** (2026-11-04, `6a548a4d1`): Liliana, Dreadhorde General,
  Cataclysmic Gearhulk, Mythos of Snapdax.
- **A player's own count of turns taken** (2026-11-04, `886aea625`): Starting Town, Serra Avenger.
- **Other players' free casts, a spell named as it was on the stack** (2026-11-04, `4bc2ffd73`): Tibalt's Trickery.
- **Controlling a player while they search, exiling their finds, top-N searches; exile permissions end when the card's owner leaves (rule
  800.4a)** (2026-11-04, `81068ca34`, `87c7a666a`): Opposition Agent, Aven Mindcensor, Yavimaya Dryad.
- **Addendum** (2026-11-04, `90a671190`): Unbreakable Formation; the scaffolder now reads it.
- **Hexproof from a quality for a while; spells can't be countered this turn** (2026-11-04, `6fcb511a5`): Veil of Summer, Mondo Gecko.
- **A player searching a library as a trigger** (2026-11-04, `1eda5bee4`): Archivist of Oghma, Wan Shi Tong, Ob Nixilis, Unshackled.
- **Counter replacements by who puts them, on permanents or players** (2026-11-04, `78d94c642`): Innkeeper's Talent, Vorinclex, Monstrous
  Raider, Lae'zel, Vlaakith's Champion.
- **Mana that adds counters to the spell it casts** (2026-11-04, `cb00544c3`): Opal Palace, Guildmages' Forum, Animal Attendant,
  Commander's Insight.
- **An anthem per counter on its source** (2026-11-04, `9616bd428`): Banner of Kinship; the machinery was already there.
- **A name an effect gives a permanent, statically or for good** (2026-11-04, `45640bafc`): Witness Protection, Honest Work, Awakening of
  Vitu-Ghazi.
- **Time counters reaching suspended cards, exiling with time counters as a spell resolves** (2026-11-04, `f1f19a5eb`): Shivan Sand-Mage,
  Jhoira's Timebug, Pardic Dragon, Curse of the Cabal, Dust of Moments, Charnel Serenade, Gandalf of the Secret Fire, Alaundo the Seer.
- **Manifest or cloak from a chosen source, piles in exile, a return face down** (2026-11-04, `aab39bd9b`): Scroll of Fate, Vannifar, Hide
  in Plain Sight, Become Anonymous, Expose the Culprit, Hostile Negotiations, Abstract Performance, Shorecrasher Elemental, Deathmist
  Raptor, Yarus.
- **Boast twice** (2026-11-04, `c74a5af69`): Birgi // Harnfel. Rule numbers for boast corrected to 702.142.
- **Different names as an intervening if** (2026-11-04, `727e7a2ad`): Field of the Dead, Liliana's Contract.
- **Every graveyard onto the battlefield** (2026-11-04, `3a5a8e748`): Rise of the Dark Realms, Roar of Reclamation, Myr Servitor.
- **Mana in any combination, the player's split however it's made** (2026-11-04, `942ac6630`): Selvala, Heart of the Wilds, Cascading
  Cataracts, Market Festival.
- **The next spell of any kind can't be countered, from a land** (2026-11-04, `ab9553d7d`): Mistrise Village.
- **Mana that gives what it's spent on something** (2026-11-04, `f9f4a5f7e`): Arena of Glory, Jade Orb of Dragonkind.
- **Cards drawn this turn, and a question per card that names it** (2026-11-04, `dd02d97dd`): Sylvan Library.
- **Beginning the game on the battlefield with a counter and an exile from hand, if you're not the starting player** (2026-11-04,
  `1e29a9504`, `b2a548ce6`): Gemstone Caverns.
- **A modifier granting activated abilities: until a card is cast from exile, all those of a target** (2026-11-04, `e23004bd5`): Glamorous
  Outlaw, Masked Bandits, Shattered Seraph, Quicksilver Elemental, Jiang Yanggu, Leyline Immersion.
- **Escape as a grant, escape's riders, a free cast from a graveyard** (2026-11-04, `d9a16c8ff`): Desdemona, The Grim Captain's Locker,
  Confession Dial, Tizerus Charger, Skyway Robber, Sins of the Past, Case of the Uneaten Feast, Jace's Mindseeker.
- **A cast as something resolves on its own terms: cost terms, zones, "if able"** (2026-11-04, `340e6c33e`, `7ad140ae1`): Blue Mage's Cane,
  Bismuth Mindrender, Anrakyr the Traveller, Ogre Battlecaster, Tinybones the Pickpocket, Quistis Trepe, Sorcerous Squall, Zethi, Omen
  Machine, Spelltwine.
- **For each object, pay or else, asked per object** (2026-11-04, `d2715957f`, `ebc788950`): Killing Wave, Fade Away, Cut the Tethers,
  Sirocco, Sword-Point Diplomacy, Moonlight Bargain.
- **Discard-chosen with an exact count and one card per filter** (2026-11-04, `183dfbcd1`): Mind Warp, Abandon Hope, Gruesome Discovery,
  Last Rites, Distended Mindbender.
- **Return X permanents as an additional cost** (2026-11-04, `53b4ed4df`): Infernal Harvest.
- **Combat triggers: defender clauses, attacker sets, blocker counts, a batched become-blocked; a delayed ability's player fixed as it's
  set up** (2026-11-04, `25ed5c499`, `7f6ea994e`): Genestealer Locus, Gahiji, M'Baku, The Spear of Bashenga, Yuriko, Jiang Yanggu,
  Fearless Swashbuckler, Everett K. Ross, Firemane Commando, Aurelia, Seifer, Serra Inquisitors, Hezrou // Demonic Stench.
- **Turn tallies: attackers as declared, turned face up, regenerated, surveilled, library searched, cards exiled** (2026-11-04,
  `920406aed`): Deepway Navigator, Avengers Assemble!, Thaumaton Torpedo, Minas Tirith, Neyali, Hobgoblin Bandit Lord, Oblivious
  Bookworm, Kaust, Suspicious Detonation, Darkblade Agent, Archive Trap, Ennis, Ellyn Harbreeze, Spiny Starfish.
- **Facts fixed as a spell is cast (`asCast`, rule 601.2i)** (2026-11-04, `c7ca2a2e4`): Steer Clear, Faerie Fencing, Flame Discharge,
  Lethal Exploit, Siren's Call, Gnarlid Colony, Voidpouncer.
- **Exile with its own way back: any number until this leaves, one group per opponent, one back each upkeep** (2026-11-04, `3f22cf961`):
  Dimensional Breach, Glorious Protector, Bronzebeak Foragers.
- **Graveyard destinations and a discard put back: a creature's death to the top of its library, `notCycled`, a `would-discard`
  replacement** (2026-11-04, `da8519bd1`): Gravebane Zombie, Library of Leng, Nephalia Academy, Abandoned Sarcophagus.
- **A countered spell's destination and a counter replaced: library top or bottom, exile with time counters, `ifCountered`** (2026-11-04,
  `89b9e6f1e`, `e62f34e89`): Memory Lapse, Spell Crumple, Hinder, Delay, Guile; Transcendent Dragon's cast now reads it.
- **Become-copy for a duration read as a condition, of what's sacrificed or chosen on resolution; a becomes-attached trigger**
  (2026-11-04, `9401b2f06`): Zygon Infiltrator, Secret Invasion, Blade of Shared Souls, Taskmaster, The Animus, Cytoshape, Polymorphous
  Rush, The Ever-Changing 'Dane.
- **A goad whose end is a condition, goads ended, a goad as a copy exception** (2026-11-04, `b47e93db5`): The War Games, Hot Pursuit,
  Vislor Turlough, Immortal Obligation, Kros, Serene Sleuth, Mocking Doppelganger, Bloodthirsty Blade, Airtight Alibi.
- **Restrictions for a duration: until your next turn on a set fixed as it resolves, this combat, its controller's next turn**
  (2026-11-04, `de935da7d`): Linvala, Edifice of Authority, Dovin Baan, Taunt from the Rampart, Wall of Dust, Ma Chao, Yuan Shao's
  Infantry, Flummoxed Cyclops, Battering Ram.
- **One untargeted permanent or card per player, a `vote` naming whose** (2026-11-04, `4e0110eeb`): Fell Beast's Shriek, Ultimate
  Magic: Meteor, Krenko's Buzzcrusher, Winnowing, Ghouls' Night Out.
- **Untargeted picks from graveyards and exile, one spell from each opponent's graveyard** (2026-11-04, `bdb2d30d2`): Cemetery
  Gatekeeper, Cemetery Desecrator, Dreams of Steel and Oil, Breach the Multiverse, Flotsam // Jetsam, The Deck of Many Things, Binding
  Negotiation, Sengir Nosferatu, Split the Party, Vona's Hunger.
- **Removing from combat with a forced recombat, unblocking and reblocking by effect** (2026-11-04, `e284a643f`): Illusionist's Gambit,
  False Orders.
- **Damage dealt this turn read by what dealt it and what took it** (2026-11-04, `62c5c130a`): both Zuberas, Blazing Effigy, Reverse
  Polarity, Backdraft.
- **One instruction's zone moves as one event, and what a permanent does as it enters on any entry** (2026-11-04, `5de0deaa6`): Exhume,
  Crypt Champion, Tempting Wurm, Sword of Hearth and Home, Call Damage Control, Rescuer Sphinx, Living Lore, Sutured Ghoul, Dermotaxi,
  Mimeoplasm, Frankenstein's Monster.
- **Reads of cards still exiled with a source: card types, same name** (2026-11-04, `5f3a888c5`): Keen-Eyed Curator, Veteran Survivor,
  Smirking Spelljacker, Ugin's Labyrinth, Circle of Confinement, Circu, Mindreaver.
- **Exiled face down from a hand, foretold with a given cost, one-time looks at face-down creatures** (2026-11-04, `1d7d64e5f`):
  Gustha's Scepter, Bane Alley Broker, Summoner's Egg, The Foretold Soldier, Ethereal Valkyrie, Smoke Teller, Revealing Wind, Spy Network.
- **Emblems granting activated and triggered abilities and to spells** (2026-11-04, `4306beb9d`): Koth of the Hammer, Mu Yanling, Ral.
- **Spells countered all at once with a filter, spells returning to hand, and a choice between that and an exile (rule 616.1)**
  (2026-11-04, `655f2268a`, `6d14676ba`): Swift Silence, Glen Elendra's Answer, Counterflux, Reverse the Polarity, Hanabi Blast, View from
  Above, Molten Birth, Soulfire Grand Master.
- **One target slot over several kinds of object, and exiled targets** (2026-11-04, `f7234cd2f`): Unsubstantiate, Voidslime, Siren
  Stormtamer, Tale's End, Not of This World, Sorceress's Schemes, Riftsweeper, Time Reaper, Espers to Magicite.
- **Lands with an Adventure, played from exile with a land drop** (2026-11-04, `374c0283d`): Midgar // Reactor Raid, Lindblum // Mage Siege.
- **Paradigm (rule 702.192a)** (2026-11-04, `c6bbb7d54`): Decorum Dissertation, Germination Practicum, Restoration Seminar.
- **Friend or foe, a question per player read by two scopes** (2026-11-04, `2e70555bd`): Pir's Whim, Virtus's Maneuver, Khorvath's Fury.
- **Pawprint modes (rule 700.2i)** (2026-11-04, `4777c5117`): Season of the Burrow, Season of Loss.
- **Activating an exhaust or a power-up ability as a trigger** (2026-11-03, `26da7aaec`): Rangers' Refueler, Adrenaline Jockey, Marvel Boy.
- **Counters-put firing per counter, and once for a batch, with `sequence.together` for one instruction** (2026-11-03, `1b58e989c`,
  `c6b7f4020`): Fathom Mage, Flourishing Defenses, Bloodcrazed Hoplite, Invisible Woman, Bioessence Hydra.
- **Damage triggers that read the amount, and excess damage** (2026-11-03, `2841036cb`): Fall of Cair Andros, Magmatic Galleon, Aegar,
  Deus of Calamity, Pain Magnification, Innocent Bystander, Spinneret and Spiderling.
- **Limits on drawing, and the next draw replaced** (2026-11-03, `6e823f83f`): Narset, Spirit of the Labyrinth, Maralen, Mornsong Aria,
  Words of Worship, Wilding, War, Waste.
- **Graveyard replacements for the turn, an exile with something besides it, who creates a token** (2026-11-03, `1784aeef1`): Malicious
  Eclipse, Malicious Malfunction, Gaea's Will, Magus of the Will, Cosmic Intervention, Wildwood Escort, Kumano's Blessing, Head of the
  Hunt, Kalitas, Crafty Cutpurse, Mirkwood Bats, Akim.
- **A card with two typecycling abilities, flashback's creature-tapping and X-discard costs** (2026-11-03, `80868355c`): Valley Rannet,
  Igneous Pouncer, Battle Screech, Group Project, Twinned Vision, Conflagrate.
- **Costs to attack paid in permanents, sacrificed or returned, and a trigger narrowed to what its own cost sacrificed** (2026-11-03,
  `e50baddf3`): Exalted Dragon, Leviathan, Reclamation, Floodtide Serpent, Ashnod the Uncaring, Toggo.
- **Protection that doesn't remove every Aura, protection from colors among your permanents** (2026-11-03, `d6134c861`): White Ward,
  Spectra Ward, Pledge of Loyalty, Cho-Manno's Blessing; Black, Blue, Green and Red Ward now honor their exception.
- **Libraries that can't be searched, paying to ignore that (rule 116.2d), a static damage life floor** (2026-11-03, `5749a740a`):
  Mindlock Orb, Stranglehold, Ashiok Dream Render, Shadow of Doubt, Leonin Arbiter, Ali from Cairo, Worship, Elderscale Wurm.
- **Choosing one result of a roll, the other as `{ roll: "other" }`** (2026-11-03, `41b967da4`): Reckless, Valiant and Wild Endeavor.
- **Odd and even, `manaValueParity` and `powerParity`, printed or chosen as it resolves or enters** (2026-11-03, `aed66eec7`): Extinction
  Event, Zimone's Hypothesis, Ashling's Prerogative, Gollum, Void Winnower, Kianne.
- **A mode picked at random as an ability goes on the stack, and the amassed Army** (2026-11-03, `48c86de9b`, `7cd56960a`): Umaro, Cult
  of Skaro, Typhoid Mary, Summon: Magus Sisters, Foray of Orcs, Grishnákh, Goblin Plate Mail, Surrounded by Orcs, Widespread Brutality.
- **Two mana of different colors, and a land's mana replaced by amount, tapper's color, color only, or for every player** (2026-11-03,
  `4d17c0456`): Firemind Vessel, Interplanar Beacon, Open the Omenpaths, Contamination, Pulse of Llanowar, Pale Moon, Hall of Gemstone,
  Harvest Mage.
- **Reselecting what an attacker attacks, through `enter-attacking`; any-player abilities clickable on another's board** (2026-11-03,
  `63eca4722`): Misleading Signpost, Windshaper Planetar, Capricopian.
- **A creature's own record of combat as filters, `afterCombat`, "a creature is attacking you"** (2026-11-03, `8276659b5`):
  Kjeldoran Home Guard, Daredevil Dragster, Clockwork Beast, Halls of Mist, Tangle Kelp, Jabari's Influence, Heroic Return, Watchdog.
- **Effect-made blocks, and a block's other creature** (2026-11-03, `2304078ce`): Fog Patch, Choking Vines, Trap Runner, High-Rise
  Sawjack, Barrow-Blade, Mirror Shield.
- **Combat-damage history, last-turn attacks, distinct thresholds, prime counts, shared names** (2026-11-03, `e625fe1ee`): 16 proving
  cards, among them Lost Monarch, Wave of Rats, Avatar of Woe, Maze's End, Central Elevator // Promising Stairs.
- **Player comparisons composed from `of-player` and `player-compare`, and an entry's "that player"** (2026-11-03, `30b52f74e`): Guild
  Artisan, Agent of the Shadow Thieves, Sword Coast Sailor, Archaeomancer's Map, Unified Will, Peer Pressure, Predator's Gambit,
  Skulking Killer.
- **A choice beside a spell's targets, `keepTargets`** (2026-11-03, `c2cb533ad`): Aerith Rescue Mission, Wicked Slumber, Trial of Agony,
  Crush Underfoot.
- **Keeping some of yours by count, by total power or under what you chose** (2026-11-03, `bd156398b`): Phyrexian Dreadnought, Moorland
  Rescuer, Sculpted Sunburst, Thunderwave, Watchers of the Dead, Covetous Elegy.
- **The active player's target against their own count, and a targeted player's choice from hand** (2026-11-03, `2810bf1a2`):
  Magus of the Abyss, the five Oaths, Stunted Growth, Prying Questions.
- **Control changes with a computed recipient, and entering or returning under an opponent** (2026-11-03, `0450d30d4`): Hithlain
  Rope, Bucknard's Everfull Purse, Thoughtbound Primoc, Charisma, Turf War, Dack Fayden, Helping Hand, Xantcha, Captive Audience,
  Pendant of Prosperity, Sol'Kanar, Zuko.
- **More spend-only purposes, and restricted, optional triggered mana** (2026-11-03, `6f2a6eb9f`): foretelling, cumulative upkeep,
  a cost with {C}, `orSpell`, `mayAdd`. Kolvori, Karfell Harbinger, Cultivator Drone, Adarkar Unicorn, Snowfall, Throne of Makindi.
- **Triggered mana abilities that do more** (2026-11-03, `176a42fa1`): riders off the stack (rule 605.4a), a condition, a chosen
  color. Overabundance, Barbflare Gremlin, Winter's Night, Regal Behemoth, Gauntlet of Power, Desolation, Crime Novelist, Hall of
  the Bandit Lord.
- **Chroma, what a permanent devoured, a commander's mana value on the battlefield or in the command zone, the greatest shared
  creature type** (2026-11-03, `a19799c64`): 18 proving cards, among them Fiery Bombardment, Light from Within, Umbra Stalker,
  Skullmulcher, Voracious Dragon, Cloudkill, Stinging Study, Basalt Ravager, Shared Animosity.
- **The greatest of an amount among players, and a revealed hand counted through a filter** (2026-11-03, `8d2cf44d4`): Inquisition,
  Baleful Stare, Withering Gaze, Darigaaz, Isperia, Adamaro, Investigator's Journal, Thought Sponge, Tales of the Ancestors,
  Scholarship Sponsor, Sokenzan Renegade.
- **One of each of several categories** (2026-11-03, `5512cfcd7`): `choose-one-of-each` on `choose-permanents` and
  `choose-from-zone`, a card standing for several. Cataclysm, Global Ruin, Planar Overlay, Sundering Titan, Noxious Vapors.
- **Suspend X, and a suspend cost paid to cast** (2026-11-03, `f02d6c0cf`): Benalish Commander, Aeon Chronicler, Detritivore,
  The Face of Boe.
- **Mana restrictions read at the cast** (2026-11-03, `efc86c38a`): `castFrom`, `notCastFrom`, `spendOnlyManaFrom`. Interdimensional
  Web Watch, Altar of the Lost, Mm'menon, Heartwood Crafter, Elfhame Druid, Volshe Tideturner, Jasmine, Myr Superion, Imperiosaur,
  Eclipsed Realms.
- **A permanent with the abilities of exiled cards** (2026-11-03, `931b1d611`): `grantsActivatedOf`'s `exile`, `exiled-with` and
  `chosen-exiled`. Rex, Mairsil, Hazel's Brewmaster, Agatha's Soul Cauldron, Idris, Koh.
- **One target slot over players and permanents** (2026-11-03, `eb56fa171`): `orPlayer` with each part's own filter. Wrathful Red
  Dragon, Wrathful Raptors, Lozhan, Coalborn Entity, Cautery Sliver, Captain's Maneuver.
- **Tokens created with this** (2026-11-03, `9342f74fc`): `linkedToSource`, `createdWithSource`, `countersOnMaker`. Saproling
  Burst, Gutter Grime, Faerie Artisans, Arcane Artisan, Mysterio.
- **Protection outside your commander's color identity** (2026-11-03, `603daad3e`): Commander's Plate, Mother of Runes, Eldritch
  Immunity.
- **A hand looked at as a permanent enters, and the top N of a target's library** (2026-11-03, `0477dbe90`): `chooseOnEnterLook`.
  Arachne, Orcish Spy, Dimir Charm.
- **Batched, first-time and not-attacking tapping** (2026-11-03, `76a947c8c`): `becomes-tapped`'s fields. Deeproot Pilgrimage, Tale
  of Katara and Toph, Verity Circle.
- **Combat requirements by filter, exactly one and at most one** (2026-11-03, `617801bf5`, fixed by `c89b61301`): Nacatl War-Pride,
  Slayer's Cleaver, Talruum Piper, Marble Priest, Magnetic Web, Viashino Bey, Ekundu Cyclops, Predatory Rampage, Boldwyr
  Intimidator.
- **Aura-host statics** (2026-11-03, `7d42e0dfc`): `controlledBy: "monarch"`, `blocksDespiteLandwalk`. Fall from Favor, Street
  Savvy, Power Artifact, Demonic Torment, Desert's Hold, Detainment Spell.
- **The greatest of a zone** (2026-11-03, `b63fdee8e`): the `greatestInZone` filter clause, and `outsideFold` so a trigger's or a
  resolving effect's condition sees its source's own statics. Topple, Favor of the Mighty, Getaway Glamer, Historian's Wisdom,
  Might Makes Right, Strength-Testing Hammer, Desecrator Hag.
- **Landwalk of any kind** (2026-11-03, `7b9ea10b7`): rule 702.14, a static's land filter or a chosen land type, with Staff of
  the Ages, Hammerheim and the bots' block check reading it. Dryad Sophisticate, Trailblazer's Boots, Vectis Gloves, Traveler's
  Cloak, Illusionary Presence.
- **Hexproof from abilities, and "can't be the target" that isn't hexproof** (2026-11-03, `88f6dd490`): `hexproofFrom`'s
  `notHexproof`, kept through a loss of hexproof; the prose forms marked. Volatile Stormdrake, Shanna, Sisay's Legacy.
- **A player becoming a target, and the first time by anyone** (2026-11-03, `711f1e44c`): `player-targeted`, and
  `becomes-target`'s `player`, `playerOnly`, `abilityOnly`, `firstTimeEachTurnByAnyone`. Amulet of Safekeeping, Unsettled
  Mariner, Dormant Gomazoa, Loki, God of Mischief, Angelic Cub.
- **A land tapped for mana producing another type** (2026-11-03, `71edd1918`): `landManaInstead`, a static (by land kind,
  anyone's taps) or a turn-long player effect. Deep Water, Reality Twist, Infernal Darkness.
- **What a manifest or a create step put onto the battlefield** (2026-11-03, `3b79b62a8`): `manifest-dread`'s `count` an
  amount, counters on the manifested cards through `thisWay: "put-onto-battlefield"`, `put-counters-of` onto `"created"`.
  Valgavoth's Onslaught, Wildcall, Formless Nurturing, Ambitious Augmenter, Moldering Gym // Weight Room.
- **A card in exile as a target** (2026-11-03, `0ad1f5631`): `card-in-exile` (`whose`, `faceUp`, `linked`), the filter
  `hasFlashback`, `allow-cast-linked-exile`'s `spendAs`. Pull from Eternity, Gelatinous Cube, Runic Repetition, Clone
  Shell, Cemetery Protector, King Narfi's Betrayal.
- **Unspent mana: another type, kept by every player, life lost** (2026-11-03, `679a2a9e9`): `unspentManaBecomes`,
  `keepsUnspentManaEachPlayer`, `manaLossCausesLifeLoss` in the rule 500.4 emptying. Horizon Stone, Upwelling, Yurlok of
  Scorch Thrash.
- **A draw replaced by an effect, and draw-N exemptions** (2026-11-03, `6a50b3af9`): `would-draw`'s `instead: { effect }`
  (rule 614.11) and `exceptFirstInDrawStep` / `firstEachTurn` on its replacements. Underrealm Lich, Tomorrow, Azami's
  Familiar, Sages of the Anima, Teferi's Ageless Insight, Reed Richards, Smartest Man, Bard, King of Dale.
- **Mana abilities from a hand or a graveyard** (2026-11-03, `ac127ad2b`, `fe36dd7f0`): `isManaAbility` no longer asks the zone,
  and a mana ability's cost may exile from a graveyard or collect evidence; any-colour ones from another zone are offered per
  colour. Both Spirit Guides, Molt Tender, Rubble Rouser, Cryptex, Jack-o'-Lantern, Titans' Nest.
- **An Aura tapping its host as a cost** (2026-11-03, `6f047d8c7`): `tapOthers` of `{ hostOfSource: true }`, and a spell's text
  naming the creature tapped for its cost (`"tapped"`). Earthlore, Krovikan Plague, Nature's Chosen, Swallow Whole.
- **"Up to" in a searched public zone** (2026-11-03, `664e5fe63`): `search-library`'s `upTo`, and the hand-and/or-library key
  marked built. The Five Doctors, Gate to the Afterlife, Last Light of Durin's Day, Ancient Vendetta.
- **Tokens linked to an exiled card or their maker** (2026-11-03, `088e27f6a`): `DelayedLeaves.leaves: "created"` and
  `link-exiled-to-created`. Ugin the Ineffable, Hofri Ghostforge, Timothar, Stangg, Tatsumasa.
- **"Whenever one or more die"** (2026-11-03, `102409af3`): `dies`'s `batched`, once per simultaneous event. Vengeful Townsfolk,
  Seer of Stolen Sight, Rinoa Heartilly, Angel Wing.
- **A may another player answers** (2026-11-03, `6d8f94e0b`): any opponent's first yes or one named player's, with `mayBeDone`
  (rule 608.2d). Sin Prodder, Distant Memories, Arcum Dagsson, Farrel's Mantle.
- **Attacking one of your opponents, and not attacking you** (2026-11-03, `d1cb9309c`): `attack-with`'s `notAttackingYou`
  (an intervening if); the scaffolder reads "attacks one of your opponents". Skyboon Evangelist, Soulblade Corrupter,
  Mirkwood Trapper.
- **Attacked a battle this turn** (2026-11-03, `0c76c397f`): `GameObject.attackedBattleThisTurn` and its filter clause.
  War Historian.
- **Permanents controlled since the turn began** (2026-11-03, `a597195ef`): `CardFilter.controlledContinuously`, rule 302.6's
  test of any permanent, as a source condition, target or sacrifice. Rocket Launcher, Nettling Imp, Norritt, Keldon Twilight.
- **A count of different mana costs** (2026-11-03, `257ed2665`): the `distinct` aggregate's `of: "mana-cost"`, and the mana
  value threshold scaffolded on flash, triggers and unless. Embodiment of Agonies, Graveyard Shift, Sanguine Spy, Tainted
  Indulgence.
- **Mass type changes that leave P/T alone** (2026-11-03, `0151735b6`): `add-types` under `for-each-permanent`, and a second
  type choice nested in the first (`choose-creature-type.sentinel`). Start Your Engines, The Thanos-Copter, Volatile Claws,
  Energybending, Terraformer, Vision Charm.
- **A static making a planeswalker a creature** (2026-11-03, `01ace43e5`): keeping its types only when it says "still" (rule
  205.1a/b); also `attackingNothing` (506.4c) and equip planeswalker (702.6e). Gideon Blackblade, Grand Master of Flowers,
  Kaito, Spark Rupture, Luxior.
- **Secret choices** (2026-11-03, `5b1a2ff17`): `GameObject.secretChoice`, made as a permanent enters or on resolution and
  hidden per seat until a `revealChosen` cost; also player protection from a player and a plain `onlyOnce`. Stalking Leonin,
  Guardian Archon, Emissary of Grudges, A Killer Among Us, Goblin Game.
- **Offering** (2026-11-03, `aed151729`, `8b609d1d1`): rule 702.48 as `kicker.offering`, one offer per permanent; a cast that
  sacrifices a permanent always has a labelled button. Patron of the Akki, Patron of the Kitsune, Blast-Furnace Hellkite.
- **A spell's cost raised by coloured pips** (2026-11-03, `3aaf4bd6c`): `costModification.increaseColored`, the shown cost
  too. Derelor, Sapphire Leech, Andradite Leech.
- **Counting the creatures blocking a named object** (2026-11-03, `c531a96cc`): `{ blockersOf }` for the source or trigger
  object, and `CardFilter.blockerCount`. Spined Sliver, General Marhault Elsdragon, She-Hulk, Guardian of the Gateless,
  Rampaging Cyclops, Grizzled Wolverine.
- **The creatures blocking a trigger's object** (2026-11-03, `726989193`): `blockingRelation`'s `of: "trigger-object"`.
  Trailblazer's Torch, Ib Halfheart, Labyrinth Raptor, Plague Wight.
- **Skipping a combat phase** (2026-11-02, `6bff2b9d2`): `skip-step`'s `step: "combat"`, `thisTurn` and `allOfNextTurn`;
  Stonehorn Dignitary, Blinding Angel, Revenant Patriarch, Moment of Silence, False Peace, Empty City Ruse.
- **A target chosen at random** (2026-11-02, `26319a038`): `targetsAtRandom`, real targets picked by the seeded RNG; Witch
  Hunt, Knight Rampager, Scab-Clan Giant, Goblin Test Pilot, Power Pack; Capricious Efreet needed no code.
- **Looking at another player's top card** (2026-11-02, `abdb13efa`): `put-into-graveyard` takes a library card, and the look's
  own prompt; Rootwater Mystic, Lurking Informant, Coral Fighters, Precognition, Wand of Denial.
- **Remove all of a kind of counter as a cost** (2026-11-02, `3db7e4ab9`): needed no code; Molten Hydra, Essence Bottle,
  Geometric Nexus.
- **A cost paid a chosen number of times** (2026-11-02, `3b4a4c919`): `may.costTimes`, one question and one payment, no new
  decision kind; Intrepid Adversary, Primal Adversary, Tranquil Frillback.
- **An ability's life cost read as it's paid** (2026-11-02, `aada9c187`): `AbilityLifeCost` half rounded up, X and per-count;
  Lurking Evil, Murderous Betrayal, Krumar Initiate, Tornado.
- **A spell's additional cost in a keyword cost's shape** (2026-11-02, `10f0ee639`): `additionalCost.also` as a
  `KickerAlsoCost`, `tapAnyNumber`, `discardFilter`; closes the seam the recheck named; 8 proving cards, among them Warlord's
  Elite, Shared Discovery, Burn at the Stake and Disruption Protocol.
- **A delayed trigger that watches named permanents** (2026-11-02, `f269dce4c`): `DelayedWhenever`'s `watching`,
  `until: "game"`, `once`, `orLosesControl`, with `dealsCombatDamage` deleted; Paladin of Prahv, Arcbond, Tamiyo Field
  Researcher, Coffin Queen, Plague Reaver.
- **"Those creatures"** (2026-11-02, `b944f5908`): one `CardFilter.triggerBatch` over the batch a trigger fired on, and a
  delayed trigger lasting this combat; Sabotage Strategist, Lightmine Field, Love on the Battlefield, Creepy Puppeteer, Garruk,
  Curse Breaker.
- **Attack counts** (2026-11-02, `05e346369`): `attack-with`'s `exactly` and `totalPower`, `attacks-player`'s `atLeast`;
  Alluring Suitor, Desert Were-Worm, Horn of the Mark, Landroval, Grand Warlord Radha, The Earth King.
- **A copy for each permanent a spell could target, by whoever makes it** (2026-11-02, `80ef4666f`): `forEachItCouldTarget`
  with `controller`, `chooseAndPayEach`; gravestorm as a helper and a template; Mirrorwing Dragon, Precursor Golem, Ink-Treader
  Nephilim, Feather, Ominous Harvest, Follow the Bodies, Bitter Ordeal.
- **One unless clause, whoever answers and whatever they do** (2026-11-02, `700d705c2`): `unless.chooser` takes any
  `EffectPlayerRef` or `{anyOf}`, with `doing` and `payManaCostOf`; 10 keys, 13 proving cards, among them Grip of Amnesia,
  Perplex, Tainted Specter, Ice Cave and Tariff.
- **A spell gaining an ability carried onto its permanent** (2026-11-02, `43d273048`): `castRider`s, `rebound` as a
  keyword, gained bloodthirst, riot from statics and mana per instance (rule 702.136b); Taigam, Cast Through Time, Bloodlord
  of Vaasgoth, Rhythm of the Wild, Uncivil Unrest, Domri Chaos Bringer, Rivaz of the Claw, Thief of Existence.
- **An alternative cost's non-mana parts** (2026-11-02, `220c48f6d`): `alternativeCost.also` as a `KickerAlsoCost`,
  `self-alternative-cost-paid`, a keywordless optional additional cost; 8 proving cards, among them Stalwart Valkyrie,
  Blasphemous Edict, Asmoranomardicadaistinaculdacar, Ingenious Mastery and Undergrowth.
- **An animate that grants a whole ability** (2026-11-02, `9bd4a9cd3`): mostly composition; granted statics now bind in
  `ownStatics`, and `add-types`' `removeSubtypes`; Raging Ravine, Restless Spire, Veiled Serpent, Veiled Apparition, Opal
  Guardian, Monument to Perfection, Dancing Sword.
- **A combat restriction's condition read as another player** (2026-11-02, `dafea0768`): one `PlayerTest.holds` replacing
  the `monarch` and `poisoned` clauses; two of the three keys needed no code; Vantress Gargoyle, Monstrous Hound, Branded
  Brawlers, Lurking Green Dragon, Crown-Hunter Hireling.
- **Countering abilities** (2026-11-02, `10039292c`): `counter.thenSource`, the `for-each-on-stack` combinator, narrowed
  stack slots, and Skip on an optional slot over the stack; Disallow needed no code; Green Slime, Ouphe Vandals, Nimble
  Obstructionist, Tishana's Tidebinder, Teferi's Response, Kadena's Silencer, Summary Dismissal.
- **Any number with different names or powers** (2026-11-02, `f01c0cb9f`): `together` on `choose-permanents`,
  `distinctPowers`, a search's chosen shuffled in; Eerie Ultimatum, Battle for Bretagard, Sigarda's Vanguard, Rip Spawn
  Hunter, Threats Undetected.
- **An animate that sets creature characteristics** (2026-11-02, `108e72eee`): live P/T beside a `grant-static`,
  `add-types`' `removeTypes`, `StaticAbility.selfOutsideBattlefield`; 11 proving cards, among them Myth Realized,
  Chimeric Mass, Svogthos, Druid Class and Oko.
- **Durations to a point in a later turn** (2026-11-02, `53f8117aa`): `UntilPointDuration`, four new `PtDuration` values
  with one expiry, and two more `ImpulseDuration`s; 9 proving cards, among them Xenic Poltergeist, Elkin Bottle and Nivix.
- **A turn skipped as it would begin** (2026-11-02, `2345527e5`): the `would-begin-turn` replacement, asked through the
  upcoming turns; Chronatog and Magosi needed no code; Time Vault, Gerrard's Hourglass Pendant.
- **Token copies make their "as this enters" choices** (2026-11-02, `5ae491a7e`, rule 614.12a): each token for itself,
  entering together; Rebuild the City, Kindred Charge, Ember Island Production. Closes the engine-gaps line.
- **Return from every graveyard at once** (2026-11-02, `765a87d29`): almost no new code; Open the Vaults, Planar Birth,
  Pyrrhic Revival, Bringer of the Last Gift, Infernal Caretaker, Saprazzan Bailiff.
- **Whole hands exiled face down and returned later** (2026-11-02, `aa372e7d7`), and the end step of a player's next turn;
  Memory Jar, Magus of the Jar, Ignorant Bliss, Suppress, Induced Amnesia, Bottled Cloister, Moonring Mirror, Kav Landseeker.
- **A static that adds a supertype** (2026-11-02, `85ebc8c39`): `addSupertypes` in layer 4, `effectiveSupertypes` as
  the read everywhere, the 613.8a dependency on "nonbasic"; `static:static-add-chosen-type` needed no code; On Serra's
  Wings, In Bolas's Clutches, Leyline of Singularity, Glittering Frost, Rimefeather Owl, Rootpath Purifier, Lifecraft Engine.
- **Can't have or gain a keyword** (2026-11-02, `f059ac8f0`): over every timestamp, and a loss of hexproof takes
  "hexproof from" (rule 702.11e); Archetype of Imagination, Archetype of Endurance, Arcane Lighthouse, Colossus Hammer.
- **A keyword's cost that isn't mana** (2026-11-02, `8cd3310b2`): `KickerAlsoCost` on splice and squad, with
  exiling from a graveyard and an opponent gaining life; Horobi's Whisper, Hundred-Talon Strike, Roar of Jukai,
  Torrent of Stone, Veil of Secrecy, Ruthless Radrat, Thrill-Kill Disciple.
- **An unattach as a cost** (2026-11-02, `8da768d55`): `AbilityCost.unattach`, this Equipment or a chosen one;
  Leonin Bola, Razor Boomerang, Sunforger, Captain America, First Avenger.
- **Exile face down, linked to the source** (2026-11-02, `fc6246430`): `exile-from-library.faceDown`,
  `exiledFaceDown.lookersOnly`, `turn-exiled-face-up`; Bomat Courier, Knowledge Vault, Pyxis of Pandemonium,
  Wall of Mourning, Kayla's Music Box, The Creation of Avacyn.
- **Permissions over exiled cards** (2026-11-02, `4d6891f58`): one `ExilePermission` (its owner's, taxed, free,
  lands entering tapped), static and timed over linked cards; 14 proving cards, among them Nightveil Specter,
  Elite Spellbinder and Court of Locthwain.
- **What an earlier step did** (2026-11-02, `de55e22f0`): `gained-control`, `control-effect`, `keptOnTopThisWay`,
  a revealed card's mana value; 3 of the 5 keys needed no code; 12 proving cards.
- **Damage prevented this way** (2026-11-02, `151429fe6`): `damagePreventedThisWay`, read in a delayed ability
  too, and a chosen source's `then` reading the spell's own targets; Sacred Boon, Scars of the Veteran, Bone Mask,
  Brace for Impact, Refraction Trap, Chant of Vitu-Ghazi.
- **An effect done to each matching permanent** (`for-each-permanent`, 2026-11-02): one combinator instead
  of a new `-all` twin per effect; 19 keys and 10 proving cards (`neededCards-features.md`). The pilot behind
  it also marked 5 keys the vocabulary already covered, with 7 cards (`test/need-key-recheck.test.ts`).
- **An effect done by another player** (`as-player`, 2026-11-02): one wrapper instead of a `who` per effect, with
  `"source-owner"`; 6 keys, Excise the Imperfect, Wheel and Deal, Gandalf, Wandering Wizard.
- **A filter clause for double-faced cards** (`condition:filter-double-faced`, 2026-11-02):
  `CardFilter`'s `doubleFaced`, all three kinds of rule 712.1, with `meldCard` on a meld pair's
  fronts — Overgrown Pest, Nick Fury, Agent of S.H.I.E.L.D. (whose key,
  `effect:look-and-choose-may-enter-transformed`, misread the card: it's put, then turned over).
- **Six families, third overnight round** (2026-11-02): changes of control as trigger events, on a
  permanent and delayed (`trigger:lose-control-trigger`); references to attachments and the source's
  host (`condition:filter-attachments`); searches of hand and graveyard with and/or zones, Doomsday's
  exile-the-rest (`effect:search-hand-graveyard-library`); target namesakes off the battlefield,
  tokens-only namesakes, exile from a revealed hand (`condition:filter-card-property-clauses`); a cost
  exiling a count of graveyard cards, X, optional or per opponent (`cost:choose-cards-as-cost`); morph
  and disguise costs that reveal, take X or change with a count (`mechanic:face-down`).
  `git log --grep "Engine.*Cards" --since 2026-11-02`.
- **Six more families, same round** (2026-11-02): a loop over each kind of counter
  (`effect:double-counters-each-kind`); free casts under a count or a mana-value total
  (`decision:free-cast-choices`); casting from another hand, its own exile, a linked exile, the
  library while searching (`effect:cast-from-linked-exile-free-this-turn`); damage dealt by the host,
  a token just made, a card just exiled or put (`effect:damage-from-attached`); restricted mana by
  purpose, one type spent as a colour (`cost:mana-spending-rules`); damage replacements from another
  source, by a live amount, for the turn (`replacement:damage-modification`).
- **"Those tokens plus that many" and the missing tokens' commanders**
  (`replacement:token-creation-additive`, `effect:missing-tokens`): `would-create-token`'s
  `plusTokens` — Chatterfang, Squirrel General (#32) — and Shilgengar, Sire of Famine (#273), whose
  Blood tokens, "sacrifice six" and finality-counter return were all built (2026-10-16).
- **Cast during resolution: by discarding a card, and each player's exile** (`effect:cast-during-resolution`):
  `cast-now`'s `byDiscarding` — "you may cast that card by discarding a card rather than paying its
  mana cost", an alternative cost paid with the ordinary discard decision — and each player
  exiling until a nonland card (a `for-each-player` of `reveal-until`) before casting any number of
  them free. The Infamous Cruelclaw (#305) and Etali, Primal Conqueror (#114) (2026-10-16).
- **Sacrifice any number as a cost that lowers it** (`cost:sacrifice-multiple`): "you may
  sacrifice any number of … This spell costs {2} less to cast for each" — the count announced as
  the spell is cast (`additionalCost.sacrificeReduces`, rule 601.2b), the offer's range the fewest
  to the most that pay, the client asking "how many to sacrifice" and the bots taking the fewest;
  and a cost reduction per entry in a this-turn list (`{ turnHistory, times }`). Dargo, the
  Shipwrecker (#405) and Extus, Oriq Overlord // Awaken the Blood Avatar (#374) (2026-10-16).
- **Attach extensions, part one** (`effect:attach-extensions`): attaching any number of chosen
  Auras and Equipment (`attach`'s `choose`, `upTo`) to a target permanent or player (the
  `permanent-or-player` slot; a Curse moves between players), and cards put onto the battlefield
  attached to something — `put-onto-battlefield`'s and `return-from-graveyard`'s `attachedTo`,
  `search-library`'s `attachedToSource` (an Aura that can't go there stays put, rule 303.4i; an
  Equipment enters unattached, 301.5e). The bots leave an Aura at work on an opponent's side where
  it is. Ardenn, Intrepid Archaeologist (#190) and Light-Paws, Emperor's Voice (#197), with
  Beatrix, Loyal General, Danitha, Benalia's Hope, Magnetic Snuffler, Smoke Shroud, Eagle's Rescue,
  Unfinished Business, Battlefield Improvisation and Vow to Erebor (2026-10-16).
- **Choice extensions, part one** (`decision:choose-from-zone-extensions`): a search's finds that
  "each have different names" (`together: { distinctNames: true }` — the zone choice's `distinct`
  rule), "with four or more card types among them" (its `variety` rule, not yet on a card), and a
  `return-from-graveyard` over the hand and graveyard together (`from: "hand-or-graveyard"`):
  Tiamat (#160) and Kastral, the Windcrested (#248) (2026-10-16).
- **Eight top-500 commanders whose blockers had been built since triage**: Sauron, the Dark Lord
  (#9), Hakbal of the Surging Soul (#40), The Necrobloom (#48), Auntie Ool, Cursewretch (#88),
  Norman Osborn (#96), Ezio Auditore da Firenze (#102), Sméagol, Helpful Guide (#369) and Peter
  Parker, with what the last few still lacked: `grantsToSpells` freerunning and web-slinging,
  `grantsToGraveyard` mayhem and dredge, a cost reduction for spells cast from a zone, "lands with
  different names", "if that player has 10 or less life", reveal-until "under your control", and
  "each Merfolk you control explores" (rule 701.44d, one at a time in the order chosen); a craft
  return now waits for an "as this enters" choice (2026-10-16).
- **Explore, Map tokens, discover and craft** (`keyword:explore` rule 701.44, `effect:map-token`
  111.10s, `keyword:discover` 701.57, `keyword:craft` 702.167): explore as an effect (once, twice
  or X times, the explorer read as it last was if it left) with "whenever a creature you control
  explores" and "explores a land / nonland card"; the Map token; discover beside cascade, with
  "whenever you discover" (five pool cards that had discover hand-built now use it); craft as
  an activated ability whose materials are chosen from the battlefield and the graveyard together
  and stay linked to the crafted permanent. The commanders Pantlaza, Sun-Favored and Francisco,
  Fowl Marauder among 70 cards (2026-10-16).
- **Rad counters, squad, collect evidence and Cases** (`mechanic:rad-counters` rule 728,
  `keyword:squad` 702.157, `keyword:collect-evidence` 701.59, `mechanic:case` 719.3): rad as a
  player counter with its inherent precombat-main trigger and the ☢ panel count, `remove-player-
  counters`; squad as a multikicker with `squadTrigger()`; collect evidence as an effect, an
  activated cost and a spell's additional cost, with "whenever you collect evidence"; Cases' "To
  solve" (`caseToSolve`) and the solved designation with its chip (2026-10-16).
- **Plot and committing a crime** (`keyword:plot`, rule 702.170; `trigger:commit-crime`, rule
  700.13): the plot special action, a plotted card's free sorcery-speed cast from exile on a later
  turn, "when this card becomes plotted", effects that plot a card (`become-plotted`,
  `exile-spell-as-it-resolves`' `plotted`), plotted cards drawn on their owner's board with a
  Plotted badge (the user's ask); crimes as a spell is cast, an ability activated or a trigger put
  on the stack, "whenever you / an opponent commit(s) a crime" and "if you've committed a crime
  this turn". Marchesa, Dealer of Death among 57 cards (2026-10-16).
- **Decayed** (`keyword:decayed`, rule 702.147): Wilhelt, the Rotcleaver, with Crowded Crypt,
  Ghoulish Procession, Curse of the Restless Dead and Jadar, Ghoulcaller of Nephalia
  (2026-10-14).
- **"Whenever a player activates an ability"** (`trigger:activates-ability`): Satoru Umezawa
  (and ninjutsu granted to cards in hand) and Magus Lucea Kane (copying the next {X} spell or
  ability), with Harsh Mentor, Runic Armasaur, Ajani Unrelenting, Way of the Paradox, Gideon
  the Oathless and Rings of Brighthearth, which closes the engine gap "Whenever you activate
  an ability" (2026-10-14).
- **Speed** (`mechanic:speed`, rule 702.179) with the player panel showing it and its inherent
  trigger drawn on the stack: Mendicant Core, Vnwxt, the four Raceways, Howlsquad Heavy
  (2026-10-12, a7789807).
- **Casting a spell during another's resolution, in part**: the `cast-now` effect (2026-09-30,
  50e39aae); what's left is in `effect:cast-during-resolution`'s gaps description.

## Card backlog

- **Wicker Picker: sticker kicker** (2026-12-22, B354): `stickers:sticker-kicker` (rule 702.33h) — a `KeywordValue` a static gives creature spells, each Wicker Picker's its own kicker (`keywordCosts.stickerKicker`); the cast is held whole while its caster chooses the sticker (`put-sticker`'s `kicker`), as assist's is, and the ticket counter and the sticker land before the spell counts as cast. Found on the way: a granted keyword cost was neither charged nor given on a spell cast as something resolves, a granted offspring couldn't be paid beside a free or alternative cost (118.9d), a power and toughness sticker did nothing off the battlefield (123.8), mana for kicked spells paid for a bargained one, and the payment planner never reached the richer of a source's two abilities when that one makes restricted mana (Eldrazi Temple and two lands couldn't cast Thought-Knot Seer).
- **Drain Power and Pygmy Hippo: a player made to activate a mana ability of each land** (2026-12-11, B353): `effect:force-mana-abilities-take-mana` and `-lose-unspent` — the `activate-mana-of-each-land` effect (rule 605.3a), asked as a `choose-modes` of each different mana ability left on the player's lands, land by land, so they choose the order (a filter land paid from a land made first), the colour, and what a cost sacrifices or taps; activated through the dispatcher's own path (`applyActivateAbility`) with no one getting priority until the effect ends, and a cost that asks parks the rest. `lose-unspent-mana` gained `addLostTo` (the mana lost, type by type, to you) and `then` (the amount lost as X, which a delayed trigger keeps).
- **Vedalken Squirrel-Whacker: a die's result exchanged with base power or toughness** (2026-12-11, B352): `replacement:exchange-die-result-with-base-pt` — a static's `exchangesRoll`, one more option on Night Shift's `shiftRoll` question (once a roll for each permanent, only from the battlefield: the die takes the base value, the creature the die's, layer 7b), and the enters-battlefield replacement's `basePtFromRolls` (two rolls of one die, each final before the next, setting base power and toughness as it enters).
- **The Toymaker's Trap: a secret number not chosen before, and an opponent's guess** (2026-12-11, B351): `decision:secret-number-opponent-guesses` — a secret `vote` of numbers with `for.number.fresh` (the numbers chosen for this object, `GameObject.numbersChosen`, offered as `choose-number`'s `except`; none left, no vote) and `guess` (the guesser's `piled-or-guessed` journal entry); the number stepper says "Already chosen" and greys those out. The bots' copies of the state stand a number of their own in for another player's secret one (`withHiddenVotes`): a bot guessing read the real number and never missed.
- **Spawnsire of Ulamog, Starlight Spectacular and Circling Vultures: three majors that needed no design call** (2026-12-11, B350): `effect:cast-from-outside-the-game` (`cast-now`'s `from: "outside-the-game"`, the caster's sideboard; none in Commander, rule 903.5e), `decision:order-creatures-one-at-a-time` (no new decision: a `repeat` of one-creature picks, `{ repeatPass }` the place in line) and `static:discard-self-any-time-instant-speed` (`discardAnyTime`, the `discard-at-will` special action, rule 116.2e, a Discard button on the hand card).
- **Fastbond** (2026-12-04, B349; banned in Commander for power): `static:unlimited-land-plays` (`anyNumberOfLands`) and `condition:not-first-land-played-this-turn` (a `plays-land` trigger's `nthEachTurn: 2, orLater`, now counted from the journal's `land-played` entries).
- **Exchange of Words: exchanging text boxes for a duration** (2026-12-02, B348, `author-top-cards`; the major the user chose): `effect:exchange-text-boxes-while-source` — the `exchange-text-boxes` effect (`objects`, `duration`), a layer-3 `PtModifier.textBox` on each creature with one timestamp (rules 612.5, 701.12h), read through `rulesTextName` (the newest wins over Deadpool's `textFrom`; text changes older than it applied to the text it replaced, 613.7) and `textBoxFrom`; all or nothing (701.12a), nothing if its source left first (611.2b); `textChangedKey` flattens a changed key taken as another's text.
- **Stickers, every kind, and tickets** (2026-12-02, B346, `author-top-cards`; the major the user chose, rule 123): ability, power and toughness and art stickers beside B333's name stickers, the 48 sheets' stickers as data and their ability stickers authored (`cards/sticker-abilities.ts`; a sheet whose two aren't both authored isn't brought: 44 play), tickets (`{TK}`, 107.17) and ticket costs (123.3c), stickers following an object into public zones (123.5), one `put-sticker` decision for every kind drawn as a popup of the player's sheets, the `stickersOn` / `stickerPtTotal` amounts, `stickered` / `hasSticker` filters and sticker trigger events. **37 cards authored** (`engine/data/sweep-3/B346.json`), among them Stiltstrider, Wolf in _____ Clothing, Fight the _____ Fight, Command Performance, Costume Shop and Ambassador Blorpityblorpboop; eight left on small `stickers:*` keys.
- **The small keys and the freed queue, done** (2026-12-02, B345, `author-top-cards overnight`, Opus 5.5 worktree agents five at once; every Commander-legal card was already triaged). **52 cards authored** (`engine/data/sweep-3/B345.json`; the list is in `docs/card-blockers.md`, batch 345): the laned small keys from Primitive Justice (21585) to Bone Shaman (32663) and the 26-card freed queue, 19 of whose cards needed no engine code once re-read. Features: `{ timesKicked: "trigger-spell" }` (Rumbling Aftershocks), state triggers rechecked after any hand change (Veiled Crocodile, 603.8), `ManaProductionRule.insteadOf` with `LandManaChange.keeps` (Quarum Trench Gnomes), `KickerAlsoCost.discardFilter` (Dralnu's Pet), `colorlessDamageSources` read by protection, prevention and a shield's follow-up (Ghostly Flame), `byTargetingRecipient` over `GameState.resolvingTargets` (Silhouette), `GameObject.damageMarkedBy` and `lethalDamageFromOneSource` (Ogre Enforcer, a token stack woken per token), a step reading an illegal player target skipped (Superior Numbers, 608.2b), `hasKeyword` "rampage" and "soulbond" (Rapid Fire, Flowering Lumberknot), `activate`'s `only: "cycling"` (Stabilizer), a spell's defending player (Yare, 508.5a), `{ toughnessOf: "attached" }` (Ironclaw Curse), `change-targets` `how: "change-any"` (Sideswipe, 115.7c), `CantAttack.unlessJoinedBy` with `attackCompanyFor` the one company builder (Scarred Puma), `thisWay.byBlockedBy` (Glyph of Reincarnation), PlayerRef `lastToDamageYou` (Suffocation), `kicker.second` with `multi` (Primitive Justice), granted `cantBeRegenerated` statics (Bone Shaman), `CardFilter.controllerControlsCount` (Sheltering Prayers), `additional-combat.afterFirstCombat` (Swinging Ship), a vote's second permanent filter (Call to the Void), `shuffles-library-by-own-effect` (Widespread Panic), a delayed "whenever" binding `damagedThisTurnBy` a target (Touch of Moonglove), a delayed deadline's payer read live (Quenchable Fire), `couldProduceAnyTypeOf` with `LastKnownInfo.couldProduce` (Mana Web), and `StaticAbility.opponentsMustTarget` with the offers' `mustTargetOneOf`, the client picker and both bots (the Flagbearers, 601.2c; was the engine gap "A targeting restriction can't require a target").
- **Past rank 23,000 to 32,300, a night** (2026-11-28, B344, `author-top-cards overnight` after the Slicer bot fixes, with Opus 5.5 agents in place of Fable ones at the user's word; 29 worktree agents in six lanes, five at once): the laned keys from Phyrexian Splicer (22975) to Hint of Insanity (32273) in rank order, skipping the majors left for the user; 118 keys laned to rank 32,700 first. **108 cards authored** (`engine/data/sweep-3/B344.json`; the list is in `docs/card-blockers.md`, batch 344), about a quarter of them with no engine code. Features, by lane — **costs and mana**: one named player paying any amount of mana, and X of the damage prevented (`damage.prevent`, Power Leak, Errant Minion), a cost's X fixed by the counters on its source (`xIs: { amount }`, Chromatic Armor, Voodoo Doll, Zombie Boa), a mana ability's cost untapping an opponent's land for a mana it could produce (Benthic Explorers), "unless an opponent pays" (Scarwood Bandits), a spell's X defined by a count of an opponent's choosing as it's cast (Spoils of War), graveyard cards put on the library's bottom as a price (Gurzigost, Battlefield Scrounger), paying the enchanted creature's mana cost by its controller alone (`{ controllerOf: "attached" }`, Merseine), discarding the last card drawn this turn as a cost (`CardFilter.lastDrawnThisTurn`, Jandor's Ring), an activated ability's X defined by its target's mana value (`xIs: { manaValueOfTarget, times }`, Reflecting Mirror), paying {0} rather than an echo cost (`unless`'s `echoCost`, `StaticAbility.echoCostMayBeZero`: Thick-Skinned Goblin), `CardFilter.phyrexianManaInCost` (Rage Extractor), the permanents tapped this turn to pay for a source's abilities (`permanent-tapped`'s `forCostOf`, Vodalian War Machine); **triggers and the journal**: embalm and eternalize as kinds of ability for a trigger and a filter (Vizier of the Anointed), the journal word for combat damage dealt to a creature this turn (Thirsting Axe), an effect that lasts until a player casts a spell of a kind (Soul Sculptor), a died card read as it last was on the battlefield (Krovikan Vampire), `sacrifice.whileCasting: "emerge"` (Foul Emissary), `blocks.atLeast` (Lairwatch Giant), what a permanent has dealt damage to this game (`damagedThisGameBySource`, The Fallen), the journal's `countersPutBy` (Cyclopean Tomb), `BEFORE_BLOCKERS_ANY_TURN` (Acidic Dagger), `LastKnownInfo.controlSinceSeq` (Mad Dog, Erg Raiders), `CardFilter.wasSacrificed` with every sacrifice through `Game.moveSacrificed` (Urza's Miter), the static condition `all-share-a-color` (Common Cause), `CardFilter.dealtDamageToSourceThisTurn` (Giant Albatross, Brine Hag), the journal word `"blocked-attackers"` (Wiitigo), `DelayedTrigger.attachedHost` (Infinite Authority), `discard-card`'s `target` as any object reference (Talara's Bane); **casting and zones**: a same-name search over a set's members (Clarion Ultimatum, Dichotomancy), a reveal that stops at a match or X cards (Thought Dissector), one of the top N cards of a graveyard, an opponent choosing (Phyrexian Grimoire), the countered spell's controller putting a card from hand onto the battlefield (Fold into Aether), the `castUsing` filter (Virtual Assistant), a graveyard alternative cost that enters with counters (Worldheart Phoenix), a chosen hand card put Nth from the top of its owner's library (Lost Hours), discarding by the names in a hand (Minamo's Meddling, Hint of Insanity); **replacements and copies**: a copy of the card a step just moved (Shapeshifter's Marrow), base power and toughness counted from the defending player's side (Gaea's Liege), a characteristic-defining ability that is one count minus another (Roiling Horror), a learn replaced whole from the graveyard (Retriever Phoenix), a target spell's damage prevention following it onto the battlefield (Shieldmage Elder), preventing each 1 damage for a counter removed (Rock Hydra), "enters or is turned face up, it becomes your choice of" (Aquamorph Entity), the `enter` prohibition read as the permanent would enter (`asEntering`, Worms of the Earth), a card returned to hand instead of dying and barred from play until its owner's next turn (Firestorm Phoenix), losing protection from one colour (`loseKeywords: ["protection-from-<colour>"]`, Cephalid Snitch), a resolved "the next time it would be destroyed, instead" (Pyramids), `StaticAbility.maySkipStep` (Fasting), `damagedThisTurnBy.source: { target }` with `sinceResolution` and `StaticAbility.cantBeRegenerated` (Runesword), a sacrifice as it enters that sets its power and toughness (`CardDefinition.sacrificeOnEnter`, the count `"sacrificed-as-entered"`, `setsPt: "total"`: Wood Elemental, Dracoplasm); **combat and targeting**: an intervening "if" over the creatures blocking the trigger's object (Wall of Caltrops), "this turn and next turn" with "can't be the target of spells or activated abilities" (Peace Talks), a target blocked by an earlier target this turn (Glyph of Delusion), a filter compared against the matched object's own counters (Corrosion), a block requirement that still names an attacker whose target went illegal (Hunt Down, Feral Contest), sharing a color with the top card of your library (Crown of Convergence), `CardFilter.sameColorsAs` (Dead Ringers), combat damage divided among the defending player and their creatures (`divideCombatDamageAmongDefender`, the `assign-combat-damage` questions `mayDivide` and `dividing`, the client's bars: Butcher Orgg), `CardFilter.nameOriginallyPrintedIn` over a generated first-printing table (`npm run gen:original-sets -w engine`: Apocalypse Chime, City in a Bottle, Golgothian Sylex), `CantBeBlocked.ifDefender` (Tanglewalker), `CardFilter.protectionFromColor` (Escaped Shapeshifter), `hasKeyword: "cumulative-upkeep"` read from the abilities a permanent has now (Balduvian Shaman), a named player playing with their hand revealed while the source remains (`player-effect.handRevealed` as a `PlayerRef`, Stromgald Spy), `player-effect.targetsDespiteShroud` (Autumn Willow); **decisions** (no new kind of decision all night): a keyword chosen as an activation cost (Phyrexian Splicer), `for-each-voted`'s `eachVote` (Eye of Doom), a card chosen from each hand and revealed together, hidden from the other seats until then (Stronghold Gambit), an opponent's mode whose targets the caster chooses (Fatal Lore), two basic land types chosen as it enters (Illusionary Terrain), you and an opponent each naming a card (`CardNameOnEnter.alsoAnOpponent`, Null Chamber), a ward with costs to choose between (`WardCost.or`, `ModeOption.cost`: Titania, Rugged Rumbler). Fixed on the way: `RandomController` and v2's ability candidates dropped an offer's `manaColors` (the situation fuzzer, on Benthic Explorers); Stronghold Gambit's pick reached the other seats in the `cards-chosen-from-zone` event (`view.ts`'s `hiddenHandPicksLeftOut`, which covers Master of Predicaments too); Dead Ringers destroyed one creature when the other target had gone illegal (608.2b); Runesword's "can't be regenerated" read damage dealt before the ability resolved, where the card says "deals"; `destroyAllByEffect` matched its filter with no source, so a destroy-all that named its source failed closed (Vodalian War Machine). The C: drive filled at 05:40 with 34 agent worktrees on it and failed one verify on `ENOSPC`; 26 finished worktrees were removed and the verify re-run. Held for the user: **Guardian Angel**, built and tested on its agent's branch (`1c761cbb4`, saved as a patch in `engine/.cache/held/`) but kept off `main`, since its "pay {1} any time you could cast an instant" is a new special action with its own button (rule 116.2c). Blocked: Drought (a sacrifice inside a mana payment). Not reached in the last round: Grim Reminder and Quarum Trench Gnomes (each one's plan is in its lane's notes). Pushed as each verify passed, at 23, 44, 59, 69, 88, 96, 98 and 108 cards (`8bdf4672e..HEAD`).
- **Past rank 21,700 to 29,600, a night** (2026-11-26/27, B343, `author-top-cards overnight 11 pm`, run on to 9 am or 97% of the weekly plan at the user's word; 43 worktree agents in five lanes, five at once): the laned keys from Spy Kit (21761) to Recursive Recruitment (27343) in rank order, skipping the majors left for the user; 144 more keys laned. **201 cards authored** (`engine/data/sweep-3/B343.json`; the list is in `docs/card-blockers.md`, batch 343). Features, by lane — **costs and mana**: `destroy`'s `atRelease` (Cleansing), `additionalCost.chooseCreatureType` kept on the permanent (Caller of the Hunt), `add-mana` of a milled card's coloured symbols with `{ paid: "milled" }` (Charmed Pendant), `"face-down-spell"`, `"morph-cost"` and `"manifested-face-up"` spend purposes (Tin Street Gossip, Qarsi Deceiver), `activated-this-turn` on a mana ability (Initiates of the Ebon Hand, Farrelite Priest), `exileFromGraveyard.includingSource` (Salvage Titan), `costModification.amountsReadByCaster` (Hum of the Radix), a mana branch in `AbilityCost.options` (Tidal Control), every matching land-mana rule merged for the tapper (Naked Singularity), `{ opponentsBeingAttacked }` (Astral Confrontation), `grantsToSpells.anyAmountOfMana` (Chorus of the Conclave), `xIs: { cardsInHandOf: "an-opponent" }` (Bargaining Table), `buybackCostReduction` (Memory Crystal), `targetCostReduction` by +1/+1 counters (Warrior's Blades), `SearchTogether.singleGraveyard` (Jötun Grunt), multi-colour `xSpendOnly` with `{ manaSpentOnX }` and distinct colours (Soul Burn, Emblazoned Golem), `exileFromGraveyard.fromTop` on an alternative cost (Spinning Darkness), the exile of a set of several (Sword of the Ages), `for-each-unless` `of: { thisWay }` (Stench of Evil), `alternativeCost.spendOnlyManaFrom` (Security Rhox), `cumulative-upkeep-paid.manaSpent` (Balduvian Fallen), `spendManaAs.oneSpell` (North Star), `ManaProductionRule.bySpellsAndAbilities` (False Dawn); **triggers and the journal**: `tap-all.swap` (Breaking Wave), teamwork's tapped-for event (Agent Maria Hill), `amount-parity` (Chaos Moon), exploit's source on a sacrifice (Silumgar Scavenger), `until: "while-source-tapped"` (Giant Oyster), `sharesManaValueWith` (Thought Prison), `{ paid: "unattached-from" }` (Shuriken), `enters-battlefield.putBy` (Nature's Wrath and the Chants), `castNthThisTurn` (Codespell Cleric, Second Guess), `solves-case` (Case File Auditor), `becomes-target.abilityKeyword` (Mirror-Shield Hoplite), `maxHandSizeAdjust` (Inspired Idea), the journal words `dealt-damage`, `blockers` and `damaged-by` with the window `since-your-last-upkeep` (Case of the Burning Masks, Shape of the Wiitigo, Inferno Trap), `activates-ability.objectIsSource` (Haunting Wind), `sameNameAsSpellCastThisTurn` (Twinning Glass), `becomes-target.abilitySource` (Skophos Maze-Warden), `notesTarget` with `"noted-target-player"` (Laquatus's Champion, Soul Scourge), `damageDealtThisTurn.to` (Whipkeeper), `blockingRelation` read off last-known information (Baneclaw Marauder); **casting and zones**: `spell-would-destroy` (Equinox), `{ paid: "put-from-exile" }` (Jester's Scepter), `each-player-may.whoIf` (Natural Balance), keep N of a hand and shuffle the rest (Worldpurge), `whileOnTop` (Temporal Aperture), `topOfGraveyard` (Bösium Strip), `ActivatedAbility.zone` as a list (Mister Immortal), `enchantableBy`, `fromGraveyard` and `notAura` (Takklemaggot, Traveling Plague), `flicker.returnAt` on a watch with `keepCounters` (Tawnos's Coffin), `choose-random-card` revealing several (Nebuchadnezzar), `aboveSourceInGraveyard: "directly"` (Death Spark, Krovikan Horror), `asThoughYours` graveyard casts (Shaman's Trance), `discard-chosen` `"stay"` (Shimian Specter, Lobotomy), revealed cards put onto the battlefield (Game Preserve), `exiledByPlayer` on a hand exile (Struggle for Sanity); **replacements, copies and characteristics**: `addsAllNames` (Spy Kit), `removeCounter.granter` (Hankyu), `sharesKeywords from: { exile }` (Rayami), `choose-opponent.leastLife` (Loxodon Peacekeeper), damage reflection (Eye for an Eye, Harsh Judgment, Shield Dancer), `counterCap` and `startedTurnUntapped` (Rasputin Dreamweaver, Clockwork Steed, Clockwork Swarm), dynamic face-up counters (Crowd-Control Warden), a token of the chosen colour and type (Riptide Replicator, Volrath's Laboratory), `become.loseStatics` (Glittering Lynx, Glittering Lion), `sharesColorWithRecipient` (Well-Laid Plans), `grantPtPerCount.round` (Aspect of Wolf), `backup(n, { static })` (Streetwise Negotiator, Chomping Kavu), a `gain-control` prohibition and `keepsAttached` (Guardian Beast), `CountSpec.colorsAmong` (Squawkroaster), `would-untap-in-untap-step` (Bewitching Leechcraft, Freyalise's Winds), an `EffectAmount` chosen-source shield (Shining Shoal), `grant-triggered.unlessHas` (Musician); **combat and targeting**: `blockingAlone` and lone-combat last-known information (Thijarian Witness), `asChosen` cast-only target filters (Dream Leash), `player-dealt-damage-by-source` with `ever` (Diseased Vermin, Wicked Akuba), `swap-blocks` (Sorrow's Path, General Jarkeld), `ProtectionQualities.colorsOf` (Samite Elder, Opal Titan), `MustBlock.each` (Blaze of Glory), `anotherAttacksDifferentPlayer` (Canal Courier), noncombat damage records (Grisly Sigil), `thenMustBlock` (Balduvian Warlord), `targetedByAbility` (Goblin Artisans), `player-with-turn-stat` targets (Rix Maadi Guildmage), `blocksAsThoughReach` (Dragon Hunter), the greater-power companion (Okk, with client messages and two manual checks), granted combat taxes (Whipgrass Entangler), block-trigger filters against the trigger object (No Quarter). Fixes: `countOf` inside a P/T-defining count given its source; Journey to Eternity, Radiant Grace and Skin Invasion no longer return from exile (`fromGraveyard`); an effect-made block no longer re-announces `attacker-blocked` (509.3c); `controlledByDefendingPlayer` covers every opponent through combat (506.2, 802.2); the graveyard land-play loop now offers another player's graveyard's lands when a permission covers them. Then the lead's own past the lanes, once the plan reached 97%: `dealtDamageThisTurn.to: "opponent"` (Dunerider Outlaw, Whirling Dervish), `return-to-hand-all.alsoGraveyards` (Soulquake), a random discard among a filter's cards (Rag Man), `activates-ability.boast` (Frenzied Raider), `phasing-swap` (Time and Tide), `blockAdditionalPer` (Kemba's Legion), `damage-divided-evenly.among` (Dwarven Catapult), `asEnters.discardHand` (Heightened Awareness); no engine code for Even the Odds, Giant Turtle, Swordsworn Cavalier, Justice, Aboroth and Mourner's Shield. Many more needed no engine code (the list in `docs/card-blockers.md`).
- **Past rank 20,200 to 22,648, an afternoon** (2026-11-26, B342, `author-top-cards overnight`, wrapped up at the user's word; 13 worktree agents in five lanes, five at once): the triaged keys from Sabertooth Cobra (20245) to Mob Mentality (22648) in rank order, skipping the majors left for the user. **68 cards authored** (`engine/data/sweep-3/B342.json`; the list is in `docs/card-blockers.md`, batch 342). Features: `delayed-trigger.unlessPaid` paid at priority (`pay-delayed-deadline`, a player-row button; the bots pay at the last window), `add-mana` of `manaCostOf`, `PlayerEffect.tapsLandsYouDontControl`, `sharesKeywords from: "delved"` (kept as exiled), `combatDamageAsPositivePower`, `change-targets.newTargetIs`, `CardFilter.attackingAlone`, `for-each-counter-kind`, chosen-source prevention `to: "attached"`, `grantPtPerCount.players`, `revealsFirstDrawEachTurn: "each-turn"`, `activates-ability.ownAbility` and `withoutTapCost`, `{ basicLandTypes }` of any player, `CopyAimChoice.of: "you"`, `ActivatedAbility.zone: "stack"` (and a stack click in the client), `StaticAbility.onStack` and `prevent-damage.from`, a phase-in prohibition over a set, damage that can't be prevented or redirected, `OthersEnterReplacement.thenPutter`, `DamagePrevention.perSourceTo`, `be-targeted aimingOnly`, `CardFilter.enchantAbility`, a divided total read with the kick, `attack-with.allOf`, `targetedBySpellsCost.whileOnStack`, `AbilityCost.options`, `exileFromGraveyard.payItsManaCost`, `{ countInExile }`, regenerate's `ifRegenerates` reflexive trigger, `reduce-speed`. Fixes: a bestowed cast under an Aura flash permission, collect evidence's `then` refs, Rebound's single target, `attackingAlone` for Dream Prowler and Yuan-Ti Malison, a text change over `aimingOnly`.
- **The playtest cards that needed no engine work: 204 of 759** (2026-11-23, B341, 11 `card-author` agents, five at once): the Oracle snapshot takes Scryfall's playtest cards (145 Unknown Event, 31 CMB2, 27 MB2, a promo authored) as `commander: "not_legal"`, `playtest: true`; the pool lists them in `PLAYTEST_CARDS` and keeps them for casual play the way it keeps banned cards: the deck builder, the library and a Commander-legal-only room say "playtest card, not legal in Commander". Record `engine/data/playtest/B341.json`; the 555 blocked are a BACKLOG line.
- **Space Beleren: space sculptor's sectors** (2026-11-22, B340, `author-flagged`, the last flag): `mechanic:sectors` (rule 702.158). A sector is a designation, `GameObject.sector` (alpha, beta, gamma: not copiable, ended by a zone change, in the token fold key and the last-known snapshot), assigned as a state-based action (704.5u, `Game.checkSectors`, after the check's moves): first the players who control no permanent with space sculptor, then the others, each in APNAP order, one creature a question on the short-menu decision (`choose-creature-type` with `sector`; a token stack also offers "all" of it, or splits one token off), and every designation ends once no player controls such a permanent and no ability of one waits on the stack (so the -5 from exactly five loyalty still finds its sector). `CardFilter.sector` (a sector or `"any"`, 702.158d), `CantBeBlocked.outsideSector` for the +1 (a `restrict` over `{ sector: "any" }`, so a creature given a sector later in the turn is bound too), the `"space-sculptor"` keyword, the view's `sector`, v1 spreading its creatures over the sectors. Client: an α/β/γ chip in each sector's colour, sector buttons, the log's "goes into the beta sector" and the +1's own line. `space-sculptor.test.ts`; three manual checks.
- **Past rank 18,500 to 21,695, a morning** (2026-11-22, B338, `author-top-cards overnight`, no new agents after the user's word; 18 worktree agents in all six lanes of `engine/data/lanes.json`, five at once): the triaged keys from Mana Maze (18541) to Shrouded Lore (21695) in rank order, skipping five majors left for the user. **59 cards authored** (`engine/data/sweep-3/B338.json`), among them Celestial Judgment, Magus of the Balance, Bomb Squad, Mana Maze, Lich, Storm Herald, Divine Deflection, Harm's Way, Bend or Break, Phyrexian Portal, Psychic Rebuttal, Guild Feud, Torchling, Season of the Witch, Aetherplasm, Disciple of Caelus Nin and Shrouded Lore. Features: choose-for-each-slot `powers` and `rest: "destroy"`, exalted counters (122.1b), `sharesColorWithLastSpellCast`, `colorCount` compares, `transformed` (701.27g), per-permanent state triggers, a `counters-removed` journal kind, `orEntersTransformed`, collect evidence `exiling`, move X counters, protection from its own colours, change-targets `to: "attached"` and `sameNewTarget` (115.7a), a `could-attack` journal kind (508.1a), piles chosen by an opponent and face down, prevention shields shared among one event's hits (615.7), `exileIfItWouldLeave`, as-enters lose life, copy a countered spell as it last was (707.10), aura swap (702.65), return exiled with a counter kind, `byEffectOf: "opponent"`, `cumulative-upkeep-paid`, counts as the source left, a venture limit, `kicked` as a plain kicker, warped cards as a behold choice (702.185b), a reflexive trigger's chosen player, `controllerControls`, a may in a prevention follow-up, keep N the rest phase out, `thisWayScope`.

- **Defensive Formation** (2026-11-21, at the user's word): the defending player assigns the combat damage of creatures attacking them — `StaticAbility.assignsAttackersCombatDamage` over banding's `damageAssigner`, the "as though it weren't blocked" choice theirs too (the ruling); `static:defending-player-assigns-combat-damage` built.
- **Past rank 16,900 to 20,627, an afternoon** (2026-11-21, B337, `author-top-cards overnight`, wrapped up at the user's word; 13 worktree agents in five of the six lanes of `engine/data/lanes.json`, five at once): the triaged keys from Debt of Loyalty (16985) to Next of Kin (20627) in rank order, skipping those waiting on the user and the combat-targeting lane's. **54 cards authored** (`engine/data/sweep-3/B337.json`), about half on keys that needed no engine code. Features: `regenerate.ifRegenerates` riders offered as their own 616.1 options (Debt of Loyalty); `keyword-counters` `"every-kind"` (Exotic Pets); `prevent-damage-from-chosen-source` `allBut`/`combatOnly` (Forcefield); `tap.atRelease`, held taps as one tapping (Nihiloor); `game-is-a-draw` and `win-game.who: { greatest }` with `ifTied` (Divine Intervention, Celestial Convergence); `counter-removed.by` so `counters-removed.byYou` reads permanents; `vote-won.orTied` (Council Guardian); the `noncombat-damaged` journal word (Command the Stage); `DistinctOf "controller"` (Sudden Salvation); `modal.exactlyIf` (Prophetic Titan); `liveManaAmount` with a trigger object, per-unit picks of `produced` and `AbilityCost.revealHand` (Sasaya); `spendManaAs.othersOnlyAsColorless` (Celestial Dawn); `enteredPaid` (Adipose Offspring); `flashback.also`/`minX` (Light Up the Night); `hasActivatedAbility.atLeast` (Tazri); a permission's sacrifice beside a spell's own (Maestros Ascendancy); `notesExiledManaValues` (Bell Borca); `SearchTogether.oneEachColorAmong` (Sanar); `helpers.fateseal` (Mesmeric Sliver, Spin into Myth); `look-and-choose.atRandom` (Getaway Barrel) and `zone: "hand-and-command"` (Next of Kin); `exile-from-library faceDown: "linked-controller"` (Colfenor's Plans); `chooseOnEnterBy: "each-player"` and `controllerChoseOnEnter` (Archangel of Strife); `note.copyOf` (Paleontologist's Pick-Axe); `become-unprepared` (Biblioplex Tomekeeper, Infinite Coursework); `choose-permanents.payEach` (Dream Tides, Mudslide, Thelon's Curse, Magnetic Mountain); the drawer's own draw replacement ordered against Notion Thief (Living Conundrum); `discard-chosen.alsoFrom` a target permanent (Cloak and Dagger); `grantPtPerCount.ofAffected: "bushido"`, bushido stamped `keywordOf` (Takeno). Bugs fixed, each with a test: off-battlefield colours from `outsideBattlefield` statics (Mycosynth Lattice, Painter's Servant); an `also.do` cost judged before the announced X; cycling not counted as an activated ability; Kess reaching no Adventure half; a declined dredge's draw (and a replacement-order answer's) run behind the queue and replaced again by Chains of Mephistopheles (614.11a, 614.5). Left for the user: Stone Calendar (major).
- **Past rank 12,000 to 19,997, by day** (2026-11-20, B336, `author-top-cards overnight 3pm`; 21 worktree agents in five of the six lanes of `engine/data/lanes.json`, five at once, 10:15-15:00): the triaged keys from Zur's Weirding (12293) to Grim Contest (19997) in rank order, skipping those waiting on the user. **80 cards authored** (`engine/data/sweep-3/B336.json`). Features: a draw replaced by a reveal with a draw or payment inside it (Zur's Weirding, Breathstealer's Crypt, Enduring Renewal; a `choose-modes` asked inside a replacement keeps it applying, 614.5); `freeCastIf.flash` (Qasali Ambusher); `grantPtPerCount.dungeonsCompleted` (Ellywick Tumblestrum); intervening-ifs over a trigger's batch with bound compares (Squall); `colorsAmong.andSpellsCastThisTurn` (First Family); `PlayTerms.byWaterbending` (Hama); `DefenderLife "more-than-you"`, `attackingPlayerRef`, `attackingSameAsSource` (Namor, Kitesail Skirmisher); `StaticAbility.exceptManaAbilities` (Blood Sun); a card's own die-exile replacement keeps its counters and can be granted (Darigaaz Reincarnated, Can't Stay Away); a resolved enter replacement with counters for the next entry (Storyweave); look-and-choose `withCounters` into exile and face-down casts from it (The Dragon-Kami Reborn); `flicker.tapped` as a filter (Silver Surfer); `return-to-hand-during-next-untap` (Undiscovered Paradise); `castThisTurn.cardTypes` (April O'Neil); `deals-damage.batched` and `.orBattle` (Briarbridge Patrol, Bloodfeather Phoenix); journal kinds `countered` and `spell-cast`, word `cycled` (Summoning Trap, Arboria, Spellpyre Phoenix); `playersBeingAttacked` and the `attacking-opponents` condition (Nemesis Phoenix, Pack Attack); `controlledBy: "chooser-opponent"` (Necrotic Plague); `escape.also` (Lunar Hatchling); `oneCreatureType` target groups (Aphetto Dredging, Selective Snare); `SelfCostReduction.increaseGeneric` (Hurkyl's Final Meditation); `alternativeCostForSpells.manaIsManaValue` (Kentaro); `discard.sameName` with its client pick (Sphinx of the Chimes); evidence priced by the targets (Urgent Necropsy); `ObjectSetRef { onBattlefield }` (Tears of Rage); `SearchTogether { oneEachSameNameAs }` (Doubling Chant, partly); `CopyExceptions.keepOwnColors` (Vesuvan Doppelganger); `would-add-counter` `modify.set` (Melira); enters-attached triggers (Infinite Reflection); `LifeGainReplacement.byOwnSpellOrAbility` (Rain of Gore); `shuffleInstead` (Don't Blink); `AsEntersAction.reveal` and `counters.ifDone` (Dragon's Disciple, Arsenal Thresher); `exchange-stat` (Serene Master); `"attached-as-triggered"` (Dead-Iron Sledge); `fight.byToughness` (Grim Contest); `turn-history.of` (Tunnel Ignus); self leaves-graveyard triggers (Golgari Brownscale); `delayed-trigger.aboutPerCount` (Bounty of the Hunt, Shambling Swarm); a cost-exiled card linked to the permanent (Fear of Abduction, 607.2q); one-each permanent costs (Fugitive of the Judoon); `exhaustReactivation` (Elvish Refueler); `maxHandSize.set` as a count (Midnight Oil); `lingersAfterLeaving`, timed statics read in every layer (Titania's Song); `would-draw` `byCyclingOf` (Unpredictable Cyclone). Bugs fixed, each with a test: Zur's Weirding's draw looped; a first-time cast trigger on a chosen name never fired; an intervening-if during a simultaneous entry missed the batch; a face-down exiled card offered its exile abilities (406.3a); a card from another's graveyard entered under the chooser, not its owner; collect evidence 0 refused no cards; Doubling Chant searched when declined.
- **Past rank 13,500 to 17,788, overnight** (2026-11-18, B335, `author-top-cards overnight 11am`; 34 worktree agents in the six lanes of `engine/data/lanes.json`, 23:55-10:00, the number at once varied by phase for the user's question whether six cost more than they gain: six, then four, two and five): every triaged card from Zevlor, Elturel Exile (13560) on in rank order to Hedonist's Trove (17788), but those waiting on the user, each with the small key it waited on. **171 cards authored** (178 definitions; `engine/data/sweep-3/B335.json` lists them with their tests), among them Zevlor and Exterminator Magmarch, Wan Shi Tong, All-Knowing, Kraven the Hunter, Noctis, Heir Apparent, Aeon Engine (the game's turn order reversed, with `GameState.seating` kept for left and right), Invasion Plans (the attacking player answers each defender's blocks), Mystic Barrier, Monitor Monitor and Bamboozling Beeble, Ertai's Meddling, Murktide Regent, The Book of Vile Darkness, Gather Specimens, Hallowed Moonlight, Order of Succession, Battletide Alchemist and Blood of the Martyr, Psychic Battle, Collision of Realms and five freed reveal cards (Prophecy, Riddle of Lightning, Judge Unworthy, Planeswalker's Scorn and Favor). About a third of the keys needed no engine code; the rest are general features, each with its own test file — among them the `cards-put-into-library` event and its look-back trigger, `exchange-zones`, `copy-spell.retargetToChosen`, `flicker.attacking`, a day/night as-transforms choice, dice rerolls and ignored dice, `separate-into-piles`' `pileCount`/`atRandom`, `look-and-choose`'s `eachChooses` and `restDestination`, the `would-pay-life` replacement, `copyOfChosen` Auras, the `gift-given`, `mentored`, `creatures-block`, `shuffles-library` and `targets-chosen` events, the journal's `destroyed` and `left-graveyard` words, hexproof-from counters, `must-attack.atLeastOne`, `must-be-blocked.byAtLeast`, `cant-be-blocked.unlessAttacking`, `CardFilter.couldEnchant`, an exile cost of several, `put-on-stack-as-spell`, `OthersEnterReplacement.underYou` and a "you may prevent or redirect" damage question. Bugs fixed on the way, each with a test: Force Bubble, Phytohydra and Lichenthrope let unpreventable damage through; entering-counter aggregates had no source; sacrificed tokens were offered to graveyard-exile costs; a reveal could hang on a token left in a library; `hasKeyword: "flashback"` matched jump-start; the card-type filter read printed types on the battlefield; state-based actions ran before an "as this becomes attached" choice; a mill could take a put-back card twice; a declined commander went to the library's bottom on a shuffle; a delayed watch lingered after what it watched left. Left: Drain Power (a forced mana-ability decision, a major for the user) and three re-keyed cards (`B335.json`); the experiment's numbers are in `docs/card-blockers.md`, batch 335.
- **Past rank 10,000 to 14,017, overnight** (2026-11-17, B334, `author-top-cards overnight`; 38 worktree agents in the six lanes of `engine/data/lanes.json`, four at once, 00:30-10:25): every triaged card from Leori, Sparktouched Hunter (11022) to Arcee (13755) but the ones waiting on the user, then a last round of six to Fires of Mount Doom (14017), each with the small key it waited on, and the other cards sharing a key. **162 authored** (`engine/data/sweep-3/B334.json` lists them with their tests), among them both cards flagged Build ASAP (Baron Helmut Zemo, Jocasta, Automaton Avenger), Explosion of Riches (the starter precons' last stand-in), Leori, Sengir, the Dark Baron, Will and Rowan Kenrith, Kaya, Spirits' Justice, Chandra, Pyromaster, Oko, the Ringleader, Dream Halls, Brago's Representative, Gandalf, Westward Voyager, Witch-king, Sky Scourge and Herald of Leshrac. About half the keys needed no engine code (the triage records predated the vocabulary that runs them); the rest are general features, each with its own test file — among them `look-and-choose` `thenAlways`, a held phase-out, `bottom-of-library`, the turn-start snapshot `JournalTurn.began`, `readyToBlock`, `blitz.also`/`fromGraveyard`, `cumulativeUpkeep` choices and the `cumulative-upkeep-unpaid` event, `ActivatedAbility.onlyBy`, `alternativeCostForSpells.discard`/`collectEvidence`, `become.sharesKeywords`, `PlayerDuration.whileTapped`, `search-library` split lists, `separate-into-piles` over exiled cards, graveyard-card votes, `redistribute-life-totals`, `exile-top-contest`, `ActivatedAbility.namesPlayer`, `countMatchingTargets`, `return-to-hand-all` from exile, `deals-damage-batch.orPlaneswalker`, the `phase-in` effect and the `planeswalker-attacked` trigger. Bugs fixed on the way, each with a test: a partial prevention shield used up when it prevented nothing (609.7b); a prevention follow-up owed once for a whole combat (Comeuppance hit only the first attacker); emblem abilities never triggering on activations (114.4); a mandatory draw replacement replacing only the first draw from an empty library (614.11); scoped life changes reaching nobody for every resolution-only scope but chosen players; a cast check re-asked for its pricing dropping its targets; permission filters judging a bestow card only as a creature (702.103d); the madness and miracle offers' X read from the printed cost; Casey Jones's power doubling (701.10c); Odric sharing no skulk or hexproof-from; Vial Smasher offering its planeswalker mode with none to hit; life paid as "any amount" never announced as paid; a distinct-name search's min deadlocking Burning-Rune Demon; a "share a card type" pick completed one card short (Eye of Ojer Taq's craft). A verify every few picks (23, one of them full), Playwright after every client change (only load flakes, each passing alone). What the agents reported and didn't fix is under "B334's small gaps" in `docs/engine-gaps.md` and "B334's prompt and log wording" in `docs/client-gaps.md`.

- **The rank goal reached, and past it to rank 11328** (2026-11-16, B333, `author-top-cards`; the lead and fourteen worktree agents): the untriaged queue was empty, so the batch took the best-ranked missing cards in order. **All ten of the rank goal's last cards, nine majors the user approved:** Nicol Bolas, Dragon-God and Lich's Mastery (`exile-from-zones`, one choice across a player's own zones, hand picks hidden; Descent into Madness), New Blood and Artificial Evolution (creature-type text changes, rule 612.2), _____ Goblin (name stickers: Unfinity's 48 sheets, the `put-name-sticker` decision, rule 123), Karn Liberated (restarting the game, rule 727, server and client included), Soulfire Eruption and Kaboom! (targets handled in turn order, rule 608.2f), Spectral Searchlight (another player's colour inside a mana ability), Pulmonic Sliver (an optional "put it on top of its library instead", asked as the move happens), Night Shift of the Living Dead and Xenosquirrels (a die shifted after the roll, rule 706.2a), Zilortha (lethal damage by power through one helper, rule 704.5g) — so `cards:goal` lists nothing to rank 10,000. **Then ranks 10460-11328 with the small key each waited on** (fourteen groups): The Fourth Doctor (the player picks which permission a play is under, any zone), Rowan's and Elspeth's Talent, Signal the Clans, Duelist of the Mind, Bring the Ending and Anoint with Affliction, Mavinda, Hostile Hostel, Dragon Cultist and Chandra, Fire of Kaladesh, Boltbender, Axebane Ferox, Island Sanctuary, Shield Broker and Rootwater Matriarch, Oskar, Impulsive Maneuvers, Kusari-Gama, Indomitable Creativity, Strict Proctor, Tolsimir, Accursed Witch, Reservoir Kraken, Channel and Yavimaya Bloomsage (a player's own mana ability), Trial of a Time Lord, River Song, Oathkeeper, Reap, Leyline of Combustion, Hogaak, Valiant Changeling, Pestilence Rats, Perennation, Paranormal Analyst, Wonderscape Sage, Triskaidekaphobia, Eye of Duskmantle, Grip of Chaos, Donna Noble, Alrund, Cass, Arcade Gannon, Draugr Necromancer, Leonardo da Vinci, Kasmina, Prowl and Voltaic Visionary, Cursed Wombat, Arni Metalbrow, The Serpent Society, Obsidian Charmaw and Break the Ice, The Beast, Deathless Prince, Anya, Chains of Mephistopheles (a draw a replacement makes is a new draw, rule 616.2), Apple of Eden, Dark Impostor, Radiant Performer and Radiate, New Way Forward, Sheltering Ancient, Tomik, Agrus Kos; Preacher and Wish from the freed queue. 89 card files. **Fixed on the way:** "for as long as ~ remains tapped / you control ~" checked continually from activation (611.2b — Old Man of the Sea, Rubinia, Willow Satyr, Seasinger, Entrancing Lyre), a deathtouch trampler owing nothing to a blocker already lethally damaged (702.19b), convoke paying hybrid symbols, Aboleth Spawn copying each Panharmonicon-doubled trigger, River Song's scry naming "that player", a discard trigger following "it" only in the zone the discard put it (400.7). Design records: `exile-from-zones`, `text-change-creature-types`, `stickers`, `restart-the-game`, `for-each-target-turn-order`, `mana-ability-other-player-choice`, `optional-graveyard-replacement`, `die-roll-shifts`, `lethal-damage-by-power`.
- **Star Trek, completing the set, second run** (2026-11-14/15, B332, `author-by-set TRK,TRC`): the 19 left, 18 authored — The City on the Edge of Forever, Dr. Beverly Crusher, Brad Boimler, Lwaxana Troi, Dominion Saboteur, Scotty, Marooned, T'Pring, The Best of Both Worlds, U.S.S. Farragut, Chief Montgomery Scott, Cmdr. Troi, Ensign Pavel Chekov, Gift of Perfection, Dr. McCoy, Q, The Holodeck, Võx. Features: the `you-gain-life` doubling cause, resolved `would-add-counter` replacements, granted `doubleTriggersOf`, `copyOnEnter.copiedCounters`, granted beam me up (`grantsToGraveyard.flashback` keyword and return, the `your-main-phase` condition) and the `be-beamed-up` prohibition, permanents put on a library's bottom "this way", look-and-choose's `withCounters` list, `copy-all` of another player's spell, the `revealed-this-way` zone, the `would-be-destroyed` replacement, exile-zone activated abilities granted to exiled cards, `PlayFrom` `"outside"`, and the `undaunted` spell grant. TRC whole; TRK 293 of 294 (All Good Things... waits on rulings).
- **Star Trek, completing the set, first run** (2026-11-14, B331, `author-by-set TRK,TRC`): the Oracle snapshot refreshed after the release (Hit It! and Werewolf Pack Leader re-read); 16 of the 35 cards left authored — Borg Cube, Starfleet Academy, Kira Nerys, Firebrand, Guinan, Ancient Advisor, Jean-Luc Picard, Luminary, Captain Benjamin Sisko, The Caretaker, H.M.S. Bounty, Sulu, Sarek, Rules of Acquisition, Nog, Kai Winn, La Forge, The Guardian of Forever, Romulan Bird-of-Prey — with seven features: others-enter-battlefield `attacking`, the `dilemmas-faced` turn stat, the `extra-turn-began` journal kind (and `this-game` read from the whole game's counts), `crewsAs` `times`/`stations`, the `players-who-lost-control-this-way` scope, granted extra land drops, `activates-ability`'s `sourceAnyZone`.
- **Batches 328 and 329** (2026-11-14/15, `author-top-cards` overnight): EDHREC ranks 18569–30935, 72 authored; the Unfinity sticker cards (41) recorded major; `docs/card-blockers.md` has the rest.
- **Batch 327 and Attractions** (2026-11-14, `author-top-cards`): EDHREC ranks 15527–18514, 77 cards authored. Three features: **Attractions** (a major, approved by the user: `DeckList.attractions`, the Attraction deck and the junkyard in the command zone, lit numbers per printing, `open-attraction`, `roll-to-visit` and the turn-based visit roll, the `visit` helper and `claim-the-prize`, `docs/plans/attractions.md`; engine only, the client is open), stored die results (Centaur of Attention), and `DieTest.atMost` (Atomwheel Acrobats). `docs/card-blockers.md` has the rest.
- **The freed queue, emptied a fifth time** (2026-11-14, B326, `author-freed`, `7c55cac42`): the 9 cards the second lanes run freed, all authored by the lead — Eye of the Storm, Rod of Absorption, Spell Queller, Lady Loki, Agent of Chaos, Minion of the Wastes, Nameless Race, Inquisitor Eisenhorn, Web of Inertia, Uvilda, Dean of Perfection // Nassari, Dean of Expression. Three small pieces built for them: `CardFilter.isCopy` (Eye's "casts an instant or sorcery card": its own cast copies triggered it without end), `asEnters.payLife: { atMost }` (Nameless Race's cap) and a `counter-removed` event for a counter off a card in exile, heard only by that card's own abilities (Uvilda's "when the last refine counter is removed from this card").
- **The rank goal's keys by lane, a third night** (2026-11-14/15, `build-family overnight lanes`): round one: Barrin, Tolarian Archmage and Miles O'Brien (`put-into-hand` journal word, by owner), Silverfur Partisan and Wild Defiance (`becomes-target`'s `spellFilter`), Once Upon a Time and First Contact (`first-spell-this-game`), Taii Wakeen (`deals-damage`'s `equalToToughness`); Master of the Wild Hunt (`damage-distributed`, a division by another player, rule 608.2d), Tablet of the Guilds and Seal of the Guildpact (`chooseOnEnterCount`); Mosswood Dreadknight and Hildibrand Manderville (cast as an Adventure from the graveyard, no engine code), Brokkos and Detective's Phoenix (`PlayTerms.using`, bestow with collect evidence), The Ruinous Powers (`whenCast` on an impulse permission). Round two: Market Gnome (`whileActivatingCraft`), Curse of Shaken Faith and Erayo (the timing wrapper's `orLater`, `orCopy` on the enchanted player), Vampire Nocturnus and Mul Daya Channelers (`library-top` condition), Visions of Phyrexia; Gollum, Master of Predicaments and The Seventh Doctor (a `guess` effect, the v2 bot answering it without reading the card), Memories Returning (and the log saying a card was put on a library); This Is How It Ends, Quintorius, Loremaster (`PlayTerms.bottomAfter`, asking against an exile replacement, rule 616.1), Frontline Heroism (`retargetTo: "created"`), Etrata; Harold and Bob, Old-Growth Troll and Bronzehide Lion (`EnterTypes.enchant`, rule 303.4f), Curie and Arni Brokenbrow (`{ basePowerOf }`; a negative aggregate no longer clamped midway, rule 107.1b), Deification (`damageLeavesOneLoyalty`, planeswalker types), Realm Seekers. Round three: Zurgo and Ojutai (`deals-damage-batch.orBattle`), Havengul Laboratory (`EntrySource`, `putThereBySource` naming one ability, rule 607.2c), Archfiend of Spite (the `triggerValue`-in-`unless` bug, fixed in `Game.beginUnless`), Optimus Prime, Hero (bolster announces its choice, `thisWay: "chosen"`); Scion of Halaster (a granted draw replacement, no engine code), Eater of Virtue and Death-Mask Duplicant (`sharesKeywords.landwalk`, rule 702.14a), Scrambleverse (`gain-control-all` `who: "random"`), Slumbering Trudge (`tappedUnless` reads X); Geth's Summons (`TargetSeat.onlyIf`), Puca's Mischief and Spawnbroker (`other.compares`, a target's stat against another's), Thrasta, Tempest's Roar (trample over planeswalkers, rule 702.19e, with the client's damage row), Furygale Flocking (`create-token`'s `attacksThisTurn`); Strago and Relm (`CastNowTerms` granting abilities, `gainsIf`), Aurora Awakener (`reveal-until-count.anyNumber`), Doomsday Confluence (`modesX`: the modes chosen are its X, rule 601.2b, with the client's picker), Spinerock Tyrant (`gains.alsoOriginal`, `SpellTargetsFilter.count`); Ghired's Belligerence (this-way `dealt-damage`, a delayed watch over a set), Swooping Pteranodon and Feral Encounter (a step-timed delayed trigger's own targets, rule 603.3d), Boxing Ring (the journal's `fought`), Sentinel Tower (`castThisTurn.before`) — the triggers-journal lane's rank-goal queue emptied; Elrond of the White Council (a voter chooses a permanent; a token chosen out of a stack split off first), Thieves' Auction (`take-turns-choosing`); Return the Past (the bug was already fixed), Silver Scrutiny (`flashIf.xAtMost`), Nethergoyf and Winter, Cynical Opportunist (graveyard cards chosen by the card types among them); Enduring Angel (`toZeroOrLess`, `transform.otherwise`, rule 614.5), Sanctum Prelate (`chooseNumberOnEnter`); Edgar, Master Machinist (`PlayTerms.entersTapped`), Panoptic Mirror (no engine code), Kylox's Voltstrider (`collectEvidenceLinked`) — the casting-zones lane's queue emptied; Sphinx Ambassador (a `chooser` inside a search's `then`), Hunted by The Family (villainous choices in turn order, rule 701.55d), Phyrexian Fleshgorger (no engine code) — every small key of the rank goal built. Past it: Resolute Veggiesaur, The Space Family Goblinson and Eelectrocute (the dice rolled this turn, die by die), Rose Noble (doctor's companion as a filter); Avalanche of Sector 7 (`sourceControlledByActivator`), Curse of Echoes and Parnesse (a copy for another player, no engine code), Ghost of Ramirez DePietro, Explosive Singularity (`tapAnyNumber.reducesGeneric`, the client's tap banner); Watcher of Hours (time counters removed by you, per counter; five suspend cards fired once for two counters, fixed, rule 603.2c), Isildur's Fateful Strike, Rebbec, Haktos and Lavabrink Venturer (protection from mana values, `chooseOnEnterAtRandom`), Chancellor of the Annex (`nthThisGame`); Casey & Raph, Hotheads (a permission's duration read from its holder's side, `durationOf: "granter"` for Rocco and Memory Vessel), Blue, Loyal Raptor, Sewers of Estark; An Unearthly Child, Archivist of Gondor (`TriggerWho` "monarch"), Party Dude (no engine code), Animal Friend (`excludeGranter`); and the last untriaged cards by rank (B330: Sacred White Deer, Storm of Steel, Moon-Eating Dog; four sticker cards major) — `cards:needs -- --next` is empty; Flickerform (`flicker.withAuras`), Radiant Scrollwielder and Nita (no engine code), Garth One-Eye (`copyOfCardNamed`, `copyOutsideTheGame`), Wheel of Potential (each player decides before any hand is exiled); Isolated Watchtower (`opponent-controls-more.by`), Mogg Assassin (`otherChooserControls`), Emerald Dragon and Lavinia of the Tenth (no engine code); Draco and Flash (an unless cost reduced), Fabrication Foundry (exile permanents with total mana value X as a cost, `pickInBand`), Zameck and Combine Guildmage, Volo and Long List of the Ents (noted creature types); Curse of Surveillance and Curse of Thirst (`attachedToPlayerRef`), Azure Fleet Admiral (no engine code), Heirloom Epic (`tapCreaturesForMana`, the client's banner); Shadow of the Enemy (no engine code), Ravenous Slime (a graveyard-exile replacement's `then` reads the creature as it last was), Fealty to the Realm (`controlEnchanted: "monarch"`), Talent of the Telepath (`cast-now` from another player's library). Skipped: The Fourth Doctor (the permission a play is made under is the engine's pick, `zone:choose-play-permission-any-zone`; its patch in `engine/.cache/patches/`); Night Shift of the Living Dead (major: a choice after a die roll, as Vedalken Squirrel-Whacker).
- **The rank goal's keys by lane, a second night** (2026-11-13/14, `author-top-cards overnight lanes`, the build-family lanes loop; `5c5d5a4ee..` on `main`): 16 agents, four at once, 79 cards; the rank goal 147 keys over 139 cards → 72 over 68 (B325 re-keyed six cards the keys didn't cover). **casting-zones**: one stack-to-zone move for a cast spell (`movedRefAct`, `triggerSpellStint`; "that player exiles" as `as-player`), `cast-now.others`, `exile-spell-as-it-resolves` `withCounters`/`optional`, a mana rider's `sourceStint` (Possibility Storm, Knowledge Pool, Neera, Gale's Redirection, Goliath Daydreamer, Forger's Foundry); `fromBottom` exiles, plot from the library top (`Game.plotCostsOf`, a Plot button per cost), random retargeting, `asEntersEffect` and an emblem linked to its maker, `for-each-unless` over the stack splitting identical abilities (Arvinox, The Temporal Anchor, Fblthp, Chef's Kiss, Valki // Tibalt, Whirlwind Denial); `revealThatMany`, `asYouCascade`, the face-down cast offered for lands, `choose-random-card.count` moving together, `exchange-hand-and-library` (Warp World, Glimpse of Tomorrow, Averna, Zoetic Cavern, Moldgraf Monstrosity, Reap the Past, Mordenkainen; Make a Wish moved onto the count). **replacements-copies**: chosen-player-side damage doubling, honest redirect-order options (`damageLandings`), `PlayTerms.whenCast`, `asBecomesAttached` + `setsChosenName` (Sawhorn Nemesis, Gideon's Sacrifice, Ascent of the Worthy, Havengul Lich, Psychic Paper); `CopyOnEnter.exileFirst`, `untilTurnedFaceDown`/`orTurnedFaceUp`, `payLife: "any"` (The Mimeoplasm, Vesuvan Shapeshifter, Phyrexian Processor; Archmage Ascension and Pirated Copy needed no code); villainous choices done player by player (701.55d) and faced again (The Valeyard), `zeroLoyaltySurvives`, `create-token.withCounters`, `plusTokens` per named token, hone counters, energy counted as removed counters (Sanctum Lurker, Printlifter Ooze, Bilbo, Mutated Cultist, Dwalin, Sting). **triggers-journal**: `damageDealtThisTurn` per player, `reflexive-trigger.times`, `toEnchantedPlayer` and `attackingEnchantedPlayer` (Disorienting Choice, Grothama, Ratchet, Craig Boone, Curse of Hospitality, Curse of Stalked Prey); greatest mana value among cards that left a graveyard, abilities activated from a graveyard, `cycledNames`, a journal word as an object set (`{ turnHistory }`), the `crews` journal kind (Amzu, Neerdiv, Afterburner Expert, Yidaro, Genesis of the Daleks, Luxurious Locomotive); `activates-ability.targets`, `sharing: "all-card-types"`, `attackingYourPlaneswalkers`, `move-counters.ifMoved` for every amount (Ertha Jo, Demonic Covenant, Breathkeeper Seraph, Mila // Lukka, Black Panther). **decisions**: `choose-permanent-or-player` (the 33rd kind), `{ more }` loyalty activations, `repeatPass` stakes, an `eachLibrary` search, the `library-bottom` pile fate (Comet, Game of Chaos, Jace, Architect of Thought); a vote chooser, a revealed first draw, party keep, an attacked-you prohibition, looking at and casting chosen cards (Illusion of Choice, God-Eternal Kefnet, Unstable Glyphbridge, Stick Together, Extract Brain). **costs-mana**: `additionalCost.reducesPerX`, casualty X, distinct mana values together, a granted ability's `spendAs`, `turn-history.doneBy` (Hierophant Bio-Titan, Ob Nixilis, the Adversary, Seasons Past, Long Rest, Grell Philosopher, Adrestia); cumulative upkeep by an act, behold of a shared creature type (`cost:choose-creature-type-as-cast` partly), a commander's trip to the command zone, a trigger's target of an opponent's choice (Wall of Shards, Celestial Reunion, Myth Unbound, Dragon's and Sphinx's Approach, Karplusan Minotaur, Mausoleum Turnkey). **combat-targeting**: `is-attacking` (508.4), `OtherThan { ownerOf }`, `attachedToPlayer: "enchanted-player"`, `TargetSeat.ifAny` (Midnight Crusader Shuttle, Last Night Together, Crown of Doom, Curse of Misfortunes, Mysterious Stranger). Reviews sent seven shares back (who performs an exile, a stack of identical abilities, a duplicated crew journal, three pool audits).
- **The freed queue, emptied a fourth time** (2026-11-13, B324, `author-freed`, `e78d70ec0`): the 7 cards the lanes run freed, all authored by the lead — Valleymaker, Sacellum Godspeaker, Tetravus, Sylvan Primordial, Nahiri's Sacrifice, Daretti, Ingenious Iconoclast, All Hallow's Eve. Two small pieces built for them: a spell's `additionalCost.sacrifice` reading X, offered once per mana value with that X's sacrifices (the open part of `cost:sacrifice-mana-value-x` the lanes run's Scrap Welder note left), and counters removed from a card in exile.
- **The rank goal's small keys by lane, overnight** (2026-11-13, `build-family overnight lanes`, `engine/data/lanes.json`): one agent a lane, four at once. **replacements-copies**: a prevention's follow-up names the damaged player as "that player" (Sokrates, Athenian Teacher); `create-token-copy` of a cost's sacrificed permanents by last known information, of every matching graveyard card, and created attached (Cleaver Skaab, Grist, Voracious Larva, Arna Kennerüd, Skycaptain). **combat-targeting**: the `shares…TypeWith` filters over a set, any-of or each-of, and the `"convokers"` object set (Everything Comes to Dust, Cryptic Gateway); a static combat restriction's scope reads amounts, `{ cardsInHand: "you" }` among them, `sourceAmount` moved to `characteristics.ts` (Ensnaring Bridge); a reflexive ability's target compares with its source left live, not bound when the trigger resolves (Auron, Venerated Guardian). **costs-mana**: mana whose rider fires for an activated ability too, bound to it once it's on the stack (`whenSpent.orAbility`, `bindManaRidersToAbility`; Sunken Palace); an ability's `maxX` and the `{ cardTypesAmong }` amount (Baba Lysaga, Night Witch); a graveyard-cast permission that sacrifices several (`PlayTerms.sacrificeCount`; Scourge of Nel Toth, its sample-deck stand-in gone); Lonis, Cryptozoologist and Scrap Welder needed no engine code (a spell's additional sacrifice reading X is still open: Nahiri's Sacrifice, `cost:spell-sacrifice-mana-value-x`). **triggers-journal**: eight trigger events — a mill once per card (and an each-player mill announced once all have milled), a payment of life (`Game.payLife` at every life payment), an investigation (journaled, marked on every investigating card), a mana ability resolving with its amount, an untap in your untap step, a Saga chapter triggering, a phase-out (looking back, one event per instruction), a scry's bottomed cards (Glowing One, Infesting Radroach, Font of Agonies, Erdwal Illuminator, Tyvar the Bellicose, The Ninth Doctor, Historian's Boon, The War Doctor, Teferi's Imp, Ertai's Familiar; The Temporal Anchor still needs `zone:exile-from-library-bottom`). **decisions**: an "any number of target" group that isn't its list's last slot, ended by an empty slot in the flat target list (`target.ts`'s `targetSpans` and fellows; the client's Done ends a group and moves on; `for-each-target`'s `group`), for Filigree Vector and Kamahl's Will — a spliced card's targets after a group now end it the same way (Stream of Consciousness, Death Denied). **casting-zones**: a spell copy's last known information kept once it leaves the stack (`Game.ceaseSpellCopy`; Deekah, Fractal Theorist); `impulse-exile`'s `grantIf` (Triple Triad); `StaticPlay.eachPlayer` and `plays-card.underThis`, a cast trigger's "that player" now the caster (Share the Spoils — and March of the World Ooze, which never made its Elephant before); `PlayTerms.affinity` (Chiss-Goria, Forge Tyrant); playing from an opponent's library top, seen only by the holder (Xanathar, Guild Kingpin); a card's kept permission now honours its `spell` filter. **replacements-copies**, second share: as-enters actions on other permanents, `removeCounters` and `turnFaceDown` (Sin, Unending Cataclysm; Ixidron); `exileInstead` judged on the card as it would exist on the battlefield (rule 614.12; Containment Priest); `choose-permanents`' chosen set as `thisWay: "chosen"` and `flicker`'s `"source"` (Nahiri's Resolve, Fortune, Loyal Steed, Spry and Mighty). **costs-mana**, second share: emblems with activated abilities of their own (`create-emblem`'s `activated`; the emblems viewer's Activate; Karn, Living Legacy, Ob Nixilis of the Black Oath); suspend given to a card a cost exiled (Jhoira of the Ghitu); `{ paid: "beheld" }` (Dragon's Fire). **triggers-journal**, second share: "returned this way" counts a commander its owner sent to the command zone instead (rule 903.9b; Flood of Tears); the `"damaged-players"` scope of a damage-batch trigger (Breeches, Brazen Plunderer); the journal's damage entries keep their excess and `"excess-damaged"` (Rith, Liberated Primeval); a triggered ability granted to an exiled card, counters put on it there, and `with-x` (Cosima, God of the Voyage). **combat-targeting**, second share: "had to attack" on each attack's journal entry (rule 508.1d; Firkraag, Cunning Instigator); `turn-history`'s `against`, read even for a player who has left (Ramses, Assassin Lord); the `unattacked-opponent` condition and an until-end-of-combat damage rule (Suppressor Skyguard); `clash`'s `with` (Marvo, Deep Operative). In all: 10 agents, 46 keys, 48 cards, 13:18–16:50, seven full verifies (two caught cross-lane breaks: Lonis's investigate, and three tests from casting-zones and decisions, sent back and fixed); the rank goal went from 192 keys over 185 cards to 147 over 139.

- **The freed queue, emptied a third time** (2026-11-12, B314, `author-freed`): the 28 cards the rank goal's overnight run and the top-5000 batches freed. 13 authored by one card-author agent (Void Maw, Parker Luck, Psychic Possession, Melee, Diplomatic Escort, Flash of Insight, Glyph Keeper, Renegade Krasis, …); 15 blocked on 14 new narrow keys and one reused, most built keys turning out to cover only their proving card's form (Twists and Turns, Urgent Necropsy, Warrior's Blades, Invasion Plans, Verdant Mastery). Capricious Hellraiser was authored and dropped: its random exiles are three moves (a new engine-gap line, which Make a Wish shares).
- **The backlog's need-key record, moved here whole** (2026-11-11, the backlog prune): the five bullets below stood in `BACKLOG.md`'s card section until the rank goal replaced them as the plan. They are a record of what was built and in what order (the recheck rounds R1-R9, the families from B244 on, the freed-card batches B255-B265, the themes, the re-attempts), not open work: every "next" in them was either done or is now `cards:goal`'s list. Kept verbatim because source comments and plans cite their batches.
  - **Need-key themes step 7 continues** (`docs/plans/need-key-themes.md`): all done (theme 15, B292, the last). Next the order in `docs/plans/after-the-themes.md` (step 2, the re-attempt, done: B294, 2026-11-09; step 3 next).
  - **Next: work down the need keys** (the set walk ended 2026-10-27 with batch 234; its record moved to `COMPLETED.md`) (`docs/plans/need-keys-after-the-walk.md`,
  in progress; the tooling, the model trial, and Phase 1's merge and existence check landed
  2026-10-27): next, Phase 1 step 2, the recheck round. 863 cards were frozen 2026-10-27 into nine
  lists of about 100 (no open need, or every open need judged to exist), `engine/data/recheck/R1.txt`
  to `R9.txt`. They were worked as parallel rounds from a fresh session, one list per child. Lists done: R1 (B235, 73 authored, 27 still blocked; the token-copy as-enters gap,
  `bug:token-copy-skips-as-enters-choices`, now blocks seven), R2 (B236: 20 authored, 80 still blocked on narrow keys), R3 (B237: 23 authored, 77 still blocked on narrow keys), R5 (B239: 15 authored, 85 still blocked on narrow keys; built `skip-untap-step`), R4 (B238: 51 authored, 49 blocked on 20 new narrow keys and open ones), R7 (B241: 26 authored, 74 still blocked, 17 new narrow keys; fixed `latestByCard`'s tie on date, which had listed half of R7 on coarse first records though later ones named narrow keys), R9 (B243: 21 authored, 42 still blocked on 29 new narrow keys and open ones), R6 (B240: 25 authored, 75 still blocked, 29 new narrow keys; built the opening-hand reveal, rule 103.6b), R8 (B242: 16 authored, 84 still blocked on narrow keys — 39 new; `static:static-types-outside-battlefield` now blocks five of them, `replacement:token-creation-add-extra` four).
  All nine lists done 2026-10-28 (rounds one and two, B235–B243). **Now Phase 2: build in greedy
  order, a family per session, in series** (the `build-family` skill, from a fresh session each;
  `cards:needs -- --greedy --groups` scores the 617 generalisation groups as build units). Families
  built: grant-protection (B244, 2026-10-28: the `grant-protection` effect and chosen-colour Aura
  protection; 62 of its 72 cards authored, 10 still blocked on narrow keys), variable-target-count
  (B245, 2026-10-28: an amount as an ability's group bound, total mana value caps, groups in a modal
  mode; 38 of its 56 cards authored, 18 still blocked on narrow keys), choose-card-name (B246,
  2026-10-28: rule 201.4's choice as a new decision with a client picker, read back by `chosenName`
  filters or substituted as `hasName`; 26 of its 53 cards authored, 27 still blocked — ten on
  `effect:search-opponent-library`), banding (B247, 2026-10-28: rule 702.22 whole — bands declared
  with the attack, blocked as one, the other side dividing combat damage, "bands with other" and
  "creatures banded with it"; the client's band builder in the attack bar; 44 of its 46 cards
  authored, 2 still blocked on new narrow keys), search-opponent-library (B248, 2026-10-28:
  `search-library` over another player's library or graveyard, hand and library — the searcher
  choosing, that player shuffling, "all" vs "any number" (rule 701.23b), exile face down and
  playable, a cast from the library, `then` over the finds; 39 of its 48 cards authored, 9 still
  blocked — four on `effect:exile-chosen-from-revealed-hand`), and — **several families a session
  from here, one verify** (the user's call, 2026-10-28) — static-lose-all-abilities,
  combat-restriction-extensions and set-types (B249, 2026-10-28: a static loss of all abilities in
  dependency order and as a permanent enters, block limits with the client's block builder,
  "becomes a [type]"; 98 cards authored, 22 still blocked — three on
  `effect:set-creature-type-all`, two on `static:cant-block-by-subtype`), damage-modification
  (B250, 2026-10-28: static damage replacements over a host, "your side", redirection and computed
  prevention, unpreventable damage, the one-shot `damage-rule`, next-time shields over a whole
  event; 148 cards authored, 65 still blocked — five on `effect:prevent-next-damage-each-creature`
  /`decision:prevention-shield-allocation`, three on `decision:choose-permanent`),
  choices-by-other-players, target-spec-additions and repeat-process (B251, 2026-10-28: rule 101.4's
  held discards and entries, "each player chooses" as a `vote` with `choose`, the `sameController`
  target relation, `repeat`, and a modal spell's per-mode slot relations; 81 cards authored, 27 still
  blocked — three on `effect:repeat-until-no-player-acts`), grant-static-to-permanent,
  basic-land-type-mana, choose-land-type-on-resolution and control-change-extensions (B253,
  2026-10-29: `grant-static`, "can't be blocked by [X] this turn", rule 305.7's land-type setting
  with its 613.8a dependency, "the basic land type of your choice", `exchange-control`; 90 cards
  authored, 31 still blocked — six on `effect:targets-share-type`, three on
  `effect:set-land-types-all`), remove-counters-from-chosen, modal-activated-targeted-modes,
  cast-and-activate-restrictions' host-lock unit and amount-fields-dynamic (B254, 2026-10-29: the
  `remove-counters` decision for chosen counter costs and the `remove-counters` effect, modal
  activated abilities offered once per mode, `hostOfSource` with `onlyTapAbilities` and
  `counter`'s `lockSource`, a scoped sacrifice's count per player; 112 cards authored, 26 blocked —
  17 of them on other open keys, four new narrow keys), and — features only, from 2026-10-29
  (`build-family` builds, `author-freed` authors) — dies-after-dealt-damage-by-source,
  switch-pt, attack-restriction-defending-player-condition, the target-player chooser,
  chosen-from-revealed-hand destinations and a triggered ability's other-player targets (the
  `damagedThisTurnBy` source, layer 7d, a `PlayerTest` on the defending player,
  `ChosenPlayerRef`, `discard-chosen`'s `destination`, `targetsChosenBy`; 16 proving cards),
  separate-into-piles (2026-10-29: rule 700.3's piles as an effect and two decisions, the client's
  pile popup and board piles; 20 freed, 4 proving cards — Fact or Fiction, Curator of Destinies,
  Liliana of the Veil, Death or Glory), choose-player (2026-10-29: "as this enters, choose a
  player / an opponent" and `choose-opponent { remember }` as `GameObject.chosenPlayer`, read by
  a `"chosen-player"` scope, trigger subject, hand size and filter; `mostLife`; 10 freed, 7
  proving cards — Black Vise, The Rack, Cursed Rack, Saskia the Unyielding, Triarch Stalker,
  Beckoning Will-o'-Wisp, The Master, Gallifrey's End), count-for-chosen-player and
  player-scope-extensions (2026-10-29: `countOf`'s `forPlayer`, `forChosenPlayer` on a CDA or
  count-scaled bonus, a per-player graveyard count, `{ controllerOfTarget }` as the player who
  draws, discards or gets poison; 33 freed, 10 proving cards — Lost Order of Jarkeld, Entropic
  Specter, Nyxathid, Weight of Spires, Emissary of Hope, Typhoon, Nature's Resurgence,
  Assassin's Strike, Call to Heel, Pistus Strike), choose-permanent's first unit (2026-10-30:
  `choosePermanentOnEnter` kept as `GameObject.chosenPermanent` and read as "the chosen
  creature", `choose-permanents`' `chooser`, amount `min` and `exceptTriggerObject`; 16 freed,
  9 proving cards — Tyrannical Pitlord, Dauntless Bodyguard, Grifter's Blade, Phylactery Lich,
  Sunken Hope, Tangle Wire, Crashing Boars, Saw, Cloudstone Curio), discard-all-matching
  (2026-10-30: `discard`'s `filter`, `discard-hand`'s `filter`, `reveal` and target `who`; 15
  freed, 7 proving cards — Amnesia, Trapfinder's Trick, Shatter Assumptions, Hidden Horror, Pack
  Guardian, Nantuko Cultivator, Mind Maggots), look-and-choose-target-opponent-library
  (2026-10-30: `look-and-choose`'s `from`, a `"graveyard"` destination, `"top-any-order"`; 15
  freed, 5 proving cards — Architects of Will, Draugr Thought-Thief, Cruel Fate, Sealed Fate,
  Balshan Beguiler), outside-the-game (2026-10-30: a real **sideboard** — `DeckList.sideboard`
  as `zone: "outside"` objects, none in Commander (rule 903.5e), at most 15 (100.4a);
  `search-library`'s `outside` and `faceUpExile`; `learn()` whole, its Lesson from the
  sideboard; the wire, the import's `Sideboard` section, the deck editor, the player panel's
  "sideboard N" and the builder's zone; 16 freed, 5 proving cards — Burning Wish, Living Wish,
  Coax from the Blind Eternities, Mastermind's Acquisition, Legion Angel), player-state-thresholds
  and defending-player-controls (2026-10-30: `of-player` — any condition read from that player's,
  the active player's, a target's or the defending player's seat — `player-compare`,
  `for-each-player`'s `whoIf`, starting-life bounds, `controls`' `anyController`, "no monarch";
  71 freed, 14 proving cards — Lavaborn Muse, Septic Rats, Hidetsugu's Second Rite, Depopulate,
  Sunset Revelry, Rivalry, Tectonic Hellion, Speaker of the Heavens, Righteous Valkyrie, Planar
  Collapse, Harbor Serpent, Bouncing Beebles, Hooded Horror, Aerial Surveyor), skip-untap-step
  (2026-10-30: a static's `skipsSteps` and the one-shot `skip-step`, a skipped upkeep or draw
  step passed as though it didn't exist; 13 freed, 7 proving cards — Stasis, Eon Hub,
  Gibbering Descent, Damia, Sage of Stone, Fatigue, Molten Firebird, Elfhame Sanctuary),
  prevent-combat-damage-to-and-by-target (2026-10-30: no engine code — B250's `damage-rule`
  already ran it; the scaffolder taught; 15 freed, 4 proving cards — Ebony Horse, Awe Strike,
  Stonewise Fortifier, Tajic, Legion's Edge), the chosen-value group (2026-10-30:
  `choose-value` — a colour, card type, counter kind or number chosen as it resolves — the
  `choose-number` decision and `reveal-hand`; 22 freed, 7 proving cards — Persecute, Sudden
  Demise, Void, Blood Oath, Fertile Imagination, Ichormoon Gauntlet, Medicine Runner),
  amount-new-variants' top five units (2026-10-30: a `distinct` aggregate — different mana
  values, powers, names — over permanents or graveyard cards, also as a condition, a cost
  reduction and a CDA; `countInGraveyard`'s `forTarget`/`forPlayer`; `isSource` for "Equipment
  attached to it"; `countPlayers`' `where`; 70 freed, 13 proving cards — Lunar Insight, Golden
  Ratio, Aven Heartstabber, Sewer Crocodile, Awakened Amalgam, Corpse Augur, Roiling Terrain,
  Goblin Gaveleer, Kemba, Kha Regent, Oreskos Explorer, Priest of the Blessed Graf, Terra
  Ravager, Treacherous Terrain), combat-restriction-extensions' top two units (2026-10-30:
  `blockedByAtLeast` — "except by N or more creatures" — `blockedOnlyByAll`, the `controls`
  condition's `sharingACreatureType`, `restrict`'s `cantBlockAttacker`, the `"must-block"`
  restriction; 32 freed, 14 proving cards — Troll of Khazad-dûm, Pathrazer of Ulamog, Sonorous
  Howlbonder, Neurok Spy, Hazy Homunculus, Graxiplon, Tromokratis, Kraken of the Straits,
  Gingerbrute, Kozilek's Pathfinder, Auriok Siege Sled, Razorgrass Screen, Iron Golem, Grand
  Melee; the family's must-attack and attack-limit units still open), modal-repeat-modes
  (2026-10-30: `castModal.repeatModes`, "you may choose the same mode more than once" — the
  client's mode picker counts copies; "choose one that hasn't been chosen" was already
  `notChosenBefore`; 15 freed, 3 proving cards — Fiery Confluence, Mystic Confluence, Kimoyo
  Beads) and shuffle-library's top unit (2026-10-30: `shuffle-graveyard-into-library`'s `zones` —
  hand, graveyard, permanents owned — and `drawThatMany`; 15 freed, 3 proving cards —
  Timetwister, Winds of Change, Whirlpool Warrior) and assign-damage-as-though-unblocked
  (2026-10-30: the `assignAsThoughUnblocked` static and `assign-as-though-unblocked` effect,
  answered on `assign-combat-damage`'s `mayUnblocked` with the client's "All to [defender]";
  the `blocked` filter; 11 freed, 5 proving cards — Thorn Elemental, Indomitable Might, Siege
  Behemoth, Outmaneuver, Predatory Focus), additional-cost-reveal (2026-10-30: a `fromHand`
  behold spec without `exile` as a reveal from the hand — "reveal a Kithkin card or pay {3}",
  the kicker `keyword: "reveal"` with `orControls` ("or controlled a Dragon as you cast this
  spell", not inherited by a copy), the activated `reveal` cost's "Reveal X white cards"; 9
  freed, 8 proving cards — Goldmeadow Stalwart, Silvergill Adept, Draconic Roar, Orator of
  Ojutai, Scaleguard Sentinels, Martyr of Sands, Martyr of Spores, Martyr of Ashes),
  remove-all-counters (2026-10-31: `remove-counter`'s `amount: "all"`, with `counter: "any"`
  every kind, and `remove-counter-all` over a filter; a token stack's removal counted token by
  token this way; 11 freed — Relic Amulet still needs `cost:remove-all-counters`, and Nexus
  Mentality's draw would count its first mode's moved counters too when both modes are chosen,
  since a modal spell's modes share one "this way"; 6 proving cards — Vampire Hexmage, Blitz
  Leech, Enchanted River's Grasp, Oblivion Stone, Aether Snap, Pestilent Haze),
  cant-activate-abilities-until-next-turn (2026-10-31: `prohibit`'s `regeneration` — on a
  target or the creatures dealt damage this way, rule 701.19c — and `monarch` ("you can't
  become the monarch this turn", rule 725.4), `become-monarch`'s target slot, a target's
  abilities prohibition `until-your-next-turn`, a prevention replacement's
  `thenCountsUnprevented`; 14 freed — Bone Shaman's granted ability still needs its own key —
  `effect:cant-phase-out` left open; 5 proving cards — Incinerate, Flamebreak, Disintegrate,
  Jared Carthalion, True Heir, Mythos of Vadrok),
  turn-event-tallies' graveyard group (2026-10-31: the turn history's `discarded` list and its
  `to-graveyard` list with each arrival's origin zone — `from` / `notFrom` on the `turnHistory`
  amount and the `turn-history` condition, the amount's `target` slot — and the
  `discardedThisTurn` filter, a declined madness card keeping it; 10 freed — Follow the Bodies
  still needs gravestorm, and Dimir Strandcatcher's "opponents being attacked" wants a look; 8
  proving cards — Change of Fortune, Gilt-Blade Prowler, Recalibrate, Cruel Calculations,
  Fraying Sanity, Structural Assault, Ichor Shade, Shadow of the Grave),
  assist (2026-10-31: rule 702.132a — a cast's `assist` names the other player asked, its offer
  an assist variant per player whose mana could help; they answer a `choose-number` of how much
  of the total cost's generic mana they pay, the caster paying the rest or the cast reversed
  (rule 733.1); the client's "(assist: Bob may pay up to N)" buttons; bots never ask, v1 offers
  nothing; 16 freed, 3 proving cards — Charging Binox, Gang Up, Out of Bounds),
  choices-by-other-players' top group (2026-10-31: `choose-among-targets` — a player picks among
  a spell's own still-legal targets as it resolves, the chosen and the rest each a pile fate;
  `opponentChoosesTargets` on a spell or activated ability — the caster names the opponent (the
  cast's `otherChooser`, a variant per opponent) who answers the existing `choose-targets` for
  those slots mid-cast, `controlledBy: "chooser"` for "they control", a `cast-now` cast too;
  `castModal.chosenBy: "opponent"` — the named opponent answers `choose-modes` as it's cast and is
  "that player" of the modes; not yet: a trigger's "of an opponent's choice" (Mausoleum Turnkey),
  Mogg Assassin's "that opponent", targets after an opponent's mode (Fatal Lore); 7 freed beside
  9 proving cards — Incriminate, Barrin's Spite, Retribution, Wake to Slaughter, Evangelize,
  Volcanic Offering, Magus of the Arena, Library of Lat-Nam, Misfortune),
  loyalty-x (2026-10-31: a "−X" loyalty cost, `loyaltyCost: "-x"` — X announced as it's
  activated (rule 107.3a) on the activation's existing `xCost`, up to the loyalty it has
  (606.6), the client's X prompt unchanged; v2 weighs each X from 1 up, v1 keeps a counter;
  "+X" has no card yet; 12 freed, 3 proving cards — Chandra Nalaar, Chandra, Flamecaller,
  Tezzeret the Seeker),
  meld (2026-10-31: rules 701.42 and 712.4 — the `meld` effect exiles a meld card and its
  counterpart, both owned and controlled, and puts them onto the battlefield as one new object,
  `GameObject.melded`, with the combined back face's characteristics (a definition's `meldOf`)
  and the fronts' mana values summed; several counterparts asked on `choose-permanents`; the
  `meld-ready` intervening if; leaving, it is two cards, and a blink, an O-Ring or a "with this"
  exile finds both (`leftWith`, mutate's components too); 11 freed, 4 proving cards — Graf Rats,
  Chittering Host, Hanweir Battlements, Hanweir, the Writhing Township),
  remove-any-counter-cost (2026-10-31: counters of chosen kinds — B254's `remove-counters`
  already covered both keys' core; added a `permanent` slot's `orPlayer` for "…, or opponent", a
  player's own counters removed kind by kind on `choose-modes`, `anyController` for "from among
  permanents on the battlefield", the bots taking an opponent's best counters; 12 freed, 4
  proving cards — Price of Betrayal, Eventide's Shadow, Hex Parasite, Glen Elendra Guardian),
  may-cost-non-mana's energy group (2026-10-31: a `may`'s `costEnergyX` — "you may pay one or
  more {E}" / "any amount of {E}", X the amount paid on `choose-modes`' existing X, its offer's
  `xCost` marked `energy`, "any amount" applying its effect at X 0 when declined and never the
  spell's own X; `alternativeCostForSpells`' `energy` and `flash` (rule 601.3c); a `cast-now`'s
  `byPayingEnergy`; the client's X field on a "you may pay" — which also gives Leyline Tyrant's
  "any amount of {R}" its X, sent as 0 before; 15 freed, 8 proving cards — Harnessed Lightning,
  Die Young, Wrath of the Skies, Territorial Aetherkite, Nissa, Worldsoul Speaker, Primal
  Prayers, Amped Raptor, Jolted Awake; the family's creature-type-as-cast, nonmana-escalate and
  one-card units still open),
  cast-and-activate-restrictions' top group (2026-10-31: a spell's own conditional flash,
  `flashIf` — a `condition` read from the caster's side as the cast begins (rules 601.3d,
  601.6a), or `targets`, one chosen target matching (601.3b, 601.6), its one fitting slot offered
  only those when nothing else lets it be cast now; 10 freed — Silver Scrutiny's "if X is 3 or
  less" still needs an X cap, Colossal Rattlewurm also its battlefield flash, Fated Clash, Take
  for a Ride and Mutual Destruction conditions of their own to check; 5 proving cards — Hungering
  Yeti, Crashing Tide, Swift Reckoning, Flash Photography, Timely Ward; the family's grantee and
  prohibition units still open),
  gain-abilities-from-graveyard's top group (2026-10-31: "has all activated abilities of …",
  `grantsActivatedOf` — graveyard cards, the library's top card, or other permanents with all
  they have, two such statics reading each other applied in dependency order and a loop in
  timestamp order (rule 613.8); `except` mana/loyalty, `only` loyalty (606.3 per permanent);
  `sameNameAsSource`; `spendManaAs`' `activating` "this"/"granted"; 8 freed — Nicol Bolas,
  Dragon-God's +1 still needs a hand-or-permanent exile choice, Scheming Fence a filter for its
  chosen permanent, Cairn Wanderer's are keywords, not activated abilities; 7 proving cards —
  Necrotic Ooze, Thranduil, the Elvenking, Skill Borrower, Experiment Kraj, Marvin, Murderous
  Mimic, Sharkey, Tyrant of the Shire, Drana and Linvala; the family's exiled-card units and Grell
  Philosopher's until-end-of-turn form still open),
  choose-card-type-protection's group (2026-10-31: a value chosen as it enters read by its other
  lines — the `ofChosenColor` filter clause (targets, triggers, counts, a source of your choice,
  whose shield keeps the colour, rule 608.2h; Paradise Plume, Jeweled Torque, Prism Ring and the
  Diamonds moved onto it from five conditional copies), a player's protection from a quality,
  `playerProtection` (rule 702.16b, c, e — targeting, Curses, damage), `chosenCardType` on it and
  on `protection`, and the chosen creature type read by an entering replacement and by
  `doubleTriggersOf` (now with `others`); 8 freed — Seal of the Guildpact and Tablet of the
  Guilds still need two colours chosen, Zombie Boa a colour chosen on activation;
  `decision:choose-name-and-type-on-attach` (Psychic Paper — a choice as an Equipment attaches
  and a name-setting effect) left open; 7 proving cards — Pentarch Paladin, Curse of Wizardry,
  Story Circle, Serra's Emissary, Runed Halo, Metallic Mimic, Roaming Throne),
  amount-aggregate (2026-10-31: the aggregate amount over any set — `in` graveyards, exile, the
  attackers that fired an `attacks-batch`/`attack-with` trigger (`LastKnownRefs.attackedTogether`,
  read as it resolves or as last on the battlefield), lists of zones and `plus` sets with filters of
  their own, `aggregate: "count"`, `of: "counters"` (every kind), `forTarget`; a count-scaled
  bonus's `aggregate`; `thisWay`'s `greatestOf`; also took the next family's `amount:count-in-exile`
  and the counters group's two keys; 17 freed — Amzu's "those cards" (left a graveyard) still needs
  its own batch ref, Backstreet Bruiser a static that counts its own counters, Angrath's −11 a
  survivors-plus-destroyed sum (`thisWay` plus a target-side aggregate, each clamped);
  `effect:top-card-of-graveyard` and `effect:greatest-among-discarded` left open; 9 proving cards —
  Carrion Grub, Emissary Escort, Ambitious Dragonborn, Crackling Drake, Maester Seymour,
  Ferrafor, Young Yew, Shriekwood Devourer, Vulpine Harvester, Heretic's Punishment), and — the
  first pair built side by side in worktrees — face down by an effect (2026-10-31: the `"effect"`
  face-down kind, `turn-face-down`, `faceDown` entry with `FaceDownAs`, `manifest`'s `from`,
  `cant-turn-face-up`; `mechanic:face-down` partial; 22 freed, 5 proving cards — Cyber
  Conversion, Yedora, Grave Gardener, Tezzeret, Cruel Machinist, Orochi Soul-Reaver, Unable to
  Scream) and divide-among-targets (2026-10-31: `divided.total` any `EffectAmount`, fixed as it's
  announced, and a reflexive trigger that divides; 8 freed — Meteor Shower and Shatterskull
  Smashing still blocked on a total beyond plain X; 6 proving cards — Volcanic Wind, Monstrous
  Onslaught, Lukka, Bound to Ruin, Ureni, the Song Unending, Orca, Siege Demon, Death to Our
  Enemies), cards a player owns taken from exile (2026-10-31: `look-and-choose`'s `zone:
  "exile"`, `needsMin`, `this-way: "chosen"`, `AbilityCost.putFromExile` and
  `additionalCost.putFromExile`, a face-down exiled card taken from its pile at random (rule
  406.4) and picked by its back in the client's zone viewer; 8 freed — Ulamog's Despoiler still
  needs an optional cost as it enters; 6 proving cards — Wasteland Strangler, Ulamog's Nullifier,
  Oblivion Sower, Memory Theft, Void Attendant, Processor Assault), cost changes for one kind of
  ability (2026-10-31: `abilityCostModification`'s `abilityKind` — equip, exhaust, cycling,
  loyalty — `byYou`, `targetingSource`, `increaseLoyalty` merged into one loyalty cost (606.5); 7
  freed, 7 proving cards — Bureau Headmaster, Bladehold War-Whip, Dwarven Mauler, Boom Scholar,
  Fluctuator, Eidolon of Obstruction, Carth the Lion) and each permanent of a kind deals damage
  (2026-10-31: `each-deals-damage` — its power or N, to itself, a target, the trigger's object or
  each opponent, each permanent its own source, one damage event; 8 freed, 6 proving cards —
  Solar Blaze, Wave of Reckoning, Moonlight Hunt, Bartz and Boko, Signature Slam, Alpha Brawl),
  flash permissions (2026-10-31: `castAsThoughFlashAnyPlayer`, `castAsThoughFlashFirstEachTurn`,
  the player-effect `castAsThoughFlash { filter?, next? }` spent by the next matching spell,
  suspend reading every flash permission; 3 freed — Scout's Warning ("play") and Arlinn, the
  Pack's Hope left; 11 proving cards — Vernal Equinox, Quick Sliver, Tidal Barracuda, Radagast of
  Rhosgobel, The Blue Spirit, Borne Upon a Wind, Emergence Zone, Winding Canyons, Alchemist's
  Refuge, Quicken, Progenitor's Icon) and a library search's finds card by card (2026-10-31:
  `search-library.instead` — by the card, a condition, the searcher's choice or a split of one,
  to the graveyard or under another's control — `withCounters`, `who: "that-player"`; 5 freed, 8
  proving cards — Jarad's Orders, Dina's Guidance, Ruin in Their Wake, Guidelight Pathmaker,
  Rootweaver Druid, Neoform, Magmatic Hellkite, Vision Quest); then, three local agents at once
  with two families each, and cloud sessions (each on `COMPLETED.md`'s list for 2026-10-31): the
  shared-type and same-name filters (`ShareReference`, `sameNameWith`; 11 freed, 14 proving
  cards), attach hosts and statics granting statics (`attachedTo` with `{ among }` or a player,
  `ontoChosen`, `attachOnlyTo`; `grantsStatic`; 21 freed, 18 proving cards — Animate Dead's
  enchant swap and granted cost reductions left), a random card from a hand or a linked exile and
  the linked exile put onto the battlefield (`choose-random-card`'s `zone`, `look-and-choose`'s
  `"exiled-with-source"`; ~15 freed, 10 proving cards — Lagrella's counters left), and in the
  cloud the blocking-relation families (`blockingRelation`, attack requirements) and graveyard
  casting with keyword grants to spells; then P/T scaled by a hand size or life total and base
  power or toughness set alone (`grantPtPerCount.cardsInHand`/`lifeTotal`, a life-total CDA,
  `animate`'s lone `power`/`toughness`; 17 freed, 10 proving cards — Vhati il-Dal's either/or
  left), counters put or removed this way and distributing counters (a player's counters in
  `"counters-removed"`, a remove-all cost as X, `removeAllCountersFrom` as it enters,
  `counters-distributed` among permanents chosen on resolution (608.2d); 12 freed, 12 proving
  cards), and enlist with who crewed what (`StaticAbility.enlist` asked after attackers tap,
  `crewedThisTurn`, `crews-or-saddles`, `cant-crew`; 16 freed, 10 proving cards, four manual
  checks); then, overnight (2026-10-31, `/build-family overnight`, three local agents with two
  families each): enter-as characteristics and a spell copy's exceptions and gains
  (`EnterTypes.addTypes`/`setColors`/`basePt`/`keywords`/`ifCreature`, `copy-spell`'s `except` and
  `gains`; 15 freed, 8 proving cards), the card discarded to pay a cost and a granted ability's
  granter (`LastKnownRefs.discarded`/`granter`; 15 freed, 8 proving cards — Fishing Pole and Hold
  for Ransom left), and several cards into their owners' libraries, owner-ordered, with graveyard
  cards shuffled in by filter or target (`put-on-libraries`; 9 freed, 13 proving cards — Riptide
  Gearhulk on a narrow key), cards put into a hand this way and a look's pick exiled with a play
  permission (the `"put-into-hand"` this-way kind, `move-exiled-this-way`, look-and-choose's
  `playable` and `leftover: "exile"`; 10 freed, 13 proving cards), and sacrifice costs matched
  against their source with the card revealed for a cost (`isSource`/`hostOfSource`/`ofChosenType`
  in a cost, the `"revealed"` amount, `reveal.shareColor`; 6 freed, 15 proving cards), and one
  choice across zones with a card name chosen with a player (look-and-choose's `together`,
  `discard-chosen`'s `alsoFrom`, `revealsDraws: "chosen-player"`; 15 freed, 8 proving cards, two
  manual checks — Selective Adaptation on the stale list is still open: one card for two keywords?),
  and relations among the chosen targets with what's attached to a target or a player (`shares`,
  `equalToughness`, `differentNames`, `attachedToTarget`/`attachedToPlayer`/`attachedToThan`; 20
  freed, 9 proving cards), and a graveyard card put there this turn by its origin with a discard's
  cause (`putIntoGraveyardOn`, `putIntoGraveyardThisTurn`, `cards-discarded`'s `cause`,
  `this-discarded`, `firstTimeEachTurn`; 14 freed, 13 proving cards — Ravenous Trap on the stale
  list is wrong in multiplayer: `turn-history`'s `who: "opponent"` sums the opponents, where it
  needs one opponent's three), and text-changing effects with colours in addition (`change-text`,
  `PtModifier.textChange` through `rulesTextName`, `become-color.inAddition`, `addColors`; 13 freed,
  9 proving cards — on the stale list Swirl the Mists' static, Possessed Goat's once-ever
  activation and Hunting Wilds' `animate-all` colours are still open), and no land plays this turn
  with casts barred by zone and activations counted this turn (`prohibit`'s `lands`, `prohibits`'
  `from`/`notFrom`, `timesEachTurn` as a count, `activated-this-turn`; 11 freed, 9 proving cards —
  Memory Vessel on the stale list needs an impulse lasting until your next turn begins, Rock Jockey
  `condition:played-land-this-turn`), and (2026-11-01) a cost keyed to a spell's target and a player
  named as a target's owner (`targetedBySpellsCost`'s `payGeneric` and `targeting`, `targetTaxes`,
  `controllerGraveyardAtLeast`, `{ ownerOfTarget }`, `"trigger-owner"`, `"attached-owner"`; 9 freed,
  11 proving cards — Audacious Swap on the stale list may still need its owner's exile-and-cast), and
  keyword abilities and types for cards outside the battlefield and a static P/T bonus by each
  affected permanent's own count (`grantsToGraveyard.keywords`, `grant-graveyard-keyword`,
  `typesOutsideBattlefield`, `grantsCyclingInHand`, `grantsForetellInHand`, `grantPtPerCount`'s
  `relativeToAffected`; 28 freed, 34 proving cards — on the stale list Ghost Ark needs a "becomes
  crewed" trigger, Ethereal Valkyrie a foretell from exile, Araumi its own cost; left open:
  `static:graveyard-cast-filter-amount`, `static:pt-per-turn-history`,
  `static:pt-per-attachments-on-source`), and one choice per card type or mana value and another
  player choosing (`together.oneEachTypeAmong`, `totalManaValueAtMost`, `look-and-choose.split`,
  `SearchInstead.chooser`, `chooser: "an-opponent"`, `choicesHeld`, `discard-chosen.chooser`; 31
  freed, 17 proving cards — on the stale list Green Sun's Twilight needs its destination choice, and
  Extract Brain, Forgotten Lore, Manifold Insights, Emergent Ultimatum, Plargg and Nassari,
  Elemental Teachings, Threats Undetected and Ecological Appreciation are only partly covered), and
  limits on the untap step and restrictions keyed to the other creatures in combat (`untapLimit`,
  `untapOnlyChosenType`, `combat/company.ts`; 15 freed, 11 proving cards), and token copies of a
  linked source and impulse windows as predicates (`create-token-copy`'s `of`, `PermissionDuration`,
  `sourceDid`; 26 freed, 18 proving cards — on the stale list Osgir needs an exile cost's filter
  reading X, Tawnos a sacrifice and an exile in one cost, Phantom Steed its "Illusion" only if a
  creature, Prototype Portal and Soul Foundry an X equal to the mana value, Nahiri an attack
  requirement, Elkin Lair and Advanced Reconstruction a random exile, Gwen Stacy her back face's
  trigger), and ten more (2026-11-01; `COMPLETED.md` has each): a source of your choice over any
  recipient, protection by any source quality, choosing among revealed cards, a life total set, a
  sweep leaving out its source, attack taxes, an unless's payments, return what entered a graveyard
  this turn, turned face up by an effect, blocked or was blocked this turn (54 freed, 64 proving
  cards — on the stale list Mourner's Shield needs "shares a color with the exiled card" as a filter,
  Norn's Annex a {W/P} attack tax, Archangel of Tithes `static:block-tax`, Reservoir Kraken several
  opponents answering an unless, Shadow of Mortality a cost reduced by the difference from starting
  life, Glyph of Reincarnation, Glyph of Delusion and Cathedral Membrane their blocked-creature
  wording), and six more: spell-cast limits, next-spell cost reductions, a copy on the way in from a
  graveyard or exile, sacrifice or discard instead of entering, a card's own copy limit, companion
  (32 freed, 33 proving cards — on the stale list Obosh needs `filter:odd-mana-value`, Lurrus its X
  held to the mana-value cap, Lake of the Dead a chosen sacrifice as a mana ability, Aquamorph Entity
  "or is turned face up", Invasion of Amonkhet a back face's copy), and six more: revealing from a
  hand, a card chosen from a set, a tapped-for-mana trigger on the stack, the most common color, a
  graveyard's order, statics acting on a player (27 freed, 36 proving cards — on the stale list Vault
  13 needs per-player targets, Bane Alley Broker its looker following control, Treasure Nabber
  `gain-control` until your next end step, Spinning Darkness an alternative cost, Bösium Strip a cast
  from the graveyard's top, Phyrexian Grimoire a choice among the top two, Curses of Surveillance and
  Thirst `amount:curses-attached-to-player`), and a trigger's recipient as a reference and who may
  look at what (`"trigger-recipient"`, `DelayedTrigger.recipient`, `StaticAbility.visibility`,
  `look-at-library-top`; 7 freed, 17 proving cards — Sen Triplets on the stale list needs its "this
  turn" hand reveal and playing from another's hand); the next night's: a combat tax on particular
  creatures, can't-attack scoped to the defender, sacrifice costs in parts, tap costs counted or by
  shared type (2 freed by the first two, 11 by the last two; 29 proving cards), controlling a player
  (3 freed, 7 proving cards), held down through N untap steps and an exile's end as a parameter (7
  freed, 11 proving cards), alternative costs in life and costs that exile a chosen object (7 freed,
  12 proving cards), a player's number against yours and amounts from this turn's events (6 freed, 17
  proving cards), emblem statics and reveal-until (15 freed, 15 proving cards), same-name filters and
  damage to the source (5 freed, 13 proving cards), skip-turn and pack tactics (10 freed, 10 proving
  cards), cost reductions and cast rules (46 freed, 36 proving cards), player scopes and ability cost
  reductions (13 freed, 25 proving cards), a number a player chooses (3 freed, 7 proving cards), cycling
  variants and limited free casts (1 freed, 15 proving cards), ending the turn or combat and attack or
  block limits (6 freed, 11 proving cards), choices kept and life exchanges (4 freed, 12 proving cards),
  token replacements and damage history (12 freed, 16 proving cards), join forces, life bidding,
  opponent-caused discards and opening-hand abilities (10 freed, 16 proving cards), a reflexive
  ability naming what its parent made or targeted (3 keys, 4 freed, 5 proving cards), attack triggers
  narrowed by attackers and the player attacked (2 keys, 5 freed, 3 proving cards). **About 1381 freed cards wait for the authoring
  sweep**
  (`cards:needs -- --stale`); `author-freed` authors them next, batch by batch, and the remaining keys come after (the user's call, 2026-11-04).
  Cloud sessions are building `keyword:hexproof-from-colors`, the combat-restriction second group,
  `effect:prevent-next-n-damage-to-you`, the cascade/sunburst grants to spells,
  `cost:kicker-nonmana-cost` and `cost:alt-cost-discard-cards`. Built 2026-11-02 (third overnight
  round, 1413 freed): `trigger:lose-control-trigger`, `condition:filter-attachments`,
  `effect:search-hand-graveyard-library`, `condition:filter-card-property-clauses`,
  `cost:choose-cards-as-cost`, `mechanic:face-down`, `effect:double-counters-each-kind`,
  `decision:free-cast-choices` (not `decision:cast-one-per-card-type-from-exile`: its two-type cards
  need rulings), `effect:cast-from-linked-exile-free-this-turn`, `effect:damage-from-attached`,
  `cost:mana-spending-rules`, `replacement:damage-modification`; then the general effects
  `for-each-permanent` and `as-player`, which closed 25 keys between them, and 5 keys the vocabulary already
  covered. **Before building a key, try writing its card from `card:find`:** 360 open keys' notes say the
  vocabulary lacks an option, and the 9 tried of those all ran as it stood (`docs/plans/need-keys-after-the-walk.md`, the
  over-count pilot and its recheck, which closed 44 more). Fourth overnight round, 2026-11-02: damage prevented this way, this-way
  results, permissions over exiled cards, linked face-down exile, unattach as a cost, a keyword's non-mana cost,
  can't-have keywords, added supertypes, whole hands exiled face down, returns from every graveyard, token copies'
  as-enters choices, turn skips, durations to a later turn's point, animates setting characteristics, different-named
  choices, countering abilities, combat restrictions read as another player, animates granting abilities, alternative
  costs' non-mana parts, spells gaining abilities, one unless clause, copies per permanent, attack counts, "those
  creatures", watching delayed triggers, a spell's additional cost taking `KickerAlsoCost`, dynamic life costs, a cost paid
  N times, a look at another player's top card, random targets, skipped combat phases, the creatures blocking a trigger's object and counts of them, coloured cost
  increases, offering, secret choices, a static making a planeswalker a creature, mass type changes, a count of different
  mana costs, permanents controlled since the turn began, a may another player answers, batched dies triggers, tokens linked to
  an exiled card or their maker, "up to" in a searched public zone, an Aura tapping its host, mana abilities from a hand or a
  graveyard, attacks on a battle or an opponent, landwalk of any kind, draw replacements, mana pools, lands tapped for other
  mana, a player becoming a target, hexproof from abilities, cards in exile as targets, "this way" results, greatest of a zone, Aura-host statics, combat requirements by filter,
  batched and first-time tapping, a hand looked at as a permanent enters, protection outside the commander's identity, tokens
  created with their source, one target slot over players and permanents, the abilities of exiled cards, mana restrictions
  read at the cast, suspend X and one of each category, the greatest of an amount among players, chroma and what a permanent
  devoured, triggered mana abilities that do more, more spend-only purposes, control changes with a computed recipient and the
  active player's target against their own count, keeping some of yours by count or total power, a choice beside a spell's
  targets, comparisons between players' states, a player's combat history, effect-made blocks and a creature's record of combat,
  reselecting attackers, land mana replaced, a random mode announced, the amassed Army, odd and even, one roll's result, libraries that can't be
  searched, a damage life floor, attack costs in permanents, typecycling twice and flashback's costs, graveyard replacements for the turn, who creates a token, limits on drawing, damage amount and excess triggers, counters-put per counter and by batch, exhaust and power-up triggers, pawprint modes, friend or foe, paradigm, lands with an Adventure, a target slot over several kinds, counter all spells, spells back to hand, emblems' grants, exile face down, reads of what's exiled with a source, one instruction's zone moves, as-enters actions, damage dealt by source, forced recombat (649 proving cards; `--stale` 1,714 wait for `author-freed`). Next by `--greedy --groups`: the 5-card long tail, `condition:entry-provenance`, `cost:return-lands-cost`, `decision:choose-from-zone-extensions`, `effect:cast-during-resolution`; `effect:modifier-grants-activated` needs code of its own (activating from hand with an exile cost, a grant lasting until that card is cast from exile).
  Narrow keys `author-freed` should give: Urborg Lhurgoyf and Monstrous War-Leech (they mill as they enter), Ob Nixilis of the Black Oath (an emblem's own activated ability), Grimoire Thief (its named-counter filter is proved on no real card), Eater of Virtue and Death-Mask Duplicant (exiled cards' keywords), Toralf, Overclocked Electromancer, Sigurd and Afterburner Expert, Cannibalize (with one target illegal, does the survivor get exiled unasked? its ruling
  doesn't say), Portal Manipulator (no choice, a target slot read from another), Bribe Taker ("for each kind" is a choice), Head
  Games and Jester's Mask ("search for that many", no this-way count of cards put on a library), Sanity
  Grinding (its ten cards stay on top until after the mill), Namor (`effect:amount-mana-symbols-of-color-in-spell`), Captain America (an intervening-if read as it resolves), Ajani, Nacatl Pariah (keeps one permanent, not one per
  type), Stronghold Gambit (a secret pick from hand), The Toymaker's Trap (an unchosen number, an opponent's guess),
  Total War ("didn't attack" means that declaration, not the turn), Siren's Call (`condition:cast-timing-condition`), Tanglewalker
  (not true landwalk), Veteran's Voice (`hostOfSource: false` would fizzle if the Aura moves onto the target) and Dance of Many
  (its two leave abilities are printed); `replacement:others-enter-as-subtype` (Master Biomancer) stays open.
  Overnight 2026-11-04/05 (`cards:needs -- --by-rank` orders what's left once the 5-card units run out, the user's call: by the best
  EDHREC card a key unlocks, Gemstone Caverns first): untargeted picks from graveyards and exile (2 freed, 10 proving cards), one
  untargeted permanent or card per player (5 proving cards), restrictions for a duration (9 proving cards), goads whose end is a
  condition (9 proving cards) and become-copy for a duration (7 freed, 8 proving cards). `--stale` about 1,720. Narrow keys
  `author-freed` should give: Mirror of Fate (`look-and-choose`'s `then` doesn't run with nothing chosen, and its library exile must),
  The Day of the Doctor (chapters I-III need a while-source play permission from `reveal-until`), Assimilation Aegis (try
  `effect:choose-card-exiled-with-source`), Metamorphic Alteration (a static copy that follows the Aura), Shapeshifter's Marrow.
  Then: a countered spell's destination (1 freed, 5 proving cards), graveyard destinations and a discard put back (4 proving cards;
  `replacement:graveyard-to-library-top-optional`, Pulmonic Sliver, stays open: a "you may" that can wait on every way to a graveyard),
  exile with its own way back (1 freed, 3 proving cards; `effect:exile-until-source-untaps-with-auras`, Tawnos's Coffin, stays open),
  facts fixed as a spell is cast (7 proving cards), turn tallies (1 freed, 14 proving cards), combat trigger clauses (13 proving cards).
  More narrow keys for `author-freed`: Valki ("revealed this way" and its copy ability), Rapid Fire (`effect:grant-rampage-if-lacking`),
  Maddening Imp (`effect:destroy-those-that-didnt-attack`).
  Then: return costs (1 proving card), discard-chosen counts (5), pay or else per object (6; `effect:choices-by-other-players` has 37 units
  left, next `each-player-returns-own-permanent` and the opponent-chooses group), cast-now's terms (10), escape as a grant (8), a modifier
  granting activated abilities (6). `--stale` about 1,728. Narrow keys: Locke and The Ur-Sphinx (a cast until end of turn from among those
  cards), Tazri (`granted-mana-ability-own-colors-gated`), Dawn's Reflection authors as Market Festival does.
  Then: manifest or cloak from a chosen source, piles in exile, a return face down (10 proving cards; `mechanic:morph-land`,
  `replacement:as-turned-face-up-dynamic-counters` and `trigger:manifests-dread` stay open), time counters reaching suspended cards (8),
  names and legendary from effects (3). `--stale` about 1,731: the 5-card units are all built. Narrow keys: Phyrexian Portal, Amy Pond (two
  pairing abilities, `CardDefinition.pairing` holds one), Tenth District Hero (a granted static), The Curse of Fenric's chapter I,
  Arcum's Weathervane and Thermal Flux (snow).
  **By best EDHREC card, from here (`cards:needs -- --by-rank`):** Gemstone Caverns, Sylvan Library, Arena of Glory, Mistrise Village, Selvala,
  Rise of the Dark Realms, Field of the Dead, Birgi. Their records overstated the work more than once (Arena of Glory, Mistrise Village,
  Rise and Field needed no engine code): try the card first. Then Banner of Kinship, Opal Palace, Innkeeper's Talent, Archivist of Oghma,
  Veil of Summer, Unbreakable Formation, Opposition Agent, Tibalt's Trickery, Starting Town, Liliana, Dreadhorde General, High Tide,
  Bloodletter of Aclazotz, The Soul Stone, Tempt with Discovery, Tainted Pact, Throne of Eldraine, Padeem, Promise of Loyalty, Moraug,
  Mechanized Production, Charismatic Conqueror, K'rrik, Grasp of Fate, Tekuthal, Ojer Taq, Ezuri's Predation, Forge Anew, Primal Vigor,
  Sephiroth, Liberator, Coveted Jewel, Hedge Shredder, Vraska, Betrayal's Sting, Vigor. Left of `effect:each-player-may-held-search`: a find
  bound for a hand isn't held (Jungle Wayfinder, Weird Harvest). Left of `decision:manual-payment-choices`: paying from sources (Mr. House,
  Ozai). Narrow keys: Ludevic and Curse of Leeches (a choice while transforming, `replacement:as-transforms`'s field can't ask), Defilers of
  Vigor and Faith (an optional additional cost), Geth's Summons (`condition:per-opponent-target-slot-condition`), Valki, Halo Fountain
  (`cost:untap-cost`), Full Throttle, Final Fortune, Endurance, Cavern-Hoard Dragon, Drown in the Loch, Case of the Locked Hothouse, Feldon of the
  Third Path, Scroll Rack, Comet Storm, Baral, All Will Be One, Dour Port-Mage, Echoes of Eternity, Kozilek, Ulamog, Ashling, Phelia, Sting, The Skullspore Nexus, Ondu Spiritdancer, Open the Way, Delina, Daxos, Seize the Spotlight,
  Adaptive Automaton, Brass's Tunnel-Grinder, Valakut Exploration, March of Swirling Mist, Chainer, Renewed Solidarity, Twinning Staff, Mirror Box, Leyline of the
  Guildpact, Battle Angels of Tyr, The Aetherspark, Claim Jumper, Scheming Symmetry, Contagion Engine, Wedding Ring, Lazotep Quarry, Traveling Chocobo, Urabrask,
  Sheoldred, Commandeer, Jace's Archivist, Halo Fountain, Mutavault, Defense Grid, Anticausal Vestige. **Next: the freed cards, with `author-freed`, batch by batch
  from a fresh session; the remaining keys come after that queue is empty (the user's call, 2026-11-04).** Batches: B255 (2026-11-04: 134 of 150 authored, 16 still blocked,
  three on the new `effect:separate-exiled-cards-into-piles`, two on `effect:choose-from-revealed-hand-without-moving`, the rest one each; fixed piles naming "an opponent" too early).
  B256 (2026-11-04, not `author-freed`: the scaffolder over the whole snapshot, every finished card reviewed: 373 of 383 authored, 10 still blocked, three on the new
  `effect:text-change-token-colors`, two on the mana-ability discard cost, the rest one each; 19 need keys its review showed already run marked built). B257 (2026-11-04: 125 of 150 authored, 25 still blocked, six on `amount:attached-to-source-last-known`, two on `decision:damage-redirect-order`, the rest on keys of their own; agents of 20, 30, 40 and 60 cards, measured in `agent-batches.md`). B258 (2026-11-04: 135 of 150 authored, 15 still blocked, two on `filter:same-name-as-source-last-known`, the rest on keys of their own; agents of 50 and 100 cards; fixed a cast copy counting as a card played, a foretold card counted in exile, and each player's mill read between mills). B259 (2026-11-05: 111 of 150 authored, 39 still blocked, four on `effect:divided-total-reading-x`, the rest one each; agents of 75 and 74 cards and a blind reader; fixed a noncreature source's lifelink and deathtouch). B260 (2026-11-05: 125 of 150 authored, 25 still blocked, three on `filter:has-morph`, seven on new `mechanic:face-down` keys, two each on `filter:blocking-relation-of-target`, `effect:meld-enters-attacking` and `static:loyalty-twice-self-only`; fixed a graveyard return ignoring `enterAs.faceDown`; a cloud clone must be unshallowed first or `--stale` reads empty). B261 (2026-11-05: 102 of 150 authored, 48 still blocked on 43 new narrow keys — the most under `zone:graveyard-cast-permissions` (eleven cards: its permission covers only a plain cast of one card) and `static:grant-static-ability` (five: `grant-static` applies P/T and keywords but not a granted `costModification`, damage replacement, `combatTax` or equip), two each on `static:granted-static-replacement`, `zone:graveyard-play-once-shared-land-or-permanent` and `effect:loyalty-abilities-twice-this-turn`; fixed a card returned transformed and attached being judged as its front face, Vengeful Strangler). B262 (2026-11-05, frozen list F1: 94 of 131 authored, 37 still blocked on 36 new narrow keys, five under `effect:choices-by-other-players`, the rest one or two a family; Lurrus pulled for its X reading, `zone:graveyard-cast-mana-value-on-stack`). B265 (2026-11-05, list F4 of the parallel round: 80 of 133 authored, 53 still blocked on 40 new narrow keys and 9 existing ones — three on `trigger:aura-becomes-attached-to-permanent` (Bramble Elemental, Brood Keeper, Siona: `becomes-attached` is the Equipment's own view), two each on `amount:cards-put-on-library-this-way`, `replacement:enters-with-counter-via-static-graveyard-permission`, `static:attach-as-granted-equipment` and `cost:optional-life-additional-cost-for-spells`; fixed a look-and-choose's filter reading a bare `n: "x"` as 0 (Evershrike), a trigger for a player who left in the same event going on the stack (Valentin), and the fuzzer's random cast tapping no power for teamwork). B263 (2026-11-05, frozen list F2: 108 of 133 authored, 25 still blocked on 22 new narrow keys and three reused — three under `cost:mana-spending-rules` (white mana on X, two face-down-spell restrictions), two under `cost:choose-cards-as-cost`, the rest one each; agents of 67 and 66 cards and a blind reader; fixed a delayed "whenever … discard" watch with `perCard` firing with no trigger object (Pure Intentions), a `nextSpell` filter read without its source (`chosenName` never matched), and `choose-permanents` read without its source or X (Hand of Vecna's "equipped creature")). B264 (2026-11-05, frozen list F3: 111 of 135 authored, 24 still blocked on 22 new narrow keys and one open one, three under `zone:impulse-permission-options` (`playFromExile` takes no flash, additional cost or life payment), two each on `effect:search-finds-castable-this-turn` and `effect:face-down-linked-exile-source-controller-looks`, the rest one each; fixed `tap-all` and `return-to-hand-all` reading `isSource: false` without the effect's source, and the random answer to a choice of permanents naming a token stack only once). `--stale` 532; top-5000 4557/5000, commanders 468/500.
  **The queue is empty** (2026-11-05): its last 532 cards went in one parallel round of four cloud sessions, B262–B265 (393 authored, 139 still blocked on narrow keys; the round is in `COMPLETED.md`). **Next: the remaining need keys, with `build-family`.**
  **`/author-flagged overnight` ran 2026-11-07** (B274): 36 of the 95 flagged cards authored by twelve agents, Moonlit Meditation blocked (pausable token creation), the rest still flagged; `cards:needs -- --asap` lists them. **Need-key themes steps 1-6 done by 2026-11-08 (B275-B279)**: step 5 put every set of objects a card names on one `ObjectSetRef` (`engine/src/object-sets.ts`: what was done this way, a cost's objects, linked exile, the trigger's batch, what's attached to the source, remembered sets), taken by the aggregate, the filter (`inSet`), the share clauses and the one-object amounts; deleted the per-set shapes (nine `LastKnownRefs` fields, five `AmountRef`s, `sumOf` / `greatestOf`, `triggerBatch`, …); added the player aggregate `amongPlayers` and theme 15's captured context (a delayed ability keeps its creator's X, "that player" and `remember`ed sets); and authored 19 cards (the four flagged ones unflagged). `--stale` holds 51 cards for `author-freed` (the 33 steps 2-4 left, and 18 step 5's keys freed: Balancing Act, Captain America, Liberator, Coin of Fate, Cryptic Gateway, Jhoira of the Ghitu, Meek Attack, Osgir, Phyrexian Devourer, Restore Balance, Saheeli's Lattice, Seize the Storm, Shagrat, Soulless One, Storm Elemental, Sunbird Standard, The Eagles Are Coming!, Whiplash, Wild Pair); 35 flagged cards wait. Step 6 (B280) did the cost pipeline and one `chooser` type. **Step 7's first piece landed 2026-11-08 (B281)**: one `ObjectRef` / `PlayerRef` algebra (`engine/src/refs.ts`), relational filter clauses that take them, 18 proving cards and 18 keys built. **Next: step 7's second piece, play permissions, "instead" replacements and combat records** (build-order item 9 of `docs/plans/need-key-themes.md`; the next batch is B282); what each step left unmoved is under its theme's *As built*.
  Key building resumed 2026-11-05 by `--by-rank`: Animate Dead and Necromancy (an Aura on a graveyard card, `swap-enchant`; six proving cards, Dance of the Dead and the three Fate Reforged "-form"s with them, so `--stale` stays at 0), then Bolas's Citadel, Archway of Innovation, Plumb the Forbidden, The Darkness Crystal (with Gisa), Valgavoth, Terror Eater and Carpet of Flowers (their own keys, `--stale` still 0), then Ugin, Eye of the Storms (with Chandra, Heart of Fire), The Eternal Wanderer, Malcolm, Alluring Scoundrel and Caduceus, Staff of Hermes. Then, 2026-11-06 (overnight, five agents, stopped early at the user's call): Shatterskull Smashing (re-landed with its fix), Defiler of Vigor, Skrelv's Hive, Norn's Annex, Summon: Fenrir, Winds of Abandon, The Last Agni Kai, Aven Interrupter, Inti, Thirst for Knowledge, Abundance, Temur Sabertooth, Mutational Advantage, Tempt with Bunnies and Wild Magic Surge. Then the first cards flagged Build ASAP (B270, 2026-11-06, `author-flagged`): Liliana of the Dark Realms, Dracogenesis, Planar Nexus and Aettir and Priwen; then the mill cards (B271: a `mills` trigger and `milledThisTurn` filter) Mirelurk Queen, The Wise Mothman and Tato Farmer; then B272 (`objectTargets`, `reveal-until-count`'s `measure: "mana-value"`, `notOwnedByController`): Dragonhawk, Fate's Tempest, Improvisation Capstone, Gonti, Night Minister and Animist's Awakening, with Tasha's Hideous Laughter; then B273 (`grant-graveyard-cast`'s milled cards and `play`, an `additional-land-drop` of any amount, `player-effect`'s `entersTapped`): Loading Zone, Tablet of Discovery and Nahiri's Lithoforming; **12 flagged cards still wait** (`cards:needs -- --asap`; Locke, Treasure Hunter and Squandered Resources were looked at in B273 and need more than their records' one key suggests), and come first in `--by-rank`. **`--stale` has 15 for `author-freed`** (Defiler of Faith, Flesh and Instinct; Chaotic Transformation; Primitive Justice and Rooftop Storm, whose key turned out to be built already; the mill keys' Glowing One, Infesting Radroach, Screeching Scorchbeast, The Master, Transcendent and Zellix; B272's Dream Harvest and Over the Top; and B273's Due Respect and Pir, Imaginative Rascal). Next by rank: Rise of the Witch-king, Quartzwood Crasher, The Council of Four, Emeria Shepherd, Mycosynth Lattice.
  Narrow keys `author-freed` should give, from that last run's reports: Liberated Livestock (Auras onto each token), Splintering Wind (its token's cumulative upkeep and
  leave trigger), Cait, Cage Brawler (two simultaneous discards; no scope names "you and defending player"), The Last Agni Kai ("until end of turn" mana keeping), Curse of
  Shaken Faith (other needs), Sudden Substitution (an exchange), Chef's Kiss (a random retarget), March of Burgeoning Life and March of Reckless Joy (their own effects). To
  check, likely authorable: Invert Polarity, Foreboding Steamboat, Last Chance, Aang, Airbending Master (airbend and upkeep lines unread).
  **The re-attempt (B294, 2026-11-09):** all 245 cards still missing from the top 5,000 and the top 500 commanders, read against today's vocabulary: 120 authored, 125 blocked on 124 narrow keys (only `effect:additional-beginning-phase` serves two). So about half the blocker records were out of date. 10 of the keys are new; the rest were already true. Top 5,000: 4,885 of 5,000 (116 authored here); commanders 488 of 500. The queue (`--stale`) stays empty.
  **The queue emptied again 2026-11-09 (B293):** the 20 cards theme 15 and the last engine gaps freed, 19 authored (Forth Eorlingas!, Skirge Familiar, Screeching Scorchbeast, Xira, Evil Twin, Callidus Assassin, Human Torch, ...), Sanctum Prelate blocked (`static:choose-any-number-on-enter`). What comes next is in `docs/plans/after-the-themes.md`.
  **The freed queue is empty (B291, 2026-11-09):** the last 145 cards, 109 authored and 36 blocked on 32 narrow keys (`effect:player-cant-gain-life-bound` for Screaming Nemesis, Stigma Lasher and Flames of the Blood Hand; `amount:scavenge-power-in-graveyard`, `trigger:becomes-crewed-first-time` and `filter:directly-above-in-graveyard` two each). `cards:needs -- --stale` lists nothing until more keys land, so theme 15 and then `build-family` are next. Tonight's gap agents then authored 12 of those 36 (`COMPLETED.md`, Engine rules gaps).

  - **Or: more cards, in EDHREC rank order** (the `author-top-cards` skill; the priority 2026-10-13
  to 2026-10-14). `npm run cards:needs -w engine -- --next 60` lists the next
  untriaged cards by rank: rank 8207 on (batch 148 took 7949–8197). Batches run 4-5 agents, ~30 cards each, with the
  leading features built alongside in worktrees. The nine other starter precons' 4 stand-ins
  (`engine/data/sweep-3/PC-*.json`) go as their originals land.
  - **Build what blocks the most.** Every card triaged so far needs engine work. **Next:**
  banding (`keyword:banding` — 36, every one on nothing else, 2026-10-23; rule 702.22, and the
  multi-blocking line under the oldest-first walk below), now "until end of turn, whenever …" is
  built (batch 147). Before it
  (`npm run cards:needs -w engine -- --rank`, cards waiting and fully unblocked, 2026-10-16):
  `cost:remove-counters-from-chosen` (21, 14), `effect:effect-on-enchanted-permanent` (21, 16),
  `decision:variable-target-count` (19, 15), `decision:owner-chooses-top-or-bottom` (19, 18),
  `effect:attach-extensions` (18, 11), `zone:graveyard-cast-permissions` (16, 10). Its
  sibling `cost:remove-counter-any-kind` ("Remove a counter from this creature", any kind — 9,
  seven of them Lorwyn Eclipsed's) needs the player to choose which counters when there are
  several kinds, so it's a new decision; build the two together. Also at five now:
  `decision:owner-chooses-top-or-bottom` — the target's owner chooses top or bottom of their
  library (eleven cards now: Trickster's Stratagem, Run Behind, Lost Days, Ice Magic, …), and
  `effect:effect-on-enchanted-permanent` (sixteen: an Aura's host named in an effect). Excess
  damage is built; of its cards, Bolg of the North waits on reading a creature sacrificed as a
  `may` resolves from its reflexive trigger, Violent Echoes on empower, Fall of Cair Andros on an
  excess-damage trigger
  (`neededCards-features.md`, "Open: the card backlog"; the cheap recurring blockers are in
  `docs/card-blockers.md`, "Open leads"). The recheck list of cards whose recorded needs have
  all been built is `cards:needs -- --stale` (High Score, Winding Constrictor, Pir, Solid
  Ground and Doc Samson after the additive counters each need more).
  - **Need-key audit, after the set walk's first pass** (the user's call, 2026-10-21): sort every
  need key the blocked records use into "already expressible" (an authoring agent missed a
  shape — author the card), "a small extension of an existing effect" (an option, a field or an
  `-all` form — e.g. `effect:return-commanders-to-command-zone` is `put-in-command-zone` in an
  `-all` form, Mass Diminish's `animate-all` lacks only `controlledByTarget`, Vengeful Warchief's
  `loses-life` lacks only the `firstTimeEachTurn` `gains-life` has), and "a real feature"; merge
  near-duplicate keys (B121 proposed `replacement:dies-exile-with-counter` beside the existing
  `replacement:die-exile-with-counter`). `cards:needs -- --stale` finds only needs later built,
  not ones keyed wrong from the start.

- **Top cards by rank: ranks 12,838–15,470** (2026-11-12, B309): one `card-author` agent beside B308's features, 44 of 60 authored (Tadeas, Gregor, Thorin, Stardew Valley, Mathise, Azula, Ruthless Firebender, Grim Giganotosaurus, Soundwave, Lara Croft, …), no engine code. Left (`B309.json`): seven Attraction cards and Malik (majors), and eight small keys not yet built (Embiggen, Flamewar, Arcee, Wan Shi Tong, Blaster, Xenosquirrels, Bamboozling Beeble, The Fourteenth Doctor).
- **Top cards by rank, built first: ranks 10,246–12,810** (2026-11-12, B308): the first batch under `author-top-cards`' new rule (build the features a card needs, ask only about majors). 52 of 60 authored: 47 by one `card-author` agent (Special Move, Casal, Exploding Barrel, Desperate Plea, Gisa's Favorite Shovel, Goldbug, Jetfire, Katara's Reversal, Pair o' Dice Lost, Ellie, …) and five on new engine code — Raphael, Tag Team Tough (`firstTimeEachTurn` now counts `deals-combat-damage-to-player`, per creature from the journal), Lucy MacLean (an `other` slot `than: "trigger-object-controller"`), The Ghoul, Gunslinger (`target-is-you`), Megatron (the `this-way` word `"transformed"`, and `excessToController.then`), and Dimension X Pizzasaur on what was there (`this-way` counters-put). Left (`B308.json`): Exchange of Words and "Lifetime" Pass Holder (majors the user deferred: text-box exchange, Attractions), Starlight Spectacular (a new ordering decision — ask), and five small ones not reached: Prowl, Ian Malcolm, Priority Boarding, Reckless Blaze, Cyclonus.
- **Mystery Booster Commander's conjure cards** (2026-11-12, B307): the `conjure` effect on MTG Arena's definition (the user's call — the Comprehensive Rules have no conjure): a new card, not a token, owned by its conjurer, into a hand, a library or onto the battlefield (attached, for an Aura), made outside the game and moved in. `grant-keyword`'s `perpetually` (Arena's too): a `perpetual` modifier `moveObject` keeps. A triggered ability's `triggersOnlyOnce` ("this ability triggers only once"), kept for the game in the journal (`triggeredOnceEver`). Ten cards: Oracle of the Alpha, the five Collectors, Perforator Crocodile, Overcooked, Case of the Lost Witness, Euru. MBC's only card left is Jeweled Amulet (a reprint; `stat:note-mana-type`).
- **Mystery Booster Commander finished: Miss Highwater** (2026-11-12, B306): a `contract` player counter (and its chip on the player panel); `deals-combat-damage-to-player`'s `toPlayerIf`, asked of the damaged player as it triggers; a delayed watch's `byPlayer` now also narrows a `player-lost` event, whose trigger records "the permanents they controlled" as its batch as the loss is announced (`withLoserPermanents`, before they leave the game, 800.4a); `create-token-copy`'s `ofMatching` keeps the artifacts and creatures of it; `player-counters`' `asTheyLeave` reads the losing player. A delayed "whenever" trigger's "if" is now asked with the event's references, as its resolution will ask it. **MBC: all 60 Commander-legal first printings `cards:sets` counts are in.** Not counted there and still out: the ten conjure cards (Case of the Lost Witness, the five Collectors, Euru, Oracle of the Alpha, Overcooked, Perforator Crocodile — B269's `effect:conjure`, a digital-only mechanic the Comprehensive Rules don't define; Pearl Collector also needs "perpetually") and Jeweled Amulet (a reprint; `stat:note-mana-type`).
- **Mystery Booster Commander: Yume, Chronicler of Valor** (2026-11-12, B305): a static's `assistFirstSpellOfYourTurns` gives assist (rule 702.132, already built) to the first spell its controller casts on their turn (`Game.spellHasAssist`); the spell records who helped pay (`GameObject.assistedBy`), read as the `assisted` filter clause and the `{ assistantOf }` player. MBC now 59 of 60.
- **Mystery Booster Commander: The Unluckiest Planeswalker, Itazura** (2026-11-12, B304): no new engine code — the −3's "for each Aura attached to you, attach it to an opponent of your choice" is `for-each-permanent` with `choose-opponent`'s `"that-player"` as the host, and Itazura's secret numbers are Wheel of Misfortune's secret `vote`, the opponent then casting through `cast-now`'s `by`. MBC now 58 of 60.
- **Mystery Booster Commander: Chira, All In** (2026-11-12, B303): an `acted-at-random` event once per instruction — a random discard, targets selected at random (`randomTargets`), a mode chosen at random (`pickAtRandom`), a coin flip (`flipCoinOutcomes`), a dice roll — and its `acts-at-random` trigger row. MBC now 56 of 60.
- **Mystery Booster Commander: The Madcap Jester, Massimo** (2026-11-12, B302): `cards-put-into-exile` names `byEffectOf`, the controller of the spell or ability resolving, and `put-into-exile` triggers take it and record their batch (`"trigger-batch"`, "those cards") — The Madcap Jester; `grant-triggered` takes a `remember`, captured as it grants and handed to each firing as `{ remembered }`, so a granted ability names the card its granter exiled — Massimo, the Magician. MBC now 55 of 60.
- **Mystery Booster Commander: Matoc, Sahir, Glava, The Muckslinger Gang** (2026-11-12, B301): `outsideBattlefield`'s `grantPt`, layer 7c for your creature cards off the battlefield and your creature spells (The Muckslinger Gang); `deals-damage`'s `anyRecipientExactly` (once per damage event, if some recipient was dealt exactly N — Matoc, Lavamancer); `loses-life`'s `byEffectOf` and `exactly`, on a `life-changed` event that now names the controller of the spell or ability whose effect caused a loss (rule 119.3 — Sahir, Visitor in Darkness, its two events one ability through `sameAbilityAs`); the `set-x` effect for the triggering spell or ability (Glava, Five-Advents Mage). MBC now 53 of 60.
- **Mystery Booster Commander, four more** (2026-11-12, B300): `cost:unless-combined-costs` built as an `unless` option `{ allOf }` (offered only when every part can be done, rule 118.3; Tresserhorn's Lord, Returned) and `effect:create-aura-token-attached-to-player` as `create-token`'s `attachedTo` taking a player slot (rule 303.4; Selenia, the Cursed Heart and its Curse token). Venser, Visionary Traveler and Flitwing, Lyev Detective needed nothing new (`not: { castFrom: "hand" }` reads an entering creature; Moonlit Meditation's may-replacement). MBC now 49 of 60; left: Massimo, The Muckslinger Gang, Yume, The Madcap Jester, Itazura, The Unluckiest Planeswalker, Chira, Miss Highwater, Glava, Sahir, Matoc.
- **Mystery Booster Commander's Rulebreaker** (2026-11-12, B299): `mechanic:rulebreaker` built as a declarative `rulebreaker` card field read only by deck validation (off-identity card kinds, Tolabow's one extra colour for instants and sorceries, Whtz's no maximum size; the deck builder's identity filter follows it), and `condition:starting-deck-size` on `PlayerState.startingDeckSize`. Seven MBC commanders authored: The Everforger, Maular, Grizzlegom, Seluma, Valko Indorian, Tolabow, Whtz. MBC now 45 of 60; The Unluckiest Planeswalker's Rulebreaker is built but it waits on Auras attached to players.
- **The rank goal's small list, first overnight run** (2026-11-11, `/build-family overnight`, 30 agents of two or three units, four at once; the commits after `657f2f0f3` on `main`): 92 need keys built, one a unit, best-ranked card first, and 101 cards authored on them, ranks 4,961 to 9,070 (Timeline Culler, Professor Hojo, Teyo, Akroma Vision of Ixidor, Trinisphere, Karn Scion of Urza, Archangel Elspeth, Kira, Finale of Promise, Crypt Rats, Mind Grind, Vexing Shusher, Kaya the Inexorable, Urza Lord Protector and Mishra Claimed by Gix with their melded faces, Sidisi Regent of the Mire, Phyrexian Unlife, Archon of Coronation, Elsha of the Infinite, Emergent Ultimatum, Desertion, Kaito Dancing Shadow, …). Each key is one general field, amount, filter clause or trigger event with its own test file, a scaffolder template and its `built` entry; about one unit in five needed no engine code (Viewpoint Synchronization, Tangled Colony, Chaos Defiler, Undead Alchemist, Asmodeus, Canoptek Wraith, Curse of Fool's Wisdom, Azula, Primordial Mist, Emergent Ultimatum, Protection Racket). Re-sized to major, not built: Kamahl's Will (an any-number target group ahead of a later mode's target), Soulfire Eruption (targets handled in turn order, ordered as it resolves; re-keyed) and Spectral Searchlight (a mana ability that stops for two decisions, one another player's). Seven full verifies and five Playwright passes alongside; the per-feature detail is in `engine/src/cards/neededCards-features.md`'s 2026-11-11 entries. `cards:goal`: 383 left before, 285 after.
- **Blocked cards re-attempted by rank, to rank 10,000: the other 292** (2026-11-11, B298; four agents of 73): 100 authored with no engine code (Hive Mind, Painter's Servant, Fork, Niv-Mizzet Reborn, Mizzix of the Izmagnus, Kethis, Azor's Gateway, Alesha Who Smiles at Death, Epic Experiment, Confusion in the Ranks, ...), 87 tested on the clause that blocked them; 192 still blocked, each record sized (about 40 major). With B296 and B297, 161 cards from 429 re-read. `cards:goal` (`scripts/rank-goal.mjs`) lists what's left to a rank with keys and sizes.
- **Blocked cards re-attempted by rank, toward rank 10,000: the first 75** (2026-11-11, B297): ranks 4,938-5,915, one agent writing each card or recording why not. 33 authored with no engine code (Wakka, Relentless Dead, Gale, Tend the Pests, Yasharn, Serra the Benevolent, Thada Adel, Ephara, Price of Glory, Nissa of Shadowed Boughs, ...); 42 still blocked, each record now sized: 35 small, 7 major (Gideon's Sacrifice, Fblthp, Share the Spoils, Cosima, Perplexing Chimera, Chef's Kiss, Karn Living Legacy). 292 candidates left to rank 10,000 (`stage-rank.mjs`'s rule: a record older than B291, or none).
- **Blocked cards re-read against today's vocabulary, first batch** (2026-11-10, B296): a read-only pass over 194 old records judged 62 authorable; one agent, stopped at 31 of them, authored 28 (Pox, Hypergenesis, Yennett, Obosh, Sage of Hours, Vraska the Silencer, Quicksilver Fountain, Namor the Sub-Mariner, Bloodthirsty Adversary, ...) with no engine code. Auron, Gimli and Lonis failed their tests and stay blocked, two on new keys (`condition:creatures-died-this-turn-count-in-static`, `cost:sacrifice-x-of-token-stack`). The other 31 judged authorable are untried; the verdicts are in `engine/.cache/comb/` on the PC only.

- **Marvel: Darkhold Destiny's previews (MDD 7, MDC 1) and Mystery Booster Commander Edition (MBC
  69) whole: 42 of 77 new cards authored** (2026-11-06, batch 269; `engine/data/sweep-3/B269.json`)
  — one card-author agent of 70 and the lead's seven the scaffolder finished. 35 blocked: nine on
  conjure (`effect:conjure`, digital-only and not in the Comprehensive Rules, so not built), eight
  rulebreaker commanders (`mechanic:rulebreaker`), the rest on narrow new keys.
- **Star Trek Commander (TRC) whole, from its previews: 158 of 172 new cards authored** (2026-11-06,
  batch 268; `engine/data/sweep-3/B268.json`) — three card-author agents of 55, 55 and 56 and the
  lead, who built assimilate alongside them (`EnterTypes.setSubtypes`, `ASSIMILATE`, a scaffolder
  template; The Borg Queen, Borg Queen, Perfection Manifest, Assimilation Assessor, Assimilate the
  Wounded, and TRK's Death Is Irrelevant) and regenerated the creature-type catalog (27 Star Trek
  types were missing, so Federation undercounted). 13 blocked; Worf, Chief Tactical Officer and
  Jean-Luc Picard, Luminary wait for the post-release snapshot.
- **Star Trek (TRK) whole, from its previews: 263 of 294 new cards authored** (2026-11-06, batches 266-267; `engine/data/sweep-3/B266.json`, `B267.json`) — batch 266 the top 120 by rank and the cards Beam me up and face a dilemma unlocked (114 authored, the two mechanics built), batch 267 the other 162 (149 authored, with a fix to Federation's creature-type count: a creature with any creature type counted as a changeling). 31 blocked, `mechanic:assimilate` the most (two cards here, most of TRC's Borg). The walk goes on with Star Trek Commander (TRC).
- **The freed-cards queue emptied in one parallel round, B262–B265: 393 of 532 authored** (2026-11-05, `6e9b85d01` froze the lists) — the 532 cards `cards:needs -- --stale` listed, frozen in its order into `engine/data/freed/F1.txt` … `F4.txt` and worked by four cloud sessions under `author-freed`, coordinated with `author-walks-parallel`'s recheck-round shape and the landing lock (on for the round, off again after): F1 → B262 (94 of 131), F2 → B263 (108 of 133), F3 → B264 (111 of 135), F4 → B265 (80 of 133); 139 still blocked on narrow keys. Started 19:51 UTC, all four on `main` by 23:30. `--stale` lists nothing afterwards.
- **Batch 264, the freed cards of frozen list F3: 111 of 135 authored** (2026-11-05, `4701cc60e` and the batch's card commits) — the cards freed by the families built 2026-11-02 and 2026-11-03 (random permanents, no maximum hand size, searches to exile, set types, secret choices, odd or even, emblems granting abilities, face-down looks), among them Ancient Silver Dragon, The Nipton Lottery, Thanos, the Mad Titan, Arlinn Kord, Teferi, Temporal Pilgrim and Urza, Lord High Artificer. `tap-all` and `return-to-hand-all` now read their filter with the effect's source, so `isSource: false` spares it; the random answer to a choice of permanents names a token stack once per token (the situation fuzzer stopped on Tidal Terror's "tap two" over a stack). 24 go back on 22 narrow keys and one open one.
- **Batch 263, the freed cards' frozen list F2: 108 of 133 authored** (2026-11-05, `9b9c7cb98`, `4ac55fcb5`, `ca99402e8`, `593e0371f`) — the P/T-per-amount, grant-outside-the-battlefield, enchanted-player, target-player, damaged-by-source, impulse, token-copy, attack-batch, additional-cost, mana-spending and animate-all families, among them Necropotence, Huntmaster of the Fells, Narset Transcendent, Sliver Gravemother, Tamiyo, Inquisitive Student and Gwen Stacy. Three engine fixes: a delayed "this turn, whenever … causes you to discard" watch with `perCard` now fires once per card with that card as its trigger object (Pure Intentions); a `nextSpell` delayed trigger reads its filter with its source, so `chosenName` matches; `choose-permanents` reads its filter with its source and X, so `hostOfSource` matches (Hand of Vecna). 25 go back on narrow keys (22 new).
- **Batch 265, list F4 of the freed cards' parallel round: 80 of 133 authored** (2026-11-05) — the cards the built need-key families freed, among them Gideon Jura, Nicol Bolas, God-Pharaoh, Leovold, Emissary of Trest, Jace, Vryn's Prodigy, Jace Reawakened, Kianne // Imbraham, Valentin // Lisette and two Rooms. A look-and-choose's filter now reads a bare `n: "x"` as the resolution's X (`filterAtX`; it read 0: Evershrike), and what triggers for a player who left the game in the same event never goes on the stack (rule 800.4a: Valentin's "when you do" as its controller lost). 53 go back on 40 new narrow keys and 9 existing ones.
- **Batch 262, frozen freed list F1: 94 of 131 authored** (2026-11-05, `46f589c1c`, `38a47234a`) — the parallel round's first list (`engine/data/freed/F1.txt`): companions, any-number-of-copies decks, opponents-may-activate, revealed-hand discards, reveal-until counts, skipped turns, blocked-this-turn filters, pack tactics and the rest. Ral, Monsoon Mage, Yorion, Gyruda, Memory Vessel, Mind Funeral, Saheeli, the Gifted. 37 still blocked on 36 new narrow keys (`B262.json`); Lurrus pulled (`zone:graveyard-cast-mana-value-on-stack`).
- **Batch 261, the next of the freed cards: 102 of 150 authored** (2026-11-05, `200483848`, `335a0daf6`, `7aa19c9f1`, `0fa7a0deb`) — the static-grant, graveyard-cast, cost-modification, emblem, look-and-choose, life-total and exile-until families, among them Korvold, Gleeful Glutton, Wrenn and Seven, Kindred Discovery, Elspeth Resplendent and Urza's Sylex. A card returned transformed and attached is now judged as its back face (rule 712.14: Vengeful Strangler returns as the Aura Strangling Grasp). 48 go back on 43 narrow keys.
- **Batch 260, the next of the freed cards: 125 of 150 authored** (2026-11-05, `f4fb7ab23`, `f13d7efee`, `c6fc81e75`, `2c3b28559`, `bd10ab3bd`) — the random-pick, counter-removal, restriction, search-destination, flash-condition, base-P/T, graveyard-shuffle, blocking-relation, shared-type, face-down, enlist, assist, meld and turn-stat families, among them Liliana, Death's Majesty, Glissa Sunslayer, Heartless Act, Niv-Mizzet, Guildpact and Whisperwood Elemental. A return from graveyards now puts its cards face down when its `enterAs` says so (rule 708.3; both battlefield paths read only the types). 25 go back on narrow keys.
- **Batch 259, the next of the freed cards: 111 of 150 authored** (2026-11-05, `282b14057`, `eefa1107d`) — the loyalty-X, energy, naming, aggregate and each-permanent-deals-damage families' cards, among them Ugin, the Spirit Dragon, Demonic Consultation, Kraven's Last Hunt and Sorin, Vengeful Bloodlord. A source's lifelink and deathtouch now work on any source, not only a creature (rules 702.15b, 702.2b). 39 go back on narrow keys.
- **Batch 258, the next of the freed cards: 135 of 150 authored** (2026-11-04, `a4c154886`, `cd2c3a27e`, `26dec2625`) — the outside-the-game, repeat-modes, skip-draw, shuffle-hand-and-graveyard and
  look-and-choose-target families, among them Jace, the Mind Sculptor, Vendilion Clique, Price of Progress and Time Spiral. By agents of 50 and 100 cards: the 100 went a third
  untested, measured in `agent-batches.md`. Fixed with it: a cast copy no longer counts as a card played (12 pool cards), a foretold card no longer counts in an exile aggregate, and
  "each player mills" reads every number first.
- **Batch 257, the next of the freed cards: 125 of 150 authored** (2026-11-04, `7044d47f1`, `a5cffa774`) — the attack-restriction, chosen-by-other-player, dealt-damage-dies,
  per-player condition, on-resolution choice, choose-permanent and per-player count families, among them The Abyss, Oona, Queen of the Fae, Vampiric Sliver
  and Ajani, Strength of the Pride. By agents of 20, 30, 40 and 60 cards: the largest cost least per card, and a blind review found no more wrong in its share.
- **Batch 256, the scaffolder over the whole snapshot: 373 of 383 authored** (2026-11-04, `6e68c6096`, `b056d7d6a`) — every Commander-legal
  card the parser reads whole, each reviewed against its Oracle text and rulings, among them Yawgmoth's Will, Gisela and Bruna, Terminus and
  Time Reversal. Fixed with it: the scaffolder's emitter dropped 14 fields the parser had read (`exileOnResolve`, `castOnlyIf`, `moreCycling`, …).
  19 need keys the review showed already run marked built. Detail in `docs/card-blockers.md`.
- **Batch 255, the first of the freed cards: 134 of 150 authored** (2026-11-04, `7e508b2fc`, `77fcd18d7`) — the oldest of
  `cards:needs -- --stale`: switch-pt, piles, hand-exile, its-controller draws and discards, chosen-player and per-player counts,
  among them Wishclaw Talisman, Palantír of Orthanc, Stuffy Doll, The Black Gate and Tataru Taru. 43 as the scaffolder finished
  them, 91 by six `card-author` agents. Fixed with it: `separate-into-piles`' `"an-opponent"`, naming the opponent after the reveal
  and, for a chooser, after the piles (rule 608.2c), which every "an opponent" pile card had asked first at three players or more;
  and a `cast-spell` trigger's `who: "chosen-player"`, which never fired.
- **The need-key recheck: 44 keys, 49 cards** (2026-11-02, `da62c56c7`, `34c4a2709`) — re-reading the open keys whose notes
  claim the vocabulary lacks something. No engine change, each run on a real card in `need-key-recheck.test.ts`:
  effect:search-to-linked-exile, effect:exile-all-hands, effect:token-copy-each-of-target-players,
  condition:blocked-creature-filter, effect:return-linked-filter, effect:move-counters-from-all,
  effect:return-commanders-to-command-zone, effect:populate-x-times, effect:restrict-dealt-damage-this-way,
  effect:become-copy-filter-except-source, static:trigger-doubler-exclude-self, trigger:counters-put-other,
  trigger:turned-face-up-other, condition:you-have-most-life-trigger-condition, trigger:battalion,
  effect:damage-all-controller-of-target, effect:add-counter-equipped-creature, amount:cards-in-target-player-hand,
  amount:cards-in-hand-of-target-controller, effect:exile-graveyard-of-trigger-object-controller,
  trigger:attack-trigger-defender-controls-count, effect:search-to-exile-then-cast, effect:prohibit-cast-chosen-color,
  condition:attacking-alone-condition, condition:trigger-condition-casters-turn,
  effect:scope-opponents-who-lost-life-this-turn, effect:prevent-combat-damage-by-chosen-creature,
  effect:prevent-combat-damage-by-target-players-creatures, effect:prohibit-controller-of-target,
  effect:chosen-hand-card-shuffle-into-library, effect:search-different-names, filter:graveyard-choice-other-than-source,
  static:cant-attack-lacking-either-keyword. On seven small general reads: effect:energy-count-amount,
  condition:no-abilities-filter, filter:static-affects-by-power, static:pt-filtered-static,
  condition:filter-shares-creature-type-with-source, effect:player-no-max-hand-size-for-game,
  static:players-no-max-hand-size, effect:no-max-hand-size-until-your-next-turn, static:granted-no-max-hand-size,
  effect:random-permanent, condition:opponent-hand-size.
- **Need-keys Phase 2: attack triggers narrowed by attackers and the player attacked** (2026-11-02,
  `fe5078a6c`; `trigger:attacks-player-filter`, `trigger:creature-attacks-enchanted-player`) — `attacks-player`'s
  `filter`, still once per player, and `attacks`' `attackedPlayer`, once per creature and never a
  creature attacking that player's planeswalker (rule 508.3a). Attuma, Atlantean Warlord, Curse of
  Predation, Curse of the Forsaken; 5 more cards freed.
- **Need-keys Phase 2: a reflexive ability naming what its parent made or targeted** (2026-11-02,
  `2effb9a13`; `effect:reflexive-refers-to-creating-objects`, `effect:reflexive-refers-to-parent-target`,
  `effect:reflexive-trigger-outer-target`) — `reflexive-trigger`'s `about`, read as it triggers and
  followed as its trigger object (rules 603.12, 400.7); a bot reads an `about` slot by what the ability
  does to it. Dáin Ironfoot, Back for More, Curse of the Werefox, Forum Filibuster, Behemoth of Vault 0;
  4 more cards freed.
- **Need-keys Phase 2: acting from the hand while you could mulligan** (2026-11-01, `3554c77d6`;
  `mechanic:leyline-opening-hand`, `mechanic:mulligan-hand-ability`) — rule 103.5b's `mulliganHandAbility`, a
  third action on the `mulligan` decision; rule 103.5's zero-hand floor (`mustKeep`), closing a soft-lock past
  seven mulligans; the builder's `ScenarioSpec.openingHands`. Serum Powder, Providence, Leyline Axe, Devourer
  of Destiny.
- **Need-keys Phase 2: a discard an opponent's spell or ability caused** (2026-11-01, `58eb5998f`;
  `replacement:discarded-by-opponent-to-battlefield`, `trigger:discarded-by-opponent-effect`). Obstinate
  Baloth, Dodecapod, Quagnoth, Spiritual Focus.
- **Need-keys Phase 2: join forces and life bidding** (2026-11-01, `fb86c138e`; `effect:life-bidding`,
  `mechanic:join-forces`) — `players-pay-any-amount`, `bid-life`, no new decision kind. Minds Aglow, Alliance
  of Arms, Mana-Charged Dragon, Liege of the Hollows, Plague of Vermin, Illicit Auction, Pain's Reward, Mages'
  Contest.
- **Need-keys Phase 2: what a permanent has dealt damage to** (2026-11-01, `6faf982be`;
  `stat:filter-dealt-damage-this-turn`, `stat:filter-dealt-damage-to-you-this-turn` and three more) —
  `GameObject.dealtDamage`, the `dealtDamageThisTurn` filter, the `self-hasnt-dealt-damage` condition.
  Reciprocate, Retaliate, Spear of Heliod, Restore the Peace, Red Guardian, Karakyk Guardian, Ruric Thar, Soul
  Collector, Witch-king.
- **Need-keys Phase 2: token creation's replacements planned as one event** (2026-11-01, `ab972f7cb`;
  `replacement:token-creation-add-extra`, `replacement:artifact-tokens-instead`,
  `replacement:token-creation-substitute-replacement` and one-of-each) — `token-replacements.ts`,
  `plusOneToken`, `tokensInstead`, `oneOfEach`, `ofTokens`; `tokenCreationMultiplier` counts a stack's copies,
  capped at 1000. Xorn, Stridehangar Automaton, Tippy-Toe, Queen Allenal, Draconic Visitor, Fisher's Talent,
  Academy Manufactor.
- **Need-keys Phase 2: exchanges with a life total** (2026-11-01, `ad7ae3cdf`; `effect:exchange-life-power`,
  `effect:exchange-life-totals`) — `exchange-life-totals`, `exchange-life-stat` (was `exchange-life-toughness`),
  the `{ lifeDifference }` amount, `player-compare`'s `within` (119.7, 119.8). Evra, Mirror Universe, Soul
  Conduit, Mister Negative, Psychic Transfer, Profane Transfusion.
- **Need-keys Phase 2: choices kept and the rest destroyed** (2026-11-01, `e66a1bd9e`;
  `effect:destroy-all-except-chosen`, `effect:each-player-chooses-destroy-rest`) — `vote` for a permanent
  takes `count`, `upTo` (replacing `upToOne`) and `keep`; `startingWith`'s `"you-then-active-player"`; `thisWay:
  "chosen"` reads votes too. Divine Reckoning, Duneblast, Mount Doom, Fall of the First Civilization, Fortunate
  Few, Druid of Purification.
- **Need-keys Phase 2: limits on how many creatures attack or block** (2026-11-01, `b5fb71223`;
  `static:attack-limit`, `static:max-attackers-blockers`) — `attackLimit`, `blockLimit`, the `limit-blockers`
  effect, `combat/limits.ts`. Crawlspace, Silent Arbiter, Caverns of Despair, Dueling Grounds, Tomik, Mirri.
- **Need-keys Phase 2: ending the turn and the combat phase** (2026-11-01, `fead394c2`;
  `effect:end-the-turn`, `effect:end-the-combat-phase`) — rule 724: the stack exiled uncountered, on to
  cleanup, or to the next phase. Time Stop, Ultima, Glorious End, Obeka Brute Chronologist, Mandate of Peace.
- **Need-keys Phase 2: free casts with a limit** (2026-11-01, `822249c08`, fix `cef9dee3c`, checks
  `506beb17c`; `cost:free-cast-from-hand-static`, `cost:free-cast-once-each-turn`) —
  `alternativeCostForSpells`' `fromZones` and `anyPlayer`, reaching `via: "library-top"` and any paid
  `cast-now`; its filter judged as the face cast. Omniscience, Omnipresence, Aluren, As Foretold, Vision,
  Zaffai, One with the Multiverse, Tlincalli Hunter.
- **Need-keys Phase 2: cycling's cost as a variant** (2026-11-01, `d42cb2264`; `cost:cycling-alt-cost`,
  `cost:cycling-x`) — `CyclingAbility.also` and `costText`, `{X}` in the cost, `alternativeCyclingCost`
  (`firstEachTurn`, `cardsCycledThisTurn`), `card-cycled.x` read as `triggerValue`. Street Wraith, Edge of
  Autumn, Gavi, New Perspectives, Shark Typhoon, Webstrike Elite, Rampaging War Mammoth.
- **Need-keys Phase 2: a number a player chooses** (2026-11-01, `c9c7b3300`; `decision:choose-number`,
  `cost:choose-number-additional`) — no new decision kind: `additionalCost.chooseNumber`, `vote`'s
  `for: { number }` open or secret with `{ votedNumber }`, `choose-value`'s `who`, `max` as an amount
  (`{ leastOf }`) and `remember`, the `"chosen-number"` CDA count, `sacrifice-all-but`'s amount and `who`.
  Liquid Fire, Wheel of Misfortune, Menacing Ogre, Choice of Damnations, Diminishing Returns, Shapeshifter,
  Volcano Hellion.
- **Need-keys Phase 2: an activated ability's own reduction, under a condition** (2026-11-01, `36ad5772b`;
  `cost:ability-cost-reduction-conditional`, `-conditional-colored`, `cost:ability-cost-modification-all-zones`,
  `static:ability-cost-increase-attached`). Flying Drone, Kami of Jealous Thirst, Esquire, Crown of Gondor,
  Razorlash, Hylda's Crown, Suppression Field, Oppressive Rays.
- **Need-keys Phase 2: more players an effect can name** (2026-11-01, `81ab84c1e`;
  `effect:player-scope-extensions`' top group, 11 keys) — a second target on the same player's permanent,
  `PlayerScope`'s `"attached-controller"`, the trigger controller's opponents. Fall of Kroog, Searing Blaze,
  Yosei, Mass Diminish, Gremlin Infestation, Observed Stasis, Standstill, Heartwood Storyteller, Bounty Board,
  Lavalanche, Ember Gale, Cruel Grimnarch, Plaguecrafter, Super Intelligence, Citadel Siege, Azog, Silumgar.
- **Need-keys Phase 2: when a spell may be cast or an ability activated** (2026-11-01, `18faa95cc`;
  `effect:cast-and-activate-restrictions`' top group, 13 keys) — flash for an extra cost (`kicker`'s
  `keyword: "flash"`), opponents may activate, bans on non-mana and loyalty abilities, as-though haste,
  loyalty twice, until-your-next-turn bans, sorcery timing for opponents, legendary sorcery,
  uncounterable-if, can't cast creature spells. Rout, Saproling Symbiosis, Harbinger of the Tides,
  Detention Vortex, The Immortal Sun, Overwhelming Splendor, Thousand-Year Elixir, Oath of Teferi, Reflector
  Mage, Single Combat, Teferi Time Raveler, Urza's Ruinous Blast, Exquisite Firecraft, Steel Golem.
- **Need-keys Phase 2: cost reductions read more and take more** (2026-11-01, `bd0b0c094`;
  `cost:cost-modification-extensions`' top group, 20 keys) — `CostReductionAmount`'s every counter, colours
  among, same name, source's or equipped power; self-coloured, domain and several conditions; target-keyed
  costs; died, sacrificed and energy this turn (`turnStat`'s `"energy-paid-or-lost"`); flashback reduced;
  by cast zone. Lumbering Megasloth, Wildvine Pummeler, Tamiyo's Logbook, Locket of Yesterdays, Gargantuan
  Leech, Khalni Hydra, Ertai's Scorn, Stormwing Entity, Assassin's Ink, Diregraf Rebirth, The Balrog, The
  Scarlet Witch, Visions of Glory, Gravebreaker Lamia, Brush Off, Dragon's Prey, Vanish into Eternity,
  Killian, Spellwild Ouphe, Battlefield Thaumaturge, Monastery Siege, Icefall Regent.
- **Need-keys Phase 2: pack tactics** (2026-11-01, `9107d724b`; `keyword:pack-tactics`) — `TurnStat`'s
  `"power-attacked-with-this-combat"`, recorded at declaration. Gnoll Hunter, Targ Nar, Battle Cry Goblin.
- **Need-keys Phase 2: skipping a turn, and scoped extra turns** (2026-11-01, `767fc5e70`;
  `effect:skip-next-turn`, `effect:extra-turn-scoped-effects`, `condition:extra-turn`) — `skip-turn`
  (`PlayerState.turnsToSkip`, extra turns too, 614.10a), `take-extra-turn`'s `thatTurn`, the
  `"this-turn-end-step"` delayed timing. Meditate, Eater of Days, Wormfang Manta, Warrior's Oath, Chance for
  Glory, Alchemist's Gambit, Medomai the Ageless.
- **Need-keys Phase 2: untargeted damage to the ability's own source** (2026-11-01, `9b205b0bd`;
  `effect:damage-to-source`) — `damage`'s `target: "source"`; the scaffolder reads coin flips too. Psionic
  Entity, Psionic Sliver, Goblin Bangchuckers, Goblin Tinkerer.
- **Need-keys Phase 2: a filter matching an object named like another** (2026-11-01, `5a5373d16`;
  `filter:same-name-as-card-in-graveyard`, `filter:same-name-as-trigger-object`,
  `filter:same-name-as-another-permanent`, `filter:same-name-as-card-in-casters-graveyard`,
  `keyword:imprint-same-name`, partly) — `ShareReference`'s `{ graveyard, itsController? }`,
  `sameNameAsAnother`, `destroy-all`'s `exceptTriggerObject`; `nameForMatching` uses last-known names;
  bound names match either split half. Pyromancer Ascension, Bazaar of Wonders, Dragonlord Kolaghan,
  Remembrance, Verdant Succession, Eye of Singularity, Invader Parasite, Strata Scythe, Extraplanar Lens.
- **Need-keys Phase 2: reveal until a condition or a count** (2026-11-01, `cda9080f7`;
  `effect:reveal-until-count-exile`, `effect:reveal-until-rest-bottom-any-order`,
  `effect:reveal-until-rest-to-hand`, `effect:reveal-until-count-to-hand`,
  `effect:reveal-until-count-tapped`, `effect:reveal-until-rest-exile`, `effect:reveal-until-count`,
  partly) — a shared `RevealedCardsGo`, `thenKeepsTargets`; the any-order rest reuses `choose-from-zone`.
  Treasure Hunt, Erratic Explosion, Explosive Revelation, Erratic Mutation, Goblin Machinist, Fathom
  Trawl, Auspicious Starrix, Proteus Staff.
- **Need-keys Phase 2: a static ability on an emblem, read off the emblem** (2026-11-01, `e087f7f28`,
  `f72793849`, `30eb04604`; `effect:emblem-static-abilities`, `effect:emblem-no-max-hand-size`,
  `effect:emblem-instant-speed-loyalty`, `effect:emblem-play-from-graveyard`,
  `effect:emblem-free-cast-from-hand`) — `emblemStatics`, the emblem's object as source (114.2, 114.4);
  `discard`'s `atMost`. Elspeth Knight-Errant, Ajani Steadfast, Teferi Temporal Archmage, Tamiyo the Moon
  Sage, Gideon of the Trials, Jaya Ballard, Saheeli Filigree Master.
- **Need-keys Phase 2: amounts read from this turn's events** (2026-11-01, `d4da8b9e5`;
  `effect:counters-put-this-turn-stat`, `effect:total-mana-value-cast-this-turn`,
  `effect:turn-stat-cards-discarded`, `effect:turn-stat-counters-put`, `effect:turn-stat-lands-entered`,
  `effect:count-players-with-turn-history`, `effect:turn-stat-per-player-amount`,
  `amount:opponents-attacked-this-turn`) — `TurnHistory.countersPut`, the `countersPutThisTurn` amount
  and `counters-put-this-turn` condition, `castThisTurn`'s `total`/`other`, `turnStat`'s `who: "each"`,
  the `"opponents-attacked"` stat. Iridescent Hornbeetle, Fairgrounds Trumpeter, Lord Jyscal Guado, Call
  Forth the Tempest, The Raven Man, Dream Salvage, Hollow One, Bioengineered Future, Wound Reflection,
  Smuggler's Share, Militant Angel, Rose.
- **Need-keys Phase 2: a player's number against yours as a spell's sentence** (2026-11-01, `854249e10`;
  `condition:opponent-more-life`, `condition:you-more-life-than-an-opponent`,
  `condition:target-player-more-cards-in-hand-than-you`, `condition:target-player-more-life-than-you`,
  `amount:opponents-with-more-cards-in-hand`) — no engine code: `player-compare` and
  `countPlayers.where` already said it, so the scaffolder and pins. Linvala the Preserver, Glorious
  Enforcer, Pulse of the Forge, Pulse of the Dross, Wojek Investigator.
- **Need-keys Phase 2: costs that exile a chosen object** (2026-11-01, `d933185e3`;
  `cost:exile-card-from-hand`, `cost:exile-creature-cost`, `cost:exile-from-single-graveyard`,
  `cost:exile-spell-you-control`) — `exilesSacrifice`, `exileFromHand` (a mana ability waits for it,
  `thenManaAbility`), `singleGraveyard`, `exileSpell`. Food Chain, City of Shadows, Necrotic Fumes,
  Cadaverous Bloom, Night Soil, Nivmagus Elemental.
- **Need-keys Phase 2: alternative costs in life or a life change** (2026-11-01, `072a408ab`, checks
  `cbbb328e3`; `cost:alt-cost-opponent-gains-life`, `cost:alt-cost-pay-life-equal-mana-value`,
  `cost:alternative-cost-pay-life`) — `alternativeCost.othersGainLife`, `payLifeManaValue` on
  `alternativeCostForSpells`, `grant-spells-this-turn` and `impulse-exile`, `Game.alternativeCostsOf`
  with `altCostIndex` (a choice among them), kicker on alternative costs. Snuff Out, Invigorate, Reverent
  Silence, Demon of Fate's Design, Marshland Bloodcaster, Inside Information.
- **Need-keys Phase 2: an exile's end as a parameter** (2026-11-01, `e927fd648`;
  `effect:exile-from-hand-until-source-leaves`, partly, `effect:exile-until-opponent-becomes-monarch`,
  `effect:exile-until-other-target-leaves`) — `discard-chosen`'s `untilSourceLeaves`, `exile`'s `until`
  (610.3). Kitesail Freebooter, Brain Maggot, Deep-Cavern Bat, Palace Jailer, Calix.
- **Need-keys Phase 2: held down through a chosen player's next N untap steps** (2026-11-01,
  `91a108a40`; `effect:doesnt-untap-next-two-untap-steps`, `effect:doesnt-untap-next-untap-step`,
  `effect:doesnt-untap-your-next-untap-step`) — `tap`'s `doesntUntapSteps` and `untapStepOf`, also on
  `tap-all`; `skipsUntapOf` is now per player. Telekinesis, Reveka, Samite Alchemist, Spectral Bears,
  Vorinclex, Dreamshackle Geist.
- **Need-keys Phase 2: controlling a player (rule 723), and choosing another's attackers and blocks**
  (2026-11-01, `227da0fb0`; `mechanic:control-player`, partly, `mechanic:control-attack-block-choices`)
  — the `control-player` and `choose-combat` effects, `player-control.ts` (who answers; nothing in the
  rules reads it), `viewFor` with what the controlled player sees (723.4), the server's seat check, the
  table drawn from `view.perspective`. No new decision kind. Mindslaver, Worst Fears, Cruel Entertainment,
  Secret of Bloodbending, Emrakul the Promised End, Master Warcraft, Brutal Hordechief.
- **Need-keys Phase 2: tap a counted or shared-type set as a cost** (2026-11-01, `a679a5df5`;
  `cost:tap-cost-transform-trigger`, `cost:tap-creatures-sharing-creature-type`,
  `cost:tap-x-untapped-cost`, `effect:tap-x-then`) — `tapOthers.count: "x"`, `shareCreatureType`,
  `manaFrom.fromSource`. Secluded Starforge, Necron Overlord, Aryel, Weight of Conscience, Thousand
  Moons Smithy // Barracks of the Thousand.
- **Need-keys Phase 2: sacrifice costs in parts** (2026-11-01, `8c77dfb92`; `cost:sacrifice-multiple`,
  `cost:sacrifice-x-mana-ability`, `cost:tap-creatures-total-power`, `cost:flashback-sacrifice-x`,
  `replacement:regenerate-instead-of-destroy`) — `SacrificeCost.parts`, `differentNames`, a mana
  ability sacrificing X, flashback's X, `regeneratesInstead` (701.19b). Springjack Pasture, Emrakul's
  Evangel, Glass-Cast Heart, Transmutation Font, Firecat Blitz, Mossbridge Troll.
- **Need-keys Phase 2: can't-attack scoped to the defender** (2026-11-01, `1150995af`;
  `static:cant-attack-you-player-only`, `effect:creatures-cant-attack-you-until-next-turn`,
  `static:cant-attack-same-player`) — `cantAttackController: "player"`, the `cantAttack` player effect,
  `cant-attack-player-attacked-this-turn`. Reverence, Blazing Archon, Teferi's Moat, Queen Mother
  Ramonda, Elephant Grass, Heat Wave, Chronomantic Escape, Port Razer, Bloodthirster.
- **Need-keys Phase 2: a cost on a particular creature to attack, block or be blocked** (2026-11-01,
  `9910bf7e2`; `cost:attack-tax-per-counters`, `static:attack-cost-for-creature`, `static:block-tax`,
  `cost:attack-block-cost-self`) — the `combatTax` static, the `blockTax` player effect, `combat/tax.ts`
  (508.1h, 509.1d). Brainwash, Phyrexian Marauder, Nils, Cowed by Wisdom, Qal Sisma Behemoth, Hipparion,
  Awesome Presence, War Cadence, Archangel of Tithes.
- **Need-keys Phase 2: who may look at what** (2026-11-01, `fa44d4209`;
  `zone:visibility-extensions`, partly) — `StaticAbility.visibility` read by `viewFor` (hands revealed,
  library tops revealed, face-down creatures, a look at your own top card) and the
  `look-at-library-top` effect; 5 freed. Telepathy, Wandering Eye, Wizened Snitches, Keeper of the
  Lens, Found Footage, Lumbering Laundry, Glowcap Lantern, Mishra's Bauble, Merfolk Observer, Peek.
- **Need-keys Phase 2: a trigger's recipient as a reference** (2026-11-01, `1e88631ab`;
  `trigger:trigger-recipient-ref`, `trigger:becomes-blocked-attacked-recipient`) — the
  `"trigger-recipient"` `EffectTargetRef`, `DelayedTrigger.recipient` (603.7c); 2 freed. Ohran Viper,
  Lowland Basilisk, Sosuke, Son of Seshiro, Permeating Mass, Obelisk Spider, Neko-Te, Rakdos Roustabout.
- **Need-keys Phase 2: statics acting on a player** (2026-11-01, `4c637137c`; two keys and
  `trigger:enchanted-player-dealt-damage`) — `"enchanted-player"` on `controlledBy`, replacements and
  triggers, `loseCreatureTypes`, `cantWinGame`, `opponentsCantLoseGame`; 3 freed. Curse of Death's
  Hold, Curse of the Nightly Hunt, Curse of Conformity, Curse of Bloodletting, Grievous Wound, Abyssal
  Persecutor.
- **Need-keys Phase 2: a graveyard's order** (2026-11-01, `e51eefe32`; `effect:top-card-of-graveyard`,
  `effect:top-creature-card-of-graveyard`, `effect:reorder-graveyard`) — rules 404.1-404.3: the
  `top-of-graveyard` effect, `fromTop` costs, `reorder-graveyard`, cards arriving together arranged by
  their owner while a card reads the order; 10 freed. Soldevi Digger, Guiding Spirit, Phyrexian
  Furnace, Alms, Necratog, Corpse Dance, Fossil Find.
- **Need-keys Phase 2: the most common color among permanents** (2026-11-01, `4e42c49d1`) — the
  `most-common-color` condition at layer 5; 4 freed. Ruham Djinn, Heroic Defiance, Tsabo's Assassin,
  Barrin's Unmaking, Call to Arms.
- **Need-keys Phase 2: a tapped-for-mana trigger on the stack** (2026-11-01, `e62e290e6`) — the
  `permanent-tapped-for-mana` event (106.12a), also from the auto-payer; 3 freed. Manabarbs, Burning
  Earth, Zhur-Taa Druid, Forbidden Orchard, Storm Cauldron, Sanctimony.
- **Need-keys Phase 2: a card chosen from a set as an effect resolves** (2026-11-01, `1b016488a`) —
  `look-and-choose`'s `destination: "stay"` and `under: "owners"`, `choose-exiled-to-play`'s `linked`,
  `discard-chosen`'s `mayCast`; 3 freed. Memory Leak, Psychic Intrusion, Muse Vessel, Purgatory, Bag
  of Devouring, Lazav.
- **Need-keys Phase 2: revealing from a hand** (2026-11-01, `f3b9c434b`) — mostly existing machinery,
  with `thisWay`'s `sharingManaValue` and templates; 4 freed. Thoughtcutter Agent, Search Warrant,
  Merfolk Spy, Planeswalker's Fury, Armored Kincaller, Vault 21: House Gambit.
- **Need-keys Phase 2: companion** (2026-11-01, `9125a1ba9`; `mechanic:companion`) — rule 702.139:
  `companion.ts`'s ten conditions as data, the reveal as a `choose-from-zone` flagged `companion`
  (103.2b), `take-companion` the {3} special action (116.2g), Commander decks keeping only companions
  from their sideboard; the client's panel offer, deck-builder mark, "Companion" import section and
  seven manual checks; 7 freed. Kaheera, Keruga.
- **Need-keys Phase 2: a card's own copy limit** (2026-11-01, `c1c4a285c`;
  `mechanic:deck-any-number-copies`) — `CardDefinition.deckCopies` and `copiesAllowed`; a commander
  counts as one of its own copies (903.5b); 6 freed. Rat Colony, Relentless Rats, Seven Dwarves.
- **Need-keys Phase 2: sacrifice or discard instead of entering** (2026-11-01, `65817ea28`;
  `replacement:enter-replacement-discard`, `replacement:enter-replacement-sacrifice`) — `EnterInstead`
  on `enters-battlefield`, asked by `askEnterChoice`; 5 freed. Mox Diamond, Scorched Ruins, Kjeldoran
  Outpost, Sheltered Valley, Overlaid Terrain.
- **Need-keys Phase 2: a copy on the way in, from a graveyard or exile** (2026-11-01, `309e6ac38`; six
  keys of `replacement:copy-on-enter-options`) — `CopyOnEnter.from`, `condition`, `whenYouDo`, `ownPt`,
  `ifYouControlCopied`, and `BecomesOnEnter` as copiable values; a flip no one wins logged as what it
  came (705.2); 4 freed. Body Double, Echoing Deeps, Superior Spider-Man, Activated Sleeper, The
  Master Formed Anew, Protean Raider, Wall of Stolen Identity, Undercover Operative, Imposter Mech,
  Copy Land, Hulking Metamorph, Primal Clay, Corrupted Shapeshifter, Molten Sentry.
- **Need-keys Phase 2: a cost reduction on the next matching spell** (2026-11-01, `a7136f10d`;
  `effect:next-spell-cost-reduction`, `effect:until-next-turn-spell-cost-reduction`) — a `next` grant's
  `reduceGeneric` and `affinityFor`; 5 freed. Hardened Berserker, Kaza, Maelstrom Muse, Don & Raph.
- **Need-keys Phase 2: a limit on the spells a player casts each turn** (2026-11-01, `7a8701b06`;
  `effect:cast-limit`, `effect:per-player-cast-limit`) — `prohibits.castLimit`, counting the whole
  turn, `who: "enchanted-player"`, `player-effect`'s `castsLeft`; 5 freed. Rule of Law, Deafening
  Silence, Ethersworn Canonist, Irencrag Feat, Curse of Exhaustion.
- **Need-keys Phase 2: creatures that blocked or were blocked this turn** (2026-11-01, `726451744`;
  `filter:blocked-or-blocked-by-filter-this-turn` and three riding along) — `TurnHistory.blocks`,
  `CardFilter.blockedThisTurn`, the `end-of-combat-this-turn` timing; 13 freed. You Cannot Pass!, Sea
  Troll, Venomous Breath, Ride Down, Triton Tactics, Sizzling Barrage, Joven's Ferrets.
- **Need-keys Phase 2: a face-down permanent turned face up by an effect** (2026-11-01, `207f5b0e3`;
  `effect:turn-face-up`) — the `turn-face-up` effect through `Game.becomeFaceUp`, honouring
  `cantTurnFaceUp`; 5 freed. Ixidor, Break Open, Skirk Alarmist, Showstopping Surprise, Karlov Watchdog.
- **Need-keys Phase 2: return what was put into a graveyard this turn** (2026-11-01, `e9a589196`) —
  tests and a scaffolder template over existing machinery; 6 freed. Faith's Reward, Second Sunrise,
  Gleancrawler.
- **Need-keys Phase 2: an unless's payments as one `UnlessOption` each** (2026-11-01, `c8d9d5b4b`;
  nine keys of `cost:unless-pay-colored-per-amount`) — `andLife`, `ifPaid`, `payLifeAmount`,
  `payEnergy`, `putCounter`, `returnToHand`, `tapPermanent`, `sacrificeThat`, and a `pay-energy`
  effect; Coral Atoll, Dormant Volcano, Everglades, Koskun Falls, Public Thoroughfare and Waterspout
  Djinn moved onto them; 2 freed. Mundungu, Essence Vortex, Rush of Inspiration // Crackling Falls,
  Cyclone, Karoo, Command Bridge, Enchanter's Bane, Curse Artifact.
- **Need-keys Phase 2: attack taxes** (2026-11-01, `6d04fe4fd`; `cost:attack-tax` and its `-amount`,
  `-life`, `-planeswalkers`) — `attackTax`'s `generic` a number or a live count, `life`, `covers`,
  also as a `player-effect` for a duration, with the client's "costs 2 life to attack"; 5 freed.
  Baird, Sphere of Safety, Collective Restraint, Onakke Oathkeeper, Sivitri, Forbidding Spirit, War
  Tax.
- **Need-keys Phase 2: a sweep that leaves out its source** (2026-11-01, `22d1e3141`;
  `effect:destroy-all-except-source`) — `destroy-all`'s `exceptSource`; 3 freed. Novablast Wurm,
  Tranquil Grove, Mageta the Lion, Worldslayer, Elspeth Tirel, Desolation Giant.
- **Need-keys Phase 2: a life total set** (2026-11-01, `cf3b8584c`; `effect:life-total-becomes`,
  `amount:starting-life-total`) — `set-life-total` (rule 119.5: a real gain or loss of the
  difference), the `startingLifeTotal` and `lowestLifeTotal` amounts, six cards that emulated it moved
  over; 5 freed. Magister Sphinx, Biorhythm, Repay in Kind, Oketra's Last Mercy, The Endstone,
  Resolute Archangel.
- **Need-keys Phase 2: choosing among cards revealed from a hand** (2026-11-01, `79919384a`;
  `effect:reveal-n-from-hand-you-choose-discard`) — `discard-chosen`'s `reveals` and `picks`; 6 freed.
  Blackmail, Mire's Toll, Noggin Whack, Cabal Interrogator.
- **Need-keys Phase 2: protection whose quality is any source quality** (2026-11-01, `4365a0501`;
  nine keys of `keyword:protection-from-spells-and-cast-permanents`) — `qualityMatches` read by all
  four parts of rule 702.16, `fromPlayers` (702.16k), everything (702.16j), `CardFilter.isSpell` with
  `Game.enteringSource`, `exiledCardTypes`, `doesntRemoveSource` by card type (702.16n),
  `protectionLabel`; 3 freed. Cliffside Rescuer, Figure of Fable, Absolute Virtue, True-Name Nemesis,
  Vexilus Praetor, Emrakul the Aeons Torn, Emrakul the World Anew, Devoted Caretaker, Baneslayer
  Angel, Riders of Gavony, Mirror Golem, Tattoo Ward.
- **Need-keys Phase 2: a source of your choice over any recipient** (2026-11-01, `258359f30`; four
  keys of `replacement:prevent-damage-from-chosen-source`) — `to: "your-side-creatures"`,
  `gainLifeFrom`, tests and templates over what existed; 6 freed. Burrenton Forge-Tender, Prahv,
  Pilgrim of Virtue, Opal-Eye, Samite Ministration, Shadowbane.
- **Need-keys Phase 2: impulse permissions whose window is a predicate** (2026-11-01, `620d12027`;
  nine keys of `zone:impulse-permission-options`) — one `ImpulseDuration` vocabulary for
  `impulse-exile` and `exile`'s `mayCast`, which also gains `play` (during your next turn, until end
  of combat next turn, until the source exiles another, while you control it); `sourceDid`, a live
  gate off `TurnHistory.attackedWith` and `loreCountersOn`; losing control ends it for good (rule
  611.2b); 10 freed. Galvanic Relay, Goblin Researcher, Brazen Cannonade, Furious Rise, Lightning,
  Security Sergeant, Victor Mancha, Runaway, Scholar of Combustion, Containment Construct.
- **Need-keys Phase 2: token copies of a linked source** (2026-11-01, `c4de1ae07`; five keys of
  `effect:token-copy-options`) — `create-token-copy`'s `of` reaches `"enchanted"`,
  `"exiled-with-source"` (with `chooseOne`), `"exiled-as-cost"`, `"exiled-this-way"` and
  `{ eachExiled }`; `count` an amount; `sacrificeAtEndOfCombat`, `atYourNextEndStep`,
  `exceptions.static`; no token of an instant or sorcery card (rule 111.5); Helm of the Host's
  token now goes to its controller; 16 freed. Mimic Vat, The Cloning of Shredder, Followed
  Footsteps, Mardu Siegebreaker, Altaïr Ibn-La'Ahad, Dollhouse of Horrors, Foggy Swamp Visions,
  Rionya.
- **Need-keys Phase 2: restrictions keyed to the other creatures in combat** (2026-11-01, `0329b0fd9`;
  `static:can-only-attack-alone`, `static:cant-attack-alone`, `static:cant-attack-or-block-alone`,
  `static:cant-attack-or-block-unless-two-others`, `static:cant-block-alone`) — five
  `CombatRestriction`s and `combat/company.ts` (rules 508.1c-d, 509.1b-c): the offers leave out a
  creature with no legal group, the validators refuse an illegal declaration and count the most
  requirements obeyed, bots and the fuzzer declare within them; 11 freed. Mogg Flunkies, Craven
  Hulk, Orcish Conscripts, Errantry, Bonded Construct.
- **Need-keys Phase 2: limits on the untap step** (2026-11-01, `5319f50ca`;
  `static:untap-step-limit`) — `untapLimit` (who, count, filter) and `untapOnlyChosenType`, rule
  502.3, through `choose-permanents` and `choose-modes`; 4 freed. Winter Orb, Static Orb, Winter
  Moon, Smoke, Mungha Wurm, Storage Matrix.
- **Need-keys Phase 2: another player choosing** (2026-11-01; 7 keys of
  `effect:choices-by-other-players`) — `SearchInstead.chooser` and `pick: { exactly }`, a
  look-and-choose's `chooser: "an-opponent"` with the opponent picked after the reveal, `under:
  "you"`, `for-each-player.choicesHeld` (picks enter together, none chosen twice) and
  `discard-chosen.chooser`, through `choose-from-zone` and `choose-modes`; 18 freed. Intuition,
  Gifts Ungiven, Realms Uncharted, Guided Passage, Dubious Challenge, Drana, Scrounge, Dredge the
  Mire, Rejoin the Fight, Skullwinder, Rakdos Augermage.
- **Need-keys Phase 2: one choice per card type or mana value** (2026-11-01; 6 keys of
  `effect:look-and-choose-second-pick`) — `together.oneEachTypeAmong`, `together.totalManaValueAtMost`,
  `look-and-choose.split` (a destination by card kind), `from` another player's graveyard,
  `thisWay: "discarded"` finding cards a replacement exiled; 13 freed. Zimone's Experiment, Grime
  Gorger, Hurkyl Master Wizard, Queen Kayla bin-Kroog, Smelting Vat, Michelangelo Improviser.
- **Need-keys Phase 2: a static P/T bonus by each affected permanent's own count** (2026-11-01,
  `6c6f62277`; 15 keys of `static:pt-per-amount`, among them `static:count-attached-to-affected`,
  `static:shares-creature-type-count`, `static:pt-per-opponent` and `static:grant-pt-per-domain`) —
  all on `grantPtPerCount`, its `relativeToAffected` and other amounts; 17 freed. Thran Power Suit,
  Auramancer's Guise, Champion of the Flame, Sliver Legion, Coat of Arms, Alpha Status, Hedron
  Matrix, Civic Saber, Knight of New Alara, Mycosynth Fiend, Gleam of Authority, Knowledge Is Power,
  Kyler, Manaforce Mace, Dark Matter Manipulator, Disturbing Conversion.
- **Need-keys Phase 2: keyword abilities and types for cards outside the battlefield** (2026-11-01,
  `2c9e54fae`; 11 keys of `static:grant-to-cards-outside-battlefield`) — `grantsToGraveyard.keywords`
  with the one-shot `grant-graveyard-keyword` (unearth, encore, embalm, harmonize, sneak, retrace),
  `typesOutsideBattlefield` with `setsChosenCreatureType`, `grantsCyclingInHand`,
  `grantsForetellInHand` and the `foretells` trigger; about 11 freed. Sedris, Solemn Doomguide, Wire
  Surgeons, Graywater's Fixer, Cursecloth Wrappings, Songcrafter Mage, Ninja Teen, Deeproot
  Historian, Six, Wrenn and Six, Rhet-Tomb Mystic, Tectonic Reformation, Homing Sliver, Dream
  Devourer, Ashes of the Fallen, Arcane Adaptation, Conspiracy, Maskwood Nexus.
- **Need-keys Phase 2: a player named as the owner of a target or trigger object** (2026-11-01,
  `8b1cfce79`; `effect:owner-of-target-player-ref`, `effect:exile-graveyard-of-target-card-owner`,
  `effect:trigger-object-owner-player-ref`) — `{ ownerOfTarget }` on `gain-life`, `lose-life`,
  `damage`, `mill` and `exile-graveyard`, the `"trigger-owner"` scope, and `damage`'s
  `who: "attached-owner"` with `from: "attached"`, as last known when both left at once (608.2h,
  `c324ef374`); 3 freed. Path of Peace, Recoil, Geth, Nurgle's Conscription, Enslave, Warped
  Devotion, Liability.
- **Need-keys Phase 2: a cost keyed to a spell's target, in mana** (2026-11-01, `df2ba7a13`;
  `cost:targeted-by-spells-mana-tax`, `cost:target-controller-graveyard-reduction`) —
  `targetedBySpellsCost`'s `payGeneric` and `targeting`, also granted; `abilityCostModification`'s
  `byOpponents` and `targeting`; offers leaving out too-dear targets (`targetTaxOffer`,
  `xCost.targetTaxes`, `targetsWithinTaxes`); the filter `controllerGraveyardAtLeast`, priced at each
  X's own targets; 6 freed. Boreal Elemental, Jubilant Skybonder, Kopala, Lullmage's Domination.
- **Need-keys Phase 2: no land plays this turn, and casts barred by zone** (2026-11-01,
  `ccd573c28`; `effect:prohibit-land-plays`, `effect:prohibit-cast-by-zone`) — `prohibit`'s
  `lands: true` (305.2), a static `prohibits`' `from`/`notFrom` and a `player-effect`'s `cantCast`
  `from`, judged where the card is as the cast begins (601.2a, `prohibitionReachesZone`); 5 freed.
  Turf Wound, Pardic Miner, Territorial Dispute, Drannith Magistrate, Experimental Frenzy.
- **Need-keys Phase 2: activations counted this turn** (2026-11-01, `9ca6fbe26`;
  `condition:ability-activated-count-this-turn`, `cost:activate-no-more-than-n-times-each-turn`,
  `cost:activation-limit-by-count`) — `ActivatedAbility.timesEachTurn` as a number or a count
  (602.5b; a limited mana ability left out of the auto-payer), the `activated-this-turn
  { atLeast }` condition on `GameState.abilityActivationsThisTurn`; 6 freed. Pit Imp, Sewer Rats,
  Withering Wisps, Dragon Whelp.
- **Need-keys Phase 2: text-changing effects** (2026-10-31, `5931f8328`;
  `effect:text-change-color-or-land-words`) — the `change-text` effect (rule 612, layer 3): one
  colour word or basic land type for another, chosen on resolution through `choose-value`'s
  `"text-word"` on the creature-type menu; `PtModifier.textChange` read by `rulesTextName` and
  `textNameOf` as a changed definition (`text-change.ts`), in every colour field, land type,
  landwalk and the type line, a spell's targets re-checked by it, a permanent spell keeping it
  (400.7a); a pool audit pins where colour words live; 7 freed. Sleight of Mind, Magical Hack, Mind
  Bend, Crystal Spray.
- **Need-keys Phase 2: colours in addition** (2026-10-31, `1c534a783`; `effect:add-color-until-eot`,
  `effect:animate-add-colors`, `static:add-color-to-attached`) — `become-color`'s `inAddition`,
  `add-types`' and `animate`'s `addColors` (105.3, a fresh timestamp); the static already existed
  (Deep Freeze); 6 freed. Indigo Faerie, Unctus, Grand Metatect, Phantasmal Form, Ghoulflesh.
- **Need-keys Phase 2: a graveyard card put there this turn, by where it came from** (2026-10-31,
  `ed1d5f9ef`; `filter:put-into-graveyard-from-battlefield-this-turn`,
  `condition:land-put-into-graveyard-from-battlefield-this-turn`,
  `condition:put-into-graveyard-this-turn-any-zone`) — `GameObject.putIntoGraveyardOn` (turn and
  origin zone, on every move into a graveyard, replacing the library-only marker) and
  `CardFilter.putIntoGraveyardThisTurn { from? }`; the Lady of Otaria's condition was already
  `turn-history`; 8 freed. Grim Return, Wreck Hunter, Thrilling Encore, Night Nurse, Healer of
  Heroes, The Lady of Otaria.
- **Need-keys Phase 2: a discard's cause, and "when you discard this card"** (2026-10-31,
  `20fbf25cd`; `trigger:discard-this-card`, `trigger:discards-extensions` (partly — Toluz's linked
  exile left), `trigger:discards-first-time-each-turn`) — `cards-discarded`'s `cause` (from
  `DecisionSource.controller`, kept on queued and held discards, stripped from the seat view), the
  `this-discarded { byOpponent? }` trigger from the card's new zone (113.6k), `discards`'
  `firstTimeEachTurn`; 6 freed. Psychic Purge, Guerrilla Tactics, Metrognome, Bartered Cow,
  Titanbones, Towering Heart, Rielle, the Everwise.
- **Need-keys Phase 2: relations among the chosen targets** (2026-10-31, `b43bb96da`;
  `effect:targets-share-type`, `effect:targets-equal-toughness`,
  `effect:targets-with-different-names`) — an `other` slot's `shares` (a card type, a creature
  type, or no creature type, `among` limiting the types) and a group's `equalToughness` and
  `differentNames`, narrowed while choosing, refused at cast (601.2c) and checked again on
  resolution (608.2b), a target gone read as it last existed; 7 freed. Legerdemain, Rivals' Duel,
  Secret Tunnel, V.A.T.S., Behold the Sinister Six!. Mind Extraction and Dead Ringers were
  mis-keyed.
- **Need-keys Phase 2: what's attached to a target or a player** (2026-11-01, `97a750503`;
  `condition:attached-to-target`, `filter:attached-to-player`, `filter:attached-to-target`) —
  `CardFilter.attachedToTarget`, `attachedToPlayer` (303.4) and `attachedToThan` ("up to one
  target Equipment attached to that creature", illegal on resolution once unattached); 13 freed.
  Hubris, Blastfire Bolt, Witchbane Orb, Fiery Annihilation.
- **Need-keys Phase 2: one choice across zones, or one card a slot** (2026-10-31, `7bac8a12a`;
  `decision:choose-from-zone-extensions`, `decision:choose-from-hand-and-graveyard`,
  `decision:choose-from-hand-and-library-top`, `effect:look-and-choose-one-each`) —
  look-and-choose's `together` (a search's set rule, one pick a slot, a slot's prompt `text`),
  `discard-chosen`'s `alsoFrom` (the target's graveyard, or the library's revealed top card) and
  `destination: "library-bottom"`, `return-from-graveyard`'s `count` as an amount; on the existing
  `choose-from-zone` prompt, two manual checks; 7 freed. Atraxa, Grand Unifier, Harper Recruiter,
  Agonizing Remorse, Psychotic Episode, Worldsoul's Rage (the bots' World Shaper deck drops its
  stand-in for it).
- **Need-keys Phase 2: a card name chosen with a player, that player's draws revealed**
  (2026-10-31, `c4888f515`; `decision:name-a-card`, `trigger:chosen-player-draws-named-card`) —
  on `choose-card-name`: the `revealsDraws: "chosen-player"` static, a `draws` trigger's filter
  reading the permanent (`chosenName`); the scaffolder reads Booby Trap, Cabal Therapy, Predict and
  sacrifice-only flashback; 8 freed. Booby Trap, Cabal Therapy, Predict.
- **Need-keys Phase 2: cards put into a hand this way** (2026-10-31, `cb777132b`;
  `effect:put-into-hand-this-way`, `effect:exiled-this-way-to-hand`, `effect:return-milled-this-way`)
  — the `"put-into-hand"` this-way kind (never a draw), read off `GameObject.handArrivalSeq`, and
  the `move-exiled-this-way` effect's `to: "hand"`; a milled card taken back was already a
  graveyard look-and-choose; 6 freed. Adventure Awaits, Courier of Comestibles, Cache Grab, Worlds
  Within Worlds, Monster Manual // Zoological Study.
- **Need-keys Phase 2: a look's pick exiled with a play permission** (2026-10-31, `b9c6d42d5`;
  `effect:look-and-choose-exile-chosen-playable`, `effect:exile-top-put-matching` (partly),
  `effect:exiled-this-way-to-library-bottom`, `effect:exile-cast-free-from-look`,
  `effect:look-and-choose-leftover-exile`) — look-and-choose's `playable` (this turn, or while
  exiled, optionally with mana of any type, on its `impulseGrant`) and `leftover: "exile"`,
  `move-exiled-this-way`'s `to: "library-bottom"`; 4 freed. Florian, Voldaren Scion, Nahiri's
  Warcrafting, Black Cat, Cunning Thief, Lord of the Void, Herald of Amity, Muse Vortex, The Key
  to the Vault, Desperate Research.
- **Need-keys Phase 2: sacrifice costs matched against their source** (2026-10-31, `14aeda7b3`;
  `cost:sacrifice-self-and-another`, `filter:not-source-clause`, `cost:sacrifice-enchanted-creature`,
  `cost:chosen-type-sacrifice-cost`) — a sacrifice cost's filter read with the ability's source
  everywhere the cost is (offer, activation check, mana plan, the pending choice), so `isSource`,
  `hostOfSource` and `ofChosenType` match; Skophos Warleader, Slaughter-Priest of Mogis and
  Skullport Merchant re-authored to "another" on one half only; 2 freed. Mold Folk, Malevolent
  Noble, Doom Cannon, Etchings of the Chosen, Betrothed of Fire, Bloodfire Infusion, Magus of the
  Order, Great Hall of Starnheim, Sandstone Deadfall.
- **Need-keys Phase 2: the card revealed for a cost** (2026-10-31, `ad8de250e`;
  `cost:reveal-card-as-additional-cost`, `cost:reveal-cards-sharing-color`) — the revealed card
  remembered on what it paid for, read by a `"revealed"` amount (from the hand, or as it was there
  once gone), `reveal.shareColor` on choose-from-zone's `together: "share"`; 4 freed. Induce
  Despair, Charge of the Forever-Beast, Calamity of the Titans, Titan's Presence, Living Destiny,
  Illuminated Folio.
- **Need-keys Phase 2: what a permanent is as it enters, beyond its own** (2026-10-31, `37782e895`;
  `effect:return-with-added-color`, `effect:enter-as-additional-card-type`,
  `effect:reanimate-as-animated-creature`, `effect:add-subtypes-if-creature-on-entry`) —
  `EnterTypes`' `addTypes`, `setColors`, `basePt`, `keywords` and `ifCreature`, and
  `put-onto-battlefield`'s own `enterAs`, one lasting effect in place before anything judges it
  (rules 611.2c, 614.12); 8 freed. Rise from the Grave, Relive the Past, Excava, the Risen Past,
  Lim-Dûl the Necromancer.
- **Need-keys Phase 2: a spell's copy with exceptions and gains** (2026-10-31, `54b8edbba`;
  `effect:copy-spell-except-nonlegendary`, `effect:copy-spell-add-types`,
  `effect:copy-spell-grants`) — `copy-spell`'s `except` as copiable values the token keeps (707.9b,
  707.10f) and `gains`, kept by the permanent it becomes (400.7a), `ifPermanent` (110.4b); 7 freed.
  Double Major, Tawnos, the Toymaker, Donal, Herald of Wings, Nalfeshnee.
- **Need-keys Phase 2: the card discarded to pay a cost** (2026-10-31, `568a9a5e2`;
  `effect:cost-discarded-card-ref`) — `LastKnownRefs.discarded` for every cost discard (602.2b,
  601.2h), read by the `"discarded"` amount ref and condition; the scaffolder reads "Discard a card"
  ability costs; 8 freed. Volrath the Fallen, Moria Scavenger, Grab the Prize, Stormscale Anarch.
- **Need-keys Phase 2: a granted ability naming its granter** (2026-10-31, `1d4cd446b`;
  `cost:granted-ability-sacrifice-granter`, `effect:granted-activated-refers-to-granter`,
  `effect:granted-trigger-refers-to-granter`) — `LastKnownRefs.granter` and the `"granter"`
  reference (201.5a; acted on while the same object, 400.7, read from LKI once gone, 608.2h),
  `from: "granter"` damage, `sacrifice: "granter"`; 7 freed. Ninja's Kunai, Trusty Boomerang,
  Archery Training, Spare Dagger. Fishing Pole (tap the granter) and Hold for Ransom (the granter's
  controller) left.
- **Need-keys Phase 2: several cards into their owners' libraries, each owner ordering**
  (2026-10-31, `2c67c7482`; `decision:owner-orders-library-placements`,
  `effect:look-at-target-player-library-reorder`, `effect:put-on-top-of-library-all`) — the
  `put-on-libraries` effect (401.4, 101.4) on scry's order decision, `owner-chooses` top or bottom,
  look-and-choose's `chooser: "that-player"` over a library; 4 freed. Plow Under, Forever Young,
  Harmonic Convergence, Aetherspouts, Ransack, Dimir Machinations, Tahngarth's Glare. Riptide
  Gearhulk's "Nth from the top together" got a narrow key.
- **Need-keys Phase 2: graveyard cards shuffled into a library by filter or target** (2026-10-31,
  `b54a0041c`; `effect:shuffle-graveyard-filter-into-library`,
  `effect:shuffle-graveyard-targets-into-library`) — `shuffle-graveyard-into-library`'s `filter`,
  `put-on-libraries`' `position: "shuffle"` and `withSource`, the `cards-shuffled-into-library`
  event and `"shuffled-into-library"` this-way kind; 5 freed. Elixir, Repopulate, Barishi, Turn the
  Earth, Serene Remembrance, Perpetual Timepiece.
- **Need-keys Phase 2: alternative costs paid from the hand** (2026-10-31;
  `cost:alt-cost-discard-cards`, `cost:alt-cost-exile-card-sets-x`, `cost:alt-cost-reveal-hand`) —
  `alternativeCost.discard` (with `others`), `exileFromHand.manaValueX` (X from the exiled card,
  rule 107.3a) and `revealHand` (701.20a), and `hand-size`'s `filter`; 6 freed. Abolish, Foil,
  Sickening Shoal, Nourishing Shoal, Land Grant.
- **Need-keys Phase 2: kicker costs that aren't mana, and life per target** (2026-10-31;
  `cost:kicker-nonmana-cost`, `cost:life-per-target`) — `kicker.also`'s `returnToHand` and
  `tapUntapped` beside its sacrifice, on a plain kicker and entwine (rule 702.33a, 702.42a), and
  `additionalCost.payLifePerTarget` (601.2f); 5 freed. Vicious Offering, Goblin Barrage, Betrayal
  of Flesh, Arctic Merfolk, Blood Tribute, Phyrexian Purge.
- **Need-keys Phase 2: one-shot grants to the next or first matching spell** (2026-10-31;
  `static:grant-cascade`, `static:grant-cascade-next-spell`, `static:grant-sunburst-to-next-artifact`,
  `static:grant-to-first-matching-spell`, `static:next-creature-spell-flash`,
  `static:next-spell-uncounterable`, `effect:next-spell-has-convoke`) — `grant-spells-this-turn`'s
  `filter` and `next` (used up as the next matching spell becomes cast, rule 601.2i) with
  `cantBeCountered`, `convoke` and `entersWithCounters`; `enters-with-counters`' granted sunburst;
  `grantsToSpells.firstEachTurn` over `castFrom`/`manaFrom`; 4 freed. Dark Apostle, Sloppity
  Bilepiper, Overmaster, Insist, Savage Summoning, Wand of the Worldsoul, Solar Array, Wild-Magic
  Sorcerer, Rain of Riches.
- **Need-keys Phase 2: prevention divided among targets, and the next N damage to you**
  (2026-10-31; `effect:prevention-divided`, `effect:prevent-next-n-damage-to-you`) — the
  `prevent-damage-divided` effect (601.2d, 615.7); the second was already `damage-rule`'s
  `players: "you"` with an amount, only marked; 11 freed (5 authored here). Remedy, Embolden,
  Conservator, Shield of the Ages, Decorated Griffin.
- **Need-keys Phase 2: a restriction over a target player's creatures, or the ones there now**
  (2026-10-31; `effect:cant-be-blocked-rule-this-turn`, `effect:restrict-controlled-by-target`,
  `effect:restrict-each-matching-at-resolution`, `effect:restrict-rule-for-player`) — `restrict`'s
  `controlledByTarget`, `exceptTarget` and `asItResolves` (611.2c); 12 freed (6 authored here).
  Concussive Bolt, Mark for Death, Joraga Invocation, Suicidal Charge, Leitmotif Composer, Veiling
  Oddity.
- **Need-keys Phase 2: "can't be the target of …" statics** (2026-10-31;
  `static:cant-be-targeted-by-filter`, `keyword:hexproof-from-multicolored`,
  `static:hexproof-from-spells-only`, `static:untargetable-by-color-any-player`) — `hexproofFrom`'s
  `spellsOnly`, `abilitiesOnly` and `anyController` qualifiers and a quality-less instance ("can't be
  the targets of spells"), judged alone (`Characteristics.hexproofFrom.qualified`), and the
  `graveyardCardsUntargetable` static ("cards in graveyards can't be the targets of spells or
  abilities"); 12 freed. Fiendslayer Paladin, Mercenary Informer, Dense Foliage, Ground Seal,
  Silent Gravestone.
- **Need-keys Phase 2: attack requirements narrowed** (2026-10-31;
  `effect:must-attack-specific-player`, `effect:target-attacks-target-player-this-turn`,
  `effect:must-attack-target-players-creatures`, `effect:must-attack-controllers-next-combat`,
  `static:must-attack-planeswalker`, `static:global-attack-requirement`) — `attack-requirement`'s
  `target`, `controlledByTarget`, `attacks` (obeyed only by attacking that player or planeswalker,
  508.1d) and `duration` (this turn, that player's next turn, its controller's next turn or next
  combat phase); 3 freed. Alluring Siren, Taunt, Dulcet Sirens, Trench Behemoth, Imaginary
  Threats, Maximum Carnage.
- **Need-keys Phase 2: creatures in a blocking relation with the source** (2026-10-31;
  `effect:target-creature-blocking-source`, `effect:target-creature-source-is-blocking`,
  `effect:target-creature-blocking-attached`, `filter:blocked-by-source`,
  `filter:blocking-or-blocked-by-source`, `filter:blocking-specific-creature`,
  `effect:damage-each-creature-blocking-source`) — `CardFilter.blockingRelation` (blocking,
  blocked by or either, the source's or its host's; a source that left read off its last-known
  blocks, 608.2b; none once removed from combat, 506.4); 21 freed. Goblin Javelineer, Tinder Wall,
  Plasma Caster, Wall of Nets, Kjeldoran Frostbeast, Coils of the Medusa, Battle-Scarred Goblin.
- **Need-keys Phase 2: P/T scaled by a hand size or a life total; base power or toughness alone**
  (2026-10-31; `static:pt-per-cards-in-hand`, `static:pt-per-life-total`, `static:cda-life-total`,
  `effect:set-base-power-only`, `effect:set-base-toughness-only`) — `grantPtPerCount.cardsInHand`
  (`true`, `"opponents"`, `"affected-controller"`), `grantPtPerCount.lifeTotal`, the CDA count
  `"your-life-total"` (604.3), `animate`'s `power` and `toughness` each optional with
  `PtModifier.setPower` (613.4b); 17 freed. Grim Strider, Enemy of Enlightenment, Righteous
  Authority, Death's Shadow, Serra Avatar, Island of Wak-Wak, Turtle-Duck, Riptide Mangler,
  Chariot of the Sun, Wall of Tombstones.
- **Need-keys Phase 2: counters this way, and distributing counters** (2026-10-31; the two
  `effect:counters-…-this-way` keys, `effect:distribute-counters-among-chosen`,
  `effect:distribute-counters-variable-total`) — a player's counters among those removed (122.1),
  `removeCounter.count: "all"` as a cost whose count is X, `removeAllCountersFrom` as it enters
  (614.1c), `counters-distributed` among permanents chosen as it resolves (608.2d, through
  `choose-permanents` and `choose-number`); 12 freed. Fangs of Kalonia, Spectacular Showdown,
  Give // Take, Leeches, Catti-brie of Mithral Hall, Thief of Blood, Undercity Upheaval, Quirion
  Beastcaller, Broodlord, Vastwood Hydra, Feast of the Victorious Dead, Blessing of Frost.
- **Need-keys Phase 2: enlist, and who crewed what** (2026-10-31; `keyword:enlist`,
  `keyword:crewed-it-this-turn`, `trigger:crews-or-saddles`, `static:cant-crew`,
  `condition:crewed-by-this-turn` partly) — `StaticAbility.enlist` asked through
  `choose-permanents` after the attackers tap (702.154, 508.1), the pump a reflexive trigger, the
  `enlists` trigger and `enlistedThisCombat`; `GameObject.crewedThisTurn`, `crewedSource`,
  `crewedBy`, `crewedBySource`, the `crews-or-saddles` trigger and a `cant-crew` restriction
  (702.122d); four manual checks; 16 freed. Coalition Warbrute, Guardian of New Benalia, Aradesh,
  the Founder, Speedway Fanatic, Veteran Motorist, Reckless Velocitaur, Subterranean Schooner,
  Getaway Car, Balthier and Fran, Revoke Privileges.
- **Need-keys Phase 2: CardFilter clauses against a reference object** (2026-10-31; the
  shared-type group of `condition:filter-dynamic-compare` and the same-name group of
  `condition:filter-card-property-clauses`) — one `ShareReference` (the sacrificed permanent, the
  trigger object, the source, the enchanted creature, a chosen or linked-exiled card, a target
  slot, the permanents you control) for `sharesCardTypeWith`, `sharesPermanentTypeWith`,
  `sharesCreatureTypeWith` (through `hasSubtype`), the new `sharesLandTypeWith`, and
  `sameNameWith` (bound in an effect, read live in a static or trigger); 11 freed. Crown of
  Vigor, Crown of Ascension, Endemic Plague, Pyre of Heroes, Coward // Killer, Counterlash,
  Reality Scramble, Hiveheart Shaman, Ixalan's Binding, Exclusion Ritual, Cornered Market,
  Mitotic Manipulation, Pattern Matcher, Cylian Sunsinger.
- **Need-keys Phase 2: attach hosts, and statics granting statics** (2026-10-31;
  `effect:attach-extensions` partly and seven riders, `static:equip-only-to-filter`,
  `static:grant-static-ability`) — `attachedTo` on put-onto-battlefield, return, search and
  look-and-choose, naming a player (303.4) or `{ among }` chosen as it enters (303.4f/g, 301.5e);
  `attach` onto `"put-this-way"` or `ontoChosen`; static `attachOnlyTo` (301.5c);
  `StaticAbility.grantsStatic` (layer 6, 613.1f; the granted static works from its holder, 113.10);
  21 freed. One Last Job, Nomad Mythmaker, Bitterheart Witch, Arachnus Spinner, Academy
  Researchers, Pre-War Formalwear, Stonehewer Giant, Aura Graft, O-Naginata, Gate Smasher,
  Inspiring Leader, Criminal Past, Sedge Sliver, Cloudsteel Kirin, Rune of Might, Rune of Speed,
  Rune of Flight, Rune of Mortality.
- **Need-keys Phase 2: a random card from a hand or a linked exile, and the linked exile onto the
  battlefield** (2026-10-31; `effect:random-card-from-hand`, `effect:random-card-from-linked-exile`,
  `effect:put-exiled-with-source-onto-battlefield`, `effect:return-other-cards-exiled-with-source`,
  `effect:exile-graveyard-linked`) — `choose-random-card`'s `zone: "hand"` (revealed, 701.20a, or
  looked at alone) and `"exiled-with-source"` (607.2a) with a `slot` for the pick;
  `look-and-choose`'s `"exiled-with-source"`; `return-exiled-by-source`'s `under`, `others`,
  `filter`; `exile-graveyard`'s `linked`; ~15 freed. Cursed Scroll, Magus of the Scroll, Hired
  Torturer, Singe-Mind Ogre, Urza's Bauble, Skyship Weatherlight, Nautiloid Ship, Chaos Shrine's
  Black Crystal, Underworld Sentinel, Mirror of Life Trapping.
- **Need-keys Phase 2: flash permissions** (2026-10-31; `effect:flash-for-each-player`,
  `effect:first-creature-spell-flash`, `effect:flash-permission-this-turn`,
  `effect:next-sorcery-as-though-flash`) — `castAsThoughFlashAnyPlayer` (every player's, read
  from the permanent's controller's side), `castAsThoughFlashFirstEachTurn` (from
  `spellsCastThisTurnAs`), a player-effect's `castAsThoughFlash { filter?, next? }` (rule 601.3b;
  `next` spent by the next matching spell, `Game.spendNextSpellFlash`), and suspend reading every
  flash permission (702.62a); 3 freed. Vernal Equinox, Quick Sliver, Tidal Barracuda, Radagast of
  Rhosgobel, The Blue Spirit, Borne Upon a Wind, Emergence Zone, Winding Canyons, Alchemist's
  Refuge, Quicken, Progenitor's Icon.
- **Need-keys Phase 2: a library search's finds card by card** (2026-10-31; the five
  `effect:search-…` keys) — `search-library.instead`: the found cards chosen first, then a second
  `choose-from-zone` over them picks which go elsewhere — by a filter, a condition, the
  searcher's choice or a split of exactly one (609.3) — to the graveyard or under another's
  control; `withCounters` (122.6) and `who: "that-player"`; a manual check for Jarad's Orders; 5
  freed. Jarad's Orders, Dina's Guidance, Ruin in Their Wake, Guidelight Pathmaker, Rootweaver
  Druid, Neoform, Magmatic Hellkite, Vision Quest.
- **Need-keys Phase 2: cards a player owns, taken from exile** (2026-10-31;
  `cost:put-opponent-exiled-card-into-graveyard`, `effect:put-exiled-card-into-graveyard`,
  `effect:put-exiled-lands-under-your-control`) — `look-and-choose`'s `zone: "exile"` (an
  `ownedBy` filter, or `from` one player), `needsMin` (all of `min` or none), `this-way:
  "chosen"` (a processor's "if you do" under Rest in Peace), `AbilityCost.putFromExile` and
  `additionalCost.putFromExile`, a face-down exiled card taken from its pile at random (406.4,
  `exiledFaceDown.group`) and picked by its back in the client's zone viewer; 8 freed. Wasteland
  Strangler, Ulamog's Nullifier, Oblivion Sower, Memory Theft, Void Attendant, Processor Assault.
- **Need-keys Phase 2: casting abilities given to the spells you cast** (2026-10-31;
  `static:grant-convoke`, `static:grant-improvise`, `static:grant-prowl-to-spells`,
  `static:grant-undaunted-to-exiled-spell`) — `grantsToSpells`' `convoke`, `improvise` and
  `prowl`, convoke and improvise together in one payment, `firstEachTurn` at cast time, and
  `allow-cast-from-exile`'s `whileExiled` and `undaunted`; 9 freed. Chief Engineer, Inspiring
  Statuary, Hunting Velociraptor, Durnan of the Yawning Portal.
- **Need-keys Phase 2: graveyard cast permissions — other graveyards, and a card's own costs**
  (2026-10-31; `zone:graveyard-cast-permissions`, `zone:cast-from-any-graveyard`,
  `zone:cast-self-from-graveyard`, `zone:graveyard-self-cast-extra-cost`,
  `cost:self-graveyard-cast-cost-increase`, `cost:self-graveyard-cast-discard-cost`,
  `zone:graveyard-cast-exile-cost`) — a resolved permission over another player's graveyard
  (`whose`), for one spell (`once`), with any-color mana for it (`spendAs`, 609.4b) and
  `exileAfterwards`; one-shot grants on cards you don't own; `cast-now` from any graveyard; a
  card's own `castSelfFromGraveyard` with `GraveyardCastCosts` (life, discard, sacrifice, exile N
  of a kind, alternative mana, {1} more per card, or from exile); 20 freed. Whispersteel Dagger,
  Spectral Arcanist, Demonic Embrace, Raffine's Guidance, Helbrute, Risen Executioner, Squee, the
  Immortal.
- **Need-keys Phase 2: cost changes for one kind of ability** (2026-10-31;
  `cost:equip-ability-cost-reduction`, `cost:ability-cost-reduction-exhaust`,
  `static:cycling-cost-reduction`, `cost:loyalty-cost-increase`) — `abilityCostModification`'s
  `abilityKind` (equip, exhaust, cycling, loyalty), `byYou`, `targetingSource` (settled by the
  chosen targets, 601.2c) and `increaseLoyalty` (Carth's additional [+1], merged into one loyalty
  cost, 606.5); 7 freed. Bureau Headmaster, Bladehold War-Whip, Dwarven Mauler, Boom Scholar,
  Fluctuator, Eidolon of Obstruction, Carth the Lion.
- **Need-keys Phase 2: each permanent of a kind deals damage** (2026-10-31; the four
  `effect:each-…-damage` keys) — `each-deals-damage`: every matching permanent deals its power or
  N to itself, a target, the trigger's object or each opponent, each its own source (120.1), what
  each deals read before any is dealt (608.2h), as one damage event (enrage once); 8 freed. Solar
  Blaze, Wave of Reckoning, Moonlight Hunt, Bartz and Boko, Signature Slam, Alpha Brawl.
- **Need-keys Phase 2: face down by an effect** (2026-10-31; `mechanic:face-down` partly,
  `effect:turn-face-down`, `effect:put-onto-battlefield-face-down`,
  `effect:manifest-from-other-library`, `static:cant-turn-face-up`) — the `"effect"` face-down
  kind (rule 708.2a, turned face up only by a morph or disguise cost, 702.37e), `turn-face-down`
  (708.2b, 712.16), `faceDown` on `put-onto-battlefield` and look-and-choose's `enterAs` with the
  characteristics an effect lists (`FaceDownAs`, `cards/face-down.ts`), `manifest`'s `from`
  (another player's library, under the manifesting player, 110.2a), `cant-turn-face-up`; the
  client's "Face-down" label; 22 freed. Cyber Conversion, Yedora, Grave Gardener, Tezzeret, Cruel
  Machinist, Orochi Soul-Reaver, Unable to Scream.
- **Need-keys Phase 2: a divided total read as it's announced** (2026-10-31;
  `effect:divided-dynamic-total`, `effect:reflexive-divided-damage`) — `divided.total` any
  `EffectAmount` on spells, activated and triggered abilities, fixed as the division is announced
  (601.2d, 602.2b, 603.3d; a dies trigger's from last-known power, 608.2h), the group capped at
  one target per point; `ReflexiveTrigger.divided` (603.12); 8 freed. Volcanic Wind, Monstrous
  Onslaught, Lukka, Bound to Ruin, Ureni, the Song Unending, Orca, Siege Demon, Death to Our
  Enemies.
- **Need-keys Phase 2: the aggregate amount over any set** (2026-10-31; `effect:amount-aggregate`,
  `effect:aggregate-over-graveyard`, `effect:aggregate-of-target-players-permanents`,
  `effect:amount-graveyard-total-mana-value`, `effect:attack-batch-aggregates`,
  `amount:count-in-exile`, `effect:aggregate-all-counters`, `effect:aggregate-all-counters-for-target`,
  `amount:greatest-mana-value-this-way`; rules 608.2h, 614.12, 406.3a, 122.1). `AggregateSpec`
  reads its set through one `aggregateMatches` (`filter.ts`): `in` the battlefield, graveyards,
  exile (a face-down card matching only an owner-only filter) or `"attackers"` — the ones that
  counted for the `attacks-batch`/`attack-with` trigger that fired, kept as
  `LastKnownRefs.attackedTogether` and read as they are, or as they last were on the battlefield —
  a list of zones, and `plus` sets with filters of their own, each object once; `aggregate:
  "count"`; `of: "counters"` for every counter of every kind; an effect amount's `forTarget`. A
  count-scaled bonus's `grantPtPerCount.aggregate`; an entering replacement's graveyard half still
  sees a card entering from it. `thisWay`'s `greatestOf` ("the greatest mana value among the
  milled cards"). The scaffolder reads "+X/+0", "enters with X +1/+1 counters" and "~'s power is
  equal to" over greatest / total / count / counters phrases (Prime Speaker Zegana's "other" now
  authored as printed). 17 freed; proving cards Carrion Grub, Emissary Escort, Ambitious
  Dragonborn, Crackling Drake, Maester Seymour, Ferrafor, Young Yew, Shriekwood Devourer, Vulpine
  Harvester, Heretic's Punishment.

- **Need-keys Phase 2: a value chosen as it enters, read by its other lines** (2026-10-31;
  `filter:chosen-color`, `decision:choose-card-type-protection`,
  `static:chosen-creature-type-reads`, `static:chosen-type-in-addition`; rules 608.2h, 702.16b,
  c, e, 205.2a). The `ofChosenColor` filter clause — the colour chosen for the permanent applying
  it (its `chosenOnEnter`), read as it last was once it has left — in target slots, trigger
  filters and counts, and in "a source of your choice of the chosen color", whose prevention
  shield fixes the colour as it's made (`fixChosenColor`); Paradise Plume, Jeweled Torque, Prism
  Ring, Diamond Knight and Diamond Mare moved onto it from five conditional triggers. A static's
  `playerProtection` — "you have protection from …" by colour, card type or a filter read off its
  own permanent (`chosenName`): no targeting by a spell or ability source with the quality, no
  Aura with it (a Curse already there falls off), its damage prevented
  (`playerProtectionBlocks`). `chosenCardType` on `playerProtection` and `protection`, over
  `chooseOnEnter: CARD_TYPE_CHOICES`. An entering replacement's and `doubleTriggersOf`'s filters
  now read their own permanent as source ("of the chosen type"), and `doubleTriggersOf.others`.
  The scaffolder reads "choose a color / a card type", the lord, replacement, doubler, cast
  trigger, target, prevention and protection lines over them; `card:parse-check` pairs a
  line's statics one to one. `decision:choose-name-and-type-on-attach` (Psychic Paper) stays
  open. Pentarch Paladin, Curse of Wizardry, Story Circle, Serra's Emissary, Runed Halo, Metallic
  Mimic, Roaming Throne.
- **Need-keys Phase 2: "has all activated abilities of …"** (2026-10-31;
  `static:gain-abilities-from-graveyard`, `static:gain-activated-abilities-of-others`,
  `static:gain-other-planeswalkers-loyalty-abilities`, `static:gain-top-card-activated-abilities`,
  rules 613.1f, 613.8, 201.5b, 113.6, 606.3). A static's `grantsActivatedOf` — the activated
  abilities of the cards in graveyards matching a filter, of the top card of its controller's
  library, or of every other matching permanent with all it has (printed unless lost, its basic
  land types', granted ones), each with its source ref so it resolves as that card's text and
  names the object that has it. Several such statics apply one at a time in rule 613.8's order:
  one whose result another would change waits for it, a loop goes by timestamp. Abilities that
  work only from another zone aren't granted; identical ones fold into one unless a per-instance
  limit tells them apart. `except: "mana" | "loyalty"`, `only: "loyalty"`; a filter's
  `sameNameAsSource`; `spendManaAs.activating` — "this" (every ability of the permanent) or
  "granted" (only those its grant gives), with the ability now on an ability's mana purpose.
  `activatedGrantSources` is memoized per cache region. The scaffolder reads the graveyard,
  battlefield, loyalty and library-top phrasings and the two spending lines. 8 freed (Nicol
  Bolas, Dragon-God's +1, Scheming Fence's chosen permanent and Cairn Wanderer's keywords still
  to check). Proving cards: Necrotic Ooze, Thranduil, the Elvenking, Skill Borrower, Experiment
  Kraj, Marvin, Murderous Mimic, Sharkey, Tyrant of the Shire, Drana and Linvala.
- **Need-keys Phase 2: a spell's own conditional flash** (2026-10-31;
  `effect:self-flash-if-condition`, `effect:conditional-flash-by-target`,
  `effect:flash-if-targets-commander`, rules 601.3b, 601.3d, 601.6, 601.6a). `flashIf` on a card:
  a `condition` ("you may cast this spell as though it had flash if you control a Human", "this
  spell has flash as long as you control a Merfolk", spell mastery) read from the caster's side as
  the cast begins, or `targets` ("…if it targets a permanent you control / a commander"), one of
  the chosen targets matching — the cast offered if some choice could, refused if the targets
  chosen don't, and, when only that permission lets it be cast now, its one fitting slot offered
  only those targets. A flashback cast keeps it. The scaffolder reads the three phrasings (a
  permanent's "~ has flash as long as" left to a person: it's a battlefield keyword too). 10
  freed; Silver Scrutiny's "if X is 3 or less" still needs an X cap. Proving cards: Hungering Yeti,
  Crashing Tide, Swift Reckoning, Flash Photography, Timely Ward.
- **Need-keys Phase 2: energy paid in a chosen, fixed or computed amount** (2026-10-31;
  `cost:pay-any-amount-of-energy`, `cost:alternative-cost-for-spells-energy`,
  `cost:pay-variable-energy`, rules 107.14, 107.1c, 118.9, 601.3c). A `may`'s `costEnergyX` —
  "you may pay one or more {E}. If you do, …" (X from 1, declined with no energy) and "you may
  pay any amount of {E}. …" (X from 0, the effect applied whatever was paid, a decline paying 0) —
  asked on `choose-modes`' existing X, the offer's `xCost` marked `energy` with `minX`, X the
  amount paid and never the spell's own; `alternativeCostForSpells`' `energy` (offered while the
  caster has it) and `flash` ("if you cast a spell this way, you may cast it as though it had
  flash"); a `cast-now`'s `byPayingEnergy`. Jolted Awake's "an amount of {E} equal to that card's
  mana value" was Confiscation Coup's `costEnergy` already. The client's "you may pay" now has an
  X field (Leyline Tyrant's "any amount of {R}" had been sent as X 0). The scaffolder reads "you
  get {E}…" and the energy-amount templates. Proving cards: Harnessed Lightning, Die Young, Wrath
  of the Skies, Territorial Aetherkite, Nissa, Worldsoul Speaker, Primal Prayers, Amped Raptor,
  Jolted Awake; 15 freed.
- **Need-keys Phase 2: counters of chosen kinds removed** (2026-10-31;
  `cost:remove-any-counter-cost`, `effect:remove-counters-any-kind`, rule 122.1). Most of it was
  already there since B254 (the `remove-counters` decision, `removeCounter.kind: "any"`, the
  `remove-counters` effect's `counter: "any"`), unmarked; what was added: a target slot's
  `orPlayer` on the `permanent` spec ("…, or opponent" / "…, or player"); a `remove-counters`
  aimed at a player, their poison, energy, experience and rad counters asked kind by kind on
  `choose-modes` and taken off together; `anyController` for "from among permanents on the
  battlefield"; the bots' plain answer taking an opponent's best counters and its own worst. The
  scaffolder reads "remove (up to) N / any number of counters from target …", "you may remove a
  counter …", the "…, or opponent" slots and the "removed this way" pump and draw. Proving cards:
  Price of Betrayal, Eventide's Shadow, Hex Parasite, Glen Elendra Guardian; 12 freed.

- **Need-keys Phase 2: meld** (2026-10-31; `mechanic:meld`, rules 701.42, 712.4, 712.8g, 712.21).
  The `meld` effect — "if you both own and control ~ and a creature named X, exile them, then meld
  them into Y" — checks that test as it resolves, exiles both (one event), and puts two cards of
  Y's pair (`CardDefinition.meldOf`, the combined back face, never a deck card) onto the
  battlefield as one new object: `GameObject.melded`, whose face (`faceName`) is Y from the moment
  it enters, its mana value the fronts' summed (202.3c; a copy's 0), the commander card the object
  if either is (903.3b). A token, a copy or a card of another pair stays in exile (701.42c).
  Several counterparts are asked on the existing `choose-permanents`. The `meld-ready` condition is
  a trigger's intervening if. Leaving, it is one permanent and two cards (712.21); `leftWith`
  names the other cards a merged or melded permanent became, which a blink, an O-Ring's exile, an
  "until it leaves" or a "with this" exile now finds too, and a library placement moves beside it
  (730.3c and the meld ruling; mutate's components gained this too). The scaffolder reads both
  meld templates and writes `meldOf` on a back face. 11 freed; proving cards Graf Rats, Chittering
  Host, Hanweir Battlements, Hanweir, the Writhing Township.
- **Need-keys Phase 2: loyalty-x** (2026-10-31; `cost:loyalty-x`, rules 606.4, 606.6, 107.3a).
  `ActivatedAbility.loyaltyCost: "-x"` is a "−X" cost: X is announced as it's activated on the
  activation's existing `xValue`, offered as `xCost` from 0 to the loyalty counters the source
  has (606.6), and that many are removed (`loyaltyDelta`, the `counter-removed` event too); the
  ability's X is that value (107.3k), read as `amount: "x"` or a filter's `n: "x"`. The offer's
  `loyalty` says `"-x"`; the client's X prompt needed nothing. v2's candidates are each X from 1
  up (X at the most spends the planeswalker); v1 keeps one counter. "+X" has no card yet. The
  scaffolder reads "−X:" lines. 12 freed; proving cards Chandra Nalaar, Chandra, Flamecaller,
  Tezzeret the Seeker.
- **Need-keys Phase 2: choices by other players** (2026-10-31; `effect:choices-by-other-players`'
  top group — `decision:opponent-chooses-target`, `decision:opponent-chooses-mode`,
  `effect:opponent-chooses-among-targets`). The `choose-among-targets` effect: as a spell
  resolves, a player (`"their-controller"` of the targets, or an opponent through
  `choose-opponent`) picks `count` of its still-legal targets (608.2b) — all of them, unasked,
  with no more than that — on the existing `choose-permanents` (battlefield) or `choose-from-zone`
  (a graveyard's, its new `keepChoice` and `prompt`), and the chosen and the rest each take a
  `PileFate`. `CardDefinition.opponentChoosesTargets` / `ActivatedAbility.opponentChoosesTargets`
  (rule 601.2c): offers come once per opponent who could choose (`otherChooser`), the caster's
  own slots only; the cast or activation waits on that opponent's `choose-targets` (an
  `OtherChoiceAsk` continuation, `targetsFor` the caster), then goes on whole or is reversed
  (rule 733.1) — a `cast-now` cast (cascade) too; a filter's `controlledBy: "chooser"` is "they
  control", checked again on resolution through the spell's `otherChooser`. `castModal.chosenBy:
  "opponent"` (rule 700.2e): the opponent answers `choose-modes` as it's cast and is "that
  player" of the modes; `add-counter-all`'s `controlledByPlayer`. The client echoes
  `otherChooser`, labels "(Bob chooses)" and logs the request; the spell is shown while they
  choose. Not yet: a trigger's "of an opponent's choice", Mogg Assassin's "that opponent", targets
  chosen after an opponent's mode (Fatal Lore). The scaffolder reads the three shapes and "gain
  control of target …". 7 freed; proving cards Incriminate, Barrin's Spite, Retribution, Wake to
  Slaughter, Evangelize, Volcanic Offering, Magus of the Arena, Library of Lat-Nam, Misfortune.
- **Need-keys Phase 2: assist** (2026-10-31; `mechanic:assist`, rule 702.132a). A card's
  `assist: true`; its cast offers come again once per other player whose mana could pay some of
  it (`assist`, `assistMax`), judged as though that player paid all they could, an `{X}` spell's
  X reaching further. A cast with `assist` raises that player's `choose-number` (0 to the most
  their mana pays of the total cost's generic — increases and reductions included, the
  rulings), the spell shown to everyone meanwhile; their answer resumes the cast, their mana
  paid first and counted as spent on it (colours, sources, expend), or reverses it whole when
  the caster can't pay the rest (rule 733.1, the caster keeping priority, 733.2). The client
  labels the variant "(assist: Bob may pay up to N)" and the log says who offered what. Bots
  never ask; v1 offers nothing, v2 searches the amounts. Not on a `cast-now` cast (Engine rules
  gaps). The scaffolder reads the keyword. 16 freed; proving cards Charging Binox, Gang Up, Out
  of Bounds.
- **Need-keys Phase 2: the turn history's graveyard tallies** (2026-10-31;
  `stat:cards-discarded-this-turn`, `stat:cards-library-to-graveyard-this-turn`,
  `stat:cards-put-into-graveyard-this-turn`,
  `stat:permanents-to-graveyard-from-battlefield-this-turn`). `TurnHistory` gains `discarded`
  (every card a player discarded, a madness card's discard into exile too — rule 702.35a) and
  `to-graveyard` (everything put into a player's graveyard, each with its origin zone: cards from
  any zone off the graveyard event, permanents and tokens from the battlefield off the leave event
  with their stint, so a filter reads them as they last existed there — 603.10a). The
  `turnHistory` amount and the `turn-history` condition take `from` / `notFrom`, the amount a
  player `target` slot. The `discardedThisTurn` filter is a card discarded this turn and unmoved
  since, kept through a declined madness card's exile-to-graveyard move (Shadow of the Grave's
  ruling). The scaffolder reads the lines. 10 freed; proving cards Change of Fortune, Gilt-Blade
  Prowler, Recalibrate, Cruel Calculations, Fraying Sanity, Structural Assault, Ichor Shade,
  Shadow of the Grave.
- **Need-keys Phase 2: can't-do effects for a duration** (2026-10-31;
  `effect:cant-be-regenerated-this-turn`, `effect:cant-become-monarch-this-turn`,
  `effect:target-player-becomes-monarch`, `effect:cant-activate-abilities-until-next-turn`).
  `prohibit`'s `regeneration` keeps a creature's regeneration shields from applying for the
  turn (rule 701.19c) — on a target, or with `dealtDamageThisWay` on every creature the
  resolution dealt damage to; `monarch` is "you can't become the monarch this turn" (a
  departing monarch's title passes to the next player who can, 725.4); `become-monarch` takes a
  target player; a target's abilities prohibition can last `until-your-next-turn`; a prevention
  replacement's `thenCountsUnprevented` still puts "that many" counters on for unpreventable
  damage (615.12). The scaffolder reads the lines (and Earthquake's "each creature without
  flying and each player"). 14 freed; proving cards Incinerate, Flamebreak, Disintegrate, Jared
  Carthalion, True Heir, Mythos of Vadrok. `effect:cant-phase-out` stays open.
- **Need-keys Phase 2: removing counters in bulk** (2026-10-31; `effect:remove-all-counters`,
  `effect:remove-counters-all`). `remove-counter`'s `amount: "all"` takes every counter of its
  kind off one permanent, and with `counter: "any"` every kind ("remove all counters from
  target permanent"); `remove-counter-all` does either, or a number, to every permanent
  matching a filter, read before any counter comes off ("remove all fate counters from all
  permanents", "remove two loyalty counters from each planeswalker"). A token stack loses them
  together, one `counter-removed` with its `tokens`, so "counters removed this way" counts
  each token's. The scaffolder reads all of them. 11 freed (Relic Amulet still needs
  `cost:remove-all-counters`); proving cards Vampire Hexmage, Blitz Leech, Enchanted River's
  Grasp, Oblivion Stone, Aether Snap, Pestilent Haze.
- **Need-keys Phase 2: revealing cards from your hand as a cost** (2026-10-30;
  `cost:additional-cost-reveal`). A `BeholdSpec` with `fromHand` and no `exile` reveals from
  the hand (rule 701.20a, the `"reveal"` destination, the cards staying there): Lorwyn's
  "reveal a Kithkin card from your hand or pay {3}" as an `additionalCost.options` branch; the
  kicker `keyword: "reveal"` with `orControls` — Dragons of Tarkir's "if you revealed a Dragon
  card or controlled a Dragon as you cast this spell", a cast kicked by control marked
  `kickedByControl` so a copy doesn't get it; the activated cost `AbilityCost.reveal` ("Reveal
  X white cards from your hand", X capped by the matches). The client's reveal prompt names the
  count; the scaffolder reads all three, and "~ deals N damage to that creature's controller".
  9 freed; proving cards Goldmeadow Stalwart, Silvergill Adept, Draconic Roar, Orator of
  Ojutai, Scaleguard Sentinels, Martyr of Sands, Martyr of Spores, Martyr of Ashes.
- **Need-keys Phase 2: combat damage as though unblocked** (2026-10-30;
  `static:assign-damage-as-though-unblocked`). The static `assignAsThoughUnblocked` and the
  `assign-as-though-unblocked` effect (`target`, or `filter` as a rule for the turn;
  `optional`, else mandatory), read by `unblockedAssignmentOf`; a blocked attacker that may is
  always asked on `assign-combat-damage` (`mayUnblocked`, the answer's `asThoughUnblocked`: all
  of it to what it's attacking, rule 510.1b), under banding first and alone (`unblockedOnly`);
  a blocked creature with no blocker left and no trample may now answer "nothing" (510.1c);
  the `blocked` filter; the bots' `damageThrough` and `prefersUnblocked`; the client's "All to
  [defender]" button and a banding yes/no bar; two manual checks; the scaffolder taught. 11
  freed (queued: 480), 5 proving cards: Thorn Elemental, Indomitable Might, Siege Behemoth,
  Outmaneuver, Predatory Focus.
- **Need-keys Phase 2: a mode chosen more than once, and shuffling zones into a library**
  (2026-10-30; `effect:modal-repeat-modes` and `effect:mode-not-chosen-this-turn`, then
  `effect:shuffle-library`'s top unit — `effect:shuffle-hand-and-graveyard-into-library`,
  `effect:shuffle-hand-draw-that-many`, `effect:shuffle-hand-and-permanents-draw-that-many`,
  `effect:shuffle-permanents-owned-into-library`). `castModal.repeatModes` (rule 700.2d: the
  cast's modes may repeat, each copy with its own target slots), read by the offer, target-count
  bounds, the bots' candidates (`modeChoicesBetween`), the drivers (`fillModes`) and the
  client's mode picker (a click adds a copy, "×N", Clear); `shuffle-graveyard-into-library`'s
  `zones` (hand, graveyard, permanents owned, in one move — rule 701.24a) and `drawThatMany`;
  Whirlpool Rider and Drake moved to it; run-check's `click:` tries the decision bar first; two
  manual checks; the scaffolder taught both. 30 freed (all queued: 469), 6 proving cards: Fiery
  Confluence, Mystic Confluence, Kimoyo Beads, Timetwister, Winds of Change, Whirlpool Warrior.
- **Need-keys Phase 2: block minimums, "all must block" and one-blocker requirements**
  (2026-10-30; `static:combat-restriction-extensions`' top two units, 8 keys —
  `static:cant-be-blocked-except-by-n`, `static:cant-be-blocked-unless-all-block`,
  `static:cant-be-blocked-unless-defender-controls-shared-type`,
  `effect:target-cant-block-source-this-turn`, `static:must-block-each-combat`, and three
  already built and only marked: `static:blockable-only-by-filter`,
  `static:unblockable-defending-player-condition`, `effect:target-must-block-source-this-turn`).
  `blockedByAtLeast` (menace's 702.111b generalised: the offer's `minBlockers`,
  `leastBlockers` in every `combat/blocking.ts` plan), `blockedOnlyByAll` and the
  `blocked-by-all` violation, the `controls` condition's `sharingACreatureType`, a `{ countOf }`
  block-filter amount, `restrict`'s `cantBlockAttacker`, the `"must-block"` restriction; the
  client's block bar names the new violations; the scaffolder taught. 32 freed (18 queued for
  `author-freed`), 14 proving cards: Troll of Khazad-dûm, Pathrazer of Ulamog, Sonorous
  Howlbonder, Neurok Spy, Hazy Homunculus, Graxiplon, Tromokratis, Kraken of the Straits,
  Gingerbrute, Kozilek's Pathfinder, Auriok Siege Sled, Razorgrass Screen, Iron Golem, Grand
  Melee.
- **Need-keys Phase 2: distinct values and player-sided counts** (2026-10-30;
  `effect:amount-new-variants`' top five units, 20 keys — `effect:count-distinct-mana-values`,
  `effect:count-distinct-powers`, `effect:distinct-names-count`, `effect:count-subtypes-among`,
  `effect:amount-color-pairs`, `effect:permanent-types-in-graveyard`,
  `effect:count-in-target-player-graveyard`, `effect:count-equipment-attached-to-source`,
  `effect:players-controlling-more-amount` and eleven already covered by `countOf`'s player
  references). `aggregate: "distinct"` with `in: "graveyards"`, read by amounts, `aggregate`
  conditions, cost reductions and a CDA's `CountSpec`; an activated ability's conditional
  `costReduction`; `countInGraveyard`'s `forTarget`/`forPlayer`; `CardFilter.isSource`;
  `countPlayers`' `where`; the scaffolder taught. 70 freed (57 queued for `author-freed`), 13
  proving cards: Lunar Insight, Golden Ratio, Aven Heartstabber, Sewer Crocodile, Awakened
  Amalgam, Corpse Augur, Roiling Terrain, Goblin Gaveleer, Kemba, Kha Regent, Oreskos Explorer,
  Priest of the Blessed Graf, Terra Ravager, Treacherous Terrain.
- **Need-keys Phase 2: a value chosen as it resolves** (2026-10-30, e8d996e60;
  `decision:choose-color-on-resolution`, `decision:choose-number-on-resolution`,
  `decision:choose-card-type`, `amount:revealed-hand-cards-of-chosen-type`,
  `decision:choose-counter-kind`, `effect:remove-counter-chosen-kind`). `choose-value`: a
  colour, a card type, a kind of counter on a target or a matching permanent, or a number chosen
  as the effect resolves, `then` run with it; the `choose-number` decision (the 31st kind, a
  stepper in the client's banner); `reveal-hand`; the whole resolution carried across the
  choice. 7 proving cards, 15 cards freed for `author-freed`.
- **Need-keys Phase 2: skipping steps** (2026-10-30, fda0164a5; `static:skip-untap-step`,
  `static:skip-draw-step`, `static:skip-step`, `effect:skip-next-draw-step`). A static's
  `skipsSteps` (untap, upkeep, draw; you, opponents or each player, timed by `condition`) and the
  one-shot `skip-step` (the next one, or this turn's); a skipped upkeep or draw step is passed in
  `Game.enterStep` as though it didn't exist (rules 500.11, 614.10), and a static's skip leaves a
  "next" one waiting (614.10a). 7 proving cards, 13 cards freed for `author-freed`.
- **Need-keys Phase 2: damage prevented to and by a target, marked built** (2026-10-30,
  e96d12c3f; `effect:prevent-combat-damage-to-and-by-target`,
  `replacement:prevent-damage-by-target-this-turn`, `replacement:prevent-damage-to-other-filter`).
  No engine code: the keys predate B250's `damage-rule` and static prevention, which run them; the
  scaffolder learned their lines. 4 proving cards, 15 cards freed.
- **Need-keys Phase 2: player-state conditions on another player** (2026-10-30, b9325a20a and
  c8e45c3db; `condition:player-state-thresholds`, `condition:defending-player-controls`). A
  `StaticCondition` `of-player` reads any condition with another player as its "you" — "that
  player" (passed to intervening-ifs as they trigger now, not only as they resolve), the active
  player, a target, the defending player (rule 802.2a); `player-compare` (more / fewer / the most
  against each or an opponent); `for-each-player`'s `whoIf` ("each player who …", fixed before
  anyone acts); `life-total`'s `{ startingPlus }`; `controls`' `anyController`; `monarch`
  `"nobody"`. 16 keys, 14 proving cards, 71 cards freed for `author-freed`.
- **Need-keys Phase 2: cards outside the game, with a real sideboard** (2026-10-30,
  5f8009a13 and 367433891; `mechanic:outside-the-game`). Decks bring a sideboard
  (`DeckList.sideboard`, rule 100.4; at most 15, 100.4a; none in a Commander game, 903.5e), kept
  as `zone: "outside"` objects only their owner sees; `search-library`'s `outside` and
  `faceUpExile` are the wishes (rule 701.23j); `learn()` is rule 701.48a whole, its Lesson from
  the sideboard. The wire, the import's `Sideboard` section and `SB:` lines, the deck editor's
  Sideboard section, the player panel's "sideboard N" and the builder's `"sideboard"` zone carry
  it; four manual checks. 16 freed for `author-freed`; proving cards Burning Wish, Living Wish,
  Coax from the Blind Eternities, Mastermind's Acquisition, Legion Angel.
- **Need-keys Phase 2: another player's library, features only** (2026-10-30, 3c66633ad;
  `effect:look-and-choose-target-opponent-library`, `effect:look-and-choose-target-player`,
  `effect:reveal-top-opponent-library-you-choose-to-graveyard`). `look-and-choose`'s `from`
  (another player's library, the effect's controller looking and choosing), a `"graveyard"`
  destination and `leftover: "top-any-order"`; the scaffolder reads "look at the top N cards of
  target player's library, then put them back in any order". 15 freed for `author-freed`; proving
  cards Architects of Will, Draugr Thought-Thief, Cruel Fate, Sealed Fate, Balshan Beguiler.
- **Need-keys Phase 2: filtered discards, features only** (2026-10-30, 21b12cf01;
  `effect:discard-all-matching`, `effect:discard-any-number-filtered`, `effect:discard-filtered`).
  `discard`'s `filter` ("discard a creature card", with `anyNumber` "any number of land cards"),
  `discard-hand`'s `filter`, `reveal` and target-slot `who` ("reveals their hand and discards all
  nonland cards"); the scaffolder reads all three lines. 15 freed for `author-freed`; proving
  cards Amnesia, Trapfinder's Trick, Shatter Assumptions, Hidden Horror, Pack Guardian, Nantuko
  Cultivator, Mind Maggots.
- **Need-keys Phase 2: the chosen creature, and choices by another player, features only**
  (2026-10-30; `decision:choose-permanent`, `decision:as-enters-choose-permanent`,
  `decision:choose-permanents-exclude-trigger-object`, `decision:that-player-chooses-permanent`).
  "As this enters, choose another creature you control" (rule 614.1c) as
  `choosePermanentOnEnter`, kept with its stint as `GameObject.chosenPermanent` and read by
  the `"chosen"` target ref and a static's `{ scope: "chosen" }` (rules 607.2d, 400.7), with
  `attach` and `counter` for what the choice does as it enters; `choose-permanents`'
  `chooser`, an amount `min` and `exceptTriggerObject`; `sharesPermanentTypeWith` (rule
  110.4); the search bot's candidates for a forced pick; the view naming the chosen permanent;
  the scaffolder's templates. Tyrannical Pitlord, Dauntless Bodyguard, Grifter's Blade,
  Phylactery Lich, Sunken Hope, Tangle Wire, Crashing Boars, Saw and Cloudstone Curio authored
  to prove it. 204 freed cards wait for `author-freed`.
- **Need-keys Phase 2: counts for one player, and its controller as the player, features
  only** (2026-10-29; `amount:count-for-chosen-player`, `amount:count-for-controller-of-target`,
  `amount:count-per-player`, `amount:count-that-player-controls`,
  `effect:discard-controller-of-target`, `effect:draw-controller-of-target`,
  `effect:player-counters-controller-of-target`). A `countOf`'s `forPlayer` (the chosen player,
  a target's controller, the trigger's player), `countInGraveyard`'s `forEachPlayer`,
  `forChosenPlayer` on `setBasePtFromCount` and `grantPtPerCount` (and the latter's
  `cardsInHand`), and `{ controllerOfTarget }` as `draw`'s, `discard`'s and
  `add-player-counters`' player; the scaffolder's templates. Lost Order of Jarkeld, Entropic
  Specter, Nyxathid, Weight of Spires, Emissary of Hope, Typhoon, Nature's Resurgence,
  Assassin's Strike, Call to Heel and Pistus Strike authored to prove it. 188 freed cards wait
  for `author-freed`.
- **Need-keys Phase 2: the chosen player, features only** (2026-10-29;
  `decision:choose-player`, `effect:choose-opponent-most-life`,
  `static:attacking-chosen-player-anthem`, `trigger:chosen-player-upkeep`). "As this enters,
  choose a player / an opponent" (rule 614.1c) and `choose-opponent { remember }` kept as
  `GameObject.chosenPlayer`, read by the `"chosen-player"` scope, step trigger subject,
  `maxHandSize` and `attackingChosenPlayer` filter; `choose-opponent`'s non-random `anyPlayer`
  and `mostLife`; the chosen player flagged on the tile and named in the log; the bots aim a
  player choice at the opponent with the most life; the scaffolder's templates. Black Vise, The
  Rack, Cursed Rack, Saskia the Unyielding, Triarch Stalker, Beckoning Will-o'-Wisp and The
  Master, Gallifrey's End authored to prove it. 10 freed cards wait for `author-freed`.
- **Need-keys Phase 2: separating into two piles, features only** (2026-10-29, `5050664c6`;
  `decision:separate-into-piles`). Rule 700.3 as the `separate-into-piles` effect and the
  `separate-piles` / `choose-pile` decisions (face-down piles, permanents token by token, each
  pile's fate a zone or an effect), a pile popup and board piles in the client, the scaffolder's
  templates; Fact or Fiction, Curator of Destinies, Liliana of the Veil and Death or Glory authored
  to prove it. 20 freed cards wait for `author-freed`.
- **Need-keys Phase 2, five families built features-only: damage by this source, power/toughness
  switches, restrictions on the defending player, other players' choices** (2026-10-29,
  `9f9770204`, `5d7521fdd`, `baa99e72e`; `trigger:dies-after-dealt-damage-by-source`,
  `filter:damaged-this-turn-by-source`, `effect:switch-pt`,
  `static:attack-restriction-defending-player-condition`, `effect:target-player-exiles-from-hand`,
  `effect:player-exiles-chosen-from-hand`, `effect:target-opponent-chooses`,
  `effect:each-opponent-exiles-choice`, `effect:target-player-hand-card-to-library-top`,
  `effect:exile-chosen-from-revealed-hand`, `effect:put-from-opponent-hand-onto-battlefield`,
  `target:chosen-by-other-player`, `decision:trigger-object-controller-chooses-target`): the
  `damagedThisTurnBy` source by stint, `switch-pt` in layer 7d, `cantAttackUnlessDefender` and
  kin, a target slot's player as chooser, `discard-chosen`'s `destination`, `targetsChosenBy`.
  Sengir Vampire, Thought-Knot Seer, Tidehollow Sculler, Twisted Image, Sea Serpent, Imperial
  Edict, Erithizon and 9 more as proving cards; 125 freed cards left for `author-freed`.

- **Need-keys Phase 2, four families in one batch: counters removed by choice, modal activated
  abilities, an Aura's lock on its host, counts in fixed fields** (2026-10-29, B254, `8fffb2969`,
  `ed61cbdb5`, `702053837`; `cost:remove-counters-from-chosen`,
  `cost:remove-counter-from-other-permanent-or-suspended-card`, `cost:remove-counter-any-kind`,
  `effect:remove-counters-up-to`, `effect:modal-activated-targeted-modes`,
  `effect:modal-activated-ability`, `static:attached-activated-abilities-prohibited`,
  `static:prohibit-tap-abilities-of-attached`, `effect:prohibit-source-of-countered-ability`,
  `effect:sacrifice-amount`, `effect:put-on-library-dynamic-position`,
  `effect:manifest-count-amount`, `effect:may-pay-x-capped`): the `remove-counters` decision (the
  28th kind) behind a chosen counter cost (rules 602.2b, 601.2h, 118.3) and the `remove-counters`
  effect, with `thisWay: "counters-removed"` and a board-picked client prompt; modal activated
  abilities chosen as they're activated (700.2b), one offer per mode set; `hostOfSource`,
  `onlyTapAbilities`, `counter`'s `lockSource`; `countOf`'s `forEachPlayer` with a per-player
  sacrifice count, `half`'s `fraction`, `beneathTop`, `manifest`'s count, `may`'s `maxX`. The
  scaffolder reads the counter costs, modal activated abilities and the Aura line (21 cards
  auto-finished). 112 authored — Umezawa's Jitte, Ghave, Koma, Breya, Smokestack, Death Cloud,
  Zodiark and 105 more; 26 blocked, 17 of them on other open keys (`B254.json`).

- **Need-keys Phase 2, four families in one batch: granted statics, land-type setting, the basic
  land type of your choice, exchanging control** (2026-10-29, B253, `20720979f`, `ed562eef4`;
  `effect:grant-static-to-permanent`, `effect:cant-be-blocked-by-filter-until-eot`,
  `static:land-type-setting`, `static:choose-basic-land-type`,
  `decision:choose-land-type-on-resolution`, `effect:set-land-type`, `effect:become-basic-land-type`,
  `effect:exchange-control`, `effect:exchange-control-all-with-target-opponent`,
  `effect:gain-control-all-target-player`, `effect:grant-keyword-all-target-player`): the
  `grant-static` effect; `restrict`'s `cantBeBlockedBy` and `CardFilter.not`; rule 305.7 (a land
  set to a basic type loses its rules-text abilities, keeps granted ones, enters with none of its
  own entering abilities) with the 613.8a dependency of a land's own type-setter and of a setter
  scoped by subtype on a later one; `setsChosenLandType`; `choose-creature-type`'s fixed `options`;
  `exchange-control` (701.12) and `exchange-control-all`. Blood Moon, Magus of the Moon, Spreading
  Seas, Reins of Power, Switcheroo, Gilt-Leaf Archdruid and 84 more; 31 still blocked (`B253.json`).
- **Jeska's Will and Akroma's Will** (2026-10-28, B252): their "if you control a commander as you
  cast this spell, you may choose both" was `castModal.maxModesIf` all along, but
  `effect:commander-conditional-mode-count` was never added to `built`, so both still read as blocked
  (the user spotted it). Built for Jeska's: `cardsInHand: { target: n }`, a target player's hand
  size for an effect that doesn't act on them.
- **Need-keys Phase 2, three families in one batch: each player chooses then all act, shared-graveyard
  targets, repeat this process** (2026-10-28, B251, `43de311f2`, `382cdf3b9`, `b53475d57`;
  `effect:hidden-simultaneous-choices`, `effect:each-player-chooses-then-all-act`,
  `effect:each-player-chooses-in-turn-order`, `effect:each-player-chooses-creature-type`,
  `effect:each-player-chooses-counters-then-goad`, `effect:targets-from-single-graveyard`,
  `effect:target-in-that-players-graveyard`, `effect:targets-from-target-players-graveyard`,
  `effect:targets-same-controller`, `effect:repeat-process`, `effect:repeat-effect-x-times`): rule
  101.4's choose-then-act beyond `each-player-may` — a scoped discard held face down until all have
  chosen, a card put from a hand or graveyard by an `each-player-may` held and entering with the
  others; "each player chooses" as a `vote` with `choose` (no extra votes, no voting triggers, a
  creature type, a permanent from the chooser's side) and `with-choices`; the `sameController` target
  relation ("from a single graveyard", "from their graveyard", "that player controls", 608.2b);
  `repeat` (times, a condition over the pass just done, "you may repeat"); `return-from-graveyard`'s
  `each-graveyard`, `shuffle-library`'s target, the `target-legal` condition; and a fix — a modal
  spell's later mode read its slot relations against the first mode's slots. The needs tool's built
  dates now come from the `built` array alone. 81 cards: Show and Tell, Ad Nauseam, Smallpox,
  Patriarch's Bidding, Harsh Mercy, Quandrix Command, Goblin Welder, Torment of Hailfire, Primal Surge,
  Decompose and the rest; 27 still blocked (`B251.json`).
- **Need-keys Phase 2, the damage-modification family: damage prevention and redirection**
  (2026-10-28, B250, `5832089cb`, `6e32eb60c`; `replacement:damage-redirection`,
  `replacement:redirect-next-damage-event`, the prevent-all-damage and prevent-combat-damage filter
  keys, the prevention-follow-up keys, the computed-amount keys, the attached keys, the by-source
  keys, `effect:damage-cant-be-prevented`, `static:damage-cant-be-prevented`,
  `effect:prevent-combat-damage-by-target` — 33 in all): static `would-deal-damage` replacements
  naming an Aura's or Equipment's host, "you and your permanents", redirecting all of it (614.9,
  once per event — 614.5) and preventing N / all but N / half (615.10); damage that can't be
  prevented (615.12) as a damage option, a turn effect and a static; `damage-rule`, one-shot
  prevention or redirection over recipient and source scopes for a duration with prevention's
  follow-up (615.5); a next-time shield covering the whole simultaneous event (615.8); scaffolder
  templates. 148 cards: Questing Beast, Comeuppance, Leyline of Punishment, Maze of Ith, Palisade
  Giant, Pariah, Inkshield, Dovin, Hand of Control, Kor Haven and the rest; 65 still blocked
  (`B250.json`).
- **Need-keys Phase 2, three families in one batch: a static loss of all abilities, block limits,
  type-setting effects** (2026-10-28, B249, `28c4865b9`, `91204a4d1`;
  `static:static-lose-all-abilities`, `static:static-loses-all-abilities`,
  `static:static-set-characteristics`, `static:set-characteristics-aura`,
  `effect:block-any-number-this-turn`, `static:block-additional-creature`,
  `static:can-block-any-number`, `effect:set-creature-type`, `effect:set-types-temporary`):
  `StaticAbility.loseAllAbilities` (layer 6) read by every "has it lost its abilities" check,
  in dependency order (613.8) with what the same static grants kept (613.7) and an applied loss
  keeping its other parts (613.6), and a permanent entering under one without its own entering
  abilities (614.12); static `addColors`, `setsChosenColor`, `loseLandTypes`; `blockAdditional`
  (static and effect, 509.1a) with the blockers offer's `maxBlocks`, the damage divided (510.1d)
  and the client's block builder taking a blocker up again; `add-types`' `setTypes` /
  `setSubtypes` (205.1a) and `choose-creature-type`'s `exclude`; scaffolder templates. 98 cards:
  Humility, Imprisoned in the Moon, Kenrith's Transformation, Frogify, Darksteel Mutation,
  Two-Headed Giant of Foriys, Hundred-Handed One, the Mistforms and the rest; 22 still blocked
  (`B249.json`).
- **Need-keys Phase 2, the search-opponent-library family** (2026-10-28, B248,
  `effect:search-opponent-library` + `effect:extract-same-name`): `search-library`'s `whose` — a
  player target, a target's controller or owner, the trigger player — with the searcher deciding,
  the library's owner shuffling and battlefield finds entering under the searcher's control;
  `zones: "graveyard-hand-library"` (the hand shown to the searcher); `all` (rule 701.23b: the
  graveyard's matches taken, the hidden zones' optional); exile destinations, face down with
  `playable` (Praetor's Grasp), and `"stay"` for a cast from the library (Knowledge
  Exploitation); `then` over the finds with the searched player as "that player". Also the
  `exiled-from-hand` this-way kind, the `sameNameAsThisWay` filter, `EffectPlayerRef`'s
  `ownerOfTarget`, a countered spell's controller kept as it leaves the stack (Counterbore's
  ruling), the `target` condition's `now`, the bots' denial picks from another player's zones,
  the client's prompt titles; scaffolder templates. 39 cards: Praetor's Grasp, Bribery, Surgical
  Extraction, Memoricide, Slaughter Games, Extirpate, Hide // Seek and the rest; 9 still blocked
  (`B248.json`).
- **Need-keys Phase 2, the banding family** (2026-10-28, B247, `keyword:banding`): rule 702.22
  whole, in `combat/banding.ts` — bands declared with the attack (`AttackerDeclaration.band`,
  banding and up to one without, or creatures of a quality one "bands with other" of, one
  defender), blocked as one (a blocker of a member blocks the band: `GameObject.blockingAlso`,
  "whenever ~ blocks" still once), a blocker dividing its damage among the band (510.1d), and the
  other side dividing combat damage when banding is among the creatures blocking or blocked
  (702.22j-k: `assign-combat-damage`'s `forOpponent`, defaulting to killing as little as it can);
  the `banding` and `bands-with-other` keywords, the `bandsWithOther` static, the
  `bandedWithSource` filter; the client's band builder ("Band…") and "Banding: you divide" prompt;
  scaffolder templates. 44 cards: Benalish Hero, Master of the Hunt, the five Legends lands,
  Icatian Skirmishers, Urza's Engine, Camel, Kjeldoran Skyknight and the rest; 2 still blocked
  (`B247.json`).
- **Need-keys Phase 2, the choose-card-name family** (2026-10-28, B246, `decision:choose-card-name`):
  rule 201.4's choice as a new decision kind (the 27th), asked as a permanent enters
  (`chooseCardNameOnEnter`, with a look at an opponent's hand or each opponent's revealed hand
  first) or as a spell or ability resolves (the `choose-card-name` effect, `CHOSEN_CARD_NAME` in
  its `then`, `remember` to keep it, `chooser` for "target player chooses"); `chosenNames` on a
  permanent; the filter clauses `hasName` (both halves of a split card) and `chosenName`;
  `prohibits` with `exceptManaAbilities`, `anyZone` and `lands`; a `player-effect`'s `cantCast`
  and `reduceSpells.allCasters`; cost statics for an enchanted player and for sources in every
  zone, cycling's cost included; a cast prohibition judged on the half being cast (rule 709.3);
  the client's searchable card-name picker; scaffolder templates. 26 cards: Pithing Needle,
  Phyrexian Revoker, Meddling Mage, Sorcerous Spyglass, Voidstone Gargoyle, Disruptor Flute,
  Council of the Absolute, Gideon's Intervention, Declaration of Naught and the rest; 27 still
  blocked on narrow keys (`B246.json`).
- **Need-keys Phase 2, the variable-target-count family** (2026-10-28, B245,
  `decision:variable-target-count` + `decision:x-targets` + `decision:target-total-mana-value` +
  `decision:any-number-targets-in-mode`): an `any-number` group's `max`/`min` as any amount on a
  triggered or activated ability, read as its targets are chosen (rules 603.3d, 601.2c, 602.2b —
  `specsWithAmounts`); `maxTotalManaValue` and `differentManaValues`; a group in a `castModal`
  mode, the bots fitting picks to X (`fitModalXGroup`) and the client asking X after a modal
  spell's modes (it cast them at X = 0); a modal triggered ability's group resolving with every
  member (it reached only the last — Oracle of Tragedy too); scaffolder templates for "(up to) X
  target …" and "… with total mana value N or less". 38 cards: Orcus, Kairi, Heroic Feast, Serra's
  Liturgy, Lost in the Maze, Patch Up, Agadeem's Awakening, Heliod's Intervention, Profane Command,
  Ancient Brass Dragon, Death Kiss, Prismabasher and the rest; 18 still blocked on narrow keys
  (`B245.json`).
- **Need-keys Phase 2, the grant-protection family** (2026-10-28, B244,
  `effect:grant-protection-choice` + `effect:grant-protection-temporary`): the `grant-protection`
  effect — protection for a duration on a target and/or a filter's matches (rule 702.16, layer
  6), from a fixed quality or one chosen as it resolves (colour, card type, "colorless or …",
  optional), a filter's "your opponents" fixed as it resolves — and the static
  `protection.chosenColor` / `doesntRemoveSource` (rule 702.16n) for the chosen-colour Auras; v1
  picks the colour that stops the opposing spell aimed at its creature, the view shows a granted
  protection, and the scaffolder reads the sentences. 62 cards: Sejiri Shelter, Giver of Runes,
  Pippin, Guard of the Citadel, Gods Willing, Brave the Elements, Flickering Ward and 56 more;
  10 still blocked on narrow keys.

- **The set walk is done** (2026-10-27, batches 89-234): every Commander-legal first printing of
  every set is authored or triaged with a blocked record — newest first from Reality Fracture,
  oldest first from Alpha, and the middle walks between, from round thirteen in parallel cloud
  sessions (`author-walks-parallel`) and finishing in rounds eighteen to twenty (B219-B234). The
  two walks' BACKLOG lines, as they stood at the end:

  - **Also: set by set, oldest first** (the `author-by-set-oldest` skill; the user's call
    2026-10-21): the same whole-set walk from Limited Edition Alpha forward in time
    (`npm run cards:sets -w engine -- --oldest --next 60`), until it meets the newest-first walk
    below. Batch 130 took Alpha whole and Beta's last card, building chosen-source prevention and
    colour setting; batch 131 Arabian Nights and Antiquities, on "you may choose not to untap" and
    "for as long as ~ remains tapped"; batches 132-133 Legends, on rampage, the world rule, "for as
    long as you control ~" and "blockable as though it didn't have landwalk"; batch 134 The Dark,
    on existing features only; batch 135 Fallen Empires, on "attacks and isn't blocked", removing
    any number of counters as a cost, and state triggers; batch 136 Ice Age whole, on cumulative
    upkeep; batch 160 Homelands whole, no feature built (33 blocked, "doesn't untap during your
    next untap step" leading with 3); batch 163 Alliances whole, on the `exileTop` cost (69 blocked,
    the lands' "if this would enter, sacrifice a … instead" — `replacement:enter-replacement-sacrifice`
    — and banding leading with 4 each, an opponent choosing the mode with 3); batch 166 Mirage's
    first half (its 110 most-played left), no feature built (70 authored, 40 blocked, nothing
    shared by more than two); batch 169 the rest of Mirage, no feature built (67 authored, 43
    blocked, its flash-and-sacrifice rider leading with 3). batch 172 Visions whole, on the Mirage block's flash-and-sacrifice (`flashThenSacrifice`) and
    "at the beginning of the next cleanup step" (67 authored, 46 blocked, nothing shared by more than
    two); batch 175 Weatherlight whole, no feature built (71 authored, 48 blocked, graveyard order
    leading with 11 — `docs/card-blockers.md`'s batch 175 has the 404.3 design question); batch 178
    Tempest's first half (its 90 most-played of 178 left), on buyback (`kicker.keyword: "buyback"`,
    mana costs only; 69 authored with six buyback cards from earlier batches, 30 blocked, nothing
    shared by more than two); batch 181 the rest of Tempest (88), on Licids (`become-licid-aura`
    and the `end-licid-effect` special action; 59 authored with Stronghold's six Licids, 29 blocked,
    "can block as though it had shadow" the only need shared, by two). Tempest is whole. Batch 184
    Stronghold whole (77), on damage redirection's one-shot shields (`prevent-damage`'s
    `redirectTo`, rule 614.9; 57 authored with four redirection cards from earlier batches, 24
    blocked, "change the target" the only need shared, by two). Stronghold is whole. Batch 187
    Exodus whole (92), on a random discard as a cost, buyback's non-mana costs (`kicker.also`) and
    the `opponent-compared` target (the Keepers; 69 authored with eight cards from earlier batches,
    31 blocked, the Oaths' "that player chooses target player who …" leading with 5 —
    `target:opponent-comparison-chosen-by-active-player`, the comparison itself built). Exodus is
    whole. Batch 190 Portal and Portal Second Age (113 left, one batch), on Portal's "only if you've
    been attacked this step" (`attacked-this-step`), "creatures attacking you" (`attackingYou`) and
    `prevent-damage-to-you` (89 authored with Scarecrow and Al-abara's Carpet, 24 blocked, "look at
    target player's hand" leading with 3 — 7 over the pool with Glasses of Urza, Clairvoyance,
    Dragon's Eye Savants and Lay Bare: a look-only view of a hidden hand, a client change). Both are
    whole. Batch 193 Urza's Saga's first half (its 90 most-played left), on echo (`echo()`, rule
    702.30; 70 authored with the set's 13 other echo creatures and four echo cards from earlier
    batches, 20 blocked, Curfew and Umbilicus's "each player returns one of their own" the only need
    shared). Batch 198 the rest of Urza's Saga (81), on "look at target player's hand" (`look-at-hand`,
    and `discard-chosen`'s `upTo`; 57 authored with five look-at-hand cards from earlier batches, 24
    blocked, "up to X targets" — `decision:x-targets`, 8 over the pool — and "becomes an enchantment"
    — `effect:set-types-temporary` — leading with three each). Urza's Saga is whole. Batch 203 Urza's Legacy
    whole (76) and Portal Three Kingdoms' 30 most-played, on horsemanship (`keyword:horsemanship`,
    rule 702.31; 90 authored with Rolling Earthquake, Herald of Hoofbeats and The Girl in the
    Fireplace from earlier batches, 16 blocked, "controls more … than each other player" and "on the
    battlefield" counts across all players leading with two each). Urza's Legacy is whole. Batch 208
    the rest of Portal Three Kingdoms (53) and Urza's Destiny's 60 most-played, on "reveal any number
    of <colour> cards in your hand" (`cost:reveal-any-number-from-hand` — `look-and-choose`'s
    `"reveal"` destination; 85 authored, 28 blocked, "target opponent chooses … destroy it" —
    `effect:target-opponent-chooses` — leading with 4 and "can't attack unless defending player
    controls an Island" — `condition:defending-player-controls` — with 3). Portal Three Kingdoms is
    whole. Batch 227 the rest of Urza's Destiny (18), Starter 1999 (7) and Mercadian Masques' 95
    most-played, on the sacrifice and return-lands alternative costs (`alternativeCost.sacrifice` /
    `.returnToHand` — Crash, Thwart, Daze, Gush, Fireblast, the Flares, the Borderposts; 109
    authored with 21 earlier cards they unblocked, 33 blocked, temporary protection —
    `effect:grant-protection-temporary`, 21 over the pool — and "search its controller's graveyard,
    hand and library" leading with two each). Urza's Destiny and Starter 1999 are whole. Batch 233 the rest of Mercadian Masques (123: 99
    authored, no engine change, 24 blocked, none shared — `B233.json`). **Mercadian Masques is whole,
    and with it this walk's range is done (2026-10-27)**: every set from Alpha to Mercadian Masques
    is walked, and the middle walks own the rest. `decision:x-targets` (8) is the feature to build first if a set adds to it. This walk's range
    ends at Mercadian Masques (1999-10-04; from 2026-10-27's seventeenth round three more middle walks own Invasion to Scourge, and the third middle walk owns Mirrodin on; from round eighteen a seventh middle walk owns Prophecy and Nemesis — `docs/plans/set-walk-last-rounds.md`). Leads over the whole pool now:
    graveyard order (`effect:top-creature-card-of-graveyard`/`effect:top-card-of-graveyard` — 14, with rule 404.3's
    simultaneous arrivals), banding (46 — needs the multi-blocking line below), cumulative upkeep's unbuilt forms
    (`keyword:cumulative-upkeep` — 15: granted to other permanents, combined costs, mana
    spendable only on it), damage redirection's static and "all damage by target" forms (~16), "can't be regenerated this turn"
    (`effect:cant-be-regenerated-this-turn` — 9), "can't attack unless defending player controls
    …" (`static:attack-restriction-defending-player-condition` — 9).
  - **Now: set by set, whole sets, newest first** (the `author-by-set` skill; the user's call
    2026-10-14, after the walk took each set's top half): every Commander-legal first printing,
    ranked ones first. Every set from Reality Fracture back to Phyrexia: All Will Be One is whole
    (batch 89 built plot and crimes for Outlaws of Thunder Junction; batch 90 rad counters and squad
    for Fallout; batch 91 collect evidence and Cases; batch 92 explore, Map tokens, discover and
    craft; batch 93 time travel, vanishing and gaining suspend; batch 94 Roles, bargain, celebration
    and "has an Adventure"; batch 95 Commander Masters' last six; batch 96 voting, keyword loss,
    removal from combat and devour for The Lord of the Rings and its Commander set; batch 97
    distributed counters and the owner's top-or-bottom choice for The Aftermath; batch 98 battles
    and Sieges, incubate, backup and convokers for March of the Machine and its Commander set; batch
    99 compleated, "has toxic" and "gains toxic N" for Phyrexia: All Will Be One and its Commander
    set; batch 100 the rest of Jumpstart 2022 and The Brothers' War Commander, no engine change;
    batch 101 the rest of The Brothers' War; batch 102 the rest of Warhammer 40,000 Commander, with
    domain and read ahead built for Dominaria United; batch 103 the rest of Dominaria United and its
    Commander set; batch 104 the rest of Commander Legends: Battle for Baldur's Gate, on the
    initiative, dungeons and venturing — `docs/plans/initiative-dungeons.md`; batch 105 Streets of
    New Capenna and its Commander set, on shield counters; batch 106 Kamigawa: Neon Dynasty, its
    Commander set and Crimson Vow Commander, on reconfigure; batch 107 Innistrad: Crimson Vow, on
    training, exploit and cleave; batch 108 Innistrad: Midnight Hunt and its Commander set, on coven
    and day/night; batch 109 Adventures in the Forgotten Realms and its Commander set, on the three
    Forgotten Realms dungeons and rule 101.4's "each player chooses, then all act"; batch 110 Modern
    Horizons 2 and Commander 2021, on madness; batch 111 Strixhaven, on learn as the rummage
    alone; batch 112 Kaldheim and its Commander set, on snow mana; batch 113 the rest of Commander
    Legends, no engine change; batch 114 Zendikar Rising and its Commander set, on party; batch
    115 the rest of Jumpstart; batch 116 the rest of Core Set 2021, on hexproof from a quality; batch 117 Ikoria,
    on mutate; batch 118 Commander 2020 and Theros Beyond Death, on devotion cost reductions and
    "enchanted creature" in an effect; batch 119 the cards that unblocked; batch 120 Throne of
    Eldraine, on "enchanted creature doesn't untap" and adamant, with the earlier cards both
    unblocked; batch 121 Commander 2019 and Core Set 2020, no engine change; batch 122 Modern
    Horizons, on pitch costs; batch 123 War of the Spark, with entwine built beside it; batch 124
    Ravnica Allegiance, on spectacle and afterlife; batch 125 Guilds of Ravnica, on jump-start;
    batch 126 Commander 2018 and Core Set 2019, with a "can't be blocked" restriction; batch 127
    Battlebond, no engine change; batch 128 Dominaria, on kicker's scaffolder template; batch 129
    Rivals of Ixalan, on ascend; batch 137 Ixalan and Commander 2017, no engine change; batch 138
    Hour of Devastation, on aftermath, exert as a cost and "shuffle your graveyard into your
    library"; batch 139 Amonkhet, on embalm, "lands you control don't untap during your next
    untap step" and "discard any number of cards"; batch 140 Aether Revolt, on improvise;
    batches 141-143 and 146-150 Commander 2016, Kaladesh, Conspiracy: Take the Crown and Eldritch
    Moon, each walked twice on two branches and merged 2026-10-25 (undaunted, "is monstrous",
    melee's count, emerge and "until end of turn, whenever …" built); batch 151 Shadows over
    Innistrad, on the werewolves' "if no spells were cast last turn" and damage to a trigger's object;
    batch 152 Oath of the Gatewatch and Commander 2015, on surge and "if that creature would die
    this turn, exile it instead" with its "dealt damage this way" form; batch 153 the rest of
    Battle for Zendikar, on awaken; batch 154 the rest of Magic Origins, on renown; batch 155
    Dragons of Tarkir, on dash and bolster; batch 156 the rest of Fate Reforged, no feature built
    but return-from-graveyard's filter now reads the spell's X; batch 157 the rest of Commander
    2014 and Khans of Tarkir, no feature built; batch 158 the rest of Magic 2015 and Conspiracy,
    on parley; batch 161 the rest of Journey into Nyx, on bestow, with the eleven earlier bestow
    cards it unblocked; batch 164 the rest of Born of the Gods, on tribute; batch 167 Commander
    2013 whole and Theros's 76 most-played left, on the Ordeals' "when you sacrifice this Aura");
    batch 170 the rest of Theros and Magic 2014 whole, no feature built (79 authored, 16 blocked,
    one or two each — `B170.json`); batch 173 the rest of Dragon's Maze, on fuse (62 authored, 21
    blocked — `B173.json`); batch 176 the rest of Gatecrash, on cipher (rule 702.99 — the
    set's nine and five cards triaged earlier on cipher alone: 96 authored, 25 blocked, one each
    — `B176.json`); batch 179 the rest of Return to Ravnica, on unleash and detain (rules
    702.98a, 701.35a — 97 authored, 25 blocked, one or two each — `B179.json`); batch 182 Magic 2013 whole and Avacyn Restored's 60 most-played left, on
    miracle (rule 702.94, with the nine earlier miracle cards it unblocked — 83 authored, 27
    blocked — `B182.json`); batch 185 the rest of Avacyn Restored and Dark Ascension's 40 most-played, on
    soulbond (rule 702.95, with the 11 soulbond cards triaged earlier — 89 authored, 28 blocked,
    one or two each — `B185.json`): Avacyn Restored is whole; batch 188 the rest of Dark Ascension
    and Innistrad's next 60, on "at the beginning of enchanted player's upkeep" (with the four
    earlier Curses it unblocked — 83 authored, 21 blocked, one to three each — `B188.json`): Dark
    Ascension is whole; batch 191 the rest of Innistrad and Magic 2012 whole, on a spell's
    additional cost of exiling cards from your graveyard (the Skaabs, with five earlier cards it
    unblocked — 77 authored, 23 blocked, one each — `B191.json`): Innistrad and Magic 2012 are
    whole; batch 194 the rest of Commander 2011 and New Phyrexia whole, no feature built (64
    authored, 35 blocked — the Chancellors' opening-hand reveal, `new:opening-hand-actions`, 5, and
    join forces, `new:join-forces`, 3, leading — `B194.json`): Commander 2011 and New Phyrexia are
    whole; batch 199 Mirrodin Besieged whole and Scars of Mirrodin's next 50, no feature built (82
    authored, 22 blocked, one or two each — `B199.json`); batch 204 the rest of Scars of Mirrodin, no
    feature built, a static's metalcraft now counting its own artifact (40 authored, 8 blocked, one
    each but `filter:attached-to-target`'s two — `B204.json`): Scars of Mirrodin is whole. **This
    walk's range (Journey into Nyx back to Scars of Mirrodin) is done**: every set from Reality
    Fracture back to Scars of Mirrodin is whole; the next range is the `author-walks-parallel`
    skill's to assign (Magic 2011 and older belong to the middle walks). Until it is, a session of
    this skill takes the newest set no running walk owns: batch 212 (2026-10-26, round sixteen)
    took the rest of Champions of Kamigawa for the third middle walk, which sat that round out,
    and batch 213 (the same round) Fifth Dawn whole, building sunburst; the third middle walk took
    Darksteel back in round seventeen (batch 214), and with Mirrodin its range is done. **A feature worth building first**: "a deck can
    have any number of cards named ~" (`mechanic:deck-any-number-copies`, `deck-validation.ts`'s
    singleton rule exempting only basic lands) is the only blocker of 9 cards and one of 12 —
    Relentless Rats, Persistent Petitioners, Shadowborn Apostle, Rat Colony, Hare Apparent, Seven
    Dwarves, Templar Knight, Tempest Hawk, Cid. The Curses' blocker left: a static over "creatures enchanted player
    controls" (`static:static-over-enchanted-player` — 4: Curses of Death's Hold, the Nightly
    Hunt, Exhaustion, Bloodletting). Every Return to Ravnica block mechanic is now in the pool (scavenge, evolve, extort,
    bloodrush, battalion, populate, overload, cipher, unleash, detain). Batch 167's blockers are one or two each (`B167.json`): "whenever a creature
    attacks enchanted player" (`trigger:creature-attacks-enchanted-player` — the Curses of
    Predation and the Forsaken) and the tempting offers' simultaneity
    (`new:each-player-may-simultaneous` — Tempt with Immortality, beside Tempt with Discovery) lead
    with two. Batch 164's blockers are one each (`B164.json`); Kraken of the Straits found a silent gap — a
    block restriction's `{ amount }` other than the source's own power, toughness or mana value
    reads as NaN in `goad.ts`'s `sourceAmount`, so the restriction never applies, with no error.
    Batch 161's blockers are one or two each ("all Auras
    attached to it", `filter:attached-to-target` — 2); bestow's unbuilt forms
    (`keyword:bestow-extensions` — Detective's Phoenix). Batch 158's: "last turn" life loss
    (`condition:lost-life-last-turn` — 2); Goblin Kaboomist waits
    only on the `damage` effect's target type taking `"source"`. **Three walks run in parallel
    cloud sessions from 2026-10-25, five from 2026-10-26's thirteenth round, three local sessions on the PC from its sixteenth**, each owning a range so none walks another's sets: this
    newest-first walk (Journey into Nyx back to Scars of Mirrodin, stopping before Magic 2011), a **middle walk** (its first range, Magic 2011 and Rise of the Eldrazi back to Shards
    of Alara — M11, ROE, WWK, ZEN, M10, ARB, CON, ALA — is done; from 2026-10-26 its second is **Eventide back to
    Time Spiral** — EVE, SHM, MOR, LRW, FUT, PLC, TSP, ~1,010 cards left — newest first, by `cards:sets -- --set <code>`),
    a **second middle walk** (from 2026-10-26: **Coldsnap back to Ravnica: City of Guilds** — CSP, DIS, GPT, RAV,
    ~500 cards left — newest first by `--set <code>`; batch 196 took Coldsnap whole, building ripple and the recover helper, 33 blocked with cumulative upkeep's other costs leading; batch 201 took Dissension whole, building forecast (the `forecast()` helper), 87 authored with Piercing Rays and Spirit en-Dal, 46 blocked with nothing shared by more than two (`effect:sacrifice-amount`, `decision:choose-card-name`); batch 206 took Guildpact whole, building haunt and replicate (`haunt()` / `hauntSpell()`, `kicker.keyword: "replicate"`), 85 authored with Shattering Spree and Lose Focus, 21 blocked, none shared; batch 229 took Ravnica: City of Guilds' ~76 most-played, building radiance (`CardFilter.sharesColorWithTarget`, taught to the scaffolder), 50 authored with Firemane Angel and Razia, 26 blocked, none shared; batch 234 took the rest of Ravnica: City of Guilds (Ravnica is whole: 53 of 77 authored, no engine change, 24 blocked, none shared). **This walk's range is done**), a **third middle walk** (from 2026-10-26: **Saviors of
    Kamigawa back to Mirrodin** — SOK, BOK, CHK, 5DN, DST, MRD, ~435 left — newest first by `--set <code>`; batch 197 took Saviors of Kamigawa's 100 most-played left, building epic and the `bushido`/`soulshift` helpers the scaffolder now reads; batch 202 took the rest of Saviors of Kamigawa (Saviors is whole) and Betrayers of Kamigawa's 72 most-played left, building splice onto Arcane with a mana cost (`keyword:splice`, read by the scaffolder; 43 blocked, the hand-size comparison `condition:more-cards-in-hand-than-each-opponent` and offering, `keyword:offering`, leading with five and four); batch 207 took the rest of Betrayers of Kamigawa (Betrayers is whole) and Champions of Kamigawa's 52 most-played left, building flip cards (rule 710, `mechanic:flip-cards` — `flip: true` halves and the `flip` effect, read by the scaffolder) and authoring 14 of the 20 flip cards (39 blocked, splice's non-mana costs and temporary protection leading); batch 212 (round sixteen, by the newest-first walk's session while this walk sat out) took the rest of Champions of Kamigawa (Champions is whole), building `tap` and `exile` reaching a damage trigger's recipient (part of `trigger:trigger-recipient-ref`) and authoring the seven earlier cards it unblocked, Kaldra Compleat among them (120 of 145 authored, 25 blocked, one or two each — `filter:damaged-this-turn-by-source` three); batch 213 (round sixteen, by a newest-first session while this walk sat out) took Fifth Dawn whole (Fifth Dawn is whole), building sunburst (rule 702.44 — `sunburst()`, and Modular—Sunburst, read by the scaffolder: sunburst had *not* been in the pool) with Pentad Prism, which it unblocked (70 of 95 authored, 25 blocked, one or two a need — `effect:remove-counters-any-kind` and `effect:mass-graveyard-to-battlefield` two each); batch 214 (round seventeen) took Darksteel whole (Darksteel is whole), building "and all other permanents with the same name as that permanent" (`condition:same-name-as-target` — `CardFilter.sameNameAsTarget`, read by the scaffolder) and authoring the Echoing cycle with it and ten earlier cards it unblocked, Maelstrom Pulse and Detention Sphere among them (68 of 102 authored, 34 blocked, none shared by more than three — `cost:unattach-equipment` three: Surestrike Trident, Leonin Bola, Heartseeker; the namesakes off the battlefield, `condition:same-name-as-target-off-battlefield`, now block 11 earlier cards — Echoing Return, Legion's End, Secret Salvage); batch 215 (round seventeen) took Mirrodin's 110 most-played left, no engine feature (one engine fix the new-cards fuzzer found: a spell's new targets, rule 115.7, are judged from the source they were offered from — Misdirection on Lay Down Arms; 71 authored, 39 blocked, one or two a need — `decision:name-a-card` and `effect:count-equipment-attached-to-source` two each); **next: the rest of Mirrodin** (21 left, `--set MRD`, one small batch), which ends this walk's range; offering, `keyword:offering`, is six across BOK and CHK and worth building whenever a walk passes it)
    a **fourth middle walk** (from 2026-10-27: **Scourge back to Onslaught** — SCG, LGN, ONS — newest first by `--set <code>`; batch 216 took Scourge whole (Scourge is whole: 59 of 90 authored, no engine change, 31 blocked, non-mana morph costs leading with four — `cost:morph-sacrifice`, `cost:morph-pay-life`, `cost:morph-return-permanent`, `cost:morph-discard-card`); batch 219 took the rest of Mirrodin (21, from the third middle walk) and Legions whole, building amplify, provoke and the `block-if-able` blocking requirement (88 of 116 authored, 28 blocked: turning face down and morph {X} lead with three and two); batch 224 took Onslaught's 105 most-played (65 of 105 authored, 40 blocked), building morph costs that aren't mana — `MorphCost.also`: pay life, sacrifice, discard, return to hand — with the six cards it unblocked (Zombie Cutthroat, Putrid Raptor, Raven Guild Initiate, Skirk Volcanist, Fathom Seer, Gathan Raiders); the Words cycle's one-shot "the next time you would draw a card this turn" replacement (`replacement:next-draw-this-turn`, five) leads its blocked, then "becomes the creature type of your choice" (`effect:set-creature-type`, four); batch 230 took the rest of Onslaught (Onslaught is whole: 62 of 94 authored, no engine change, 32 blocked, `effect:set-creature-type` leading with six — eleven across the walk — then the Crowns' `filter:shares-creature-type-with-attached` with four); `cost:morph-reveal-card` (five) is the morph cost still open. **This walk's range is done**), a **fifth middle walk** (from 2026-10-27: **Judgment back to Odyssey** — JUD, TOR, ODY — newest first by `--set <code>`; batch 217 took Judgment whole (Judgment is whole: 55 of 102 authored, no engine change, 47 blocked, "unless any player has it deal N damage" — `effect:unless-any-player-pays`, Browbeat, Breaking Point, Book Burning, Barbarian Bully, 7 cards with B134/B136's, built by batch 222 — and the Wishes, `mechanic:outside-the-game`, five, leading); batch 220 took Torment whole (Torment is whole: 85 of 115 authored, 30 blocked, building "discard X cards" as a spell's additional cost — `cost:discard-x-cost`, the seven Dreams with Firestorm and Channeled Force; temporary protection, `effect:grant-protection-temporary`, leads the blocked with four); batch 225 took Odyssey's 105 most-played (73 authored, 32 blocked, no engine feature; fixed an `each-player-may` choice's `"that-player"` when the effect's controller chooses — same-name counts and searches keyed on a trigger's object, `filter:same-name-as-trigger-spell` and its kin, lead the blocked with three: Aven Shrine, Nantuko Shrine, Verdant Succession); batch 231 took the rest of Odyssey (Odyssey is whole: 76 of the 106 left authored, 30 blocked, building "with the same name as that spell" — `CardFilter.sameNameAsTriggerObject` — for the five Shrines; a single graveyard's targets and the next damage from a chosen source to anything lead the blocked with two each). **This walk's range is done**), a **sixth middle walk** (from 2026-10-27: **Apocalypse back to Invasion** — APC, PLS, INV — newest first by `--set <code>`; Apocalypse is whole (B218), Planeshift is whole (B221: 76 of 108 authored, no engine change, 32 blocked, nothing shared by more than two but the Planeswalker's cycle's random card from an opponent's hand — `effect:random-card-from-hand` / `effect:reveal-random-card-from-hand`, four with Mirth, Favor, Scorn and Fury; Arctic Merfolk and Dralnu's Pet on `new:kicker-nonmana-cost`), batch 226 took Invasion's 100 most-played (56 authored, no engine change, 44 blocked; splitting into piles, `decision:separate-into-piles`, leads with five: Stand or Fall, Death or Glory, Bend or Break, Do or Die, Fight or Flight — then `effect:flash-for-extra-cost` with three); batch 232 took the rest of Invasion (Invasion is whole: 66 of the last 101 authored, no engine change, 35 blocked; the Djinns' "most common colour among all permanents" — `condition:most-common-color-among-all-permanents` — leads with six, then the Leeches' coloured cost increases, `static:cost-increase-colored`, with five counting Alabaster Leech). **This walk's range is done**) a **seventh middle walk** (from round eighteen: **Prophecy back to Nemesis** — PCY, NEM — newest first by `--set <code>`; batch 223 took Nemesis whole (Nemesis is whole: 67 of 104 authored, no engine change — fading is two pieces, an enters-with fade counters replacement and Cocoon's upkeep trigger — 37 blocked, the sacrifice alternative cost `cost:alt-cost-sacrifice` leading with four: Mogg Alarm, Dark Triumph, Mind Swords, Downhill Charge; it blocks 14 triaged cards in all, 10 on it alone with the Flares and Fireblast, worth building next as an `alternativeCost.sacrifice` beside `tapCreatures`); batch 222 took Prophecy whole (Prophecy is whole: 78 of 113 authored, 35 blocked, building "any player may activate this ability" and "unless any player pays" — `effect:any-player-may-activate`, `effect:unless-any-player-pays` — with 11 earlier cards; the discard-a-land-card alternative cost, `cost:alt-cost-discard-cards`, leads its blocked with four). **This walk's range is done**) and the oldest-first walk above (now Urza's Destiny forward to Mercadian Masques). **The last 1,652 cards (14 sets, 2026-10-27) are split into rounds eighteen to twenty in `docs/plans/set-walk-last-rounds.md`**: each round's walks, sets and batch numbers are decided there, so a coordinator running `author-walks-parallel` takes its round from that file instead of choosing (round eighteen: B219–B223; the fourth middle walk takes Mirrodin's last 21 from the third, whose range ends with B215). Their first batches are B158 (this walk), B159 (middle) and
    B160 (oldest); the second round's are B161 (this walk: Journey into Nyx — landed), B162 (middle: Worldwake — landed) and B163 (oldest: Alliances — landed); the third round's are B164 (this walk: Born of the Gods — landed), B165 (middle: Zendikar — landed) and B166 (oldest: Mirage's first half, its ~110 most-played — landed); the fourth round's (2026-10-26) are B167 (this walk: Commander 2013 and Theros's ~75 most-played — landed), B168 (middle: Magic 2010 and Alara Reborn — landed) and B169 (oldest: the rest of Mirage — landed); the fifth round's (2026-10-26) are B170 (this walk: the rest of Theros and Magic 2014), B171 (middle: Conflux whole and Shards of Alara's ~40 most-played — landed) and B172 (oldest: Visions whole — landed); the sixth round's (2026-10-26) are B173 (this walk: Dragon's Maze — landed), B174 (middle: the rest of Shards of Alara and Magic 2011, which the two walks' ranges had left between them — landed) and B175 (oldest: Weatherlight — landed); the seventh round's (2026-10-26) are B176 (this walk: Gatecrash — landed), B177 (middle: Eventide — landed) and B178 (oldest: Tempest's first half, its ~90 most-played — landed); the eighth round's (2026-10-26) are B179 (this walk: Return to Ravnica — landed), B180 (middle: Shadowmoor's first half, its ~90 most-played — landed) and B181 (oldest: the rest of Tempest — landed); the ninth round's (2026-10-26) are B182 (this walk: Magic 2013 whole and Avacyn Restored's ~60 most-played — landed), B183 (middle: the rest of Shadowmoor — landed) and B184 (oldest: Stronghold — landed); the tenth round's (2026-10-26) are B185 (this walk: the rest of Avacyn Restored and Dark Ascension's ~40 most-played — landed), B186 (middle: Morningtide — landed) and B187 (oldest: Exodus — landed); the eleventh round's (2026-10-26) are B188 (this walk: the rest of Dark Ascension and Innistrad's ~60 most-played — landed), B189 (middle: Lorwyn's first half, its ~90 most-played — landed) and B190 (oldest: Portal and Portal Second Age — landed); the twelfth round's (2026-10-26) are B191 (this walk: the rest of Innistrad and Magic 2012 whole — landed), B192 (middle: the rest of Lorwyn — landed) and B193 (oldest: Urza's Saga's first half, its ~90 most-played — landed); the thirteenth round's (2026-10-26, five sessions) are B194 (this walk: Commander 2011 and New Phyrexia — landed), B195 (middle: Future Sight — landed), B196 (second middle: Coldsnap — landed), B197 (third middle: Saviors of Kamigawa's ~100 most-played — landed) and B198 (oldest: the rest of Urza's Saga — landed); the fourteenth round's (2026-10-26, five sessions) are B199 (this walk: Mirrodin Besieged whole and Scars of Mirrodin's ~50 most-played — landed), B200 (middle: Planar Chaos — landed), B201 (second middle: Dissension — landed), B202 (third middle: the rest of Saviors of Kamigawa and Betrayers of Kamigawa's ~70 most-played — landed) and B203 (oldest: Urza's Legacy whole and Portal Three Kingdoms' ~30 most-played — landed); the fifteenth round's (2026-10-26, five sessions) are B204 (this walk: the rest of Scars of Mirrodin, which ends this walk's range — landed), B205 (middle: Time Spiral's first half, its ~95 most-played — landed), B206 (second middle: Guildpact whole — landed), B207 (third middle: the rest of Betrayers of Kamigawa and Champions of Kamigawa's ~50 most-played — landed) and B208 (oldest: the rest of Portal Three Kingdoms and Urza's Destiny's ~60 most-played — landed); the sixteenth round's (2026-10-26, three local sessions on the PC, the `author-walks-local` skill; this walk's range is done and the third middle walk sits it out) are B209 (middle: the rest of Time Spiral, which ends its range), B210 (second middle: Ravnica: City of Guilds' ~100 most-played) and B211 (oldest: the rest of Urza's Destiny and Mercadian Masques' ~80 most-played), and B212 (the newest-first walk's session, its own range done, on the third middle walk's next set: the rest of Champions of Kamigawa — landed) and B213 (the same, on Fifth Dawn whole — landed); the seventeenth round's (2026-10-27, five cloud sessions; round sixteen's local B209-B211 had not landed — abandoned 2026-10-27, the local sessions never started, their sets now in rounds nineteen and twenty — so the rest of Time Spiral, Ravnica: City of Guilds and Urza's Destiny/Mercadian Masques stay with them) are B214 (third middle: Darksteel whole — landed), B215 (third middle: Mirrodin's ~110 most-played — landed), B216 (fourth middle: Scourge whole — landed), B217 (fifth middle: Judgment whole — landed) and B218 (sixth middle: Apocalypse whole — landed); the eighteenth round's (2026-10-27, five cloud sessions, `docs/plans/set-walk-last-rounds.md`) are B219 (fourth middle: the rest of Mirrodin and Legions whole — landed), B220 (fifth middle: Torment whole — landed), B221 (sixth middle: Planeshift whole — landed), B222 (seventh middle: Prophecy whole — landed) and B223 (seventh middle: Nemesis whole — landed); the nineteenth round's (2026-10-27, six cloud sessions, `docs/plans/set-walk-last-rounds.md`) are B224 (fourth middle: Onslaught's ~105 most-played), B225 (fifth middle: Odyssey's ~105 most-played — landed), B226 (sixth middle: Invasion's ~100 most-played) — landed, B227 (oldest: the rest of Urza's Destiny, Starter 1999 and Mercadian Masques' ~95 most-played), B228 (middle: the rest of Time Spiral — landed) and B229 (second middle: Ravnica: City of Guilds' ~76 most-played — landed); the twentieth and last round's (2026-10-27, five cloud sessions) are B230 (fourth middle: the rest of Onslaught — landed), B231 (fifth middle: the rest of Odyssey — landed), B232 (sixth middle: the rest of Invasion) — landed, B233 (oldest: the rest of Mercadian Masques) and B234 (second middle: the rest of Ravnica: City of Guilds), which finish the walk; after those, take the highest `B<N>` on `origin/main` plus one, checked again
    just before landing (rename the record and test files if another walk took it). **The middle walk**: batch 159 took Rise of the Eldrazi whole, building level up and umbra armor (and authoring the umbras and levelers earlier batches had blocked on them); batch 162 Worldwake whole, building multikicker's "for each time it was kicked" as an amount and a static's colour setting (the Zendikons); batch 165 Zendikar whole, no feature built (26 blocked, "blocks this turn if able" — `effect:must-block-this-turn` — leading with two); batch 168 Magic 2010 and Alara Reborn (the rest of each), no feature built (38 blocked, led by the five Borderposts' "return a basic land" alternative cost — `cost:alt-cost-return-lands`, 7 cards with Daze and Gush: worth building if Conflux or Shards adds to it — they added none); batch 171 Conflux whole and Shards of Alara's 40 most-played left, no feature built (29 blocked, the devour count read back — `amount:creatures-devoured`, 4 cards with Marrow Chomper — leading); batch 174 the rest of Shards of Alara and Magic 2011, building "begin the game with it on the battlefield" (rule 103.6a — the Leylines; 27 blocked, `cost:alt-cost-sacrifice` and the devour count leading); **its first range is done** — every set from Magic 2011 back to Shards of Alara is walked whole. **Its second range**: batch 177 took Eventide whole, building retrace and the untap symbol {Q} (26 blocked, chroma over cards that aren't permanents — `amount:chroma-of-cards` — leading with four). Batch 180 took Shadowmoor's 90 most-played left and its seven other conspire cards, building conspire (rule 702.78 — `conspire: true`, `grantsToSpells.conspire`; 20 blocked, one card a need). Batch 183 took the rest of Shadowmoor (80), no feature built (60 authored, 20 blocked, nothing shared by more than two): Shadowmoor is whole. Batch 186 took Morningtide whole, building prowl and kinship (78 authored with Enigma Thief and Notorious Throng, 30 blocked, clash leading with 8): Morningtide is whole. Batch 189 took Lorwyn's 90 most-played left, building clash (rule 701.30 — the `clash` effect), champion (rule 702.72 — `champion()`) and a spell returning itself to hand as it resolves (608.2n), with eight of Morningtide's clash and champion cards (81 authored, 19 blocked, one or two each). Batch 192 took the rest of Lorwyn (80), building a "whenever you clash" trigger (`trigger:clash`; 60 authored with Gilt-Leaf Palace and Secluded Glen, 20 blocked — "reveal a card from your hand" as an additional cost, `cost:additional-cost-reveal`, leading with four, and now the only blocker of 12 cards in all: worth building next, as a `behold`-like option limited to the hand that reveals rather than exiles): Lorwyn is whole. Batch 195 took Future Sight whole, no feature built (76 authored, 45 blocked — fateseal and targets in exile two each): Future Sight is whole. Batch 200 Planar Chaos whole, no feature built (43 blocked: suspend's exile-zone triggers — `trigger:functions-while-suspended`, five — and Suspend X — `mechanic:suspend-x`, four — leading). Batch 205 took Time Spiral's 95 most-played left, building abilities that work while a card is suspended (rule 702.62b — `whileSuspended` on a trigger, `zone: "suspended"` on an activation; the exile viewer offers the activation) with Greater Gargadon and four older cards (Deep-Sea Kraken, Nihilith, Riftmarked Knight, Dinosaurs on a Spaceship); 70 of the 95 authored, 25 blocked, one or two a need. Batch 228 took the rest of Time Spiral (89), no feature built (58 authored with Triskelavus, Sarpadian Empires, Vol. VII, Phyrexian Totem and Candles of Leng; 31 blocked, two each for `effect:skip-next-turn`, `static:block-as-though-shadow`, `static:block-additional-creature` and `decision:choose-card-name`; no Suspend X card was among them): Time Spiral is whole, and **this walk's second range is done**. Checked in batch 195: suspend, split second, flashback, echo, vanishing, buyback, madness, delve, transmute and poisonous are all in the pool; frenzy is an `attacks-unblocked` trigger and grandeur a discard-named cost (Korlash); gravestorm, transfigure, aura swap, fortify (forecast is, batch 201) and absorb are not built. Its leftovers: Umbra Mystic and Lion Umbra (the umbra choice, `decision:umbra-armor-choose-aura`; enchant modified) and Venerated Teacher (`filter:has-level-up`). Batch
    157's leading blocker: a morph cost that reveals a card (`cost:morph-reveal-card` — 5), then
    "blocks this turn if able" (`effect:must-block-this-turn`) and looking at face-down
    permanents (`effect:look-at-face-down-permanents`), two each; Stitcher Geralf waits on
    `powerAmong` reading a card off the battlefield as 0 power. Batch
    156's blockers: a non-Aura enchantment becoming an Aura (`effect:enchantment-becomes-aura` —
    Cloudform, Lightform, Rageform) and "manifest" recording the card it manifested
    (`effect:manifested-this-way` — Wildcall, Formless Nurturing), the rest one each. Batch 155's
    leading blocker: the optional "you may reveal a Dragon card from your hand" additional cost
    (`cost:additional-cost-reveal` — 7); then a chosen-colour protection grant
    (`effect:grant-protection-choice`, 19 over the pool). Batch 154's blockers are one each, no leader (`docs/card-blockers.md`). Batch 153's leading blocker:
    the processors' "put a card an opponent owns from exile into that player's graveyard"
    (`cost:put-opponent-exiled-card-into-graveyard` — 12, every processor in the set, as a cost
    or a "you may … if you do"). Batch 152's leading blockers: "choose the same mode more
    than once" (`effect:modal-repeat-modes` — the three Confluences), "target opponent exiles
    cards from their hand" (`effect:target-player-exiles-from-hand` — Mindmelter, Witness the
    End). Batch 150's leading blockers:
    meld (`mechanic:meld`, 15 cards now), the Conspiracy draft's own abilities
    (`mechanic:draft-matters`, 15 — kept blocked, even the two whose draft text leaves a vanilla
    body), the secret-discard gap (`effect:hidden-simultaneous-choices`, 14) and "can block an
    additional creature" (`static:block-additional-creature`, 14). Batch 149's: undaunted
    (`keyword:undaunted`, 6) and "whenever this creature crews a Vehicle"
    (`trigger:crews-or-saddles`, 5); "pay any amount of {E}" (`cost:pay-any-amount-of-energy`) is
    at 12. The earlier improvise
    cards were rechecked in batch 144; three wait on granting it (`static:grant-improvise`). Leads: "discard up to N cards" (Daretti, Scrap Savant, Tersa, Cathartic Pyre —
    Kinetic Augur already does it as a 0/1/2 modal count, so it may already be expressible), "choose a card name" (`decision:choose-card-name`
    — Failure // Comply, Gideon's Intervention, Dispossess, Sorcerous Spyglass), "can block an
    additional creature" (`static:block-additional-creature` — 4), "your life total becomes N"
    (`effect:life-total-becomes` — 7)
    (`npm run cards:sets -w engine -- --next 60`). Counting cards in exile now blocks six (`amount:count-in-exile`). Leading blockers after M20: "you may choose not to untap" (`static:may-choose-not-to-untap`, 4) with "for as
    long as it stays tapped" (`effect:duration-while-source-tapped`, 3), an Aura's lasting "loses
    all abilities" (`static:static-lose-all-abilities`), and "put into a graveyard from the
    battlefield this turn" (`filter:put-into-graveyard-from-battlefield-this-turn` — Salvager of
    Ruin, Gerrard, Weatherlight Hero). The most shared blocks of the last three
    sets (the rest-of-turn triggered ability that led them was built in batch 147): the Mastery cycle's "if the alternative
    cost was paid" (`condition:alternative-cost-paid`, 4), "you've discarded a card this turn"
    (`stat:cards-discarded-this-turn`, 4) and an Aura granting the Equipment it enchants a static
    (`static:grant-static-ability`, 3 — the Runes).
    **Enlist** (702.154 — an optional cost to attack, 508.1g: a new choice while attackers are
    declared, so a client change with a live check) blocks 11 of Dominaria United's cards and
    Aradesh.
    The two features blocking the most of what's left: **meld** (rule 712 — `mechanic:meld`, 15 cards:
    the three BRO melded faces, Urza, Lord Protector, Mishra, Claimed by Gix, Titania, Voice of Gaea,
    Hanweir Battlements, Bruna, Gisela, Graf Rats and the Eldritch Moon results …) and **miracle** (702.94 — `keyword:miracle`, 12: Terminus,
    Entreat the Angels, Temporal Mastery, 40K's Triumph of Saint Katherine and Sister Repentia …).
    Phyrexia: All Will Be One's blocks are
    nearly all one card each — the most shared: "whenever you proliferate" (Voidwing Hybrid,
    Venser), a target's controller's poison counters (Bring the Ending, Anoint with Affliction), and
    a static scoped by "has toxic" (Skrelv's Hive). March of the Machine's leaders: one target slot for a player
    or a battle (`target:battle-or-opponent` — Invasion of Regatha, Ayara; `target:player-or-battle`;
    `target:planeswalker-or-battle-of-that-player`), "transformed permanent" and "double-faced card"
    filters (`filter:transformed`, `condition:filter-double-faced` — Overgrown Pest, Mutagen
    Connoisseur, Oculus Whelp, Invasion of Pyrulea), and backup granting a static ability
    (`effect:backup-grants-static`). The Aftermath's leaders: a variable total of counters to distribute
    (`effect:distribute-counters-variable-total`), an owner ordering several cards going to the same
    end of their library (`decision:owner-orders-library-placements` — Tolarian Contempt,
    Aetherspouts), and planeswalkers made creatures (`static:planeswalker-becomes-creature`). The Lord
    of the Rings' leaders: a voter's own choice after a vote (`effect:voter-chooses-permanent` —
    Elrond, Expropriate's `filter:owned-by-voter`), "if it would die this turn, exile it instead" on
    a target (Smite the Deathless), and secret choices that aren't votes (`mechanic:secret-choice`). Wilds of Eldraine's leaders: one Role per matching permanent
    (`effect:create-token-attached-each` 2) and tapping an opponent's creature as a trigger
    (`trigger:you-tap-opponent-creature`, 3 across both spellings). Doctor Who's leaders:
    face-down Cybermen (`mechanic:face-down`) and a spell exiling itself suspended
    (`effect:exile-self-with-time-counters` 3). Lost Caverns' leader: a craft back face reading "the exiled
    cards used to craft it" for its P/T, keywords or colours (`bug:cda-cards-exiled-with` 3). Karlov Manor's leaders:
    turning a face-down permanent face up as an effect (`effect:turn-face-up` 6) and naming the
    enchanted permanent (`effect:effect-on-enchanted-permanent` 4). MH3's leaders: paying any amount of energy (`cost:pay-any-amount-of-energy`)
    and bestow, five cards each; Fallout's a "whenever one or more nonland cards are milled" trigger
    (`trigger:mills-trigger` 3, its per-card form 2 — the engine already emits `cards-milled`) and
    naming the equipped or enchanted creature (`effect:attached-effect-ref` 3). Leading blockers now:
    `npm run cards:needs -w engine -- --rank` (attach extensions, X targets). Batches run 4-5 agents
    with more cards each; features build in parallel worktrees. Batch 68's blockers are one or
    two cards each; `effect:manifested-this-way` (Valgavoth's Onslaught, Weight Room) is the only
    one with two. Ojer Pakpatiq waits on granting rebound, Ninja Teen on granting sneak to graveyard cards.
    About 50 more Secrets of Strixhaven preparation cards below its threshold can be read now
    that prepare is built (`card:scaffold` drafts them).

- **The rest of Ravnica: City of Guilds — Ravnica is whole** (batch 234, the second middle walk's
  last batch, 2026-10-27): no engine change. 53 of the set's last 77 authored — Plague Boiler,
  Woebringer Demon, Razia's Purification, Flash Conscription, Light of Sanction, the radiance
  cards batch 229 left (Cleansing Beam, Wojek Embermage and Wojek Siren finished by the
  scaffolder; Surge of Zeal) and the "if {X} was spent" riders — by four `card-author` agents,
  and 24 blocked (`B234.json`). `set-rav-batch-2A`…`2D`. The second middle walk's range
  (Coldsnap back to Ravnica: City of Guilds) is done.
- **Invasion — Invasion is whole** (batch 232, the sixth middle walk, 2026-10-27): 66 of its
  last 101 new cards authored — the scaffolder finished the four kicker Emissaries; five
  `card-author` agents and the lead the rest: Yawgmoth's Agenda, Pure Reflection (an X/X white
  Reflection, never printed), Winnow, Metathran Aerostat, the split cards Stand // Deliver,
  Pain // Suffering and Assault // Battery, the domain cards (Kavu Scout, Strength of Unity,
  Exotic Curse, Wayfaring Giant, Ordered Migration, Wandering Stream) — and 35 blocked
  (`B232.json`), no feature built. The sixth middle walk's range (Apocalypse back to Invasion)
  is done.
- **The rest of Mercadian Masques — Mercadian Masques is whole, and the oldest-first walk's range
  is done** (batch 233, the oldest-first walk, 2026-10-27): no engine change. 99 of its last 123
  authored — Delraich, Rishadan Pawnshop, Indentured Djinn, Bifurcate, Kyren Toy, Mercadian Lift,
  Chameleon Spirit, Nether Spirit, the Legates, the Cateran and Ramosian searchers, the
  spellshapers, the Flailing three — and 24 blocked (`B233.json`). Every set from Alpha to
  Mercadian Masques is walked.
- **"With the same name as that spell", and Odyssey — Odyssey is whole** (batch 231, the fifth
  middle walk's last, 2026-10-27, `amount:count-in-graveyards-same-name-as-trigger-spell`):
  **built** `CardFilter.sameNameAsTriggerObject` — bound as the effect applies to the trigger
  object and its name (rule 201.2a), as `sameNameAsTarget` is to a target slot — so a
  `countInGraveyard` of it is the Shrines' "the number of cards in all graveyards with the same
  name as that spell" (`same-name-as-trigger-object.test.ts`): Cabal, Cephalid and Dwarven Shrine
  here, Aven and Nantuko Shrine from batch 225. 76 of the 106 left authored — Wayward Angel,
  Cabal Patriarch, the five Spheres, Life Burst, Mind Burst, Muscle Burst, Testament of Faith,
  Still Life, the Mystics, the Desires — by five `card-author` agents and the lead, and 30
  blocked (`B231.json`). With the fifth middle walk's range (Judgment, Torment, Odyssey) done.
- **The rest of Onslaught — Onslaught is whole** (batch 230, the fourth middle walk's last batch,
  2026-10-27): no engine change. 62 of the set's last 94 authored — Animal Magnetism, Tribal Golem,
  Withering Hex, Nameless One, Thunder of Hooves, Goblin Pyromancer, the Couriers and Gustcloaks —
  by five `card-author` agents and the scaffolder's Centaur Glade, and 32 blocked (`B230.json`).
  The fourth middle walk's range (Scourge back to Onslaught) is done.
- **Morph costs that aren't mana, and Onslaught's most-played** (batch 224, the fourth middle
  walk, 2026-10-27, `cost:morph-pay-life`, `cost:morph-sacrifice`, `cost:morph-discard-card`,
  `cost:morph-return-permanent`): **built** `MorphCost.also` (rule 702.37e) — "Morph—Pay 5 life",
  "Sacrifice two Mountains", "Discard a Zombie card", "Return a Bird you control to its owner's
  hand" — paid as it's turned face up, chosen while it's still face down, read by the
  scaffolder, with the six cards it unblocked (Zombie Cutthroat, Putrid Raptor, Raven Guild
  Initiate, Skirk Volcanist, Fathom Seer, Gathan Raiders). 65 of Onslaught's 105 most-played left
  authored — Exalted Angel, Rotlung Reanimator, Astral Slide, Krosan Tusker, Voice of the Woods,
  Lightning Rift, the Chains — by five `card-author` agents, and 40 blocked (`B224.json`); the
  rest of Onslaught (94) is round twenty's.
- **The rest of Time Spiral — Time Spiral is whole** (batch 228, the middle walk's last batch,
  2026-10-27): no engine change. 58 of the set's last 89 authored — Triskelavus (with its
  Triskelavite token), Sarpadian Empires, Vol. VII, Phyrexian and Weatherseed Totem, Candles of
  Leng, Cavalry Master, Plague and Quilled Sliver — by five `card-author` agents and the
  scaffolder's four echo cards, and 31 blocked (`B228.json`). The middle walk's second range
  (Eventide back to Time Spiral) is done.
- **Radiance, and Ravnica: City of Guilds' ~76 most-played** (batch 229, the second middle
  walk, 2026-10-27): **built** radiance's "target X and each other X that shares a color with it"
  (`CardFilter.sharesColorWithTarget`, rule 105.2 — bound to the target and its colors as the
  effect applies, like `sameNameAsTarget`), taught to the scaffolder (destroy/untap/tap, damage
  and +N/+N forms). 50 of the 76 authored — Brightflame, Leave No Trace, Rally the Righteous,
  Firemane Angel, Razia, Nullstone Gargoyle, Dimir Doppelganger, Loxodon Hierarch, Tolsimir
  Wolfblood, the Hunted creatures — by four `card-author` agents and the lead; 26 blocked
  (`B229.json`). `set-rav-batch-1.test.ts`.
- **Amplify and provoke, and Legions — Legions and Mirrodin are whole** (batch 219, the fourth
  middle walk, 2026-10-27, `effect:must-block-this-turn`): **built** amplify (rule 702.38 —
  `CardDefinition.amplify`, the hand's cards sharing a creature type revealed as it enters),
  provoke (702.39 — the `provoke()` helper) and the `block-if-able` effect under it, a blocking
  requirement on one creature (509.1c — `GameState.blockRequirements`, weighed beside Lure in
  `combat/blocking.ts`), which the 34 triaged "blocks (it) this turn if able" cards waited on;
  the scaffolder reads both keywords. 88 of 116 authored — the rest of Mirrodin (Arc-Slogger,
  Inertia Bubble) and Legions (Willbender, Essence Sliver, Toxin Sliver, Imperial Hellkite,
  Hunter Sliver, the amplify and provoke cards) — by five `card-author` agents and the lead, and
  28 blocked (`B219.json`).
- **"Any player may activate this ability" and "unless any player pays", and Prophecy — Prophecy
  is whole** (batch 222, the seventh middle walk, 2026-10-27, `effect:any-player-may-activate`,
  `cost:any-player-may-activate`, `effect:unless-any-player-pays`): **built**
  `ActivatedAbility.anyPlayer` (rule 602.2 — offered to every player, the activator controlling
  the ability, paying its costs and being "you" in its condition) and the rhystic `unless`
  (`chooser: "any-player"`, each player in turn from the active player, the next only once the one
  before declines; Browbeat's `takeDamage` option), both read by the scaffolder, with the eleven
  earlier cards they unblocked (Icy Prison, Browbeat, Breaking Point, Book Burning, Barbarian
  Bully, Feral Hydra, Oona's Prowler, Well of Knowledge, Deadly Designs, Aether Storm, Infinite
  Hourglass). 78 of Prophecy's 113 authored — Rhystic Tutor, Infernal Genesis, Excavation, the
  Spellshapers Alexi, Greel and Latulla, Avatar of Fury, Rhystic Lightning, Elephant Resurgence —
  by five `card-author` agents and the lead, and 35 blocked (`B222.json`).
- **Planeshift — Planeshift is whole** (batch 221, the sixth middle walk, 2026-10-27): 76 of its
  108 remaining new cards authored — the scaffolder finished the three kicker Battlemages and
  Stratadon; five `card-author` agents the rest: the five Lairs, the gating creatures (Cavern
  Harpy, Silver Drake, Horned Kavu…), the Familiars, Phyrexian Tyranny, Tahngarth, Nemata,
  Shifting Sky, Voice of All — and 32 blocked (`B221.json`), no feature built. Found and fixed:
  the five Medallions (`medallion()`) made every player's spells of their colour cost {1} less.
- **Torment — Torment is whole** (batch 220, the fifth middle walk, 2026-10-27): 85 of its 115
  remaining new cards authored — **built "discard X cards" as a spell's additional cost**
  (`cost:discard-x-cost`: `additionalCost.discard: "x"`, rules 601.2b and 601.2h, with a sacrifice
  effect's `count` and a search's `min` as amounts; the scaffolder reads the line;
  `discard-x-cost.test.ts`), on which the lead authored the seven Dreams and Firestorm (B175) and
  Channeled Force (B117); the scaffolder finished six, five `card-author` agents 72 — Grim
  Lavamancer, Faceless Butcher, Mortal Combat, Parallel Evolution, Llawan, the Possessed cycle,
  Krosan Restorer, Cephalid Aristocrat, Basking Rootwalla — and 30 blocked (`B220.json`).
- **Judgment — Judgment is whole** (batch 217, the fifth middle walk, 2026-10-27): 55 of its 102
  remaining new cards authored by five `card-author` agents — the Phantoms (Nishoba, Flock, Tiger,
  Nomad, Nantuko), the Wormfang Drake, Newt and Turtle, Valor, Seedtime, Grizzly Fate, Epic
  Struggle, Silver Seraph — and 47 blocked (`B217.json`), no feature built.
- **"And all other permanents with the same name as that permanent", and Darksteel — Darksteel
  is whole** (batch 214, the third middle walk, 2026-10-27, `condition:same-name-as-target`):
  **built** `CardFilter.sameNameAsTarget` (rule 201.2a — the target and its untargeted namesakes
  in one `-all` effect, a face-down target alone; the scaffolder reads the destroy, exile,
  return-to-hand and +N/+N forms) and authored the Echoing cycle with it and ten earlier cards:
  Maelstrom Pulse, Detention Sphere, Bile Blight, Declaration in Stone, Deputy of Detention,
  Banishment, Sever the Bloodline, Homing Lightning, Izzet Staticaster, Wake of Destruction. 68
  of Darksteel's 102 authored — Gemini Engine, Spellbinder, Vex, Furnace Dragon, Myr Matrix,
  Wirefly Hive, Pristine Angel — by five `card-author` agents and the lead, and 34 blocked
  (`B214.json`).
- **Nemesis — Nemesis is whole** (batch 223, the seventh middle walk's first batch, 2026-10-27):
  no engine change; fading authored as its two pieces (an enters-with fade counters replacement
  and an upkeep remove-or-sacrifice trigger). 67 of Nemesis's 104 left authored — Parallax Wave,
  Parallax Tide, Blastoderm, Massacre, Lin Sivvi, Ascendant Evincar, Accumulated Knowledge — by
  five `card-author` agents and the lead, and 37 blocked (`B223.json`), the sacrifice alternative
  cost (`cost:alt-cost-sacrifice`, four) leading.
- **Two kicker costs, and Apocalypse — Apocalypse is whole** (batch 218, the sixth middle walk,
  2026-10-27, `keyword:two-kicker-costs`): **built** "Kicker [A] and/or [B]" (rule 702.33b, f —
  `kicker.second`, offered as the first, the second or both; `self-kicked`'s `with` for "kicked
  with its [A] kicker" and "kicked twice"), read by the scaffolder, with the five volvers,
  Illuminate and six earlier cards (Archangel of Wrath, Ana Battlemage, Wastescape Battlemage,
  Vodalian Mindsinger, Stronghold Arena, Temporal Firestorm). 75 of Apocalypse's 100 authored —
  Fire // Ice, Spiritmonger, Prophetic Bolt, the Sanctuaries, the Penumbras, Gaea's Balance — by
  five `card-author` agents and the lead, and 25 blocked (`B218.json`). Forked Bolt, which had no
  `divided`, deals its damage again.
- **Scourge — Scourge is whole** (batch 216, the fourth middle walk's first batch, 2026-10-27):
  no engine change. 59 of Scourge's 90 authored — Decree of Justice, Karona False God, Ambush
  Commander, Pyrostatic Pillar, Xantid Swarm, Eternal Dragon, the Dragon Auras — by five
  `card-author` agents and the scaffolder, and 31 blocked (`B216.json`), non-mana morph costs
  leading with four.
- **Sunburst, and Fifth Dawn — Fifth Dawn is whole** (batch 213, the third middle walk's range
  taken by a newest-first session, 2026-10-26, `keyword:sunburst`): **built** sunburst (rule
  702.44 — the `sunburst()` helper, +1/+1 counters by its copiable creature type or charge
  counters, one per colour spent to cast it) and Modular—Sunburst, both read by the scaffolder,
  with Pentad Prism (B26). 70 of Fifth Dawn's 95 authored — Engineered Explosives, Vedalken
  Shackles, Etched Oracle, Helm of Kaldra, the Bringers, Raksha Golden Cub — by four
  `card-author` agents and the lead, and 25 blocked (`B213.json`).
- **A damage trigger's "that creature" for tap and exile, and the rest of Champions of Kamigawa —
  Champions is whole** (batch 212, the third middle walk's range taken by the newest-first
  walk's session, 2026-10-26, part of `trigger:trigger-recipient-ref`): **built** `tap` and
  `exile` taking `"trigger-recipient"` as `destroy` did — "whenever this creature deals combat
  damage to a creature, tap that creature and it doesn't untap during its controller's next
  untap step", "exile that creature" — and authored the seven earlier cards it unblocked (Kaldra
  Compleat, Queen of Ice, Frostwalk Bastion, Pit Spawn, Kashi-Tribe Elite, Matsu-Tribe Sniper and
  Birdstalker). 120 of Champions' last 145 authored — the five Zubera, Brothers Yamazaki, Hisoka's
  Guard, Shimatsu, Iname, Life Aspect, the Deceivers and the Kodama of the South Tree among them,
  by six `card-author` agents and the lead — and 25 blocked (`B212.json`).
- **Sacrifice or return lands as an alternative cost; the rest of Urza's Destiny, Starter 1999
  and Mercadian Masques' 95 most-played — Urza's Destiny and Starter 1999 are whole** (batch 227,
  the oldest-first walk, 2026-10-27, `cost:alt-cost-sacrifice`, `cost:alt-cost-return-lands`):
  **built** `alternativeCost.sacrifice` and `.returnToHand` (rule 118.9; paid as the cost is paid,
  601.2h), in the engine, the scaffolder and `alt-cost-sacrifice-return.test.ts`. 109 authored —
  Fireblast, Daze, Gush, Thwart, Crash, the five Flares, Hand of Emrakul, Demon of Death's Gate,
  the Borderposts, the storage lands, Larceny, Toymaker, the Rebels among them — and 33 blocked
  (`B227.json`).
- **Reveal any number of cards from your hand, the rest of Portal Three Kingdoms and Urza's
  Destiny's 60 most-played — Portal Three Kingdoms is whole** (batch 208, the oldest-first walk,
  2026-10-26, `cost:reveal-any-number-from-hand`): **built** "reveal any number of green cards in
  your hand" (rule 701.20a) — `look-and-choose`'s `"reveal"` destination over the hand, with
  `{ thisWay: "revealed" }` counting cards revealed from a hand — in the engine, the client's
  prompt, the scaffolder and `reveal-from-hand.test.ts`. 85 authored — Masticore, Donate, Flicker,
  Yavimaya Enchantress, Carnival of Souls, the Scents of Ivy, Jasmine and Brine, Lady Sun, Sima Yi
  among them — and 28 blocked (`B208.json`).
- **Time Spiral's first half, and abilities that work while a card is suspended** (batch 205, the
  middle walk, 2026-10-26; `trigger:functions-while-suspended`, rule 702.62b): `whileSuspended`
  triggers and `zone: "suspended"` activations — Greater Gargadon, Deep-Sea Kraken, Nihilith,
  Riftmarked Knight, Dinosaurs on a Spaceship — and the exile viewer's Activate. 70 of the set's
  95 most-played left authored (Draining Whelk, Living End, Bogardan Hellkite, the Slivers), 25
  blocked (`B205.json`).
- **Flip cards, the rest of Betrayers of Kamigawa — Betrayers is whole — and Champions of
  Kamigawa's 52 most-played** (batch 207, the third middle walk, 2026-10-26,
  `mechanic:flip-cards`): **built** flip cards (rule 710 — `flip: true` halves, the `flip` effect,
  the flipped status a copy reads by its own status, 707.3; `put-onto-battlefield`'s `flipped`;
  `flip-cards.test.ts`), taught to the scaffolder, and authored 14 of the 20 flip cards across
  Saviors, Betrayers and Champions (the ki cycle, Jushi Apprentice, Budoka Gardener, Orochi
  Eggwatcher, Initiate of Blood, Akki Lavarunner, Student of Elements, Homura, Kuon, Rune-Tail).
  80 authored with Iname, Death Aspect, the Myojin of Seeing Winds, Night's Reach, Life's Web and
  Infinite Rage, Night of Souls' Betrayal and Uyo, by five `card-author` agents and the lead; 39
  blocked (`B207.json`), splice's non-mana costs and temporary protection leading.
- **The rest of Scars of Mirrodin — Scars of Mirrodin is whole, and the newest-first walk's range
  with it** (batch 204, the newest-first walk, 2026-10-26): no feature built; an engine fix: a
  static's metalcraft condition counts its own artifact (Chrome Steed, Etched Champion and
  Razorfield Rhino needed three *other* artifacts). 40 of the 48 left authored — Rusted Relic,
  Molten-Tail Masticore, Tumble Magnet, the Trigons, Painsmith, Embersmith, Lifesmith, Rust Tick,
  Heavy Arbalest, Psychic Miasma, Glint Hawk Idol — by three `card-author` agents; 8 blocked
  (`B204.json`). Every set from Reality Fracture back to Scars of Mirrodin is whole.
- **Mirrodin Besieged whole and Scars of Mirrodin's next 50** (batch 199, the newest-first walk,
  2026-10-26): no feature built; a divided amount now survives a decision mid-resolution (Kuldotha
  Flamefiend), and Ashmouth Hound and Inferno Elemental trigger when blocked too. 82 of 104
  authored — Tezzeret, Agent of Bolas, Treasure Mage, Galvanoth, Quicksilver Gargantuan, Phyrexian
  Hydra, Hero of Oxid Ridge, Victory's Herald, Red Sun's Zenith, Mortarpod, Ratchet Bomb, the
  Spellbombs — four finished by the scaffolder, the rest by five `card-author` agents and the lead;
  22 blocked (`B199.json`), "for each Equipment attached" and "can block an additional creature"
  leading with two each. Mirrodin Besieged is whole.
- **Haunt, replicate, and Guildpact whole** (batch 206, the second middle walk, 2026-10-26,
  `keyword:haunt`, `keyword:replicate`): **built** haunt (rule 702.55 — the `haunt()` and
  `hauntSpell()` helpers exile the card haunting a target creature, `GameObject.haunting`; a
  `haunted-dies` trigger works from exile alone) and replicate (702.56 — a multikicker-style
  `kicker.keyword: "replicate"`, one cast trigger copying the spell once per payment), both taught
  to the scaffolder. 85 of Guildpact's 106 left authored — Ghost Council of Orzhova, Leyline of
  Lightning, Sky Swallower, Blind Hunter, Pyromatics, Gigadrowse, Tibor and Lumia, the Nephilim,
  the Magemarks and the bloodthirst creatures — by five `card-author` agents and the lead, with
  Shattering Spree and Lose Focus from earlier batches; 21 blocked (`B206.json`), nothing shared
  by more than one. Guildpact is whole. `haunt.test.ts`, `replicate.test.ts`.
- **Forecast, and Dissension whole** (batch 201, the second middle walk, 2026-10-26,
  `mechanic:forecast`): **built** forecast (rule 702.57 — the `forecast(ability)` helper: an
  ability of the card in its owner's hand, revealed, in their upkeep and once each turn; a
  card's once-each-turn record in a hand is now cleared each turn), taught to the scaffolder.
  85 of Dissension's 131 left authored — Momir Vig, Simic Visionary, Dovescape, Spell Snare,
  Skyscribing, Supply // Demand and the other split cards that run whole, the graft creatures and
  the Eidolons — by five `card-author` agents and the lead, with Piercing Rays and Spirit en-Dal
  from earlier batches; 46 blocked (`B201.json`), nothing shared by more than two. Dissension is
  whole. `forecast.test.ts`.
- **Horsemanship, Urza's Legacy whole and Portal Three Kingdoms' 30 most-played — Urza's Legacy
  is whole** (batch 203, the oldest-first walk, 2026-10-26, `keyword:horsemanship`): **built**
  horsemanship (rule 702.31: blocked only by creatures with it, blocks anything), in block
  legality, the bots' block math and evasion count, the scaffolder and the client's reminder;
  `horsemanship.test.ts`. 90 authored — Deranged Hermit, Bone Shredder, Second Chance, Thran Lens,
  Sun Quan, Lu Xun, Guan Yu among them, with Rolling Earthquake, Herald of Hoofbeats and The Girl in
  the Fireplace from batches 146, 30 and 93 — and 16 blocked (`B203.json`).
- **Ripple and recover, and Coldsnap whole** (batch 196, the second middle walk, 2026-10-26,
  `keyword:ripple`): **built** ripple (rule 702.60 — the `ripple(n, name)`
  helper: a `this-cast` trigger, a `may` reveal and a repeating free `cast-now` from the library
  top limited to the card's name; `cast-now`'s `repeat` now goes with `libraryTop` and `rest`, and
  `rest: "bottom-any-order"` asks the order, rule 401.4) and recover (rule 702.59 — the
  `recover(cost)` helper over the `fromGraveyard` dies trigger, a mana cost or half your life),
  both taught to the scaffolder. 79 of Coldsnap's 112 left authored — Adarkar Valkyrie, Skred,
  Soul Spike, Allosaurus Rider, Controvert, the five Surging cards and more, the "{G} or {W}"
  cumulative upkeeps as a hybrid cost — by five `card-author` agents and the lead; 33 blocked
  (`B196.json`), cumulative upkeep's other costs (six) and the Martyrs' reveal cost (five)
  leading. Coldsnap is whole. `ripple-recover.test.ts`.
- **Planar Chaos, whole** (batch 200, the middle walk's second range, 2026-10-26): no feature
  built. 73 authored — Teneb, the Harvester, Intet, the Dreamer, Life and Limb, Mirri the Cursed,
  Numot, the Devastator, the three split cards, eight Slivers and 65 more — by five `card-author`
  agents; 43 blocked (`B200.json`), suspend's exile-zone triggers and Suspend X leading.
- **Future Sight, whole** (batch 195, the middle walk's second range, 2026-10-26): no feature
  built. 76 authored — Korlash, Heir to Blackblade, Baru, Fist of Krosa, Bridge from Below,
  Narcomoeba, Storm Entity, Epochrasite, Barren Glory, Tarox Bladewing, Shah of Naar Isle and 67
  more — and 45 blocked (`B195.json`), fateseal and targets in exile leading with two each.
- **Splice onto Arcane, the rest of Saviors of Kamigawa — Saviors is whole — and Betrayers of
  Kamigawa's 72 most-played left** (batch 202, the third middle walk, 2026-10-26,
  `keyword:splice`): **built** splice with a mana cost (rule 702.47 — `CardDefinition.splice`;
  every set of splice cards in hand is its own cast variant, `splice` on the offer and the cast,
  the spliced cards' targets after the spell's own and their effects after its own, the cards
  revealed and left in hand), read by the scaffolder, with Goryo's Vengeance, Desperate Ritual,
  Everdream, Evermind, Spiritual Visit, Into the Fray and Splicer's Skill. 69 authored —
  Toshiro Umezawa, Sakiko, Mother of Summer, Shizuko, Caller of Autumn, Yomiji, Who Bars the
  Way, Oyobi, Who Split the Heavens, Genju of the Cedars and the rest — by five `card-author`
  agents and the lead; 43 blocked (`B202.json`). `keyword-splice.test.ts`.
- **Epic, and Saviors of Kamigawa's 100 most-played left** (batch 197, the third middle walk,
  2026-10-26, `keyword:epic`): **built** epic (rule 702.50 — the `epic` effect, last in the
  spell's sequence: its controller can't cast spells for the rest of the game,
  `PlayerState.cantCastSpellsForGame`, and an emblem's upkeep trigger copies the spell as it
  resolved, the copy marked `withoutEpic`), with Enduring Ideal and Endless Swarm; and the
  `bushido(n)` and `soulshift(n)` helpers, read by the scaffolder for Champions and Betrayers. 67
  authored — Sekki, Seasons' Guide, Kiyomaro, Iname as One, Skyfire Kirin, Measure of Wickedness,
  Barrel Down Sokenzan (sweep) and 61 more — by five `card-author` agents and the lead; 33 blocked
  (`B197.json`), splice onto Arcane leading with four. `keyword-epic.test.ts`.
- **"Look at target player's hand", and the rest of Urza's Saga — Urza's Saga is whole** (batch
  198, the oldest-first walk, 2026-10-26, `effect:look-at-target-player-hand`): **built** the
  `look-at-hand` effect (the hand shown to its looker alone, a `choose-from-zone` with nothing to
  pick, closed with Done) and `discard-chosen`'s `upTo` ("choose up to X cards from it"), taught
  to the scaffolder; with them Glasses of Urza, Clairvoyance, Sorcerous Sight, Talas Explorer,
  Ingenious Thief and Discordant Dirge. 57 of the set's last 81 authored — Somnophore, Electryte,
  Midsummer Revel, Torch Song, the Runes of Protection and the Hidden, Opal and Veiled enchantments
  among them — and 24 blocked (`B198.json`), "up to X targets" (`decision:x-targets`) and "becomes
  an enchantment" (`effect:set-types-temporary`) leading with three each.
- **The rest of Lorwyn — Lorwyn is whole** (batch 192, the middle walk's second range, 2026-10-26):
  **built** a "whenever you clash" trigger (rule 701.30, `trigger:clash` — each clashing player
  clashes, a `clashed` event apiece once the cards have moved, whoever started it; `won: true` for
  "clash and win"; "if you won" is the new `trigger-value` condition). 62 authored — Hostility,
  Gilt-Leaf Palace and Secluded Glen (their changeling blocker stale), Sylvan Echoes, Rebellion of
  the Flamekin, Entangling Trap, Hearthcage Giant, Gilt-Leaf Ambush and 54 more — and 20 blocked
  (`B192.json`), "reveal a card from your hand" as an additional cost leading with four.
- **The rest of Commander 2011 and New Phyrexia whole** (batch 194, the newest-first walk,
  2026-10-26): no feature built. 64 of 99 authored — Riku of Two Reflections, Tariel, Basandra,
  Jor Kadeen, Martyr's Bond, the Vows, the Splicers, Shrines and Exarchs, Whispering Specter,
  Reaper of Sheoldred, Auriok Survivors — four finished by the scaffolder, the rest by five
  `card-author` agents; 35 blocked (`B194.json`), the Chancellors' opening-hand reveal
  (`new:opening-hand-actions` — 5) and join forces (`new:join-forces` — 3) leading. Commander 2011
  and New Phyrexia are whole.
- **Echo, and Urza's Saga's 90 most-played left** (batch 193, the oldest-first walk, 2026-10-26,
  `keyword:echo`): **built** echo (rule 702.30 — the `echo(cost)` helper, a mana cost or any
  `UnlessOption`; its intervening if the `source-came-under-control-since-last-upkeep` condition,
  over `GameObject.controlSinceSeq` and `PlayerState.previousUpkeepSeq`), taught to the
  scaffolder; with it Urza's Saga's echo creatures (Crater Hellion, Albino Troll, Lightning Dragon
  and 11 more) and Karmic Guide, Mogg War Marshal, Orcish Hellraiser and Rakdos Headliner from
  earlier batches. 70 of the half's 90 authored — Lotus Blossom, Karn, Silver Golem, Confiscate,
  Ill-Gotten Gains, Thran Turbine, Barrin's Codex and more — by five `card-author` agents and the
  lead; 20 blocked, two at most per need (`B193.json`). `echo.test.ts`.
- **The rest of Innistrad and Magic 2012 whole** (batch 191, the newest-first walk, 2026-10-26):
  **built** a spell's additional cost of exiling N cards from your graveyard
  (`cost:exile-from-graveyard-additional` — `additionalCost.exileFromGraveyard`, read by the
  scaffolder), with the Skaabs: Skaab Goliath, Stitched Drake, Makeshift Mauler and five triaged
  earlier on it alone (Skaab Ruinator, Relentless Skaabs, Headless Skaab, Cobbled Lancer, Abhorrent
  Oculus). 77 authored — Chandra, the Firebrand, Master Thief, Chandra's Phoenix, the Empires
  cycle, the werewolves and bloodthirst's cards (an enters-with-counters replacement, rule
  702.54a) — and 23 blocked, one each (`B191.json`). Innistrad and Magic 2012 are whole.
- **Lorwyn's 90 most-played left** (batch 189, the middle walk's second range, 2026-10-26):
  **built** clash (rule 701.30, `mechanic:clash` — the `clash` effect: the opponent chosen, both
  top cards revealed, each player's top-or-bottom choice in APNAP order, `won` / `lost` with
  `"that-player"` the opponent, `repeat` for Hoarder's Greed), champion (rule 702.72,
  `keyword:champion` — the `champion()` helper over existing shapes, Mistbind Clique's "when a
  Faerie is championed" a reflexive trigger), a spell returning itself to its owner's hand as it
  resolves (rule 608.2n — `return-to-hand` of `"source"` from the stack), and `mill` of an object
  slot's controller. 81 authored — Mistbind Clique, Pestermite, Cloudthresher, Brion Stoutarm,
  Incendiary Command and 76 more, with eight Morningtide cards batch 186 blocked on clash or
  champion (Release the Ants, Titan's Revenge, Lightning Crafter and five more) — and 19 blocked,
  one or two each (`B189.json`).
- **The rest of Dark Ascension and Innistrad's next 60** (batch 188, the newest-first walk,
  2026-10-26): **built** "at the beginning of enchanted player's upkeep / draw step / end step"
  (`trigger:enchanted-player-step-begins` — `step-begins` with `who: "attached"`, read by the
  scaffolder), with Curse of the Bloody Tome, Curse of Oblivion and four Curses triaged earlier on
  it alone (Curse of Obsession, Curse of Unbinding, Torment of Scarabs, Cruel Reality). 83
  authored — Geist of Saint Traft, Garruk Relentless, Delver of Secrets, Helvault, Mayor of
  Avabruck and 78 more — and 21 blocked, one or two each (`B188.json`). Dark Ascension is whole.
- **The rest of Avacyn Restored and Dark Ascension's 40 most-played** (batch 185, the
  newest-first walk, 2026-10-26): **built** soulbond (rule 702.95, `keyword:soulbond` —
  `soulbond()`'s two triggers, a `{ scope: "paired" }` static, the `paired` filter clause, the
  pairing ended for good by 702.95e), with AVR's eleven soulbond cards and eleven triaged earlier
  on it alone (Deadeye Navigator, Tandem Lookout, Silverblade Paladin, Wolfir Silverheart and
  seven more). 89 authored — Falkenrath Aristocrat, Requiem Angel, Drogskol Captain, Ghoultree,
  Rite of Ruin and 84 more — and 28 blocked, one or two each (`B185.json`). Avacyn Restored is
  whole.
- **Magic 2013 whole and Avacyn Restored's 60 most-played** (batch 182, the newest-first walk,
  2026-10-26): **built** miracle (rule 702.94, `keyword:miracle` — `miracle: { cost }`: the first
  card drawn in a turn may be revealed, a `miracle-reveal` decision hidden from other seats, and
  its trigger offers the cast from hand for the miracle cost), with AVR's six miracles and nine
  triaged earlier on it alone (Temporal Mastery, Reforge the Soul, Entreat the Angels and six
  more); `damage-all` scoped to a targeted planeswalker's controller (Chandra's Fury). 83
  authored — Bonfire of the Damned, Sublime Archangel, Vexing Devil, Tibalt, Diabolic Revelation
  and 78 more — and 27 blocked, soulbond the most (`B182.json`). Magic 2013 is whole.
- **Morningtide whole** (batch 186, the middle walk's second range, 2026-10-26): **built** prowl
  (rule 702.76a, `keyword:prowl` — `prowl(mana)`, the `prowl` condition over the creature types
  each player dealt combat damage to a player with this turn, and `self-prowl-paid`) and kinship
  (`kinship()`, the `sharesCreatureTypeWith: "source"` filter), both read by the scaffolder. 78
  authored — the 12 kinship cards, Latchkey Faerie, Morsel Theft, Rhys the Exiled, Sage's
  Dousing, Stomping Slabs, the bannerets and kindred Equipment, with Enigma Thief and Notorious
  Throng from earlier batches — and 30 blocked, clash leading with 8 (`B186.json`). Morningtide is
  whole.
- **Shadowmoor, the rest of the set** (batch 183, the middle walk's second range, 2026-10-26,
  `2c35e3ea`): no feature built — hybrid mana, {Q}, -1/-1 counters, wither, persist and conspire
  (batch 180's) were all in. 60 of its last 80 authored by four `card-author` agents and the
  scaffolder — Wild Swing, Firespout, Demigod of Revenge, Tyrannize, Isleback Spawn, the Duos,
  Cohorts and Initiates and 50 more — and 20 blocked, one card a need but "attached to target
  creature" (`filter:attached-to-target`, two) (`B183.json`). With batch 180's half, Shadowmoor
  is whole.
- **Return to Ravnica, the rest of the set** (batch 179, the newest-first walk, 2026-10-26):
  **built** unleash (rule 702.98a, `keyword:unleash` — asked as it's about to enter, as riot is,
  and a `cant-block` restriction while it has any +1/+1 counter) and detain (rule 701.35a,
  `keyword:detain` — the `detain` effect: can't attack or block and no activated abilities until
  your next turn), with the set's twenty cards with either and three triaged earlier on them
  alone (Rakdos Drake, Exava, Rakdos Blood Witch, Lyev Decree). 97 of its 122 left authored —
  Niv-Mizzet, Dracogenius, Desecration Demon, Archon of the Triumvirate, Hypersonic Dragon,
  Firemind's Foresight and 92 more — and 25 blocked, one or two cards a need (`B179.json`).
  Return to Ravnica is whole.
- **Gatecrash, the rest of the set** (batch 176, the newest-first walk, 2026-10-26):
  **built** cipher (rule 702.99, `keyword:cipher` — `cipher: true`: as the spell's last step its
  controller may exile it encoded on a creature they control, which then casts a free copy
  whenever it deals combat damage to a player, for as long as the card stays exiled and the
  creature on the battlefield), with the set's nine cipher cards — Shadow Slice, Hands of Binding,
  Undercity Plague, Voidwalk and five more — and five triaged earlier on cipher alone (Hidden
  Strings, Stolen Identity, Whispering Madness, Writ of Return, Arcane Heist). 91 of its 116 left
  authored — Domri Rade, Gideon, Champion of Justice, Biovisionary, Luminate Primordial, Deathpact
  Angel and 86 more — and 25 blocked, one or two cards a need (`B176.json`). Gatecrash is whole.
- **Eventide, whole** (batch 177, the middle walk's second range, 2026-10-26): **built** retrace
  (rule 702.81a — `retrace: true`, its own `via: "retrace"` graveyard cast, a land card discarded,
  nothing exiling it; `keyword:retrace`) and the untap symbol {Q} (rule 107.6 — `AbilityCost.untap`;
  `cost:untap-symbol-cost`), both read by the scaffolder. 93 of its last 119 authored by five
  `card-author` agents and the lead — Figure of Destiny, Ashling, the Extinguisher, Dominus of
  Fealty, Nucklavee, Raven's Crime, Worm Harvest, the Hatchlings, Mimics and Hedge-Mages and 79
  more (EVE whole) — plus six elsewhere the two features unblocked (Formless Genesis, Throes of
  Chaos, Embrace the Unknown, Decaying Time Loop, Farmstead Gleaner, Umbral Mantle); 26 blocked
  (`B177.json`), chroma over cards that aren't permanents leading with four.
- **Dragon's Maze, the rest of the set** (batch 173, the newest-first walk, 2026-10-26):
  **built** fuse (rule 702.102, `keyword:fuse` — `fuse: true` on a split card's whole: from the
  hand it is cast as both halves for both costs, the left half's targets then the right's,
  resolved half by half), and authored all fifteen of its cards but Give // Take — Wear // Tear,
  Turn // Burn, Catch // Release, Beck // Call and ten more, with Gallifrey Falls // No More and
  Double Jump // Flying Kick from other sets. 62 of its 83 left authored — Voice of Resurgence,
  Aetherling, Blood Baron of Vizkopa, Tajic, Blade of the Legion, Emmara Tandris, Sire of
  Insanity, Savageborn Hydra and the Gatekeepers and Maze creatures among them: 47 by four
  `card-author` agents, the rest the lead. DGM is whole; 21 blocked (`B173.json`), unleash and
  detain two each.
- **"Only if you've been attacked this step", "creatures attacking you", "prevent all damage
  dealt to you this turn by …"** (batch 190, the oldest-first walk, 2026-10-26,
  `effect:prevent-damage-to-you-by-filter-this-turn`): the `attacked-this-step` condition (rule
  508.3b, per combat — Portal's eleven declare-attackers instants: Just Fate, Harsh Justice, Deep
  Wood, Command of Unsummoning …), the `attackingYou` filter (Blessed Reversal),
  `prevent-damage-to-you { by }` (Deep Wood, Scarecrow, Al-abara's Carpet) and
  `BEFORE_ATTACKERS_DECLARED` (Portal's eleven "activate only during your turn, before attackers
  are declared"). Fixed: a trigger's any-number group with fewer options than its minimum is
  removed (603.3d — Sea Drake), and a shuffle-into-library whose card has gone still shuffles
  (Angel of Fury). `attacked-this-step.test.ts`.
- **Portal and Portal Second Age, whole** (batch 190, the oldest-first walk, 2026-10-26): 89 of
  their 113 left authored — Flux, Exhaustion, Temporary Truce, Cruel Bargain, Harsh Justice, Sea
  Drake, Magma Giant, Return of the Nightstalkers and more — by five `card-author` agents and the
  lead; 24 blocked (`B190.json`). Both sets are whole.
- **Random-discard costs, buyback's non-mana costs, the compared-opponent target** (batch 187,
  the oldest-first walk, 2026-10-26, `cost:discard-at-random`, `cost:buyback-non-mana`,
  `target:opponent-compared`): an activated ability's `cost.discard.random` and a spell's
  `additionalCost.discardAtRandom` (Mage il-Vec, Ogre Shaman, Sonic Burst, Coral Helm, Draconian
  Cylix, Stormbind, Canyon Drake, Amok); `kicker.also` — a kicker's life, discard or sacrifice
  beside its mana, so buyback's non-mana costs (Slaughter, Pegasus Stampede, Reaping the Rewards,
  Flowstone Flood, Forbid, Constant Mists, Walk the Aeons); `{ kind: "opponent-compared", stat,
  by }` — "target opponent who has more life than you do as you activate this ability", judged
  only as chosen (Keeper of the Flame, Light, Mind and Beasts). Scaffolder templates for both
  costs; `set-exo-batch-1.test.ts`.
- **Exodus, whole** (batch 187, the oldest-first walk, 2026-10-26): 61 of its 92 left authored —
  Sphere of Resistance, Equilibrium, Slaughter, the Keepers, Mirozel, Manabond, Paroxysm, the
  spikes, Thopter Squadron and more — by five `card-author` agents and the lead; 31 blocked
  (`B187.json`). Exodus is whole.
- **Damage redirection, one-shot shields** (rule 614.9 — batch 184, the oldest-first walk,
  2026-10-26): `prevent-damage`'s and `prevent-damage-from-chosen-source`'s `redirectTo` — the
  damage dealt to another creature, planeswalker or player by the same source, doing nothing
  while that recipient is gone or no longer a creature; a scaffolder template;
  `damage-redirection.test.ts`. The five en-Kor creatures, Daughter of Autumn, Hazduhr the Abbot,
  Zhalfirin Crusader and Jade Monolith. Static redirections (Palisade Giant, Veteran Bodyguard)
  are still `replacement:damage-redirection`.
- **Stronghold, whole** (batch 184, the oldest-first walk, 2026-10-26): 53 of its last 77
  authored — Crovax the Cursed, Change of Heart, Shard Phoenix, Mind Games, the spikes, the
  en-Kor creatures, Hornet Cannon (a colorless Hornet token) and Spike Breeder (a Spike token,
  never printed) among them, by four `card-author` agents and the lead — 24 blocked (`B184.json`).
- **Licids** (batch 181, the oldest-first walk, 2026-10-26): the `become-licid-aura` effect
  (`GameObject.licid` — an Aura enchantment at its timestamp, without that ability, attached to
  the target) and the `end-licid-effect` special action (rule 116.2c), in the client's ability
  menu; a scaffolder template; `licid.test.ts`. With it Tempest's five and Stronghold's six.
- **Tempest, the rest — Tempest whole** (batch 181, the oldest-first walk, 2026-10-26): 59 of its
  last 88 authored — Unstable Shapeshifter, Magmasaur, Spirit Mirror, Flowstone Sculpture, the five
  Licids, Excavator, Commander Greven il-Vec and more, by five `card-author` agents and the lead —
  29 blocked (`B181.json`).
- **Buyback** (rule 702.27a — batch 178, the oldest-first walk, 2026-10-26): `kicker: { cost, keyword:
  "buyback" }`, the spell returned to its owner's hand as it resolves; mana costs only (Forbid,
  Constant Mists and Walk the Aeons wait on `cost:buyback-non-mana`). A scaffolder template;
  `buyback.test.ts`. With it Capsize, Reiterate, Mystic Speculation, Haze of Rage, Sprout Swarm,
  Recruit the Worthy and Tempest's six.
- **Tempest, first half** (batch 178, the oldest-first walk, 2026-10-26): its 90 most-played of
  178 left — 63 authored by five `card-author` agents and the lead (Eladamri, Lord of Leaves,
  Apocalypse, Mogg Fanatic, Starke of Rath, Rolling Thunder, Extinction, Choke, Evincar's Justice
  and 55 more), 27 blocked (`B178.json`); 88 left.
- **Weatherlight, whole** (batch 175, the oldest-first walk, 2026-10-26): no feature built. 71 of
  its last 119 authored by five `card-author` agents and the lead — Null Rod, Abduction, Angelic
  Renewal, Teferi's Veil, Aether Flash, Gallowbraid, Morinfen, Maraxus of Keld and 63 more (WTH 105
  of 161); 48 blocked (`B175.json`), graveyard order leading with 11.
- **Visions, whole** (batch 172, the oldest-first walk, 2026-10-26): **built** the Mirage block's
  "you may cast this spell as though it had flash … sacrifices it at the beginning of the next
  cleanup step" (`flashThenSacrifice`, `effect:flash-cast-sacrifice`) and the cleanup step's
  delayed triggers and priority window (`"next-cleanup"`, rule 514.3a —
  `effect:delayed-trigger-next-cleanup`), with a scaffolder template. 67 of its last 113 authored
  by five `card-author` agents and the lead — Nekrataal, Betrayal, Femeref Enchantress, Undo,
  Bogardan Phoenix, Teferi's Realm, Spider Climb and 60 more (VIS 112 of 167) — plus Mirage's
  Lightning Reflexes, Armor of Thorns, Grave Servitude and Soar and Alliances' Thawing Glaciers;
  46 blocked.
- **The rest of Shards of Alara and Magic 2011** (batch 174, the middle walk's last, 2026-10-26):
  "begin the game with it on the battlefield" (rule 103.6a, the Leylines) built. 68 authored —
  Frost Titan, Mitotic Slime, Sphinx Sovereign, Covenant of Minds, the Heralds and 59 more, with
  Leyline of Anticipation, Sanctity, the Void and Vitality and Quicksilver, Brash Blur; 27 blocked.
  The middle walk's range (M11 and ROE back to ALA) is done.
- **Conflux, whole, and Shards of Alara's most-played** (batch 171, the middle walk, 2026-10-26):
  no engine change. 80 of the 109 authored — Ranger of Eos, Kresh the Bloodbraided, Rafiq of the
  Many, Sarkhan Vol, Mayael the Anima, Goblin Assault, Wild Nacatl, Knight-Captain of Eos,
  Apocalypse Hydra, Invincible Hymn and 70 more: Gluttonous Slime and Magma Spray finished by the
  scaffolder, 78 by five `card-author` agents. CON is whole; 54 of Shards of Alara left. 29
  blocked (`B171.json`), the devour count (`amount:creatures-devoured`, 3) the most shared.
- **Theros, the rest of the set, and Magic 2014, whole** (batch 170, the newest-first walk,
  2026-10-26): no feature built. 79 of the 95 authored — Garruk, Caller of Beasts, Xathrid
  Necromancer, Ring of Three Wishes, Banisher Priest, Imposing Sovereign, Pyromancer's Gauntlet,
  the five Magus staffs, Steelform, Battle, Thorncaster and Groundshaker Sliver and 63 more: four
  finished by the scaffolder, 75 by five `card-author` agents. THS and M14 are whole; 16 blocked
  (`B170.json`), one or two each.
- **Mirage, the rest of the set** (batch 169, the oldest-first walk, 2026-10-26; its first half
  was batch 166): no feature built. 67 of its last 110 authored by five `card-author` agents and the
  lead — Catacomb Dragon, Reign of Terror, Kaervek's Hex, Tidal Wave, Reign of Chaos, Mist Dragon,
  Ventifact Bottle, Purraj of Urborg, Jungle Patrol and 58 more (MIR 227 of 312); 43 blocked,
  Mirage's flash-and-sacrifice rider (`effect:flash-cast-sacrifice`, 3) the most shared.
- **Commander 2013, whole, and Theros's most-played** (batch 167, the newest-first walk,
  2026-10-26): the `sacrifice` trigger's `selfOnly` — "when you sacrifice this Aura", however it's
  sacrificed (the Ordeals' ruling; the scaffolder's "When you sacrifice this …"). 78 of the 111
  authored — Master of Waves, Polukranos, World Eater, Fleecemane Lion, Prognostic Sphinx,
  Shipbreaker Kraken, four Ordeals, Daxos of Meletis, Sydri, Galvanic Genius and 67 more: nine
  bestow creatures finished by the scaffolder, four Ordeals by the lead, 65 by five `card-author`
  agents. C13 is whole; 35 of Theros left. 33 blocked (`B167.json`).
- **Born of the Gods, the rest of the set** (batch 164, the newest-first walk, 2026-10-25):
  **tribute** built (rule 702.104 — `tribute: N` on the card, asked as it's about to enter on the
  `choose-creature-type` decision with a prompt the client shows; the `tribute-not-paid`
  condition, kept in last-known information; the scaffolder's "Tribute N" and "if tribute wasn't
  paid"). 91 of the set's 104 left authored by five `card-author` agents and the lead — Pharagax
  Giant, Nessian Wilds Ravager, Felhide Spiritbinder, Pain Seer, Champion of Stray Souls, Searing
  Blood and 85 more; BNG is whole. 13 blocked, one each.
- **Magic 2010 and Alara Reborn, the rest of each** (batch 168, the middle walk, 2026-10-26): no
  engine change. 82 authored — Gorger Wurm finished by the scaffolder, 81 by five `card-author` agents
  (Thraximundar, Djinn of Wishes, Finest Hour, Karrthus, Slave of Bolas, Spellbreaker Behemoth,
  Anathemancer, the Sojourners); M10 and ARB are whole. 38 blocked (`B168.json`), the five
  Borderposts on `cost:alt-cost-return-lands`.
- **Zendikar, whole** (batch 165, the middle walk, 2026-10-25): no engine change. 87 authored — 8
  finished by the scaffolder, 79 by five `card-author` agents (Journey to Nowhere, Goblin Guide, Kor
  Skyfisher, Nissa Revane, Chandra Ablaze, Punishing Fire, Kalitas, Bloodchief of Ghet, the Expeditions
  and Quests, nine Traps); 26 blocked (`B165.json`).
- **Worldwake, whole** (batch 162, the middle walk, 2026-10-25): `{ timesKicked: "source" }` (a
  multikicker count as an effect amount — Spell Contortion, Wolfbriar Elemental, Bloodhusk Ritualist,
  Deathforge Shaman, Lightkeeper of Emeria) and `StaticAbility.setColors` (layer 5 — the five colored
  Zendikons) built. 60 authored by four `card-author` agents and the lead; 16 blocked (`B162.json`).
- **Journey into Nyx, the rest of the set** (batch 161, the newest-first walk, 2026-10-25):
  **bestow** built (rule 702.103 — `bestow` on the card, an `overload` variant labelled "bestow";
  `GameObject.bestowed` and `bestowedDefinition`, the scaffolder's "Bestow {cost}"). 84 of the
  set's 103 authored by five `card-author` agents and the lead — Eidolon of the Great Revel,
  Launch the Fleet, Pharika, God of Affliction, King Macar, the Gold-Cursed, Hypnotic Siren,
  Spawn of Thraxes and 78 more — and nine older bestow cards a sixth agent took (Nyxborn Hydra,
  Eidolon of Countless Battles, Nighthowler, Springheart Nantuko, Kestia, the Cultivator and four
  more); 21 blocked, none on any one feature but "all Auras attached to it" (2).
- **Rise of the Eldrazi, whole** (batch 159, the middle walk, 2026-10-25): level up and umbra armor
  built (`levelUp`/`levelBand`/`levelStatic`, the `umbra-armor` keyword, both taught to the
  scaffolder). 102 authored by five `card-author` agents and the lead — Vengevine, Student of
  Warfare, Bear Umbra, Ancient Stirrings, Estrid, the Masked, Drana, Kalastria Bloodchief,
  Lighthouse Chronologist and 95 more, among them nine umbras, Estrid and two levelers earlier batches
  had blocked; 34 blocked, none on any one feature.
- **Magic 2015 and Conspiracy, the rest of both sets** (batch 158): **parley** built (a
  `reveal-top` with `who` and the `{ thisWay: "revealed" }` amount; the `parley` helper and a
  scaffolder template). 86 authored by five `card-author` agents and the lead — Garruk, Apex
  Predator, Nissa, Worldwaker, Muzzio, Visionary Architect, Kurkesh, Onakke Ancient, Coercive
  Portal, Dack's Duplicate, Selvala's Charge and the four older parley cards it unblocked
  (Selvala, Explorer Returned, Phabine, Boss's Confidant, Storm Fleet Negotiator, Cutthroat
  Negotiator); 27 blocked, "last turn" life loss (2) the most shared (2026-10-25).
- **Alliances, whole** (batch 163, the oldest-first walk): **built** the `exileTop` cost ("Exile
  the top N cards of your library"). 48 of its last 117 authored by five `card-author` agents and
  the lead — Gorilla Shaman, Contagion, Phelddagrif, Lord of Tresserhorn, Royal Decree, Gargantuan
  Gorilla, Exile, Dystopia, Browse, Royal Herbalist; 69 blocked, the lands' "sacrifice a … instead"
  entry and banding (4 each) the most shared (2026-10-25).
- **Homelands, whole** (batch 160, the oldest-first walk): no feature built. 46 of its last 79
  authored by five `card-author` agents — Koskun Falls, Primal Order, Chain Stasis, Serrated
  Arrows, Feroz's Ban, Drudge Spell, Sengir Autocrat, Truce, Didgeridoo, Rashka the Slayer; 33
  blocked, "doesn't untap during your next untap step" (3) the most shared (2026-10-25).
- **Commander 2014 and Khans of Tarkir, the rest of both sets** (batch 157): no feature built. 90
  authored by five `card-author` agents and the lead: Murderous Cut, Wingmate Roc, Nahiri, the
  Lithomancer, Sorin, Solemn Visitor, End Hostilities, See the Unwritten, Angel of the Dire Hour,
  Butcher of the Horde and 82 more; 31 blocked, the leader a morph cost that reveals a card
  (`cost:morph-reveal-card` — five) (2026-10-25).
- **Fate Reforged, the rest of the set** (batch 156): no feature built — `return-from-graveyard`'s
  filter now reads the spell's X (Rally the Ancestors) and a filter's `colorless: false` means one
  or more colours. 83 authored by five `card-author` agents and the lead: Dromoka, the Eternal,
  Ojutai, Soul of Winter, Shu Yun, the Silent Tempest, Daghatar the Adamant, Yasova Dragonclaw,
  Temur War Shaman, Mastery of the Unseen, Supplant Form, Write into Being, the Runemarks and the
  dash and bolster commons; FRF has no card left untriaged. 20 blocked, a non-Aura enchantment
  becoming an Aura the most shared (2026-10-25).
- **Eldritch Moon, the rest of the set** (batch 143): **emerge** built (rule 702.119 — an
  alternative cost sacrificing a creature, or an artifact for "emerge from artifact", the total
  cost reduced by its mana value; one cast offer per permanent it could sacrifice), taught to the
  scaffolder; 97 authored by four `card-author` agents and the lead — Elder Deep-Fiend, Decimator
  of the Provinces, Identity Thief, Voldaren Pariah, Lone Rider, Oath of Liliana, Blessed
  Alliance, Curious Homunculus and 89 more, with Twisted Riddlekeeper (MH3) and Cresting
  Mosasaurus (REX), which emerge also unblocked; 31 blocked (`B143.json`) (2026-10-25).
- **Conspiracy: Take the Crown, whole** (batch 142): the `monstrous` filter clause (rule
  701.37b — "as long as this creature is monstrous": Domesticated Hydra, Skittering Crustacean,
  Sinuous Vermin, Chillerpillar) built, and melee's count fixed to the opponents attacked as
  declared (702.121a), not those still attacked; 45 authored by two `card-author` agents and the
  lead — Liliana, the Last Hope, Kaya, Ghost Assassin, Besmirch, Grenzo's Ruffians, Custodi
  Soulcaller, the council's dilemma cards, and the fifteen draft-matters cards as they play
  outside a draft (their rulings' "you didn't draft one" case: Archdemon of Paliano, Pyretic
  Hunter, Garbage Fire, Regicide and eleven more); CN2 has no card left untriaged. 16 blocked,
  "whenever you become the monarch" the most shared (2026-10-25).
- **Commander 2016 and Kaladesh, whole** (batch 141): **undaunted** (rule 702.125a, the
  `selfCostReduction` amount `{ opponents: true }`; the scaffolder reads it, and improvise's
  keyword line) built; 120 authored by five `card-author` agents and the lead — Saheeli Rai,
  Verdurous Gearhulk, Confiscation Coup, Depala, Pilot Exemplar, Akiri, Line-Slinger, Ludevic,
  Divergent Transformations and the other undaunted cards (Curtains' Call among them), with eight
  earlier improvise cards rechecked (Whir of Invention, Organic Extinction, Kappa Cannoneer,
  Bottle-Cap Blast and four more); C16 and KLD have no card left untriaged. 34 blocked, "crews a
  Vehicle" the most shared (2026-10-25).
- **Dragons of Tarkir, the whole set** (batch 155): dash (rule 702.109a — `dash: { cost }`, an
  alternative cast giving haste and a return to the owner's hand at the next end step, from the
  hand or the command zone) and bolster (rule 701.39a — the `bolster` effect, chosen among the
  least-toughness creatures as it resolves), both read by the scaffolder; and a command-zone
  commander with more than one way to cast it now opens a menu of them. 122 authored — four
  `card-author` agents and the lead: Ragavan, Nimble Pilferer, Kolaghan, the Storm's Fury,
  Anafenza, Kin-Tree Spirit, Flamerush Rider and four more that waited only on dash or bolster,
  Collected Company, Descent of the Dragons, Necromaster Dragon, Swift Warkite, Ojutai's Command
  and Dromoka's Gift (2026-10-24).
- **Magic Origins, the rest of it** (batch 154): renown (rule 702.112 — the `renown()` helper,
  the `renown` effect and the `renowned` designation, a filter clause, with a `becomes-renowned`
  trigger; read by the scaffolder) and `return-to-hand-all` reading X in its filter. 84
  authored — three `card-author` agents and the lead: the 20 renown cards, Constable of the
  Realm and Aragorn, Hornburg Hero (which waited only on renown), Demonic Pact, Hixus, Prison
  Warden, Kothophed, Soul Hoarder, Erebos's Titan, Displacement Wave, Sigil of Valor and Gideon's
  Phalanx (2026-10-24).
- **Battle for Zendikar, the rest of it** (batch 153): awaken (rule 702.113 — `overload` with
  `keyword: "awaken"` and the `awaken()` helper, the land the last target; read by the
  scaffolder). 108 authored — four `card-author` agents and the lead: Ruinous Path, Gideon, Ally
  of Zendikar, Kiora, Master of the Depths, Planar Outburst, Part the Waterveil, Ugin's Insight,
  Aligned Hedron Network, Veteran Warleader and the other awaken spells (2026-10-23).
- **Oath of the Gatewatch and Commander 2015, whole** (batch 152): surge (rule 702.117 —
  `alternativeCost` with `keyword: "surge"`, `self-surge-paid`) and "if that creature would die
  this turn, exile it instead" (`exile-if-dies-this-turn` — a per-object turn number read in
  `moveObject`), with its "if a creature dealt damage this way would die" form, all three read
  by the scaffolder. 121 authored — four `card-author` agents and the lead: Reality Smasher,
  Kozilek's Return, Crush of Tentacles, Mawloc, Kalemne, Disciple of Iroas, Daxos the Returned,
  Gigantoplasm, Lava Coil, Anger of the Gods, Scorching Dragonfire and the 27 other cards
  earlier batches had blocked on the exile replacement (2026-10-23).
- **Shadows over Innistrad, whole** (batch 151): the werewolves' "if no spells were cast last
  turn, transform" built (`spells-cast-last-turn`, the scaffolder reading both faces' lines),
  with damage to a trigger's object (`damage.target: "trigger-object"`) and the all-hands count;
  a double-faced card told to enter transformed is judged by its back face (Startled Awake).
  137 authored — five `card-author` agents and the lead: the eleven werewolves, Ulrich of the
  Krallenhorde, Duskwatch Recruiter, Sigarda, Heron's Grace, Olivia, Mobilized for War, Nahiri,
  the Harbinger, Prized Amalgam, Startled Awake, Ornery Goblin, Caltrops and Storm, Queen of
  Wakanda; SOI is 230 of 267. 31 blocked, "exile it instead if it would die this turn" the most
  shared (30 cards now) (2026-10-23).
- **Conspiracy: Take the Crown and Eldritch Moon, whole** (batch 150): **emerge** built (rule
  702.119 — `emerge: { cost, from? }`, one cast offer per creature that could be sacrificed, its
  mana value off the total cost after increases) and "as long as this creature is monstrous"
  (the `monstrous` filter clause); melee fixed to count the opponents attacked as declared.
  123 authored — five `card-author` agents and the lead: Elder Deep-Fiend, Wretched Gryff,
  Decimator of the Provinces, Identity Thief, Lunar Force, Noosegraf Mob, Bedlam Reveler,
  Custodi Soulcaller, Colossus of Akros and the other monstrous cards; CN2 is 34 of 67, EMN 158
  of 199. 59 blocked, meld and the draft-only cards the most shared (2026-10-23).
- **Commander 2016 and Kaladesh, whole** (batch 149): no engine change; 101 authored by five
  `card-author` agents — Aetherstorm Roc, Demon of Dark Schemes, Nissa, Nature's Artisan,
  Fateful Showdown, Architect of the Untamed and 96 more; C16 is 39 of 56, KLD 213 of 246. 34
  blocked, undaunted the most shared (2026-10-23).
- **"Until end of turn, whenever …"** (batch 147; 2026-10-23): the leading blocker
  (`effect:delayed-trigger-rest-of-turn`, 39 cards) built as a `delayed-trigger` at `{ whenever }`,
  with its own targets and "until your next turn"; 34 cards authored on it (Massacre Girl, Vraska
  the Unseen, Basri Ket, Jaya, Fiery Negotiator, Glimpse of Nature and 29 more).
- **Aether Revolt, whole** (batch 140): **improvise** (rule 702.126a, on convoke's machinery —
  artifacts, generic mana only, the client's bar saying so) built; 99 authored by five
  `card-author` agents and the lead — Herald of Anguish, Reverse Engineer, Metallic Rebuke,
  Maverick Thopterist and the other improvise cards, Ajani Unyielding, Tezzeret the Schemer,
  Yahenni's Expertise, Treasure Keeper — with five "discard any number" rechecks (Neheb,
  Dreadhorde Champion, Cavalier of Flame, Celes, Illuminate History, The Elder Dragon War); AER
  is 161 of 186. 27 blocked, "discard up to N" the most shared (2026-10-22).
- **Amonkhet, whole** (batch 139): **embalm** (`embalmAbility`, rule 702.128a), **"lands you
  control don't untap during your next untap step"** (`skip-next-untap`, later lands included —
  the Gods' Last cards) and **"discard any number of cards"** (the discard decision's `upTo`,
  with the client's discard bar) built; 136 authored by six `card-author` agents and the lead —
  Kefnet, Bontu, Hazoret, Oketra, Rhonas's cycle, Gideon, Martial Paragon,
  Liliana, Death Wielder, Cut // Ribbons and 13 more aftermath cards, Sacred Cat — with 18
  rechecked from earlier batches (Kozilek, Butcher of Truth, Ulamog, the Infinite Gyre, Primal
  Command, Feldon's Cane, The Mending of Dominaria, Pride Sovereign); AKH is 213 of 241. 28
  blocked, "choose a card name" the most shared (2026-10-22).
- **Hour of Devastation, whole** (batch 138): **aftermath** (rule 702.127a — the second half
  cast only from a graveyard, then exiled), **exert as an activation cost** (`exertSelf`, rule
  701.43, read by the scaffolder) and **"shuffle your graveyard into your library"** built; 89
  of its last 114 authored by four `card-author` agents and the lead — Hour of Devastation,
  God-Pharaoh's Gift, Nicol Bolas, the Deceiver, Samut, Champion of Wits, Imminent Doom, nine
  aftermath split cards; HOU is 152 of 186. 25 blocked; the Gods' Last cards' "lands don't
  untap" the most shared (5) (2026-10-22).
- **Ixalan and Commander 2017, whole** (batch 137): no engine change — raid, explore, enrage,
  Treasure, crew and the flip enchantments were all there already. 111 cards authored by five
  `card-author` agents and the lead (14 explore cards the scaffolder finished) — Raging
  Swordtooth, Vindictive Lich, Kindred Boon, Conqueror's Galleon, Vance's Blasting Cannons,
  Arguel's Blood Fast, Jace, Ingenious Mind-Mage, Huatli, Dinosaur Knight, Wasitora, Mathas;
  XLN is 217 of 245, C17 38 of 56. 28 blocked, none sharing a feature (2026-10-22).
- **Ice Age, whole** (batch 136): **cumulative upkeep** built (rule 702.24, the
  `cumulativeUpkeep(cost)` helper on a new `unless` option `times`), the scaffolder taught it;
  126 of its last 256 cards authored by eight `card-author` agents and the lead — Polar Kraken,
  Illusions of Grandeur, Lhurgoyf, Jokulhaups, Hydroblast, Abyssal Specter, Hecatomb, Fiery
  Justice, the depletion lands, the Talismans and Scarabs; 130 blocked, banding (11) the most
  shared (2026-10-21).
- **Fallen Empires, whole** (batch 135): **"whenever ~ attacks and isn't blocked"** (rule
  509.3g, with its delayed form and "assigns no combat damage this turn"), **removing any number
  of counters as a cost** (X announced as it's activated) and **state triggers** (rule 603.8)
  built, the scaffolder taught all three; 48 of its last 79 cards authored by two `card-author`
  agents and the lead — Hymn to Tourach, the five storage lands, the Thallids, Farrel's Zealot,
  Homarid, Delif's Cone — plus 24 earlier cards the features unblocked (Dark Depths, Darksteel
  Reactor, Endrek Sahr, Mazemind Tome, the five Mana Batteries, Guiltfeeder, Haruspex,
  Hourglass of the Lost…); 31 blocked, banding (3) the most shared (2026-10-21).
- **The Dark, whole** (batch 134): 37 of its last 82 cards authored by three `card-author` agents
  on existing features — Safe Haven, Martyr's Cry, Venom, War Barge, Angry Mob, Banshee, Eater of
  the Dead, Festival, Uncle Istvan, Gaea's Touch; 45 blocked, mostly one apiece (2026-10-21).
- **Legends, whole** (batches 132-133): **rampage**, the **world rule** (704.5k), **"for as long as
  you control ~"** and **"can be blocked as though it didn't have landwalk"** built, the scaffolder
  taught rampage and the landwalk line; 122 of its last 219 cards authored by eight `card-author`
  agents and the lead — Nicol Bolas, Chromium, Palladia-Mors, Arcades Sabboth, Vaevictis Asmadi,
  The Tabernacle at Pendrell Vale, Moat, Kismet, Rubinia Soulsinger, Hazezon Tamar — plus ten earlier
  cards "for as long as you control" unblocked (Dragonlord Silumgar, Aegis Angel, Aladdin, Roil
  Elemental…); 97 blocked, banding (11) the most shared (2026-10-21).
- **Arabian Nights and Antiquities, whole** (batch 131): **"you may choose not to untap"** (rule
  502.3 — a choice in the untap step, without priority) and the **"for as long as ~ remains
  tapped"** duration (611.2b) built and taught to the scaffolder; 45 of their last 106 cards
  authored by four `card-author` agents and the lead — Ashnod's Battle Gear, Phyrexian Gremlins,
  Bottle of Suleiman, Erhnam Djinn, Mijae Djinn, Hurkyl's Recall, Shatterstorm — plus four earlier
  cards (Immovable Rod, The Blackstaff of Waterdeep, Entrancing Lyre, Hedge Whisperer); 61 blocked,
  banding (5) the most shared (2026-10-21).
- **Limited Edition Alpha, whole** (batch 130 — the first of the oldest-first walk), and Beta's
  last card: **a source of your choice** (rule 609.7 — the Circles of Protection, Reverse Damage,
  Healing Grace) and **colour setting** (`become-color`, layer 5 — the Laces, the Wisps) built
  and taught to the scaffolder; 79 Alpha cards authored by five `card-author` agents and the lead
  — Mind Twist, Icy Manipulator, Terror, Lord of the Pit, Cockatrice, Force of Nature, Plague Rats;
  58 blocked, banding (4) the most shared (2026-10-21).
- **Rivals of Ixalan, whole** (batch 129): its last 99 cards, with **ascend** built (rule
  702.131 — the city's blessing on permanents, any time, and on spells as they resolve; a 🏛️
  badge on the player panel) and taught to the scaffolder; 73 RIX cards authored and 11 earlier
  ascend cards unblocked (Ocelot Pride, Twilight Prophet, Wayward Swordtooth, Tendershoot Dryad,
  Radiant Destiny, Arch of Orazca…) by four `card-author` agents and the lead; RIX is 147 of 178.
  A battle whose controller left the game no longer asks them for a new protector (a fuzzer
  stall) (2026-10-21).
- **Dominaria, whole** (batch 128): its last 119 cards, 84 authored by four `card-author`
  agents and 5 by the scaffolder (kicker on permanents and "if it was kicked," taught to it) —
  Teferi, Timebender, Chandra, Bold Pyromancer, Hallar, the Firefletcher, Grunn, the Lonely King,
  Kwende, Pride of Femeref, Zahid, Djinn of the Lamp; 30 blocked, one card a need but a kicker that
  sacrifices (Goblin Barrage, Vicious Offering) (2026-10-21).
- **Commander 2018 and Core Set 2019, whole** (batch 126): their last 109 cards, 76 authored by
  four `card-author` agents and 2 by the lead — the five Storms, Ajani, Adversary of Tyrants,
  Liliana, the Necromancer, Lena, Selfless Champion, Isareth the Awakener, Chromium, the Mutable;
  "can't be blocked this turn" built as a restriction, so a later loss of abilities can't take it
  (rule 611.2c — Chromium, Tezzeret's Gatebreaker, and War of the Spark's Jace, Arcane
  Strategist); 31 blocked, umbra armor the only need shared (2026-10-21).
- **Battlebond, whole** (batch 127): its last 58 cards, 26 authored by two `card-author` agents,
  "your team" read as "you" (rule 102.4) — Krav, the Unredeemed, Regna, the Redeemer, Sylvia
  Brightspear, Khorvath Brightflame, Virtus the Veiled, Archon of Valor's Reach; 32 blocked, 16 of
  them on assist and 4 on friend or foe (2026-10-21).
- **Ravnica Allegiance, whole, with spectacle and afterlife** (batch 124): RNA's last 139 cards,
  113 authored by five `card-author` agents (restarted once, after an interruption stopped
  them) and the lead, with **spectacle** (an `alternativeCost` gated on an opponent losing life;
  `self-spectacle-paid`) and **afterlife** built and the scaffolder reading adapt — Prime
  Speaker Vannifar, The Haunt of Hightower, Light Up the Stage, Skewer the Critics, Biogenic
  Ooze, Angel of Grace, Gutterbones, the guild split cards (2026-10-21).
- **Guilds of Ravnica, whole, with jump-start and mentor** (batch 125): GRN's last 131 cards, 105
  authored by five `card-author` agents and the lead (and Quasiduplicate and Start the TARDIS
  from earlier), with **jump-start** built (rule 702.133 — the flashback cast for the card's own
  mana cost plus `discard: 1`) and a `mentor()` helper, both read by the scaffolder — Arclight
  Phoenix, Lazav, the Multifarious, Ral, Caller of Storms, Vraska, Regal Gorgon, Pelt Collector,
  Aurelia, Exemplar of Justice, the guild split cards (2026-10-21).
- **War of the Spark, whole, and entwine** (batch 123): WAR's last 112 cards, 82 authored by four
  `card-author` agents and the lead (the amass cards the scaffolder finished); and **entwine**
  built (rule 702.42 — a kicker keyword with `castModal.kickedModes`; an entwined spell isn't a
  kicked spell), with Tooth and Nail, Kaya's Guile, Goblin War Party, Savage Beating, Gravedig,
  Mirage Mockery, Road of Return, Flourishing Strike and Unbounded Potential (2026-10-21).
- **Modern Horizons, whole, and pitch costs** (batch 122): MH1's last 112 cards, 86 authored by
  four `card-author` agents and the lead, with **pitch costs** built — "[if it's not your turn,]
  you may [pay 1 life and] exile a blue card from your hand rather than pay this spell's mana
  cost" and the Incarnations' "Evoke—Exile a white card from your hand" (`alternativeCost.
  exileFromHand`, `evoke.exileFromHand`), which also brought in Force of Will, Force of
  Negation, Force of Despair, Force of Vigor, Solitude, Grief, Fury, Subtlety, Snapback,
  Misdirection, Pyrokinesis and Fury of the Horde (2026-10-21).
- **Commander 2019 and Core Set 2020, whole** (batch 121): C19's last 28 cards (11 authored)
  and M20's last 89 (74 authored), by five `card-author` agents and the lead, no engine change —
  Volrath, the Shapestealer, Sevinne, the Chronoclasm, Ghired, Conclave Exile, the M20
  planeswalkers (Chandra, Flame's Fury and Novice Pyromancer, Ajani, Inspiring Leader, Sorin,
  Vampire Lord, Mu Yanling, Celestial Wind, Vivien, Nature's Avenger) with their support cards,
  and the Elementals; 32 blocked (2026-10-21).
- **Throne of Eldraine, whole** (batch 120): its last 137 cards, 107 authored, 30 blocked, by
  seven `card-author` agents and the lead, with **"doesn't untap during its controller's untap
  step"** on what a static reaches (the `"doesnt-untap"` restriction, rule 502.3 — Tractor Beam,
  Back to Basics) and **adamant** (mana spent by colour — `manaSpentOfColors`,
  `manaSpentOfOneColor`); plus 28 earlier cards the two unblocked (Ikoria's Mythos, the Lorwyn
  Incarnations Vibrance, Wistfulness, Emptiness, Catharsis and Deceit, Void Mirror, Intruder
  Alarm, T-45 Power Armor and more) (2026-10-20).
- **The cards "enchanted creature" in an effect unblocked** (batch 119): 51 earlier-triaged cards,
  39 authored by two `card-author` agents and the lead (Colossification, Pemmin's Aura, Tarrian's
  Soulcleaver, Blade of the Bloodchief, Adventuring Gear and 34 more), 12 still blocked — 7 on
  "enchanted creature doesn't untap" (`static:doesnt-untap-filter`); with an `attachedTo` filter
  fix (the host read as it is, not through the departed Aura's snapshot) (2026-10-20).
- **Commander 2020 and Theros Beyond Death, whole** (batch 118): C20's last 35 cards (19
  authored, 16 blocked) and THB's 130 (104 authored, 26 blocked), by six `card-author` agents and
  the lead, with "this spell costs {X} less to cast, where X is your devotion to [color]" built
  (rule 700.5 — Drag to the Underworld, Daybreak Chimera) and **"enchanted creature" /
  "equipped creature" in an effect** (the `"attached"` reference — what the source is attached
  to, or last was: Starlit Mantle, Warbriar Blessing, Dreadful Apathy, Wings of Hubris, Aspect of
  Manticore) (2026-10-20).
- **Ikoria: Lair of Behemoths, whole** (batch 117): its 136 cards, 101 authored, 35 blocked,
  with **mutate** built (rule 702.140 — merged permanents, rule 730: the same object, the top
  card's characteristics and every card's abilities, coming apart as it leaves) and "whenever
  you cycle a card" / "a card with a cycling ability"; plus seven mutate cards triaged earlier
  (Nethroi, Apex of Death, Gemrazer, Sawtusk Demolisher and four more) (2026-10-20).
- **Core Set 2021, whole** (batch 116): its last 88 cards, 70 authored by three `card-author`
  agents and the lead, 18 blocked, with **hexproof from a quality** built (rule 702.11d — a
  colour, a card type or a filter; Sporeweb Weaver, Garruk's Harbinger) and three earlier-triaged
  cards it unblocked (Breaker of Creation, Thrun, Breaker of Silence, Nevinyrral, Urborg
  Tyrant) (2026-10-20).
- **Jumpstart, whole** (batch 115): its last 12 cards, 10 authored by the lead, with `cast-now`'s
  `exileAfter: "instants-and-sorceries"` built for Scholar of the Lost Trove (an artifact cast
  this way isn't exiled, its ruling); Ormos and Inniaz blocked (2026-10-20).
- **Zendikar Rising and Zendikar Rising Commander, whole** (batch 114): their 146 cards, 121
  authored, 25 blocked, with **party** built (rule 700.8 — the count, the cost reduction, the
  CDA, "if you have a full party"), "is also a Cleric, Rogue, Warrior, and Wizard" (a CDA in
  every zone), "an opponent has eight or more cards in their graveyard", and "a kicked spell" /
  "a card with a kicker ability" as filters — plus ten cards triaged earlier that those
  unblocked (Burakos, Nalia de'Arnise, the four Destined cards, Coveted Prize, Expedition
  Lookout, Tenured Oilcaster, Visions of Beyond). 0.41M tokens per card handled (2026-10-20).
- **Commander Legends, whole** (batch 113): its last 62 cards, 30 authored, 32 blocked — the set's
  long tail of one-off commanders. No engine change. The first batch on the lean `card-author`
  agent type: 19K of fixed context a turn against the general-purpose agent's 57K (2026-10-20).
- **Kaldheim and Kaldheim Commander, whole** (batch 112): their last 182 cards, 116 authored, with
  snow mana built (rule 107.4h — an `{S}` pip paid only with mana from a snow source, and "the
  amount of {S} spent"), plus Search for Glory, which it unblocked; 66 blocked. The batch's
  agents batched their tool calls: 0.66M tokens per authored card against Strixhaven's 1.11M
  (2026-10-20).
- **Strixhaven: School of Mages, whole** (batch 111): its last 161 cards, 117 authored, with
  learn built as the optional rummage alone (rule 701.48a — no deck here has a sideboard, so no
  Lesson is outside the game; `learn()`, and the scaffolder reads "Learn."); 44 blocked. The
  first batch whose agents had the generated vocabulary digest (`card:digest`) (2026-10-20).
- **Modern Horizons 2 and Commander 2021, whole** (batch 110): their last 157 cards, 109
  authored, with madness built (rule 702.35 — every discard through one `discardCards`, a card
  with madness exiled instead and its trigger a `cast-now` for the madness cost), plus 4 older
  cards it unblocked (Necrogoyf, Markov Baron, Stensia Masquerade, Call to the Netherworld); 48
  blocked. "Attacks you or a planeswalker you control" no longer fires on a battle you protect
  (`attackingYou`; Kazuul's "if you're the defending player" is `youDefend`, rule 508.5)
  (2026-10-20).
- **Adventures in the Forgotten Realms and Forgotten Realms Commander, whole** (batch 109): their
  last 185 cards, 119 authored, with the three Forgotten Realms dungeons built (Lost Mine of
  Phandelver, Dungeon of the Mad Mage, Tomb of Annihilation — `sacrifice`'s `andEach`,
  `reveal-drawn`, `cast-now` from the cards drawn) and rule 101.4 for `each-player-may` (each
  player chooses, then the discards and sacrifices happen at once), plus 8 older cards they
  unblocked (Acererak, Sefris, Nadaar, Radiant Solar, Perforating Artist, Osseous Sticktwister,
  Polygraph Orb, Fandaniel); 66 blocked (2026-10-20, adc08546).
- **Innistrad: Midnight Hunt and Midnight Hunt Commander, whole** (batch 108): their last 184
  cards, 126 authored, with coven (the `coven` condition) and the day/night trigger, condition and
  "it becomes day as this enters" built and 12 cards on them, plus 4 older coven cards (Leinore,
  Redemption Choir, Collector's Cage, Augur of Autumn); 58 blocked (2026-10-20).
- **Innistrad: Crimson Vow, whole** (batch 107): its last 167 cards, 118 authored, with training
  (702.149), exploit (702.110) and cleave (702.148) built and 31 cards on them — 23 in the set and 8
  older ones (Torens, Fist of the Angels, Warrior's Resolve, Colonel Autumn, Fell Stinger…) plus Dig
  Up and Wash Away — and 49 blocked; "dies" triggers filtered by subtype alone fixed to need a
  creature (rule 700.4, 30 cards) (2026-10-19).
- **Kamigawa: Neon Dynasty, Neon Dynasty Commander and Crimson Vow Commander, all whole** (batch
  106): their last 196 cards, 133 authored, with reconfigure built (rule 702.151) and 13 cards on
  it — 8 in the set and 5 older ones (Lion Sash, Komainu Battle Armor, Tanuki Transplanter,
  Rabbit Battery, Lizard Blades) — and the filtered attacks-alone trigger ("whenever a Samurai or
  Warrior you control attacks alone") with 10 cards on it; 63 blocked (2026-10-19).
- **Streets of New Capenna, New Capenna Commander and Double Masters 2022, all whole** (batch
  105): their last 213 cards, 107 authored, with shield counters built (rule 122.1c) and 17
  cards on them — 10 in the set and 7 older ones (Captain America, Super-Soldier, Titan of
  Industry, Diamond City…) — and 96 blocked (2026-10-19).
- **Commander Legends: Battle for Baldur's Gate, whole** (batch 104): its last 167 cards, 95
  authored (the initiative's 23 — Aarakocra Sneak, Rilsa Rael, Sarevok's Tome, Tomb of Horrors
  Adventurer, Loot Dispute, From the Catacombs… — on dungeons, venturing, the initiative and
  its two conditions; then five agents' 72 and Gorion and Venture Forth) and 72 blocked
  (2026-10-19).
- **Dominaria United and Dominaria United Commander, both whole** (batch 103): their last 165
  cards, 104 authored (Jared Carthalion, Torsten, Founder of Benalia, Najal, the Storm Runner,
  Radha, Coalition Warlord and 100 more — the domain and read-ahead cards among them) and 61
  blocked (11 on enlist, five on two-kicker costs) (2026-10-19).
- **Warhammer 40,000 Commander, whole** (batch 102): its last 92 cards, 58 authored (Space Marine
  Devastator, Vanguard Suppressor, The Swarmlord, Lucius the Eternal and 54 more) and 34 blocked
  (three on miracle); with **domain** (rule 207.2c — `{ basicLandTypes: "you" }` as an effect
  amount, a cost reduction and a CDA count: Nishoba Brawler, Yavimaya Sojourner, Meria's Outrider,
  Jodah's Codex) and **read ahead** (702.155 — The Weatherseed Treaty, The Cruelty of Gix) built for
  Dominaria United; and two engine fixes the agents found — "target player creates" with an
  illegal target now makes nothing (rule 608.2b — Ashling's Command; unblocks Cybernetica
  Datasmith), and "opponents who control fewer" compares control (Voice of Many) (2026-10-19).
- **The Brothers' War, whole** (batch 101): its last 155 cards, 122 authored (Urza, Powerstone
  Prodigy, Mishra, Excavation Prodigy, Loran, Disciple of History, Arcane Proxy and 118 more) and
  33 blocked (three on meld); plus Angelic Destiny, Mishra's Factory's missing third ability, and
  Ainok Wayfarer and Ostrich-Horse taking a milled card Rest in Peace exiled (rule 701.17c)
  (2026-10-19).
- **Jumpstart 2022 and The Brothers' War Commander, both whole** (batch 100): the 52 cards their
  top halves left, 25 authored (Runadi, Behemoth Caller, Lita, Mechanical Engineer, The
  Archimandrite, Sardian Avenger and 21 more) and 27 blocked, nearly each on a need of its own;
  no engine change (2026-10-19).
- **Phyrexia: All Will Be One and its Commander set, both whole** (batch 99): 126 of their 165
  cards, with **compleated** (rule 702.150a — loyalty minus two per Phyrexian symbol paid with
  life), **"has toxic"** (the `hasToxic` filter) and **"gains toxic N"** (`grant-toxic`), and the
  scaffolder reading Toxic, For Mirrodin! and named counters; then 6 older cards the last three
  batches' features unblocked (Archpriest of Shadows, Emergent Woodwurm, Guardian Scalelord,
  Invasion of Zendikar, Necrogen Rotpriest, Jade Seedstones) (2026-10-17).
- **March of the Machine and March of the Machine Commander, both whole** (batch 98): 151 of
  their 218 cards, with **battles and Sieges** (rule 310: defense counters, a protector chosen as
  it enters and reassigned when it can't protect, attacking a battle, damage removing defense,
  "when the last defense counter is removed, exile it, then you may cast it transformed"),
  **incubate** (701.53, the double-faced Incubator token), **backup** (702.165), the hooks cards
  name battles by ("player or battle" damage, "attacks a battle", "if an opponent protects it",
  excess damage past defense) and **convoke's convokers on the permanent** ("for each creature
  that convoked it", "a spell that has convoke") (2026-10-17).
- **March of the Machine: The Aftermath, whole** (batch 97): 7 of its last 20, and 22 older
  cards unblocked by the two features built for it — distributed counters (rule 601.2d,
  `counters-divided`) and "its owner puts it on their choice of the top or bottom of their
  library" (`put-on-library`'s `ownerChooses`) (2026-10-17).
- **The Lord of the Rings: Tales of Middle-earth and its Commander set, both whole** (batch 96):
  124 of 169 cards, and 23 older ones the same features unblocked — with voting (rule 701.38: the
  `vote` effect over options, permanents and players, open or secret, additional votes, "more
  votes", "for each vote", and "whenever players finish voting"), keyword loss in layer 6 (613.7),
  removing a creature from combat (506.4) and devour (702.82) built (2026-10-17).
- **Commander Masters, whole** (batch 95): 6 of its last 12 — four Slivers' granted abilities,
  Gatewatch Beacon and Nyxborn Behemoth (2026-10-17).
- **Wilds of Eldraine and its Commander set, both whole** (batch 94): 147 of 182 cards — the 173
  left in the two sets and 9 older ones — with Roles (rule 303.7: tokens created attached, and
  704.5z), bargain (702.166), celebration and a "has an Adventure" filter (715.2a) built
  (2026-10-17).
- **Doctor Who, whole** (batch 93): 73 of 159 cards — the 144 left in the set and 15 older
  time-counter cards — with time travel (rule 701.56, a new player decision), vanishing (702.63)
  and cards gaining suspend (702.62b) built; a suspended card's last time counter coming off by
  any means now offers its play, land faces included (2026-10-17).
- **The Lost Caverns of Ixalan and its Commander set, both whole** (batch 92): 136 of 189 cards —
  the 165 left in the two sets and 24 older explore, discover and craft cards — with explore, Map
  tokens, discover and craft built (2026-10-16).
- **Murders at Karlov Manor and its Commander set, both whole** (batch 91): 137 of 227 cards —
  the 223 left in the two sets and 4 older Cases — with collect evidence and Cases built; the bots
  now aim an Aura that goads at an opponent even when it also pumps (2026-10-16).
- **Fallout and Ravnica: Clue Edition, both whole** (batch 90): 56 of 129 cards — the 109 left
  in the two sets and 20 older rad and squad cards — with rad counters and squad built; the bots no
  longer proliferate their own rad counters (2026-10-16).
- **The Big Score, Outlaws of Thunder Junction and its Commander set, all whole** (batch 89): 158
  of 194 cards — the 179 left in the three sets and 15 older plot and crime cards — with plot and
  crimes built, and an enters-with counter amount's condition now leaving out what enters with it
  (rule 614.12 — Dust Animus) (2026-10-16).
- **Wayta, Trainer Prodigy is one ability again**, priced by its targets: an activated ability's `targetCostReduction` (`count: 2` — "{2} less if it targets two creatures you control"), so "another target creature" stays any creature and a fight survives a control change in response. Raft Security Officer authored on it (2026-10-16).
- **Enter the God-Eternals gains the damage actually dealt** (the `damageDealtThisWay` amount — 8 beside Dictate of the Twin Gods), and its text has its reminder (2026-10-16).
- **Lord of the Nazgûl's "protection from Ring-bearers" works**: a `protection` static over any player's Ring-bearer (the filter's new `ringBearer: "any"`) (2026-10-16).
- **Chandra, Acolyte of Flame's Elementals gain haste rather than print it** (rule 707.2): `create-token`'s new `gainKeywords` (no end, not copiable) on the plain 1/1 red Elemental, so a copy of one has no haste; Tempt with Vengeance keeps the hasted token, now with its own art (2026-10-16).
- **The top-5000 recheck** (batch 88): the 18 cards whose blockers had all been built since triage, re-briefed — The One Ring, The Wandering Emperor, The Stasis Coffin, High Score, Solid Ground, Bolg of the North and Violent Echoes authored; the other 11 re-recorded with the precise need (a temporary player effect isn't the static the card needs; forage as a cost; counters put as a cost) (2026-10-16).
- **Modern Horizons 3 and Modern Horizons 3 Commander, both whole** (batch 87): 74 cards, and Wurmcoil Engine's two Wurms now enter as one event; Council of Reeds moved from `tokens/` to `pool/`, where `card:verify` checks it (2026-10-15).
- **Bloomburrow, Bloomburrow Commander, Mystery Booster 2 and Assassin's Creed, all whole** (batch 86): 128 cards, with three engine fixes — lore counters count as counters put on (rule 122.6), a Saga's chapter step no longer waits on a player who has left, and an additional combat phase made in the main phase after combat happens, then the end step (Grim Reaper's Sprint, rule 500.8) (2026-10-15).
- **Expend, valiant, freerunning and forage** (`keyword:expend`, `keyword:valiant`, `keyword:freerunning` rule 702.173, `keyword:forage` rule 701.61, the last as an effect only): Wandertale Mentor, Muerra, Trash Tactician, Heartfire Hero, Eagle Vision, Achilles Davenport, Treetop Sentries and 27 more; the scaffolder reads expend, forage and freerunning, and the cast menu says "(freerunning)" (2026-10-15).
- **Foundations Jumpstart, Duskmourn and Duskmourn Commander, all whole** (batch 85): 104 cards,
  with two engine fixes found while authoring — an instant or sorcery can be manifested (it enters
  face down as a 2/2; rule 400.4a doesn't stop it, 701.40a), and a delayed trigger's "sacrifice it"
  finds nothing once its source was blinked before the creating ability resolved (rule 400.7;
  Attack-in-the-Box) (2026-10-15).
- **Impending** (`keyword:impending`, rule 702.176a): the five Overlords of Duskmourn — cast for
  the impending cost, entering with time counters as a noncreature, one counter off at each of
  your end steps; the scaffolder reads the line, and the cast menu says "(impending)" (2026-10-15).
- **Aetherdrift, Aetherdrift Commander and Foundations, all whole** (batch 84): 85 cards, with an
  "ability of a permanent" trigger seeing one whose cost sacrificed its permanent — a fetchland,
  a Clue (rule 113.7a) — so Harsh Mentor and Runic Armasaur no longer miss them, and Wizened
  Mentor unblocked (2026-10-15).
- **Tarkir: Dragonstorm, whole** (batch 83): 79 cards (2026-10-15).
- **"The damage dealt this way"** (`damageDealtThisWay`, the `damage-dealt-this-way` condition,
  rule 615.1): Sonic Shrieker, The Black Arrow, Elektra, Femme Fatale, Creeping Bloodsucker, and
  Provoke the Trolls no longer pumps a creature whose damage was prevented (2026-10-15).
- **Final Fantasy and Final Fantasy Commander, both whole** (batch 82): 114 cards, with a "while
  the source is on the battlefield" play permission ended by the source leaving (rule 400.7) and
  `canDispatch` checking an activation's sacrifice choice (2026-10-15).
- **Edge of Eternities, whole** (batch 81): 84 cards, and Sledge-Class Seedship's attack trigger
  moved into its 7+ station band, where it's printed (2026-10-15).
- **"The excess damage dealt this way"** (`excessDamageThisWay`, rule 120.4a): Hell to Pay,
  Windswift Slice, Goblin Negotiation, Archaic's Agony, Razor Rings, Rhino's Rampage
  (2026-10-15).
- **Marvel's Spider-Man, whole** (batch 80): 62 cards (2026-10-15).
- **Avatar: The Last Airbender, whole** (batch 79): 90 cards, and the scaffolder reads "cards
  exiled with this" as linking the card's exiles (2026-10-15).
- **Lorwyn Eclipsed, whole** (batch 78): 70 cards, and Sneak Attack's haste made lasting, as
  printed (2026-10-15).
- **Teenage Mutant Ninja Turtles and Lorwyn Eclipsed Commander, both whole** (batch 77): 53
  cards, with a token that has left the battlefield kept from changing zones again (rule 111.8)
  (2026-10-15).
- **Secrets of Strixhaven, whole, and increment** (batch 76): 91 cards — the set's 88 and three
  earlier increment cards (Pensive Professor, Topiary Lecturer, Berta, Wise Extrapolator) — with
  increment built (rule 702.191, `increment()`, the scaffolder reads it) and the colours spent on
  a spell countered in response kept for its cast triggers (Magmablood Archaic) (2026-10-15).
- **Marvel Super Heroes and Secrets of Strixhaven Commander, both whole** (batch 75): 58 cards,
  with a trigger-object condition's mana value read from a countered spell's time on the stack
  (Prismari Pianist) and Vault Guardsman's missing return fixed, behind a pool-wide guard
  (2026-10-15).
- **Marvel Super Heroes Commander, whole, and Marvel Super Heroes' next 30** (batch 74): 82
  cards, with two engine fixes (an attacks-alone trigger's defending player; once a turn shared
  across one ability's entries) (2026-10-15).
- **The noncombat-damage-taken turn stat**: Whiplash Wordsmith, Grim Repriser (batch 73,
  2026-10-14, e4951aee).
- **"Costs {N} less if it targets …"** (`targetCostReduction`): Price of Fame, Magnificent End,
  Thing Swing, Fantastic Bounce (2026-10-14).
- **The Hobbit, whole, and Marvel Super Heroes Commander's next 78** (batch 72): 111 cards, with
  hand attack (`discard-chosen` — Duress, Thoughtseize and 8 more) and Mathemagics' 2ˣ built
  (2026-10-14).
- **Reality Fracture and its Commander set, whole** (batch 71): the rest after the walk's top
  half — 81 cards, with scry triggers and the scried-or-surveilled turn stat built (8 more)
  (2026-10-14).
- **Additive counter replacements** ("that many plus one": Hardened Scales, Conclave Mentor,
  Kami of Whispered Hopes, Ozolith, Benevolent Hydra, Mauhúr, Michelangelo, Yoshimaru,
  Caradora), and Furnace of Rath, Mechanized Warfare, Collective Inferno, Tainted Remedy
  (2026-10-14, dbc5ad27).
- **Changing a spell's or ability's targets** (rule 115.7): Bolt Bend, Deflecting Swat,
  Spellskite and 6 more (2026-10-14, cca14342).
- **The rank walk to 7178**: batch 69 (become-copy and move-counter, 2026-10-12, 2b7d5ee5),
  batch 70 (ranks 7040–7178; devotion with the Gods' type change, fc54d1bc, and phasing,
  e6ad2878; 2026-10-12, c0568051).
- **The set walk, batches 50–68**: Reality Fracture (FRA) and its Commander set (FRC), The
  Hobbit (HOB), Marvel Super Heroes Commander (MSC), Marvel Super Heroes (MSH), Secrets of
  Strixhaven Commander (SOC) and Secrets of Strixhaven (SOS), Teenage Mutant Ninja Turtles
  (TMT), Lorwyn Eclipsed and its Commander set (ECL, ECC), Avatar: The Last Airbender (TLA),
  Marvel's Spider-Man (SPM), Edge of Eternities (EOE, EOC), Final Fantasy (FIN, FIC), Tarkir:
  Dragonstorm (TDM), Aetherdrift (DFT), Foundations (FDN), Foundations Jumpstart (J25),
  Duskmourn (DSK) and Bloomburrow (BLB), each set's top half by EDHREC rank (2026-10-11 to
  2026-10-12). Built along the way: mayhem (batch 56), rebound (57), teamwork (58), the
  Nth-counter trigger (59), opus and sneak (61), blight (63), behold (64), web-slinging,
  waterbend and airbend (65), void and revolt (66), speed and saddle (67), crewing as though
  power were greater and with toughness (68), and prepare.
- **Every card the scaffolder reads whole**, reviewed (batch 60; 2026-10-11, ddd2379d).
- **Cards banned in Commander, for casual play**: 22 of them — the Moxen, Black Lotus, Mana
  Crypt, Time Walk, Tinker, Griselbrand and more (2026-10-11, 878f91e8).
- **Built for the backlog, 2026-10-09 to 2026-10-11**: crew, the Ring tempts you (7779cae6),
  dice, ninjutsu, Rooms, Class, part of the attach extensions, morph, megamorph, disguise and
  manifest dread (262724bf), random choice (B48) and the Kindred card type (B49).

## Engine rules gaps

- **"Attacks a player alone" is asked for each player** (2026-12-22, a player's report; rule 506.6, new in this edition; `combat-trigger-defenders.test.ts`): Jiang Yanggu, Alone and Yuriko, Blade of the Mighty were written on "attacks alone" (506.5), one attacker in the whole declaration, so a creature sent at each of two players triggered neither. `attacks-alone` with `defender: "player"` is now once for each player with one creature declared at them, planeswalkers apart, and not asked again on resolution. Jin Sakai's "if no other creatures are attacking that player" was right.
- **Every plane read against its official text** (2026-12-22): six readers, the Oracle text of each of the 227 beside its code. Eight were wrong, most of them for ordinary cards too. "Starting with you, each player may put a card from their hand onto the battlefield" is done one player after another (`each-player-may`'s `oneAtATime`; Hypergenesis's ruling), not all at once: Reality Shaping, and Eureka and Hypergenesis. "Creatures you control gain hexproof and can't be blocked this turn" fixes the set for the first part alone (rule 611.2c), so a creature that arrives later can't be blocked: Game Knights Live, Glaring Spotlight (its ruling), Math is for Blockers. A dead **token**'s controller chooses for `targetsChosenBy: "trigger-object-controller"`, read from `ceasedTokens`: Grand Ossuary, Jace's Capenna, Immersturm. No Way Out turns its permanents face up together (`turn-face-up`'s `atRelease`, rule 101.4). Jace's Zendikar untaps the target player's lands and no one else's. And a miracle cost worked out from a mana cost is the face's being cast (rules 709.3a-b, 712.11c; `CastNowAsk.miracleByFace`): Terminus, and Aminatou, Veil Piercer, whose Rooms cost both doors' mana less {4} for either. Left: `docs/engine-gaps.md`, a cost less {N} on an {X} and a granted foretell on a card with no mana cost.
- **What takes a creature away at the end of the turn resolves after what can use it** (2026-12-22; `trigger-order.ts`' `expires` and `readsGone`; `trigger-order-model.test.ts`): one player's end-step triggers (rule 603.3b), where the player hasn't ordered them. Sneak Attack's "sacrifice it at the beginning of the next end step" went first, so Industrial Advancement had the creature you kept to sacrifice instead of the one that was going anyway (NT8LV-1 turn 39, 10 points). It goes last now, but still ahead of a trigger that counts the dead or reads a graveyard. The same for Kiki-Jiki's copies, encore's and any delayed trigger that only sacrifices, exiles, destroys or returns what was named as it was made. A kept game with such an end step no longer replays on the new build; `game:to-replay` builds the game's own commit.
- **Planechase: 178 more planes and phenomena, 227 in all** (2026-12-22; rule 901, `docs/plans/planechase.md`): 158 of the 161 official ones, and 69 of the 96 playtest ones, written by agents in groups that share what they need: planes that work on the planar deck (`reveal-planar-deck`: Interplanar Tunnel, Pools of Becoming, Stairs to Infinity, Norn's Seedcore, Spatial Merging's two planes at once), "exiled with" a plane (`exileLinkStint`), graveyard and hand keywords for everyone, plays off any library, an act any time you could cast a sorcery (Talon Gates), token, counter, untap and cost statics read off the command zone, one or two creatures chosen by each player at once (Grand Ossuary), a side each player takes (`side-taken.ts`: Goldengrave), copies of a card by its name (`copyOfCardNamed`), a plane's own activated abilities (Waffle Hovel), planes whose abilities trigger twice (Fractured Realities), a spell of each color from a graveyard (`perColor`: Neon Graveyard), mutate and flash given to cards in hand, an optional cost for creature spells (Jace's Bloomburrow) and "players can't commit crimes" (Jace's Thuuuuunder Junction). Along the way: a Saga's chapters, state triggers and suspend's triggers are doubled by what doubles a permanent's abilities (Roaming Throne), Chorus of the Conclave's payment is judged by the spell being cast, Growing Dread counts whoever turned the permanent up, and Role tokens go by their own names.
- **A loop on a copy's new targets isn't a draw** (2026-12-21; `loopBreakingAnswer`, `mandatory-loop.test.ts`; rules 104.4b, 707.10c), found with the bots' copier loop above: a player whose choices have kept a loop going for a thousand resolutions must choose differently, and only a "you may" was held to it, so a copy aimed at the same copier every time was called a draw. Its targets are left as they are now.
- **"Pay {1} any time you could cast an instant" is a special action with its own button — Guardian Angel** (2026-12-11, the user said yes; the held B344 commit `1c761cbb4` picked onto `main`): the `pay-any-time` effect makes a `PlayerEffect.payAnyTime` until end of turn, paid by the `pay-any-time` action any time its player has priority (rule 116.2c: no stack, priority kept), as often as they can pay, from a "<card>: pay {1}" button on their own panel; both bots build it as any other play. The "ignore this effect" cards (Damping Engine, Volrath's Curse, Lost in Thought) wait on the same kind of action and can take this shape.
- **"Dies" is a creature or planeswalker put into a graveyard from the battlefield, and "a Zombie … dies" a Zombie creature** (2026-12-11, closed by the user's answer, no code change): asked whether rule 700.4's "dies" reaches a noncreature, nonplaneswalker permanent, the user said no. The engine keeps the Glossary's reading, which Oracle's practice follows (Boggart Mischief's "Goblin creature"), held by `dies-creature-only.test.ts`; the line "A Zombie … dies is read as a Zombie creature" closes with it, the parser and the 42 pool cards' `type: "creature"` staying as they are.
- **A morph or disguise cast face down under a play permission** (2026-12-09, rule 702.37c, the rulings of Mystic Forge, Assemble the Players, Crystal Skull and Into the Pit): from the top of a library, exile, a graveyard or another player's hand. Still `via: "face-down"`; `Game.permissionVia` reads the permission from where the card is (or `castFrom` once it's on the stack), and the permission judges the face-down 2/2. A permission that allows only another alternative cost (Bolas's Citadel's life, Narset's free cast) offers none (`face-down-cast-under-permission.test.ts`).
- **Zevlor's copies go on the stack in the order its controller chooses** (2026-12-09, rule 707.10e, as 707.10d orders "each it could target"): `askNextChosenAim` asks one `choose-permanent-or-player` over every opponent's candidates left, and `aimGroupsLeft` drops the chosen one's group, so a copy each and the order theirs (`copy-spell-chosen-aim.test.ts`).
- **Raiding Party's log says what each seat chose to tap** (2026-12-09): the held taps' `permanent-tapped` carries `chosen`, which `format.ts` logs as "Bob taps Savannah Lions" in the concise History.
- **Indentured Djinn's and Shah of Naar Isle's "each opponent may draw up to three" draw once all have chosen** (2026-12-09, rule 101.4): each mode's draw is `atRelease`, held with the rest of the `each-player-may` (`each-player-may-draws.test.ts`, three players). Truce and the pay-options are left (`docs/engine-gaps.md`).
- **A merged permanent exiled or put into a library announces every card it was** (2026-12-09, rule 730.3c): `moveObject` notes the other cards' exile and library arrivals in one batch with the top card's, as it did for graveyards, so "whenever one or more cards are put into exile / a library" sees each (`merged-zone-arrivals.test.ts`: Swords to Plowshares and Chaos Warp on a mutated Bears). The `grant-play` half is latent: no pool card reaches it.
- **Lifelink's gain ordered by the player gaining** (2026-12-04, rules 616.1, 702.15b): the gain is part of the damage event, so `Game.lifelinkOrderAsked` asks each lifelinker's controller which gain replacement applies first (Leyline of Hope's +1 beside Rhox Faithmender's doubling) before any of the damage is dealt, in combat (`combatDamageOrderAsked`) and from an effect (`replacementOrdersAsked`); the answer orders every lifelink gain of theirs in the event.
- **The controller picks a departed player's stand-in** (2026-12-04, rule 800.4g): where a choice an object asks of a player who has left could go to more than one other player (two or more of the controller's other opponents), `Game.choiceStandIn` notes it and `askStandIn` puts the decision it raises to the controller first, a "who makes the choice" `choose-modes` over the players whose answers carry the same decision (`offer-decision`, which `offer-zone-choice` became). With one to pick from, nobody is asked.
- **An "unless … pays" paid with the sources the payer picks** (2026-12-04, rules 117.1d, 605.3a, 608.2g): while a `choose-modes` with a mana cost waits on its payer (Mana Leak, the rhystic spells, punisher options, ward's), `Game.manaWindowFor` lets them activate the mana abilities that ask nothing more (`asksNothingAsItPays`: mana without X, {T}, {Q}, sacrificing itself, fixed life or energy, its own counters), offered beside the answers; the payment spends the pool first. In the client a land or mana rock lights up and its menu taps it while the prompt is open. Rhystic Cave stays separate.
- **Five of step 2's skipped planes** (2026-12-04, `docs/plans/planechase.md`; 49 planes in all): Naar Isle (counters on a face-up plane in the command zone, rule 122.1, shown in `PlayerView.planechase.faceUp[].counters`), Naya (`StaticAbility.anyNumberOfLands`, rule 305.2; the view's `maxLandsThisTurn` is `null`, "∞" in the player panel), Spectrox Mines and Hedron Fields of Agadeem (a 2/2 black Human Rogue and a 7/7 Eldrazi with annihilator 1; a power-scoped "can't attack or block" read off the command zone), Edge of Malacol (the untap-step replacement's `addCounter`, read off the command zone). Glen Elendra stays.
- **Planechase, step 2: 44 planes and phenomena** (2026-12-02, `docs/plans/planechase.md`): one file each under `engine/src/cards/planes/` (collected by `gen:cards` into `generated-planes.ts`), 34 more from Planechase Anthology, March of the Machine Commander and Doctor Who, enough for a four-player communal deck (901.15a); each pinned to `data/oracle/planes.json` (text, type line, no cost, colourless) and tested ability by ability in `test/planes-cards.test.ts`. Five static readers that saw only the battlefield read the command zone now (skipped steps, flash, extra land plays, attack and block limits, colour-setting), and `emblem-statics.test.ts` holds every plane's statics to the fields some reader takes.
- **Planechase, step 1: the engine core** (2026-12-02, `docs/plans/planechase.md`): one communal planar deck (`GameConfig.planechase`), the starting plane (901.5), the planar controller (311.5), rolling the planar die as a special action for {N} (901.9) and from effects, chaos (311.7), planeswalking (701.31) and its triggers, phenomena (312.5, 312.7), the planar die as a die with no result (706.7), and a restart carrying the planar deck (727.2); 10 planes and phenomena in `cards/planes.ts`, all 257 in `data/oracle/planes.json`; the Paths, Missy, TARDIS, Start the TARDIS and Fractured Powerstone do what they say in Planechase, and Path of the Ghosthunter is authored. `MTG_PLANECHASE=1` plays the fuzzer's games as Planechase games.

- **The engine rules gaps run** (2026-11-30): eight agents, one part of the engine each, took every gap `docs/engine-gaps.md` held, test first. What each closed is a line below; what they left (each needing the user's call, larger than its worth, or reached by no pool card) is the rewritten `docs/engine-gaps.md`. Closed as not gaps, with the reason in each agent's report: two B335 cost combinations no printed card has (6e997664a's run), Tapestry Warden's last-known scope, Drain Life's cap on a creature planeswalker or battle (the text names neither), `readsResolutionCount`'s JSON match (false positives only journal more), a kept-out token's zone, `enteredDevoured` beside `sacrificeOnEnter` (no card reads both), Season of the Witch (its rulings match the `could-attack` journal), Hallowed Moonlight's token (614.6: it was never created), a `fromGraveyard` `grantsTriggered` and a static `onlyBy: "granter"` (no Oracle card prints either), `put-into-graveyard` taking a set (`for-each-target` says it), the `groupPlanAtSize` cap (a search bound), 800.4h and a loss by an effect with targets open (unreachable).
- **A merged or melded permanent's cards** (2026-11-30): the owner arranges them on top or bottom of a library or in a graveyard whose order is read (rule 730.3a, the 401.4/404.3 arrangement, 88bfd4613); every exile that follows the permanent acts on every card it became (730.3c: Hostage Taker, exile counters, Temporary Lockdown, fe0f4bdb8); and each of them is announced as put into the graveyard (Crawling Sensation under a melded Hanweir, b99dc6c48).
- **Banding: the defending player decides** (2026-11-30, rule 702.22j): whether Thorn Elemental and its kind (Lone Wolf, Pride of Lions, Rhox, Deathcoil Wurm, Tornado Elemental, Wolf Pack) assign as though unblocked, in one question with the division (22e42b552, the `unblockedOnly` bar gone); Butcher Orgg's division under banding or Defensive Formation (19775d53b, d8d5eda1e); General Jarkeld's switch carries a band's blocks (702.22h, a0c8a7ed3).
- **Gravebane Zombie, Blightsteel Colossus and Wheel of Sun and Moon beside Rest in Peace or Leyline of the Void** (2026-11-30, rule 616.1e): the controller picks which applies first, with buttons that say what each does, for a dying permanent and a resolving spell (6ab5ab110, 7f95d49f8, 875fccbaa); Strong's radiation beside Enduring Angel likewise (7f60a0580).
- **Replacements, small** (2026-11-30): another player's `create-token` is their token event, their Moonlit Meditation asked (614.1a, 6795f9394); a prevention shield's share is measured after a doubler ordered first (615.7, fe126c5f3); a token rolling as it enters spends a Bamboozling Beeble shield (guard, 72834e37a).
- **Leaving the game** (2026-11-30, rule 800.4): a concession mid-choice ends the conceder's own resolution (Fact or Fiction no longer asks the opponent to split) and leaves nothing of theirs to choose, sacrifice, remove counters from or discard (942c0a944); a creature a losing player's static kept alive dies even when the check also asks a legend-rule choice (704.3, 46a0974ab); a player losing while owing a decision and combat declarations against a departed player were already right (guards, e8f3f42fd).
- **Targets and resolution** (2026-11-30): an opponent choosing a mode isn't offered one with no legal target (700.2a, 670dacb56); a target gone illegal stays so across a suspended resolution (608.2b, 0155fd0c2); Show and Tell's cards are put by the player who chose them, so Nature's Wrath and the Chants hit the right player (608.2c, 4d4182cfa); Lavaball Trap, Avalanche, Scorched Earth and Rancid Earth read as destroying lands under Equinox (a06884fae); a permanent turned face up mid-resolution (guard, a90803ee3). Celestial Gatekeeper's moved target was already fixed (b93ea490f).
- **Triggers and timing** (2026-11-30): a face-down exiled card put into a library starts no look-back (603.10a, f15b90e7a); Raiding Party's taps happen together once all have chosen, and a creature-Plains tapped isn't a Plains chosen (101.4, 3fd8db23b, 93e8d8a6e); an each-player search's find waits for the last player (e5071ca6d); a `once` dealt-damage watch counts every source's damage (218b023c5); a held draw dredge replaces is answered first (Decoy Gambit, aa3b41a1d); Metamorphic Alteration's copy applies as the Aura attaches (611.3a, fa59945bc).
- **Reads and characteristics** (2026-11-30): Collision of Realms puts the rest away after the finds enter (1078827d9); a door's type and colour statics apply by its unlock (613.7a, 93e4cf2cc); a text change rewrites a colour only where the text prints its word (Escaped Shapeshifter, 612.2, 032f7c5f6); Angry Mob's conditional P/T isn't a CDA (604.3a, 611eeb220); a permanent judged as it would enter takes its copy's exceptions (707.9b, 74a100a14); Indominus Rex finds hexproof from a quality (702.11e, 4e2fb303b, c7fd4714d); Auratouched Mage heeds a departed permanent's protection (812e08bfe); a search's `then` reads the trigger's "that many" (255103ce2); destruction is a flag, not a reason string (701.8b, fe14c747c); a static `underYou` is read (72fe1366f); an immediate shuffle is logged (210328d2b); Urza's Miter and Autumn Willow guards (c0734618c, 17c2e3363).
- **Costs and mana** (2026-11-30): an `unless`'s mana option beside another is paid only when chosen (Thrull Wizard, Erosion; 118.12a, 6e997664a); a targetless card splices onto a divided spell (702.47, d241476d2), and non-mana splice costs, modal, fused and overloaded splices were already right; mana floated first pays a cost Protective Sphere reads (guard, b57642796); an `amounts` condition on a cost reduction (601.2f, c80d90937).
- **Permissions, grants and tools** (2026-11-30): a copy of Lodestone Bauble's ability keeps its named player (707.10c, 173e436e2, 2f1abee54); a play permission's filter judges a prototype as cast (guard, f61650bd8) and a cast trigger's "that player" (guard, 680718198); the scaffolder reads Saga chapters, "sacrifice any number", "the rest into your graveyard" and Nightmare Shepherd (016a21fab); the scenario builder starts a 3-4 player board with empty libraries (103.8c, 321b7247d) and keeps a reversed turn order (9d0b127dd), and a tutorial's opponent anchor follows the seating (a95a44328).
- **A trigger whose source transformed since it fired is still the ability that fired** (2026-11-28; the user, kept game CHH2A, rule 113.7a) — Nick Fury put Eddie Brock onto the battlefield and transformed him, and "When Eddie Brock enters" went on the stack and resolved as Venom, Lethal Protector's attack trigger: the stacking and the resolution read the ability at its index from the face up now. `game.ts`'s `triggeredOfSource` takes the card the ability fired as, and gives nothing (so that card's own ability at the index is used) once the source is another card or face. `double-faced-filter.test.ts`. That uncovered a second fault: a "you may" (any `choose-modes` decision) dropped when its ability was put on the stack, so a mode that converts its own source ignored rules 701.27f and 701.28e (two of Ratchet, Field Medic's triggers at once converted it there and back: `converted-this-way.test.ts` had passed only because the second was read as Rescue Racer's ability). The decision now carries `transformSince`, as it carries `sourceLost`.
- **The rules audit's seventh and eighth slices: every kept game checked, and copies** (2026-11-26, `docs/plans/rules-audit-2026-11.md`) — `scripts/game-rules-scan.mjs` replays kept games on this build and checks state-based actions, priority, combat legality, land plays, sorcery timing and life arithmetic at every decision; the 204 games of 2026-11-22 to 26 (about 250,000 decisions) showed no violation, every lead the scan's own. Twenty-nine probes held — copies (707), keyword actions (701), a merged permanent leaving (730.3), commander damage (903.10a), a departed player's delayed trigger (800.4d), split second (702.61b), state and dies triggers (603.8, 603.10a), life (119) and loyalty (606.3): `copy-rules-audit`, `keyword-actions-audit`, `merged-leaves-audit`, `commander-damage-audit`, `departed-delayed-audit`, `split-second-audit`, `trigger-timing-audit`, `life-rules-audit`, `loyalty-audit`. Later that afternoon twelve more, holding — the legend rule with a commander's Clone, a merged commander's tax, an Aura's leave trigger after a blink, persist beside undying, phasing with attachments, protection knocking attachments off, a copied permanent spell's token not "created" (111.13), cascade past a split card — and the scan checks attachments' legality and hand size after cleanup.
- **A commander in a merged or melded permanent stays a commander** (2026-11-26, the rules audit's sixth slice; `docs/plans/rules-audit-2026-11.md`) — rule 903.3c: a commander cast for its mutate cost onto another creature made a merged permanent that wasn't a commander, and coming apart the commander card was lost for good. Now the merged permanent is the commander, the scattered card is one again (offered the command zone, 903.9a), a 903.9b move to the command zone takes only the commander card (903.9c — a melded commander's other card had gone too), and its commander damage carries through the merge and back (903.10a). `merged-commanders-audit.test.ts`.
- **The rules audit's fifth slice: two replacement effects on one event** (2026-11-26) — six probes of 616.1a/b/e and 616.2 the replacement-order tests didn't reach (Gather Specimens before Hardened Scales, Pariah into a shield, Rest in Peace beside madness, Notion Thief beside dredge). All held; `replacement-interactions-audit.test.ts`.
- **The rules audit's fourth slice: blink, tokens and cards leaving the battlefield** (2026-11-26, the user's ask; `docs/plans/rules-audit-2026-11.md`) — twenty-nine probes of "until ~ leaves" timing (Banisher Priest and Oblivion Ring gone before their triggers resolve, Priest chains, a commander), tokens in stacks under blink and exile, delayed and linked abilities aimed at one object (Sneak Attack, unearth, Flickerwisp, Skyclave Apparition), and what's attached to a blinked creature; and 600 situation-fuzzer boards of ten blink cards. All held; `blink-and-leave-audit.test.ts`.
- **The rules audit's third slice: keywords two at a time** (2026-11-26, `docs/plans/rules-audit-2026-11.md`) — fourteen probes of rule 702's keywords where they meet each other, prevention, regeneration or a counter, and in four-player combat (myriad with exalted, annihilator's defending player, exalted across two defenders). All held; they stay as `keyword-interactions-audit.test.ts`.
- **A departing player's permanents trigger "leaves the battlefield"** (2026-11-24, the rules audit) — rule 603.6c: Extractor Demon's "whenever another creature leaves the battlefield" now triggers for each creature a player who concedes or loses takes with them. Each permanent they own is snapshotted before they're marked as having lost (`Game.departingPermanents`) and announced by an internal `permanent-left-game` event (and a batched `permanents-left-game`), never logged, which only another player's `leaves-battlefield` trigger with no destination hears, its "who" and filter read from the snapshot (`Game.leftGameMatches`) and "it" gone for anything that would act on it; the departing player's own abilities still never trigger (800.4d).
- **A choice owed by a player who has left goes to another player** (2026-11-24) — rule 800.4g: O-Kagachi Made Manifest's "defending player chooses a nonland card in your graveyard" was skipped when the defending player conceded with the trigger on the stack; now the next of its controller's opponents in turn order chooses (any other player if none is left). Every effect's chooser goes through `chooserPlayer` → `ResolutionContext.choiceStandIn`, and the game's own choice sites (card names, numbers, piles, permanents kept, choose-among, permanent-or-player) through `Game.choiceStandIn`. Left: the controller isn't asked which player, and 800.4h's rule-asked choices.
- **A shuffled face-down pile keeps its object ids: closed, not built** (2026-11-24) — Become Anonymous and Expose the Culprit's cloaked pile could be told apart only by reading the wire, which is a player cheating, and the user's call of 2026-11-18 is that cheating isn't a concern for the site: nothing on the board shows which card is which.
- **A delayed step trigger is ordered with the step's other triggers** (2026-11-24, B335's list) — rule 603.3b: "at the beginning of the next end step" and its fellows were minted straight onto the stack as the step began, under everything that triggered then, so their controller never placed them among their own. `Game.fireDelayedTriggers` now queues each as a pending trigger carrying its record (`delayed`), placed with the rest the next time a player would get priority (502.4 for an untap-step one); a player who orders their own triggers is asked.
- **A Notion Thief redirect is keyed for rule 614.5** (2026-11-24, found B333) — a Thief that handed a draw on has had its opportunity at every draw a replacement of that draw makes: with Chains of Mephistopheles and Thieves of three players, the card Chains has the last of them draw after the discard goes round the Thieves no more, and nobody is asked again. Each Thief applied is an `applyingReplacements` key (`draw-redirect:`, one per application, tied to its stint) carried into the replacement that takes the redirected draw and into any question it asks (`Game.drawRedirectKeys`, `drawRedirectsApplying`); the drawing player's answer picks only the first Thief of a draw.
- **B338's small gaps: exalted counters, Lich, Captured by the Consulate** (2026-11-24) — exalted counters (rule 122.1b) now go with a later "loses all abilities" or loss of exalted, and come back when another is put on, every counter of the kind taking its timestamp (613.7c; `counterTimestamps` now records exalted's). Lich's "if you can't" is fewer sacrificed than that many (`thisWay: "sacrificed"`), so a permanent that can't be sacrificed (Hithlain Rope) doesn't count and the loss is the damage trigger's own. Captured by the Consulate gone before its trigger resolves finds the creature it enchanted only while that's the same object (`lastKnown.attachedToStint`, rule 400.7). A token split off a stack after attackers were declared takes the stack's `could-attack` record, so Season of the Witch no longer spares it; the kind is now one of `token-fold.ts`'s per-object kinds, compared when tokens fold rather than holding them apart.
- **The rules audit's four last uncited leads, probed** (2026-11-24, `docs/plans/rules-audit-2026-11.md`) — 506.3d holds through the one path every attacking entry takes (now cited); 104.3f can't arise, a win being an immediate instruction or the last player left; 704.5t was built as 309.6 (now cited) and 704.5r's one card, Rasputin Dreamweaver, waits on its own key (`static:counter-cap`); 603.2g holds, a replaced event never being emitted. Also checked and closed from B335's list: no effect has one player shuffle another's library, so `library-shuffled` naming the owner is right for Psychic Surgery.
- **The history names a transformed permanent by the face that's up** (2026-11-23; the same bug report: "The log calls out the card by its front side") — rule 712.8: Ormendahl, Profane Prince blocked and died as "Westvale Abbey". A `PublicStint` kept the name the card had as it became public; transforming now closes it and opens one under the new face's name from the next event on, and a permanent leaving the battlefield under another name than its card has keeps that name through the lines of its leaving. `test/public-stints.test.ts`.
- **An Equipment stayed on a creature that left and came back in one resolution** (2026-11-23; a bug report from a live game: "I flickered the creature Sword of Hearth & Home was attached to and it's still attached") — rule 400.7: the Sword's trigger exiles the creature and puts it back before any state-based check, so the Sword's `attachedTo` still named the card, and the card was back. The `flicker` effect unattached by hand; every other way out and back in one resolution didn't. `moveObject` now unattaches whatever is attached to a card as it arrives on the battlefield from another zone (`detachFrom`), so the Equipment stays unattached (704.5n) and an Aura goes to the graveyard (704.5m). `test/simultaneous-zone-moves.test.ts`. The same report's Ormendahl, Profane Prince dying to a deathtouch blocker was right: a Shadowspear had been activated that turn (kept game 7LSU2-1, turn 41).
- **Two more spells offered at no target, and a pool-wide check** (2026-11-22; the user: "make sure that other cards like this don't share the same issue") — rule 601.2b-c. Every spell whose targets read X was cast from its offer on a board with something to target (111 spells; and 54 activated abilities, all fine: they are offered X by X with their specs at that X). Two failed as Fire Covenant had: *Dance of the Manse* ("up to X target … cards each with mana value X or less": offered X by X, each offer kept the count worked out for no X in particular, a group of none) and *Nahiri's Sacrifice* (X from what it sacrifices: its specs were fixed at X = 0). A spell offered X by X now carries its group at that X (`xGroupOffer` over that X's candidates, `specsAtX`), so the page reads "up to 2". `test/x-target-offers.test.ts` asks every such spell's offer for a cast that names a target at X of 1 or more and has the engine take it, on a main-phase board, in combat, or with a spell on the stack (it fails on those two without the fix); a new card with a timing of its own gets a board there. March of Swirling Mist, March of Otherworldly Light, Dance of the Manse and Nahiri's Sacrifice checked live.
- **Fire Covenant could be cast at no target only** (2026-11-22; the user: "make sure that fire covenant works") — rule 601.2b-c: an X paid in life with no {X} in the mana cost was left out of the cast offer's X, so the group "any number of target creatures" tied to X was offered at X = 0, a group of none: the page asked for X and cast the spell at no target for that much life, and the bots' casts were the same (the live game's "X=1 at no target", below, was this and not only the bot). The offer now carries the life there is as X (`lifeX` beside `sacrificeX` and `discardX`; `xCost.maxXByTargetCount` / `minXByTargetCount` with `paidInLife`). The page's X prompt for a life-paid X starts at 1 and says it is paid in life (it started at the whole life total, one Confirm from losing: `startingX` in `App.tsx`). Checked live; `test/fire-covenant.test.ts` (the card's rules, the offer, the bots).
- **A goaded creature and an attack tax** (2026-11-22) — rules 701.15b and 508.1d: a defender it costs something to attack no longer forbids the others, so with the only player who isn't the goader behind Ghostly Prison the goaded creature may be sent at its goader, and unpaid must be (it stayed home: a kept live game, 8WNCA-2 turn 24). `attackRequirementsForbid` asks `combat/tax.ts`'s `attackIsFree`; `Game.attackTaxOn` reads the same `defenderAttackTax` (`test/goad-attack-tax.test.ts`).
- **Sneak, web-slinging and More Than Meets the Eye from a zone a permission casts from** (2026-11-20) — a card cast under an impulse exile, a graveyard grant (Muldrotha), the top of a library (Future Sight) or another hand is offered its sneak cost (702.190a: in the caster's declare blockers step, one offer per unblocked creature to return, entering tapped and attacking), its web-slinging cost (702.188a: one offer per tapped creature to return) and, as a second face-1 offer, its More Than Meets the Eye cost (702.162a: cast converted, the only way its back face is cast there): each one more alternative cost of the permission's cast (`alternativeCostsOf`, `withKeywordReturns`, `castSpellActions`), as blitz and dash are. Tests in `keyword-costs-other-zones.test.ts`.
- **Blitz and dash from a zone a permission casts from** (2026-11-20) — a blitz or dash card cast under an impulse exile, a graveyard grant (Muldrotha), the top of a library (Future Sight) or another hand is offered its blitz or dash cost there (702.152a, 702.109a), Henzie's granted blitz too: one more alternative cost of the permission's cast (`alternativeCostsOf`), the spell recorded as blitzed or dashed. Sneak, web-slinging and More Than Meets the Eye stay in the backlog.
- **A player leaving with another's choice among permanents or players open** (2026-11-20) — `choose-permanents`, `choose-permanent-or-player`, `sacrifice`, `proliferate`, `time-travel` and a `remove-counters` that may remove none stop offering the departed player and what they own (800.4a), counts coming down to what's left (`Game.pruneEligibleAfterLeave`); a loss by an effect does it as a concession does, and puts an open `choose-targets` right where nothing has to be dropped.
- **A back face spawned by name isn't a working permanent** (2026-11-20) — `debugSpawn` by a back face's name made an object named for that face and showing its front, which could do nothing; it now makes the card, back face up on the battlefield and front face first anywhere else (`test/spawn-back-face.test.ts`).
- **A static's `affects` with a fixed scope and a `filter` type-checked and ignored the filter** (2026-11-20, from B335's small gaps) — `creatures-you-control` and `all-creatures` now take `filter?: never`, so the shape fails the typecheck; no pool card had it.
- **A `trigger-value` condition reads false while triggering** (closed 2026-11-20, built earlier in `39fcf7b4b`) — an intervening "if" reads the trigger's value as it triggers (`triggerValueOf` in the trigger scan), and Atomwheel Acrobats is in the pool on `rolls-die`'s `atMost`.
- **A player's loss comes before the rest of its state-based check** (2026-11-20) — rule 704.3: what a check puts into graveyards is now found before anyone it eliminates leaves (`heldMoves` in `Game.runStateBasedActionsUncached`), so a creature at lethal damage only under the losing player's Elesh Norn dies with them; what the player owned is dropped from the moves. Left (in `docs/engine-gaps.md`, "The rest of leaving the game"): a legend-rule choice in that same check.
- **A player leaves while someone else is choosing targets** (2026-11-20) — rule 800.4a: a concession takes the departed player, what they own and what their leaving moved out of another player's open `choose-targets` (`Game.settleTargetChoiceAfterLeave`); a copy or a retarget keeps the target it has (707.10c, 115.7), a trigger left with no legal target for a required slot is removed (603.3d), and an opponent's targets for a cast that can't be chosen reverse it (733.1). `test/leave-during-target-choice.test.ts`. Left: the other decisions that list objects or players.
- **An eliminated player's permanents went on applying** (2026-11-19, a bug report: a World Shaper token dealt lethal damage was exiled by Gisa, Glorious Resurrector two turns after Gisa's owner had lost, so it never died and its lands stayed in the graveyard). The engine leaves a departed player's permanents on the battlefield, inert (rule 800.4a, `Game.inGame`), but some 75 scans in `game.ts` read a permanent's static abilities straight from the registry and never asked. What leaked, of the thirty-one cards now tested: "exile it instead" (Gisa, Rest in Peace, Leyline of the Void, Anafenza, Kalitas), trigger suppression (Torpor Orb, Hushbringer, Elesh Norn, Mother of Machines), cost taxes (Thalia, Sphere of Resistance, Thorn of Amethyst), mana production (Contamination), damage doubling (Furnace of Rath, Dictate of the Twin Gods), a draw replacement (Notion Thief) and token doubling (Primal Vigor); layered effects, prohibitions, enters-tapped and untap limits already stopped. Every scan now reads them through `Game.ownStatics` / `staticsOfSource`, which have none for such a permanent (`textInGame`); `test/left-game-statics.test.ts` checks each card while its controller plays and once they're gone, and holds `game.ts` to the one read. What dies in the state-based check a player loses in is still exiled by their Rest in Peace (rule 704.3: one event, `lostInThisCheck`). Left: the same check's layered effects, below in `BACKLOG.md`.
- **A tap-cost mana ability picks around what the cost being paid taps itself** (2026-11-20, a follow-up to `226284579`): the permanents Springleaf Drum's kind taps are picked as the sources are listed, before the payment is known, so when the cost being paid tapped that same creature (Hermit Druid's own `{T}`, a creature convoked for Stoke the Flames) the whole option was dropped and a legal payment refused. `manaPlanningView` now lists the sources again with that payment's `withheld` set spoken for, only when the shared list had picked one of them. Tests in `tap-cost-mana.test.ts`.
- **The game passed priority by itself when a mana ability that taps another permanent would still let the player act** (2026-11-20, `226284579`, a bug report: Relic of Legends' "Tap an untapped legendary creature you control: Add one mana of any color"). The auto-payer left every mana ability with a `tapOthers` cost to be activated by hand, so a spell only that mana paid for wasn't offered, `isDeadForMana` read the window as mana-only and the room passed it. Now `Game.tapCostManaSources` offers the plain ones to the planner (Relic of Legends, Springleaf Drum, Holdout Settlement, Heritage Druid, Birchlore Rangers: a numeric count, nothing but an optional {T} beside it), the permanents each taps picked as the sources are listed (`ManaOption.tapsOthers`): none that taps for mana of its own, no two sharing one, what can't attack first. One without {T} is a source per set of permanents (`tapCostSourceId`). `tap-cost-mana.test.ts`.

- **A layer-4 static whose scope excludes a type it adds applies after what it depends on, whichever came first** (2026-11-18, `8fe3d2e56`; the adversarial review, `docs/review/` on the dev PC): March of the Machines, then Mycosynth Lattice left lands as non-creature artifacts — the fold dropped March on every other pass, hidden by the "creature" it had added itself (rule 613.8). The other order was already right. `test/layer-dependency-own-type.test.ts`.
- **"Can't be blocked" from an effect or another permanent's static holds through "loses all abilities"** (2026-11-18, `8fe3d2e56`; the review): both are written as the `unblockable` keyword (about 290 pool files: Marchesa's Smuggler, Aqueous Form), and a Dress Down or Humility took it. The fold now adds the `cant-be-blocked` word beside the keyword, which a loss doesn't take (rule 113.10); a creature's own "can't be blocked" still goes. No card file changed. `test/cant-be-blocked-not-an-ability.test.ts`.
- **A permanent that transforms, or turns face up or face down, has a new timestamp** (2026-11-17; the user: "Work on all the small items", the backlog's small engine gaps): rules 613.7f and 613.7g. `transformPermanent`, `turnFaceDown` and the one place a permanent is turned face up now give it a fresh timestamp, so its own static abilities apply after whatever was already there in the same layer: Final Iteration's "Wizards you control have flying" after a Gravity Sphere that entered before Docent of Perfection transformed, Levitation turned face up after a Sphere that entered while it was face down. What made this more than one line is that a timestamp was also the engine's mark of "the same permanent" in six records (an ability's source as it went on the stack, the source of a resolving ability, a parked resolution's, what put a permanent onto the battlefield, the first-strike step's strikers), each of which a renewed timestamp would have read as a new object: a first striker that transformed between the two damage steps would have dealt damage twice. Those all read the stint now (`zoneChangeCount`, rule 400.7): `GameObject.sourceStackedStint` (was `sourceTimestamp`), `ConditionOptions.sourceStint`, `EntrySource.stint`, `SuspendedResolution.sourceStackedStint`, `CombatDamageState.firstStepStrikers` and `Game.resolvingSourceStint`. An Equipment becoming attached already renewed its timestamp (613.7e), so the same change closes that case for it. `transform-timestamp.test.ts`, and the transforming first striker in `first-strike-lock.test.ts`. The line's other half, a created token's entry source, stays in `BACKLOG.md`.
- **Counters an effect puts on its tokens don't go on the tokens a replacement adds** (2026-11-17; same request): `thenCounters` landed on every token made, Chatterfang's Squirrels among them. The backlog named the token-copy path (`finishTokenCopies`); a test found the plain `create-token` path had it too (Fractal Summoning with X = 3 beside Chatterfang gave the Squirrel three counters), and gave `withCounters` to the added tokens as well. Both paths now tell a token made in another's place (Divine Visitation's Angel: what the creating effect specifies still applies, its ruling) from one made in addition, through the planner's `inPlace` count: `createTokens` puts its `followUp.thenCounters` on itself, and `mintReplacedTokenCopies` reports the ones made beside. Five tests in `token-copy-enters-with-counters.test.ts`.
- **A myriad copy that Moonlit Meditation replaces still attacks the player myriad named** (2026-11-17; same request): the backlog line said myriad's copy wasn't offered to a `may` token replacement; it was (myriad is a `create-token-copy` inside a `for-each-player`), but the question dropped the resolution's refs, so the token made instead, and the original when the replacement was declined, entered tapped and attacking nobody. `replacedFor` carries the refs ("that player") and the answer's effect runs with them. Two tests in `cards-enter-attacking.test.ts`. What's left of the line, tokens another player creates, stays in `BACKLOG.md`.
- **Opposition Agent takes the searcher's own find in a search of every library** (2026-11-17; same request): Jace, Architect of Thought's −8 began the Agent's control but cast every find as Jace says. The find from the searcher's own library is now the Agent's: exiled whatever the search said, playable by the Agent's controller, and unseen by the rest of the instruction, so Jace offers only the other libraries' finds (`beginEachLibrarySearch`; the choice's `ownFindsOf` keeps its `playGrant`, `searchExileChoice` and `findsUnseen` to that library's cards). `search-control.test.ts`.
- **Bleeding Effect's "hexproof from", and "while you have no cards in hand" on a whole draw** (2026-11-17; same request, from the B334 and B294 lists): `sharesKeywords` takes `inGraveyard` (the cards in your graveyard matching `from`), a card off the battlefield reports its own printed "hexproof from [quality]", and Bleeding Effect is one `become` on it (its 2024-07-05 ruling). A `would-draw` replacement on a whole instruction (`instruction: { atLeast }`) now honours `whileHandAtMost` and `whileLibraryEmpty`, and Phial of Galadriel is back on it. Checked and closed without a change: a Clone returned beside another card by a `simultaneous` `for-each-target` is offered only what was already there (`simultaneous-return-clone.test.ts`), and "distribute among any number" may name none (rule 107.1c).
- **A card exiled with time counters by something other than suspend was already suspended** (2026-11-17; same request): the line came from the 2026-11-14 lanes run and wasn't true by then. Alaundo the Seer's exile has marked a card that has suspend as suspended since 2026-11-04 (rule 702.62b), and its "while it's exiled" abilities are heard. A test in `time-counters-suspended.test.ts` holds it: Aeon Chronicler exiled by Alaundo draws as a counter comes off, and its owner's upkeep takes one.
- **A combat with no attackers skips its declare blockers and combat damage steps** (2026-11-17; the rules audit the user asked for, `docs/plans/rules-audit-2026-11.md`): rule 508.8. Both steps were played in every combat where nobody attacked, a round of priority each; the same exported log that showed the double strike bug had them on a turn with no attack. The step after declare attackers is now end of combat when nothing attacked (none declared this combat phase, read from the journal, so a declared attacker that has since left combat still counts; and none attacking now, for a creature put onto the battlefield attacking). With it, rule 506.8f: a spell cast "only during combat after blockers are declared" (Chaotic Strike, Aleatory: ten cards) can't be cast in the end of combat step of such a combat. Tests that failed without the fix; three older tests that encoded the old step flow brought to the rule. The audit's first slice also probed nineteen neighbouring rules (a player who has left the game, tapped blockers, creatures entering attacking) and found them sound; those probes stay as tests, and `npm run rules:uncited -w engine` lists the rules the source never cites.
- **No second strike at a player the first strike killed** (2026-11-17; a bug report, the user: "Double strike shouldn't deal its second strike of damage if the first strike kills the player"): rule 800.4e, "If combat damage would be assigned to a player who has left the game, that damage isn't assigned." In a live four-player game three double-striking Dragons took a player from 18 to -4 in the first combat damage step, the player lost, and the second step dealt the same 22 again (-26 in the log). A game of three or four goes on past that player, and the second step still assigned them every attacker's damage: a double striker's second strike, a creature without first strike beside it, trample over a blocker. Beyond the life total, that was lifelink and "deals combat damage to a player" a second time. `combatDamageAssignments` now drops combat damage at a player who has left. Tests that failed without it (a lifelinking Fencing Ace at a player on 1: one hit, 1 life gained), and a quick test to play by hand.
- **Replaced combat damage is one event: two Zombies under Undead Alchemist mill once** (2026-11-17; the user: "continue now", the next two gaps on the list): a `would-deal-damage` replacement whose `instead` is an effect ran once per source, each its own mill, so two Zombies hitting one player made two `cards-milled` events and two graveyard arrivals, and "whenever a player mills one or more creature cards" (Zellix) or "one or more creature cards are put into your graveyard from your library" (Sidisi, Brood Tyrant) fired once per attacker. Combat damage is dealt at once (rule 510.2) and what replaces it is the one modified event (614.6). `withDamageBatch` now runs its damage inside `withGraveyardEnterBatch` and `withMillBatch`, and `withMillBatch` joins what one player milled in several parts into one `cards-milled`. Found on the way: a `mills` trigger with `who: "any"` fired once for a mill several players did at once, which is right for "one or more nonland cards are milled" (The Wise Mothman) and wrong for Zellix's "a player mills" (each player's mill is its own occurrence, 603.2c); the trigger's new `perPlayer` says so, and Zellix sets it. Tests in `combat-damage-becomes-mill.test.ts` and `mill-batch.test.ts`, each red without the fix.
- **A token copy's "exile first" and "pay any amount of life" were already asked** (2026-11-17; same request): the line came from the 2026-11-13 lanes run's hand-off and was never true. A token copy has made every "as this enters" choice of what it copies since 2026-11-02 (`enterTokenCopies`, through the same `askEnterChoice` a card takes), and both questions are asked there. Three tests in `token-copy-as-enters.test.ts` now hold it: a token of Phyrexian Processor pays its own life and makes Minions that size, a token of The Mimeoplasm exiles two creature cards and enters as a copy of one with the other's power in counters, and declining leaves a 0/0 that dies.
- **The silent definition traps: two fixed, four refused by name, one already fixed** (2026-11-16; the user: "Yes, next two"; three backlog lines closed). Fixed in the engine: a `turn-history` condition's `who: "opponent"` is now one opponent's own count, where it summed every opponent's (no pool card set a threshold above 1, so nothing in play changed; Whiplash Trap moved back onto it from its `of-player` workaround, and its three-player test holds it); and two triggered entries that each name the other with `sameAbilityAs` are one ability (`sameAbilityIndex` in `game.ts`: the lower index of the pair, at the three places that key an ability), where only the second naming the first worked. Refused by `cards/pool.test.ts`'s "definition traps", which fails naming the card: a `sameAbilityAs` that names itself or no entry; `whose: "opponent"` on a target `targetsChosenBy` has someone else choose (read from the ability's controller, which is right for Oracle text's "your opponents" — Bladegriff Prototype is the one card allowed — and wrong for "another player" than the chooser, which is `controlledByRef`); a `choose-random-card`'s `then` reading a target past 0 without a `slot`; a card picked at random from a hand and exiled without `fromHand`; a `look-and-choose` over `exiled-this-way` with `max: 0`. Already fixed and never struck: an any-number bound of twice X (`72b99f33f`, Erebos's Intervention). Left as it is: an `of-player` condition's `player: "trigger-player"`, which throws, so it was never silent. Tests in `definition-traps.test.ts`, each seen to fail without its fix.
- **Several cards at random leave a graveyard together; Capricious Hellraiser** (2026-11-16; the user: "Yes, next two"): the gap's own fix, a `count` on `choose-random-card`, had landed on 2026-11-13 (`c3e625314`, Moldgraf Monstrosity and Reap the Past, Make a Wish moved onto it) and the line was never closed. A test now holds it: Make a Wish beside Tormod, the Desecrator makes one Zombie. Capricious Hellraiser, the card that waited on it (`effect:random-cards-exiled-together`, now in `built`), is authored: three cards exiled at random as one event, then a `look-and-choose` of a noncreature, nonland card among them (a card filter, so an adventurer creature card isn't offered, rule 715.4) and a `cast-now` of its copy `from: "chosen-this-way"`, which read only a hand and now reaches a chosen card still in exile where this resolution put it. Tests in `random-cards-from-graveyard.test.ts`.
- **An exile cost no longer asks the sacrifice prohibition** (2026-11-16; the user: "Yes, fix it", after a read of the open gaps): an activated ability whose cost exiles a chosen permanent (`exilesSacrifice`: Food Chain, City of Shadows, Primordial Mist, Altar of Bhaal, The Soul Stone, Curie) was refused under "players can't sacrifice creatures to cast spells or activate abilities", though exiling is no sacrifice (rule 701.21a). The gap's note said no pool card showed it, but Angel of Jubilation and Yasharn, Implacable Earth are both in the pool, and an Angel on any seat shut every player's Food Chain. `Game`'s sacrifice-cost candidates now skip `sacrificeCostProhibited` for an exile cost, as a spell's additional exile (Necrotic Fumes, Soul Exchange) already did. Tests in `exile-chosen-costs.test.ts`: Food Chain under an opponent's Angel beside an Ashnod's Altar that stays shut, City of Shadows under the player's own Yasharn, and Necrotic Fumes under the Angel as a guard.
- **Reminder text no longer counts toward colour identity** (2026-11-16, found building the tooling precons: two Wizards precons were refused as illegal decks): `colorIdentityOf` scanned every mana symbol in a card's text, reminder text included, against rule 903.4c. Crypt Ghast (mono-black, extort's reminder shows {W/B}) read white-black and was refused in a black deck; so did the other eight extort cards, six firebending cards ("add {R}" in the reminder), Trinisphere (black, from the example in its reminder) and three more. Whatever is in parentheses is now skipped (rule 207.2a); a land's basic land types give their colours themselves (rule 305.6: the ability is printed only as reminder text on a shock land); and a preparation card's prepare spell counts, being in its text box (rule 722.1; five cards lacked a colour). `card:verify` now compares every card's identity with Scryfall's: 26 differed before, none after (three meld results aside, which are no cards of their own). `identity.test.ts` (5 tests).
- **A token with riot is asked as it enters** (2026-11-16; the user: "fix the riot token gap"): a token that isn't a copy entered with haste and no question, so a Spider token under Spider-Punk ("Other Spiders you control have riot", in the pool since B315) never got its choice (rule 702.136a). A token a `create-token` effect makes now takes the path a token copy takes when it will have riot there, its own or a static's (614.12): each token is asked for the counter or haste before any of them is on the battlefield, they enter together, and what the effect does afterwards (its "then put counters", its end-step sacrifice, "tapped and attacking") goes with them. Nothing changes on a board where nothing grants riot. Left, on the backlog's Moonlit Meditation line: tokens made inside amass or incubate still aren't asked.
- **A player can't play another player's face-down exiled card blind** (closed by the backlog audit of 2026-11-15, not by a change): the two cards the gap named, Urianger Augurelt and Lobelia, Defender of Bag End, are authored since B263, and the code it named (`linkedCastGrantFor`) is gone; nothing else in the pool or the records waits on it. A second line for one gap, "A self-replacement beside an exile: no 616.1 choice", was folded into "An object's own "instead" against an exile replacement isn't asked", which is still open.
- **The starting player of a multiplayer game draws on their first turn** (2026-11-15, a bug report: "in a blitz game if I go first I miss my first draw"): rule 103.8a's skipped draw is a two-player game's, and 103.8c says no player skips it in any other multiplayer game, but `GameRules.skipFirstDraw` defaulted on for every game and nothing turned it off, so a four-player Commander game's first player played a card short. `Game.create` now settles it from the number of players when a config doesn't say (a config that does is taken at its word, as the tests' setups rely on). `game.test.ts` ("has no player skip their first draw in a game of more than two players", red before); checked live in a four-player room, first player on 8 cards and a 91-card library in its first main phase. Two whole-game bot tests took new seeds: theirs ran past the timeout as different games.
- **Backlog audit: engine lines already landed** (2026-11-11, no code): "Not modeled: banding, Companion, text change" (B247; `9125a1ba9`; `5931f8328`), a creature blocking more than one attacker (B247, B249 `28c4865b9`), "each player may" with a search inside it (`ca9a88a27`), Opposition Agent's control (`81068ca34`), non-mana splice costs (`8cd3310b2`), and from the families line modal activated abilities with targeted modes (B254), host triggers, Discover, Reconfigure, the Incarnations' evoke and the labelled abilities; nine of the 16 cards banned for power are authored.
- **A bot's cast the engine refuses takes the shard down** (2026-11-11, `caea38c43`): a refused bot move is logged and replaced by a pass or the stand-in's answer, and a throw from the gate's held-move callback stops the room alone (`Room.dispatchBotMove`, `test/room-stop.test.ts`). The convoke payment that was refused live (Conclave Tribunal, build `9a0290c21`) had been fixed the night before in `aa3218a45` (v2's all-generic payment), after that build.
- **A creature type outlives being a creature** (2026-11-11, `e9e0fd384`): the layer-4 fold drops every subtype that goes with no card type the object has (rule 205.3d, `subtypesFitting`), back when the type returns; Archangel Elspeth authored, Guide of Souls and Valkyrie's Call now right. A pool-wide test of printed subtypes found `Communicator` missing from the artifact types.
- **Found and fixed by the rank-goal units** (2026-11-11): a commander put into a hand or library from the command zone gives its owner rule 903.9b's choice (`a4fae7e46`; bots and defaults let it go); an Equipment its creature is protected from falls off in the same state-based check as the Auras that go (`5885395cb`, rule 704.3); a cast permanent's as-enters acts no longer run in the enter-tapped probe (`9a99eb27c`, Thief of Blood entered with no counters); `reveal-top`'s `then` keeps the resolution's refs; a morph turned up for a cost with a choice still open stays face down until it's answered (702.37e); the nearest-opponent attack rule (Pramikon) refuses battles; a card in two `cast-now` target slots is offered once.
- **Static-effect dependency ordering** (2026-11-09, `b45d3575d`, already fixed: a test now pins it): Every pair a real card shows is ordered (layer 4 grants, statics that remove abilities, `grantsActivatedOf`, keyword-scoped statics, rule 613.8a); a test pins Chaosphere and Archetype of Imagination either way. Keyword-scoped statics are one level deep, and no real card chains them.
- **An optional non-mana cost paid as a permanent enters** (2026-11-09, `c36d81b78`): `AsEntersAction.putFromExile`, all or none, through `choose-from-zone` (rule 614.12a); Ulamog's Despoiler authored.
- **A delayed trigger's `{ powerOf: "source" }` reads 0 after an ability sacrifices its own source** (2026-11-09, `87f27bc77`): A delayed ability reads a source that has left, a sacrificed token included, as it last existed (`DelayedTrigger.sourceWas`, rules 608.2h, 603.7c).
- **A Draconic Visitor's replacement of an Incubator drops the counters** (2026-11-09, `4cb4881b8`): A token made in an Incubator's place or beside it enters with its counters (rule 701.53a and both cards' rulings).
- **A resolve-time either/or between two effects** (2026-11-09, `no commit`, already fixed: a test now pins it): A `modal` without `announced` says this; Vhati il-Dal uses it.
- **Panglacial Wurm under Opposition Agent** (2026-11-09, `fd7f8da56`): Opposition Agent's controller answers the offer to cast Panglacial Wurm (rule 723.2).
- **Proliferate over a token stack** (2026-11-09, `d5cf8f8ef`): Proliferate chooses how many tokens of a stack get the counter: the offer's `copies`, the client's count menu (rule 701.34a). A driver naming a stack once now means one token.
- **Distinct targets in one token stack** (2026-11-09, `f3986fd56`): "Another target" and any-number groups can take several tokens of one stack (`TargetFacts.stackSize`, rule 601.2c).
- **A source of damage: a waiting effect's object and the command zone** (2026-11-09, `407d95124`): A source of damage can be a waiting effect's object or a command-zone object, picked from a popup (rule 609.7a). A referred object in a hand or library isn't offered: the client can't show it.
- **Replacement order is chosen for the affected player, never asked** (2026-11-09, `8c46879a1`): The `replacement-order` decision (kind 32, rule 616.1): asked when the order changes the outcome; damage in combat and the `damage`, `damage-divided`, `damage-all`, `fight` and `destroy` effects. Open: counters (`counterTotal`), life gain, and damage the event can't wait on (pain from mana, redirected sub-events). Later that night the `add-counter`, `counters-divided` and `gain-life` effects ask too (`c54abe397`).
- **"Enters untapped" always beats "enters tapped"** (2026-11-09, `e434c59d1`): The entering permanent's controller orders the two, by every entry through `askEnterChoice` (rule 616.1).
- **Umbra armor's Aura is picked, and goes after the other shields** (2026-11-09, `eb62e8eb6`): What would save a permanent from destruction is its controller's choice, for destroy effects, mass destroy and lethal damage (rule 616.1).
- **A regeneration shield goes before a shield counter** (2026-11-09, `eb62e8eb6`): The same choice as umbra armor (rule 616.1).
- **Protection's prevention always comes after a creature's own damage replacements** (2026-11-09, `9b29bad83`): Left alone, protection goes first, and the affected player can choose (rule 616.1).
- **Overlapping damage redirections are ordered without asking** (2026-11-09, `9b29bad83`): The affected player orders them (rule 616.1).
- **Two opponents' Notion Thieves aren't ordered by the drawing player.** (2026-11-09, `4d426e246`): The drawing player orders them, per card; the button names who gets the card (rule 616.1).
- **Only the first mandatory draw replacement is offered beside an optional one** (2026-11-09, `4d426e246`): Two different mandatory draw replacements now ask (rule 616.1).
- **Buyback always beats an "exile it instead" replacement** (2026-11-09, `507e39d42`): The owner orders them (rule 616.1).
- **An opponent-caused discard's replacement beats the graveyard ones without asking** (2026-11-09, `2751fedc7`): The discarding player orders them (rule 616.1).
- **An optional "instead create copies" token replacement can't be asked** (2026-11-09, `no commit`, already fixed: a test now pins it): Moonlit Meditation's `instead-replacements` tests cover it.
- **Smaller engine leads from batch 258** (2026-11-09, `7ea492d1f`): A bare X, `isSource` and `sameNameAsSource` are bound as an effect begins (rules 113.7a, 608.2h; frees `filter:same-name-as-source-last-known`); `reveal: "chosen"` from a hand; a prompt-only `each-player-may` asks; `card:find` reads nested `text`.
- **Smaller engine leads from batch 257** (2026-11-09, `7ea492d1f`): A choose-permanents' `then` keeps its trigger and kept targets' zones; `amounts` conditions read last-known (608.2h); an impulse gate reads its holder.
- **Toxic's last two shapes** (2026-11-09, `no commit`, already fixed: a test now pins it): `grant-toxic` and `hasToxic` exist; Skrelv and Skrelv's Hive are in the pool.
- **A mana restriction reads the spell before it's cast** (2026-11-09, `no commit`, already fixed: a test now pins it): `filter.hasAbilities` goes through `asSpellBeingCast`; Jasmine is in the pool.
- **Delve and convoke together on an {X} spell** (2026-11-09, `248a4013f`): `xPlanByConvoke` delves what generic the creatures leave: Chord under Teval reaches both (rules 702.51a, 702.66a).
- **Convoke with a target-dependent cost** (2026-11-09, `6cddba100`): A convoke offer proves a payment per target count (`proofByTargetCount`, rule 702.51a).
- **A target tax's offers are approximate in two corners** (2026-11-09, `67bdea70e`): A shared target tax counts once (`TargetTaxShare`); a taxed target stays offered when another slot earns the reduction (rule 601.2f).
- **Assist isn't offered on a spell cast while something resolves** (2026-11-09, `f6fa812c6`): Assist is offered on a `cast-now` cast: the resolution waits on the helper, and a reversed cast lets it finish (rule 702.132a).
- **Enlist leftovers** (2026-11-09, `6cf0481ce`): Enlist is asked before the attack tax is paid, and once per instance; a creature whose tapping would leave the tax unpayable isn't offered (rules 702.154d, 508.1g-j).
- **Splice's limits** (2026-11-09, `96d3b7ab9`): Splice goes onto modal (spliced card with no targets), fused and overloaded spells (rule 702.47). Open: a spliced card with targets onto a modal spell, divided and `resolve` spells, the four-card cap, the caster's order of spliced effects (702.47b).
- **`withMain` from a precombat main runs M C+ C M M** (2026-11-09, `b331e5a3f`): A `withMain` combat's added main phase comes directly after it, M C+ M C M (rule 500.8).
- **Of several granted alternative costs, only the first is offered** (2026-11-09, `49edf8174`, already fixed: a test now pins it): `altCostIndex` offers each (rule 118.9a); a test pins Jodah and Nissa.
- **Adamant's colour word and a text change** (2026-11-09, `327611125`): A text change reaches adamant's colour word (`ManaSpentQuery.colorWord`), and adamant's enter replacement reads `rulesTextName` (rule 612.2). The Mythos cycle's symbols stay.
- **A divided total beyond plain X isn't offered** (2026-11-09, `a7071f3e2`, already fixed: a test now pins it): `divide.totalByX`, covered by `divided-total-reading-x.test.ts` and read by the client.
- **A targeting restriction can't last a turn, or require a target** (2026-11-09, `39fad1536`): Display of Dominance's mode works as a `prohibit` `be-targeted`, Lurker works (rules 611.2c, 601.2c). Open: the Flagbearers' "at least one if able" over a whole target set needs a client change.
- **Mulligans are declared at once, and two opening-hand rules are loose** (2026-11-09, `9c9a59278`): The free first mulligan applies only with more than two players (rule 103.5c); 103.6b was right, a test now pins it. Open: turn-order declarations (103.5).
- **A count of what's attached to a source that has left reads 0** (2026-11-09, `f90fd4158`): `countOf` with `attachedTo: { isSource: true }` reads the departed source's `LastKnownInfo.attachments` (rule 608.2h). Six cards wait on `amount:attached-to-source-last-known`.
- **A ceased token's last-known information lasts only the turn** (2026-11-09, `9d23f3410`): A new turn keeps a ceased token's snapshot while a delayed trigger names it; `DelayedTrigger.triggerObjectCeased` is gone (rules 608.2h, 111.7).
- **A token with devour never devours** (2026-11-09, `7d892b080`): A plain token with devour asks as it enters, by the token-copies path (rule 702.82a). Dragon Broodmother is unblocked, not authored.
- **A delayed "whenever" over cards put into a graveyard fires once for the batch** (2026-11-09, `fa573559a`): A delayed `put-into-graveyard` fires once per card, each with its own trigger object (rule 603.7). Duskmantle Guildmage is unblocked, not authored.
- **A double-faced Aura put onto the battlefield transformed is asked what it enchants** (2026-11-09, `56e565efd`): `nextEnterChoice` asks the back face's choices for a card entering transformed (rules 712.14a, 303.4g). Skin Invasion is unblocked, not authored.
- **`exile-all` and `damage-all`'s `except` spare a whole token stack** (2026-11-09, `4983a5a45`): "All other" mass effects from a token stack spare one token (`oneTokenSpared`), across every mass effect; activated abilities wake the stack first, so only triggers reach this.
- **`put-onto-battlefield` follows a target that changed zones during the resolution** (2026-11-09, `b93ea490f`): A target moved earlier in the resolution under another name ("exile it") is no longer the target (`GameState.namedOffSlot`, rule 400.7). Celestial Gatekeeper is now authorable. Open: a target moved by a mass effect and then named by its slot still follows the object.
- **A spell filter's `targets` never matches a copy of a spell** (2026-11-09, `9f3b38c02`, already fixed: a test now pins it): A test pins it (rule 707.10); a copy's `kind` is `"card"`, so the gap's stated cause was wrong.
- **A copy of a spell loses its sacrificed, discarded and revealed cost references** (2026-11-09, `3cc347fc9`, already fixed: a test now pins it): Carried by the snapshot's `paidCost`; a test pins Fling, Induce Despair and a discard-cost spell (rule 707.10).
- **A spell's copy keeps none of its cost references** (2026-11-09, `3cc347fc9`, already fixed: a test now pins it): The same fix and test as the entry above.
- **A split card's two names aren't both compared** (2026-11-09, `ac8e27b8c`): "The same name as" compares both of a split card's names (`namesForMatching`, rules 201.2a, 709.4a).
- **A split card's target offer reads both halves for filter-based protection** (2026-11-09, `3af1dff54`): A split card's target offer judges filter-based protection against the half cast (`TargetSource.asCastFace`, rule 709.3).
- **A cast prohibition reads the card, not the face or half being cast** (2026-11-09, `680800b3c`): A cast prohibition reads a bestow cast as the Aura spell (`withBestowed`); split, Adventure and MDFC already worked. Frees Gaddock Teeg.
- **A mana-value cast prohibition reads an X spell before X is chosen** (2026-11-09, `794288148`): A mana-value prohibition reads the X chosen, and an X spell is then offered X by X (rule 202.3e). Frees Sanctum Prelate.
- **Flashback never offers a split card's halves** (2026-11-09, `595f9b15e`): Flashback offers each split half for its own cost (`flashbacksOf(card, face)`, `grantedFlashback.ownManaCost`, rules 702.34a, 709.3).
- **"Each player may" acts on each answer before asking the next** (2026-11-09, `fc065a394`): "Each player may" tokens and counters wait for the last answer, and a replacement's question parks the remaining players (rule 101.4). Open: `modal` effects (Truce, Temporary Truce, Shah of Naar Isle, Indentured Djinn) and `options` still act on each answer.
- **"Each player discards" isn't chosen in secret** (2026-11-09, `2dfc2bc63`, already fixed: a test now pins it): `discard` holds these choices (rule 101.4); a test pins it, Delirium Skeins and Stronghold Rats are in the pool.
- **An optional additional life payment isn't offered on a spell cast by an effect** (2026-11-09, `071f4c8c5`): A Defiler's optional life is paid on a `cast-now` cast (rule 601.2b): it was offered, `carryOutCastNow` dropped the pick.
- **Token events a `may` replacement doesn't reach (Moonlit Meditation)** (2026-11-09, `94b9403db`): Amass, incubate, populate and encore offer a `may` token replacement (rules 614.1a, 701.47b). A token made this way keeps what the effect said of it: tapped, attacking, haste, an end-step sacrifice (`f1e7ba7b5`; Divine Visitation's ruling). Open: myriad, amass with `who`, other direct `createTokens` callers.
- **A keyword's other cost counts the graveyard as the cast starts** (2026-11-09, `280f212d8`): A sacrifice can supply the cards another spliced card's exile needs (rule 601.2h).
- **"Creatures it blocked this turn" has no record** (2026-11-09, `3cb88a3ce`, already fixed: a test now pins it): `blockedThisTurn` covers it (rule 506.4); a test pins it, Defiant Vanguard is in the pool.
- **`player can't gain life`, bound to a named player** (2026-11-09, `fb6f51ad9`): `effect:player-cant-gain-life-bound`: a `gain-life` Prohibition for one player, with the scope `"players-dealt-damage-this-way"` (rule 119.7). Authored Screaming Nemesis, Stigma Lasher, Flames of the Blood Hand.
- **Scavenge reads the card as it last was in the graveyard** (2026-11-09, `503093e30`): `amount:scavenge-power-in-graveyard`, `{ paid: "exiled-self" }` snapshotted before the cost (rule 702.97a). Authored Dodgy Jalopy, Young Deathclaws.
- **A graveyard cost's filter reads the announced X** (2026-11-09, `b4655f712`): `cost:exile-from-graveyard-filter-x`, legality, payment and per-X offers through `filterAtX` (rules 107.3a, 602.2b); activated abilities only. Authored Osgir, the Reconstructor.
- **"If you do" reads an attach to a player** (2026-11-09, `4b40ef285`): `condition:attached-to-player-this-way`, the `permanent-attached-to-player` event (rules 303.4, 701.3b). Authored Lynde, Cheerful Tormentor.
- **Kicker {X} with a minimum** (2026-11-09, `1e71a5dcb`): `keyword:kicker-x-minimum`, `kicker.minX` in the offer and the validator (rule 107.3a). Authored Thieving Skydiver.
- **First-time crewed triggers** (2026-11-09, `39fcf7b4b`): `trigger:becomes-crewed-first-time`: an event row can be `journaled`, `timingCount` has an `event` arm (rule 702.122c). Authored Mighty Servant of Leuk-o, Mindlink Mech.
- **A resolved prevention shield applies its `then`** (2026-11-09, `844425375`): `replacement:active-prevention-then`: a `replacement-effect` shield's `instead.then` reaches `ActiveReplacement.then` (rule 615.5). Authored Ria Ivor, Bane of Bladehold.
- **A token replacement's nested tokens aren't re-replaced** (2026-11-09, `68acb1082`): `replacement:token-event-becomes-with-decision`: the Game.advance loop is gone (rule 614.5). Authored Esix, Fractal Bloom.
- **Counters of several kinds put at once fire a "one or more counters" trigger once per kind** (2026-11-09, `afd52055a`): Counters of several kinds put at once are one event per permanent; "the same number and kind" (`put-counters-of`'s `"trigger-placement"`) reads them all; `add-counter`'s `counterOfTrigger` is gone, 8 pool cards changed. Rule 603.2c.
- **A "one or more cards milled" trigger fires once per player on a simultaneous mill** (2026-11-09, `13f84eb05`): A simultaneous mill fires a `who: "any"` mills trigger once, for the total (`withMillBatch`). Frees `trigger:mills-batched-across-players` (Screeching Scorchbeast).
- **A delayed "whenever" on a batched damage event fires once per source** (2026-11-09, `708a4fa4d`): A delayed `deals-damage-batch` fires once per player, as a printed one does. Frees `effect:delayed-whenever-batched-damage` (Aphelia, Forth Eorlingas!). Detail needs correcting: the graveyard half (`effect:delayed-whenever-per-card-graveyard`, Duskmantle Guildmage) stays open.
- **`for-each-player` with `simultaneous: true` around a `look-and-choose` moves nothing, silently** (2026-11-09, `434a36d87`): `choicesHeld` covers a look-and-choose from a library's top onto the battlefield (Clear the Land); a pool-wide test refuses the `simultaneous` form. Over the Top should be written with `choicesHeld`; not authored.
- **A look-and-choose's `then` loses `"that-player"`** (2026-11-09, `0b3734266`): A look-and-choose's `then` keeps the enclosing `for-each-player`'s player.
- **A shield's `then` runs once per damage event** (2026-11-09, `9acc66a6f`): A prevention shield's "if damage is prevented this way" runs once for a simultaneous event, for the total (rule 615.5).
- **`each-player-may` with `choices` drops the controller's own choice** (2026-11-09, `24f6f068b`, already fixed: a test now pins it): `beginModesChoice` keeps `modesController` when it is the chooser; a test pins it. Truce could move to the `choices` form.
- **A static's own-type condition may read printed types** (2026-11-09, `07d1a6bb4`): A static's condition about its own types reads what its other conditional statics set (Romulan Bird-of-Prey's hexproof). Rules 613.1d, 613.1f.
- **An emblem's static applies only as a creatures-you-control anthem** (2026-11-09, `f18e16ad5`, already fixed: a test now pins it): A Nissa test pins it (rule 114.4).
- **"Add one mana of the chosen color" with no colour chosen adds any colour** (2026-11-09, `bfbea9494`): A mana ability or effect adding the chosen colour with none chosen adds no mana.
- **A mana ability with a `discard` cost never pays it** (2026-11-09, `980ad4663`): A mana ability's discard cost is paid before its mana comes (frees Skirge Familiar). Rules 602.2b, 605.3b.
- **A threshold-gated granted dies trigger doesn't look back** (2026-11-09, `5554f3ec1`): A conditional grant's leaves-the-battlefield trigger looks back for its condition (frees Decaying Soil). Rule 603.10a.
- **An activation count restarts on a control change** (2026-11-09, `d997e2e9b`): An ability's activation count stays with the object through a new timestamp (re-attach, transform); the gap's stated cause was wrong, control change gives no new timestamp. Rules 400.7, 602.5b.
- **A text change misses a token's colours and a resolving spell's colour change** (2026-11-09, `c5364f006`): A token made by changed text is the changed text's colour. Rules 111.3, 612.2. Left open: Swirl the Mists' all-objects text change (keep that line).
- **A permanent spell's changed characteristics don't follow it onto the battlefield** (2026-11-09, `5f91a91f1`): A colour change on a permanent spell follows it onto the battlefield (frees Eight-and-a-Half-Tails). Rule 400.7a.
- **Granted statics and cost changes, untested** (2026-11-09, `f18e16ad5`, already fixed: a test now pins it): Tests pin a cost change, a prohibition and a play permission; Acolyte of Bahamut's need key looks ready to mark built, card not authored.
- **The auto-payer can find no plan for a payable cost** (2026-11-09, `24fbc8b15`): The auto-payer matches a cost's coloured pips to sources before giving up (Fellwar Stone and Silent Clearing pay {W}{R}).
- **The auto-payer can pay away a player's last life** (2026-11-09, `3e5e81fe6`): The auto-payer counts a payment's tolls together against the last life (rule 119.4; a person can still tap by hand).
- **An all-your-life payment is only offered at even life, 2 to 20** (2026-11-09, `c617578ee`): An all-your-life payment is offered past a life-paid commander tax; an odd total can't arise, every amount is 2-life.
- **A tap cost's choices leave out what the mana plan taps** (2026-11-09, `2d3febe33`): A tap cost can pick what the mana plan would have tapped (rule 601.2h).
- **Goad's defender narrowing ignores attack caps** (2026-11-09, `b67dd6457`): A goaded creature a full Crawlspace turns away attacks its goader (rule 508.1d). The global `blockersLeft` first-asked corner is still open.
- **A must-block creature's only companion can't legally join it** (2026-11-09, `a4fcb1f97`): A creature with no one who could block beside it isn't able to block (rules 509.1b, 509.1c).
- **Two different "must be blocked by" filters on one attacker merge into one requirement** (2026-11-09, `53417317c`): Two different must-be-blocked-by filters are two requirements (rule 509.1c).
- **A spell needing two target-keyed reductions at once is refused** (2026-11-09, `83772996b`): A spell needing two target-keyed reductions says how many it takes (rule 601.2f); non-X only.
- **A target cost reduction two slots can earn is offered unrestricted** (2026-11-09, `6abd8e124`): A target reduction two interchangeable slots can earn narrows the first (rule 601.2f).
- **A Commander companion's colour identity wasn't enforced** (903.5c, 903.4; the user's call, 2026-11-01): `companionProblem` holds a companion beside commanders to their colour identity, so `Game` doesn't offer the reveal and the deck builder marks it "companion: not met".
- **A mass destroy checked indestructible one permanent at a time** (701.8 with 608.2; 2026-10-27): `drainPendingDestruction` fixes which of its permanents are indestructible before any leaves, so a Wrath no longer kills the creatures a lord it also kills made indestructible (Sephara, Sky's Blade's flyers, Knight Exemplar's Knights). Knight Exemplar authored (batch 235, `recheck-r1-D.test.ts`).
- **Distributing up to that many counters from a trigger** (601.2d, 603.3d; 2026-10-25): a triggered ability's `divided` takes its total from the value it triggered with (`byTriggerValue`) or its controller's turn stat (`byTurnStat`), `upTo` lets the shares add up to less, and the group is capped at the total; the client's division step reads "Divide up to N" and casts at less. Lathiel, the Bounteous Dawn (#373) authored; Fire Covenant's targets capped at X (the fuzzer found a bot casting X=2 at five).
- **A control effect ending with the default controller gone** (800.4c; 2026-10-25): with no effect left giving control to a player still in the game and the permanent's default controller (who put it onto the battlefield) departed, it's exiled rather than handed to its owner (`recomputeControl`). 800.4g–h stay open.
- **A debug entry's enters trigger waited a priority round** (117.5; 2026-10-25): `debugSpawn`'s `announceEntry` and `debugApplyEffect` put what they triggered on the stack at once when a player holds priority (`debugPlaceTriggers`), as after any action; `debugAnnounceEntry` announces a silently spawned permanent. Real play always placed them at once; the tests that leaned on the delay (Yoshimaru, Clement, Gladehart, Niv-Mizzet, Ghyrson, Omnath) now follow the rules' timing.
- **A source of damage was chosen only among permanents and spells** (609.7a; 2026-10-25): the source of an ability on the stack that has left the battlefield is offered too (a dead creature's dies trigger, read as it last existed), picked in the client by clicking that ability's stack entry; a stack entry's box no longer catches clicks beyond what it draws, so a buried entry's edge can be clicked. Circle of Protection, Reverse Damage, Healing Grace. The waiting effect's object and command-zone objects stay open.
- **Phyrexian mana was paid with life only when mana couldn't pay it** (107.4f; 2026-10-25): the cast and activate actions take `phyrexianLife` (how many Phyrexian pips to pay with 2 life each), the planner pays those first (`ManaPlanningView.phyrexianLife`), offers name their `phyrexianPips`, and the client asks "Phyrexian mana — pay with life?" before the cast goes out. A compleated planeswalker cast that way enters with fewer loyalty counters. The bots still pay mana first.
- **An X total divided among targets** (601.2d; 2026-10-25): a card's `divided.x` divides the X it's cast with, and the client's division step shares out that X. Fire Covenant authored.
- **The least X a top-of-library cast allows was searched only up to the mana a player can make** (2026-10-25): `libraryTopMinX` searches up to `xPaymentCeiling` (mana, plus every permanent and graveyard card that convoke, improvise or delve could spend), and the convoke re-check prices the cost at the X being checked rather than 0 — Chord of Calling off the top under Glarb, paid wholly by convoke.
- **"Each player may" did a draw or a wheel before the next player chose** (101.4; 2026-10-25): an `each-player-may` whose effect asks nothing more (draw, discard a hand, gain or lose life) only asks, then does it for everyone who said yes at once (`applyEachPlayerMayAs`) — Will of the Jeskai's wheel and Kwain, Itinerant Meddler's draw; Snort authored. Black Mage's Rod checked: two Heroes from a doubler get the Equipment on one, as its ruling says.
- **"Whenever a creature you control deals combat damage to that player this turn"** (2026-10-25): `delayed-trigger`'s `whenever` takes `toPlayer`, a target slot fixed as it resolves, so only damage to that player fires it; "if it's your combat phase" is `your-turn` with the combat steps. Great Train Heist authored.
- **A set rule on a graveyard choice** (2026-10-25): `return-from-graveyard`'s `upTo` and `totalManaValueAtMost`, over the zone choice's `total` rule with a new `atMost` — "up to two creature cards with total mana value 4 or less". Lively Dirge authored (`effect:look-and-choose-total-mana-value`).
- **A granted leaves-the-battlefield trigger didn't look back for its grant** (603.10a; 2026-10-25): a conditional static's granted dies/leaves/sacrifice abilities are recorded just before each leave — before anything moved, for a simultaneous one (`Game.grantLookBack`) — so the permanent that met the condition leaving still triggers them. Relic Vial authored (`trigger:conditional-grant-look-back`).
- **A merged permanent's token status was its own object's** (730.2d; 2026-10-25): `isTokenNow` (`state.ts`) reads the topmost component's, and the `token` filter, `tokenOnly` statics, `notLegendaryIfToken`, last-known information and the view go through it; leaving the battlefield still goes by each component's own (730.3).
- **`deals-damage` fired once per recipient** (603.2c; 2026-10-25): with no recipient named ("whenever this deals damage") it fires once per simultaneous damage event, for the total (`withDamageBatch`'s `dealsDamage`); a trigger naming one (`to`, `toFilter`, `exactly`) is still per recipient. Armadillo Cloak, Spirit Link, Vampiric Link, Spirit Loop, Towering-Wave Mystic and Ceremonial Knife authored (`trigger:deals-damage-once-per-event`, `trigger:deals-combat-damage-once-per-event`).
- **A granted ability's dynamic filter was fixed when it was granted** (2026-10-25): `bindDynamicCompares` leaves a granted or emblem ability (`ability`, `triggered`, `activated`) for when it triggers or is activated, so "this creature's power" is the creature that has it — Guardian Scalelord's and Emergent Woodwurm's backup grants were reading the backup creature. Firja's Retribution authored (`effect:grant-activated-dynamic-target-filter").
- **A "prevent that damage and remove a counter" replacement ran once per source** (614.5, 510.2; 2026-10-24): a `perEvent` replacement ("if damage would be dealt to this creature" — Unbreathing Horde, Anti-Venom, Polukranos, Stormwild Capridor, Ugin's Conjurant; not Ironscale Hydra's per-creature wording) owes its follow-up once per combat damage pass, "that many" the total, applied after the pass (`Game.preventedThisEvent`). Oathsworn Knight authored (`replacement:prevent-once-per-damage-event`).
- **A mana ability couldn't read what its cost sacrificed** (605.3b; 2026-10-24): it resolves at once, so it's now handed the sacrificed (and tapped) permanent the way an ability on the stack is. Priest of Yawgmoth authored (`amount:mana-ability-sacrificed-object`) — activated by hand; the auto-payer doesn't reach for it, as with Krark-Clan Stoker.
- **Losing loyalty never emitted `counter-removed`** (306.8, 606.4; 2026-10-24): damage to a planeswalker (as many as it had, at most) and a minus loyalty cost emit it, and simultaneous damage removes them as one event (`withDamageBatch`'s `countersRemoved`). Chandra, Fire Artisan authored (`trigger:loyalty-counters-removed`).
- **A copy's new targets with a skipped "up to" slot couldn't be answered** (707.10c; 2026-10-24, found by the fuzzer): `stackTargetSlots` offers only the filled slots but kept each one's "other than slot n" in the old numbering, so a Twincast copy of Band Together cast with one creature of yours refused every answer; the relations are renumbered (`renumberOtherSlots`).
- **A search of library and graveyard forced a graveyard find** (701.23b; 2026-10-24): only a search of the graveyard alone must find a match there; one that takes in the library may find none (`beginLibrarySearch`). Nissa's Encouragement authored (`effect:search-library-and-graveyard-named-set`).
- **Blight ignores counter prevention** (701.68b; 2026-10-24): a blight cost, blighting kicker, ward—blight or "you may blight" is offered only with a creature a -1/-1 counter can go on (`Game.blightable`, through the `preventsCounters` statics), and a blight paid as a cost chooses among those; Lethal Sting authored.
- **"Until end of turn, whenever …" is a delayed trigger, not a granted one** (603.7c; 2026-10-23):
  the `delayed-trigger` effect's `at: { whenever: TriggerSpec, until?, targets? }`, matched against
  every event and ended by nothing that happens to its source; Dovin, Grand Arbiter's +1 moved onto
  it from `grant-triggered`.
- **An "X targets" cast offer miscounts a spell's other target slots** (601.2b–c, 115.3;
  2026-10-23): `Game.xGroupOffer`'s range counts the group's members alone, from its slot
  (`TargetCountRange.from`, read through `rangeTargetCount` by `minXForTargets`/`maxXForTargets`/
  `fitTargetCount`, the bots and the client's picker), so Spinning Wheel Kick's creature no longer
  reads as one of the X and a random or bot cast isn't refused.
- **Up to 500 tokens of one stack can block** (509.1a; 2026-10-22): a blocking stack wakes up to
  `Game.MAX_BLOCKERS_WOKEN` (500) tokens rather than `MAX_MATERIALIZED`'s 100, so a stack can block an
  attacking one two or more to a token (200 Soldiers on 100 Zombies). Still a bound for a whole stack
  of millions declared at once.
- **Stale records rechecked after tonight's fixes**: `exile-all` gains `exceptSource` and `linked` ("exile … with this", 607.2a) — Worldgorger Dragon; Darksteel Angel on `preventsCounters` (2026-10-20).
- **A `{T}` ability on a token stack taps the whole stack** (latent): the `activate-ability` dispatch splits one token off a stack before an ability that taps its source (2026-10-20).
- **Convoke with a choice of additional costs** (latent): `legalActions`' convoke re-check prices the variant's `costOption` (and `altCost`) instead of none, so such a spell is offered on convoke alone (2026-10-20).
- **"Whenever this Equipment becomes unattached from a permanent"**: the `becomes-unattached` trigger over a new `permanent-unattached` event (re-equip, an unattach effect, 704.5n, what it was on leaving) and the Equipment's own leave while attached (603.10a); Grafted Exoskeleton, Grafted Wargear and Captain's Hook authored. Stitcher's Graft also needs "it doesn't untap" without tapping (2026-10-20).
- **A card's own "if this would be put into a graveyard from anywhere, reveal it and shuffle it into its owner's library instead"** (614): `CardDefinition.shufflesIntoLibraryInstead`, from every zone, ahead of Rest in Peace, a commander still offered the command zone (903.9b); Blightsteel Colossus, Darksteel Colossus, Nexus of Fate, Progenitus and Legacy Weapon authored (2026-10-20).
- **A cast trigger's "that player" read the spell's controller as it resolved** (`trigger-controller`): the caster is recorded as the ability triggers (`LastKnownRefs.triggerSpellController`), so a spell taken from someone else's cards and countered in response still points at its caster — Forced Fruition, Ruric Thar, Spellshock, Magebane Lizard (2026-10-20).
- **Counters put as a cost skip counter prohibitions** (122): a static's `preventsCounters` ("counters can't be put on …", "players can't get counters") stops counters from effects, damage, moves, lore and entering, makes a counter cost unpayable, and reaches player counters and energy; Solemnity and Melira, Sylvok Outcast authored (2026-10-20).
- **Counters put as a cost skip counter replacements** (616.1): `putCostCounters` goes through `counterTotal` (a negative `plus` is "that many minus one", fewest first for -1/-1; `byEffectOnly` keeps Doubling Season off costs); Vizier of Remedies authored — Devoted Druid's untap costs it no counter, a persisting creature returns with none (2026-10-20). The prohibition half (Solemnity) stays open.
- **A source's chosen colour or number isn't read from last-known information** (608.2h): `chosenColorOfSource` / `chosenNumberOfSource` read the departed source's `LastKnownInfo.chosenOnEnter` in the stint the ability refers to (2026-10-20).
- **A spell cast this turn forgets where it was cast from** — already fixed: `castRecordOf` writes the cast's zone into the record's `entry.cast`; pinned by `cast-record-from.test.ts`, and Surge of Brilliance authored (2026-10-20).
- **Suspend's time-counter triggers don't use the stack** (702.62a): the upkeep's "remove a time counter" and "when the last is removed, you may play it" are the owner's triggers on the stack (`suspendTrigger`), however the last counter came off (time travel too), so players can respond to each; `pendingSuspendedCasts` is gone. Cards whose own triggers work while suspended (Deep-Sea Kraken) still wait on `trigger:functions-while-suspended` (2026-10-20).
- **"It gains 'if this would leave, exile it'" is a flag, not an ability** (613.1f): `put-onto-battlefield { exileIfItWouldLeave: "ability" }` grants it on a modifier (`grantsExileIfLeaves`, read in timestamp order by `hasExileIfLeavesAbility`), so a later loss of all abilities strips it; Geth fixed, Llanowar Greenwidow authored (2026-10-20).
- **`cast-now`'s `play` plays a land only from exile**: `whyCannotPlayLandNow` takes the land from wherever the offer found it (exile, a library's top, a hand, a graveyard); Ziatora's Envoy authored (2026-10-20).
- **A reflexive trigger's target filter reads the creating ability's `triggerValue`** (603.12): `bindDynamicCompares` binds a reflexive ability's targets with its own `value`, so `{ triggerValue: true }` there is the reflexive one's (2026-10-20).
- **A multi-target flicker's leaves aren't one batch** (603.2c): `flickerByEffect` exiles inside `withLeaveBatch`, snapshotting every target first, so each leaves trigger reads the board as it stood (Brago, Ghostly Flicker, Eerie Interlude) — ready for Aang's batched leave trigger (2026-10-20).
- **A mass effect's filter can't read a dynamic amount** — logged by mistake: `bindDynamicCompares` already binds every `{ amount }` operand as an effect applies. Pinned by `mass-effect-dynamic-filter.test.ts`; Zar Ojanen, Scion of Efrava authored (2026-10-20).
- **End-step token removal resolves without the stack** (603.7): `sacrificeAtEndStep` / `exileAtEndStep` (and encore) now set up one delayed triggered ability over the tokens made — on the stack at the next end step, respondable, counterable, copyable; the tokens are separate objects so it reaches each (2026-10-20).
- **A `turn-history` condition's `excludeSelf` compares object ids** (400.7): `died`, `exiled` and `sacrificed` entries now carry the stint they left, and `excludeSelf` leaves out only the source's current stint — White Glove Gourmand counts its own death from before it came back (2026-10-20).
- **`look-and-choose` to exile always links the card to its source** (607.2a): `unlinked: true` exiles without the link; Shadow Kin uses it (2026-10-20).
- **"Cast from your graveyard" checks the zone, not whose graveyard** (Patrician Geist, Green Goblin): a cost modification's `castFrom` of a player's own zone now needs the card to be the static's controller's (latent: nothing yet casts a paid spell from an opponent's graveyard) (2026-10-20).
- **A trigger's top-level `trigger-object` condition is always false**: it now works as an intervening-if, asked about the object whose event fired the trigger (`eventTriggerObject`, the same object the resolution-time recheck reads), last-known if it has left (2026-10-20).
- **`{ powerOf: n }` reads a target that just left in its new zone** (608.2h): a `choose-permanents` `then` now reads each chosen permanent as it last existed on the battlefield (its target zone is the battlefield), so "return it, then counters equal to its power" counts its counters (2026-10-20).
- **"Exile … until this leaves the battlefield" returns at once** (610.3): the engine returns the card as a one-shot effect right after the source leaves — no trigger, before state-based actions, though the source lost its abilities (`GameObject.exiledUntil`, `returnUntilLeft`); the 47 cards' return triggers removed. Grasp of Fate, which waited on it, can be authored (2026-10-20).
- **`canDispatch` passes a cast `dispatch` refuses** (601.2f): it now prices a `targetCostReduction` from the cast's targets, and an X offer carries `maxXUnreduced` / `reducingTargets` so a driver's X fits its target (Torch Breath crashed a 4-player fuzz game) (2026-10-20).
- **The monarch's two abilities use the stack** (rule 725.2, 2026-10-19): the end-step draw and
  the combat-damage steal are triggered abilities on a "The Monarch" object (`cards/monarch.ts`,
  `GameState.monarchAbility`, like speed's and rad counters'), controlled by the monarch as they
  trigger, so they can be responded to; they had been folded in without the stack. Step 1 of
  `docs/plans/initiative-dungeons.md`.
- **The live-game rules bugs** (2026-10-16): a loop whose every round asks a choice no longer
  runs the engine into its crash guards — answers inside a chain are part of the loop's cycle;
  the first time it repeats, the players choosing in it must choose differently (rules 732.2c,
  732.3: their "you may" becomes a no, "same for all" answers cleared), and if it goes round
  anyway it's a draw (104.4b). `canDispatch` judges an activated ability's chosen targets as
  `dispatch` does. `sacrifice-all-but` asks each player what to keep, choosing in turn and
  sacrificing together, with `upTo` for Archfiend of Depravity's "up to two" (Planetary
  Annihilation keeps exactly six). Adeline, Resplendent Cathar's Humans enter as one event
  (`for-each-player`'s `simultaneous`).
- **"Its controller may search" is theirs to decline**: Path to Exile, Assassin's Trophy, Erode, Ghost Quarter, Price of Freedom, Boseiju, Volatile Fault, Demolition Field, Sandworm, Sundering Eruption, White Orchid Phantom, every "Partner with" trigger (`partnerWithTrigger` and the nine written inline) and the parser's partner-with template ask that player (`each-player-may` around the search), so a decline neither searches nor shuffles; a v2 bot takes the land (2026-10-16).
- **A Saga's chapter ability remembers which Saga it came from**: `triggerChapters` records the Saga's stint (`lastKnownRefs.source`), so "the exiled card" is found after the Saga leaves in response (rule 607.2a). The Aesir Escape Valhalla authored on it (2026-10-16).
- **A "trigger-object" that blinked is lost** (rule 400.7) — already so (the Hero's Blade clause of `triggerObjectLost`); the backlog line was stale. Atarka, World Render's test pins it (2026-10-16).
- **A delayed trigger made by an ability whose trigger object already left no longer finds it** (rules 400.7, 603.7c): `createDelayedTrigger` carries the stint the creating ability found its trigger object in (`triggerObjectAfterLeaving`, or the battlefield one), not the object's current one — Liesa's return skips a card that left the graveyard and came back before the trigger resolved. Desert Warfare authored on it (2026-10-16).
- **"A permanent entered under your control this turn" reads it as it entered**: each turn-history `entered` entry keeps an `asEntered` snapshot, which `turnHistoryCount` matches — a land earthbent into a creature didn't enter as one (Waterspout Warden). Fixes The Prydwen's Knight and Éowyn, Shieldmaiden; Mechan Shieldmate authored on it (2026-10-16).
- **Amass 0 makes the Army** (rule 701.47a): `Game.amass` returned at 0; it now creates the 0/0 Army when you control none and gives the chosen Army the type, putting no counters (Rhovanion Rampager at 0 power) (2026-10-16).
- **Replacement and prevention effects are ordered for the affected player** (616.1): the best
  order chosen automatically — least damage, most +1/+1 and fewest -1/-1 counters, a gain
  turned to loss first. Replaces "Replacement ordering" and "Damage modifiers apply in a fixed
  order"; never asking is still a backlog item (2026-10-14, dbc5ad27).
- **A loop of mandatory actions where nobody acts is a draw** (104.4b, 732.4); a loop that asks
  a choice each round is still open (2026-10-14, fa43d342).
- **Phasing** (2026-10-12, e6ad2878), **the Ring** (2026-10-09, 7779cae6), **morph, disguise
  and manifest dread** (2026-10-10, 262724bf) — out of "Not modeled".
- **A delayed trigger carries its own last-known information** past the turn (2026-10-09).
- **An attacking token stack isn't capped at 100** (509.1a for attackers): a counted attacking
  stack, `attackingStackPart`, from a bug report of 336 Scute Swarms (2026-10-07).

## Bots

- **Scapeshift with seven lands or fewer** (2026-12-23; `landsFetchedBack` and `spareLands` in `controller.ts`; `bot-refused-cards.test.ts`, probe "Scapeshift with six lands and Rampaging Baloths"; found reading four games of EDHREC's average decks by eye, `docs/bot-misplays.md`): "sacrifice any number of lands" keeps seven, a rule made for God-Eternal Bontu, whose lands are gone. Scapeshift's come straight back from the library, so with seven or fewer every look-ahead gave up none, saw nothing happen, and The Wandering Minstrel's seat held it from turn 22 to the end beside Rampaging Baloths. Lands the spell itself fetches back are all given now, as many as the library has.
- **No pump is bought for an attack that isn't then made** (2026-12-23; `pumpsForNoAttack` and `AskedAttacksController` in `bot/eval-bot.ts`; `bot-pump-timing.test.ts`; the same game): the look-ahead attacks as v1 does, with everything and no thought for the swing back, so The Wandering Minstrel's eight-mana "+X/+X" read as a player killed, 85 points; the real attack step saw 33 power coming back and stayed home, twice in one game. A play that only makes creatures bigger for the turn, made before combat, is now asked of the bot's own attack step first, and gives way to the next best where nothing it helped would attack. Rare: 12 such turns in 573 kept games, most of them Lathliss's before instant pumps by fixed numbers waited for blocks, and none in 68 fresh games of average decks.
- **A kill on the weaker of two opponents waits for an attack at the leader** (2026-12-23; `atTheLeader` and `LEADER_FIRST` in `bot/eval-bot.ts`, `opponentsByScore` in `bot/evaluate.ts`; `bot-leader-first.test.ts`; the user: "are there any more leads to pursue on bot work?"): people won 30 of the 46 games they finished against three bots in December, and with two opponents left, the further ahead one was, the more the bots attacked the other, where people turned on the leader. Played on to the end over the same deals, most of that is no fault: an attack at the one behind is worth as much as staying home, and sent at the leader instead it did worse. The fault is the kill. `alphaStrike` takes any safe one before another attack is looked at, and the evaluation prices it at sixty points or more whatever the leader has; but a player that close to death is no less so next turn. With 20 points between the two, an attack that kills the one behind is now looked for again with only the leader to attack, and goes there if there is a good one, unless the kill wins the game: 10.1 ± 3.7 points of win chance better at 89 such kills of fresh games and 10.9 ± 6.1 at 27 of kept ones (four to six deals each, v2 in every seat); and as it ships, on in every seat and every turn after, over new deals of the 89, the bot that waits wins 58% where the kill won 47% (11.5 ± 4.0), and the leader 25 ± 5 points less often. With less than 20 between them the kill is right (7.8 ± 7.4, 20 kills). It went in at 30, and at 20 the same day by the user's word: from 20 to 30 waiting was 26 ± 9 better at 15 kills, and 98% to 55% over 40 deals of the capture they had judged by hand (WAMFR turn 48), which takes either answer now. Gate 543 of 543.
- **A look-ahead stops inside a step, and a thousand triggers are put in order at once** (2026-12-23; `interruptWith` in `work-meter.ts`, `rollout` in `bot/simulate.ts`, `triggerPlacementOrder` in `trigger-order.ts`; `rollout-interrupt.test.ts`, `trigger-order-model.test.ts`): a bench game with the bots' own Family Matters (Upgraded) in it hung for 25 minutes and wasn't going to end; in a live room the game would have stopped there. At the beginning of combat, with four Nesting Dovehawks and three Exalted Sunborns, a look-ahead's second populate made a thousand Dovehawks, each hearing every one enter, and a look-ahead's deadline was only read between steps. It is read at every event now, and the simulation thrown away there. Most of what such a board took went on the order its triggers are placed in, each compared with every other: 11 of 14 seconds for 17,000 of them. It is worked out by kind of trigger now, and comes out the same to the last one (600 random cases against the old way, since kept games are replayed on it). The board that hung plays its turn in 10.6 s at the live clock. What a person can still do with the two cards is in `docs/bot-gaps.md`, "A thousand tokens that each hear the others enter".
- **The upgraded decks measured again on today's bots** (2026-12-23; `docs/plans/upgraded-decks.md`, run 5): 336 games, 96 a deck. Nothing wins twice an even share any more, Chaos Incarnate and Reign of Dragons are up from about 16% to 30%, and two decks are at or under the 10% where one comes out of the bots' pool: Abzan Armor (9.4% ± 2.9, the user's call) and Jeskai Striker (4.2% ± 1.9, out of it already).
- **A turn's triggers and its attack read as one player's death** (2026-12-22; `bot/finishing.ts`, `finishers` and `finishOn` in `eval-bot.ts`; `bot-finishing.test.ts`; the user: "see if they ever had a chance to stop me", `docs/bot-misplays.md`): each trigger was aimed for itself, at the creature its own damage kills, so The Ur-Dragon beside Terror of the Peaks and Roaming Throne put 38 damage into creatures with two opponents in reach of it (2MH9R-1 turn 23; the user won the next turn). A damage trigger to aim on our own turn is also tried as the start of each opponent's death, the rest of the turn's triggers and the attack at them, against the blocks they would make and on a second deal of our library; it is worth the board it ends on, and once begun it is asked again at each question on the way. Over the 586 kept games such a trigger comes on 213 turns; 16 of them have a kill the usual line misses, and those turns kill 23 players where they killed 18, none of them fewer.
- **Every way to block is added up, and the likeliest tried** (2026-12-22; `bot/block-order.ts`, `declareBlockersSearched` in `eval-bot.ts`; `bot-block-order.test.ts`; the user: "Would precomputing values for anything be worthwhile?"): v2 built its blocks a step at a time from v1's and stopped where no step helped, after nine simulations of two hundred. It couldn't take one creature off a double block, or move one onto an attacker already blocked. Over 454 kept blocks a better one by its own score was there in one of eight, by 5 points or more in one of twenty, and on random boards of plain creatures it now and then lost a game it could have lived through (Typhoid Rats and Serra Angel at 6 life, against Colossal Dreadmaw and two more). Where there are 256 ways or fewer, all are added up by arithmetic (the damage stopped, commander damage, what dies on each side) and the best fifteen simulated after v1's; past that the arithmetic builds whole blocks to climb from. As many simulations as before (8.9 to 9.1), and on those boards 0.03 points short of the best block instead of 0.58. The 51 blocks that change, each played on over reshuffled deals, leave the seat 2.6 ± 2.4 points of win chance better two of its turns on (18 better, 6 worse).
- **Each card of a choice of one is tried** (2026-12-22; `optionsOfOne`, `anyCopyOf` in `eval-bot.ts`; `bot-one-of-many.test.ts`): a question outside a main phase got a dozen playouts whatever it offered, the dearest card first and each copy its own, so Zur the Enchanter's search never came to All That Glitters, the best of 15 to 22 by 5 to 52 points in eight of the kept games' searches. A choice of one gets as many as there are different cards, to 34, and copies of a card one between them. On 656 kept questions of 12 to 32 answers, 38 are answered otherwise, 186 points better by the bot's own score against 2 worse, in 434 ms each where they took 497.
- **One permanent chosen for what follows the choice** (2026-12-22; `HeuristicBotController.choosePermanents`, `aboutToHitUs` in `controller.ts`, `decisions/choose-permanents.ts`; `bot-single-pick.test.ts`): v1 took the first listed, and the search tried a dozen, the least valuable first. For Deflecting Palm's source of damage that was twelve of our own lands with Ghalta attacking (YGDD4-1 turn 53: on Ghalta it wins the game), and for Seize the Spotlight twelve tokens of 37 creatures (8WJ2A-1 turn 45, the same). The source is the one about to hit us; anything else is ranked as a target of what follows; and the search reads the list in from both ends.
- **The kill that leaves one opponent counts for more** (2026-12-22; `LEAVES_ONE` in `bot/evaluate.ts`; `bot-kill-price.test.ts`; `docs/plans/bot-card-census.md`, "A kill, by who is left"): every kill was worth the same, 20 points at full strength. Priced in win chance (`bot:price`, 442 positions), the weakest of three opponents out is worth 3 ± 3 points and the weakest of two 17 ± 9 (an even seat's chance goes from a quarter to a third, then to a half); twelve 2/2s are worth 14 ± 8, and the evaluation gave them 1.7 times as much as that second kill. It counts as two and a half kills now. None of the 292 kept turns with a kill plays otherwise for it: it settles what were ties (Overrun against twelve Cats, 8G96K-3 turn 37).
- **A tutor finds the card for the turn it is cast in** (2026-12-22; `rankFinds` in `bot/find-card.ts`; `bot-tutor.test.ts`): a search's cards were played out dearest first, forty at most, and a library holds about sixty names, so the cheap ones were never reached: over the kept games' 198 searches Sol Ring was there in 66 and found in none. What makes mana goes ahead of the rest now while there is little, worth the turns sooner it casts the best card in hand; the best few finds are scored again at the end of the turn they are cast in, combat and the rest of the hand with them; and that turn has a spell of its own under our Rule of Law. 100 of 209 searches find another card. Each played on over twelve deals, the seat stands 1.7 ± 2.1 points of win chance better after two of its turns and 2.4 ± 2.5 after four: a gain at the edge of the noise. A first version that put everything castable ahead, and counted two turns for each land short, came out level (−0.6 ± 5.0 over 40): it passed up the bomb two turns away.
- **A commander lent for a turn isn't there to stay** (2026-12-22; `goneAtEndStep`, `commanderReadiness`; `bot-gone-at-end-step.test.ts`): what Hellkite Courser brings in goes back to the command zone at the end step, which wasn't among the ways a permanent leaves. The Ur-Dragon counted as a 10/10 on the board and as a commander out, and the Courser was the best card in the deck to find from one land (DLFAG-1 turn 5).
- **A found kill is worth the turn it leaves** (2026-12-22; `withTheRest` in `eval-bot.ts`; `bot-open-kill.test.ts`): the kill looked for first was scored with nothing cast after it, against turns that spend everything. With fifteen mana White Sun's Zenith for twelve was taken over Overrun, which kills a player and leaves ten for a Zenith of seven (8G96K-3 turn 37: 1 deal of 6 won its own way, 6 of 6 with Overrun first). It is the better now of that and the best rest of the turn the planner finds.
- **v1 sends a planeswalker only what it takes** (2026-12-22; `sentAtPermanents`, `fewestFor` in `controller.ts`; `bot-planeswalker-attack.test.ts`): every attacker went at whoever was closest to losing, loyalty read as life, so one planeswalker on 1 took the whole team in every look-ahead and its player took nothing (all of v1's attackers in 112 of the 271 kept attacks with one to go at, more than it took in 31). As few go as take its last counter past the creatures that could block; a battle's defense the same way, and its protector's creatures are the ones that block, not our own.
- **Sixteen fresh games of complex decks read by eye, and what they found fixed** (2026-12-22; `docs/bot-misplays.md`, the first entry; `bot:probe -- read-by-eye`, `ninjutsu`; `bot-windows`, `bot-draws`, `bot-land-pick`, `bot-ward-aim`, `bot-attack-tax`, `bot-open-kill.test.ts` and 23 gate scenarios): four v2 seats on EDHREC's average decks, every turn read with the scores beside it, the fixes of one round in the next. The entries below are what came of it. Judged against the morning's build on other decks, one more fault came from the fixes themselves (Inventors' Fair read as every colour) and the two largest from its worst games: the attack tax and the kill never looked at.
- **The kill is looked for first** (2026-12-22; `bot/open-kill.ts`, `killOpened` and `clearsForAttack` in `eval-bot.ts`; `bot-open-kill.test.ts`): on a crowded board a decision has time for a few of a dozen moves, each a whole rollout. Where our creatures have the power for six tenths of some opponent's life, up to sixteen plays that could open the kill, in a third of the decision's time (an attacker past the blockers, a blocker gone, damage, a pump, haste; first of all removal at what taxes, caps or forbids the attack, whatever held it; an Equipment cast and then equipped), are resolved and read by arithmetic, and one that opens it is played out and stands as the move to beat. A seat with a 50/48 Cloud, Midgar Mercenary cast ten cards and attacked with nothing, Rogue's Passage never scored (745Q7-1 turn 28); it wins there now. `npm run bot:kills` counts the misses: of 292 turns of the kept games on which a search three plays deep finds a kill, 26 missed before the day's work and 15 after, 5 and 2 of the 109 where it wins the game.
- **An attack behind Ghostly Prison is paid for by what it does** (2026-12-22; `withinTheLimits`, `wideLethal` in `controller.ts`, `killWith` in `eval-bot.ts`; `bot-attack-tax.test.ts`): v1's attack, which every look-ahead uses, listed its creatures as they had come and the engine dropped the last until the mana fitted, so the oldest went and the rest stayed home; and v2's kill counted attackers it had no mana for. The mana goes to a kill's attackers first, then to the most damage for each, a token stack as many as it pays for, and the rest at whoever costs nothing; the seats of a cap (Silent Arbiter, Crawlspace) go the same way. v1's own lethal check asks v2's block arithmetic as well (`damageThrough`): double strike, trample and what protection gets past the blockers were left out of it. 454 of the 6,406 attacks in the kept games had someone behind a tax. Over the 72 kept turns with the power for such a player, this and the entry above took 23 kills to 29 and lost none.
- **v1's land pick reads colours as the rest of the bot does** (2026-12-22; `colorsInHand`, `cardManaColors`; `bot-land-pick.test.ts`): Command Tower's "commander-identity" was read as a colour's name, so it made no colour a hand wanted and went down last of every tie, in every deck. Now one reader for all: Command Tower and a fetch by what they give, a land whose search finds an artifact or another player's land (Inventors' Fair, Boseiju, Ghost Quarter, which the opening-hand rule had been keeping hands for) by its own mana alone. A shock land goes down tapped on a turn with nothing to cast, a channel land after its equals, and a land that enters tapped keeps its place against one that only holds up a counterspell.
- **What waits for the end of the turn before ours** (2026-12-22; `flashCreatureWaits`, `bounceWaits`, `compensatesLater`, `castPayoffNow`, `neverOnTheirTurn`; options `flashWaits`, `massBounceWaits`): a creature with flash, and a mass bounce at instant speed (or an attack for a quarter of our life); Beast Within for a later opponent's better permanent. Not at the price of a discard, nor for a card ours to cast this turn or on our own turns alone (Kess, Dissident Mage; Valgavoth, Terror Eater), nor through the attack that copies it (Fire Lord Azula). Held, it isn't searched again at every window (`stillHeld`).
- **Mana in our own upkeep, over more of what doesn't ask for it** (2026-12-22; `bot/asks-answer.ts`, `bot/printed-ability.ts`; `bot-upkeep-mana.test.ts`): a modal ability is read by its printed text wherever it was read by its offer's, an opponent's object holds the mana unless it is aimed at us or takes from us, and so does our own spell and an ability another card grants.
- **A ninja waits for the attack that brings it in** (2026-12-22; `holdsNinjaForCombat`; `bot:probe -- ninjutsu`).
- **A draw costs what an opponent's Sheoldred takes for it** (2026-12-22; `draw-toll.ts`, `drawsTooDear`, `drawsWorthPaying`; `bot-draws.test.ts`): Consecrated Sphinx's "may draw" is declined before it kills, and Well of Lost Dreams' {X} is what the hand can hold and the turn's spells leave, where it was all the mana for a dozen discards. A token copy of a trigger's card is worth the card (Hashaton, Scarab's Fist).
- **A rock that pays for itself goes first in a planned line** (2026-12-22; `rocksFirst` in `eval-bot.ts`), and the turn an answer leaves has its land drops still to come in it (`TurnPlanHooks.land`): Sol Ring was discarded uncast from a hand of twelve, and Breeding Pool not paid for with the sixth land in hand.
- **Buried Alive finds the three biggest creatures** (2026-12-22; `chooseFromZone`; `bot-reanimation.test.ts`): v1's rule for a search into our own graveyard knew one by its offering the whole library, so only Entomb was one; any other took the last cards listed.
- **A counterspell is held up by what can pay for it** (2026-12-22; `playerFeatures`' `answers`): in its colours, an {X} one at two, a second at half the first, and next to nothing on the first turns.
- **A ward is paid for** (2026-12-22; `ward-price.ts`; `bot-ward-aim.test.ts`), a creature we goaded isn't in the swing back while it has someone else to attack, and what a scry leaves on top is read for what a hand keeps, a rock and a tutor with it.
- **People's saved turns against today's bot, 151 judged blind** (2026-12-22; `games:turns` over every kept game, 799 turns, four judges on the 151 that differ and hadn't been read): the bot's the better in 80, the person's in 65, 6 even; of the calls by a wide margin the bot's 18, the person's 2. What the person's better turns had in common is the next four entries; the turns and what is left are in `docs/bot-misplays.md`.
- **An instant wipe kept for the attack to come is a price on its mana, not a ban** (2026-12-22; `answerPrice`, `answerWorth` and `AnsweringController` in `eval-bot.ts`; gate scenario `casts Avacyn over Aetherize's mana at a table of four`): since 2026-12-20 nothing that spent the mana of an instant wipe held for the opponents' attack was scored, nor any plan for the turn. With Aetherize or Cloud's Limit Break in hand, seats passed whole turns on six to nine mana; of eleven such turns the person's was the better in six, the bot's in four. The wipe is now worth what it saves: the likeliest attackers' swing played out with it cast and without, by the chance they attack us at all (one in three at a table of four). Four Craw Wurms make Aetherize worth 15 there and 65 in a duel, so Avacyn is cast over it at the table and Serra Angel still isn't in the duel. Seven of the eleven turns end 12 to 51 points better, the rest the same.
- **An attack the real blocks would stop is tried at the other players** (2026-12-22; `declareAttackersSearched`'s last check; gate scenario `sends the attack at the player who can't block it`): v1's blocks pick the attack, the defenders' own block search checks it, and where that failed only sending less was tried. Y'shtola's 15 power went at a player with nine creatures home and met a chump, beside a player with none untapped; a lifelinker with Buster Sword stayed home. Three of the judged turns end 19 to 86 points better.
- **The mana a play held for after combat needs isn't tapped to attack** (2026-12-22; `keepingHeldMana`; gate scenario `keeps its mana creature home for the wipe it holds until after the attack`): Kindred Judgment waited for the attack of the creatures it would take, Avacyn's Pilgrim attacked for one, and the wipe was a mana short. Abilities in combat had left that mana alone since 2026-10-07; the attack itself didn't.
- **Time given back to the search** (2026-12-22): asking whether a spell's payment would tap a creature worth keeping (`paidAround`, 2026-12-20) played out every target of every spell, with no creature that makes mana on the board too: a ninth of all the thinking over 200 kept turns. Asked now only of creatures that make mana, once a spell. And looking for a win by Tainted Pact or Demonic Consultation (`digForTheWin`) took three quarters of a decision or more each time the hand changed, leaving v1's Fire Covenant for 3 at an 8/8: a quarter at most (`DIG_SHARE`).
- **A killed commander isn't gone** (2026-12-22; `bot/coming-back.ts`, `bot/own-cost.ts`, `bot-coming-back.test.ts`), the last cause open from people's turns: a commander killed, exiled or returned went to the command zone and out of the evaluation, so Fire Covenant paid 12 life three times in one game for a Ghalta, Primal Hunger that came back for next to nothing. `comingBack` counts it with the permanents known to be in its owner's hand, at its cost less what it takes off itself and {2} more for each cast (903.8), within two turns of their mana. Killing one is worth 0.90, 0.78, 0.71 and 0.68 of killing the same creature of the deck (Grizzly Bears, Serra Angel, Craw Wurm, Gigantosaurus). Over the 667 saved turns that can be played on from, this alone changed 43: -0.4 ±1.1 points of win chance after one more round, +1.3 ±1.2 after two.
- **Eight causes traced from fourteen turns a person played better** (2026-12-22; `docs/bot-misplays.md`, the 2026-12-22 entry; the entries below and the end-step order under Engine rules gaps). Four agents each took three or four of them, found the line of code that decided, and tried the change on all 151 judged turns before it was kept. Over the 667 saved turns that can be played on from, these and the commander fix together changed 102: +0.2 ±0.5 points of win chance after one more round and +2.4 ±1.0 after two, 39 of them better and 35 worse.
- **A search is weighed on the same draws as no search** (2026-12-22; `deal-order.ts`, `GameState.dealtBy`; `bot-dealt-shuffle.test.ts`): a bot's look-ahead deals the cards its seat can't see once a turn, so every line is compared on the same draws, but a line that shuffled its library drew others, and their luck decided the comparison. Sword of the Animist's free land was declined twice in one attack, 55 to 45, for a deal with Mantle of the Ancients next (RRFT7-3 turn 32), and in 7 of 24 deals of the test's board. A library shuffled in a look-ahead goes back into the order it was dealt in now: as unknown as any other, with a card we knew was on top lost in it. It covers every fetch land, ramp spell and tutor a bot weighs.
- **The plan draws first, whatever draws** (2026-12-22; `drawStep`, `toADraw` and `drawFirst` in `eval-bot.ts`; `bot-plan-opens.test.ts`): a turn's draw went ahead only when a step's own text drew, and only ahead of everything. A creature killed under Skullclamp is a draw now, it is tried where a line casts the Skullclamp and stops there, and the fewest steps it needs go ahead with it. Locke's three mana had been spent before the clamp's two cards, and then the wipe in hand couldn't be paid for (88ZKL-3 turn 23, 22 points at the standard clock).
- **A move worth only what it opens is planned from** (2026-12-22; `TurnPlanHooks.opens`, `bot/opens.ts`; `bot-plan-opens.test.ts`): Thousand-Year Elixir on a tapped Feldon of the Third Path scores as passing does, so no line began with it. The plan goes on from such a move to what it opened, outside the beam; an untap of what isn't tapped is no longer a candidate. 9VZLY-1 turn 32 is 11 points better, and the bot lives through the next round.
- **The land waits for what a land doubles** (2026-12-22; `beforeTheLand` in `eval-bot.ts`; `bot-plan-opens.test.ts`): the land is played before anything is weighed, so Tifa Lockhart was equipped, or given her Limit Break, after her power had doubled (THSZZ-1 turn 17, B5YUH-3 turn 13, N7NBB-1 turns 5 and 7, 8ZJRX-3 turn 7: 9 to 21 points each). Only with a permanent that doubles something as a land enters: for any other, holding the land was as often worse. And not where the best turn found leaves us dead to the swing back: B5YUH-2 turn 16 bounced a land for a kicked Chocobo Kick there and missed killing the player it was dying to.
- **A hand stuck on two lands knows it** (2026-12-22; `earlyMana` in `bot/features.ts`; `bot-engine-worth.test.ts`): a land that only caught us up with our land drops was worth no more early than late, so an Ornithopter of Paradise was killed ahead of the land Summon: Fenrir finds (56NMD-1 turn 9; B5YUH-2 turn 13).
- **A plan the clock cut to its first moves still counts** (2026-12-22; `planLines`' `single` in `eval-bot.ts`): with a cast payoff out the search reads each move with v1 playing our turn on after it, and a plan with no second move was dropped as saying nothing new. It says what the move comes to without v1's attack: Vindicate on Gwaihir, 14 points better than what was played (68SG2-1 turn 15).
- **Equipment pays on a creature handed round the table** (2026-12-22; `roamHits` in `bot/features.ts`; `bot-engine-worth.test.ts`): Slicer, Hired Muscle hits on every opponent's turn, and Beamtown Beatstick's Treasure for each hit was counted nowhere, so it lay beside him (PGPXN-1 turn 15).
- **A permanent is worth what it can run on** (2026-12-22; `bot/able-now.ts`; `bot-engine-worth.test.ts`): Feldon of the Third Path counted for a token a round with no creature card in the graveyard, Industrial Advancement for its cards with no creature to sacrifice, and a Siege for both its halves (Z79GU-1 turn 12).
- **Bots roll the planar die** (2026-12-22): `EvalBotController.overPlanarFaces` weighs a roll over the die's faces, a blank on four of six; one rollout had shown it a single face, so it rolled only where that was chaos. The planar deck is dealt in an order of its own, so it no longer knows the plane it would walk to.
- **A loop that makes creatures ends once there are plenty** (2026-12-22; `creaturesToSpare` in `bot/activation-cap.ts`, `mayActivate` and `activatedOn` in `eval-bot.ts`, `bot-token-loop.test.ts`), from "A Krenko loop's turn still takes minutes at the live clock": Krenko, untapped by Staff of Domination on Mana Echoes' mana, had 476 Goblins against three players on 40 life and went on doubling them, the search finding each round a little better than stopping, and the turn wasn't over in 24 minutes (`bot:judge`). v2 turns down an ability that makes creatures once all of ours, attacking with every opposing creature stopping one of the biggest, would kill every opponent twice over (four times for an ability not used yet that turn: Marvin, Murderous Mimic has Krenko's too, so a loop's doublings can each be some permanent's first), unless something in play hurts opponents as creatures enter. The same position ends with its 476 Goblins; at two players 111 and 8 s, where it made 3,583 in 45 s and was still going. The gate stays 518/518, and the six saved turns that begin with creatures to spare are all still won.
- **"Whenever a creature you control enters" is worth as many as do** (2026-12-21; `bot/creature-flow.ts`, `bot-creature-flow.test.ts`), the last of the clear misses in people's turns: Ephara, God of the Polis put off a turn beside Norin the Wary, who comes back every turn and draws her a card in each player's upkeep. All 714 such triggers in the pool were priced as firing once a round, which is right on average (1.01 creatures entered over 12,206 rounds of the kept games) and far under for a deck that keeps them coming. The last round says what the next will bring; never under once, or two of the gate's removal spells passed over Welcoming Vampire. Twelve of the 799 saved turns change, seven to what the person did and one away from it, and played on two rounds by the old build and its score (`games:turns -- onward`) they come to 6.8 ± 2.8 points of win chance each, 8 better and 2 worse.
- **A payoff goes down before what sets it off** (2026-12-21; `payoffReading` on, `payoffLed` and `payoffAhead` in `eval-bot.ts`, `payoffFirst` in `controller.ts`; `bot-payoff-first.test.ts`), three of the clear misses in people's turns: Warleader's Call cast behind the two creatures it would have seen enter, Witty Roastmaster behind Cayth, and Warstorm Surge never cast at all. `payoffFirst` took the first payoff listed, and gave up where a question came on the way (Norin the Wary leaves at every spell, and his owner is asked where to); of several it now names the one that sees the most of the others. And naming it wasn't enough: a payoff alone does nothing yet, so no planned line began with it, and on a crowded board the single moves took all the time. The payoff with what it sees is scored at the start now, and again ahead of the best move found. The planner's step for a payoff outside its line, built and judged clean on 2026-12-14 and left off as too rare to measure, is on. The 799 saved turns, played again: 11 differ, 10 better and 1 worse, 19.5 ± 8.9 points each. Reading cast payoffs the same way was tried and taken out: Helga, Skittish Seer went ahead of the Angels she shares her mana with, 24 and 35 points worse.
- **A planned line that wins isn't refused as unsafe** (2026-12-21; `lineSafe`, `bot-winning-line.test.ts`), found on the way: the check for the swing back was asked of a line that finished all three opponents.
- **A land that enters tapped isn't free on a turn with three spells to cast** (2026-12-21; `manaSpendable` in `controller.ts`, `bot-land-mana.test.ts`; from the people's turns below): lands were compared by how many spells follow, counted no further than two, so with cheap spells and mana rocks in hand they tied and the tie went to the tapped one. The most mana the turn could spend, a rock paying some of its own back, breaks it now. Behind six of the thirteen clear calls against the bot. The 799 turns people played differently, played again (`games:turns -- again`): 19 lands change, 11 better, 2 worse, 5.0 ± 2.0 points each, and 730 of the other 732 come out the same.
- **A search for a land always finds one** (2026-12-21; `withALandFound` in `eval-bot.ts`): Evolving Wilds was sacrificed with twelve basics in the library and nothing found, one lucky draw in a rollout scoring above the land (E8TXS-1 turn 32; 1 of 54 fetches in the replayed turns).
- **People's turns of 2026-12-20 and 21, against today's bot** (2026-12-21; `games:turns`, eight games, 59 turns, 42 played differently, three blind judges): the person's better in 20, the bot's in 14, 8 even; 13 clear calls against the bot (`docs/bot-misplays.md`). The script deals a game's turns round the judges now (all three said a later board showed which of the two had been played), gives them double-faced cards, and has `again` and `compare`: the saved turns on a changed build, paired, with no judges.
- **Odd or even, and a land type, named as a permanent enters** (2026-12-21; `parityToName` and `landTypeTheyHave` in `controller.ts`, `bot-first-listed.test.ts`), out of "The as-enters menus a bot still answers with the first option": v2 answered Gollum, Riddle Master, Lavabrink Venturer and Ashling's Prerogative "odd" whatever was on the table, and Traveler's Cloak and Shimmer "Cave". The parity is the one most of the opponents' shown cards are, or our own creatures' where the card favours them; the land type the one the most opponents have, less ours where ours go too.
- **v1 prices "sacrifice a permanent" as one card whatever is sacrificed** (2026-12-21; `effect-worth.ts`, `sacrifice-worth.test.ts`): a sacrifice is the least of what the player has to give now (`sacrificeLoss`: a token 1, anything else a card and its mana value), nothing where they have nothing, and an edict that takes nothing from anyone a waste. Every such choice in the pool was read old against new (101 of them, 37 flip): an edict is worth it with a token to give and not with a lone six-drop, and v1 casts Innocent Blood, Smallpox and Barter in Blood at four players, where rounding had left them a hair under nothing. What the sacrifice buys is read with it: the sacrificed creature's power, toughness or mana value, and which creature that makes the one to give (`sacrificeFor`: Disciple of Freyalise took a Grizzly Bears for two cards beside a Craw Wurm for six), an exploit's own trigger, and a "when you do" only where something legal is there to aim it at. v2 takes an exploit that is cards for a spare body unsearched, as it did one for a tutor (`exploitsForCards`): a 1/1 and two cards score within a tenth of a point, and Vulturous Aven's were turned down where Fell Stinger's were taken. `bot:judge` on six games of decks that sacrifice, before the exploit rule: one of 315 answers differs, better by 33.8, and no main-phase move.
- **A land returned to hand is priced as a card** (2026-12-21; `landsReturned`, `bot/lands-back.ts`; probe "three lands are not returned to hand to bounce one attacker for a turn", required now), the other half of the bounce below: three lands back in hand read as three cards, though one is played a turn, so Kilo's seat paid Soratami Mirror-Mage's cost down to no lands. Each land a line returns, behind the first in hand, is worth a point less. It was first a weight on every land in hand (`spareLands`, off since 2026-12-14): at -1 that judged clean over 21 games (three decisions differ, one better by 11.4, two even) but took a point off each land drawn too, and four gate boards caught it: draws turned down, a free Ancestral Vision among them. As shipped, `bot:judge` on sixteen games, twelve of them of decks that return their own lands: none of 51 removals differs, and one main-phase move, even (a tapped dual over Rakdos Carnarium with lands to spare).
- **A copy of a copy spell isn't aimed back at it for ever** (2026-12-21; `onlyCopies` in `target-polarity.ts`, `bot-copier-loop.test.ts`), found by a judge's game that never ended (`random:129-132`, seed 1, turn 39, read from the running process): Flare of Duplication with storm, each copy aimed at the Flare it came from, 1,250 times over. v1 ranked its own copier above the spell underneath, so every rollout went round as well. v1 now aims past spells that only copy, and with nothing under them leaves the copy as it is; v2 may go round eight times a turn for what each copy sets off (`notItselfForever`, which knew only the battlefield). Played on from the stuck position, the stack clears in 1.4 seconds.
- **A bounced permanent isn't gone** (2026-12-21; `bot/coming-back.ts`, `bot-coming-back.test.ts`), one half of "A land returned to hand is priced as a card": a line is scored before the owner's next turn, so returning a permanent to hand read as 70 to 90% of killing it (Gigantosaurus 16.9 against 18.8, and a Mulldrifter that draws two more as it comes back 7.2 against 9.2). `comingBack` gives an opponent about half of it back for the permanents everyone knows are in their hand (`publiclyKnown`), more for one that enters with an effect or makes mana, a quarter past what two of their turns' mana can cast again, so an overloaded Cyclonic Rift is still most of a wipe. Now 8.9 and 2.5. Man-o'-War returns a Hill Giant over a Mulldrifter, and Air Elemental is cast over a Man-o'-War with only the Mulldrifter to return. Rarely decisive in play: `bot:judge` on six games of bouncing decks found no main-phase move and none of 461 targets or modes that differ, and one removal of 27, even.
- **Our own triggers that seldom fire** (2026-12-21; `bot-draw-engine-rates.test.ts`): every trigger of ours was rated at once a round. Each trigger was counted over the rounds its own permanent was out, in the 520 kept games: most kinds are near one (a creature of ours dying 0.9, combat damage 0.75, attacking 0.6), so those stand, but "becomes the target" fires 0.1 times a round, a block 0.2, being blocked 0.1, untapping 0.2, our second spell a turn 0.27 and the death of the equipped creature 0.25. `OWN_SHARE` and `OWN_NTH` hold them, a little above the count since a deck is built for its cards. Smuggler's Copter ("attacks or blocks") had read as two cards a round, a trigger each. **What happens once is no engine**: a door unlocked, a class level reached, a card turned face up. Midnight Clock's seven cards are spread over the rounds its twelve counters take, one card a round as counted (`COUNTED_DOWN`), where it read as three. Read as nothing at first, it cost a game: an opponent's Clock was no longer worth an Abrade, and the line without it was 25 points of win chance worse over eight deals. As shipped, `bot:judge --kind priority` on six games of decks holding such cards: 2 decisions differ, one better by 38.5, one worse by 2.4. The judge writes a disagreement's position with `--save DIR` now, which is how that turn was asked again.
- **What opponents seldom do** (2026-12-21; `bot-draw-engine-rates.test.ts`): a trigger on something an opponent does was rated at once a round from each of them, whatever it was, so Archivist of Oghma ("whenever an opponent searches their library") read as three cards a round, the cap, level with Consecrated Sphinx. Counted over 520 kept games (15,788 turns), a player a round casts 1.2 spells, loses life 1.1 times, searches a library 0.15 times, puts an ability on the stack 0.32, attacks 0.35, loses 0.25 creatures and sacrifices 0.25 permanents. `OPPONENT_SHARE` holds those, read by the draw, token, resource and drain rates and `punishRate`; what we make them do (discard, a creature tapped or dealt damage) is a third each, once a round in all. Beast Whisperer is now cast before Runic Armasaur, and Welcoming Vampire before the Archivist. `bot:judge --kind priority` on six games of decks holding such cards: 9 decisions differ, 4 for the new bot, 3 against, +5 points, so level there; one seat was out of the game only under the old answer (Waste Not over its commander). Two of the three against leave Hylda of the Icy Crown alive, now one trigger a round where she was three.
- **A planeswalker is valued without the loyalty ability it would use the turn it lands**: no longer so (re-probed 2026-12-21). Twelve walkers each beside a creature of like cost, in both hand orders, on an empty table and facing two bears: eleven are cast first every time, Saheeli over Chief of the Foundry (the play this was filed for) among them. The twelfth is Liliana of the Veil, behind Phyrexian Rager with both players' hands otherwise empty.
- **What the score couldn't see** (2026-12-21; `bot-running-out.test.ts`): one thing at a time was changed on a fixed board and the evaluation read before and after, and these moved it by nothing. **A permanent that leaves by itself** (`bot/running-out.ts`; 236 Sagas, 40-odd with vanishing or fading) was worth the same on its last turn as on its first, so an opponent's Saga one chapter from done was as good a target as a fresh one. It counts now by the turns it has left (`lastingShare`: a third with none past this one, a half with one), and one that will be gone by its controller's next combat is no threat and no part of the swing back. Not a Saga whose last chapter turns it into something (Fable of the Mirror-Breaker), nor a land. **Rad counters** count three quarters of a life each, which is what they take. **Experience, the Ring's temptations, speed and the city's blessing** count in `counters` (`playerProgress`); "the Ring tempts you" had read as no effect. `bot:judge --kind priority` on six games of Saga, rad and Ring decks: 22 decisions differ, 11 for the new bot, 5 against, +134 points; one seat, on 1 life against three, was out of the game only under the new answer (Living Death over Hostage Taker).
- **A creature that stays tapped** (2026-12-21, some 220 cards: stun counters, "doesn't untap during its controller's next untap step", exert, Claustrophobia; `bot-held-tapped.test.ts`): a rollout ends before that untap step, and the reads of the turn after took being tapped as over by then. A Craw Wurm under three stun counters scored as one that had attacked, one under Claustrophobia counted in the swing back, so blockers stayed home for it, and Frost Breath stayed in hand on a board where it now goes on the two biggest. `untapsMissed` (`bot/held-tapped.ts`) counts the untap steps a permanent misses: such a creature isn't in the swing back, and its power, its threat and a land's or rock's mana count for a third less for one step, more for each after, nothing for good. An exert costs its own controller the same. A skipped untap step (Yosei) and a skipped combat (Stonehorn Dignitary, False Peace) are read too. `bot:judge --kind priority` on six games with a deck of such cards in each: 4 disagreements, 2 for the new bot, 1 against, +50 points, and a seat kept alive by a Frost Breath; `--kind attacks` on six more: 9, 4 for and 3 against, +117 points. Both before the skipped steps were read, which have the tests alone.
- **A permanent that takes our last life at our upkeep** (2026-12-21, from probing The One Ring; `bot-next-upkeep.test.ts`): a rollout ends before our next upkeep, so on 5 life v2 tapped The One Ring for its fifth burden counter, and on 1 life it cast Phyrexian Arena and Bitterblossom. The upkeep is now played out (`losesByNextUpkeep`) where our own permanents are sure to take all the life we have left (`lifeOwedAtUpkeep`: numbers and counters on the source, not a coin flip or a card unseen). A seat that will have lost by its next draw step still has its board scored, below every seat that lives (`DOOMED`), so where every line loses it goes on drawing for a way out; every such line used to tie, and the bot passed.
- **Draw engines read at what they draw** (2026-12-21, from the Zedruu lead in `docs/bot-gaps.md`; `bot-draw-engine-rates.test.ts`): a permanent whose draw is a count was one card a round whatever it counted, so The One Ring with four burden counters was worth no more to its owner, or to an opponent's removal, than one just cast. `drawRateOf` (`bot/features.ts`) reads a count the board answers from one round to the next: counters on the source, with those the ability adds first (The One Ring, Insight Engine, The Magic Mirror), or the permanents a plain filter finds (the Shrines, Graveborn Muse, what Zedruu the Greathearted has given away). At most three cards a round as before, and half a card while there is nothing to count. Another ability's count stays one: what it costs is most of what it is worth (Slate of Ancestry). `bot:judge --kind priority` on six games of the decks that hold them, with the numbers below in the same build: 4 disagreements, 2 for the new bot, none against, +29 points.
- **Damage divided among the creatures it kills together** (2026-12-21, the user's lead of 2026-10-18, "three tokens of one stack as three targets"; `bot-divisions.test.ts`): a divided amount's candidates were the best one, two, three of the ranked targets, so with a big creature out Inferno Titan never went 1 + 1 + 1 at three 1/1s. `killsForDivision` (`bot/divisions.ts`) finds the opponents' permanents the amount kills that are worth the most together, a token stack as many targets as it has tokens, and v2 tries that set first. v1, and so a rollout's seats, names it for a trigger where the even split kills each. Not for an X with a target count of its own, nor life paid (`lifeX` has its own set).
- **A basic land type named for the deck, and Archon of Valor's Reach** (2026-12-21, every short as-enters menu asked on a board of its own; `bot-chosen-word.test.ts`): Multiversal Passage, Thran Portal and Realmwright were Plains in every deck, the first type listed. Now they are the type that makes the colour the deck wants (`colorToName`), and v2 keeps that answer (`namesBasicLandType`): its rollouts never cast the spell the 2 life is paid for, so any type nobody pays for read as 2 life better. Archon of Valor's Reach stops the type its opponents have shown the most, less its own deck's (`worthStopping`), where v2 searched it and otherwise named artifact.
- **A number for the cards that still named 0** (2026-12-21, what the number fix below left; `bot-numbers.test.ts`): Sanctum Prelate names the mana value that stops the most of the opponents' noncreature spells, by what they have shown, less its own deck's; Squall, Gunblade Duelist the power or toughness most of its own creatures have (`numberToKeep`; v2 keeps both). Incinerator of the Guilty collects the evidence that kills the creatures of the player it hit and no more, and counters put on what is ours are as many as allowed (Esper Terra's three lore counters, Clockwork Avian).
- **A permanent several players choose for one fate, answered by what the others will pick** (2026-12-20, the backlog's "answered by v1 with the first one listed"; `bot-vote-permanent.test.ts`): with only its own permanents to choose from, v1 took the first one listed. Now an edict for each voter (Riches' "each opponent chooses a creature they control", Sothera's exile; `votesOwnOnly` reads the vote's "they control") gives up the least valuable, and a choice another player makes among the same creatures (Malik's "you and target opponent each secretly choose a creature that player controls", both sacrificed) names the most valuable, the one Malik's controller will take, so one creature goes instead of two. Agitator Ant's optional counters are still declined (BACKLOG).
- **A colour named against the opponents where the permanent reads it so** (2026-12-20; `bot-chosen-word.test.ts`): a colour chosen as a permanent of ours enters was the deck's own unless the permanent gave protection from it, so Iona, Shield of Emeria stopped the bot's own spells' colour, which her text never touches, and Teferi's Moat kept out only the bot's own creatures, which never attack it. Now any permanent whose abilities read the chosen colour other than as a spell its controller casts (`chosenColorAgainstThem`: Iona, Teferi's Moat, Story Circle, Pentarch Paladin, Curse of Wizardry, Psychic Allergy) names the colour the opponents' permanents have most; one that makes mana of it (Paradise Plume, Heraldic Banner) or rewards our own casts of it (Diamond Knight) still names the deck's.
- **A number chosen by what it does** (2026-12-20, found beside the creature-type choice below; `bot:probe -- numbers`): v1's `chooseNumber` (`controller.ts`, and so every rollout's seat) took the least allowed for every number. Life paid as a permanent of its own enters is now a third of its life above the opponents' creatures' power, or above 8 (`lifeToSpend`: 10 of 40 against empty boards), and v2 keeps that answer, Phyrexian Processor's tokens coming after every rollout; a sweep of the permanents with the number's mana value names the value that takes the most of the opponents' and the least of its own (`numberSweepingMost`, through `sweptAway`, which reads a filter's X as the one named); cards drawn for the number are what the hand has room for before cleanup, the library permitting, the life for them within `lifeToSpend` (Diminishing Returns, Necrodominance). Diminishing Returns, Void and Minion of the Wastes had never been cast, and Phyrexian Processor was paid nothing (`bot-numbers.test.ts`). Diminishing Returns at four players with empty opposing hands is still held: it deals the opponents twenty-one cards.
- **A creature type named for what the card does with it** (2026-12-20, the lead "A creature type named for a wipe that spares it counts the opponents' creatures too" in `docs/backlog-notes.md`, then the rest of the card pool's type choices; `bot:probe -- chosen-type`): v1's `chooseCreatureType` (`controller.ts`, and so every rollout's seat) names the type for a sweep that reads it as a spell resolves by what the sweep takes (`typeSweepingMost`): the opponents' type for a sweep of every creature of the type (Extinction, Witch's Vengeance, Outbreak, Tsabo's Decree at the targeted player's), its own for a sweep of every creature not of it (Kindred Dominance, Crippling Fear), and the wipe hold reads the same type. It named the type most of its own creatures are for all of them, so v2's rollouts read Extinction as a wipe of its own board and never cast it (-18.8 against 6.7 for passing, three Hill Giants beside Bob's five Bears). As a permanent of its own enters (`typeForEntering`) the type is read from the permanent's statics (`staticLeans`, factored out of `auraPolarity`): Plague Engineer, Engineered Plague and An-Zerrin Ruins name the opponents' type; an anthem or a keyword (Shared Triumph, Cover of Darkness) and a card that reads its spells (Door of Destinies) the type most of its own cards are, no longer counting the opponents' creatures with them. Shared Triumph had named an opponent's five Bears beside three Giants of its own, and Plague Engineer would name the bot's own Elves wherever they were the commonest type (`bot-chosen-type.test.ts`). Circle of Solace's prevention, an activated ability, still names its own.
- **First-listed answers left: Pirated Copy's creature** (2026-12-20, checked, not a fault): the board in the 2026-12-17 note, Masked Vandal copied with Kodama of the West Tree out, was a legend of the bot's own, which the legend rule would make it choose between (rule 704.5j); both bots copy an opponent's Kodama over the Vandal (`bot-first-listed.test.ts`).
- **Abundance's draw taken plain** (2026-12-20, the last of "First-listed answers left" but Pirated Copy's; `docs/bot-misplays.md`, 2026-12-17): v1's `chooseModes` takes an optional draw replacement of ours over "Draw a card" when it still puts a card of our choosing in hand (`drawReplacedForChoice`: Abundance, Archmage Ascension), and names Abundance's kind, land or nonland, by the cards of each kind left in the library, how much the hand wants them on average (`wantedInHand`). Every mode was blank, so the plain draw, listed first, was taken, and then "Land" with eight out. A replacement that skips the draw (Obstinate Familiar) is left as it was (`bot-abundance.test.ts`).
- **A board wipe is cast as soon as it scores ahead** (2026-12-20; the user: "people usually use wipes when they are very behind on board or need a clear board to start their win", then "Keep working on open bot items/leads"; `bot:probe -- wipe-timing`): `holdsWipeForMore` (`controller.ts`, both bots) keeps a wipe that takes every player's creatures by its wording, in our own main phase, while the opponents' creatures it takes have less power than a quarter of our life against one opponent (half at a table of four) and it takes at least as much of our own board as it spares; a wipe that makes or returns creatures (Martial Coup, Living Death) is left to the search, and a type spared by choice is read as the type the bot will name (`namingOurType`). v2 still casts one that ends the game as it resolves, or that clears the way to a kill this turn (`wipeClearsTheWay`, kept only if the kill comes). Zur's Toxic Deluge at 38 life under little pressure had won 3 of 8 deals played to the end, where keeping it won 8. Three of the probe file's boards pass that failed; `bot:judge --deals 8 --about wipes` against the build before: 7 disagreements in 30 games, no difference to call (−0.10 ± 0.40 games at the end; `docs/backlog-notes.md`, "The wipe hold judged over many deals to the end").
- **An instant wipe is never held for the attack it answers** (2026-12-20, the same probe file): `answersTheirAttack` (`controller.ts`) reads an instant or flash wipe against the creatures that will attack (`sweptAway`'s `asIfAttacking`), and v2's `keepAnswerMana` keeps its mana as an instant held back (`instantHeld`) when they have the power of the same danger: Settle the Wreckage is cast in Bob's attack at four Craw Wurms, where Serra Angel was cast over it. Its own cast in our turn waits for theirs as an instant's removal does: an overloaded Cyclonic Rift had sent the four Wurms back for Bob to cast again (two gate scenarios). `bot:judge --deals 6 --holding` the instant wipes, against the build before: 6 disagreements in the 8 games that finished, none called (+0.33 ± 0.52 games at the end).
- **Wipes the wipe rules don't read as wipes** (2026-12-20; the user: "Fix it, then look into other obvious tags that the bots might be missing"; `bot:tags -- --check sweeper`): `sweepsOf` reads -X/-X and -1/-1 counters to all, each player sacrificing all or two or more, and a creature type chosen first, a condition and a resolving mode around a wipe; `wipeEffectsOf` reads an overloaded cast's text and a modal cast's modes for the wipe rules; `sweepWorth` prices -N/-N and sacrifice-all; -N/-N until end of turn is no pump to `onlyUntilEndOfTurn`. Tagged sweepers read 322 of 561 to 484. With it, the other readers' plain misses: `isRemoval` takes "target permanent" of no type, a tuck and a big -N/-N (58% to 71%), `answersAPermanent` a modal spell's modes and no longer "nonartifact", `isAnswer` and `entersToCounter` a spell bounced or exiled off the stack (75% to 79%), `tokenRate` token copies of creatures (78% to 82%). Probes `wipe-shapes`.
- **A player's deck in the Bracket 2 pool: The Avengers Initiative** (2026-12-20; the user: "test if the nick fury deck that I was playing last night holds up in bracket 2. I'd like for it to be in the bot pool if it does"): the site owner's Nick Fury, Agent of S.H.I.E.L.D. list, one list in all five of the night's kept games, no Game Changer, tutor, extra turn or land destruction in it. `bot:decks --pool precon --with <the deck file> --rounds 10 --budget work`, v2 in every seat, 160 games: 11 wins in 40 (27.5%, even 25%, CI 16-43), seventh of sixteen, average finish 2.38 (Tramplesaurus Rex 47.5%, Jeskai Striker 10%). In as `BRACKET2_PLAYER_DECKS` (`sample-decks.ts`): "Nick Fury by Shaggy5405", credited as Ureni is and played as listed; dealt to a Bracket 2 bot beside the precons (`botDecksOf("precon")`, the tools' `--pool precon`), named for its builder at the table, credited on the About page, and no starter deck a player is offered.
- **A board dead by a point or two still keeps its blockers home** (2026-12-20; the user: "fix those two recorded issues"; a random-deck hunt, pod `random:333`-`336` turn 50): read dead to the swing back whatever stays home, the tap guard stood down, and a seat on 9 paid for a second equip and a ramp spell with its two small creatures. `nearlyDeadGuard` in `eval-bot.ts` now also holds what is home where the plain count has us dead by no more than `NEARLY_DEAD` (three points, or a quarter of our life): nothing may add to what gets through; past that band nothing is guarded, as before. Gate scenario `keeps its mana creature home when the board has it dead by a point` (fails without it). On the hunt's turn the Hydro-Channeler stays untapped; that creature was under Parasitic Impetus and had to attack anyway, which the loss screen's "with them untapped it lives" did not know, so the built board is the evidence, not that game. Judged with the next entry.
- **Power a creature's own attack trigger gives it is in the attack arithmetic** (2026-12-20; the same ask; a person's turn in the kept game GEEU4-1, turn 31): Jumbo Cactuar (1/7, +9999/+0 whenever it attacks) was one power to every count. `CombatCreature.attackBonus` (`combat-math.ts`: fixed "+N/+0" on `{ on: "attacks", who: "self" }`, none once the creature is attacking, its trigger having resolved) and `asAttacker`: `damageThrough` reads its attackers with it, so the swing back and the block counts see an opponent's, and v2's attack search reads our own. `test/bot-attack-bonus.test.ts`. The kept turn itself was not a misplay: Rogue's Passage on the 7/7 killed the same player and kept the Cactuar home, which the bot's safety check asked for. `bot:judge` against main, both changes: `--kind priority`, 15 games (two general tables and three kept ones), one decision differs, even; `--kind attacks`, 6 games and 94 decisions, and `--kind blocks`, 33 decisions: none differs.
- **An Equipment isn't moved off an attacker onto a smaller creature** (2026-12-20; people's turns of 2026-12-11 to 13 played again by today's bot, `games:turns`: 62 turns that differ, three agents, the bot's the better in 28, the person's in 18, 16 even): Sword of the Animist went from a 26/9 Tifa Lockhart to Birds of Paradise before the attack, half a point over passing in a rollout whose attack is v1's, and the Sword's land, which doubles Tifa again, went with it (63DN3-4 turn 16, 106 points by the bot's own evaluation of the two turns). `movesEquipmentDown` in `controller.ts`, asked in v2's `listCandidates` beside `equipsWhereItIs`: on our turn before attackers an equip is no candidate where the wearer can attack and the new creature is worth less (`targetValue`). `test/bot-equipment-stays.test.ts`; on the kept turn the Sword stays and Tifa attacks. **Narrowed the same night** to an Equipment that is there for the attack (it gives power, or triggers as its creature attacks): as first written it held Lightning Greaves from Syr Konrad, the Grim, 61.7 points worse in the night's second cumulative judge.
- **A blight's counters go on the cheapest creature, unsearched** (2026-12-20; people's turns of 2026-12-14 to 17 played again by today's bot, `games:turns`: 194 turns that differ, judged blind by six agents, the bot's the better in 77, the person's in 74, 43 even): Soul Immolation for eleven, "blight X" as its cost, went on It That Betrays (11/11) over Syr Ginger (4/2), and the Cursed Mirror that copied the 11/11 and won was never cast (NHUCG-1 turn 37, the largest of three such calls). v1 has put a blight where it costs least since 2026-12-17; v2 searched the answers over it and took the bigger creature for 9 points of what its rollout's attack happened to leave, both lines ending two opponents. The choice is v1's now (`searchAnswers`' early return in `eval-bot.ts`); `test/bot-blight-cost.test.ts` (fails without it: the answer is searched). On the kept turn the counters go on Syr Ginger.
- **A kill that takes two removal spells is found again** (2026-12-20; `bot:probe -- clear-the-way`, three boards failing since the removal holds of 2026-12-19, all 138 passing the commit before): an instant's removal at a creature that is no engine waits unless it clears the way to a kill (`clearsTheWayToKill`), and is then kept only if the player dies; one Murder at one of two Serra Angels leaves a blocker, so each was dropped, and no turn plan could begin with or contain such a move. A plan may now (`killOrNothing` in `eval-bot.ts`): the moves kept only for a kill are first moves and moves of a line, and a line with one in it is kept only if it ends that player. And casts of one card name at permanents that are alike are one move to a plan (`oneOfEachCast`), which has 48 simulations: three Murders at three Angels were nine first moves, and the line casting all three was not reached. Gate scenario `kills both blockers with its two Murders, then attacks for the kill`; the probes' two boards pass, and the third (Heat Ray's X) now aims at an engine, an instant at Seedborn Muse being held by design. **Corrected the same night**: the kill-or-nothing casts are `planTurn`'s `extras`, resolved after the scored first moves and outside the beam, where they had been mixed in with them; unscored first moves made the plan resolve and pass out every first move again, the count ran out before the best one's line, and a Jace seat cast Serra's Emissary where Archfiend of Despair's line was 113 (out of the game two rounds on, the same judge: the eight kept tables, 16 games, 24 decisions differ, 10 better, 7 worse, 7 even before these two corrections).
- **A fetch that finds a tapped land goes down on a turn with nothing to cast** (2026-12-20; a person's first turn in the kept games E95ZQ and QJX3V, `games:turns`): Port Town, Plains and Terramorphic Expanse in hand, nothing castable off one land; the person played and cracked the Expanse, the bot played Port Town and spent its untapped entry. `bestLand` (`controller.ts`) put a land that enters tapped first on such a turn and read the Expanse, which doesn't itself, as level with the rest: a fetch the bot would crack at once is now tapped where what it finds enters tapped (`fetchesTapped`). And v2's land search kept v1's pick only on an exact tie: a fetch cracked in its rollout moves a card from library to graveyard at one weight, a few parts in 10^15 off, and Port Town won on that; lands now differ by more than `TIE`. Gate scenario `plays Terramorphic Expanse on a turn with nothing to cast, not the Port Town that enters untapped`. **Narrowed the same night** to a turn the land casts nothing on (`reach.castable === 0`): as first written it held wherever two lands cast as many spells, and on seventeen lands with Atarka and Spit Flame in hand Evolving Wilds went down over Bountiful Landscape, a mana short of the kill the Landscape's line made (the cumulative judge of the night against the day before's main, the eight kept tables, 16 games: 19 decisions differ, 9 better, 6 worse, 4 even, and that one game).
- **A spell paid around the creature its payment would tap** (2026-12-20; from people's turns in the kept games since 2026-12-18 played again by today's bot, `games:turns`: 96 turns that differ, judged blind by four agents, the bot's the better in 45, the person's in 27, 24 even): a Helga, Skittish Seer seat cast Sunblast Angel ("destroy all tapped creatures") with six lands out, the payer tapped Helga for it (her mana pays only for big creature spells, and mana only some spells may spend is spent first), and the Angel destroyed her: three of the clear calls against the bot (Y9BDV turn 24, E2PWR turn 21, 2Z8A7 turn 27). No candidate paid any other way. The engine: a cast or an activation may carry `keepUntapped`, permanents the payment leaves alone where it can (one action's `protectFromAutoPay`: a payment without them first, then the usual one; `test/spare-pool.test.ts`). The bots: `paidAround` in `eval-bot.ts` lists, after a cast or activation whose payment would tap a creature of ours with 2 power or 3 toughness, the same move marked to keep it untapped where another payment does, and the search weighs the two (the usual payment keeps every tie). Gate scenario `pays for Sunblast Angel with its lands, not with the Helga the Angel would then destroy` (fails without it); on both kept turns asked again Helga lives. `bot:judge --kind priority` against main, 12 games (the kept Helga table, a strong table, the fight decks): 9 decisions differ, 5 better, 2 even, 2 worse (15.1 and 3.6), net +109.2 points, and one where main's answer is out of the game two rounds on. Read and left from the same batch: Kindred Judgment cast on a winning board (a line the search scores under the person's own), Helga not cast before Overlord of the Floodpits where the seventh mana is Staff of Compleation's (a line the plan doesn't reach), a land played before Tatyova, and a fetch land not taken on the first turn.
- **A counterspell's reserve goes by who it can answer** (2026-12-20; the lead "two turns passed to hold a narrow counterspell", a random pod of 2026-12-11): a Sauron seat passed its third turn, a creature castable, with Neutralizing Blast ("counter target multicolored spell") in hand against commanders that were red, blue and green; on today's build the cast was still 3.4 short of passing, all of it `answers` (4.25 for a counterspell that could counter nothing those decks hold). `answerReach` in `bot/features.ts`: a held answer counts for the share of living opponents who could cast a spell its target allows, read off their commanders' colour identity (public): a multicolored-only counter reaches nobody on one colour, "counter target blue spell" nobody without blue; 1 for an answer that names no such thing or a table without commanders. Gate scenario `casts its two-drop rather than hold a multicolored-only counter against three one-colour decks`; `test/bot-answer-reach.test.ts` (a real Counterspell is still held on the same board).
- **A fight or a bite is held for a creature worth the card** (2026-12-20; what the removal review of 2026-12-19 left unread): Bite Down went at a Fyndhorn Elves and Kapow! at a token in the census, a `fight` being no slot of decisive weight and no damage `effectSlotDamage` can tell, so the removal floor and an instant's wait never saw one. `removalAims` in `controller.ts` now reads a fight between two of the spell's own slots as burn for the hitter's power (`fightsIn`: with the +1/+1 counters the spell puts on it first), so it is held from a creature under the floor, an instant waits for its moment, and where it doesn't kill the search decides. Gate scenarios `holds Bite Down from a Fyndhorn Elves` (fails without the reading) and `bites a Consecrated Sphinx with Craw Wurm`. `bot:judge` against main on the three bot decks that play fights (Fynn, Esika, Call for Backup): `--kind removal`, 7 games and 32 removal decisions, and `--kind priority`, 6 games: nothing differs, so this is the floor made whole, not a change anyone will see often.
- **A move paid from the lands, for the move the floating mana then pays** (2026-12-20; the user: "fix the two Nick Fury leads and judge them", from the kept game `ZYHGD`): with Karolina Dean, Runaway's {W}{U}{B}{R}{G} floating, a seat cast Nick Fury from the command zone for {4}{W}, the payer spent the five floating mana on him (it spends floating mana first on anything), and his {U}{B}{R}{G} power-up was left to lands with one source of black and green between them. Still so on the kept position after its Terminate (Nick at -88.34, the equip next). The engine: a `cast-spell` or `activate-ability` action may carry `sparePool`, paid with what's untapped and the floating mana left where it is (rules 106.4, 601.2g-h), paid as usual where that can't pay; `Game.sparesPool(action)` says whether it would differ (`test/spare-pool.test.ts`). The bots: `planTurn` resolves a move that way too where we have mana floating (`spared`), keeps the node only where it opens a move the usual payment's doesn't, gives it those moves alone and never passes it out as a line; tried after a level's own moves are scored, four times a plan at most, on the turn's deal alone. The first cut tried it as each move resolved and spent the simulations the ordinary lines were owed: a seat with a spare {C} floating lost the line that powered Nick up and then equipped him (37 points worse in the judge), which is why it comes last. Gate scenario `pays its commander from the lands to keep Karolina Dean's mana for his power-up` (fails with `sparesPool` off), `test/bot-spare-pool.test.ts`; on the kept position Nick is cast from four lands and the Signet and powered up with her mana, -75.39. Judged with the next entry.
- **Mana a trigger adds every turn is mana** (2026-12-20; the same ask, from the judge of 2026-12-19): Karolina Dean, Runaway's {W}{U}{B}{R}{G} at each first main phase counted for nothing, mana being read off tap abilities alone, so Spit Flame went at the 2/4 Director Nick Fury beside her (-3.94 against -5.77 on the board of ZHTSY seed 2, turn 42; 41 points worse two rounds on). `turnTriggerMana(def)` in `target-polarity.ts`: what a permanent's triggers add on each of its controller's turns where they can spend it (the beginning of a main phase, or any step when it lasts the turn; not mana every player gets), part of `manaPerTurn` and so of `nonlandMana`, `standingWorth` and a rock's `targetValue`; in `engineScore` a quarter of it a mana (the evaluation's own rate, `nonlandMana` 1 to `drawEngines` 4), so an instant doesn't wait out a turn of it. A tap ability's mana stays out of `engineScore`: a mana creature is still a body to removal. Gate scenario `burns Karolina Dean, whose trigger makes five mana a turn, before the 2/4 beside her` (fails with the reading off), `test/bot-turn-trigger-mana.test.ts`; on the kept board Spit Flame goes at her, first. `bot:judge --kind priority` against main, both changes, 15 games (the four tables of the user's Nick Fury games and a Dragon table): 4 decisions differ, all the Nick Fury seat casting Karolina Dean sooner, 3 better (one where main's answer is out of the game two rounds on) and 1 worse by 53.0, net -32.1 points; in the worse one the new build casts Relic of Legends, Karolina and Brainstorm in one turn where main cast her a turn later, and the gap is an opponent dying in main's play-out.
- **A hit that makes mana goes where nothing can block it** (2026-12-19; the user's report from the kept game `6BMJM`, then "all four"): Old Gnawbone went at the strongest player, whose Nyx Weaver chumped it, beside a player with one Goblin on the ground: no damage, no Treasures. An attack is scored as its combat ends, where seven Treasures are 2.75 points; played on, they cast the ramp spell in hand for 13. In the attack search the pick is now set beside one that sends an attacker something at its defender can block at a player with nothing to block it, where that makes mana we hold a card for, both against the defenders' own block search with the second main phase planned from the mana (`secondMain` in `bot/eval-bot.ts`, `restOfTurnGain` in `bot/turn-plan.ts`, `openManaSources` in `bot/features.ts`). Gate scenario `sends Old Gnawbone at a player with nothing to block a flier`, failing with either half off; the kept position now attacks the open seat. The first cut, the credit in the climb's own scores, chased a windfall against v1's blocks and split a kill (61 points worse in `bot:judge`); as shipped, the same 12 games: 3 of 189 attack decisions differ, two better and one worse, net +53.6.
- **A counterspell's reserve goes by the turn of the game** (2026-12-19; the user's report from the kept game `ZYHGD`, then "all four"): a seat kept its only land for An Offer You Can't Refuse on its first turn and left its one-mana commander in the command zone; `answers` was 3 a counterspell, doubled while the opponents hold full hands, on the first turn as on the tenth, 6 against the commander's 3.5. `answerManaScale` in `bot/features.ts` scales it by the opponents' land drops had and the one to come, over four: a quarter before their first land, whole from the fourth round. By the drops and not the lands out, so a built board still stands for the middle of a game. Gate scenario `casts its one-mana commander on its first turn rather than keep the land for a counterspell`; `test/eval-bot.test.ts`. `bot:judge --kind priority` against main, 11 games on four tables that hold counterspells: one decision differs, Lotho cast on a Y'shtola seat's second turn where Counterspell was held, even. A narrow counterspell held through rounds three and four (`docs/backlog-notes.md`) is not this.
- **A draw that waits for a player's second card comes at the rate players draw one** (2026-12-19; the user's report from the kept game `ZHTSY`, then "fix all three and judge them" and "use logs from previous games for this"): King T'Challa ("whenever a player draws their second card each turn, you draw a card") read as three cards a round, the cap, and went down before Herald's Horn on three lands with a full hand. `nthShare` in `bot/features.ts`: a trigger that counts to a second or third card or spell of the turn fires at the share of turns that happens, counted over all 544 kept games replayed (a second card on 17% of turns and a third on 8%, a second spell on 25% and a third on 6%; a person drew a second card on 18% of their own turns, a bot on 15%), on an opponent's and on anyone's: 13 cards read lower (King T'Challa 3.0 to 0.7, The Council of Four 4.5 to 1.2, Faerie Mastermind 1.5 to 0.5, Lotho 1.0 to 0.25). And a trigger's look at the top of the library that may put a card in hand is part of a card (`drawsPerFiring`'s `looks`: all it may take where it takes any card, a third a card looked at where it takes a kind): 76 cards read higher, none above 1.8 (Dark Confidant 0 to 1, Herald's Horn a third). The third part, a draw engine worth less to a full hand, was built and dropped (`docs/bot-methods.md`, "Tried"). The kept position is a gate scenario, where the bot now casts the Horn by 0.28; `test/bot-draw-engine-rates.test.ts`. `bot:judge --kind priority` against main, 14 games on five pods: 7 decisions differ, three better and four worse by v2's own playouts, most of both sums in one group-hug game.
- **A ward on the bot's own spell is paid** (2026-12-19; the user's report from the kept game `KVAYQ`): a Kangee seat cast Disenchant at a Cosmic Cube (ward {2}) with the mana for both, declined the ward and put the two mana into a Sky Diamond. The cast was the turn plan's, which credits a removal with its target's worth to the player losing it; the prompt was priced by the turn each answer leaves (`byTheTurnItLeaves`), valued plainly, where a mana rock beat one opponent's artifact by 0.16. A ward on our own spell is no longer priced that way: the search sets the spell resolved beside the spell countered, and v1 pays. Gate scenario `pays the ward on the Disenchant it cast at a Cosmic Cube`, failing on the build before; on the kept position the bot pays.
- **An instant's removal waits for its moment** (2026-12-19; the user's ask after the four changes below; of "Waiting for the later window", which keeps what isn't built): 68% of the bots' instant removal was cast in the caster's own main phase with nothing on the stack. `waitsForItsMoment` (`EvalBotOptions.instantsWait`, on by default): a cast at an opponent's creature waits for the creature to attack us or block ours, for something on the stack that is its doing or done to it, or for the end of the turn before ours; never for an engine (`engineScore` of a card a round), a creature one hit from ending us, at 10 life, or while Flurry waits for the spell. v2 scores the cast as any play and, where it is the best one, keeps it and its mana (`instantHeld`, `spendsInstantMana`): what it would rather develop it still develops. Over the same 100 games: instants in the caster's own main phase 168 of 248 to 145 of 232 (97 of those at an engine, 31 at a noncreature permanent), at a creature attacking the caster 2 to 8, in another player's end step 1 to 10. `bot:versus`, 192 games over 48 tables: the seat with it won 25.0% (even is 25%). Four gate boards, two failing with the option off; nine older boards changed (six now ask their question with a sorcery or at the attack, three found the exceptions); `test/bot-instants-wait.test.ts`. `docs/plans/removal-policy-review.md`, the last section.
- **Removal waits for a creature worth the card** (2026-12-19; the user's ask, changes 1 to 4 of `docs/plans/removal-policy-review.md`): the floor a removal spell's target has to clear is a 4/4 for five where it was a Grizzly Bears (`REMOVAL_FLOOR` 12, v2 still counting an engine through `rankValue`); an instant waits for any creature under 15 to attack its caster, not only a vanilla one; a commander is held from as any creature is; and a mana creature is no longer fair game in the opening rounds (the 2026-10-04 ask, reversed by the user). With them: burn that kills its target is read as removal (`effectSlotDamage`; no burn spell had ever been held), a spell that takes several creatures is priced by all of them (`targetSpans`), and one that returns itself to hand is never held (`returnsItself`, Spit Flame). Over the same 100 games a seat casts as many removal spells as before (0.73) and as early (64% by its sixth turn for 62%), at better targets: creature cards worth under 12 with no engine 33 to 9, mana creatures 15 to 5, and "something worth 8 more came within two rounds with no removal left" 36% to 27%. `bot:judge --kind removal`, 21 games: 21 decisions differ, the new rules better in 9, the old in 8, 4 even, net −11 points two rounds on, and one seat still in the game only under the new ones. Eight gate boards, the five holds failing on the build before; `test/v1-self-harm.test.ts`. What it didn't change, and what would, is the review's last section.
- **A commander on its way back changes its controller's creatures in the swing back** (2026-12-19; the kept game `BHWWH`, read at the user's ask): with Felothar the Steadfast in the command zone, the count of what could swing back read its controller's walls as dealing nothing, one cast from 13 damage; a Lathliss seat on 8 life died to it two turns after killing Felothar. `comingStatics` in `bot/combat-math.ts` counts an opponent's creatures as a commander it can pay for, tax and all, would leave them: damage by toughness and attacking despite defender, over "creatures you control" or every creature (Felothar, Arcades, Doran), beside the hasty commander's own attack that `commandersToCome` already counted. A gate scenario (both blockers attacked at 8 life without it) and `test/bot-coming-commander.test.ts`. `bot:judge --kind attacks` on the two pods with Felothar, 8 games: none of 102 declarations differ; `bot:diff` on the game's own pod: none of 11,260 decisions.
- **Removal is held through a player's third turn** (2026-12-19; the user's report from the kept games `2QDTB` and `YGMLQ`): a Teysa Karlov seat cast Bone Shards at a three-mana 2/2 on its third turn, discarding a land, 0.08 above holding it, and a Felothar seat paid Infernal Grasp and 2 life for a two-mana 3/2, 0.99 above passing. `earlyRemoval` was whole for two rounds and three-quarters in the third, and was read by the round a line ends in, which for the last seat of a round is the next one. It is whole through each player's own third turn now and goes by the turns they have begun (`turnsBegun` in `bot/features.ts`). Both positions are gate scenarios. `bot:judge --kind removal` over nine games of the pods they came from: 42 of 143 decisions differ, net +5.7 points for the new build, its own life +1 and its opponents' 96 lower (11 better, 5 worse, 26 even).
- **A word chosen for protection is named for the opponents** (2026-12-19; the user's report, Serra's Emissary naming artifact every game): a card type chosen as a permanent of ours enters had no answer, so the first listed was named. Protection from it names creature (`cardTypeToName`); Umori's discount names the type most of our nonland cards are; an Aura's protection from a chosen colour names the colour the opponents play, not the one our lands lack (`protectsFromChosen`). `test/bot-chosen-word.test.ts`, v1 and v2.
- **A free cast isn't taken for a sweep over our own board** (2026-12-19): on a spent clock v1 answered Sunbird's Invocation's free Blasphemous Act with yes, over the table's biggest board, its own. `sweepsOurs` turns down a `destroy-all`, `damage-all` or `exile-all` worth less than nothing to us (`effectWorth`: theirs less ours); on the replayed turn the seat attacks with that board and wins (`docs/bot-misplays.md`, 2026-12-19, the Bello entry).
- **The draws waiting on the stack come off the library before another is taken** (2026-12-19; of "A draw the bot can't decline can still deck it"): a Bello, Bard of the Brambles average deck put permanent after permanent in with Kodama of the East Tree, each one three more draws on the stack, and drew its 43 cards in one main phase at 30 life. `pendingLibraryLoss` is counted for a "you may draw", explore's choice and a permanent we may put in from hand (`entryRunsLibraryOut`); `docs/bot-misplays.md`, 2026-12-19.
- **Read as dead anyway, blockers tapped for mana** (2026-12-19): dead to the opponents' swings added up is not dead to each of them, and a tap after which one of them kills alone is refused (`deadTogetherGuard`, as an attack is held by `diesSooner`); a board dead only by the count's two life in reserve is guarded too (`nearlyDeadGuard`). The probe board `taps` passes and is no longer marked known. `EvalBotOptions.nearlyDead` stays built and off; the two played-deck positions it was written for (Bello, Captain N'ghathrod) weren't replayed.
- **A tap ability waits for the attack to be declared** (2026-12-19; of "Waiting for the later window"): Birgi's seat tapped Sif's Spearmaster for 1 damage in the attacker's upkeep, safe by four points on that board, and died to the board the attacker's main phase made. In another player's turn before its attack, an activation that lets more through than passing is refused under the tap guard (`tapsBeforeTheAttack`): not an answer to the stack, nor one that takes an attacker out (`docs/bot-misplays.md`, 2026-12-19).
- **A blocker isn't tapped for its ability in front of the attack it holds off** (2026-12-19; of "Read as dead anyway, blockers tapped for mana"): Iron Spider's seat on 26 tapped one of its two blockers for counters in the attacker's upkeep and died by a point. The tap guard's second look at the turn's end isn't taken while another player's attack is still to be declared, and a board dead only by the two life the count keeps in reserve is guarded, where it was read as lost (`nearlyDeadGuard`; `docs/bot-misplays.md`, 2026-12-19).
- **A crew waits for the attack, and taps the creatures worth least untapped** (2026-12-19): a seat crewed Avengers Quinjet in the attacker's main phase, in answer to Druid of Purification; the engine's own pick tapped its two best blockers, the Druid's trigger destroyed the Quinjet, and it died by a point. A crew on another player's turn is no move before the attack is declared (`crewsForNothing`), and `crewPick` names the set of least size with the power, a creature that could still attack counted twice (`docs/bot-misplays.md`, 2026-12-19).
- **A Vehicle is crewed once** (2026-12-19): a seat crewed Esika's Chariot five times in the attacker's main phase, one batch of an ability that costs no mana, tapped nine of twelve blockers and died to the attack (`docs/bot-misplays.md`, 2026-12-19; `crewOrSaddle`, `crewsForNothing`).
- **A second effect isn't aimed at what our own spell on the stack is already taking, or aimed at** (2026-12-19): Special Move's damage killed the creature the seat's Swords to Plowshares was exiling, and Displacer Kitten's blink took Atraxa out from under the Cloudshift that triggered it: three of five wasted casts in 27 average-deck games (`docs/bot-misplays.md`, 2026-12-19; `leavingByOurStack`, `aimedAtByOurStack`, `pendingTargetRemakes`).
- **An unscored cast is played out first, and refused where it never ends** (2026-12-19): a Marina Vendrell Bracket 1 average, well ahead, cast Ghostly Dancers with Secret Arcade unlocked; a thousand Spirits and 290 seconds later the game was a draw by rule 104.4b (`docs/bot-misplays.md`, 2026-12-19; `castEndsBadly`, `resolvingEnd`).
- **An unscored cast doesn't draw the library out through our own cast triggers** (2026-12-19; of "A draw the bot can't decline can still deck it"): a Jodah, the Unifier Bracket 1 average drew its sixty cards in one main phase, thirty legends cast with the clock spent, and lost with lethal on the board (`docs/bot-misplays.md`, 2026-12-19; `drawnAsCast`, `drawsOnStack`, `castEndsBadly`, `resolvingEnd`).
- **A commander sacrificed to its own edict with a Reassembling Skeleton beside it** (2026-12-19): no longer happens. On the snapshot of that turn (Sephiroth's Merciless Executioner, `.scratch/replays/watch-seed-1-t28.json` on the main PC) today's search gives up a 3/2 token, with Skullclamp out to use the Skeleton with; and v1's own order (`cheapestPermanents`), the answer where nothing is searched and the start of every search, gives up first what brings itself back from the graveyard (`returnsFromGraveyard`: an ability that works there, a card castable from there, persist or undying with no counter yet; `test/bot-sacrifice-order.test.ts`). Judged on eight games of sacrifice decks: none of 465 answers changed.
- **A gift is promised to the opponent furthest behind** (2026-12-19; of "First-listed answers left"): v1's answer to whom a gift, or life gained as a cost, goes to (`chooseModes`, `GiftAsk`), which v2's search keeps on a tie; it was the first opponent listed. Gate "promises Dawn's Truce's gift to the opponent furthest behind, not the first listed".
- **A block's first moves are one for each kind of attacker, ranked by what the life is worth** (2026-12-19): at 9 life with 31 creatures untapped a seat blocked nothing of 8 power, the round's eight simulations all the same trade for one of five Rat tokens (`docs/bot-misplays.md`, 2026-12-19; `alike`, `shapeOf`, `threatRise`).
- **An empty library is a loss at the next draw, and what replaces the draw stays home** (2026-12-19): a Flubs, the Fool Bracket 1 average sent Eruth, Tormented Prophet into blockers on an empty library and lost a game it had won (`docs/bot-misplays.md`, 2026-12-19; `losesToNextDraw`, `standsBeforeTheDraw`).
- **A token sacrificed at end of turn is no blocker and attacks** (2026-12-17): Feldon of the Third Path's copies, whose delayed sacrifice `goneAtEndStep` didn't read (`docs/bot-misplays.md`, 2026-12-17).
- **Four answers that were the first option listed** (2026-12-17, `0e66630a8`): a council's vote, lands of equal worth given up, one mana of any colour from a trigger, Talion's number; from 2,318 answers in 41 random-deck games set beside the plain default (`docs/bot-misplays.md`, 2026-12-17).
- **v1 chumps to stay alive against attackers it can't block too** (2026-12-17, `6a661aa08`, the next lead: an attack a play counted on and the bot didn't make): its lethal count left out fliers nothing of its could block, so the defenders of v2's look-ahead died to attacks they could have lived through (`docs/bot-misplays.md`, 2026-12-17).
- **Plays a rule threw out, counted and read** (2026-12-17, `7a4e3d8f0`; the user: "Start with the vetoed plays"): 15,441 refusals in 61 random-deck games, 159 of plays worth having and never made; one rule wrong, the commander kept from a damage ability that costs its owner life or a card (`holdsCommanderFromPinger`), the rest right (`docs/bot-misplays.md`, 2026-12-17).
- **Passes made on a tie, counted and judged** (2026-12-17, `86516077a`; the user: "check how often the bot passes because of a tie in random games"): 26% of searched passes over 64 random-deck games, 521 plays never made; of 168 kinds judged 22 were wrong and four causes are fixed (`docs/bot-misplays.md`, 2026-12-17). `bot-tied-passes.test.ts`.
- **Blockers cleared for an attack that kills** (2026-12-17, `785454ef7`; the user: "Look into the burning away blockers for a lethal attack line"): five faults that held such a spell back (`docs/bot-misplays.md`, 2026-12-17). `bot-clear-the-way.test.ts`, thirteen `clear-the-way` probes.
- **People's turns in the kept games, against today's bot** (2026-12-17; the user: "read the recent live games", "run against all games on the machine", "deploy opus or sonnet agents to compare moves", `566e522bf`): `npm run games:turns`, 675 turns judged blind, 280 the bot's, 192 the person's, 203 even. Seven causes fixed (`docs/bot-misplays.md`, 2026-12-17). Replayed on the fixes 22 of the 675 turns change, +44 points net (before the land and Rift rules were narrowed). `bot-norin.test.ts`, `bot-swing-back-estimate.test.ts`, `bot-hand-worth.test.ts`, `bot-mana-rocks.test.ts`, `bot-unused-abilities.test.ts`.
- **The deck reading in the turn plan, benched** (2026-12-17; the user: "Bench the deck plan"): `payoffReading` changes no result. `bot:field --rotate` over 54 full tables: 25.0%, every table won by the same deck whoever used it. Left off.
- **The decisions v2 itself would take back** (2026-12-17, `932dd636c`; the user: "Continue with this type of bot work until 8 AM"): `bot:regret` samples a game's decisions, plays the bot's answer and the next-best ones on over the same reshuffled deals, and names those another answer beats. 240 decisions of twelve average-deck games, eight sure. Fixed from them: the swing back read too much (a trampler held by one blocker alone, pumps that end with our turn, deathtouch, a planned line judged step by step) and a permanent that fogs a combat for nothing (Spore Frog) was no answer to it. `docs/bot-misplays.md`, 2026-12-17; `bot-swing-back-estimate.test.ts`. `bot:field --rotate` over 54 full tables: 25.9% ± 1.3, even 25 (Ad Nauseam in it, Dance with Calamity and Dark Depths not).
- **Ad Nauseam, Dance with Calamity and Dark Depths are used** (2026-12-17, `51458a46c`): "repeat this process?" was answered no in every look-ahead. Cards bought with life stop at ten life, fifteen cards in the library or twelve in hand (`paysForAnother`, `controller.ts`); cards exiled toward a limit go on while the next one brings more than it risks (`pressesOn`, `bot/dig.ts`), both read from what the library holds and never its order. A counter off Dark Depths is its share of the 20/20 (`projectProgress`, `features.ts`). `bot-repeat-process.test.ts`, two `unplayed-cards` probes.
- **An untap spell is read as mana** (2026-12-17, `932dd636c`): Early Harvest, Dramatic Reversal and Garruk Wildspeaker's +1 tap what they untap first and cast what the extra mana pays for (`bot/untap-plans.ts`'s `massPlans`; `bot-untap-rituals.test.ts`). Modal ones (Turnabout) are left out.
- **A card that copies itself isn't aimed at itself for ever** (2026-12-16, `69f7b321f`, found by the bench above: a game past its fifteen minutes on turn 30): a copy of Esper Terra that isn't legendary copies Esper Terra as it enters. Eight a turn, then the best other target (`notItselfForever`, `eval-bot.ts`; `bot-self-copy-loop.test.ts`).
- **The five suspected misplays of the average decks, settled** (2026-12-16, `69f7b321f`; the user: "Settle the suspected misplays"): three wrong and fixed (Shanid over Sheoldred, Saw in Half at Nekusar, Fevered Visions destroyed beside her), one undecided with its likely cause fixed (a tutor discarded beside spare mana rocks), one even (Ashling). `docs/bot-misplays.md`, "The top commanders' average decks". `bot:field --rotate` over 54 full tables: 25.9% ± 2.2, even 25.
- **The abilities the bots never used** (2026-12-16, `52e40fad1`; the user: "Deploy now, then start on the unused abilities"): four causes, `docs/plans/bot-card-census.md`, "The abilities never used". A look at the next cards is worth something, a mana rock is cashed in past eleven lands, a land that becomes an X/X keeps itself untapped, and "when you do" is read. `bot-unused-abilities.test.ts`. `bot:field --rotate` over 54 full tables: 26.5% ± 2.4, even 25.
- **The six misplays left of the top commanders' average decks** (2026-12-16, `298e24464`; the user: "Fix all six"): God-Eternal Bontu's lands, Cloud's only red source, Kaalia before a small removal, Azula at an open player, Pongify at its own creature, an upkeep Dark Ritual. `docs/bot-misplays.md`, "The top commanders' average decks". `bot:field --rotate` over 54 full tables: 27.8% ± 2.8, even 25.
- **A move left to chance is worth the average of several shuffles** (2026-12-16, `e68827468`; the user: "Letting the bot know how exactly it would resolve isn't faithful", "Build the averaging over several shuffles"): Ureni of the Unwritten, Famished Worldsire, cascade, dice and coins were judged on the turn's one deal, discover and its kind on the median of five. Now all on the mean (`bot/uncertain.ts`), in single moves, turn plans and an attacker's own trigger. Ureni against Avenger of Zendikar over thirty turns' deals: with 2, 5, 9 and 16 Dragons in the library she is cast 0, 11, 26 and 30 times, where it was 5, 8, 14 and 26. `bot:field --rotate` over 54 full tables: 25.9% ± 1.3, even 25; `bot:speed` on six games: 413 s before, 371 s after, the four played alike 273 and 270.
- **Cards the bots refused whatever the board** (2026-12-16, `5a2418c4d`; the user: "look for more cards the bots refuse to ever play and why that happens", then "Start with the refused cards"): eight causes, `docs/plans/bot-card-census.md`, "A second look at what is never cast". Phased-out permanents count as ours, counts between none and all, the creature type our board has, converge paid with many colours, a choice inside a "may", hand over graveyard, Baubles cashed in, join forces paid. `bot-refused-cards.test.ts`, `bot:probe -- unplayed-cards`, a gate scenario.
- **Permanents put in together are chosen for what they do together** (2026-12-16, `66f752218`; the user: "how do they handle a 3-4 x dopplegang on a complex board", "Is there any way to preload synergy tables for multi-permanent entrances", "See how this works with defense of the heart in my ureni deck"): `bot/enter-together.ts` for copy spells and "up to N onto the battlefield", looking by the synergy table `bot/entrance-table.ts`, a row a card. With it Mathemagics at the most X a library holds, and the 608.2f fix of twelve cards whose copies entered one after another (`7a179b5af`). Three gate scenarios.
- **Only the X values where something changes are tried** (2026-12-16, `61a59049c`; the user: "Could we do a binary search on X options to reduce search time?", "Find a way to only check relevant X values"): `bot/relevant-x.ts` reads off the board where the target dies, a player's life runs out, a wipe takes one more or the cheap payment runs out; the least X that kills is found by halving. For X paid in creatures, counters, loyalty or life, and for board wipes at any price. 982 rollouts where every X takes 3,078.
- **The other four misplays of the user's Liliana game** (2026-12-16, `1105c777c`; `docs/bot-misplays.md`, 2026-12-15): a blocker is traded for a better one and damage marked counts (`combatCreatures`' `thisTurn`); fogs and their like wait for a combat (`combatOnly`); a card exiled for later is picked for its use (`bot/exiled-for-later.ts`); a creature tapped for a cost is charged for the attacks it lets in (`blocksGivenUp`), named by the bot, and stations after the attack.
- **A plan is searched again when its mill came out differently, and nothing searches a library for what isn't there** (2026-12-16, `bc79258c9`, the user's Liliana game: "The bot in that game cast a tutor which found nothing because they had no creatures in their graveyard"): our graveyard in `boardKey`, `bot/empty-search.ts`. Scenario: "does not play a plan's tutor once the mill it counted on has missed".
- **What the bots never did, found a card at a time** (2026-12-16; the user: "Analyze the current bot structure with the goal of improving their ability to pilot decks ... with the goal of extreme versatility in the bots"; `docs/plans/bot-card-census.md`). Three censuses and the decks the bots win least with, on new tools (`bot:census`, `bot:combos`, `bot:field`, `bot:price`).
- **Extra turns, impulse draws, Classes, priced tutors, floors out of reach** (2026-12-16, `8cf290537`): the features `extraTurns` and `cardsInReach`, `CLASS_LEVEL`, `TUTOR_CONVERT`, and hold-for-value floors capped by what the card can do. 11 gate scenarios over the first two commits.
- **A tutor finds the card the board asks for, a fetch the land that casts something, and a deck's plan is read off its list** (2026-12-16, `0371f997b`): `bot/find-card.ts`, `land-colors.ts`' `landsToFind`, `bot/deck-plan.ts` (mill the table, fill the graveyard), `hand-worth.ts`' `OFF_COLOR`.
- **Opening hands: a bounce land alone is no land, Crop Rotation no ramp, ramp needs its colour** (2026-12-16, `e31b22837`).
- **A turn's plan plays what it searches for, looks past a rock or a tutor, and draws first when that costs nothing** (2026-12-16, `6697d1668`, `86fc5b1b5`): `FindingSeat`, `enablers` and `drawsCards`.
- **No Pact it can't pay for** (2026-12-16, `80e3e9773`): our next upkeep played out wherever something could lose us the game there (`bot/next-upkeep.ts`), the mana a paid bill takes (`owedMana`).
- **A combo run until the table is out, found best first, its spells kept together** (2026-12-16, `80e3e9773`): `combo-lines.ts`' search rewritten, `bot/combo-worth.ts`. (That commit's "33 where 20 did" compares two different boards; the figures on the same ones are in the design record.)
- **Alternate win conditions short of their count** (2026-12-16, `80e3e9773`): `winAhead` reads Treasures, creatures, counters and a graveyard as it read life.
- **Mana that counts something is read off the board** (2026-12-16, `5e92dd8fe`): Everflowing Chalice, Priest of Titania, Gaea's Cradle (`bot/live-mana.ts`).
- **A reanimation spell is worth what it could bring back, and Entomb finds it something** (2026-12-16, `1a4ad6d6c`).
- **No mana spent in the upkeep over an opponent's crew** (2026-12-16, `0dd734165`); **a combo loop that draws goes on over the cards it draws** (`045685134`).
- **v1 reads what "that player may" offers** (2026-12-16, `5da0e0a78`): `offeredToEach` (`controller.ts`), for the 401 cards that ask with `each-player-may`; every free one was declined in every rollout. Slumber and ice counters are harmful ones.
- **A whole bot game in a minute or two, wild end games included** (2026-12-15; the user: "see just how far you can push optimization without compromising skill"). Sixteen games, eight of them picked for their wild late turns, six at a time: 8,097 s of play with six stopped at 12 minutes before, 1,253 s, all finished, 15 within two minutes and the slowest 122 s, now; the six wildest alone, 43-66 s each. Three pieces. (1) The engine, exact, the same moves: computed values kept across changes that leave permanents alone, one fixed form for the state's records, statics and triggers looked up by field and event, state-based actions not checked again where nothing has changed (`docs/architecture/engine.md`, "What makes the engine quick for a bot looking ahead"). Cross-checked over full games and, card by card, the 4,528 cards whose statics change; the fuzz found four places where a change was read before it was announced (an attack declared, a turn begun, a combat ended, damage in a batch), all fixed and three pinned by `test/quick-engine.test.ts`. (2) The search leaves out what can change nothing: a spell lent flash over our own main phase's stack, every other move once one wins this turn; and under a clock it takes the moves in the order of the last window's margins. (3) **The work clock** (`work-meter.ts`, `--budget work`): the bots' thinking stopped by the engine's own work, 1 s a decision, 8 s an own turn, 2.5 s another's (`turnBudgetMs`), so a game ends soon and still replays move for move. A seat that has taken its turn's allowance twice over starts nothing more and attacks (`turnIsUp`): Ashling's seat recast Greenwarden of Murasa 432 times in twenty minutes, and now wins that game in 41 s. Skill (`bot:versus`, one seat against three, 20 tables): on that clock 57 wins and 4 draws in 240 games where even is 60 wins, against seats with three times as long to think (24.2%, 95% 19.2-30.0), so more time buys nothing that shows; the clock against the old counts of simulations was measured only with the three settings below on as well (52 of 236, even 59). Three further settings saved 9% and were left off (`docs/backlog-notes.md`). The live rooms get (1) and (2); their clock is unchanged.
- **The state-based check folds every permanent's full characteristics each time, and two counts a wide board asked for over and over** (2026-12-15; the user: "explore speeding up slow games"). Exact, the same moves on every board replayed. (1) `stateBasedGraveyardMoves` asks each permanent's types (layer 4) and folds the rest only for creatures; ascend and start your engines! are asked only of a permanent whose own text or modifiers have them (`Game.ownKeyword`; `test/ascend.test.ts` holds the pool to it): 363 s to 331 s on one turn. All three were needed: gated alone, each only handed the fold to the next reader. (2) Devotion, and a "for each" bonus that is the same for all it reaches, are kept per mutation (`perMutation`, `characteristics.ts`): ten Gods asking their devotion on every type read, under Jodah, the Unifier's count on every power read, made one simulation take 2-4 s; one decision went from 20.5 s to 2.6 s, and a turn that didn't finish in 9.5 minutes takes about 2.4. (3) `matchesFilter` asks counters, "you control" and tapped before types: Sludge Monster's "with slime counters" folded every permanent's types, 59 s to 49 s on one turn. `MTG_CACHE_CHECK=1` covers the kept counts.
- **A win condition the board already meets is priced as a win** (2026-12-14, step 1 of `docs/plans/deck-knowledge-survey.md`; the EDHREC average-deck survey: Oloro held Test of Endurance from 57 life on turn 21 to turn 33, and at 133 life cast Farewell and a Signet ahead of it). A rollout ends before the upkeep such a trigger waits for, so the cast was worth an enchantment's body, about 7 points. `winAhead` (`features.ts`, `winAheadOf`) is a new feature, read for every player: the nearest of a player's permanents' triggers that say "at the beginning of your upkeep (or an end step), [if …,] you win the game", 1 when the intervening `if` holds as the board stands (asked of the engine, `staticConditionMet`) or there is none, a life total short of the one asked counted by how far past half way it is, squared (40 of 50 is 0.36), any other unmet condition 0, and 0 for a player who can't win (Platinum Angel). Weight 40, two kills' worth; the frozen champions carry it at 0. Nineteen pool cards have such a trigger (Felidar Sovereign, Revel in Riches, Mortal Combat, Happily Ever After, Hellkite Tyrant). Since an opponent's counts against them the same, it is also the permanent a removal is aimed at. Boards: `scripts/probes/alt-wins.mjs`, six, all pass (the `known` mark dropped; Felidar Sovereign at 40, Revel in Riches on ten Treasures, a control at 20 life that still casts the body, and Vindicate at an opponent's Test of Endurance rather than his Shivan Dragon); with the weight at 0 three of them fail. Gate: "casts Test of Endurance at 60 life, not the board wipe and the Signet" and "Vindicate takes an opponent's Test of Endurance at 60 life, not his Shivan Dragon", both failing at weight 0; 452 of 452. Not benched: of the nineteen cards the bench decks hold one (Hellkite Tyrant, whose twenty artifacts read 0 until met), so every bench decision is the same and `bot:ab` would measure nothing. Not built: Approach of the Second Sun and Thassa's Oracle, which win as an effect resolves (`effect-worth.ts` prices that) and have no board yet.
- **An answer that kills the bot itself no longer outranks the ones that leave it dead to the swing back** (2026-12-14, found by the random-deck survey: Kaervek the Merciless's seat at 8 life aimed Kaervek's 7 damage at itself, `random:109`-`112` seed 1 turn 48). `decideAnswer`'s score put `OPEN_ANSWER` (-5e5) on every answer whose rollout ended with the seat dead to the crackback, and a rollout that ended with the seat already lost isn't "open" (`openToCrackback` is false for a lost player), so it kept its plain evaluation (about -10,000) and beat them all. A lost seat now takes `OPEN_ANSWER` too. `test/bot-answer-kills-self.test.ts` (the threat has to sit between the caster and the bot in turn order, so the rollout stops on its turn).
- **A creature kept home to kill what must attack** (2026-12-13; the user: "continue with the next bots item"). Built as a probe board (`scripts/probes/attacks.mjs`): a Rumbling Baloth swung past a lone Bloodrock Cyclops each turn, four damage for three, where one turn at home kills it on the block. An attack is scored at the end of its own combat, so what the untapped creature would do on their turn showed as nothing. `ambush` (`attackersSearched`, `eval-bot.ts`) adds, on the board each declaration leaves, the worth of every opposing creature that must attack (its own text, a goad not ours alone) which an untapped creature of ours blocks, kills and lives through, by the chance it comes at us (one in its controller's opponents), each blocker once. The bot now holds the Baloth a turn, kills the Cyclops, and attacks from the next. Gate scenario "keeps Rumbling Baloth home to kill the Bloodrock Cyclops that must attack" (fails with the bonus zeroed); gate 450/450, probes 101/101. Not judged over games: must-attack creatures are rare in the bench decks.
- **Rollouts begun inside a resolution keep what it did "this way"** (2026-12-13; the user: "continue with the rollouts that forget 'this way'"). Every simulation dropped the event log, and a resolution under way reads "exiled this way" and its fellows from it, so a "you may" asked mid-resolution was searched over lines played wrong. `withoutLog` (`simulate.ts`) is now the one way a simulation's seed is made (12 sites in `simulate.ts`, `turn-plan.ts` and `eval-bot.ts`): the log dropped as before, except inside a resolution, where the events since `repeatSince ?? resolutionSince` are kept (one resolution's events; the copy's cost was not measured). `test/bot-rollout-this-way.test.ts` (Tainted Pact turned down in a simulation digs on; red before). One thing the wrong lines had been hiding: at a dig's offer both lines did nothing, so v1's dig rule stood by a tie, and with them right the search took a Lightning Bolt over digging on to a Shivan Dragon (`bot-dig.test.ts`). A dig's offer with no win in it is now the dig's rule outright, unsearched. Gate 449/449, probes 100/100. No game showing a changed decision was looked for.
- **Sarkhan, Soul Aflame's copy, answered without a search** (2026-12-13; the user: "continue with the sarkhan one"). The live report (2026-11-19, no capture) was a bot saying no to Sarkhan becoming Terror of the Peaks beside other Dragons. Rebuilt as five probe boards (`scripts/probes/sarkhan.mjs`: Dragons beside him, more to cast after, summoning sick), v2's search copies on every one where the copy does anything, on the build before today's too. What declined was the answer with no search: `effectWorth` has nothing for a `become-copy`, so v1's tie declined, and that is v2's answer when its search runs out of time (a 1 ms budget declined on the gate's own Sarkhan board). The cause of the live game is inferred from that, not replayed. `HeuristicBotController.chooseModes` now takes a `may` over a `become-copy` of the source until end of turn when it is our turn before attackers, the source is untapped and not summoning sick, the copied creature has more power, and no card in hand is one the source's own cost reduction applies to. `test/bot-sarkhan-fallback.test.ts`. A copy worth only a second trigger (Sarkhan unable to attack) is still declined without a search.
- **An engine's turns to come priced: damage a trigger aims at a target that may be a player** (2026-12-13; the user: "Go ahead with that"). Terror of the Peaks stayed in hand all game behind a bigger body (a live misplay, 2026-11-17): `drainPerFiring` leaves aimed damage out, so a permanent that pays for every creature entering after it was worth its body alone. `aimedPerFiring` (`features.ts`) is a rate in `valueEngines` for a **trigger's** damage at a slot that can be a player (any target, player, opponent and the planeswalker pairs; about 210 permanents in the pool), a counted amount taken as 3 (`AIMED_COUNTED`, hand-set: at 0 or 1 the scenario still casts Atarka, at 2 or 3 Terror). The scenario "casts Terror of the Peaks beside Scourge of Valkas, not Atarka" gates now; its check could never pass before (it looked for the bare name among casts written "alice's …"). Gate 449/449, probes 95/95. `bot:judge --kind priority` over the strong decks against the build before: five games finished, four with no decision changed, one with six (five even, one +21.7: Terror cast over Dragonlord Dromoka); the sixth (Krenko's table, seed 2) was stopped unfinished after 108 minutes. Small sample; no win rate measured. Activated pings are not priced by it, and the Sarkhan copy of Terror item is still open.
- **Dead on the board, the play that keeps it alive: a held wipe's mana kept from pings, and an out's mana from a play that only just lives** (2026-12-13; the user: "start on those", after an audit of the Bots backlog). Two `bot:losses` leads of 2026-11-16, rebuilt as probe boards (`engine/scripts/probes/outs.mjs`, four boards) before anything was changed. (1) **A held wipe.** Chaos Incarnate held Deadly Tempest and spent its mana on two Theater of Horrors pings. On the board the wipe scores best in the first main phase and is held for after combat (`heldPlay`); as combat began `spendsHeldMana` dropped the first ping it looked at and let the next two by. The cause was not the rule: each candidate's check simulates a copy of the state inside `listCandidates`' computed-cache region, the copy's objects have the real ones' ids, and what the copy's last reads left in the cache (its lands tapped for the ping) answered for the real board, so the held wipe read as "not castable anyway". A simulation now leaves the cache empty (`simulate.ts`'s `rollout`, and `heldOnOffer`); every other check in that listing that simulates (`winsAsItResolves`, `opponentPump`, `spendsLastLoyalty`) read through the same stale cache. The other recorded loss of that item (Family Matters casting two creatures over Calamity of Cinders) passed on its built board before the change; its seed was not replayed. (2) **An out's mana.** Keen Engineering, dead on board with Aetherize in hand, spent its mana on a play the swing back was lived through on blocks alone. `tapsIntoCrackback`'s outs branch asked only whether a play still lives; it now plays the play's swing back against the same attackers as the pass's (`swingers`, `swingEnd`) and holds the board it leaves to the pass's by evaluation (`OUT_KEPT_MARGIN`, 2 points, hand-set and not judged over games). Compared only where some opponent alone has us dead to the last point of life (the guard's own reading keeps a margin, and at 3 life in front of a Grizzly Bears the `turn-plan` benchmark's two Bolts at the face are the win). Not compared: the out itself cast now, after which the board no longer has us dead (the gate's Alexios scenario, where Stroke of Midnight on our own turn is right though the pass's swing back sends Alexios round the table first), and a play whose own swing back still answered from hand. Gate: "keeps a held Deadly Tempest's mana from Theater of Horrors' pings as combat begins" and "holds the mana for Aetherize over a fourth chump blocker", each failing with its fix taken out; 448 of 448, and all 95 probe boards.
- **The probe sweep's last four leads: a rock kept over a 1/1, Phyrexian Tower's sacrifice, an exploit for a tutor, a mana Aura's attack** (2026-12-11; the user: "Continue"): `nonlandMana` 0.5 → 1, so Braids, Cabal Minion's upkeep sacrifice takes an Eager Cadet over the Sol Ring the next draws need (judged over six strong-deck games: no answer and no own-turn move changed); the by-hand mana line takes a mana ability that taps and sacrifices another creature (`sacrificesFodderForMana`, its fodder test now `isFodder`), so Phyrexian Tower's {B}{B} casts Grave Titan a turn early; an exploit whose payoff finds any card is taken when a token or a one-drop is there to give (`exploitsForATutor`), since the card found is only a card in hand to the evaluation; and Karametra's Favor's attack was the evaluation's call at 40 life (`lifeSurplus`), so its board now has the opponents on 20, where the Dreadmaw attacks. The Braids and Sidisi boards also asked the wrong question at first (draws nothing could cast) and were rebuilt. Three gate scenarios, each failing without its fix; `bot:probe` 91 of 91.
- **Five more probe leads fixed: a "doesn't untap" on our own land, an equip that tied with passing, a commander recast into a pinger, a three-blocker kill, pings at a face** (2026-12-11; the user: "Keep going on the remaining leads"): a slot a `tap` effect is aimed at prices a permanent that never taps (a planeswalker, a noncreature nonland with no {T} ability) as least worth of all (`tapSlotValue`, `offerTapSlots`), so Ajani Vengeant's +1 with no opponent's permanent goes on Ajani; an equip of Equipment attached to nothing is played in our precombat main if the search would pass, with no instant or flash card in hand (`isEquipDue`), so Kusari-Gama is equipped; our commander, cast before, isn't recast while an opponent has a damage ability that kills it for no card and mana their lands cover (`holdsCommanderFromPinger`), since that player shoots on their own turn, past the rollouts' end; the block climb tops up a block that doesn't kill its attacker with one or two more blockers and tries triples where no pair is enough, so three Guardian Lions kill a 5/3; and a targeted ability's batch of repeated activations is also built from its first candidate aimed at a permanent, so four Shivan Hellkite pings kill Seedborn Muse. Five gate scenarios, each failing without its fix; `bot:probe` 87 of 91.
- **Four probe leads fixed: divided damage, a sacrifice beside a mana rock, an X that hits its caster, a counter's X** (2026-12-11, from the `bot-probe` sweep the same day; the user: "Start fixing them"): an "any number" target group is also offered as runs of its permanents alone, so Forked Bolt and Arc Lightning kill two creatures where a player ranked between them had left one (`targetCombos`); the quick price counts a mana rock by its mana, two a mana (`targetValue`, `manaPerTurn` moved beside it), so Deadly Dispute is cast on the 1/1 and not offered only with Sol Ring; an X that deals damage or loses life to each player or its caster is capped below the caster's life (`enoughX`), so Earthquake on 5 life is cast at 4 and not withheld at 6; and a counter's "unless its controller pays {X}" is exempt from the small-X floor (`xTooSmall`, `xIsAPayment`), so Syncopate and Logic Knot are cast at a tapped-out player's spell. Four gate scenarios, each failing without its fix; `bot:probe` 82 of 91 boards pass, the other nine recorded.
- **A fast land or a reveal land is played while it still enters untapped, and a land that makes no mana waits** (2026-12-11; the user's question, probed on built boards, `npm run bot:probe -w engine -- lands`): the land pick read this turn alone (`bestLand`, `controller.ts`), so lands that cast the same now were told apart by hand order. With a Forest listed ahead of Necroblossom Snarl the Forest went down, the Snarl entered tapped on turn two and Centaur Courser waited a turn; with three Forests ahead of Blooming Marsh the Marsh was the fourth land, tapped, and Rumbling Baloth missed turn four. Among lands level on what they cast, after the tapped-now read, comes a land that enters untapped now and wouldn't once the other lands on offer are down (`untappedEntryLapses`: the land's own "enters tapped unless" read on the board with those lands on it and out of the hand, so a check land or a slow land never lapses). And ahead of both, a land that gives mana over one that never will (`landMakesMana`, 18 lands of the pool): a random-deck seat led with Dark Depths over Forest and Cavern of Souls and had one mana on turn two (pod `random:117-120` seed 1 t4); v1 ranked it last on colours, but v2's land search scored it level or better (a land is a land to the evaluation), so the search drops such a land while one that makes mana is level. Three scenarios gate, `bot-land-choice.test.ts` asks v1 and v2 in both hand orders, and the lands probe's nine boards pass in both orders (6 of 9 before).
- **A creature in hand is a blocker to the attack check** (2026-12-11; a random-deck hunt's find, `docs/bot-misplays.md` 2026-12-11, Rishkar, pod `random:81-84` seed 1 t53): on 4 life with Setessan Champion castable, the seat read itself dead holding back and raced for 19 short. `swingBack` (`combat-math.ts`) now counts, during our own combat, the creature cards in hand our untapped lands and mana permanents can cast (`blockersInHand`: plain costs, coloured pips matched greedily, cheapest first). The scenario gates; `bot:judge --kind attacks` over 30 random-deck games: 8 of 578 decisions differ, new better 2, old better 3, even 3, net −4.6 points, and the one death only one answer lived through went the new build's way.
- **A lethal menace attacker gets its two blockers** (2026-12-10; a random-deck hunt's find, `docs/bot-misplays.md` 2026-12-10, Hythonia): at 8 life a seat free-blocked a 2/2 with Masked Gorgon and took 8 from Ultimecia, Omnipotent, with Universal Automaton left alone and unable to block menace. v1's chump step now moves blocks made for value onto a lethal menace attacker to make up the two, and v2's climb starts there. Scenario gated; `bot:judge --kind blocks`, 9 random-pod games, 0 of 97 decisions differ.
- **Tapped out to a swing the whole table finishes** (2026-12-09; a random-deck hunt's find, `docs/bot-misplays.md` 2026-12-10, Numa): `crackback`'s cautious reading takes a blocker that dies blocking one opponent's swing off for the next, and counts a later opponent at the kill shot's weight when its swing kills at the life the earlier ones leave. Calling a board lost (`deadAnyway` and its fellows, the tap guard's "dead whatever stays home") keeps the older reading (`cautious: false`), and where only the cautious one calls holding back lethal, the attack and tap guards fall back to the older one: read cautiously everywhere, the bot raced on more boards (`bot:judge --kind attacks`, 12 games: three lines out only under the new answer). As shipped, 12 games: +517 points, 10 of 12 disagreements better, its own life +43, one line out under each answer (Thryx, to a pump from hand). The Numa scenario gates.
- **`commanderTax` at 2 a cast, and `standingKill` and `activatedReach` benched** (2026-12-10): `bot:ab` (four players, one seat measured): the build with `standingKill` and `activatedReach` against the commit before them, 25.7% [18.5, 34.5] over 112 games, level; `commanderTax` 2 (from 0.5) against the build at 0.5, 25.2% [17.8, 34.5] over 102 games, level, so it shipped and "doesn't recast Kaheera for eleven mana…" gates (`docs/bot-misplays.md` 2026-12-09). `bot:ab` now stops a game once the measured seat has lost: its result can't change after, and a draw or timeout among the rest had scored the lost seat an even share.
- **The crackback counts activated damage and life loss** (2026-12-09; a random-deck hunt's find, `docs/bot-misplays.md`): a seat at 20 life sent its one blocker out against 17 power and a Rix Maadi Guildmage with seven lands, and died to the attack plus three activations. `activatedReach` (`bot/combat-math.ts`) adds, per opponent, each ability that can name a player for nothing but mana and a tap, as often as its lands pay for. Gated scenario "keeps its only blocker home when Rix Maadi Guildmage's three activations…", `test/bot-activated-reach.test.ts`. Not benched (BACKLOG's priority line).
- **A damage ability on the table that kills a creature is used, and counted on** (2026-12-09; a random-deck game, `docs/bot-misplays.md` 2026-12-09) — Kaheera, a 2/1 under Night of Souls' Betrayal, was recast for eleven mana under an untapped Siege-Gang Commander that had shot it the turn before. Two halves: v1's `activationWorth` adds a card (half for a token) for damage that kills an opponent's permanent, where a targeted effect read as 0 and a sacrificed Goblin as -2, so the ability was never used; and a rollout's stand-ins (`CombatRolloutController`), which passed every priority window, use a one-target damage ability on a creature the active player put down this turn (`standingKill`). The search now scores the recast with the commander dead (-38.8 from -37.1); it is still a point over the alternative, which is left in `BACKLOG.md`. `engine/src/test/bot-standing-kill.test.ts`; gate 383/383.
- **An attack that can kill two players splits to kill both** (2026-12-08; kept game QYAYL-1 t28, `docs/bot-misplays.md` 2026-12-08) — v1's `wideLethal`, which v2's playouts attack with, found a kill on one player only, so Muldrotha's Jarad drain sacrificing a 29-power Lord of Extinction before combat looked worse than keeping it, and the game ran two turns longer. It now splits the swing when separate groups each kill a player through their blockers (one kill still piles on), and its lethal check counts a lifelink blocker's gain. On the live position v2 now sacrifices the Lord first. `bot:judge --kind attacks` on two four-deck tables, 4 seeds: 72 attack decisions, none differing. Scenario "sacrifices Lord of Extinction to Jarad, Golgari Lich Lord to kill both opponents this turn", gated.
- **An Equipment that works by its triggers is worth more than its mana value** (2026-12-08; kept game PZV3D-3 t8/t10, `docs/bot-misplays.md` 2026-12-08) — `features.ts`'s `standingWorth` gives an Equipment with no static ability and a trigger that fires again (Mjölnir, Storm Hammer; Greatsword of Tyr) the standing floor other permanents that keep working get, while its controller has a creature to carry it. Before, it read as a bare permanent and Parapet Thrasher took a Chromatic Lantern over Mjölnir. Not one with a static as well (Mace of the Valiant, Skullclamp): what it grants is on the host already. `bot:judge --kind removal` on four equipment-heavy precons (Rebellion Rising, Scions & Spellcraft, Arm for Battle, Growing Threat), 6 seeds: 49 removal decisions, the 2 that differed both from the static-plus-trigger Equipment the narrowed rule leaves out; bot:diff 0 of 11,569. Scenario "shatters Mjölnir, not Chromatic Lantern, with a creature there to carry it".
- **Heroic Intervention no longer cast with nothing to save** (2026-12-08; kept game 68SG2-4 t14) — fixed by 8cfa16b7c, v1 reading indestructible: the rollouts' v1 blockers had blocked and killed the indestructible attacking token, so the spell read as saving it (18.93 against passing's 16.48); they now leave it unblocked and the spell scores 15.22. Checked on the kept game with `.scratch/probe/kept/ask.mjs` at the live clock, on builds before and after.
- **v1 reads an indestructible blocker as surviving the block** (2026-12-08; kept game 745Q7-1 t25, `docs/bot-misplays.md` 2026-12-08) — `declareBlockers`' `damageProofHere` counts indestructible beside prevented damage (rules 702.12b, 704.5g, 704.5h), so a lethal attacker gets the free block from a creature that lives through it, an indestructible attacker isn't read as traded with, and deathtouch isn't read as killing either. Read as dying to its toughness, a 14/14 indestructible Hero token was passed over and Cid chumped a 33/31 double striker in every swing-back the search played, so each line that cast Cid scored 9 under passing and Ojutai's deck sat on four Cids and seven mana. Not the clock, as first thought: it passed at 5 s too. Test in `damage-proof.test.ts`.
- **A hand-size discard keeps the answer to what kills us; the live clock scores the plays that matter first** (2026-12-08; kept games S9HYT-1 t25, RNTCX-3 t30, XTP2N-7 t23; `docs/bot-misplays.md` 2026-12-08) — with an opposing commander one hit from 21 commander damage or the crackback lethal, a discard keeps every removal or answer (`answersToKeep`: v1's order puts them last, the search's candidates keep them, and v1's baseline that throws one away isn't scored); `features.ts`'s `answersAPermanent` reads Beast Within. Under the clock the priority search scores an overloaded spell before the single-target fillings, and, dead to the crackback, creature casts before even v1's pick. Scenarios "keeps Beast Within through a discard to hand size with a commander one hit from 21", "scores Vandalblast's overload before its single targets when the search is cut short" and "scores a blocker before v1's pick when dead to the crackback and the search is cut short" (count budgets, so they replay).
- **Three bot misplays from the December kept games** (2026-12-08; `docs/bot-misplays.md` 2026-12-08) — a trampler is blocked with every blocker left when one chump still dies (`wideBlock` piles them onto the tramplers; kept game 4FW2C-1 t29; scenario "piles its blockers onto a trampler when one chump leaves it dead"); Fated Clash can be cast (`opponentPump` exempts a spell that then destroys all creatures; R5UWA-13, held all game; scenario "casts Fated Clash into a bigger board, sparing one of theirs"); Adapt on a creature that already has +1/+1 counters is wasted (`wastedNow`, rule 701.46a; XTP2N-7 t21, two blockers tapped for it).
- **v1 holds Flurry of Wings with nothing attacking** (2026-12-08; kept game RRFT7-3 turn 31, found by `bot:flags` over the December games) — a spell whose whole effect counts attacking creatures ("create X tokens, where X is the number of attacking creatures") is nothing outside a combat with attackers (`controller.ts`'s `doesNothingNow`, `countsOnlyAttackers`). v2 scored passing higher but ran out of its second and played v1's unscored cast. Tests in `casts-that-do-nothing.test.ts`.
- **Final Fortune is cast only when the extra turn wins** (2026-12-08; capture `2026-11-28-XJUJR-t24-alice`, kept game XJUJR-1) — `bot/extra-turn-win.ts` plays out an extra turn that ends in its caster's loss (Final Fortune, Last Chance, Warrior's Oath, Chance for Glory, Alchemist's Gambit uncleaved): v2 drops the cast when that turn doesn't win, and casts it outright when it does. Gates "holds Last Chance when the extra turn can't win" and "casts Last Chance when the extra turn wins"; the capture, wrong before and right after, gates the live board.
- **A Copy Enchantment with nothing to copy is held** (2026-12-08; capture `2026-11-28-XJUJR-t13-alice`, kept game XJUJR-1) — a copier that entered as itself (`copyOnEnter` and no other ability: Copy Enchantment, Copy Artifact, Sculpting Steel, Mirrormade) counts as nothing in `features.ts` (`blankCopier`), not `otherPermanents` + its mana value; gate "holds Copy Enchantment with no enchantment to copy". The same day eight Slicer captures fixed 2026-11-27/28 were resolved into the gate.
- **Restricted mana is spent first, not last** (2026-12-01; kept game G9TFZ of 2026-11-25, pbToast's Wan Shi Tong deck, whose Séance Board reached 26 soul counters and was tapped four times in 111 turns: Wan Shi Tong, a Spirit, was paid with five Islands beside the Board's nine Spirit-or-instant mana) — `mana-payment.ts`'s `planManaPayment` first plans with the sources whose every option makes restricted mana this payment may spend ahead of the rest (Séance Board, Ancient Ziggurat, Pillar of Origins; not Plaza of Heroes, whose {C} is free), after the group, toll and creature keys, and plans as before where that finds nothing, so no payment that worked fails and no restricted mana pays what it can't. Every payment gets it, the bots' and a player's automatic one. `restricted-mana-first.test.ts`; bot gate 373/373. `bot:judge --kind payments` saw no disagreement (it shadows optional costs, and the planner runs inside the engine for both sides).
- **The engine's own trigger order reads what each trigger adds and reads** (2026-11-30; the user asked whether the auto stack orderer could do better) — `trigger-order.ts` replaces the regex `triggerBoardRole`'s three groups: an ability is walked for what it gives (permanents, P/T, counters, hand, library top, graveyard, life) and what it reads wanting more or less, and a giver resolves before a reader that wants more, after one that wants less, a self-sacrifice last. The old groups put every adder together, so Tifa Lockhart beside Canyon Jerboa came out 3 or 4 power by which was out first, and missed token copies, proliferate, put-onto-battlefield and everything off the battlefield (scry before draw, draw before discard, hellbent, life thresholds). Every bot and every player who doesn't order their own gets it; it's the order the dialog offers first.
- **A commander in hand reads as waiting to be cast, not as out** (2026-11-29; the user, kept game CV5ME of 2026-11-30 UTC: Shaggy's Marang River Regent bounced its own attacking Ureni of the Unwritten, due back in the command zone at the end step from Hellkite Courser) — `land-colors.ts`'s `commanderReadiness` looked for a commander only in the command zone, on the battlefield and on the stack, so one in hand counted its full mana value as if out (Ureni 7 against 1.5 in the command zone, worth more than the 7 damage given up); a commander in hand is now read as the command zone's are, with no tax (rule 903.8), and one in a graveyard, exile or a library as nothing. Today's bot returns two opponents' permanents there; the position gates as a resolved capture on this PC (`captures/resolved/2026-11-30-CV5ME-t13-bob.json`, which git ignores), and `commander-readiness.test.ts` pins the three cases.
- **A second bot:lag round: the static-granting sources kept per mutation** (2026-11-30; 60 random games on fresh seeds, 36 on the tool decks and 24 on the strong decks, no crash or hang): v1's land pick on 108 permanents took 4.6 s, because `staticGrantSources` scanned the battlefield once for each object asked about outside a cache region (one Dancer's Chakrams on the table); it is a `boardScan` now, and the pick takes 1.9 s with the same land. The rest of the flags were the combo search at its 3 s cap followed by the window's own second, a 74 s turn of 156 ordinary decisions (36 priority windows while a stack resolved), and a 35-creature attack's declaration taking 1.1 s to check its defenders.
- **Cheaper combo-search nodes on wide boards** (2026-11-29; Heliod, Sun-Crowned and Walking Ballista on 64 permanents, 5.6 s to 3.5 s, the same line): a static with a layer-4 part and a scope that names its permanents (self, attached, chosen, paired) is asked its scope before the target's layer-4 fold (`staticReaches`), which Imprisoned in the Moon had made run for every permanent in each state's ability-loss scan; and a loop's repeats play each step on the game the search handed them instead of a copy (`played`'s `inPlace`). Still past the 3 s cap (BACKLOG, Bots).
- **The combo search has a clock of its own** (2026-11-29; `bot:lag` timed every decision over 2.5 s in 48 random games at the live clock, six of 2.7-13.5 s, all `comboStep`'s `searchCombos`, which only a count of 600 moves stopped): on the clock it stops at three decision budgets (`COMBO_CLOCK_BUDGETS`, the user's choice of 3 s), and the window's own second follows as before, so those decisions take 2.6-4.0 s; count budgets are unchanged. The Heliod and Walking Ballista win on one of those boards needs 5.6 s and is missed now (BACKLOG, Bots). `combo-lines.test.ts` drives the clock and fails without it.
- **v1's lethal check reads a token stack's attack as one entry** (2026-11-29; `bot:lag`, a new tool, found it: `--pool strong` seed 2, a Krenko stack of 1.9 trillion Goblins, threw "Invalid array length" in `wideLethal`, which pushed one number a token): each attacker is one damage-and-tokens entry and the blockers take the biggest hits off the total, the same sum; `eval-bot-combat.test.ts` fails without it. The rest of what 48 random games found is in BACKLOG (Bots).
- **A Krenko loop under Mana Echoes resolves in minutes, not hours** (2026-11-29; bot:watch seed 100 turn 26 on count budgets, and `bot:diff`'s token decks, seed 2 turn 13, where the heap ran out). Profiled, the cost was the mana pool: one `ManaUnit` per mana, so a 200,000-unit pool had every payment plan `legalActions` makes filter each unit three times (`planManaPaymentOrdered`, `manaUnitCanPay`: 26 s of 46) and every state copy clone it. A pool entry may now be a run of identical units (`ManaUnit.count`, `mana.ts`): `addPoolUnits` makes one for a big add at once (32 or more) or onto a run of the same mana, every read counts through `poolSize`/`poolCounts`, a spend takes one unit off with `takePoolUnit`, and a small pool is one unit an entry as before. Seed 100's turn 26 now ends (the game with it) in about a minute; seed 2's loop reached 2^36 goblins and 27 million mana in 14 entries at a flat 500-800 MB heap, ended by v2's 40-a-turn activation cap — and then the declare-attackers step hung: `combat/company.ts`'s `ableInCompany` tried every declaration size from 1 to the 2.4 trillion goblins. It now checks one interval between each unit's company bounds (the same answer, `test/combat-company.test.ts` against the size-by-size reference on a thousand random tables), and the attack and turn 14 take 4 s. The stacked trigger's instances still resolve one by one with priority rounds — about 400 a second now, and no bot sends `forAll` (v2 answers the "may add mana" unsearched, `freeManaOffered`), so no shortcut was needed. `test/mana-pool-runs.test.ts`; engine suite, typecheck, gate 398/398, `bot:diff` 0 in 11,560 decisions (bench decks) and 0 in 6,885 on Krenko, Lathril, Edgar, Giada seeds 1 and 3-6; seed 2 shadowed from turn 13 (`.scratch/probe/shadow.mjs`, origin/main asked at every decision): 3 in 161,392, all at the loop's end with 31 million mana in one run, which the old build reads as one unit and so passes or picks a {2} ability. MTG_CACHE_CHECK fuzzer 16 games at 4 players and 30 at 2 (seed 23 past the 60 s timeout under the check, the same 97-turn game on origin/main, slower).
- **Wide boards: fewer searches, cheaper combat simulations** (2026-11-29; the user's goldfish bench, Bracket 4, seed 100 on count budgets, Krenko's turns running to minutes). Profiled, the time was not the attack climb (Krenko's 40-goblin attack took 2 s) but windows searched over and over: v2 now skips the search for a plain "you may add mana" (`freeManaOffered`; Mana Echoes asked it ~170 times at 3 s each), passes again on the same trigger again with its own side unchanged (`holdPass`; a stacked trigger object resolving one token at a time had Etali search every instance), and activates a {T}-only ability again while the stack it was chosen on is still resolving (`activateAgain`; Krenko untapped by Thornbite Staff, 22-36 s a search). Combat itself: the blockers offer is built in one computed-value cache region (`decisions/blockers.ts`, each blocker-attacker pair had folded both creatures afresh), `damageThrough`'s blocker usefulness is counted once instead of in every sort comparison (`combat-math.ts`), and colour-setting statics are a per-mutation `boardScan` (`characteristics.ts`). 100 attackers against three players of 30: attack 10.7 → 5.2 s, blocks 8.2 → 4.1 s, the turn 29 → 15 s; 50 against 3×15: 7 → 5 s. `bot:diff`: 0 disagreements in 11,560 decisions (bench decks) and 4,578 (Krenko, Lathril, Edgar, Giada); gate 398/398; `test/bot-repeated-windows.test.ts`. The Krenko loop that remains is the engine's (BACKLOG, Bots).
- **A free "you may cast" is judged by what the spell does** (2026-11-29; kept game YHMMB, Narset declining a suspended Ancestral Vision, which the user took for time counters not shown) — `cast-now` with `ask.free` is played out to the `"stack"` horizon, not through the other players' turns, whose single playout per answer differed by more than three cards; scenario "casts Ancestral Vision as its last time counter comes off" (gate), `docs/bot-misplays.md`.
- **No life paid into an opponent's ping in answer** (2026-11-29; a watched Bracket 4 game: Liesa paid Aetherflux Reservoir's 50 down to 2 for 50 damage her Bloodthirsty Conqueror would give back, and Y'shtola's Teferi's Protection pinged her out with the gain on the stack) — `combat-math.ts`'s `noncombatReach` and `eval-bot.ts`'s `paysLifeIntoPing`, in the search, a turn plan's replay and a combo line (`docs/bot-misplays.md`).
- **A mana Aura goes on the smallest creature** (2026-11-29; the user, room CHH2A: Karametra's Favor on a 10/10 Eldrazi beside two 1/1s) — `target-polarity.ts`'s `tapGrantValue` ranks an Aura that gives only a {T} ability least worth first, creatures that can't tap yet last (`docs/bot-misplays.md`).
- **Screaming Nemesis's damage goes at the life-gain player** (2026-11-28; a friend of the user's: it "tends to point the damage at creatures first") — the trigger was aimed as a burn spell is, and its rider ("they can't gain life for the rest of the game") was worth nothing. `target-polarity.ts`: `pendingTargetStopsLifeGain` reads the rider off the trigger, and `lifeGainWorth` prices an opponent's life gain (3 for each permanent of theirs that gains life or has lifelink, up to three, and a quarter of what they're above their starting life, up to 6); v1's `chooseTargets` adds it to a player's `targetValue`, v2's `aimPremium` at 0.25 points a point (`bot/aim.ts`, sized on the scenario's gap of 0.65). Two gating scenarios: the life-gain player over a 2/2, and the 2/2 when no one gains life.
- **A held spell is given up only when cleanup would really discard it** (2026-11-28; the user) — the holds for removal, counters and bounces at too little, a clone with nothing to copy and a too-small X all switched off with any hand past seven, on any player's turn and whatever else could be played, so a good spell went at a poor target to save a worse card. `controller.ts`'s `discardedIfHeld`: only on our own turn (rule 514.1), the hand counted as it will be at cleanup (less a land drop still to come and the cheapest spells the mana we have pays for), and only when the held card is one cleanup's own choice (`leastUsefulTo`) gives up. Against the player's real maximum hand size (Reliquary Tower, Thought Vessel, an opponent's Gnat Miser): the read moved out of `Game` into `max-hand-size.ts`, which cleanup and the bots both call.
- **A stolen Mana Vault makes no mana, a stuck one counts what untapping costs, and Cyclonic Rift waits for more than a one-mana rock** (2026-11-28; kept game MDNZC, Bracket 4 decks, two captures resolved) — Opportunistic Dragon took an opponent's tapped Mana Vault over another's Fellwar Stone: the evaluation read a permanent's mana off its card even after it lost its abilities, and counted a tapped Vault at half its three mana, and in full in `earlyMana` (`features.ts`: no text read for a permanent `hasLostAbilities`; `stuckManaShare` is none for a rock whose own untap costs more than it makes, Vault and Grim Monolith, still half for Basalt Monolith; an opponent's stuck mana off their `earlyMana`). And Oloro spent Cyclonic Rift, not overloaded, on an untapped Vault with Fellwar Stone in hand: `controller.ts`'s `bouncesTooLittle` holds a one-target bounce from an opponent's permanent of no more mana value than the spell (not a token, commander, attacker, one with counters or attachments, or with anything on the stack).
- **A cycling land kept while the deck is short of lands, a mulligan that reads colours, and a kill that scores as one** (2026-11-28; kept game 25ATN, two captures resolved) — Contaminated Landscape was cycled on three lands, the Jace seat's only way to a second white source (`controller.ts`'s `cyclesNeededLand`, under seven lands out and in hand, dropped from v2's candidates). The opening-hand scorer counted a spell as a play whatever colour the hand's lands made (`mulligan.ts`: a play now needs its colours among the lands' and ramp's, `land-colors.ts`'s `cardManaColors`, fetches included). And finishing an opponent on 2 life scored below leaving them, their leaving raising the average of the opponents left, so Captain America's Shield went on Nick Fury rather than the Captain whose attack would kill Breya: `PlayerState.lostOnTurn`, and `scoreOutcome` counts a seat put out this turn or last in the average (`EvalOutcome.fallen`).
- **A hand of four lands with Sol Ring and a Talisman is kept, and a held clone waits from a hand of seven** (2026-11-28; two kept games) — the mulligan scorer counted rocks as more lands, so 4 lands + Sol Ring + Talisman scored as a flooded hand and was mulliganed (YHMMB): ramp now fills in sources only up to four (`mulligan.ts`, `scoredSources`). And the holds for a clone with nothing to copy, a one-for-one spell or Aura, and a too-small X switched off at seven cards in hand, though cleanup discards only past seven: Deceptive Frostkite was cast as a 1/1 from a hand of seven (AHNJP); `FULL_HAND` is now read as past seven (`controller.ts`).
- **Loop shortcuts: "repeat this loop N times" (rule 732.2)** (2026-11-28; the user approved building it) — a player marks a loop (Game menu, "Mark loop start"), plays it once, and proposes repeating it; each other player accepts or stops it after some repeats; the engine replays it inside one input. Bots accept, and a bot's combo line takes its cycle as a shortcut. `engine/src/shortcuts.ts`, `decisions/answer-shortcut.ts`, `client/src/ui/LoopShortcut.tsx`, `docs/plans/loop-shortcuts.md`.
- **Demonic Consultation names the missing combo piece, and a forced sacrifice keeps the pieces** (2026-11-28) — `EvalBotController.chooseCardName` names the piece a decisive combo waits on where the dig is as safe for it as for its usual pick; `keepPieces` swaps a piece out of a sacrifice decision (an edict, an exploit) as it does a discard. `docs/plans/combo-lines.md`.
- **Combo lines for any deck, and the pieces before the combo** (2026-11-28; the user: scan the decks players import, so a bot handed the seat uses their combos) — the whole Spellbook table (`engine/data/spellbook-combos.json`, 115,662 combos) read by the server's shards from disk and fetched by a browser's room worker, a bot taking out its own deck's (`EvalBotOptions.comboTable`); a loop that can't win this turn played for its board when well ahead; a move that starts an unstoppable loop that never wins left out (Polyraptor beside Marauding Raptor); tutors fetch a decisive combo's missing piece, discards keep the pieces, and an opponent's assembled decisive combo takes the removal. `docs/plans/combo-lines.md`, second step.
- **The bots play a combo Commander Spellbook lists to the win once its pieces are assembled** (2026-11-28; the user: "use commander spellbook or edhrec to imbue the bot with combo lines") — `bot/combo-lines.ts` over `combos.generated.ts` (92 combos the bots' decks hold, `npm run gen:combos -w engine`): a search for a cycle of piece moves (mana abilities and answers to our own spells included), repeated on a copy until it wins, then replayed; off the decision's clock, count-bounded. On the strong decks' 66 combos, set up with their prerequisites, v2 won 23 boards before and 34 after, none lost (Kiki-Jiki + Thornbite Staff + Bombardment or Sharpshooter, Dualcaster Mage + Twinflame and its three kin, Umbral Mantle + five mana creatures). `docs/plans/combo-lines.md`.
- **The other six of the Slicer notes** (2026-11-28; the same friend's notes, `docs/bot-misplays.md`, which says under each what is left) — (1) **a planeswalker that stays to work keeps its last counter**: the search doesn't take the last loyalty off one with no ability that adds loyalty and something it does by staying (`features.ts`'s `staysToWork`, 34 of the pool's 329), short of an opponent it kills (`spendsLastLoyalty`); Jeska, Thrice Reborn went on −1 for a Birds of Paradise the turn she was cast. (2) **A utility land pays last among equals**: `ManaSource.otherUse`, a `{T}` ability that isn't a mana ability, ranked in the payer between the hand's need for a source and "fewest colours", for every player's auto-pay; Homeward Path was tapped before every Mountain. (3) **A flash permanent its own upkeep sacrifices counts for nothing lasting** (`gone-at-end-step.ts`'s `goneAtOwnUpkeep`): Smoke Bomb was cast on turn one with no creature anywhere, and is now cast in answer to a spell aimed at a creature. (4) **A pump with a damage keyword riding it waits for blocks too** (`damageKeywordRider`; `onlyUntilEndOfTurn` reads a conditional): Built to Smash. (5) **Maze of Ith untapped is worth something** (`shields`, weight 2.5: a permanent that taps to answer an attacker, there for the next attack on us): no more untapping its own attacker after damage. (6) **A spell that changes a spell's target is an answer** (`isAnswer`, 22 more cards): Untimely Malfunction is held for the `answers` reserve and not spent on a mana rock. Seven gate scenarios and five tests.
- **Slicer's Vehicle side goes at an open player** (2026-11-28; a friend's notes on the bot playing their Slicer deck, the costliest of ten, `docs/bot-misplays.md`) — the Vehicle converts only by dealing combat damage to a player, and seven times in 19 kept games it was sent at the one player with a blocker, whose death scored more than converting: the front face read as the same body with 2 more toughness. A creature handed round the table is now a value engine for its owner (`features.ts`'s `roamRate`, in `valueEngines`): its combat damage, twice with double strike, on each opponent's turn, at four life a card under the engines' cap, and nothing with one opponent left. A round played out from the kept position was 20 points apart. A gate scenario, failing without it.
- **Help for a permanent of ours another player holds** (2026-11-28; the same notes) — Welding Jar stayed out while a Slicer handed over for the turn was destroyed: `opponentPump` dropped "regenerate Slicer" as help for an opponent's creature at home, and `rankTargets` ranked it last, behind the holder's mana rocks. `handed-round.ts`'s `lentOut` (ours, held by another until end of turn or by a hand-round) is ours for a helpful slot in both and in `onlyWrongSide`; one attacking us keeps the old rule. A gate scenario on the kept game's board, failing with `opponentPump`'s half taken out.
- **A sacrifice that makes mana is mana to the bots** (2026-11-28; the same notes) — Skirk Prospector was cast in 5 of 53 kept games and never sacrificed: the payer leaves an untapped "sacrifice: add mana" ability to the player, so the spell it pays for was never a legal cast. `handManaLine` takes a third kind of source by hand (`sacrificesFodderForMana`): Skirk Prospector, Phyrexian Altar, an Eldrazi Spawn's own, while the fodder is a token or a creature card of mana value 1 or less and no commander, after the land drop, and for a spell bigger than any castable without it (a decision diff on the first cut had Edgar Markov feeding Phyrexian Altar with a land still in hand). Four gate scenarios (the Prospector, a token to the Altar, a four-drop kept off it, the land played first).
- **Our own turn's moves are scored with the swing back** (2026-11-27; `f78cec7e8` and the commit that made it the default) — a move that clears the board or sets up an attack was scored as our turn ended, with none of what the opponents' turns then do: Edgar Markov cast Olivia's Wrath over Bloodthirsty Conqueror and fell to 2 life. `rolloutSwingBack`, on unless `false`: from the board each rollout or planned line leaves, the turns of the opponents aimed at us (attacked us within the last round, or the only one left) are played, once per board, and what they change in the evaluation is added to the move's score (`EvalBotController.swingBack`). The gate 350 of 350 at counts and at the live clock; `bot:judge --kind priority` over 24 games, 39 moves changed, 15 better, 11 worse, 13 even, net +151 points; 1.14-1.26 times the decision time at four players on counts. `docs/plans/bot-next-steps.md` 1c.
- **A batch of pings stops at lethal** (2026-11-26; found by `bot:flags` and caught with `--keep` after the user asked to keep hunting) — v2's batch of one activation repeated "while its target is legal", which it stays until the first ping resolves: five Skarrgan Hellkite pings at a 5/7, the first fizzling. `lethalAlreadyStacked` stops it once the pings on the stack are lethal. A gate scenario, failing without it.
- **v1 holds a cast that would do nothing** (2026-11-26; found by `bot:flags` in the kept games) — Mox Diamond with no land card to discard, Backdraft when no opponent has cast a sorcery this turn: `doesNothingNow`, a hold in `wouldCast`, read off the definition (a self enters-replacement that discards a card of a kind not in hand; a `choose-opponent` whose `whoIf` no opponent fits); and Deflecting Swat and its kin held with nothing on the stack that has a target, and aimed only at what has one. Gamble with an empty hand held too (the user, from a live game). `casts-that-do-nothing.test.ts`.
- **A copy of our own legend for its enters trigger** (2026-11-26; the user, from a live game: "etali stole a copy spell but didn't copy etali") — v1's `chooseCopy`, which v2 takes when its search runs out of time, never copied a legend of its own; now it does when the copy's enters trigger (`entersAgainWorth`) beats the best other copy, as Etali, Primal Conqueror's free spell from every library does. `copy-own-legend-etb.test.ts` (fails without it) and a gate scenario; `docs/bot-misplays.md` has why, and why the same game's Etali into Rule of Law was not a misplay.
- **v2 searches "you may cast"** (2026-11-26; after a live Pantlaza misplay, the user asked which decisions v2 skips) — a discover, cascade or other free cast was v1's answer, which casts whatever it can: about 1,500 such answers in the 204 kept games of 2026-11-22 to 26. Now an offer of instants or sorceries is searched: each card cast as v1 builds it, each land played and declining, played out (`castNowCandidates`, `castNowAnswers`). A free permanent stays v1's cast: searched, the first cut declined Titania, Overlord of the Hauntwoods and Topiary Stomper on two shallow playouts each (`bot:diff` on cascade and discover decks), and a Monstrous Vortex chain took 3 s a cast. Scenarios: a cascaded Pyroclasm onto its own board declined (fails without the search), a cascaded Bolt with a target still cast, a discovered creature cast free, the Pantlaza/Deflecting Swat board. Still v1's: trigger order, combat damage among blockers, mulligans, and every decision inside a rollout but "you may" and "you may cast".
- **Four more Bracket 4 averages: Grand Arbiter Augustin, Etali, Zur, Liesa** (2026-11-26; the user: "a few other commanders I'd like to test as bracket 4 average decks"). EDHREC's average Bracket 4 lists for Grand Arbiter Augustin IV, Etali, Primal Conqueror, Zur the Enchanter and Liesa, Shroud of Dusk, every card already in the pool, are in `STRONG_DECKS` (`data/edhrec-average-decks.json`, `gen-strong-decks.mjs`). Benched against three Bracket 3 decks on the live clock, 24 games each: 7, 6, 10 and 11 wins, 34 of 96 (35%), inside the first seven's 6 to 13 (`docs/plans/strong-bot-decks.md`, "Four more averages").

- **A counterspell isn't cast for what casting it triggers** (2026-11-25; the same player's report, "Y'shtola firing off counters as soon as she draws them"; what the entry below left): with Y'shtola, Night's Blessed out, Force of Will with a card pitched, Fierce Guardianship and Rewind went at a Cultivate and a Harmonize that the same board without her let by, her trigger's 2 at each opponent outscoring the card and the `answers` reserve. v2 now plays a counterspell out once more with our own triggers from the cast taken off the stack (`simulateWithoutOwnTriggers`) and leaves it out when that bare cast scores no better than passing (`castForItsTriggers`), unless the triggers end an opponent. On twenty boards the answer with her out is the answer without her. Three gate scenarios. `bot:diff` against a876bb699 on Y'shtola, Krenko, Edgar Markov and Pantlaza: none of 11,736 decisions over six games, so it is shown on boards and not yet in a game (Y'shtola cast one counterspell in three watched games). `docs/plans/bot-effect-knowledge.md`, "Waiting for the later window"; removal cast for a trigger is in `BACKLOG.md`.
- **Instant-speed actions wait for the later window** (2026-11-25; a player's report of the Bracket 4 decks: the bots act "immediately", Krenko tapped in the upkeep before the Goblins were cast, counterspells fired at the first spell, removal spent on what wasn't yet a problem): all three came out on boards. `holdsManaForMain` now holds an ability at any cost, not only mana, in our own upkeep and draw step and in our main phase over our own triggers (Krenko, Mob Boss over Impact Tremors' trigger with a Goblin still in hand); `removesTooLittle` holds an instant from a creature with no ability (`plainBodyWorth`) below a Craw Wurm that isn't attacking us while any opponent holds a card (`INSTANT_REMOVAL_FLOOR`; Swords to Plowshares and Anguished Unmaking went at a Centaur Courser in the bot's own main phase), the attacker exception now for one attacking us, and holds a counterspell from such a creature spell below a 4/4 for five (`COUNTER_BODY_FLOOR`; Force of Will with a card pitched went at the same Courser); v2 still removes the blocker in the way of a kill (`clearsTheWayToKill`, a `mustKill` candidate). Seven gate scenarios. `bot:diff` against 172c2495f: 4 of 10,225 decisions over six bench games (a fetch land cracked in the main phase, not the upkeep) and 8 of 7,601 over four games of Y'shtola, Krenko, Edgar Markov and Pantlaza, every one Krenko left untapped in his upkeep or draw step, in three games of the four; no removal or counterspell moved in either, as three watched games suggested (ten such casts, none at a plain body). A counterspell cast for its own cast trigger (Y'shtola) is the entry above; what isn't built is in `BACKLOG.md` ("Waiting for the later window"): the other instants that could wait for the end of the turn before ours. `docs/plans/bot-effect-knowledge.md`, "Waiting for the later window".
- **A permanent put into its owner's library is removal; a token copy isn't made of our own legend** (2026-11-25; pbToast's notes on the same game G9TFZ, their Wan Shi Tong deck played by a bot): `target-polarity.ts` read `put-on-library` as help, so Wan Shi Tong, All-Knowing's enters trigger tucked the bot's own Deceptive Frostkite, and casting it scored badly enough that it sat in the command zone from turn 25 to 105; it now reads as harm (decisive), and as help only for a slot whose spec is a card in a graveyard, exile or a hand (`cardOffBoard`, the specs passed to `slotPolarities` / `slotStrengths` wherever a caller has them). Asked again at turn 71 it's cast, aimed at an opponent's best permanent. And v1's cast targeting (`toCastSpell`, `offerCopySlots`) leaves our own legends out of a `create-token-copy` slot while anything else can be copied: Echocasting Symposium's free copy made a legendary Sakashima the Impostor every turn for sixty turns, one of the two dying each time, with Fatespinners to copy (`chooseCopy` reads "legendary" through `supertypesOf` now too, as Sakashima's copy exception makes it). Tests: `target-polarity.test.ts`, `bot-copy-legend.test.ts`.
- **Fatespinner's choice priced by the turn it leaves** (2026-11-25; the user's friend's game G9TFZ, "the bot was acting a bit weird"): three bots under a clone deck's Fatespinners skipped their own main phase 42 times in 74 choices over 111 turns, holding lands and full hands, and under two often lost two phases (Combat, then Main). A decision rollout passes our own seat, so a skipped main phase or combat cost nothing there and the draw step was the only answer with a price. `byTheTurnItLeaves` now takes any `choose-modes` in our own turn before combat, not only payments, and `restOfTurnValue` prices an answer that leaves no main phase by the turn played out to its end. Asked again at every one of the game's choices on the live clock: Main 16 (mostly a second Fatespinner after the first took Main), Draw 50, Combat 8. The answer is resolved with our own rollout seat answering what it asks (`selfInRollouts`), not the passive stand-in, which took nothing from Springbloom Druid's "up to two basic lands" and read the sacrifice as a loss (found by `bot:diff`; payments had the same flaw). Gate: "doesn't skip its main phase to Fatespinner…", "skips the same step for a second Fatespinner" and "sacrifices a land to Springbloom Druid for two basics", each failing before.
- **Jace, Multiverse Architect's −3, and a deal of hidden cards that wasn't one** (2026-11-25; the user: "the bot is not using that ability over multiple turns", `docs/bot-misplays.md`): the deal's hash (`bot/determinize.ts`) had no final mixing, so the same cards came first turn after turn (Dack Fayden, Helping Hand the first creature in 42 turns of 200, three times his share), and v2 read Jace's −3 as Dack's giveaway each time. It now ends in murmur3's finaliser. A move that reveals from our own library is weighed over five deals of it, judged by the median (`typicalDeal`, `withHiddenCards`' `ownLibraryDeal`), in the one-move search and later in a turn plan's line (`TurnPlanHooks.redeals`). The `libraryTop` feature forgets remembered places after a shuffle in the line (`LibraryTop.since`), which the new deals showed. Gate scenarios "aims Jace, Multiverse Architect's −3 at a token, whatever the deal of its library" and "makes a token for Jace, Multiverse Architect's −3, then uses it".
- **Bracket 4 is averages, not other people's decks** (2026-11-25; the user, after a friend raised it: "we shouldn't use people's decks without permission", then "remove all 8 and add all except atraxa"). The eight decks copied from Archidekt on 2026-11-09 (public and credited, never asked for) are out of `STRONG_DECKS`, with their lists (`engine/data/archidekt-decks/`); in their place, EDHREC's average of the Bracket 4 decks it lists for seven of the same commanders (Krenko, Edgar Markov, The Ur-Dragon, Y'shtola, Lathril, Giada, Pantlaza: `gen-strong-decks.mjs`, `data/edhrec-average-decks.json`, named "Edgar Markov (Average)", every card in the pool). Ureni (the user's own) and The First Sliver (pbToast's) stay: both gave their word, and a test now holds the pool to players who did. Benched first, one Bracket 4 deck against three Bracket 3 decks on the rooms' clock, 24 games a deck with the same seats and opponents for both: the averages won 72 of 192 (38%), the Archidekt decks 63 of 191 (33%), an even share being 25%; Atraxa's average won 4 of 24 and was left out (`BACKLOG.md`). Giada's and Edgar Markov's entries in `deck-bias.ts`, written from those two decks' builders' guides, went too, with their eight gate scenarios and the `lifeGoals` field only Giada's used; the averages hold none of the cards they priced. A bot on an average has a character's name, the deck lists say "EDHREC average" where a player's deck says "by" its creator, and the About page's section is "Bracket 4 decks", each average linked to its EDHREC page. This also closes the backlog's "the About page doesn't say how a creator can have a strong deck removed": no deck is here without its builder's word. `docs/plans/strong-bot-decks.md`.
- **Multiverse Reforged joins Bracket 2** (2026-11-24; the user: "check how the multiverse reforged precon can fit in the power level of the bracket 2 decks", then "add it to the bracket 2 list") — the Jace, Multiverse Architect precon (`FRC`, four colours) moved from the tooling precons to `SAMPLE_DECKS`, so Bracket 2 bots are dealt it and players see it among the starter decks, with its own printings (`gen-starter-printings.mjs`). Not on the bench, and with no upgraded deck, so the bots' benchmarks and Bracket 3 are unchanged. Measured first beside the fourteen at the live clock (`deck-winrates.mjs --pool precon --with "Multiverse Reforged" --budget 1000`, both options new, 70 games, stopped there at the user's word): 7 wins in 17 games, third of fifteen behind Reign of Dragons (10 of 20) and Draconic Destruction (9 of 20), games as long as the rest. On paper it is Bracket 2 too: no Game Changers, mass land destruction or extra turns, salt 0.33 (the field 0.25-0.40), the most top-heavy curve with Temur Roar (4.05 nonland average). Taken out of `data/tooling-precons.json` by hand: a rerun of `gen-tooling-precons.mjs` would have brought 76 other precons in with it.
- **The cards on top of the bot's library that it knows are worth something** (2026-11-24; the backlog's Lathril lead (a), which also lay under the Sylvan Library and scry items). A card on top counted only as one of `library`'s 0.05 a card, so a scry's answers tied unless the draw came inside the rollout (v1's rule stood), and Sylvan Library's keep-the-best-of-three scored exactly as declining. A new feature, `libraryTop` (weight 2, `features.ts`'s `libraryTopWorth`): each of the first three known top cards at 0.75, 0.5 and 0.25 of how far its `hand-worth.ts` quality is from an average card of the rest of the library, counted only past a margin of 0.2. Known is remembered where the decision began (`withLibraryTop` around `EvalBotController.act`, the run `knownEnds` gives) or moved since (put back, found and put on top); a remembered card under an unknown one reads as a shuffle. The average is read against the leaf's own hand, since a land's quality depends on whether one is in hand: read against the root's, Deadly Dispute's two drawn Wastes made the Wastes on top look worse and the gate's "sacrifices a 1/1 token to Deadly Dispute" failed. Two versions dropped on the way: pricing every top card as the planning state dealt it (one sample decided a scry), and no margin (`bot:diff`'s only three disagreements were scries that bottomed Multani, Yavimaya's Avatar, Archmage Emeritus and Sylvan Reclamation with five or six lands for a chance at a land, because a land reads 1.25 while the hand holds none and lifts the average). Final `bot:diff`: 0 disagreements in 10,334 decisions over six games; gate 352/352, no slower. Gate scenarios "scries a Grizzly Bears away when the library under it is bigger threats" (failing with the weight at 0) and "keeps a Shivan Dragon on top when the library under it is smaller cards". Champions carry the weight at 0.
- **An edict chosen by the bot alone takes its least valuable creature; a Callous Oppressor's type spares its own creatures; Wood Sage names the dearest of a tie** (2026-11-24; the user: "explore the bot issues listed in the backlog", the small wrong-direction choices first). (1) v1's `votePermanent` gave up the first permanent listed when only its own were eligible: Imperial Edict took a Craterhoof Behemoth over Llanowar Elves. A `vote` one player alone makes (`who` `"you"` or a target) is now ranked as a target of its `for-each-voted` follow-up (`loneChoiceFollowUp` in `controller.ts`: a `destroy` is `harm`, so our least valuable). v2 searched it right already; v1 is what a rollout's seats play. Test `bot-vote-permanent.test.ts` (failing without the fix), gate scenario "gives an opponent's Imperial Edict its Llanowar Elves". Malik's two-chooser vote is left, and may not have been a misplay (`BACKLOG.md`). (2) Callous Oppressor's opponent named the board's commonest type (`suggestedCreatureTypes`), which was the Oppressor's controller's Goblins beside its own Shivan Dragon; v1 (and v2 through it) now names the type covering the most value among its own creatures. Gate scenario "names its own creatures' type for an opponent's Callous Oppressor", failing without it. (3) The `own-library` name suggestion (Wood Sage, Desperate Research) broke a tie in copies held alphabetically; in a singleton deck every name ties, so it now takes the dearest (`card-names.ts`; test in `name-after-hidden-search.test.ts`, failing without it). Checked and already right on today's build: Head Games and Jester's Mask hand the victim their worst cards (v1's `leastUsefulTo`, v2's baseline; gate scenario "hands Head Games' victim the worst cards"), and v1 exiles every creature for Sutured Ghoul.
- **Teferi's Protection waits for the attack** (2026-11-24; the user: "analyze the next worse deck", Y'shtola at 4 wins of 24) — v2 cast it in the upkeep of the first opponent with creatures, at 30 life as at 10: its rollout showed the attack coming, and with the Protection cast that attack went at someone else and the card was gone. v1 had held it for an opponent's spell or attack since 2026-11-14 (`holdsOwnPhaseOut`); v2's own candidates never asked. They do now, and the attack has to be one at us or a permanent of ours. On boards it is cast as the attackers are declared at it, lethal or not, and their attack is spent. Gate scenarios "holds Teferi's Protection until an attack is declared at it" (failing without the fix) and "casts Teferi's Protection when a lethal attack is declared at it".
- **Mass land destruction is held for a board that is ahead** (2026-11-24, found in the same trace: the games Lathril lost beside Giada) — Giada's bot cast Ravages of War on its fourth turn with no creature out and a hand of four- to seven-drops, and everyone sat on a land or none for the rest of the game. "Mine less theirs" counts three opponents' lands against one of ours, so the search cast Armageddon whenever it could: with an empty board, and with one 2/2 against three Craw Wurms. `holdsLandWipe` (`controller.ts`, v1's cast filter and v2's candidates) holds a `destroy-all` of lands that takes our own unless our creatures are 6 power together and more than any one opponent's; behind Avacyn (our lands survive) it is never held. Gate scenarios "holds Ravages of War with no creature out" (failing without the hold) and "casts Armageddon from ahead on the battlefield".
- **A tutor to the top of the library is cast again** (2026-11-24; the user: "trace some errors in the deck with the lowest documented winrate", Lathril at 1 win of 24) — Worldly Tutor was castable and uncast at the end of five of Lathril's turns in twelve games, once two turns round on 6 and then 3 life. `holdsTopTutor` keeps such an instant for the end of the turn before ours, and at that window v2's search scored the cast as a card lost (24.6 to 22.9) and passed: the evaluation prices a tutor into the hand (`hand-worth.ts`), and a card on top of the library not at all. So Worldly, Vampiric, Mystical and Enlightened Tutor were never cast, in any deck, since the rule that cast them went on 2026-11-10 (`isCantripDue`). `isTopTutorDue` (`controller.ts`) makes it one of the search's due plays at that window (a sorcery's in our own main phase), and the find is ranked as a tutor's into hand is. Gate scenario "casts Worldly Tutor at the end of the turn before its own, for the creature its hand wants", failing without it.
- **A free "you may" that untaps our own land is taken** (2026-11-24, the same games) — Elven Passage's "You may behold an Elf. If you do, untap that land" was declined: `effect-worth.ts` read `untap-all` as nothing, the tie went to declining, and the land a fetch had just found stayed tapped with a three-drop in hand. Priced now where the filter says the permanents are ours or the effect's own (Vitalize too). Gate scenario "beholds an Elf to untap the land Elven Passage finds".
- **Giada and Edgar Markov play their builders' guides, as far as the guides helped** (2026-11-24; the user: "the same treatment to the other strong decks as we gave to my friend's", with the two guides there are) — each guide was first tried point by point on boards, and most of both the bots already played. **Giada** (`deck-bias.ts`): Test of Endurance is cast for the life it would read and the life over 50 kept for it (`lifeGoals`, new: a life total that wins while a named card is out, 40 points from 50 life), and Hall of Heliod's Generosity puts a dead Test back (`cardWorth`); three gate scenarios; 9 to 17 wins of 48 with the entry against 5 without. **Edgar Markov**: Bloodchief Ascension, Authority of the Consuls, Impact Tremors, Grave Pact and Dictate of Erebos are cast ahead of another creature (`cardWorth`, five scenarios), which benched neutral (10 of 48 against 10 and 12); the guide's opening hand (two lands and card draw) was built two ways and taken out, having cost the deck games (4, 6 and 8 of 48). `docs/plans/deck-biases.md` has both tables and the bench; seven strong decks still have no guide (`BACKLOG.md`).
- **Gemstone Mine's counters are spent on the spell they finish** (2026-11-24, found watching The First Sliver's deck: five lands with the Mine among them, two five-drops, Monstrous Vortex out, and a turn passed) — three faults in `controller.ts`. `toActivateAbility` dropped an offer's `manaColors`, so a Mine tapped by hand made white whatever was asked; `handManaLine` tried a source's first way alone, then the same source twice; and the look aheads that count casts (`lookAfterPlay`, `payLifeForUntapped`) counted the payer's alone, which leaves a counter cost to the player. Now each by-hand source is tried in each of its ways (`byHandLines`, eight looks at most), a land the payer casts nothing from and a shock land whose casts come out even are asked what by-hand mana would finish (`byHandCasts`), and v2 keeps a shock-land payment made for such a spell (`paidForByHand`). Gate scenarios "taps Gemstone Mine for the colour its spell needs" and "pays a shock land's life for the spell Gemstone Mine finishes", both failing without the fix on v1 and v2. What it left is in `BACKLOG.md`.
- **A mana rock that doesn't untap is untapped with spare mana** (2026-11-24; the user, from kept game B8NWK: "not untapping basalt monolith on opponent's endstep", then "build the fixes") — the bot tapped Basalt Monolith on its fifth turn and left it tapped to the end, a seven-mana Boonweaver Giant in hand: "{3}: Untap this artifact" scored the same as passing to the last digit, the evaluation counting a permanent's mana tapped or not. A tapped permanent that doesn't untap by itself now counts half its mana in `nonlandMana` (`features.ts`'s `STUCK_MANA_SHARE`; Basalt Monolith, Grim Monolith, Mana Vault), 0.75 for the Monolith, so the untap is taken wherever what pays for it untaps anyway. On the live board it untaps with Voltaic Key in the end step before its turn, and from the game's turn 24 and 28 positions it plays both Keys at the Monolith and casts the Giant. Gate scenarios "untaps Basalt Monolith before its own turn, with lands that untap there anyway" (fails with the share at 1) and two for Mana Vault's upkeep payment, which didn't move (`docs/bot-misplays.md`, `docs/plans/bot-effect-knowledge.md`).
- **The First Sliver's deck, on its builder's third list** (2026-11-24; the user: "My friend has updated his list again") — 15 cards changed in pbToast's "Prince Rupert's Packed Penthouse" (`houseStrongDecks`, `sample-decks.ts`): eight original duals and seven creatures out; the eight Turbulent lands, Gemstone Caverns, Boseiju, Sliver Queen, two more Overlords, Summon: Titan and Magma Opus in. Monstrous Vortex is still the commander's only cascade hit, so the bias is unchanged. Benched as the second list was (the Ur-Dragon, Giada and Ureni decks, the rooms' clock, seeds 1-24): 17 of 24 seated first and 13 of 24 last, 30 of 48 as before (`docs/plans/strong-bot-decks.md`).
- **The First Sliver's deck plays its builder's plan, on his second list** (2026-11-24; the user: pbToast's updated list and his guide, built "with the same method used for the sultai arisen deck") — the list swapped (26 cards), and the guide made the deck's bias (`deck-bias.ts`), which gained two kinds: `cardWorth`, a named card's worth to its deck by zone (Monstrous Vortex 20 on the battlefield, 10 in hand, 4 in the library, 1.5 in the graveyard; Astelli Reclaimer and Colossal Skyturtle 3 in hand; Mistveil Plains 1.5 on the battlefield), added to the deck's own score, and `mulligan.minLands` (4). With `commanderTax` at 12 and mill aimed at itself, the bot keeps four-land hands, casts the commander for the cascade and not again with the Vortex out, puts a dead Vortex back with Mistveil Plains or takes it back with the Skyturtle, holds the Reclaimer, and fetches the Plains. Nine gate scenarios, each part of the entry held by one that fails without it; `deck-bias.test.ts`, `mulligan-policy.test.ts`. On the rooms' clock against the Ur-Dragon, Giada and Ureni decks it won 30 of 48 (18 of 24 seated first, 12 of 24 last) and 21 of 48 without the bias, where the first list had won 5 of 19. Not built: removal aimed at combat disruption first (`BACKLOG.md`). `docs/plans/deck-biases.md`, `strong-bot-decks.md`.
- **`bot:losses --budget MS|live`** (2026-11-24; the user: "a reasonable clock limit for bench games so they don't hit a time limit") — each decision on a wall clock (`live` is the rooms' 1000 ms), so a bench of slow decks finishes: The First Sliver's 24 games took 18 to 44 minutes each on count budgets with five unfinished at 45, and four minutes for all 24 on the clock. A clocked seed doesn't replay move for move, and a flagged loss's `bot:watch` line carries the budget.
- **A counter is never aimed at a spell it can't counter** (2026-11-24; the user: the strong Y'shtola deck "used a force of will on an uncounterable spell") — found in kept game TCZDM: Force of Will at a Dragonlord Dromoka, out of time, v1's cast unscored. `countersNothing` (`controller.ts`) reads the spell's `counter` slots against `spellCantBeCountered` and Cavern of Souls' `uncounterable`; v1, v2's candidates and its out-of-time cast all drop such a cast. Gate scenario "holds Force of Will rather than aim it at a spell that can't be countered"; `bot-counters-nothing.test.ts`.
- **A tenth strong deck: pbToast's "Prince Rupert's Packed Penthouse"** (2026-11-24; the user: add it if it has a decent win rate) — The First Sliver, as pbToast played it here against the strong decks (room 7MU75). Benched against the Ur-Dragon, Giada and Ureni decks it won 5 of 19 decided games (26%), all of them long ones, with 5 more unfinished at 45 minutes. In `houseStrongDecks` (`sample-decks.ts`), credited unlinked on the About page (`docs/plans/strong-bot-decks.md`, "A tenth deck").
- **Chrome Mox gets a card imprinted** (2026-11-23; the user: a bot "played a chrome mox without imprinting anything"). The evaluation read a mana source's mana from its definition, so an empty Mox was the same mana rock as an imprinted one and v2 kept the card; now a source that makes only the colours of the cards exiled with it counts its mana only with a coloured one under it (`bot/linked-mana.ts`), and v1 offers the hand's least useful coloured card where it offered the best (`docs/bot-misplays.md`; gate scenario "imprints a card on Chrome Mox").
- **A dig finds the card that wins the game, whatever the library is down to** (2026-11-23; the user: "if a card would win the game on the spot, we could bypass the library protection rule to always find it"). `bot/dig-win.ts`: each card the dig could find and the mana left could cast is put where the dig finds it and the turn played on (v1 at our seat, the others blocking); one whose turn ends with the game won is named, as long as it is found more often than not (one copy is clear of Consultation's six from a library of thirteen; the chance itself can't be got round). v2 casts the dig for it in its own main phase (`via` "dig for the win") and names it as the dig resolves. Tainted Pact takes an offered card that wins over a better one, and turns every other down, past its thirty-card floor, while the winner is likelier than not to come before two cards of one name. Found on the way: a simulation begun inside a resolution dropped the event log the resolution reads "this way" from, so a Pact turned down in one stopped; these playouts keep it (`simulateAction`'s `keepEvents`). `test/bot-dig.test.ts` (a lethal Lightning Bolt in a twenty-card library; the same Bolt when it isn't lethal).
- **Demonic Consultation and Tainted Pact dig like a tutor** (2026-11-23; the user: "treated more like a tutor than anything else"). Consultation named the card its library held most of (a Swamp), which the search scored an exact wash and never cast; Tainted Pact took whatever card came first. `bot/dig.ts` reads both shapes off a card's effect, with Spoils of the Vault and Divining Witch. The name is the tutor's pick (`hand-worth.ts`'s quality: a land when short, else the best spell in reach) among the names safe to dig for, by copies and never by where they lie: a miss (every copy in the six exiled first) or a death (Spoils, deeper than our life) at most one time in ten, and twenty cards expected left. That is any card of a singleton deck from a library of sixty; under it, a card with copies to spare. Tainted Pact turns cards down until one at 0.8 of the best in the library, and takes anything from thirty cards left. Both are priced in hand as tutors, and `features.ts` no longer charges 0.05 for each of our own cards exiled (`library` counts them; `libraryDanger` doesn't), which is what made a dig read as a loss. Probed on a 64-card library: Consultation names Grave Titan and is cast, where it passed holding it; Pact digs seven deep to a Craw Wurm, where it took the top card. `test/bot-dig.test.ts`, a gate scenario, the gate 320/320.
- **A creature the end step takes anyway attacks** (2026-11-23; a player: "bots seem to treat temporary creatures that get sacrificed at the end of turn as worth keeping home as blockers"): with Rite of the Raging Storm out, seats kept their 5/1 Lightning Ragers home in 13 attack declarations of 16 (kept game 7LSU2-1). The evaluation left out only tokens made with the end-step flag; a creature whose own text sacrifices it (Ball Lightning, a Lightning Rager) or one under a delayed sacrifice (Sneak Attack, Through the Breach) counted as a body and as a blocker in the swing back. `bot/gone-at-end-step.ts`'s `goneAtEndStep` reads all three, for the evaluation (`features.ts`), the swing back (`combat-math.ts`) and the attack search's creatures lost (`eval-bot.ts`). On the game's 16 boards the Ragers now go in 14. Two gate scenarios, `test/bot-gone-at-end-step.test.ts`, `docs/bot-misplays.md`.
- **Demonic Consultation names a card in the caster's own library** (2026-11-23; the same player asked whether the bots know their lists): its name choice had no aim, so it suggested opponents' spells and a bot, naming the first suggestion, would have exiled its whole library. Now `aim: "own-library"` (most copies first), with Spoils of the Vault, Divining Witch, Petra Sphinx and Vexing Arcanix; Cursed Scroll, Magus of the Scroll and Liar's Pendulum suggest the chooser's hand. `test/choose-card-name.test.ts`.
- **A Signet isn't left stranded** (2026-11-23; a player saw a bot hold up an Orzhov Signet as its only open mana rock): the payer, bots' and players' auto-pay alike, tapped plain sources first and reached for a converter only when they fell short, so a {2} off two lands and a Signet tapped both lands and left the Signet with nothing to fund it. Where a cost takes two mana or more it now also plans converters first and keeps whichever plan leaves more mana to spend (`leavingMoreMana` in `mana-payment.ts`; `mana-converters.test.ts`); a {1} still goes to a land. Measured on 16 seeds of four Signet-heavy precons (Multiverse Reforged, Most Wanted, Ahoy Mateys, Deathdancer Xira; v2 on count budgets, 40 turns): turns ending with a two-colour Signet or filter land up and no land to fund it went from 6.6% to 2.8%, spells cast about level on games of the same length (`bot:diff` found no decision changed: it can't see mana a payment leaves). A tie-break toward the plan keeping more lands took it to 1.8% but cast a little less (1.27 spells a turn against 1.31) and was dropped: spending a Signet early spends its colours.
- **Tainted Pact takes a card, and another player's trigger no longer frees the upkeep's mana** (2026-11-23; a player's report from room HVXBA, `docs/bot-misplays.md`'s first entry). A bot declined all 26 cards Tainted Pact offered and decked itself: `effectWorth` read `move-exiled-this-way` to hand as 0, now a card. Bots made a Fountainport Fish in their own upkeep nearly every turn because an opponent's Rite of the Raging Storm trigger was on the stack: `holdsManaForMain` now counts another player's untargeted trigger as ours. A test and a gate scenario.
- **An X paid in life is never the bot's whole life** (2026-11-22, with Fire Covenant's fix under "Engine rules gaps"). v1 cast every X at the most there was to pay, which for Fire Covenant, Toxic Deluge and Vicious Rivalry was its life total: it ended its own game. `lifeX` (`controller.ts`): shared among targets, X is what kills the ones it aimed at while that stays within a third of its life, each given its lethal damage; otherwise a third of its life, 8 at most; no cast when neither is worth it. v2's ladder of life-paid X's is cut to what the chosen targets allow (X = 1 at two targets was a candidate the engine refused) and has no X at no target, and `withDivisions` shares an X spell's damage by what kills (its total was read as the offer's X = 0 one, so every X spell split evenly) and trims a life-paid X to what kills its targets.
- **What lost the kept live games, ten causes** (2026-11-22; `docs/bot-misplays.md`'s first entry, fifteen scenarios gate; a31febe1b, c756b5caa, 9727a35f1 and the commit after). All 35 games kept that day were replayed on their own builds and read. *A winning wipe held for combat*: one that ends the game as it resolves is cast at once (`winsAsItResolves`), and a held play's mana is kept under our own triggers. *The kill on the wrong player*: `alphaStrike` plays out each plan that takes a different player and declares the best board. *Stored mana never spent*: `handManaLine` taps a mana ability paid in its source's own counters (Jeweled Amulet). *A creature handed round the table counted once*: `swingBack` puts Slicer, Alexios and Karona in every opponent's swing. *A damage doubler cast by the seat it kills*: `damageTimes` in `threat`, the commander clock and a symmetric doubler's worth. *A pillow fort held to the grave*: `threat` and the crackback count the attackers their controller can pay an attack tax for. *A converted Slicer and a commander in the command zone*: living metal and a hasty commander its owner can pay for are in the swing back. *Removal aimed away from the creature we hold*: a creature on loan is a right target, a handed-round creature is its owner's in the evaluation, and a move that ends a lethal swing back comes first (`ESCAPES`). *Attackers a kill doesn't need, and a race for nothing*: `alphaStrike` takes a measured margin at a player who could answer the kill (enough to survive losing its biggest attacker), everything only when the attack ends the game, the rest weighed one at a time; and dead on paper to one opponent's whole swing, an attack that kills nobody and lets more of it through is unsafe (`racesForNothing`).
- **A live game's seven misplays, four causes** (2026-11-22; `docs/bot-misplays.md`, all seven scenarios gate). *Out of time, v2 played v1's cast unscored, and v1 cast anything*: Living Death onto a three-card library (lost the game), Fire Covenant for X=1 at no target, Angel's Grace in its own main phase. `unscoredCast` now refuses a cast with targets to choose and none chosen, an X too small, or one that runs the library out (`runsLibraryOut`), and v1 holds a guard on its own life until something threatens (`wastedNow`). *Protection from a player was invisible*: the share of our power with no one to hit counts as `idlePower` (so Noble Heritage's counters are declined when they shut out the player we were killing), and neither bot attacks a player with protection from it. *A free "may" was declined on a tie*: `effect-worth.ts` prices `add-counter-all` (Avenger of Zendikar). *Mana a card in hand makes wasn't counted*: `handManaLine` finds the turn-one Slicer off a land, Lotus Petal and Simian Spirit Guide.

- **A bot searches a permanent's own short word menu as it enters** (2026-11-17; the user: "Work on all the small items", the backlog's small bot items, built by an agent in a worktree and reviewed): "as this enters, choose odd or even" (Ashling's Prerogative, Gollum) was answered with the first word every time. The offer marks a permanent's own menu of at most five words (`LegalAction.entersWith: "word"`: odd or even, a colour, a Siege's two names) and the decision lists its words, so v2 plays each out as it does riot's; a tie keeps v1's answer. Two gate scenarios (Ashling's "even" was wrong before) and `bot-enter-word-menu.test.ts`. What isn't searched stays in `BACKLOG.md`.
- **`graveyardCastable` counts the cards a permanent lets us play from the graveyard** (2026-11-17; same request): only a card's own flashback, escape or `mayPlaySelf` counted, so Gisa and Geralf's Zombies and Muldrotha's permanents scored as plain graveyard cards. The feature now reads each static `mayPlay` on our battlefield by its filter and counts what it reaches, capped at what it allows in a turn (one for `oncePerTurn`, one per type for `perType`, a land and a spell for `landAndSpell`). `eval-bot.test.ts` (Gisa, an opponent's Gisa, Gravecrawler counted once, Muldrotha, Crucible, Lurrus).
- **27 of the 99 unrated target slots are read from their effect's shape** (2026-11-17; same request): a loot or rummage alone is help; the creature a sweep spares is helped and the one a sweep is measured by is hit; redirected and tripled damage, a Curse fetched onto a player, a card shown beside the targets, a choice among one player's permanents. No slot that was rated changed side (a before-and-after dump of every slot); the ratchet went from 0.7% to 0.52%. Six cases in `target-polarity.test.ts`.
- **A bot controlling another player has them cast and activate for the bot's good** (2026-11-17; same request): its Mindslaver turn passed every window. At each of the controlled player's priority windows on an empty stack, each cast or activation of theirs is aimed from the bot's seat, played to the end of its resolution and scored by the bot's evaluation, and the best is taken where it beats the board as it stands: their Murder at their own Dreadmaw, their Bolts at their own face, a Craw Wurm left in hand. It plans on what the bot's seat may know (their hand, no library's order), as do the forced answers it already gave. `bot-controls-player.test.ts`. Their combat is still passive (`BACKLOG.md`).
- **Ten opening hands gate the mulligan policy** (2026-11-17; same request): scenarios can hold a mulligan decision (`openingHand`, `bot/scenarios.ts`), and ten do: no lands, one land on the play, seven lands, a normal keep, a good seven kept though a mulligan is free, the free mulligan taken and the same hand then kept, a six kept, a one-lander thrown back, anything kept at four. The policy passed all ten as it was.
- **Two bot reads from the B334 list** (2026-11-17; same request): a cost reduction that reaches only a way of casting (Catalyst Stone's flashback) no longer counts as two mana a turn in `reductionPerTurn`; and v1, asked to choose a card where it lies among another player's cards for an effect that player controls, takes the one worth least to them (Dawnbreak Reclaimer handed back the best creature) or, where the effect is for the cards not chosen, the one worth most (Plargg and Nassari). v2 already chose right where it searched. `eval-bot.test.ts`, `bot-stay-pick.test.ts` and a gate scenario.
- **The land-drop invariant runs the land-drop scenarios alone** (2026-11-17; same request): `eval-bot-scenarios.test.ts`'s "plays a land … under a vector that scores it at zero" ran the whole gate under its flat weights and read two reports from it, 22-24 s of its 30 s limit since that day's bot commits, and timed out in a full suite on a busy machine. It runs the two scenarios it reads; the assertion is the same.
- **A planned step that names a card the game put somewhere else is dropped, not thrown at the table** (2026-11-17; found by `bot:ab`, seed 18, in a seat on the build that first hid the libraries' order): a turn plan plays its line over cards dealt for the seat, so a step after a mill or a draw could name a card the real game hadn't put there. A planned Treasure Cruise delved a Putrefy the plan's own mill had turned up; the real mill hadn't, and the cast threw ("Putrefy can't be exiled for Treasure Cruise: it's not in alice's graveyard"), ending the game. `continueTurnPlan` now tries the step on a copy before replaying it and drops the plan if it is refused (it checked only that the spell and its targets were still offered), and `EvalBotController.act` tries every answer but a pass on a copy of the real game, with v1 answering if one is ever refused. `bot-plan-replay.test.ts` (red before the fix). On `main` for a day and never deployed.
- **The bots no longer read the other players' hands, and remember what they were shown** (2026-11-17; the user: "Hide opponents' hands and try and teach the bots to remember things. Strength is a mild concern here compared to this significant of a departure from how real players operate"): every simulation v2 ran played on the real state, so an opponent in one held what that player really held. Each decision now plays on a state in which each other player's hand is dealt afresh for the turn, at its real size, from that player's cards the seat can't see (`bot/determinize.ts`'s `withHiddenCards`, which the library fix below grew into); where a card really is has no say. Left where they are: what everyone knows (the engine's own record of public knowledge, `publicStints`: a bounced or returned card, a revealed one), a hand played revealed, and what the seat itself was shown, which it now remembers (`bot/seat-memory.ts`): a hand it looked at, the cards it left on top or on the bottom with a scry, the ones it put back from its hand, the card its tutor put on top, a card everyone saw put on a library and that its owner then drew it. It forgets a library when it is shuffled or its owner looks at and rearranges it, and a hand card when it leaves the hand. A plan may use the cards the seat knows are on top of its own library (`unknownCards` takes the memory), where only a top card in plain sight counted. A decision in the middle of a resolution is answered on a dealt state too (the cards it names stay put), where the library fix left the whole state real. 23 tests (`bot-hidden-cards.test.ts`), two of them at the bot: its search's lines end on the dealt hand, and after a Peek on the hand it saw. Gate 278 of 278 unchanged. `bot:ab`, one seat of this build (libraries and hands hidden, the memory, the replay fix above) against three of `456b475c6`, the last build that read every hidden card: 33 wins of 112 games played out (29.5%, 95% 21.8 to 38.5, even 25%), one game stopped at its 25 minutes (seed 2, a slow turn of Lander tokens, not a hang) and none thrown: level, so playing fair cost no strength that 112 games can see. What's left is in `BACKLOG.md` (face-down cards, the deck lists, one deal a turn).
- **The bots no longer know how a library lies** (2026-11-17; the user's yes to "the bots' hidden-library fix", after a live turn that changed with the hidden order of the bot's own library): every simulation v2 ran drew, exiled and looked at the libraries in their real order, and its shuffles and coin flips came out as the real ones would. Each decision now plays on a state whose libraries lie in an order made up for the turn from the cards themselves, so the real order has no say at all (`withHiddenLibraryOrder`); a top card the seat can see stays on top, and a simulation's random numbers are its own. The live board gates: the same cards lying two ways get the same first spell, where the old reading cast Fanatic of Rhonas one way up and Scourge of Valkas the other. What the knowledge was worth, measured: nothing that shows. One seat of the new bot against three of the old won 27 of 111 four-player games, 24.3% where even is 25% (95% interval 17.3 to 33.1; `bot:ab`, stopped there, one game timed out). Still read by a rollout: the opponents' hands (BACKLOG, "Bots").
- **A payoff is cast before what it pays off when the turn plan casts both** (2026-11-17; a live game, the user: a bot "played Garruk's Uprising after Dragonhawk instead of before it"): on a board a Wrath had emptied, with eight mana, the bot cast Dragonhawk and then Garruk's Uprising. Both orders draw one card there (cast second, the Uprising's own enters-draw sees the Dragon), so the turn lost nothing; but that draw is gone if the Dragon is removed in response (rule 603.4), and the plan had never weighed the other order: its lines start from the three best single moves, and the Uprising alone was the worst of five castable spells. With only the two cards in hand both orders were tried, tied exactly, and the tie went to the Dragon. Now the plan's chosen line is played once more with its payoff (`payoffFirst`'s) at the front (`replayLine`), and taken that way when it scores no worse or ends the same but for cards the seat can't know (`sameKnownEnd`: on the live game's own library the two orders drew and exiled different cards and scored 0.4 apart, which had sent the Dragon first again). The live board gates, with that library's top two. **And a plan in progress is no longer searched over while its own step resolves**: the reorder's one disagreement on the bench decks (Aligned Heart ahead of Caldera Pyremaw) was a worse turn on its board, because the Heart went on the stack under a cast trigger of the bot's own, that window was searched by a search that can't see the plan, and it spent the Dragon's mana on Abrade and five Lander tokens; `origin/main` strands the Dragon the same way on a small board with no reorder. Now a stack of nothing but our own spells and abilities is passed on while the plan has a step to come (`planResolving`); that board gates too. `bot:diff`, v2, every row read on its board: six turns differ in 11,840 decisions on the bench decks and one in 8,808 on four decks that run these payoffs — the reorder once, and otherwise the bot keeping to its plan where it used to answer its own spell (an Idol of Oblivion draw and a Nullmage Shepherd activation made later in the same turn, Frantic Search after the Prismari Command instead of over it, a Rhonas pump skipped for four more creatures, Thrill of Possibility twice left for the plan's Dragon and Signet). `bot:diff` takes `--decks` for a change the bench decks never raise. `docs/bot-misplays.md`.
- **The bot work since 9 November measured head to head** (2026-11-16; the user: "test this version of the bot against one from a few weeks ago to see if any progress has actually been made"): today's v2 in one seat against three of the v2 at `ae44d67bf` (2026-11-09 midday), four players, the sample decks, count budgets: 50 wins in 158 games, 31.8% where 25% is even (95% interval 25.0 to 39.4; 157 played out). Stopped there at the user's word, of 400 planned. It can't reach further back: every game is played on today's engine, and a bot from before the need-key themes of 8 and 9 November can't read its state. Little is lost by that: the scenario file has the same 148 scenarios on 26 October and 9 November, and 209 now.
- **Damage triggers that kill a player together all go at that player** (2026-11-16; the user: "I keep seeing the bots kill an opponent's board before they point any damage at face even when the cumulative total of the stack would be lethal"): several creatures entering under Terror of the Peaks make a trigger each, aimed one at a time with the rest still waiting. The plan for them (`planDamage`) counted only what the damage kills among permanents, and v2's rollouts aim the later triggers by that plan, so no line it played ended the player: three triggers of 3 against a player on 9 killed a Hill Giant of each opponent's. An opponent the triggers end is now the plan's first kill, at their life less the damage already on the stack at them (`damageOnStackAtPlayers`), taking the cheapest set of triggers that does it; a trigger they don't need goes elsewhere (not at them, nor at their creatures, which leave with them), and a total that falls short is aimed at creatures as before. Three gate scenarios; `bot:diff` against the build before, on the sample decks: v2 the same in 11,664 decisions (six games), v1 different in 1 of 77,992 (forty games), a Scourge of Valkas trigger at another opponent's creature where it had gone at a player, which by the code is one the stack's damage already ended. `docs/bot-misplays.md`.
- **On its last points of life, a bot holds back instead of racing** (2026-11-16, found watching the tooling precons, `bot:losses` on 18 pods): `deadAnyway` asked whether the swing back kills with two life kept in reserve, and a board that reads so dropped all caution. Doom Prevails, on 8 with 6.5 coming through whatever it kept home, sent everything to finish a third player and died to the fourth's 11 power with no blocker; holding its free creatures it was on 2. Three changes in `bot/eval-bot.ts`'s attack decision: holding back is measured on the board the least attack leaves (`held`: a goaded creature attacks in every declaration); a seat dead by the reserve and alive to the last point refuses the attack that leaves it dead outright (`onLastPoints`, `loses`); and an attack that takes a player out is held to the opponent-by-opponent reading again once only one opponent is left, who has nobody else to swing at (`diesSooner`'s `tookOut`). Gate: 8 life, a goaded Giant, two free Wurms, a kill on offer that leaves five creatures unblocked (both Wurms sent before, neither now). Judged, `bot:judge --kind attacks` over 12 games and 222 attack decisions: 2 changed. The one it was built from kept the bot in the game where the old answer put it out; the other, a seat on 3 life that held back a token it used to send, cost 5.9 evaluation points and no life, and that seat went on to win its game (turn 68 against 66 on the old build).
- **The attack is checked against the swing back played out, not only the arithmetic** (2026-11-16, the same screen): Keen Engineering, on 20 life in front of Giada's Angels, was dead on paper (28 through eight blockers) and alive in its own tap guard's simulation with every creature blocking; the attack declaration, told only "dead anyway", sent two fliers at a third player and it died by 8. Where one opponent has the bot dead alone on paper and the swing played out from the least attack says it lives (`survivesSwing`), the attack the search chose is played out too, and one it doesn't live through is dropped for the least attack (`declareAttackersSearched`, `via: "held for the swing"`). Gate: 10 life, one Wurm at home, Doom Blade and two Swamps, three tapped Wurms across the table (the Wurm was sent before). On the game it came from the bot now attacks with nothing that turn and lives through the Angels' next attack on 20. Judged with the poison change below, `bot:judge --kind attacks` over 11 games and 190 attack decisions: none changed, so both are rare and rest on their scenarios. What the same death also showed, the out's mana spent on Fall from Favor, is open (BACKLOG).
- **Poison is counted in the bots' combat arithmetic** (2026-11-16, the same screen): `damageThrough` knew life and commander damage, so a bot on 199 life read sixteen toxic Mites as 15 damage to shrug off and died on ten counters. It now reports `poison` beside `damage` (infect's damage in place of the life, rule 702.90b; a toxic creature's total toxic value beside its damage, 702.164c), from a second pass of the same greedy blocks made against poison, and `isLethal` reads it with the counters the player already has (rule 704.5c). Every reader gets it: the crackback, a kill plan, the forced-block check, `bot:losses` and `bot:outs`. `bot-poison-math.test.ts` (6 tests); gate: on 40 life, four Bears and twelve tapped toxic 1/1s across the table, at most one Bear attacks (three before). Not seen: a defender dead to neither life nor poison alone but to both, on different blocks.
- **Dead only to three boards added up, a bot keeps home the blockers no single one beats** (2026-11-16, found by `bot:losses` on fresh seeds the same night): "dead to the table" is a sum, the later opponents' swings at their weights with two life kept in reserve, and it was being taken as licence to race. Sultai Arisen on 26, two creatures home, was dead by one point to three boards added up and to none of them alone; it sent its 6/6, and the one board that then swung at it dealt 27. The crackback is now also read opponent by opponent, each alone and to the last point of life (`opponentsLethalAlone`, `bot/combat-math.ts`), and an attack after which a single opponent kills the bot who couldn't before is unsafe (`diesSooner`). Where every opponent already kills it alone, it races as before (the screen's other such flag was one: dead by one point to its last opponent's board whatever stayed home). An attack that takes a player out isn't held to this reading: judged (`bot:judge --kind attacks`), the first case it changed was a kill on a player at 3 life that it forbade, and taking the kill was the better line. With that exemption, ten games on the two pods it came from: two attacks changed, one keeping the bot in the game where the old attack had it out, one making no difference, none worse. Gate: ten tapped Giants that get 24 through two blockers and 27 through one; on the real position the bot now attacks with nothing.
- **An answer is checked against the swing back, as an attack or a tap is** (2026-11-16, found making unleash's choice searchable): the search behind an answer (a sacrifice, a trigger's target, a word as a permanent enters) ended with the bot's own turn, so nothing told it that an answer left it dead to the opponents' attack: it took unleash's counter on the one creature that could have blocked. An answer whose rollout ends, in a turn that isn't its own, on a board where the crackback has it dead now scores below every answer that doesn't (`OPEN_ANSWER` in `bot/eval-bot.ts`), and still above a lost game: the first version ranked "exposed next turn" below "dead this turn" and gave an edict the wrong creature, which a second gate scenario now holds. Judged with `bot:judge --kind answers` (new: every answer that isn't a payment, a discard or combat): none of 467 answers over nine games changed, so it is rare, and rests on its two scenarios.
- **Dead to the table, a bot takes the kill that keeps it alive through the next player** (2026-11-16; the backlog's "Dead on the board to one opponent, a bot takes any kill, even one that leaves it dead to another", found by `bot:losses`): when every opponent together had it dead whatever stayed home, the attack dropped all caution and took the first kill, so Sultai Arisen, dead on paper to twelve Zombies two turns on, tapped out and died next turn to a board its creatures would have held. The crackback is now also read one opponent at a time (`opponentsOutlived`, `bot/combat-math.ts`): the opponents it lives through with its creatures home still have their turns to play before the one that kills it, and an attack that leaves it dead to one of them is unsafe (`diesSooner`). Where the next swing kills it either way, it races as before. Gate: three Hill Giants, a kill on a player at 5, and the next player's four Giants: two attack, one stays home (all three before). Judged over 19 games: it changed one attack, with no difference to the outcome, so it is rare and rests on the scenario.
- **A bot plans with the card it can see on top of its library** (2026-11-16; the backlog's "The planner doesn't plan with a card it may play from its library"): a turn plan used no card of the library, since the simulation knows its order and the seat doesn't, and that left out the top card a permanent shows the seat and lets it play (Future Sight's kind; of them the bots' decks carry Oracle of Mul Daya, Augur of Autumn, Thundermane Dragon, Bolas's Citadel and Conspicuous Snoop). A payment was then priced by a turn with no use for the mana while a castable spell lay in sight. `unknownCards` (`bot/turn-plan.ts`) keeps that one card in, read from what the seat's own view shows (`view.ts`'s `ownLibraryTopSeen`); the card under it stays out. Gate: "pays a shock land's life to cast the spell it sees on top of its library", wrong before.
- **A bot takes riot's haste when the attack it allows wins** (2026-11-16, found fixing riot on tokens): the bots answered riot's "counter or haste" with the first option every time, since no search weighed a word menu asked as a permanent enters. The offer now says it is riot's or unleash's (`entersWith`), and v2 searches the two answers. Gate: haste with an opponent at 2 and no blockers (wrong before), the counter when cast after combat.
- **Explore aiming bot removal by EDHREC rank or salt score: explored, and neither sorts** (the user's ask of 2026-11-06, answered 2026-11-15, `8923bbb9f`, `npm run bot:engines -w engine`): over 93 games on the upgraded precons and 45 on the strong decks, salt score, EDHREC rank and the bots' `engineScore` don't tell apart the permanents that come before a big turn or a win; that a card is the commander, and then that it makes tokens, does. What is left is the backlog's "Which permanents a bot's removal should take: not by salt". The salt evaluation term of 2026-11-09 was never merged (the local `strong-decks-pilot` branch still holds it), and its A/B, stopped at 55 of 400 games, isn't worth finishing on this result.
- **`crackbackGrowth` is unbenched since its last change: measured another way** (the line of 2026-10-05, closed by the backlog audit of 2026-11-15): the paired `bot:crackback` rerun it asked for was never played, and the question it stood for was answered by the swing-back measurement of 2026-11-15 (`ee9c789ea`, 94 games, 1,189 swings): full swings that pass the check die less often than staying home, and last-round growth predicts nothing more, so the margin was left as it is. The gate has crackback scenarios of its own since.
- **A bot divides damage to kill** (2026-11-15, a live game: "bots still don't understand splitting damage", Dragonlord Atarka's 5 all on Gisa and Geralf; BACKLOG since 2026-10-18): neither bot ever named the shares of a divided amount, so the engine split it evenly, and over a 4/4 and a 1/1 that is 3 and 2, which kills the 1/1 alone, so the search rightly put all 5 on the 4/4. `bot/divisions.ts`'s `withDivisions` gives each candidate that names two targets or more its shares: every target what is lethal to it (toughness less damage taken, a planeswalker's loyalty), the cheapest kills first and, where it differs, the dearest first, what is over going to a player among the targets; the search plays them out as it does any candidate. For a trigger's targets (`bestDecision`) and for a cast or an activation (the priority search's candidates). Gate scenarios "divides Dragonlord Atarka's 5 to kill the 4/4 and the 1/1" and "casts Forked Lightning for 3 and 1 to kill the 3/3 and the 1/1" (both red without it), `test/bot-divisions.test.ts`.
- **A judge for what a removal is aimed at** (2026-11-15; `docs/plans/bot-next-steps.md` step 7, the user: "Build the judge first"): `npm run bot:judge -w engine -- --kind removal` compares two builds wherever either casts or activates a removal at an opponent's permanent or picks such a target for a trigger, each seat shadowed by a second controller of the old build shown every decision (so both sides carry a turn's plan; a build shadowing itself agrees at every decision), and plays each disagreement on to the decider's turn two rounds on. New for every kind: `--rounds N`, `--to-end` (each line also played to the end of the game, wins counted, the reading that doesn't lean on the evaluation that aims the removal), `--weights JSON` (weights on the new side alone, no build needed), and the old build's computed caches are cleared before it is asked anything, as `bot:diff` already did.
- **A screen for losses worth reading** (2026-11-15; step 4 of `docs/plans/bot-next-steps.md`): `npm run bot:losses -w engine` plays v2 on every seat on count budgets, a process a game, and for each seat eliminated prints the attack that killed it against the block arithmetic (read as it blocks, after the attack's triggers), its own last turn, what it did after, and its hand. A loss is flagged when the creatures it tapped for a cost or attacked with would have kept it alive, when the arithmetic had it alive as it blocked, when it held an answer it was offered a cast of, when it left a wipe uncast on its own turn, when it spent more life on itself than it died by, or when it lost on its own turn; each flagged loss prints the `bot:watch` line for its turns (`--count` for the same game, `--turns A-B`, `--snapshot-at N` for the board to probe, all new). First run: 60 losses in 20 games, 14 flagged, two misplays (the two entries below), one judgment call (BACKLOG, "takes any kill").
- **The tap guard is asked in every player's turn** (2026-11-15, found by `bot:losses`): Grave Danger's bot, on 30 life, blocked with its last three untapped Zombies, tapped them to Cryptbreaker for a card in the same step, and died to the next player's 20 power with no blockers. `crackbackGuard` was our own turn's alone. `bot/combat-math.ts`'s `crackback` now counts, in another player's turn, that player while its attack is still to be declared and the players between it and us; the guard runs in every turn (after the candidates are listed), its dead-anyway branch still our own turn's. Gate scenario "does not tap its blockers for a card in one opponent's turn with the next opponent's board lethal" (red without it), and the game's own board replayed from a snapshot: the same blocks, no tap.
- **A block that loses the game is taken back for a chump** (2026-11-15, found by `bot:losses`): Sultai Arisen's bot, on 16 life, put five blockers on 1/1 Warrior tokens and let a 17/17 Yahenni through. v1 (`controller.ts`, `blockersFor`) made its value blocks first and chumped with what was left; it now moves the blocker stopping the least onto the attacker whose damage is the game, and chumps with the creature worth least. v2 (`declareBlockersSearched`) tried its wide block only when it was more blocks than the ones that lost; it is tried whenever it differs. Gate scenarios "chumps the 17/15 that kills it rather than kill five 1/1s" and "chumps the double striker its first blocks left unblocked" (red without v2's fix); on the game's own board a 2/2 token chumps Yahenni, the other four each kill a Warrior, and it ends on 10.
- **Ureni leads a strong deck, and Eshki leads Temur Roar** (2026-11-15; the user's reshuffle of the pools): Ureni of the Unwritten won Temur Roar's pods too easily at both strengths, so the precon's commander is now its second, Eshki, Temur's Roar (the 99 otherwise as printed, Ureni among them), and the upgraded Temur Roar was rebuilt around her: cheap fat creatures, cost reducers and creature-cast card draw in place of the ramp-to-Ureni and Dragon payoffs, on the same mana base. The user's own Ureni deck ("Here Be Dragons" by Shaggy5405 on Moxfield, credited by its link on the About page) is the ninth strong deck, and the one not played exactly as listed, on its creator's word: Mirror Room // Fractured Realm, Virtue of Knowledge and Dracogenesis became Ancient Copper Dragon, Ancient Silver Dragon and Klauth, Unrivaled Ancient, and eight tapped lands and six basics became the upgraded decks' mana base. Measured among the nine strong decks (`deck-winrates.mjs --pool strong-only`, new; 52 four-player games at the live clock, 8 workers): 9 wins of 20, 45%, top of the pool ahead of Edgar Markov's 38%. And Temur Roar is back in the pack: the precon won 6 of 20 among the fourteen precons (30%, fourth; 71% with Ureni) and the upgrade 6 of 20 among the thirteen a blitz deals (30%; 54% before). `docs/plans/strong-bot-decks.md`, last section; `docs/plans/upgraded-decks.md`, "Open".
- **A payment is priced by the turn planned after it** (2026-11-15; step 2 of `docs/plans/bot-next-steps.md`): a rollout passes our own seat, so mana an answer spends was never missed, and v1's look ahead stood in for it (decline when a castable spell is lost) with a margin per mana on the search; a shock land's 2 life was v1's call outright. Now, for an optional payment asked in our own turn before or in a main phase and for a shock land, each answer is resolved and priced by the best turn the planner finds from the board it leaves (`byTheTurnItLeaves`, `restOfTurnValue`), with no margin. Judged over 16 strong-deck games: 47 of 179 payment decisions changed, 31 better, 10 worse, 6 even, net +165 evaluation points (231 gained, 66 lost; best +86, an extort that finished a player on 4 life; worst −17.5, one of four identical triggers in one draw step whose other three came out better). Most of the gain is shock lands paid when the turn has a use for the mana. Gate 254/254; `KEPT_PER_MANA` stays for an opponent's turn and our combat.
- **A bot dead on the board plays to the out in its hand** (2026-11-15; the user: "check whether or not the bots play to their outs. If they are dead to a player's giant board is there a chance someone else casts a board wipe?"; step 5 of `docs/plans/bot-next-steps.md`): measured first with `npm run bot:outs -w engine` (new). Over 24 four-player games a seat ended its turn dead to one opponent's creatures, whatever it blocked with, on 58 of 1,025 turns; it then died on 46, wasn't attacked on 8, lived through the attack on 3, and that board was cut down by someone once. So another player's wipe is not an out to plan for at a table of bots. Its own was: at 10 life with Aetherize in hand and ten lands, First Flight's bot cast three creatures that couldn't save it and died with one land open, because the block arithmetic knows only creatures and "dead either way" meant tap out. Now, dead on the board and holding an instant or a flash card, it plays the swing back (`survivesSwing`: the boards that have it dead attack with everything, and its seat casts the spell that leaves it alive once attackers are declared); if passing lives through that, a cast or activation after which it doesn't is unsafe, as a tap into the crackback is. Gate scenario "holds the mana for Aetherize when the board has it dead without it" (red with the guard off).
- **Real blocks where a decision turns on them** (2026-11-15; step 1 of `docs/plans/bot-next-steps.md`): every simulated combat was blocked by v1, whose blocks are a narrow policy (a kill it survives, a trade up, a gang block that pays, chumps only to stay alive), and v2's own defenders out-block it. Two places now ask v2's block search instead (`RealBlocksController`, 24 simulations). **The attack that was chosen** is scored once more with each defender blocking for real and our own seat deciding what the attack asks of it (an exert, a trigger's target); if that falls short of what was predicted, the same attack less each attacker, and no attack, are scored the same way and the best is declared. Judged over 21 games on seven deck sets (225 attack declarations, each changed one played on by v2): 20 changed, net +194 evaluation points (274 gained, 80 lost; best +142, worst −51), the bot's own life +48 and its opponents' +3 in total; one changed attack ended with the bot out where the old answer lived, in a four-player round that turned on a 2/2. Two earlier versions were judged and dropped (a whole v2 seated at the defender; blocks only, with v1 making our own combat choices). **Our own blocks in a priority rollout** on an opponent's turn, before blocks: what a candidate taps or sacrifices is priced by the blocks it would have made, and "does not tap its token blockers away in the attacker's main phase for a Sol Ring" went from a training scenario to the gate (253 of 253). Thinking time at the live clock: 31 s to 44 s over a creature-heavy four-player game's 33 turns, about level on the strong decks.
- **A bot no longer taps the lifelink blockers that keep it alive, and blocks with a whole token stack** (2026-11-15; a game watched at the live clock, Token Triumph against Grave Danger: at 12 life in front of seventeen attackers it made nine lifelink Soldiers with March of the Multitudes, tapped eight for Nullmage Shepherd to destroy a Sol Ring and a Wayfarer's Bauble, and died with one block made): three faults, each rebuilt on its board. The block arithmetic counted no life from lifelink blockers (rule 120.3f), so a board ten Soldiers hold read as lethal whatever stayed home and the tap guard stood down: `DamageThrough.gained`, which `isLethal` takes off the damage. A compacted token stack blocked as one creature in both bots (one chump from a stack of ten): v1's blocks are now built over units, one a creature, so each pass (trades, gang blocks, free blocks, chumps) can take a token of a stack each, and v2's climb keeps a stack free until every token is declared. And where every block is needed to live, one block more scores no better, so v2 tries the wide block when its built blocks lose the game (`wideBlock`). A fourth showed on replaying the seed: an ability activated several times at once (a batch) was scored without the tap guard, so the pair of activations was taken where each alone had been refused; a batch now isn't built from an activation marked unsafe, nor taken when it ends the turn dead to the crackback. Replayed on the fixed build, the bot keeps the Soldiers home, blocks with all of them and wins on turn 27 the game it lost on 26. A decision diff of v1 over 40 games changed 11 of 77,370 decisions, all four kinds right (the same Shepherd tap refused; a menace attacker gang-blocked by two tokens of a stack; a second token blocking; a token chumping in place of a Sporemound); of v2 over 6 games, 5 of 12,774, all attack declarations (defenders with token stacks are predicted to block with more of them), and two judged token-deck games changed two attacks, one even and one that kept the bot alive that round. Gate scenarios "does not tap the lifelink blockers that keep it alive to destroy a Sol Ring" (red without the fix) and "blocks with every lifelink Soldier when the life they gain is what keeps it alive"; `eval-bot-combat.test.ts`. `docs/plans/bot-effect-knowledge.md`, "Blocking with a token stack, and with lifelink".
- **A bot attacks wide when one attacker at a time is blocked and the swarm isn't** (2026-11-15; the watched Token Triumph endgame, logged as "a commander thrown into blockers for a token": Emmara attacked alone, turn after turn, with seven 3/3 lifelink Soldiers left home against four untapped blockers): the attack was built one attacker at a time, and one 3/3 sent at those blockers is blocked and killed, so none was ever added. The search also tries everything attacking and climbs down from it, dropping the attacker that does worst; rebuilt, that turn ends at 98.2 by v2's evaluation against 63.5, the opponent on 7. A wide attack is taken only if it still beats the built one against the defenders' own block search (`REAL_BLOCK_SIMULATIONS`): on v1's predicted blocks alone one of six changed attacks ended a round 26 points worse. Judged by the round v2 then plays: five changes in twelve two-player games (three better by 5 to 12 points, one even, one 2 worse), two in five four-player games, one of them winning the game that turn where the old search sent nothing. Gate scenario "attacks wide when one attacker at a time is blocked and ten are not".
- **v1 pays echo on a 4/4 rather than sacrifice it for a two-drop** (2026-11-15; what the declined-payment fix below left, where v1 answers unsearched): v1 declined a payment whenever it cost a spell it would cast, whatever declining cost, and `effectWorth` priced a sacrifice of the effect's own source as one card whatever it was. It declines for a spell now only while paying gains no more than the spell's delay is worth (`SPELL_DELAY_PER_MANA`, half a point a mana of the spells lost), and the source is a card and its mana value (`sourceWorth`): Cradle Guard's echo is paid over a Grizzly Bears, Smothering Tithe's {2} still declined for a four-drop. A v1 decision diff changed 3 of 77,320 decisions, all The Gitrog Monster's upkeep: a land sacrificed where v1 let the Monster go. `test/bot-declined-payment.test.ts`.
- **A discard keeps the engines, not the fifth land** (2026-11-15; two of the watched games' misplays: Ledger Shredder conniving away Smothering Tithe, Kykar and Monastery Mentor with four lands out, and Grave Pact thrown to Necropotence at cleanup): `hand-worth.ts` read a noncreature permanent as an average card and the first land in hand as 1.25 of one. While a discard is chosen the hand is read for what to keep (`withHandReadForKeeps`): a permanent adds a fifth of what its engine scores on the battlefield (`engineWorthDeployed`), the first land is 1.75 below four lands, and reach comes off the capped quality. Only there: read that way everywhere, an engine worth more in hand was worth less to cast, and a decision diff changed 11 orders of casting. The discard's candidates are drawn from the cards least worth keeping (`mostWorthKeepingFirst`), and removal and counterspells read as 1.3 there (`worthKeeping`), after a strong-deck game threw Fierce Guardianship beside a 2/2. Gate scenarios "discards a fifth land, not an engine, down to hand size", "keeps its third land over a four-mana engine it can't cast yet" and "discards a vanilla body, not its removal or its counterspell"; `test/bot-hand-worth.test.ts`.
- **`legalActions` on a wide board with an X spell in hand: 21 seconds a call to 0.15** (2026-11-15; the audit's step 3 item, which had it at a third of a second): on `seed-50-t40-b73` (356 permanents, most of them mana sources) a v1 turn of 407 acts took 240 s and takes 13.5. The largest `{X}` was sized by planning a payment for every X from 1 up, and each plan re-sorted every source for every unit of generic, over a list filtered by a scan of the tapped sources, and copied every open source as each next one opened. Now the X is found by halving (`Game.largestPayable`), the plan keeps its ranking until the supply of a colour the hand wants moves, tapped ids are a set, only a funded option snapshots, sources are copied only when an option is dropped, and `manaSources` scans in a cache region (`docs/architecture/engine.md`, `mana-payment.ts`). Play is unchanged: the four saved boards and 170 fuzz games (120 two-player, 50 four-player) reach the same states on both builds. `test/mana-wide-board.test.ts`.
- **A payment v1 declines for a spell is searched, and paid when declining costs more** (2026-11-15): v2 kept v1's "decline, the mana is a spell's" (`payingCostsASpell`) without a search, because its rollouts pass its own seat and never see that spell. But v1 declines whenever a spell is lost, whatever declining costs, so v2 let a 4/4 go to its echo to cast a Grizzly Bears. The decision is searched now and v1's answer stands unless another scores better by `KEPT_PER_MANA` (1.5) for each mana of the spells it was declined for: Smothering Tithe's {2} is still declined for the turn's spell, echo is paid. The general fix, a rollout whose own seat plays the turn on, was built three ways and dropped on what a decision diff and judged strong-deck games showed (`docs/plans/bot-effect-knowledge.md`, "What a declined payment costs"). Gate scenario "pays echo on a 4/4 though it costs the turn's two-drop"; `test/bot-declined-payment.test.ts`.
- **Three misplays from four watched games on the upgraded precons** (2026-11-14; `bot:watch`):
  - *A counterspell waits for a spell worth it.* Negate went at an Arcane Signet, Counterspell at a two-mana Scaled Nurturer, Undermine at another Signet. The counter slot of `removesTooLittle` holds from a spell below mana value three (`COUNTER_FLOOR`), unless it's a commander, it's aimed at us or something of ours, or every opponent's hand is empty (the gate's "counters a Grizzly Bears when every hand is empty").
  - *A conditional ability's mana is kept for the main phase too.* Bonders' Enclave ("{3}, {T}: Draw a card. Activate only if you control a creature with power 4 or greater") was activated every upkeep: `holdsManaForMain` let out any ability with an activation condition, and now only one whose condition is on the step (`turn-structure`).
  - *A sacrifice for a turn's effect needs something to answer.* Selfless Spirit was cast and sacrificed in the same main phase. `wastedNow` holds a sacrifice whose effect lasts only the turn unless something is on the stack or a combat is under way.
- **Removal, steals, Clones, X spells and top-of-library tutors wait for value** (2026-11-14; the user, after the reanimation hold below: "also add the changes for clone/steal/tutors/x spells"): removal isn't aimed at an opponent's creature worth less than a Grizzly Bears, nor a steal at one worth less than a 3/3 for three (`removesTooLittle`; not from a commander or an attacker, and a noncreature target is the search's); a Clone waits for something worth copying (`holdsCloneForMore`); an X spell isn't cast below X = 3, or a permanent at X = 0, unless it kills a player (`xTooSmall`); an instant tutor to the top of the library waits for the end of the turn before ours (`holdsTopTutor`). All in `controller.ts`, v2's candidates leaving out the same; off at ten life or less. Five gate scenarios ("holds Abrupt Decay from a 1/1 token", …) and `test/v1-self-harm.test.ts`.
- **A reanimation spell waits for a target worth it** (2026-11-14; the user: Reanimate on their one-drop "instead of waiting to get something stronger"): a spell that takes a card from a graveyard for us isn't cast at a card below mana value four, or three quarters of the battlefield's average creature (`takeSlot`, `holdsTakeForBetter`, `takesTooLittle` in `controller.ts`); v2's search leaves those targets out. At ten life or less it takes what there is. Gate scenarios "holds Reanimate when the graveyards hold only a one-drop" and "casts Reanimate at the six-drop in a graveyard".
- **Three misplays from two watched bot games on the strong decks** (2026-11-14; `bot:watch`):
  - *An optional mana payment that costs the turn's spell is declined.* Every seat paid Smothering Tithe's {2} at every draw step, and The Ur-Dragon's paid Mana Vault's {4} too; Giada's bot, on six lands with a six-mana commander and True Conviction in hand, paid for four turns and cast nothing. v1 looks ahead to its main phase both ways (`payingCostsASpell`, `mainPhaseCastsAfter`) and declines when paying loses a cast; v2 keeps that answer (`declinedForASpell`), as it keeps a shock land's. Off in rollout stand-ins (`looksPastChoices`). Gate scenarios "declines Smothering Tithe's {2} when the mana is its turn's spell" and "pays Smothering Tithe's {2} with mana to spare".
  - *Curiosity and Ophidian Eye go on our own creature.* `auraPolarity` reads "whenever enchanted creature deals damage to an opponent" as an attacker's Aura (help); with only a trigger and no static, either side did, and a bot with no creature put both on its opponents'. Gate scenarios "keeps Curiosity for a creature of its own" and "puts Curiosity on its own creature".
  - *A bot doesn't pay its last life.* Edgar Markov's, on 3, activated Necropotence three times and was out: its rollouts had an opponent's attack killing it whatever it did, so every line scored as lost and the batch came out ahead of passing. A move the bot doesn't live through never beats passing (`score`), a batch stops before the activation that pays its last life and is dropped if we're dead at its end, and that activation isn't a candidate (`lifeCostWouldKill`). Gate scenario "does not pay its last life to Necropotence".
- **A bot keeps fifteen cards in its library, and spending a Treasure pile costs something** (2026-11-14; the same live game, where the bot drew an 86-card library away and lost to its draw step): `libraryDanger` is 3 (was 0), above `hand`, so a draw that leaves fewer than `LIBRARY_DANGER_AT` cards scores as a loss; v1's `effectWorth` keeps the same reserve (`LIBRARY_RESERVE`), so it declines a "may draw" and doesn't cast a draw spell below it. `extraTokens` is 0.25 over a bounded count (`EXTRA_TOKEN_CAP`, eight past `TOKEN_CAP`), so a pile is never a gain without end and 31 Treasures spent on nothing no longer score the same as keeping them. Gate scenarios "declines a 'you may draw' with eight cards left in its library" and "takes a 'you may draw' with a full library"; `test/eval-token-pile.test.ts`.
- **v1 doesn't cast a spell that only harms itself** (2026-11-14; a live game, room K6DYC): `effectWorth` prices a sweep (`sweepWorth`: the opponents' permanents less ours), v1 leaves out an untargeted modal mode or spell worth less than nothing (`modeHarmsUs`, `harmsOnlyUs`: Crux of Fate at its own Dragons), holds "all permanents you control phase out" for a spell or attack to answer (`holdsOwnPhaseOut`: Teferi's Protection in its own upkeep), and `holdsManaForMain` covers the upkeep and draw step with only its own abilities on the stack. Gate scenario "does not cast Crux of Fate at its own Dragons when the clock runs out"; `test/v1-self-harm.test.ts`.
- **A priority batch isn't an ability that makes a copy, and each activation past its first costs it** (2026-11-14; the same game): `replacesItself` and `BATCH_STEP_COST` in `eval-bot.ts`; spare Treasures score nothing, so twenty Scion of the Ur-Dragon activations tied with one. Gate scenario "activates Scion of the Ur-Dragon once, not a batch of twenty".
- **v1 double-blocks a menace attacker one blocker kills alone** (2026-11-14; the same game): `declareBlockers` keeps a menace attacker out of the lone favorable block and pairs it up in the gang-block step, so v2's attack search sees the block. Gate scenario "keeps a menace commander out of a board with two blockers that kill it"; `test/v1-blocks.test.ts`.
- **A fresh commander isn't worth a Swords; held removal fades out** (2026-11-11, 21d3d00ca; the user's report the same day): `earlyRemoval` fades from round 3 to nothing by round 6 instead of stopping after round 2, and `commanderOnBoard` is 1 (was 3). Gate scenario "holds Swords from a two-mana commander on its third turn"; `bot:diff`: 17 of 12,186 decisions, removal held. Detail in `docs/plans/bot-effect-knowledge.md`.
- **v2 casts a passive permanent ahead of a same-cost creature** (2026-11-11): the upgraded
  decks' games had it holding Ghostly Prison (cast in 0 of 8 games castable), Smothering Tithe
  (1 of 11) and Parallel Lives (0 of 4), because a noncreature permanent the engine rates don't
  price scored under half a vanilla creature of its cost. `standingEffects` (`standingWorth`,
  `bot/features.ts`) is the floor under the rates: mana value plus 1.5, less what the rates
  score, shrinking as an attack threatens. Four gate scenarios, 226 of 226; `bot:diff` 25 of
  12,208 decisions. The lists' twenty creature-for-enchantment swaps were reverted with it, and
  the blue decks got their counterspells back (the user's calls). Ten losses each of the four
  weakest decks were replayed and read: list fixes for Abzan Armor (4% to 15%), Grave Danger and
  Chaos Incarnate, and Jeskai Striker (Upgraded) kept from the bots (`SampleDeck.bots`).
  `docs/plans/bot-effect-knowledge.md`, `docs/plans/upgraded-decks.md`.
- **Upgraded lists for all fourteen precons, and the strong decks as a third bot pool**
  (2026-11-11): `UPGRADED_DECKS` rebuilt by hand, the five from October replaced and the other
  nine added: one strong mana base in every deck (duals, shocks, fetches, the untapped two-colour
  lands), and 21-28 spells a deck chosen for what the bots play well, with EDHREC a source of
  candidates only. Against their precons the upgrades won 108 games to 60 (168 games, 1 s a
  decision); Sultai Arisen's and Jeskai Striker's now measure above their precons. A blitz still
  deals this pool. **`STRONG_DECKS`**: the eight real Archidekt decks of the pilot, no stand-ins
  left, published with the user's go-ahead, for bots only, each named for its creator and linked
  from the About page. **Three "Add bot" buttons on an open seat** (Precon, Upgraded, Strong), so
  the host picks each bot's strength and a table can mix them, in place of the room-wide "Bot
  decks" setting (`RoomSettings.botDecks`, removed). `deck-winrates.mjs` gained
  `--budget`, the card-usage report (both from the pilot branch) and `--pool blitz | strong`.
  `docs/plans/upgraded-decks.md`, `docs/plans/strong-bot-decks.md`.
- **The bot audit's fixes, step 5, sub-step 5: the sequencing rules retired, and the step's
  A/B** (2026-11-10; `6b51bd9a7`, `ae27b5c70`, `3dfe7c9cd`, `aa3218a45`;
  `docs/plans/bot-audit-fixes.md`, *As built*): v2 no longer asks `reducerFirst`,
  `payoffBeforeWipe`, `hideawayFirst` or `holdsForNextSpell` (v1 keeps them), and
  `holdsTapForCombat`, `followUps`, `scoreFrom` and `FOLLOW_UP_SIMULATIONS` are deleted: the
  turn planner finds those lines (`bot:diff`: 8 of 12,656 decisions for the reducer rule, none
  clearly wrong; 0 for the others). "Only land" stays, with the scenario that fails without
  it (a land held all turn behind the turn's spells). The A/B, new bot against the bot before
  step 5 at the live budget (`bot:ab --budget live`, new): level, 26.7% [22.6, 31.2] over 400
  games. It found a live crash: v2's convoke casts paid generic with every creature, and
  played unscored under a clock threw "cannot pay the cost" (a room stops); they take the
  offer's proved payment now. Gate 222. **Every step of the audit's plan is built.** This
  also closes the old "follow-up search's next steps" item.
- **The bot audit's fixes, step 5, sub-step 4: an interaction is scored on the player it hits**
  (2026-11-10; `8a141debe`; `docs/plans/bot-audit-fixes.md`, *As built*): a counterspell,
  removal or a wipe (`bot/interaction.ts`: a target an opponent controls, or a mass effect)
  counts what it took from the opponent it was aimed at in full, where standings counted a
  trailing player's permanent at a quarter (`aimedOutcome` and `scoreOutcome` in
  `evaluate.ts`), in the priority search and the turn planner. "Counters a draw engine" and
  "counters a tax engine", each "from a player who isn't ahead", move to the gate.
- **The bot audit's fixes, step 5, sub-step 3: engines that aren't draw or creature tokens**
  (2026-11-10; `1a0be1bed`; `docs/plans/bot-audit-fixes.md`, *As built*): the `valueEngines`
  feature prices what a permanent keeps paying a round in resource tokens (Smothering Tithe)
  and life taken from opponents (Zulaport Cutthroat, Purphoros), four of either to a card,
  and a static cost reduction counts as mana in `nonlandMana`. "Counters a tax engine" moves
  to the gate, with "removal takes the drain engine" and "removal takes the cost reducer".
- **The bot audit's fixes, step 5, sub-step 2: a card in hand has a quality** (2026-11-10;
  `726ca9237`; `docs/plans/bot-audit-fixes.md`, *As built*): the `handQuality` feature
  (`bot/hand-worth.ts`) prices card flow under the cards it draws, a tutor at 0.85 of the best
  card it finds, a creature by its body, a land by whether the board wants it, and what the
  lands can't reach at less. `isCantripDue` is deleted (the search casts cantrips and tutors
  itself; its sacrifice-for-cards branch stays as `isSacrificeForCardsDue`); `isSuspendDue` and
  `isFreeFetch` are still needed. A search into hand takes the card of the highest quality.
- **The bot audit's fixes, step 5, sub-step 1: scenarios for answers at an uneven table**
  (2026-11-10; `1103c8bb4`; `docs/plans/bot-audit-fixes.md`, *As built*): three training scenarios
  the evaluation gets wrong (Rhystic Study and Smothering Tithe from a player who isn't ahead,
  Smothering Tithe on a level table) and three gate ones (the leader's six-drop countered, a
  trailing player's mana rock let through, Demonic Tutor cast in the main phase).
- **The bot audit's fixes, step 3, part 3: the resolution context and the journal's snapshots**
  (2026-11-10; `1acc7f27a`; `docs/plans/bot-audit-fixes.md`, *As built*): `makeResolutionContext`'s
  ~490-key literal began with spreads, so it cost 2 ms a call; the optional fields are assigned
  after a plain literal and it costs 5 microseconds. An enter batch's journal snapshots are taken
  together in one cache region. 10-26% off a simulation on the four fixed positions (22% on the
  token turn), same simulations, ticks and end states.
- **The bot audit's fixes, step 3, parts 1 and 2: the engine's cost per tick** (2026-11-10;
  `8cf669edc`, `ced532adf`; `docs/plans/bot-audit-fixes.md`, *As built*): no trigger scan for `priority-passed` and
  `priority-received`, and the three whole-board lists of statics kept per mutation outside a
  cache region (`boardScan`), with the mutation epoch now also moved after every effect
  instruction and dispatched action (`noteStateMutation`). A simulation is 12% cheaper on an
  ordinary board and 19-28% on the wide ones (149→131, 229→186, 284→204, 992→799 ms), same
  simulations, ticks and end states.
- **The bot audit's fixes, step 4, part 3: a turn plan that keeps what a cut level paid for**
  (2026-11-10; `ef5e18906`; `docs/plans/bot-audit-fixes.md`, *As built*): each move is passed
  out as soon as it has resolved, the best line's first; first moves the one-move search rolled
  out the plan's way are lines at no cost (491 values checked, all equal); only a line with a
  step left takes a beam place; under `"acting"` a line must beat the plan's own line for the
  one-move answer (S4). No simulations saved at the count budget (16 a call before and after):
  the plan scores half again as many longer lines for them (3.3 a call to 4.6) and returns a
  plan at 24% of calls where it was 21%.
- **The bot audit's fixes, step 4, parts 1 and 2: `castPayoff` narrowed, and a pass memo**
  (2026-11-10; `70c51a5c8`, `b741490be`; `docs/plans/bot-audit-fixes.md`, *As built*): the `"acting"`
  rollout only on our own turn with a payoff in play or castable and a spell castable now that
  its trigger would see (S5: 17.6% of priority searches to 8.4%, none on others' turns), and a
  whole search that passed at an empty-stack window is remembered under the whole state, so
  the same window at a later step passes without a search (S3: checked against a real search
  at 452 hits, all agreeing; 1,117 such searches in 12 games to 800). About 7% of
  priority-search time on the development PC.
- **The bot audit's fixes, step 2b: deployed, and measured live** (2026-11-10; `9a0290c21` live;
  `docs/plans/bot-audit-fixes.md`, *Live figures*): two four-bot lobby rooms on the box to turn
  24. The clock holds (worst decision 1,053 ms, none over twice the budget); the search is thin
  (1-4 simulations a decision at 40-55 permanents, 3-5 times the development PC's cost a
  simulation), so step 4 goes before step 3. A blitz runs in the player's browser, not on the
  box. Found: a bot's refused cast crashes the shard (`BACKLOG.md`, Engine rules gaps).

- **The bot audit's fixes, step 2: the clock** (2026-11-10; `0fb9b8bec`, `72b1173f4`;
  `docs/plans/bot-audit-fixes.md`, *As built*): a rollout is stopped at its decision's deadline
  (`withRolloutDeadline`, `simulate.ts`) instead of running its length past it; a priority
  search the clock stopped with nothing scored plays v1's cast, unscored, where it used to pass
  (`unscoredCast`); once one rollout hasn't fit, the rest of that turn starts none (`tooSlow`);
  v1 counts an activation when it's played, not when v2 asks what it would do; and the server
  keeps the slowest bot decision and the counts over budget since start, on `/status`, with a
  log line for each. Measured over 12 games at the live budget: worst decision 1,850 ms to
  1,036 ms, decisions over 1.5 s 2 to 0. Two gate scenarios, on an injected clock;
  `bot:scenarios -- --budget MS`.
- **The bot audit's fixes, step 1: four misplays** (2026-11-10; `d15599f95`, `752a7550e`,
  `aadc42a5a`, `e1b359709`, `f626a7351`; `docs/plans/bot-audit-fixes.md`, *As built*): a
  sacrifice cost is no longer paid with the outlet or the payoff that watches it
  (`cheapestFodder`); the turn planner keeps to the crackback guard, first move and every step
  (`lineSafe`); v2's "payoff first" and "landfall first" picks are scored first by the search
  instead of returned before it, with the land rules as its fallback; stun, blight, flood and
  age counters score nothing. Five gate scenarios and three evaluation tests.
- **The bot audit's fixes, step 0: tools** (2026-11-10; `docs/plans/bot-audit-fixes.md`): nothing
  that changes a bot's play. `EvalBotOptions.now`, a clock a test can drive, with finding S1 held
  as an expected failure for step 2; `bot:anatomy` (where a decision's time goes, from a saved
  position) and `bot:timings` (what decisions cost in bench games at the live budget, by board
  size); four big bench-deck positions in `engine/data/bot-positions/`; `bot:replay --budget`;
  one `LIVE_BOT_BUDGET_MS` for the rooms and the scripts.

- **A target group's min in a cast's target range and the bots' picks** (2026-10-31,
  `416041552`): Reckless Spite's "two target nonblack creatures" under Hinata, Dawn-Crowned's
  per-target tax was offered at zero targets — `targetCountBoundsFor` counted every group member
  optional and let one creature fill two slots — and `firstOfEach` and the heuristic's ranked pick
  took one member whatever the group's `min` (rule 601.2c). Found by the situation fuzzer
  (Charge of the Forever-Beast, seed 42).
- **A later opponent who could kill the bot alone counts in full** (2026-10-26, the
  `crackbackKillShot` weight, 1): the crackback check weighed every opponent but the next at
  `crackbackParanoia`'s half, so 166 full swings in 198 four-player games passed it into a board
  one later opponent could finish alone, and 17% died before the bot's next turn (2026-10-05).
  Now a later opponent whose swing alone is lethal (within `crackbackMargin`) counts at least
  `crackbackKillShot`. A training scenario and `eval-bot-combat.test.ts` pin it; gate 202/202,
  `bot:diff` against main one disagreement in 12,967 decisions (a Dragon token kept home at 9
  life). Not benched with `bot:ab`.
- **A decision overruns its second, mostly fixed** (2026-10-18): in 16 four-player self-play
  games at the live 1 s, decisions past it went from 381 of 37,136 to 29 of 36,466 and the
  slowest from 3.05 s to 1.58 s. The clock now starts when the decision is asked (`onClock`), not
  after v1's own pick, which took up to 1.9 s before a land search spent its whole second too; the
  predictive stop reads the longest simulation so far, not the mean that cheap crackback checks
  dragged down (`outOfTime`); only a search's real baselines start past it (one for a land
  search, blocks or a decision); the turn plan stops on the same prediction with its simulations
  charged (`PlanClock`); `holdsTapForCombat` checks the clock; and v1's land looks are remembered
  by name and zone, not card (six graveyard Forests are one look). Without a clock nothing changes
  but speed: the gate 200/200, and `bot:diff` 0 disagreements in 12,697 v2 and 82,220 v1
  decisions. What's left is in `BACKLOG.md`.
- **The "Think longer" trial retired, and the one-second budget measured** (2026-10-18): with
  every room's bots at a second a decision, the host's "Think longer — up to 1 s a decision"
  setting (`set-bot-think-long`, 2026-10-14) only raised 200 simulations to 600, and no decision
  in 16 four-player games used more than 61, so it's gone from protocol to client with
  `EvalBotController.setSearchBudget` and `--long-bot-thinking`; `maxSimulations` stays 200. The
  load test at 300 ms and 1 s (`docs/plans/room-shards.md`, "The one-second budget"): the same
  median pace, a shard's stalls about doubled from 8 rooms up, so the box's
  `MAX_ROOMS_PER_SHARD` went from 8 to 6 (the user; its unit, restarted with no rooms open).
- **Turn planning seated** (the user, 2026-10-18): v2 plans its own turn by default
  (`plan: "turn"`, `bot/turn-plan.ts`) — lines of its moves across both main phases and through
  combat, only where a move opens up another, replayed while the board matches, on the decision's
  clock. Lookahead benchmarks 7 to 9 of 17 (Rituals into Grave Titan; Act of Treason, attack,
  sacrifice), every gate scenario, at no cost a decision. No measured strength: head to head
  (`bot:ab`, one planning seat against three of 7ae6dfe1's, 546 four-player games) it won 24.9%
  [21.3, 28.5] against an even 25%; an earlier 26.9% to 30.5% against shipped v2s (197 games)
  was noise. Kept for the sequencing it gets right; 51 of 12,218 decisions changed
  in a `bot:diff`, mostly a move held until after combat. With it: a stolen creature pays a
  sacrifice cost, a commander blinked with a delayed return stays in exile for it, and the live
  decision budget went to a second (2026-10-18).
- **One step more of the bot's own turn** (`followUps` in `engine/src/bot/eval-bot.ts`): in our
  main phase every move is played until it has resolved, and each move we'd search there is
  rolled out from that board, expanded by what a move opens up, never shortlisted by its own
  score. A follow-up can't use a card from our library. Gate 196/196; a 400-game four-player
  A/B of the uncapped version against the one-move search: 27.1% [22.9, 31.6] (even 25%), no
  worse. Capped at 24 simulations a search (`FOLLOW_UP_SIMULATIONS`) after one search ran
  126 s, bringing 16 games' bot time back to the one-move search's (995 s vs 1,005 s; p99
  2.1 s vs 1.5 s) (2026-10-14, 7ab7dcdd).
- **Bot search cost**: combat and targeting reads share one cache (12% less bot time,
  f6fe00ba); playout copies share last-known snapshots and static scans read each card's
  statics once (a8bbeac6). Every decision unchanged (2026-10-14).
- **The bot budget measured on the user's low-end laptop**: every bot action p99 433 ms, max
  1 s — the clock overshoots, it doesn't starve (2026-10-13).
- **Premium removal at weak targets in the first two rounds** (the early half of the
  autopsies' item).
- **Upgraded TDC precons for the bots** and a room's "Bot decks" setting (2026-10-07,
  0ba168d7); **fourteen precons** in `SAMPLE_DECKS`, six flagged `bench` (2026-10-02,
  8d28d037).
- **Every step of `docs/plans/bot-effect-knowledge.md`**: keep v2, give it an effect-aware
  base, retire v3 (2026-09-27).

## Client / UI

- **A card's colours, on every card** (2026-12-22, the user: "this matters for cards like dino DNA"): a line under the name in the colours it has now (`ui/ColorLine.tsx`), and a note on its hover card where an effect changed them (`VisibleObject.printedColors`).
- **Planechase on the board, with a room setting** (2026-12-22; `docs/plans/planechase.md` step 3): the plane beside the hand with a button that rolls the planar die (`ui/PlaneDock.tsx`), the die's own faces, the new plane held up over the boards on a planeswalk, `RoomSettings.planechase` (official planes, or the playtest ones too), and planes in the scenario builder. The setting is out of sight on the site until the user has seen it (`offersPlanechase`).
- **A stop in declare blockers where you can change the combat** (2026-12-19; the user's ask, from the kept game `BHWWH`: the declare-blockers window passed with Agent Phil Coulson's "{T}: Put a +1/+1 counter on each other Hero you control" unused, an unblocked Monica Rambeau one damage short). With blockers declared, attackers out and nothing on the stack, a seat that could cast or activate something bearing on the combat or on another player's board keeps the window (`Room.holdsForCombat`, the engine's `Game.canChangeCombat` and `combat/bears-on-combat.ts`), against "pass through combat", the ability-only skip, Auto-pass and Pass turn, once for each moment: a Pass turn pressed there passes it, and a window after something was done is held again. Mana, cards, a land's search and a token for later don't count. Engine and server tests (four of the server's five fail without the hold), a manual check, and played in the builder with "pass through combat" on: the game waited in declare blockers, Coulson's counter went on and Monica dealt 4.
- **Bracket 1 decks for the bots, and a fourth blitz button** (2026-12-18, the user's ask): `CASUAL_DECKS`, 17 EDHREC averages of the decks their builders call Bracket 1 (`gen-strong-decks.mjs --pool casual`, `data/edhrec-bracket1-decks.json`), benched among the precons first (`docs/plans/strong-bot-decks.md`, last section); a fourth pool (`BotDeckPool` `casual`) on the landing page's blitz row, a seat's "+ Bot" row, "Fill with bots", the deck picker and the deck builder's starter list, credited on the About page.
- **Hovering a castable card on top of your library shows what a cast would tap** (2026-12-11, the user's 2026-12-08 item): `LibraryTopCard` takes `onEnter`/`onLeave`, and `libraryTopTile` gives them `hoverPay` as a hand card has; checked on the Future Sight manual check (`run-check`'s `hover:` step now reaches a library's top card).
- **A watcher wasn't offered an Away seat** (2026-12-11, the seat takeover's list): a watcher's top strip says "take a seat" while a person's seat has nobody connected, which opens the seat screen and its "Take this seat"; a game on the server sends its watchers the seats again when a connection goes (`tellBystanders`' `watchers`).

- **A tab whose seat moved to another tab kept its stopped board under a toast** (2026-12-11, the last of the 2026-12-10 lobby break-test's list): the page is veiled with "Seat moved", "Play here" (a reload, which takes the seat back) and "Main menu", and a table's copy under it takes no clicks (`notice` `code: "seat-moved"`, `NoticeLine`). The list's wire-only item, a second `start-game` answered "room X has already started", is the right answer and stays.

- **Lobby and seat-takeover leftovers from the 2026-12-10 break-test** (2026-12-11): the host frees the seat of a readied player who has gone (a × on it, "Free this seat: its player has gone"; `PendingRoom.removeSeat` takes a claimed seat with no connection); a click kept through a dropped connection is sent only within 8 seconds of the reconnect (`HELD_GRACE_MS`, `net/useNetworkGame.ts`); a watcher's reload goes on watching when they pressed Spectate (`seatStore.ts`'s `loadWatching`; a device put out of its seat at a table still reloads to the seat screen); the host role goes with the creator's seat as well as their tab (`HostRole`'s seat token), so a creator back in a new tab is the host again and the device that takes over the creator's seat takes the role, not the tab put out; at a table every copy badges the host's seat (`RoomCopy.hostSeat`); and "Take it" ignores a click within half a second of "Take this seat" (`TAKE_IT_GRACE_MS`), whatever click count a phone's double-tap gives.
- **A heartbeat on every connection, logging only** (2026-12-11): `transport.ts` pings each socket every 20 seconds and logs a missed pong, an answer after misses and a close after misses; nothing is ended on them until the live log shows players who are there never miss (`docs/client-gaps.md`, the seat takeover's item 1).

- **The Game menu felt too crowded in a blitz game** (2026-12-10, the user, who picked the four changes): Report a problem, Updates and About & legal share one quiet line at the bottom (the report's box takes the line once opened), Mark loop start shows only while it can be pressed, and a blitz's Save deck goes once saved (`ui/SeatMenu.tsx`).

- **The deck builder's card menu: house-rule pairing too wordy, right-click only** (2026-12-10, the user): the items read "House rule: make commander" and "House rule: pair with X"; a card with no ☆ gets a dashed HR button for them; a plain left click on a row opens the menu, under the row so a double-click still adds (`deck-builder/DeckEditor.tsx`, `CardContextMenu.tsx`'s `flipAbove`).

- **Dragging a card from the deck builder's pool showed the row** (2026-12-10, the user): the drag image is the hover preview's card tile (`setDragImage` in the pool row's drag start), checked in Playwright.

- **"Make commander" dropped the old commander from the deck** (2026-12-10, the user): a commander replaced by a newly starred card goes back into the 99 (`toggleCommander`); Clear commander still takes it out.

- **A waiting-room click made with the connection down, lost when the drop came as the page was being seated** (2026-12-10; found when `e2e/tables.spec.ts`'s waiting-room drop test failed once in a 48-test run and passed 34 times alone). What a page is asked while its connection is down (a seat added, a bot, a setting) is kept and sent when it is back "where it was". A page whose connection dropped before it had its seat, or just as the seat's answer arrived (the page's record of its own status runs a render behind), was noted as still picking a seat; back, it asks for its seat again and is seated, which never matched, so its clicks were never sent. A page seated where it had been on its way to a seat now sends them. `e2e/tables.spec.ts` has the case, its seat request lost with the connection (it failed every time before the fix).

- **Commanders on the seats of a game under way** (2026-12-10; the user asked, seeing the takeover's screenshots: four seats, each a blank box reading "In the game"). The seat screen of a game under way (its link opened with no seat in it, "Take this seat", the device put out of a seat) now draws every seat as the waiting room did: the commander's art, the deck's name, the commanders' names, a bot's and an away player's seat too. A started room reported no deck (`SeatStatus.deck` was `null` once promoted, from before a game under way had a seat screen); `Room.seatStatuses` now reports the commanders the game was dealt, read off the game itself (`PlayerState.commanders`, each in its deck's printing), so a copy on a player's device, a game put back from another device's state and a built board all say, with the deck's name carried beside the game: `GameRecipe.deckNames` from the waiting room at promotion and through a rematch, `TableSeat.deck` in a table's recipe for every copy. The slot's last line, a waiting room's "Change deck", carries what the seat says about itself there ("A bot is playing it for now", the takeover's "Play this seat from here?"), so no seat changes height. Checked in real pages at 1366x768, 1920x1080 and 2560x1440 with two and four seats, on a game the server holds and at a table; `e2e/lobby-seats.spec.ts` finds each seat's waiting-room deck and commander again on the seats of the game. Found on the way: in a waiting room, a player who readied without picking a deck saw "No deck" on their own seat while everyone else's page showed the starter deck the room had given it; their own page now shows it too.

- **Take over a seat nobody is connected to** (2026-12-10; the user chose it from the question the lobby break-test left, which also reverses the server's rule that a seat is never given to another token while its own is offline). A player back on another device, or in a browser that kept nothing, found their seat held and a bot playing it, and could only watch. In a game under way the seat screen now shows a person's seat with no device connected as Away, whether or not a bot plays it meanwhile, with "Take this seat"; the confirm ([Cancel] holding the focus, [Take it]) is in the button's own place, and the page then plays the seat by a token of its own (`takeOverSeat`, `claim-seat`'s `takeover`, `Room.takeOverSeat`; at a table `table-join`'s `take`, `Tables.takeOver`). Never a seat its player is connected to (the server refuses it too, should they come back as it is asked), never a waiting room's, and never by a page itself. The device that had the seat is told where it went when it comes back, and may take it back the same way once it is free. With it: the seat screen of a game under way follows who comes and goes without a reload (`RoomService.tellBystanders`), a table's copy refuses a claim on any seat but its device's own (`RoomCopy.seat`: it accepted one), and a seat a stand-in bot plays reads Away, not Bot, on every device. Tests in `room.test.ts`, `room-service.test.ts`, `tables.test.ts`, `local-tables.test.ts`, `tableSocket.test.ts` and, on both kinds of game, `e2e/lobby-seats.spec.ts`. What it left is in `BACKLOG.md` ("What the seat takeover left").
- **The lobby, joining and rejoining, after trying to break them** (2026-12-10; the user asked for joins, quick reloads, restarts and seat-picking in a game under way to be attacked for what players stumble into). Wire scripts and real pages against the plain server found the faults below; each is fixed with a test, and what was left is in `BACKLOG.md` ("What the lobby break-test left"; the question it raised, taking an away player's seat, was answered and built the same day, above).
  - **A start no longer gives away the seat of a readied player who had dropped**: `RoomManager.promote` keeps `PendingRoom.awayClaims()` for their tokens with a stand-in bot, as a rematch does. Before, the game started with that seat unclaimed, the first page to open the link could take it, and its own player was refused.
  - **A page back from a dropped connection sits down again in a waiting room** (`useNetworkGame.ts`): the page believes the server's `seat` in `room-joined`, not its own last claim, and asks for its seat again with the name and deck it had (`lastSeatAskRef`, `askForSeat`). Before, it showed itself seated where the server had let its seat go, its Ready was refused, and the host saw the seat open.
  - **A closed tab's seat comes back when the link is opened again in the same browser** (`net/seatStore.ts`, `table-join`'s `spares`): the browser keeps the seats it held in each room for a day (several: two tabs of one browser can each hold one), and a tab with no token of its own takes one only while nobody is connected to it. Before, the new tab was shown "Room is full" beside its own seat, in a waiting room, a server game and a table alike.
  - **One connection, one seat, one room on the server**: claiming a second seat leaves the first, and so does a token claimed for a second seat (`PendingRoom.vacate`, `Room.detach`), and a connection bound to another room, or leaving a game without closing ("Blitz again" out of a server game), walks out of the last and stops watching it (`RoomService.bind`, `walkOut`). Before, the old seat stayed "online" for as long as the socket lived and its room was never reaped, and a watcher who went on to another room was still counted, and sent frames, at the first.
  - **A run of quick reloads no longer puts a player on the landing page**: what a page says of itself as it opens isn't counted against the rate limit (`transport.ts`), and a refusal is coded `slow-down` with `retryMs`, which the page waits out before joining again. Before, the bare error in answer to `join-room` read as "no such room".
  - **Pages with no seat hear the waiting room and its start** (`RoomService.bystanders`), a watcher who sits is no longer counted as watching (`satDown`), and a `take-seat` that reaches a game just started claims the seat its token holds instead of being refused.
  - **Smaller things**: a seat asked for with a token that is no string, or empty, is refused (`requireSeatToken` in `room-service.ts`; only a page gone wrong sends one, and `null` made a seat someone sat in that still read open); Ready pressed while the seat was still on its way is sent for the seat the server gives (`afterTakeRef`; it was refused "already claimed"); a double click on "Create a game" makes one room (`creatingRef`); a tab whose seat is taken from another tab with the same token is told, in a notice that stays (`notice.sticky`), and a reload takes it back; a watcher in a waiting room is offered a seat once the table has room again ("A seat is open. [Take it]", or "There is room at the table. [Take a seat]" under four seats); and the seat screen of a game under way says "This game is already under way. [Spectate]" with its seats "Playing", "Away" or "Bot", where it said "Room is full", "No deck", "✓ Ready" and "Pick a deck, then press Ready."
- **A pasted list for a bot** (2026-12-10; the user asked for it): the bot's deck picker in the waiting room has the Import list tab too (`DeckPickerModal`), its list saved to your decks like any import but your active deck left as it was. A bot could already be handed a saved deck; only the paste was closed to it.
- **A rematch no longer waits on a player who is away** (2026-12-10; the user asked for it): a game dealt with a person's device gone seated nothing that could answer their opening hand, since a table's host passes only an away seat's empty windows and a server room's reserved seat had no one. Now a stand-in bot plays their seat (`Room.standInFor`: every table copy dealt from the recipe seats one for each person not online, `RoomManager.rematch` for each carried-over player without a connection) until they're back (`dropStandIn`, from `table-seats`/`resume` or `claimSeat`). Tests in `local-tables.test.ts` and `rematch.test.ts`.
- **Take-backs on or off, kept from game to game** (2026-12-10; the user asked for it): the waiting room's house rules offer Off and On (no limit) where they offered 0-5 or no limit, and the host's choice is remembered on the device (`ui/takeBacks.ts`) and sent to each waiting room it makes; a rematch keeps the room's. On unless turned off. A blitz always has them on, without limit, as before. The server's default and the engine's counted limit are unchanged.
- **House-rule commanders** (2026-12-10; the user asked for it): any creature card may command, and any two cards that could each command may pair. `canCommandByHouseRule` and `validateCommanderDeck`'s `houseRules` (`engine/src/deck-validation.ts`) report them as they do banned cards, not violations: the game's commander rules (903.6-903.10) go by the designation, so only 903.3's deck-building check is waived (`test/house-rule-commander.test.ts` plays one: the command zone, the tax, the trip home, commander damage). A room set to Commander-legal decks only refuses them; the deck builder offers them in the right-click menu and says so in its legality bar; an import's Commander section takes one at its word. Noncreature commanders left out (the user's call).
- **"Report a problem…" in the Game menu** (2026-12-09; the user asked for it before sharing the site more widely; it takes the place of the backlog's "bug-report uploads from a local game"): the player's words go to `POST /report` (`server/src/problem-reports.ts`) with the room and game number that name the game's kept record, after the page has sent the record so far; `npm run games:pull` fetches the reports and prints each beside its game. The About page's privacy and feedback sections say so. A screenshot can't go with it yet (`BACKLOG.md`).
- **An obvious commander in a pasted list is taken as the commander** (2026-12-09; the user, 2026-11-19: "obvious commanders in lists are still not getting recognized"). No failing list was ever given, so the common exports were tried one by one in `server/src/import-deck.ts`: TappedOut's `*CMDR*` and Deckstats' `# !Commander` broke the card's very name (`splitMarkers` now reads and strips them, and any `*F*`-style flag or `#` comment); a commander alone at the top above a blank line is read as one (`commanderSource: "leading"`, only where the pool says the card can lead); and a flat list with its commander on top, grouped by type rather than sorted by name (EDHREC's), is read by its first line unless that line sorts before the next (`settleCommanders`), where the picker used to be shown.
- **Tainted Pact's question names the card it exiled** (2026-12-01, the last of the prompt reviews' findings) — "Put Shock into your hand?", each pass its own card. The engine's `theCardThisWay` (`effects.ts`) reads the one card the resolution under way has exiled, drawn or discarded, when the effect acts on that set; a `may` whose prompt says "that card" or "the exiled card" hands it to the offer as its `aboutCard`, and the client writes the name in its place. Primal Surge ("Put Hill Giant onto the battlefield?"), Spark of Creativity and Synth Eradicator name theirs too.
- **The prompt reviews' remaining fixes** (2026-11-30; the user: "fix the remaining prompt issues too") — a granted ability's question names its granter (`decisionSource.grantedBy`: "Birds of Paradise (from The Tabernacle at Pendrell Vale)"); an X the engine knows is written in where the words explain it (`withKnownX`: Tymna's "Pay 2 life to draw 2 cards?", Pantlaza's "Discover 4?", Palantír's options); target banners word the card's restriction (`filterWords`: "non-Angel creature you control", "nonland, nontoken permanent … with mana value 4 or less", "creature card in your graveyard"), say "1 to 3 targets" where one is needed and which mode a target is for (`slotModes`); a free cast's "Don't cast" says where the card goes (`ifNotCast`: discover's hand, cascade's bottom) and a paid one its cost; searches say they're searches, "tapped", where the rest go and what a cost pays for; a choice whose options aren't the card's printed modes carries the card's words (`context`), and one of players says "choose an opponent"; ward asks "Pay 3 life for ward, or …" (`wardQuestion`); myriad, Sylvan Library, Suture Priest, Sarkhan and Thornbite Staff write in who or what "this/that" is; Liar's Pendulum names the card; Palantír's and Combustible Gearhulk's options name the controller; the stack names a copy and a transformed face as their tiles do; tokens entering attacking, the attack tax, proliferate's "All mine", an indestructible's "survives" and Slaughter the Strong's cap read right. Tainted Pact's "that card" is what's left.
- **The companion is put into your hand from the companion** (2026-11-30; the user: "a choice within the companion zone rather than just a random button that pops up when you have 3 mana") — the panel's "companion" link lights while `take-companion` is offered, and the card's popup has "Put into your hand {3}" (`App`'s companion `castable` on the `ZoneViewer`); the panel's own "To hand" button is gone.
- **The prompt reviews' first fixes** (2026-11-30; the user, after the review over every kept game from 11-22 to 11-30: "Fix it") — a yes-or-no "may" or a punisher's "unless" carries the asking ability's own words (the `choose-modes` offer's `context`, `Game.resolvingText`), shown under the question: The Tabernacle at Pendrell Vale's "Pay {1}" now says the creature is destroyed unpaid, Esper Sentinel's that its controller draws. Decision banners name the asking card by `decisionSource` (`askerName`: a copy as what it copies, as its tile reads), and a token gone from the game while its ability is on the stack by that ability (engine `decisionSourceFor`, client `nameInView`) instead of "obj-489". Target banners read as the cards do ("choose target player", "up to one target …", a count only for several targets), seat words become names (`withSeatNames`), and "another any target" is "any other target". A tutor's search says "put on top", not "back"; "Discard none" / "Exile none" for Mox Diamond's discard and Scroll Rack's face-down exile; "Look at the popup" where nothing can be chosen; riot, unleash, read ahead and card-type lists say what they ask; a choice asked once a player says whose through `about` (Chaos Defiler's "— Alice's —"). What's left is in `docs/client-gaps.md`.
- **A permanent's own menu, protection from auto-pay, and what a cast would tap** (2026-11-30; the user's asks) — right-click a permanent of yours: *Resolution priority* (a level; among your simultaneous triggers a higher one resolves first, the engine's order within a level, and "when it matters" doesn't ask about two at different levels) and *Protect from auto-pay* (the auto-payer taps it only when nothing else can pay), kept in the game state as `PermanentPreference` and marked on the tile. Hovering a castable hand card or a cast or ability in a menu shows what paying would tap (the engine's `paymentPreview`, the offer played on a copy of the game) and which floating mana it would spend, a pool drawn as a count getting a "−n"; one that would tap a protected permanent says so. Checked live at 1366x768. Touch has none of it yet (`BACKLOG.md`).
- **Order my own triggers: when it matters** (2026-11-30; the user's Nick Fury game, kept as BWGSE: Avengers Quinjet's put from the hand beside Kindred Discovery's draw, Iron Man, Armored Avenger in hand) — Settings → Priority's checkbox is now a choice of never, when it matters, or always. When it matters asks only where the engine's own order can't settle it (`trigger-order.ts`'s `triggerOrderConflict`: two triggers that each change what the other uses, or a put from the hand beside a draw, an entry or life gained that a card it could put triggers on), and the dialog says why under its heading. The wire's `orderTriggers` and the `orders-own-triggers` input carry `TriggerOrderSetting` (old records' booleans still replay). In the dialog, one ability's triggers from several sources are one row ("Soul Warden ×2", by `TriggerOrderEntry.ability`), and a list of more than three rows has ⤒/⤓ to send a trigger to the top or bottom in one click: checked live on a 15-trigger board, 2 and 4 players at 1366x768. `run-check` gained a `select:<label>=<option>` step for a setting's dropdown. A link in the dialog switches to picking the triggers one at a time, first to resolve first (the user's ask: "select the next trigger as each resolves", kept up front for rule 603.3b), with Undo and an early Confirm that leaves the rest as listed.
- **Partner commanders fill the command zone where there's room** (2026-11-29; the user, room BP2YR at 2000 px: Tymna and Tana were two strips) — in a quadrant the pair's art grows into the rail's spare height, up to a single commander's, the library kept at half a card; a revealed top card (Courser of Kruphix) keeps a whole card's height first, so the pair grows only past it (`App.css`, `.commander-tile.paired`).
- **A trigger asked again says how many more are coming** (2026-11-29) — the `choose-targets` offer carries `sameStillWaiting`, the waiting triggers of the same source and controller (copies counted), and the banner reads "(2 more from it after this)" (`decisions/choose-targets.ts`, `trigger-count-prompt.test.ts`).
- **The log names who chose, and Archangel of Strife shows each answer** (2026-11-29; B335 and B337's display gaps) — `creature-type-chosen` carries `chooser` when it isn't the controller or every player chooses (Callous Oppressor, Archangel of Strife), and `VisibleObject.chosenBy` draws each player's answer as a flag on the card; Cloak and Dagger, Entwined's second slot reads "controlled by target 1's controller".
- **The log names the player a creature can't attack** (2026-11-29; Chaos Dragon, found 2026-11-25) — `restrictions-imposed` carries `atPlayers`, the player each bound "can't attack" or "attacks if able" names, and the line reads "can't attack Dave this combat".
- **Small display fixes** (2026-11-29): Gorex, the Tombshell's X box asks "how many cards to exile from your graveyard" (`xCost.exilesFromGraveyard`); a "hexproof from" counter draws hexproof's glyph; a tile's keyword discs stop above every corner chip, up to three stacked; the image fallback's type line puts supertypes first; the scenario builder's damage cap reads lethal damage by power under Zilortha (`VisibleObject.lethalByPower`).
- **A hand card with cycling or a hand ability opens its ways-to-play menu** (2026-11-29; the user, 2026-11-28: a click cast the card outright) — the menu lists the cast beside Cycle, Suspend, Foretell and the hand abilities (ninjutsu, channel), each with its cost; the pills on the card stay (`App.tsx`'s `handExtraWays`).
- **A deep stack can be shown as a list** (2026-11-29; the user, kept game CHH2A: entries past the seventh sat hidden behind each other) — from four entries a list tab beside the stack's eye lays every entry out in order, up to four across and scrolling, each readable and pickable (`ui/Stack.tsx`, `stackSeeThrough.ts`).
- **"Blitz again" deals three new bots, beside a Rematch against the same ones** (2026-11-29; the user, 2026-11-28) — a blitz's end screen has both, each saying which bots it plays; Blitz again opens a new room with the same deck and skips the decks just played (`useNetworkGame.ts`'s `blitzAgain`; `e2e/rematch.spec.ts`).
- **A mill or exile of a library's revealed top card peels it off face up** (2026-11-29; the user, 2026-11-28) — it started as a cardback turning over into the card already showing, and the card stayed on the pile once gone; now it leaves face up and a cardback counting what's left covers the pile until the next board (`AnimationLayer.tsx`'s `peelFrom`).
- **Delayed abilities and emblems show the printing their source's owner chose** (2026-11-29; the user, kept game CHH2A, round 8: Ephemerate's rebound drew another art) — the deck had brought a printing of Ephemerate, and the delayed-ability tile looked its art up by name alone, which finds the default one. The view now sends `art` beside `source` on each delayed trigger (the source card's owner's printing) and each emblem (`view.ts`'s `sourceArt`), and `emblemToVisible` draws it; `view-delayed-triggers.test.ts`.
- **A "choose two" permanent's badge names both choices, in order** (2026-11-29; B344's Illusionary Terrain) — `VisibleObject.chosen` now joins `chosenOnEnterAlso` after `chosenOnEnter` ("Forest, Island"; Tablet of the Guilds' two colours, each a word on the badge), `illusionary-terrain.test.ts`.
- **The landing page says a lesson is being set up** (2026-11-29; the user: the site looked frozen after the site tour's "Tour the board") — a turning "Setting up the practice table…" notice while a lesson's room is on its way, from the first paint when the page loads at `?tutorial=`.
- **"Pass through combat" no longer passes the windows of a player being attacked** (2026-11-28; the user, kept game CHH2A) — an attack paused the player's auto-pass, and the setting then passed the combat windows anyway, Ephemerate in hand with the mana for it (found by replaying the game through the room as a copy answering for that seat, with those settings). `room.ts`'s `passesByPreference` keeps a combat window when its holder is being attacked, as `skipAbilityOnly` already did; a window with nothing to do in it still passes. Two room tests, and one for an attack whose creature puts a trigger on the stack.
- **Auto-pay keeps the only source of a colour, and a power-up's colours** (2026-11-28; a player's reports, kept game 25ATN) — a colour's demand in the keep score is now the most pips one card wants of it, others adding a tenth: two {W} cards outweighed one {U}, summed, and Captain America's Shield's equip took the only Island (Bruce Banner). And `otherCardCosts` adds power-up costs: our permanents', and the card being cast's less by its mana cost (Nick Fury cast with the only Swamp, his power-up then uncastable). `mana-payment.ts`, `game.ts`, `test/mana-keep-colors.test.ts`.
- **The log counts a doubled trigger** (2026-11-26; a friend's game where Y'shtola under Delney, Streetwise Lookout looked to deal damage from nowhere) — a trigger that triggers an additional time goes on the stack as one entry standing for its instances, each resolved on its own; the History announced each such entry once, so four Y'shtola triggers were logged and eight resolved. `ability-triggered` now carries `copies` and the line reads "×2". `doubled-trigger-log.test.ts`.
- **Each player's latest choice beside their name** (2026-11-25; the user: add a "chose ___" to the row with the name "to keep track of recent choices by bots/players"): `ui/latestChoice.ts` reads the log back for each player's newest modal mode, creature type, colour or player chosen as something entered, card named, number, permanent or player chosen, pile, revealed secret choice or vote, and `PlayerPanel` shows it on the name row (`.pp-chose`: "chose blue", "named Sol Ring", "chose: Permanents you control gain indestructible…") with the log's own line on hover, through the turn after it. Not targets, "you may" answers or random picks.
- **A page left open across a deploy says a new version is out** (2026-11-25, a bug report: a friend's exile button wasn't lit on a page loaded before the deploy that added it): the build writes its id into `version.json` beside `index.html`, an open page reads it when it comes back into view and every five minutes (`ui/newVersion.ts`), and where it names another build the page says so and offers a reload, never reloading by itself: a line at the bottom of the landing page, a lobby, the library, the deck builder and About (`NewVersionNotice`), and in a game the first entry of the Game menu with a dot on its button, nothing over the board. Checked in a preview of the build with the file changed by hand: all three places, and the game came back after the reload.
- **Effects held for a later turn are listed too** (2026-11-25; the user: "work on the held for later turn effects"): an effect that starts "during that player's next turn" (Sphinx's Decree, Azor's, Taunt's, Willie Lumpkin's) is listed from the moment it's made, headed "During Bob's next turn", and as that turn begins it becomes the turn's own effect, still named. A prohibition (Silence's "can't cast spells this turn"), made with no words of its own, now takes its card's. Manual check: Sphinx's Decree.
- **Effects that last for a while are listed beside the emblems** (2026-11-25; the user, 2026-11-24: "include end of turn effects into emblems 'zone'"): what a resolved spell or ability left on a player or on the game — a timed static ("players can't gain life this turn"), a player effect (Teferi's Protection, until its caster's next turn), a combat rule over the game (Maximum Carnage's "until your next turn, each creature attacks each combat if able"), a prevention or replacement that isn't on one permanent (Fog, a Reinforced Bulwark's shield), and hexproof, extra combats, extra turns and unpreventable damage worded from the state — is in every seat's view (`PlayerView.lastingEffects`) with what made it (`MadeBy`, the ability's own words, recorded as it's made) and when it ends. The player's emblems button reads "effects N" and opens them as cards headed by when each ends. What isn't covered yet is in the backlog. Manual checks: Skullcrack, Teferi's Protection.
- **A card every player saw go into a hand stays known** (2026-11-25; the user: "track down more effects that give knowledge as to cards in hand, such as bounce spells"): a card that went into a hand from a public zone (a bounce, a regrowth, a counterspell that returns it, a card returned from exile) or was revealed into it ("search … reveal it, put it into your hand") or in it is face up to every player for as long as it stays there, across turns (`VisibleObject.knownToAll`, from its open public stint; `Game.trackPublicity` now keeps one open for a card the resolution moving it revealed). Another player's hand button counts them ("hand 3 · 1 known") and its viewer shows them; in your own hand they carry a "known to all" flag. A draw stays hidden. What one player alone knows (a private look) is still in the backlog. Manual check: Unsummon.
- **A graveyard or exile you can play from is lit** (2026-11-25; the user: "a highlight around all players' graveyard and exile zones whenever you can cast a card or activate an ability from there"): the zone's button on any player's panel glows in the accent colour while something in it can be cast, played or activated now (flashback, escape, an adventure waiting in exile, a permission, a graveyard ability), by the same test the zone viewer offers them by. Manual checks: Think Twice, Bonecrusher Giant.
- **Delayed abilities are listed beside the emblems** (2026-11-25; the user: "so players know when something will return to the field at the end of the turn or rebound at the start of the next turn"): every delayed triggered ability waiting to trigger is in each seat's view (`PlayerView.delayedTriggers`), and its controller's emblems button opens it as a card: when it triggers, its text and the cards it acts on (a flicker's exiled card by its link). The button reads "delayed N" in the warning colour while one waits. Manual checks: Flickerwisp, Recurring Insight. The other half of the item, effects that last until end of turn, is still in the backlog.
- **A player's chosen modes are shown to the table** (2026-11-25; the user, 2026-11-24: "when a player chooses a mode have a popup say what they chose"): a modal spell's or ability's modes, chosen as it's cast, activated or put on the stack (`modes-chosen` marked `modal`), are held up in the reveal tray for every other seat: "Bob chose for <card>", the chosen modes' words, then the card (`AnimationLayer`, `animationSchedule.ts`'s `isModalChoice`). A "you may" or a choice on resolution isn't shown. Manual check: Etherwrought Page.
- **A card says who owns and controls it when the board doesn't** (2026-11-25; the user, 2026-11-24): a permanent someone else owns carries an "Own <owner>" chip, and one attached to another player's permanent (drawn under it) a "Ctrl <controller>" chip, each in that player's seat colour, with a tip in the hover card (`CardFlags`' `ownedBy`/`controlledBy`). Manual checks: Control Magic, Pacifism.
- **A non-land permanent with a tap ability shows {T} on its tile** (2026-11-25; the user, 2026-11-24): untapped, a small {T} in the art's top-right corner, from its rules text as it now reads (`ui/tapAbility.ts`); tapped, the large one across its art as before. Manual check: Sol Ring.
- **Day and night stand out in the top strip** (2026-11-25; the user, 2026-11-24, "missing from the display"): it had been in the turn readout since 2026-09-07, as muted text that went unseen; now a pill, gold for day and indigo for night, whose tooltip says what changes it (rules 731, 502.2). Manual check: Brutal Cathar.
- **Bracket 4 decks are a player's to bring** (2026-11-24; the user: "make the bracket 4 decks available in the deck builder as starter decks and in the lobby as decks that people can choose"): the real players' decks (`STRONG_DECKS`), a bot's only since 2026-11-11, are listed after the starters in the deck builder (each under its own title, "by" its creator; made active, blitzed or duplicated like any starter) and are your own seat's Bracket 4 tab in the lobby's deck picker. An active one is saved by its name (`BuiltInRef`'s `strong`, `decks.ts`), not an index: that list is generated and grows. The picker's box now widens with the interface's scale, as the deck builder's rail does since the same day (a 1440p monitor's larger text ran a five-colour deck's "active" badge over its Blitz button, and wrapped the picker's fifth tab).
- **A seed can be pasted in the waiting room** (2026-11-24; the user: "add the ability to paste in a seed when in a lobby, defaulting to random"): the room settings' Seed box (`RoomSettingsPanel`, `RoomSettings.seed`) takes a 32-bit seed, bare or as a game log's first line names it, and the game deals its shuffles from it; empty is a fresh random seed, and a rematch deals a fresh one.
- **Every way to play or use a card from the hand, checked in the client** (2026-11-24; the user: "make sure they all render and are usable"). One representative card for each of ~75 hand mechanics (channel, bloodrush, ninjutsu, forecast, transmute, reinforce, spirit guides, every cycling kind, suspend, foretell, plot, and every alternative or extra cost: evoke, emerge, blitz, dash, impending, prototype, morph and disguise, warp, sneak, web-slinging, spectacle, surge, the pitch spells, kicker and its sixteen keyword kin, replicate, splice, assist, adventure, omen, split and fuse, MDFCs, More Than Meets the Eye, mutate, bestow, cleave, awaken) was put in a hand through the scenario builder and played by clicking: all offered, all usable. What was fixed: Lashknife-style "tap a creature" and the Bringers' mana-only alternative costs said nothing on their rows, a landcycling's pill said "Cycle", a hand ability with no keyword showed only its cost, the fused split row didn't say "fused", Invigorate's row repeated itself, ninjutsu's greyed pill said "Can't pay its cost", and a sneak cast that was a card's only way went off on a bare click, returning the attacker unasked (sneak, web-slinging and harmonize now always get a labelled row).

- **The landing page blitzes against the bracket you pick** (2026-11-24; the user, of two mock-ups: "I prefer the three buttons"). The one Blitz button, which always dealt Bracket 3, is three: Bracket 2, 3 and 4, each saying where its decks come from, under "Have a deck copied? Blitz it against three bots at". A test reads the bots' decks off the room server's `add-bot` messages; it caught Bracket 4 dealing Bracket 3 (the bracket read from a stale closure).
- **Blitz from the deck builder, import in the lobby, and the bot pools named as brackets** (2026-11-24; the user: "I want blitz buttons on all the decks in the deck builder and the ability to import a list directly in the lobby … Might be worth renaming these to bracket 2/3/4 because that is effectively what they are"). Every deck in the deck builder's list, saved or starter, has a Blitz button: the same blitz as the landing page's against Bracket 3 (`blitzUrl`, `?blitz=<key>` read as the game page's socket opens), or why not under the row; one check, `lobby/blitzDeck.ts`'s `blitzReady`, serves both. The lobby's deck picker has an Import list tab for your own seat, importing through the deck builder's own path (`importAndSave`) and so saving the deck to your decks. The bot pools read Bracket 2, 3 and 4 (precon, upgraded precon, real player's deck, which the hover hints still say), the seat's and Fill with bots' buttons a digit each under "Bracket". `NetworkGame.blitz` takes the pool to deal from (`options.against`), for a landing-page bracket choice still to be judged.
- **The lobby on a phone: seats in two rows of two** (2026-11-24; the user's screenshot: "could we split the players into 2 rows on a view like this?"). Four seats in a row were about a hundred pixels each on a phone, names cut to "A.." and the bot buttons spilling out. On a touch device whose seat board is under 640px they now go in two rows of two, each twice as wide; a tablet and every desktop window keep the row of four. And the lobby leaves the corner toolbar's height at its foot, so "Strong" and Start game scroll clear of the "?" and the cog.
- **The landing page's corner buttons fit a phone** (2026-11-24; the user's screenshot: "the home page crops the buttons that are supposed to be on the bottom right"). The corner toolbar was one fixed row wider than a phone, "Built with Claude Code" off the screen and "Send feedback" cut, and it covered the legal notice. It is now capped at the window's width and wraps its links onto rows above, "?" and the cog in the corner; a touch device's landing page leaves the toolbar's height at its foot (`--corner-toolbar-h`). A desktop window has room for one row: nothing moves there.
- **Rewatch a game from its exported log** (2026-11-23; the user: "replay the game from the downloaded player's perspective", no calculations, a menu for the pace and the History's entries to jump to). The History's Export log now writes the game's replay after the log's lines (every frame the tab was shown, kept as patches over the one before, gzipped): Settings on the landing page, "Watch a replay…", opens the file on the ordinary game screen from that seat — hidden cards hidden — with a dock to play, pause, step a move or a turn back and on, drag through the game and pick a pace (Slow, Normal, Fast, Skim), and a History of the whole game whose entries jump to their moves. No engine runs: the boards are the ones the player was shown (`client/src/replay/`, `docs/architecture/client.md`). Only games played since record one; a page reloaded mid-game keeps the game from the reload on.
- **By touch, a card on the board is read by a long press, at a size to read** (2026-11-23; the second piece of the touch view). A finger has no hover: a tap opened a permanent's card and clicked it at once, so while attackers or targets were being picked the tap that read a creature picked it, and on a phone showing the page shrunk the card was 61 of the screen's pixels wide. By touch (`useHoverPopover`) a long press opens the card and clicks nothing; a tap still opens it after doing what a click does, except on a permanent a decision is picking from; the next touch elsewhere closes it; the card (150 of the screen's pixels wide) and the ability menu (buttons 44 tall) are sized by `--touch-k`. A mouse's page is unchanged. `e2e/touch-read.spec.ts`.
- **By touch, the hand opens by a button and a card is played by a second tap** (2026-11-23; the user's friend, on a phone: the hand is hard to open by hovering at the bottom of the screen). A tap is the hover and the click at once, so the tap meant to raise the lowered tray also played the card under it. On a touch device (`ui/touch.ts`: `(hover: none) and (pointer: coarse)`, not the window's width or the user agent, which says "desktop" in Chrome's Desktop site mode) the lowered tray takes no taps, a **Hand** button raises and lowers it, the first tap on a card picks it and the second plays it, and the button, the Pass bar, the decision banner and the hand's cards are a finger's size however small the page is drawn (`--touch-k`). A mouse's page is the same to the pixel. `e2e/touch-hand.spec.ts`.
- **A hand ability that can't be used is shown greyed, with why** (2026-11-23; a player left a game holding Colossal Skyturtle with one of its two channel abilities missing, kept game FNWFF-1: an opponent's Bojuka Bog had exiled their one graveyard card, so "return target card from your graveyard" had no target, and nothing said so). `Game.unavailableHandAbilities` lists the abilities of the seat's hand cards that work from the hand (channel, ninjutsu, forecast) and aren't on offer, each with a reason in a player's words ("No card in your graveyard to target", "Can't pay its cost"), read off the engine's own refusal; `Game.viewFor` puts them in the seat's view (`PlayerView.unavailableHandAbilities`) while it holds priority. The hand draws each as a grey dashed pill beside the gold ones, its reason in a bubble over it while the card is under the pointer. Checked live at 1366x768, 1920x1080 and 2560x1440, and in a four-player room. `engine/src/test/unavailable-hand-abilities.test.ts`, one manual check.
- **A revealed top card of a library stays seen once it's drawn** (2026-11-22; a bug report by text: "effects that reveal the top card of a player's deck, separate from drawing, don't have those cards appear visible after they're drawn. Lantern of Insight, Courser of Kruphix etc"). A card an effect reveals and then puts in a hand shows face up in that hand to every seat until the turn ends (`revealedThisTurn`); a top card played revealed (rule 401.5) is shown by a rule of the view alone, so nothing recorded it, and drawn it turned face down. `moveObject` now adds a card to that list as it goes from the top of a library to a hand while that top card is revealed to every player (`view.ts`'s `libraryTopRevealedToAll`), each card of a multi-card draw as it is drawn; not a card one player alone may look at (Augur of Autumn, Xanathar). `test/revealed-top-drawn.test.ts`; checked live.
- **A bot can play one of your saved decks, picked by hand** (2026-11-22; the user: "add back the ability to have players assign bot seats their own decks. It should remain a manual choice though"): a bot seat's deck picker ends with a My decks tab; the "+ Bot" buttons and Fill with bots still deal only curated decks. `DeckPickerModal`'s `forBot`.
- **A lost connection is a small mark, and the game plays on under it** (2026-11-21; the user: "remove the intrusive disconnected/reconnecting screen and replace it with a small indicator somewhere on the page, and buffer actions or something so that the experience for the players is still smooth"). The box over a greyed screen is gone: a "Reconnecting… Retry now" mark sits in the bottom-left corner (`ConnectionMark`, `.connection-mark`) and the screen under it stays as it was and usable. **A game with other people in it** (a table) no longer hears of the drop at all: the tab's copy stays (`TableCopy.linkDown`), the player's own moves are made on it at once and kept, and when the server is back the worker asks for the table from the place the copy holds and the copy takes in what it missed and sends its own (`resume`, `LocalRoomHost.serverUp`, `HybridSocket`'s quiet reopen; before, the page went back through its seat and the copy was dealt again, anything unsent lost). If the table moved on meanwhile (the host passes an absent player's empty windows; someone conceded) what was done on top is taken back by the undo that was already there, and the player is told. Bots and absent players are left to the other devices while the link is down; a rematch dealt meanwhile, or a server that restarted, falls back to joining again as before. **A waiting room and the landing page** keep what is clicked (40 messages at most) and send it once the page is back where it was. **A game the server holds** (a browser that can't hold a copy) shows the mark and takes no move until it is back: there is no game on the device to make one on. `server/src/test/local-tables.test.ts` (kept and sent; taken back with a notice; a rematch meanwhile), `client/src/local/tableSocket.test.ts`, and two tests in `e2e/tables.spec.ts` that hold a page's connection down (mid-game, a pass made offline; the waiting room, a seat added offline). Not built: a manual-check board (the builder can't drop a connection); `tables:fuzz` doesn't drop connections yet.
- **House rules in the waiting room, and the first one: take-backs** (2026-11-21; the user: "adding an additional settings (house rules) menu to the lobby. The first one is … how often a player can take back an action per game … take a snapshot of the game at the beginning of each turn and give players the option of returning to that gamestate"). A "House rules" box under the room settings (`HouseRulesPanel`), the host's to set: take-backs per player per game, Off (the default), 1, 2, 3, 5 or no limit (`RoomSettings.takeBacks`); a blitz, which has no waiting room, plays with no limit. In a game that allows them the Game menu has "Take back… (N left)", which lists the turns to go back to the start of: the turn in progress and the few before it, one per player (a turn with nothing left to play ends by itself, so the turn in progress alone left a player's own turn out of reach the moment they'd want it). Any player, at any moment, at once and for everyone; the log says who. The whole state goes back, the random stream with it, so the same cards are drawn again. Engine: `take-back.ts` (`GameConfig.takeBacks`, `GameState.takeBacks`, `Game.markTurnStart`, a `turn-taken-back` event, `PlayerView.takeBacks`); the starts live in the state, shared by `cloneGameState` and counted by turn in `stateDigest`, so every device's copy, a device dealt a state and a reloaded solo game hold them. Room: a `take-back` `RoomInput`, made out of turn like a concession, applied through `Room.putGame`; `Room.applyInput` marks the turn's start before the first input of each turn. Not back past a concession (the player chose to leave), not by a player who has left, not once the game is over. `server/src/test/take-back.test.ts`; the copies and tables fuzzers take turns back at random too (154 landed over 240 games, every copy the same). Not built: a manual-check board (the builder's boards can't set a house rule), and anyone's consent (the user: at once).
- **The art credit is at the foot of the card, beside the P/T box** (2026-11-21; the user: "Could we move the artist credit to the bottom of card's text box area? Two lines instead of one and the same height as the power/toughness and loyalty indicators, so they can be squeezed to fit the space on cards with the indicators"). `CardTile` ends in a row of its own (`.ct-foot`): the credit on two lines, "Illus. {artist}" over the copyright, and the P/T box or loyalty shield at the right end. The credit is the row's height and takes the width the stat leaves, its type sized to the wider line (`ArtCredit`'s `fit`, now two lines; `useArtCreditArtist`), so it squeezes beside a stat rather than wrapping. It was one line along the foot of the art, over the picture. The P/T box was pinned over the text box's corner with padding to keep the last line out from under it; the text box now simply ends above the foot, and a card's chips sit above the credit. A board tile's P/T is unchanged. It shows on every card, the hand's fan and the mulligan included (the user, the same day: "The credit shouldn't only appear on hover"; over the art it had been hidden in the fan). Seen live on a creature, a planeswalker, a hand's fan and its grown card, the mulligan, the zone viewer and the stack, at 1920x1080 and the fan at 1366x768.
- **The cohesion audit's page-by-page items (13-15, 17, 18, 21, 22)** (2026-11-21, the same "go ahead with the next items"). The three pages' titles are one size (`--text-2xl`, 32px: About's was 42, the library's 22, the deck builder's the browser's 2em). The deck builder's type chips read "Creature" as the library's do. The library overlay's printings are drawn as rows before the pointer reaches them. The deck builder's legal notice closes its column, at the foot of the page under a short view, where it floated a line under the empty prompt. In the lobby the "other" starting-life box is a themed field (a `number` input gets no baseline, and the browser's grey box read as disabled), and another seat says "✓ Ready" or "Not ready" where it had a blank gap. A targetable player panel tints under the pointer. A finished game's top bar says "Game over" alone, not the last turn and step with a pip lit, and the bottom strip's copy of the result waits until the dialog is put aside. Left as the user's calls, in `docs/client-gaps.md`: the deck builder's text-card preview (16), the hand's art-first card faces (19), board-tile radii and the pill labels (20). Seen live at 1920x1080.
- **The cohesion audit's items 4-12: the site-wide ones** (2026-11-21; the user: "Go ahead with the next items"). The primary button is last in its row everywhere: the mulligan reads Mulligan | Keep, and the Game menu's three confirmations and the deck builder's Delete read Cancel first. Cancel beside a gold button is a button: the blitz panel's and the tour's "Exit tour" were underlined links. Every text link answers the pointer the same way (a step brighter, a heavier underline; `.link-button` moved to `index.css`), where the footer's changed colour and the About page's and the back links did nothing. Every page's way home reads "← Main menu" ("← Deck Blitz" and "← Back" before; the deck builder says "← Back to the room" when it came from one). The library's card overlay and the deck picker close with the word "Close", as the eight other dialogs do, not a bare ×. "Start Game" and "Pass Turn" are "Start game" and "Pass turn", in the tutorials' text and the tests that name them too. A zone or pile viewer that is a choice has the gold edge everything that asks has. The settings popover's headings are the muted spaced caps every other section label is, and the top bar's and the deck list's buttons are `--text-sm`, not a size under the rest. The audit's "the decision banner is dark while declaring attackers" was wrong: its gold ring pulses, and the screenshots caught both ends. Seen live at 1920x1080 and the top bar at 1366x768; the choice viewer's edge by its style, not reached in play.
- **The cohesion audit's first three: one focus ring, gold checkboxes, the confirming button as the primary one** (2026-11-21; the user: "examine all the elements on each page and in each stage of the game … list any changes that you think should be made to make the website more cohesive", then "get started on items 1-3"). Only `input` had a styled focus ring, so a button, link, select or textarea reached by Tab drew the browser's white rounded one: `index.css` now has one `:focus-visible` ring for all of them (2px gold, square; text boxes the dimmer gold). Checkboxes ticked in the browser's blue beside gold sliders: `accent-color` is set at the root. `button.primary` was on the mulligan's Keep and the zone viewer's Confirm alone: it is now on every decision's confirming button in `App.tsx` (Confirm, Remove, Discard, Cast, Done, "Confirm piles", the convoke and waterbend taps; "Attack with N", "Block (N)", time travel and proliferate once something is picked), the pile viewer's, the lobby's Start Game (a green outline before), the landing page's Join and Blitz and the deck builder's Import. Seen live at 1920x1080 and, for a four-player attack, 1366x768; Pass stays plain. The audit's other 19 items are in `docs/client-gaps.md`.
- **A preparation card shows its prepare spell** (2026-11-18; a bug report: "Studious first year doesn't show its prepared spell in hand"): the view sent a card's other spell (`VisibleObject.spellFace`) only for an Adventure or an Omen, so each of the pool's 67 preparation cards read "you may cast a copy of its spell" with no spell on it. `viewFor` now sends the prepare spell (rule 722.2: name, cost, type and text) in every zone and on a copy of the card, a token among them (722.2b) — on the battlefield too, unlike an Adventure, since it's what a prepared permanent's controller casts. The tile draws it in the block an Adventure has. `view-spell-face.test.ts`; seen live in hand at the three sizes with two and four players, and on a permanent's hover card. `run-check.mjs` has a `hover:<card>` step from this, which leaves the pointer on a card for the shot.
- **Aiming at a spell on the stack says what it's asking** (2026-11-18; a bug report: "when targeting an item on the stack with insidious will … there is a flashing yellow line in the bottom right of the screen with no indicator as to what you are supposed to be doing"): a target step whose only legal targets are spells on the stack drew no prompt (2026-09-13, when the prompt was a row of name buttons doubling the stack's cards), and since the pulse moved to the banner's own ring (2026-10-14) the empty banner showed as that ring, collapsed to a line. It asks like every other target now — "Cast Insidious Will: choose spell (1/1)" with Cancel — for Counterspell and every spell or ability of the kind. `resolve-arrows.spec.ts` checks the prompt at the three sizes; seen live at two and four players.
- **A sacrifice of several picks each member of a folded tile** (2026-11-18, `aa6ebf0ce`; the review): "sacrifice four lands" with six identical Mountains in one tile had no answer the board could build — a click picked the tile's first member and the next un-picked it — so the game waited on that seat until it conceded. Each member is its own pick now, as for proliferate, and the badge reads "☠ 4/6". Checked in the real page with two players at 1920x1080 and four at 1366x768; manual check "Wildfire: four of six identical Mountains are sacrificed from one tile".
- **Long type lines and names are shown whole, and the art credit fits its box** (2026-11-17; the user: "Can you examine how long typelines on cards render?", then "Names also need to have this issue solved" and "shouldn't the credit text better fit the box?"): the type line was one line with an ellipsis everywhere but the hand, which shrinks it. Measured over the pool's 32,685 card faces, the board's hover card, the stack and the graveyard and exile lists cut 4.4% of type lines at 1920x1080 and 2560x1440 and 14.6% at 1366x768 ("Legendary Creature — Human Wi…"), and the hover card is the only place a permanent's types can be read: Urza's Saga under Dryad of the Ilysian Grove read "Enchantment Land — Urza's …". Now a card with a title bar wraps its type line and its name onto another line (the hover card and the stack wrapped only the name; the lists and the builders' previews cut names too), and a board tile's name strip, one line of a fixed height, shrinks a long name to fit (to 0.62 of its size, never under the strip's smallest text; past that the ellipsis, with the whole name in the hover card — on a crowded four-player board at 1366x768 that is names past about 20 characters, where it was 14). Scrolling the line after a hover was the other idea: the hover card can't be hovered itself, and text in motion reads slower than two lines. The art credit's one line was sized from its character count at half an em each and stopped 10-20% short of the art's right edge; it is sized from the text's measured width (`ui/textWidth.ts`) and ends at the edge. Checked at the three window sizes on a two-player and a four-player board: nothing cut, credits at 98-99% of their box. Not changed: the image fallback's type line (`CardImage.tsx`) leaves out supertypes.
- **Every event in the History has a sentence** (2026-11-17; found reading the user's exported log for the rules audit): 27 of the engine's 207 event types had no wording and printed as their JSON. In a real game that was a line of JSON for every mana ability and for each commander's move to the command zone, in the ordinary History as well as the Detailed view, since 2026-11-13 when those two events were added to the engine without a sentence. Each now reads as words ("Toby discovers 4 and finds nothing", "Colossal Dreadmaw explores: Forest, a land"), the four that only repeat another line are kept to the Detailed view, and the switch that words events is exhaustive: an event added to the engine without a sentence fails the client's build. The backlog's read-through of a couple of logs for sense is still open.
- **"Export log" in the History panel** (2026-11-17; a bug report: "the History tab's Export log button is missing"): there had never been one. The two logs the user had saved (2026-11-14 and this one) were the Detailed view selected and pasted into a file, which is why each line's number sat on a line of its own. The log's header row now has Export log beside the Detailed switch: it saves every event (the Detailed view's lines, whichever view is showing) as `gamelog-<room>-<seed>.txt`, one event a line, its number and a tab first, each card named as the seat's own log names it (a card the seat never saw stays hidden). The History panel is one component for every seat, a spectator, a finished game (behind "View the board") and a solo game in the page, so the button is in all of them: each was clicked through. `ui/logExport.ts`, unit tests for the text and the file's name, and Playwright tests that click the button in a two-player and a four-player room and read the file back against the Detailed view, and in a local blitz. Still open in BACKLOG: the end screen's full log with every hand revealed.
- **A board's tiles glide when they shift** (2026-11-17; the user: "when a player's board has the tiles shift it isn't so abrupt"): the board is redrawn whole with every frame, so when a permanent entered or left, or a stack of identical ones split (a land tapped out of a x2), every tile after it jumped to its new place. Each tile that was on the board before now eases there from where it stood (`ui/tileShift.ts`, the hand fan's 320 ms times the viewer's speed, about half a second at the default), changing size on the way if the board refitted its tiles. A gliding tile takes no pointer, so tiles passing under a resting pointer don't open their hover cards; the target arrows aim at where a tile will rest. Off under reduced motion. Unit tests and a Playwright test that fails without it.
- **The scrolling backdrop keeps its place between the main menu and the lobby** (2026-11-17; the user: "make it so that the position of the scrolling background image persists between the main menu and the lobby"): the landing page, the seat picker and the waiting room each mount a backdrop of their own, so its drift started again from the first frame at every change of screen and the art jumped. A backdrop now notes how far its animation had got as it leaves, and the next one starts there before its first paint (`lobby/MenuBackdrop.tsx`'s `driftAt`): menu to lobby and back is one unbroken drift. A Playwright test, which fails without the change (the lobby's drift read 0).
- **A big reveal stays up long enough to read, with every card on screen** (2026-11-17; the user: "check if an opponent revealing a large number of cards (10) from the top of their library is legible right now? I feel like it happens too quickly"): it wasn't. Any reveal was held for one card's 2.6 s (3.9 s at the default speed) in one unwrapped row at a fixed size, so ten cards had under 0.4 s each and ran 2172px across a 1920px screen, the first and last cut off (four of ten off the edges at 1366x768). The hold now grows with the cards (`revealHoldMs`: 0.5 s more for each past the first, to a 10 s ceiling before the viewer's speed — ten cards 10.6 s at the default), with fades of fixed length at its ends, and the cards are sized and wrapped into even rows to fit (`ui/revealLayout.ts`; one row of ten at 1920x1080 and 2560x1440, five and five at 1366x768). Reveals showing together share one tray rather than drawing over each other. Still unpaced and never dismissed: the game goes on under it. Dev rooms `RVEAL`/`RVEA4`, unit tests and a Playwright test at the three sizes.
- **"Fill with bots" in the lobby, by deck strength** (2026-11-17; the user: "add an option to fill a lobby with bots with decks of a certain strength"): the host's room settings end with Fill with bots — Precon, Upgraded, Strong, the strengths of a seat's own "+ Bot" buttons — and one click makes the table a full four: a bot in every seat nobody holds and in each place left, each on a different deck of that strength. Three opponents had been two "Add player" clicks and three bot clicks. It is one `fill-bots` message (`PendingRoom.fillWithBots`), since a seat not yet added has no id for an `add-bot`: the server checks every deck first and seats all or none. With nothing to fill the buttons stay, disabled. Server tests (the fill, a partly filled table, a refused deck changing nothing, host only) and a Playwright test at the three sizes.
- **Resolve stack carries on after "Yes to all"** (2026-11-16; the user: "issues with the 'yes to all' button causing the resolve button to not actually resolve all"): not a misreading. Resolve stack is a one-shot that ends at any question asked of the seat (`docs/plans/resolve-all-stack.md`), and "Yes to all" came two weeks after it: Resolve stack, then "Yes to all 3" on the first of three identical triggers, left the other two on the stack until Resolve stack was pressed again. The room now remembers the question that ended a resolve-all (`Seat.resolveAllAsked`) and a "to all" answer brings it back from where it was armed (`Room.resolveAllResumedBy`); any other answer leaves the window with the seat, and a "to all" answer reached by passing starts no resolve-all. Three room tests and a quick test.
- **The stack's pile is spaced by the width of its cards** (2026-11-16; the user: "make sure the widths of cards are accounted for in placement on the stack"): each card back in the pile sat 20px left and 15px down of the one in front whatever the card's size, so the strip of a buried card left showing was a ninth of the card at 1366x768, a twelfth at 1920x1080 and a fourteenth at 2560x1440. A step is now 11% of the stack's card width across and 8% down (`ui/stackDepth.ts`, as lengths over `--card-w`): what 1366x768 had, at every size. The arrival animation's start offset was fixed px too, and is a share of the card.
- **A question asked beside another trigger is captioned by its own card** (2026-11-16; the user: "a check of how prompted decisions show up on the stack when they appear at the same time as another trigger"): seven boards played (a targeted trigger beside an untargeted one, the same trigger twice, an edict, death triggers, a modal trigger, four players, the other player's view, the order-my-triggers setting). Two things were wrong. Over an entry already on the stack, the "prompted by" card carried that entry's line too, so "PROMPTED BY / Alice · Soul Warden's ability" stood over a Ravenous Chupacabra asking for its target: only the card in front says its line now (`Stack.tsx`'s `showsLines`), the entry under it when hovered. And a trigger asking with an earlier one of the same permanent's on top of the stack (Panharmonicon, a Blood Artist after a Wrath) drew no "prompted by" card at all, so the question read as the placed one's asked again: `decisionGhostOf` now hides the card only over an ability that is resolving, not while a trigger is being put on the stack. Two quick tests, and the Overgrown Tomb one reworded.
- **A pasted list that says its commander by its colours or its order isn't asked which card leads** (2026-11-15; the user: the picker "shouldn't pop up if the first item in the pasted list is a valid commander and is the only card out of alphabetical order or if it is the only valid commander with color identity. Currently it says any legendary creature could be the commander but that is inaccurate"): the server's import settles it (`server/src/import-deck.ts`'s `settleCommanders`). A card whose colour identity doesn't hold every card of the list can't be its commander (rule 903.5c; a pair's identity is both cards', 702.124c), so one candidate left is the commander; and a list sorted by name with only its first card out of place is led by that card. When it does ask, the picker lists only the cards the colours allow. Checked live: three green legends in a sorted list are asked about, and the same list with one moved to the top starts the game with it.
- **A card hovered in the History tab is the printing the game shows** (2026-11-15; the user: "history tab hover over cards doesn't match the printing of the cards in the game"): the log looked the card up by its name, which draws the default printing. The client now remembers the printing each object was drawn in (`client/src/game/seenPrintings.ts`, noted from every frame, so a card that has since left view is still drawn as it was) and the log's preview uses it. Checked live with a pinned Forest and Llanowar Elves: the hover's art is the hand's.
- **Priority stops don't carry over into the next game** (2026-11-15; the user: "priority stops should not persist between games"): the stops belong to the game they were set in (`client/src/game/passSettings.ts`'s `stopsBelongTo`), so a reload of the same game keeps them and a new room or a rematch starts with none. "Pass to main", "pass through combat" and the skip settings stay, as the user asked.
- **A new room opens at the bot speed last picked on the device** (2026-11-15; the user: "lobby bot speed persists between games rather than defaulting to slow every time"): the host's pick is remembered in the browser (`client/src/ui/botSpeeds.ts`) and asked for as the device makes a room, a lobby's and a blitz's alike; the server still starts a room at Slow.
- **Cards listed by how much they're played say it is EDHREC's rank** (2026-11-15; the user: "to give credit to the site providing the data"): the library's "Popularity" sort is "EDHREC rank", the deck builder's card pool reads "by EDHREC rank" beside its title, linked, and the About page's data credits name EDHREC beside Scryfall.
- **A strong deck is listed by its own title, and the bot playing it is named for its creator** (2026-11-15; the user: "Why are the deck names for the strong decks not listed?" and "could we have the bot names be the creator of the decks"): the decks were named "<commander> by <creator>" so the credit went wherever a name did, and their titles showed only on the About page. Now the menu and the seat show the creator's title ("Here Be Dragons", with "Ureni of the Unwritten · by Shaggy5405" beneath in the menu), and the server names the bot for the creator (`PendingRoom.botName`, `deckCreator`), a character's name only when another seat has the creator's.
- **A bot's deck menu is three strengths, one shown at a time** (2026-11-15; the user: "they should be sorted into 3 strength categories rather than a long list"): the picker (`DeckPickerModal`) has a row of tabs, Precon, Upgraded and Strong for a bot's seat (the strong decks are offered there and nowhere else: `decks.ts`'s `listStrongDecks`), and My decks, Precon and Upgraded for your own. It opens on the group holding the seat's deck, with that row outlined, and the box keeps one height so the tabs don't move between a list of nine and a list of fourteen. Checked live at 1366x620, 1024x768 and 1920x1080.
- **The library and the deck builder load a card catalog, not every definition** (2026-11-14): they fetched all 64 card shards, 39 MB of modules (8.1 MB gzipped) that each ran `defineCard` for its cards, to read printed fields and texts. The engine now makes a catalog of the pool with the behaviour cut away (`cards/catalog.ts`), the client's build serves it in eight pieces of plain data (11.7 MB, 2.5 MB gzipped, one `JSON.parse` each), and `loadCardPool` reads those. A whole-pool test checks every kept field and every deck rule answers the same on the catalog. Why a shard request once hung without failing (2026-10-14) was never found; the retry by URL covers the catalog's pieces too.
- **Learn Commander teaches mana** (2026-11-14; the user's ask): the lesson paid for every spell itself. Its first two are now paid by hand: tap the Swamp from its menu ("{T} means tap this"), a card on the mana pool by your name and on mana draining away when the step or phase ends, then the cast that spends it; two Swamps the same way on turn 3; and the commander on turn 5 cast the usual way, its card saying the game taps the lands from then on. A `tap-for-mana` lesson move and a `manaInPool` goal on the server; `e2e/tutorial-basics.spec.ts` plays it at three sizes.
- **A list with no clear commander asks which card it is** (2026-11-14): an alphabetical export (no `Commander` section, no trailing commander line) had its commander guessed, the first legend in the list. The import now reports the cards that could lead (`format.commanderCandidates`: the pool's own by `canCommandAlone`, one it lacks by its type line, each with its possible partners), and blitzing or importing shows a picker (`CommanderPicker`) — one click, or two for a partner pair, a Background or a Doctor's companion (a card the pool lacks pairs by its Oracle keywords) — then imports the list again with the answer, so the stand-ins fit the commander's colours.
- **A hand card's ways to be cast are a click menu, each with its cost** (2026-11-14; the user's ask, the second of its two designs): a card with more than one way (a second face, a kicker, blitz, an alternative cost) had a column of "Cast …" buttons under it; now a click opens the ability menu above the card, a row per way, "Cast Star Athlete — {1}{R}{R}" over "Cast Star Athlete (blitz) — {3}{R}" (`castWayRow`; the engine's cast offers carry `manaCost`, the mana that way costs before anything changes it), and a "2 ways to play" pill on the card's top edge says there's a choice. **The hand's pills scale with their card** (the user, the same day: the Channel pill ran past the sides of a card at the fan's size): they take the grown card's 1.65x from the same point, full size on the grown card and 1/1.65 of it at the fan's size, and Channel reads "Channel — {1}{G}".
- **Blitz's paste box unfolds, and the page never scrolls for it** (2026-11-14; the user's two asks): the box grows into its space and folds out of it (`.landing-blitz-reveal`, a one-row grid animated between 0fr and 1fr; `BlitzPanel` keeps it for the fold); the landing column moves up by just what wouldn't fit (`usePinnedColumn`'s `fit`, from a `ResizeObserver`, so it follows the box frame by frame), and in a window under 1040px tall the footer links step aside while a list is pasted. Measured in Playwright at 1366x768, 1920x940, 1920x1080 and 2560x1440: no painted frame overflows, opening or closing.
- **Baxter Building's ability menu is three rows** (2026-11-14; a live report, room 4M2LS): "four mana in any combination of colors" was 70 rows, a column taller than the screen that pushed "Draw a card" out of reach. `foldManaCombinations` (`game/abilityMenu.ts`) makes a list of every combination one row, "(choose how much of each)", asked in the split strip the engine's own `manaSplit` offers use; and the ability menu scrolls inside the window if it's ever taller.
- **Another player's target popup names whose graveyard it is** (2026-11-14): a `choose-targets` offer carries the decision's `targetsFor`, and the client retells the slot's label with that player's name (`game/targetWording.ts`) — Mausoleum Turnkey's opponent reads "target creature in Alice's graveyard", not "your graveyard".
- **The History keeps its place while you read it** (2026-11-14; the user's ask): new lines are followed only while the log is scrolled to its newest line (`EventLog`'s `following`, read on scroll); scrolled up, it stays where it is.
- **Attractions in the client** (2026-11-14, B327's phase 2): a decklist's Attractions section (a printing by collector number) into `DeckList.attractions`, checked by the engine's 717.2a rules and kept out of the 99; the deck builder's Attraction deck with each card's printing; rooms and blitz pass it to human seats only; the board's Attractions row (the face-down pile with its count, the junkyard opening a viewer), lit numbers on tiles and hover cards (`ui/AttractionLights.tsx`), log lines for opening and visiting; the scenario builder's `attractions` and `junkyard` zones and three manual checks.
- **The site check's six fixes** (2026-11-11; a walk through the landing page, the lobby, a game, the deck builder and the library, the user picking which findings to build): (1) **a library search's finds are sorted, identical cards one tile** — a fetch land's twelve finds were six Forests scattered among six others; the engine marks a search's choice (`search` on the `choose-from-zone` action, when the library is shuffled after), and `ZoneViewer`'s `unordered` sorts the finds (pickable first, by card type, basics after other lands, by name) and folds identical cards into a tile with "×N" (`ui/zoneFold.ts`): a click picks one more, and once no more can be, takes them back; a choice of one card now moves to the tile clicked instead of refusing until the first is clicked off, and Confirm is the accent button once something is picked. A look at the top of a library keeps its order. (2) **"prompted by" no longer drawn through the stack entry's line**: over an entry still on the stack the two lines overlapped; the prompt's moves up a line, and the eye tab with it. (3) **Leaving a game asks first**, as Concede and Restart do (`SeatMenu`). (4) **A turn that ends on its own says so**, the first three times on a device (`game/turnPassedNotice.ts`): the server passes a window with nothing in it, so a new player's turn vanished after their land drop. (5) **The waiting room has the landing page's backdrop** (`lobby/MenuBackdrop.tsx`) instead of a black page, its seats grow with `--ui` (they were 1080p's size at 1440p), and the add-bot buttons are the size of the page's other small buttons. (6) **Keep is the mulligan's primary button** (`button.primary`, `index.css`). Five quick tests in `docs/manual-checks.md`.
- **Counters on tokens folded back into a stack float once, for all of them** (2026-11-11; the last legibility follow-up): Tribute to the World Tree puts its counters on each token of a stack one at a time, and the engine folds them back before the frame is drawn, so only one "+1/+1 ×2" floated. The engine now emits `tokens-folded` (`into`, `folded`) where it folds tokens, and the client points those counters at the stack and floats them once, "+1/+1 ×2 on 3" (`mergeFoldedCounters`). Checked live in TREES (2p) and a 4-player room at 1366x768, 1920x1080 and 2560x1440.
- **See through the stack's card** (2026-11-11; the user's pick of the design call the same day): at 1366x768 in a 4-player room the top card (188px wide, up to ~500 tall) covered most of a right-hand board. Holding Alt, or the eye tab just above the pile, fades it to 15% and lets clicks through to the board under it; nothing moves, and the tab's pin lets go once that stack has resolved. Checked live in a 2- and a 4-player room at 1366x768, 1920x1080 and 2560x1440; `e2e/stack-see-through.spec.ts`.
- **Auto-pass pauses only for what would affect you** (2026-11-11; the user's pick of the design call the same day, "auto pass should be paused whenever a spell/ability would affect you or your board"): an armed auto-pass (or a resolve-all) used to stop for every spell or activation an opponent made. Now the server resolves it on a copy of the game (the engine's `wouldAffectPlayer`, `stack-preview.ts`) and pauses only when something of the seat's would change — life, hand, library, graveyard, a permanent it controls, through the layers too — targeted or not: a Bolt at you or a Pyroclasm over your Bears stops it, a creature cast or a Fog doesn't. Something of yours targeted or leaving, a player losing and an attack on you still pause it, as before. An opponent's triggered ability is asked the same way (the user, the same day: Fleshbag Marauder's edict on entering pauses it, Elvish Visionary's draw doesn't); past six new questions in one scan (a Mesmeric Orb's flood of triggers) it pauses rather than play them all out.
- **The hand no longer shrinks for good after a resize** (2026-11-11; a filed bug report the same day, "Hand shrunk way too far", SCUTB at 2560x1392): the raised tray's inner box took its width from the fan (`fit-content`, earlier the same day), and the fan spaces its cards to fit its width, so any moment the row was narrower (a resize, a frame with more cards) closed the gaps for good, down to the overlap floor. The box is the fan's widest now. A Playwright test shrinks the window and grows it back: the spacing returns (it fails without the fix).
- **The lobby shows a request waiting on the server, and takes one at a time** (2026-11-11; the user's report the same day): a seat-board button (add a player or a bot, remove a seat, Ready, a deck, the settings, Start Game) sent its message and nothing changed until the server answered, so a second click went out against the board as it was (a second bot over the first, the same seat removed twice, a solo game started twice). Now one waits at a time (`lobbyRequest` / `lobbyBusy`, cleared by the answer or after 5 s): the board shows the progress cursor and takes no clicks, and the control pressed gets an accent outline and a corner spinner ("Starting…" on Start Game). A Playwright test with every message slowed 800 ms double-clicks Add player and a bot button: one of each.
- **A cascade's misses fly back onto the library** (2026-11-11; a legibility follow-up, the user's suggestion to borrow the mulligan's): cards exiled from a library and put back under it (cascade, discover, a reveal-until that exiled) used to jump back when the board landed. The engine now announces them (`cards-returned-to-library`, per owner) and each is held face up beside the pile where the peel showed it, then flies onto the pile turning face down, one after another, with a draw's sound. Seen live: Bloodbraid Elf's four lands and a declined Divination going back. Also struck from the follow-ups: real sounds, which every cue already has.
- **The bot speeds re-measured; no change** (2026-11-11; a legibility follow-up): four minutes of a 4-player all-bot game at each speed, watched in a 1366x768 page with its frames and acks timed. Fast: 33 frames a minute, a turn in 7 s on average. Normal: 19 a minute, 14 s a turn, 0.7 s median between a frame's ack and the next. Slow: 19 a minute, 13 s a turn, 1.6 s between. A frame's own animation (2-3 s) dominates, and at normal frames queue behind it, so slow is no slower a turn than normal: `BOT_LINGER_MS` (0 / 700 / 1600) stays.
- **A board card's hover notes sit with its keyword tips** (2026-11-11; the user's ask the same day): the hover card's bottom chips (summoning sick, goaded, suspected, what it holds in exile, a chosen colour or player, the Ring-bearer and the rest) and its counters line now go in the tips column beside it, each a box with what it means, above the keywords. The board tile keeps its small chips. `CardFlags` builds the chips and the notes from one list.
- **The tutorials' spotlight waits for its card to land** (2026-11-11; the user's report the same day): the ring followed the real element, which is already in place while a flying copy or the fan's glide carries the card, so it lit the empty spot before the card slotted in and trailed it as it moved. It now holds back while the anchor's card is landing (at most 2.5 s). Traced in Learn Commander: the Swamp's ring hides as the land flies, and Muck Rats' ring appears on the card, at 0px, once the fan has settled.
- **A hand card hovered by its lower edge no longer bobs** (2026-11-11; the user's report the same day): a fanned card's tilted lower edge is drawn below its own hover box, and with the pointer there the card grew, lifted off the pointer, let go and dropped back, again and again. Each hand card's hover box now reaches over its droop. Traced frame by frame: the card grows once and stays.
- **Proliferate picks each member of a folded token tile** (2026-11-11; a legibility follow-up): the board already folds identical tokens with the same counters into one tile, but proliferate's click always took the tile's first member, so a second click un-picked it and the rest could never get a counter. A click now takes a member not yet picked (`pickIdForClick`), and the tile's badge counts across its members. Seen live: two Soldier tokens with a +1/+1 counter each, two clicks, both proliferated.
- **A History entry about a card that left the board shows it where it went** (2026-11-11; a legibility follow-up): clicking an entry pulsed only what's still drawn. When none of its cards is, and one is in a graveyard or exile, that zone now opens (through its owner's zone button) and the card pulses in it. Seen live: Doomed Dissenter's death entry opening Player 1's graveyard.
- **A dies trigger's source pulses where it stood** (2026-11-11; a legibility follow-up): a trigger's source lights up on the new board, and a creature whose own death triggered is gone from it. As a frame starts, the tile of any such source is snapshotted over the old board (`captureGoneSources`), and its pulse plays on the snapshot where it stood, greyed and fading. Seen live with Doomed Dissenter.
- **A static buff animates** (2026-11-11; a legibility follow-up): an anthem or a lord changes P/T through the layers with no event, so the tiles just showed new numbers. Each frame's new board is now compared with the old: a permanent whose P/T moved while no event of the frame named it glows and floats its change (`runStaticBuffs`, through a new `AnimationBus.board` hook that fires as every board mounts). Seen live: Glorious Anthem entering floats +1/+1 off two Grizzly Bears, and leaving, −1/−1.
- **Tokens joining a stack already out glow and say how many** (2026-11-11; a legibility follow-up): the engine folds new identical tokens into a stack on the board, its `permanent-entered-battlefield` naming that stack with a `count`, and the client played it as the whole stack arriving. An arrival naming a permanent that was already on the board now lights its tile and floats "+N". Seen live: two Soldier tokens, then two more joining them, "+2".
- **The monarch's crown seen flying between players** (2026-11-11; a legibility follow-up, no code change): Bob taking the monarchy from Alice by combat damage, driven through the dev server's control port, runs the crown's captured flight from her panel to his (a `ghost-flight` on the crown). The initiative's key, added the same day, flies the same way.
- **An exiled permanent's flare interpolates** (2026-11-11; a legibility follow-up): `runDeath`'s exile keyframes, and a resolved spell's gold flare, used filter lists that differed from keyframe to keyframe, so the filter stepped rather than eased; every keyframe now has one list. Sampled live: a Grizzly Bears exiled passes through 36 distinct filter values in 36 frames.
- **"Same for all" covers the rest of a trigger's repeated answers** (2026-11-11): beyond a trigger's yes-or-no "you may", a resolving trigger's choice among several modes (a "Same for all N" tick box beside the choices: Tireless Provisioner's Food or Treasure), a "you may" asked after another decision in the same resolution (a parked resolution keeps `resolvingTrigger`), the later players of an "each player may" (each answering for their own), and a trigger an effect granted (signed by its text and effect). Not a vote, an amount of energy, or a question asked once per player or card. A manual check plays it.
- **The initiative and the venture marker animate** (2026-11-11; `docs/plans/initiative-dungeons.md` §6): taking the initiative flies the 🗝️ chip from its old holder's panel to the new one's, as the monarch's crown flies (both seen live, each taken by combat damage); a venture pops the player's dungeon chip, and on their open map the ◆ flies from its old room to the new one. An open dungeon map used to close whenever a frame landed (its state was `Table`'s); it stays open now. The scenario builder's half of the old item stays in the backlog.
- **The deck builder's hover preview stays off the search box and filters** (2026-11-11): centred on the pointer, a row near the top of the card pool put it over them. It now stays below the pool list's top while it fits on screen (`HoverTarget.clearAbove`). Checked at 1366x768, 1920x1080 and 2560x1440.
- **A hand card's Cycle, Foretell, Plot and Suspend are gold pills on its top edge** (2026-11-11): they were 12px plain buttons under the card, easy to miss, and the rightmost cards' sat under the Pass bar at 1366x768. Now they straddle the card's top edge (an ability that works from the hand, ninjutsu or channel, too), turn with the card, ride to the top of the card grown under the pointer, and show in the lowered tray. Checked at 1366x768, 1920x1080 and 2560x1440, and cycling from one.
- **A wordy card's rules text reads in the hand** (2026-11-11; the user's report of 2026-10-15): a hand card shrinks text that doesn't fit (The Dawning Archaic to half size), and grown 1.65x under the pointer it still read at about 7px. Such a card now measures a reading scale too (up to 0.8 of full size, its text fitting a card at most 70% taller) and, hovered, grows upward by what that takes instead: The Dawning Archaic and Atraxa, Grand Unifier read at about 14px at 1366x768. At rest nothing changes.
- **The hand's rules text is readable at rest** (2026-11-11): at 1366×768 a hand card was 123px wide with 9.5px rules and an 8.5px type line, on a fan tilted up to 32°. The hand (and the mulligan's fan) now has its own card width, never under the 1080p card's 150px (`--hand-card-w`), a point more type (10.5px rules, 9.5px type line, 12px name) with 40% of the card for art rather than 46%, and a fan half as steep (18° at most). Rhystic Study's and Smothering Tithe's whole text reads unhovered; checked at 1366x768, 1920x1080 and 2560x1440, in 2- and 4-player rooms.
- **The interface scales up on a 1440p screen** (2026-11-11): measured, the top bar (13px), its buttons (11px), player names (15px), hand text (8.5-9.5px) and board cards (150px) were the same size at 2560x1440 as at 1366x768, every size capped for 1080p. A scale, `--ui` (`index.css`: 1 up to 1080p, 1.15 from 2240x1260, 1.3 from 2540x1400), now multiplies the text tokens, the widest card, card text and the top strip: at 2560x1440 the top bar is 17px, names 19.5px, hand text 12px, cards 195px. Nothing changes at 1366x768 or 1920x1080. The landing page, library, deck builder and a 2- and 4-player game were looked at at 2560x1440; the user's own monitor is the last check.
- **Stack entries shift sideways the wrong way** (2026-11-11; the user's report the same day): each entry's box was as wide as its widest line (its label takes room even when hidden) and was anchored by its right edge with the card centred in it, so a card with a long label sat further left than one with a short label, and a deeper entry could sit to the right of the one above, or hide behind it. The box is the card's width now, its lines overflowing evenly. Seen fixed on a five-trigger landfall board, which is a manual check.
- **A permanent's ability no longer stops every step** (2026-11-11, the user's call): a priority window where all a seat could do, beyond tapping for mana, is activate an ability of a permanent it has out (Bountiful Landscape, a fetch land) passes itself when nothing is on the stack (so anything an opponent casts or activates, at that seat or not, keeps the window), it isn't that seat's own main phase, and the seat isn't being attacked (the user's follow-up the same day: those combat windows are kept); a stop on the step keeps it, and "Skip ability stops" in Settings turns it off (`PassSettings.skipAbilityOnly`, on by default; `Room.autoAdvanceHumanSeat`, `Game.isDeadButForAbilities`). One such land had stopped the game about 40 times in a four-player round.
- **Blitz is first on the landing page** (2026-11-11, the user's call): the Blitz button sits under the title as the page's one filled button; Create a game (outlined now) and Join a game follow, then the navigation. Fits without scrolling at 1366x768 and 1920x1080.
- **Which seat you see while controlling another player: the table keeps flipping** (2026-11-11, the user's call): the table turns to the controlled player's seat, as built; no change.
- **The history is a side panel** (2026-11-11): docked down the right edge beside the board, with no scrim and clicks passing to the game, clear of the top strip and of the bottom-right corner where decisions are asked; the History button toggles it and Escape or Close puts it away; picking a line points its cards out on the board without closing the log. Event numbers show only in the Detailed view, and the panel sits above the phase banners that drew over it.
- **"Suggest a replacement…" in the deck builder** (2026-11-11; the user's ask, 2026-11-02): right-clicking a card the deck has offers it; a popup (`ReplacementPicker.tsx`) lists up to six stand-ins from the import's card replacer, each with its match strength, the tags the two share and its text, in the commander's colours and not already in the deck (a commander's are cards that can be one); choosing one swaps every copy where it stood (`replaceCard`). Server: `POST /suggest-replacement` (`import-route.ts`, `suggestReplacementsFor`), on the import job's channel. Played live against the real server: Cultivate offered Kodama's Reach first.
- **The lobby's starting life is one control** (2026-11-11): the number box beside the 20/30/40 buttons is for another total only, empty ("other") while a preset is lit, so the same number isn't shown twice. "Add bot" stays where it is under an open seat.
- **The die throw reads as a throw** (2026-11-11): a die's height is now its lift off a shadow that stays on the table and shrinks under it (`ui/diceRoll.ts`'s `die-lift` / `die-shadow`), not its scale, which on the flat shapes read as the die growing and shrinking where it stood. Judged from frames of an 8-second throw; the user's eye is the last check.
- **The target prompt names a target's tax** (2026-11-11): while a cast's targets are picked, each taxed target on offer is named with its price ("Boreal Elemental costs {2} more", `targetTaxNotes`); the card's own cost can't show it, since the tax is the target's. Closes the display half of the target-tax item.
- **A soulbond pairing is drawn on the board** (2026-11-11): each paired creature carries a blue "∞" flag (`CardFlags`, from the view's `pairedWith`), and hovering either outlines its partner (`MiniTile`, `.paired-lit`).
- **A split search says which find goes where** (2026-11-11): the older `restDestination` split (Cultivate, Kodama's Reach and eight more; Final Parting was already on `instead`, which asks its own) asks "Choose up to 2 cards: the first you pick goes onto the battlefield, the other into your hand" (the offer's new `rest`), and its log line says the same ("puts Swamp onto the battlefield and takes Island"; it had put both onto the battlefield); a library search has its own line instead of raw JSON. The cards stay on `restDestination`: moving them to `instead` cost the bots their read of Cultivate as ramp. Also closed, already true: a hand card's types under a static outside the battlefield (Conspiracy) show as changed, now asserted on the view.
- **The client small-fix sweep, target picks and the deck builder** (2026-11-11): a human's target picks are narrowed by every relation between targets (`viewTargetFacts` supplies toughness, name, shared types and attachment; the view's new `everyCreatureType` keeps a changeling in) and by cost — a target whose tax can't be paid, or that leaves the chosen X unpayable, isn't offered (`payableOptions` over the engine's `targetsWithinTaxes` / `maxXForTargets`; this also closes "X is picked before targets, blind to a target's cost reduction"); a keyword a card only gives a token it makes no longer gets a reminder box (Dragonmaster Outcast's Flying); the deck builder shows a long title whole, counts its search box by the filters, says "1 issue", and numbers a re-imported deck's name. Three manual checks with boards, each played through run-check.
- **The library sorts by release date** (2026-11-11; the user's ask, 2026-11-07): a "Release date" sort, newest first (the arrow turns it), by the day each card was first printed, not a reprint's. The dates are a generated table, `engine/src/cards/release-date.ts` (`releaseDateOf`; `npm run gen:release-dates -w engine` asks Scryfall for every first printing, since the Oracle snapshot keeps one printing a card and not the first), 32,732 pool and not-yet-in-the-pool cards, in the library page's chunk alone; 15 cards with no known date sort last.
- **The client small-fix sweep, library, lobby and Blitz** (2026-11-11; `d724ca91e`, `fc302dc98`, `60abf0c27`): the library's and the deck builder's search match every word in any order, a quoted phrase whole (`library/search.ts`: "flying dragon", "atraxa praetors"); a split card's detail shows both halves, with no face to turn over, and is labelled split; the lobby draws your Ready as the primary button and its hint says to press it; a blitz no longer saves the pasted deck (the Game menu and the result screen offer "Save deck": `NetworkGame.saveBlitzDeck`), and a list short of 100 cards is played with a warning in the opening toast (`BlitzReport.short`).
- **Any log line names an ability by its source** (2026-11-11): an ability has no public stint, so a line naming one after it left the stack (a targeting line, say) read "a card"; the history now learns each ability's source from the events that put it on the stack (`format.ts`'s `abilitySourcesOf`, passed to `logNameAt`) and says "Prodigal Pyromancer's ability", on the stack and after.
- **The client small-fix sweep, log wording and prompts** (2026-11-11, `7d482f73b`): the log names a countered ability and an ability's crime by their source and a cast copy by its name, words a chosen card by where it went ("puts onto the battlefield" for an opening-hand permanent, "puts into a graveyard" for a processor), says nothing for a look the player only closed, has a line for a lands-only prohibition (Turf Wound), and no longer names another player's draw once the card is public. The attack and block Confirm read `attackCompanyViolations` / `blockCompanyViolations`; the block prompt shows `blockTaxTotal`; the tap-cost Confirm checks `shareACreatureType`; a capped discard reads "up to N"; a target group's noun is plural (`pluralTargetLabel`); Pass and Pass Turn have tooltips. Manual checks added for each; the live run-check needs the installed Chromium linked where the pinned Playwright looks in a cloud session.
- **Backlog audit: client lines already landed** (2026-11-11, no code): Clear undoes attackers that have a target (`App.tsx`'s attack bar clears picks, assignments and bands); raw object ids are gone from the copy, crime and countered log lines (they read "a card", which stays open); `delayed-trigger-created` prints its text, not JSON; the attack cost line reads `attackTax.perAttacker`.
- **"Build ASAP" flags in the library** (the user, 2026-11-06): in development, each card in "Not
  in the pool yet" has a ☆ ASAP toggle, and "Show: Build ASAP (dev)" lists the flagged ones. The
  flags go to `engine/data/build-asap.json` through a dev-only Vite endpoint; `cards:needs` puts
  flagged cards first in `--by-rank`, `--next` and `--stale --next` and reports them with
  `--asap [--prune]`, and the new `author-flagged` skill works through them.
- **The library shows the cards missing from the pool** (the user, 2026-11-06): a "Show: Not in
  the pool yet" dropdown lists every Commander-legal card the pool lacks (2,825 that day) as its
  Scryfall face, linked to Scryfall, through the same search, type, colour, sort and Set filters.
  The source is `client/public/missing-cards.json` (~120 KB gzipped, fetched only when asked),
  written from the Oracle snapshot by `npm run gen:missing-cards -w engine` and refreshed by
  verify's marks step; the library also drops any name its pool has gained since.
- **Decks show their colour identity** (the user, 2026-11-06): `ui/DeckIdentityPips` draws the
  commanders' identity as mana pips on every deck in the deck builder's list and the lobby's deck
  picker, from the commanders' own shards (the lobby never loads the pool).
- **The animation and bot speed settings are dropdowns** (the user, 2026-11-06): the Settings
  panel's animation and bot speeds and the room settings' bot speed, each a `<select>` instead of
  a row of option buttons.
- **The log names a hidden card by its id** (2026-11-04): the compact log and the event log now share `logNameAt`, so a card gone somewhere hidden reads as hidden, not "obj-161". The target banner's "choose 1 target" reads singular too.
- **Learn Commander's first game** (2026-11-02: f1322a3f, 3658a8f8): a whole game for someone who
  has never played, won on turn 7 (`learn-commander`, replacing the proof lesson), which can't be
  soft-locked (a scripted lesson offers only what its card asks for) and holds still under a card
  being read, with Back, the hand raised for cards about it, a seat reading "You", and a first real
  game on a starter deck at the end.
- **Learn Commander's second game, Commander's own rules** (2026-11-03: 1df847d6, 45445909): a game joined on turn 9 at
  a table of three, won on turn 15 (`commander-rules`): whom to attack, a commander dying and coming
  back with tax, an instant in response on the stack, and 21 commander damage with life left. The
  attack banner's Clear now clears an attack already pointed at someone, in every game.
- **An opponent's whole board takes the attack click** (2026-11-02): not only their panel, once attackers
  wait for a defender. A legal planeswalker or battle is still attacked itself, and one those attackers can't
  attack is no click on its controller (`e2e/attack-board-click.spec.ts`).
- **Four small fixes from a UX pass** (2026-11-02): a card this seat never saw logs as "a card", not
  "obj-169"; a long word in a name on the stack or a hover card shrinks rather than breaking mid-word; the
  import report counts copies, so it adds up to the list; the first lesson is "The basics", not "(proof)".
- **Large live mana amounts by hand** (2026-10-22): "X mana in any combination of …" with a live X
  too large to list every split of (two colours past X = 22) offers one more variant whose split
  the player picks in the split-mana strip (`manaSplit`, `standaloneManaSplit`); choosing what
  floats past a payment is that activation made by hand before casting (rule 601.2g), the pool
  then paying.
- **A local game picked up without the room server** (a bug report, 2026-10-20; landed
  2026-10-22): a page loading into one of the tab's local rooms opens its socket from the worker
  at once (`HybridSocket`'s `startsHere`), the server's side opening behind it — a reload with the
  wifi down went to "Reconnecting" though the worker held the game.
- **One damage decision for a stack of blocked attackers** (the user, 2026-10-22): the damage
  prompt says how many attackers still to assign are in the same situation (the same attacker,
  power and blockers), and "Same for all N" gives each that split (`assign-combat-damage`'s
  `forAll`), every one still checked on its own — 100 blocked tokens were 100 prompts.
- **Blocking a token stack with a token stack** (the user, 2026-10-22): pairing your stack with an
  attacking one blocks one for one at once; the bar's row has Max and "1 / 2 / 3 each" with a line
  saying how the blocks spread; the blockers stay one tile once declared, with one arrow and the
  attacker named; and a bot's combat damage assignments go through without a frame each — 100
  Zombies each blocked by two Soldiers went from 112 s of combat to 5.4 s (dev-rooms' STKVS board).
- **Big mills, the empty library, entering attackers and the stack's label** (the user,
  2026-10-22): an empty library is an outlined slot with a red 0, not a word; during a mill the
  library's label, panel count and pile tick down together (each as a card clears the pile); the
  "−N milled" total rises from under the pile, inside the board, clear of the turned-over cards; a
  creature put onto the battlefield attacking has no arrow until its defender is chosen (the view's
  `attackingUndecided`); and the top stack entry's line is larger, on a dark pill, clear of the glow.
- **Copies of one trigger condense on the stack** (the user, 2026-10-07 and 2026-10-22; done
  2026-10-22): abilities that are copies of one another (`stackCopyKey` — one controller, the same
  ability of a same-named card, nothing chosen) show as one entry "×N"; resolving them all goes in
  one frame with one exit and one shared mill beat. Sixty Mesmeric Orb triggers: 195 s → 6.6 s
  (`client/scripts/orb-timing.mjs`).
- **One art lookup, and the artist credit on one line everywhere it fits** (the user, 2026-10-17;
  done 2026-10-22): `ui/useCardArt.ts` replaces the lookup seven components each repeated. The
  credit (`ArtCredit`'s `fit`) is one line across the art, its font sized to the text's length; it
  shows in the hand's grown card, the spotlight and reveals as well as the hover card and the stack,
  and the commander-damage and Curse chips carry it in their tooltips.
- **A forced look-and-choose no longer asks** (2026-10-22): a zone choice where every card shown
  is taken, with nothing to order or split (Dark Confidant's and Yuriko's revealed card into the
  hand), is answered by the drivers (`forcedZoneChoice` in `engine/src/auto-settle.ts`, used by
  `autoSettle` and the room's `autoAdvanceHumanSeat`) instead of opening a one-card picker.
- **A gift's opponent is one question** (2026-10-22): a `choose-modes` with a "Promise the gift to …"
  mode per opponent (each an `about-player`), and in the client any choice of one player — a gift,
  "choose an opponent" — is also picked by clicking that player's panel.
- **The phase track fits at 1024 wide** (2026-10-22): below 75rem the turn banner drops the spelled-out
  step, which the track's lit pip (and its tooltip) already says.
- **The reconnecting screen dims the last screen** (the user, 2026-10-20; done 2026-10-22): a lost
  connection keeps the board or lobby up, greyed under a "Reconnecting…" box, rather than replacing
  the page; a first visit that never connected still shows "Waiting for the server…".
- **Slow bots and slow animations by default; no "Card entrance" setting** (the user, 2026-10-13/14;
  done 2026-10-22): a new room's bots play at "Slow" and animations start at "Slow" (motion settings
  version 4 reads an older save's untouched "Normal" as the new default); the played card always
  rises in.
- **A Max button on each colour of the mana-split prompt** (the user, 2026-10-21; done 2026-10-22):
  puts everything left into that colour (`CountStepper`'s `maxButton`).

- **A lobby game with only bots across the table plays in the browser** (the user, 2026-10-18): the
  host seated, every other seat a bot and nobody watching, Start Game rebuilds the table in the
  page's worker as a blitz does (`client/src/lobby/localStart.ts`) and leaves the server's room,
  which now closes when its last person walks out; `room-joined` says how many watch a waiting
  room (`spectators`). Anything else starts on the server as before.
- **The site is "Deck Blitz", not "MTG Deck Blitz"** (the user, 2026-10-16): the brand carries no
  Wizards trademark; "Magic: The Gathering" names the game only to say what the site is for (the
  page title, the landing page's descriptor), and the notice gains a trademark line, as Scryfall
  and Moxfield do (`docs/plans/fan-content-policy.md`).
- **What the site discloses under Wizards' Fan Content Policy** (the user, 2026-10-11): the
  policy's notice in a footer on the landing page, library and deck builder, an About & legal page
  (`/about`, linked from the Game menu too), and the artist credit Scryfall asks for beside art
  crops — "Illus. {artist} · ™ & © Wizards of the Coast" on the hover card, the lobby's commander
  art and the landing hero (`ui/artistCredit.ts`). The analysis and what's left is
  `docs/plans/fan-content-policy.md` (2026-10-16).
- **The library page's "Tokens" checkbox is gone** (the user's call): tokens stay out of the gallery; a `?card=` link to one still shows them, until Clear (2026-10-16).
- **The game page on a slow laptop, mostly**: the laptop runs a blitz at ~55-57 fps with 2-20
  short freezes a minute (was ~42 fps, ~120, worst 762 ms), the same with the bots in the page
  or on the server — not CPU contention (2026-10-13/14: 34053434, d7f00bbf; measured in
  426312fe).
- **Tutorials, phases 1-3**: the coach-mark overlay, the site tour (cut down to the front page,
  ending on the offer of the board tour), the tutorial room with a scripted opponent, chapter
  goals and retry, Learn Commander playing a proof lesson (`basics-proof`), and the board tour
  (`board-tour`) (2026-10-13: 3829b039, 436dcaa1, b0b8ba2b, cf41b357).

## Code health

- **A wide board with a permanent that grants an ability no longer stalls** (2026-12-22; `scanContributingStaticSources` in `characteristics.ts`): which statics grant others was asked again for each permanent, and inside a guard, where nothing is kept, each ask scanned the whole battlefield. It was 70% of a bot's turn on 86 permanents (kept game 42YBK-2 turn 46), where decisions of 11 and 20 seconds take 3 now. Worked out once a pass. Few boards have it: of the 40 slowest decisions in 5,720 kept ones, four are 1.4 to 3.3 times faster and the rest as they were, every answer the same. 69 random games with five such permanents spawned in each end in the same state as before.
- **Batch 199's two pool audits, checked** (2026-12-11): of the pool's `becomes-target` triggers without `targeterNotTarget`, the five whose first slot can hold a player are all "that player" cards (Retromancer, Thunderbreak Regent, Leyline of Combustion, Forsaken Wastes, Fractured Loyalty), which the event's filling is for; the rest name a permanent. Nissa, Who Shakes the World's lands emblem applies, tested in `emblem-statics.test.ts`. Nothing to fix.
- **Blank target slots survive JSON** (2026-12-11, found 2026-10-31 by the situation fuzzer): a blank slot is `undefined` by design, and plain JSON wrote it as `null`, which the engine read as chosen. `state-wire.ts`'s `jsonKeepingBlanks` / `parseKeepingBlanks` now write and read bot captures, bug reports and the scripts' saved positions, as `stateToJson` did a table's state since 2026-11-18; the situation fuzzer's round trip uses `stateToJson`, and its report of holes is gone. A saved local game never had the fault (IndexedDB's structured clone keeps `undefined`). `state-wire.test.ts` covers a capture's shape.

- **Two table copies kept different take-back turn marks** (2026-12-11): `Room.applyInput` marked the turn's start before applying an input, and a copy's own move that the engine refused left that mark on that copy alone; the marks are put back on a refusal (`Game.restoreTurnStarts`). `tables:fuzz` seed 97 (pool decks) failed at nine inputs and 150 seeds now pass; `table-races.test.ts` plays seed 47 on the server's decks, which fails without it.

- **Tables are the default** (2026-11-18, `6f63ea3aa`; the user, after playing them on the live site behind the flag: "With tables enabled it plays very cleanly, I think it is good to push as the default"): `tablesMode` (`client/src/local/tablesMode.ts`) is on wherever local mode is, `?tables=0` turning it off for a tab, so a lobby whose pages are all on one build and can hold a copy plays on its players' own devices. Two faults the flip showed, fixed with it: a solo blitz told the server its tab could hold a copy (now only once the page has been in a waiting room), and a copy dealt after drifting took the move its predecessor still had on its way for its own (the server sends an input on with the `copy` that made it, and a copy counts only its own). `docs/plans/replicated-rooms.md`, "The laptop".
- **Tables measured on the test laptop: replicated rooms, step 8** (2026-11-18, `727a49741`; the user: "It should be connected now"): a table between the laptop (i5-6300U, Chrome 157) and the dev PC over the LAN, a production build, the laptop hosting two bots and then as a guest. On the laptop: worker up in 3.1 to 3.4 s, a copy dealt in 28 to 48 ms, bot decisions 3 ms median and 976 ms worst of 265 (1 s allowed), a move of the player's own about 8 ms, 3 ms to keep the game before a run of moves, 8 ms a fingerprint, a reload at turn 13 to 14 back at the board in 4.5 s with the deal 12 ms. Found and fixed: a start pressed while a slow page's card pool was still loading fell back to the server (a page now says `table-capable` with `soon` when its worker starts, and `RoomService` holds the start up to 12 s for it); a refusal of the last copy's input read by a newly dealt one (`table-input`'s `copy`, sent back on the refusal). Added: the worker's own account of a copy's costs (`tableCosts()`, in `deckblitzLocal.stats()`), and a plain message where another build's state can't be read. Not measured: memory (not readable in a worker there), frame smoothness (the laptop was drawing a frame a second, its screen most likely asleep); a second tab on the laptop took 28 s to the board. **The default is not flipped**: tables stay behind `?tables=1` until the user says. `docs/plans/replicated-rooms.md`, "The laptop".
- **The copies check each other, and a game dealt from a state: replicated rooms, step 7** (2026-11-18, `e9c82e7f0`; the user: "Step 7"): every copy sends a fingerprint of the game (`stateDigest`, 2 to 3 ms) every 32 inputs, taken where the game stands with exactly that many in (`RoomCopy.landed`, or as its own input is made and sent once the place is confirmed); `server/src/tables.ts` compares each with the host's and deals a device whose copy differs the host's state. A `table-start` can carry the game as text with the inputs since: the server asks a device at the table for it (`table-state-wanted`, the host's first, the next after 3 s, the whole log with nobody to ask), and a join, a reload, a reconnection, a copy that lost its place and a copy that drifted all go that way. Dealt in at turn 32 (1,325 inputs): 4.9 ms from a state, 307 ms replaying (dev PC). Checked: `client/e2e/tables.spec.ts` (a page reloaded as another build dealt from the host's state; a copy corrupted by a test's hook shows the wrong life totals, is dealt the host's at the next comparison and says so; two builds in one lobby start on the server), `server/src/test/local-tables.test.ts` (a drifted copy put right within two stretches, a drifted host puts the others on its game), `server/src/test/tables.test.ts` (the relay, a silent or leaving device, fingerprints compared once). 300 games (two to four seats, decks from the whole pool, 240 of them with tabs closing and reopening, 70 paced, 70 with three times the racing): 166,994 inputs put in order, 11,492 fingerprints sent and compared with not one copy found to differ from the host's, and 384 copies dealt from another device's state, every copy holding the table's game at each of 5,062 moments of rest. (The fuzz fails a game in which any copy is dealt again for differing, since it does nothing to any copy.) `docs/plans/replicated-rooms.md`, "The copies check each other, and a game dealt from a state".
- **The host's tab closed, and a player who is gone: replicated rooms, step 6** (2026-11-18, `515098dd0`; the user, of starting it: "Go ahead"): the handover was built in steps 2 and 3; this step ran it in a browser and raced it. `client/e2e/tables.spec.ts`: the host reloads and keeps the bots; her tab closes and, after the server's wait, the guest's page has the host's controls and the game goes on, on both ways the server's rooms run. Found on the way: a room on the server passes an empty priority window for any seat, connected or not, but at a table each device passed only for its own, so the game stopped at the first empty window of whoever had gone. The host's copy now answers for a person whose device isn't connected (`TableCopy.away`), for what a room does by itself and never a choice of theirs. The racing fuzz has tabs closing and reopening (`RacingTable.leave`/`back`, `tables:fuzz -- --leaves`), the server's wait run at a random moment. 300 games with tabs closing (two to four seats, decks from the whole pool and the server's own, 70 paced, 70 with three times the racing): 3,326 leavings and 3,092 returns on the way, 177,604 inputs put in order, 48,180 refused and 3,659 undos, and at every one of 6,005 moments of rest every copy at the table held the same game, as did each copy dealt again from the log. One game of the 300 stopped on an engine fault that has nothing to do with tables (a concession while another player was choosing targets left that choice offering the departed player's permanent: `docs/engine-gaps.md`). Directed: the host's device passes an absent player's windows and stops at their choice (red without `away`); the bots go to the next device and back to the creator's. `docs/plans/replicated-rooms.md`, "The host changing, and a player who is gone".
- **A page plays a table: replicated rooms, step 4** (2026-11-18, `c47556048`; the user: "Start step 4"): behind `?tables=1` (`client/src/local/tablesMode.ts`, off by default) a multiplayer game is played on its players' own devices. The page's worker holds the copy (`LocalRoomHost.table`, a `TableCopy` adopted as a room, so the game screen, playback and the event log needed nothing); `HybridSocket` says `table-capable` once the worker has the card pool, hands the worker the server's `table-start` and order, sends the server what the copy makes, and turns a join by the room's code, a rematch and leaving into the table's own messages. On the server: who is connected (`table-seats`, `table-start`'s `online`), a coded answer to a join at a table, `table-capable` taken back. In the room: an undo is one frame marked `replaced` (the page shows it without animating), the person is told why their move was taken back (`notice`), a move made while their own setting or concession is on its way is kept and made after it, and a copy that lost its place is dealt again from the log. Checked: `client/e2e/tables.spec.ts` (two browser contexts and a bot: the server's status shows a table and no room, every socket dropped and both back in their seats, a third page watching, a reload mid-game, both conceding and the host's rematch; and the same lobby with one page that can't starting on the server), `server/src/test/local-tables.test.ts` (seven cases in Node over the real `Tables`; the one-frame undo shown to fail with the frames not held), `client/src/local/tableSocket.test.ts` (eight). Measured (`client/e2e/table-latency.spec.ts`, `TABLE_LATENCY=1`): a move leaving the page to its frame arriving, median, with the connection delayed 0, 75, 150 and 300 ms each way: 23, 173, 327 and 620 ms on the server, 14, 13, 13 and 13 ms at a table. `docs/plans/replicated-rooms.md`, "The client".
- **A device's own move at once, and the undo: replicated rooms, step 5** (2026-11-18, `decdc9a69`; the user: "Step 5", built ahead of step 4): at a table a move made in turn takes effect on the device that made it and is sent with where the device takes the log to end (`after`) and how many of the entries before that are its own, unconfirmed (`mine`); anything done out of turn (a concession, the setting the engine reads, an opening-hand decision) is sent asking for no place (`after: null`) and applied by every device, the sender too, when the order hands it back. The server takes an in-turn input only where it was made, checking the run as well as the length, and drops one from a game a rematch has dealt past. `TableCopy` undoes inputs that lost their place: back to the game kept when the run began, its confirmed inputs put back, the other input applied, the room's own moves made afresh, a person's move made again only when all that got in first was a setting. A concession is now just the player, each copy answering what they owed with v1. Checked by `test/table-races.test.ts` (single races set up by hand) and `npm run tables:fuzz -w server` (`table-fuzz.ts`: the real order and real device copies, every message delivered in a random order): 480 games, 293,638 inputs, 8,971 refused, 964 undos, one game on every copy at each of 4,347 moments of rest. `docs/plans/replicated-rooms.md`, "The undo".
- **Tables, games the server keeps only the order of: replicated rooms, step 3** (2026-11-18, `b05880a0f`; the user, of starting step 3: "Yes"): `server/src/tables.ts` (main-side, no engine) keeps for a game played on its players' devices the recipe every copy is dealt from, the inputs in one order (compare-and-set: an input takes the next place only if the log still ends where its device had seen it end, else `table-refused`), who is connected and whose device runs the bots (the creator's, else the first person connected; five seconds' grace for a host that drops), with a seat given back by its token and a rematch as a new recipe. A lobby starts as one when every connection in it said `table-capable` on one build, otherwise as a `Room`; no page says so yet, so the site is unchanged. `server/src/table-copy.ts` is the device's side. Scripted devices running real copies play a table over sockets against both hosts and end with one digest (`test/tables-e2e.test.ts`). Found on the way: the transport's limit of 40 messages in five seconds stalled a table in its first turn, since a device sends every pass and bot move, so `table-input` doesn't count against it (a cap on the log does the bounding); and the copy stamped the room's answer to a received input one place early. Left for later steps: an input that loses its place stops its copy (the undo is step 5), and the page's worker running a copy (step 4).
- **A room can be one copy of a game: replicated rooms, step 2** (2026-11-18, `0a8c5821e`; the user, of starting step 2: "Yes"): every write a room makes to its game is one `RoomInput` through `Room.act` (an engine action, a concession, the one setting the engine reads); a room given `RoomOptions.copy` plays only the seats it answers for, sends what it does and takes the other copies' inputs through `Room.receive`, and `Room.replaceGame` puts another copy's state in place of its game. A room with no copy is unchanged. `server/src/room-copies.ts` wires several copies through an in-memory order and `npm run copies:fuzz -w server` plays games on them: 480 on whole-pool decks, half paced as a live room is, 404,000 inputs, with 291 concessions, 631 changes of host and 618 states taken from another copy, every copy identical. Two faults it found, fixed: a copy with a bot's move parked behind a frame left its own concession unadvanced; and a concession went out as several inputs, the host's bots moving between them (one input now, worked out on a copy of the game and refused whole). Nothing in it races yet: an order and the undo are steps 3 and 5.
- **The same game in every browser's engine: replicated rooms, step 1** (2026-11-18, `5a9e07f91`; the user: "Start step 1"): `stateDigest` (`engine/src/state-digest.ts`) is a 16-hex fingerprint of a state, the same however the state was built and wherever it is computed, about 3 ms a state; the fuzzer's copy check holds it to its whole-state comparison (45,076 states over 120 four-player games agreed). `npm run play:browsers -w engine` records fuzzer games in Node and replays them in each browser through Playwright, comparing digests every 100 actions: 30 games (80,066 actions, 849 checkpoints) identical in Node 24, Playwright's Chromium 141, the installed Chrome 157 and Edge 157, Firefox 142 and WebKit 26 — V8, SpiderMonkey and JavaScriptCore. Playwright's Firefox and WebKit builds were installed for it (163 MB, the user's OK). The test laptop the same day, through `-- --serve` (the page left up on the LAN, its Chrome 157 posting the result back): twelve games (32,463 actions) identical, twice; 2-6 ms an action there against 0.34 on the dev PC, so a late device is sent the host's state where the plan had it replay the log.
- **A game copied by its actions stays the same game, and the fuzzer checks it** (2026-11-18, `d6ed0e346`; the user, of rooms on the host's device: "could we have clones of the room on each person's device?", then of the check and the design, "Do both"): the groundwork for `docs/plans/replicated-rooms.md`. `MTG_REPLICA=1` on the fuzzer (`engine/scripts/replica-check.mjs`) plays each game the way a room does beside two copies given only its actions, one built from the seed and one restored from a sent state every 150 actions, whole states compared every 25: 300 four-player and 150 two-player whole-pool games identical. What it found on the way: a permanent's `tally` was written in place and a token split off a stack shares its stack's, so two tokens attacking for 1 each were credited 2 apiece (fixed: `addToTally`); a blank target slot through plain JSON threw in four games of 150 (a state now travels through `state-wire.ts`'s `stateToJson` / `stateFromJson`); five sorts read the machine's language (`compareNames` / `sortedNames` now, and a test fails on a locale read in the engine); and `Game`'s controller loop isn't a room to the letter (it hands priority to a waiting decision's player), which is why the check plays the room's way.
- **The room cap weighs a room by its bots** (2026-11-18, `b7b55565c`; the user: "Can you explore using the room host's device to handle the game computation to reduce server load in multiplayer games?", then "Build the cap weighting"): every game and lobby counted 1 of the box's cap of 6, so a table of four people took the place of four bots, though it costs the box almost nothing: 13-18 ms of CPU a real move on the dev PC and 2.5 MB of heap, against a bot's search of up to a second a decision. `roomWeight` is now 0.2 a game plus 0.2 a bot (the load test's all-bot room still 1, so the cap means what it did), and a lobby is the heaviest game it can still become, every seat no person holds counted as a bot; each shard tells main a room's bots in its `RoomEvent`. Thirty tables of people fit where six rooms did. Moving a room's work to a player's device is not built: `docs/plans/scaling-rooms.md`, "Rooms on a player's device", has the measurements and the two shapes, and `BACKLOG.md` the item.
- **Object ids and the art manifest no longer say which hidden card is which** (2026-11-18, `471d704fd` and `2f0fcb0e8`; the review): a deck's ids ran in the order of its list and the manifest in the same order, so the public ids in a hand named its cards to any seat or spectator. A deck's ids are now drawn from a salt of the game's own (`GameConfig.idSalt`, the server's `freshIdSalt()`, new for a rematch), the manifest is in name order, and `create-room` takes no seed from a client; a seed still deals the same cards to the same places. A `players` that isn't a number no longer makes a room with no seats. `engine/src/test/hidden-ids.test.ts`, `server/src/test/room-service.test.ts`.
- **`room-stop.test.ts`'s two whole-game tests have the time a loaded machine needs** (2026-11-15): each plays a two-bot game, about a second alone, under vitest's five-second default; beside a full verify's fuzzer they timed out in two of three full runs that night (and "once in three full server runs" on 2026-11-11). Thirty seconds each (`WHOLE_GAME_MS`).
- **A 4-player fuzzer game runs past 240 turns on lands alone** (found by the 2026-11-11 audit to have landed with the fuzzer's turn cap): `random-demo.mjs --max-turns`, 100 turns at 2 players and 120 past that, a capped game passing.
- **The Playwright suite split into a quick set and a full one** (2026-11-04): 18 minutes to about 11 on a push, so the E2E workflow finishes inside its 20-minute limit, which it had been hitting since 2026-11-02; the whole suite runs daily on GitHub, and `build-family`'s agents leave `test:e2e` to the coordinator.
- **`canDispatch` refuses a cast with an illegal target**, as `dispatch` does (`whyCastTargetsInvalid`: the chosen face's specs under its modes, kicker, overload and X) — a Lightning Bolt at a player with protection from everything (2026-10-16).
- **Solo games in the player's browser**, `docs/plans/local-rooms.md` steps 1-7: blitz and
  lessons in a Web Worker (e21848ab), lobbies on the server, a local game surviving a reload
  (d68fae3d), measured on the user's low-end laptop (bots and memory fine), and on by default
  on the site with a fallback to the server (e6242373) (2026-10-13).

## Tooling / docs

- **The bots' concept probes run in verify when the bots change** (2026-12-20): `bot:probe --strict` beside the bot gate (`scripts/verify.mjs`, the `gate` step: 142 boards, under a minute, a board marked `known` no failure). The removal holds of 2026-12-19 broke three of them and nothing ran them for a day.
- **A screen's game is the game `bot:watch` plays** (2026-12-19, found when a `bot:losses` record would not replay): on one build, pod and seed the loss screen ended on turn 36 with one winner and `bot:watch` on turn 31 with another. Two causes, both in the screens. `bot:losses`, `bot:hunt`'s idle screen and `bot:flags` read the board (`view.legalActions()`, the attack) before asking the seat for its answer; on the work clock that is work the seat then finds done, so it thought longer than in `bot:watch` and chose otherwise. They ask the seat first now, and all three play the 31-turn game. And `bot:losses`, `bot:flags`, the idle screen, `deck:lens`, `bot:outs` and both sides of `bot:judge` seated bots without the Commander Spellbook table (`scripts/combo-table.mjs`), which the rooms, `bot:watch` and `bot:field` give them: a seat on a deck that isn't one of the bots' own played none of its combos. Their figures from before this date are of those games; `bot:versus`, `bot:speed`, `bot:regret` and `bot:ab` still seat no table. `LOSSES_SNAPSHOT_AT=<turn>` saves a loss screen's game at a turn.
- **`bot:speed`, `bot:versus` and `--budget work`** (2026-12-15): how long whole games take and where the time goes (`--against` says whether a change left every move the same); whether a bot setting costs games, one seat with it against three without, every deck tested once a seed, with a page to watch the run on (the user: "can you show progress on these games as they run?"); and the work clock for the game tools. `bot:losses`, `bot:flags`, `bot:hunt` and `deck:lens` now play on it, so a survey's games end in a minute or two; `--budget count` is the old way. The situation fuzzer's cross-checked scenarios keep computed values as a look-ahead does.
- **`bot:probe`, `bot:second` and the `bot-probe` skill: looking for misplays without waiting for a game to show one** (2026-12-11; the user: "I want to find a better way to look for bot misplays, unless they aren't misplaying anymore"; `40a3346c3`, `51813ac6d`, `7d7a6afc4`): the hunt's screens had found 6 of the 75 entries in `docs/bot-misplays.md` and nothing in their last nine pods, while the misplays left were knowledge gaps about one kind of card that nobody dies of. `bot:probe` plays small built boards that each ask one thing a player knows (`engine/scripts/probes/<concept>.mjs`), in both hand orders, with `--scores` for what each decision compared; its first day found the reveal-land, fast-land and no-mana-land gaps (fixed, `c9b589af7`). `bot:second` asks a deeper-thinking v2 every decision of a count-budget game and lists where it differs, a pass over a castable card first, for the turns worth reading in a pod no screen flagged. `bot:watch` and both print the answers `describeMove` only named by kind.
- **Keyword-action citations (701) on the current numbering** (2026-12-11, found 2026-10-13): 133 comment lines in 65 files cited an older edition's 701 numbers: transform as 701.28 (now 701.27), regenerate 701.15 (701.19), reveal 701.16 (701.20), becomes tapped 701.21 (701.26), proliferate 701.27 (701.34), a villainous choice 701.56 (701.55), a search's quality 701.19 (701.23), scry and surveil 701.17/701.18/701.42/701.43 (701.22/701.25), counter 701.5 (701.6), sacrifice 701.16/701.17 (701.21), investigate 701.36 (701.16), amass 701.44 (701.47), goad 701.38 (701.15), populate 701.32 (701.36), discard 701.8 (701.9), triple 701.10c (701.11c); each read against `docs/rules/` before it was changed. "Can't be countered" cited 701.5f, which no edition here has: it now cites 101.2 ("can't" wins). The 135 lines the heuristic still flags cite the right rule without its keyword nearby. Section 702 is left (`BACKLOG.md`).
- **The test harness's `destroy()` checks state-based actions** (2026-12-11, found 2026-10-26 in batch 208): it applied the destroy and settled, and with nothing pending nothing was checked, so an Aura stayed on a creature already in the graveyard. `checkStateBased(game)` (harness) does what the game does before priority; `harness-destroy.test.ts` fails without it. One test read a destroyed token's zone, which no longer exists (704.5d), and now reads it as gone.
- **`bot:hunt` and the `random-hunt` skill: bot games on random decks searched until something is worth reading** (2026-12-09; the user: "turn this into a skill to search through random games until you find something worth looking into, or until a reasonable time limit is hit") — `engine/scripts/random-hunt.mjs` plays pod after pod of four fresh `random:N` decks, each through three screens side by side on count budgets (so every finding replays with `bot:watch --count --turns`): its own idle screen (a seat that cast nothing three turns running with the same sorcery-speed card castable, its commander called out; the turn cap with nobody out; a throw), `bot-losses.mjs` and `decision-flags.mjs`. It stops after the pod that brings the findings to `--findings` (1) or at `--minutes` (30), keeps every screen's output and a `findings.md` under `.scratch/random-hunt/<run>/`, and carries on from the last hunt's seed. The skill says how far to trust each kind of finding, how to read one and where a real one is recorded. A pod is 3 to 10 minutes on four cores. First use: the Kaheera recast below in Bots' backlog (`docs/bot-misplays.md` 2026-12-09).
- **Random decks with a plan, for the bots to be watched on** (2026-12-09; the user: "randomly generate commander decks for bots to play so that we can watch for unique misplays we wouldn't catch with the regular decks. Check the feasibility of making them semi cohesive") — `engine/scripts/themed-decks.mjs`: a random commander, up to three themes read off its text (tribes it names, then ~45 themes by pattern), a deck's skeleton (37 lands, ramp, draw, removal, wipes) and theme cards, all drawn from the whole pool by weight. Every `--decks` bot tool seats one as `random:7` (`tool-decks.mjs`), `bot:decks --pool random` deals tables of them, `npm run decks:random -w engine` lists, shows, checks and measures them. Feasible: over 400 seeds every deck is legal and 67% of a deck's nonland cards share a theme with its commander, against 14% drawn blind from the same colours (the precons read 43-49% by the same patterns); four v2 seats play them through at the live clock. Tool-only, like the tooling precons. `docs/architecture/engine.md`.
- **`npm run prompts`: the game's questions to players, drawn and read in bulk** (2026-11-30; the user: "set up a way for you to mass analyze prompts given by the game to see if they make sense from a user perspective") — `engine/scripts/prompt-harvest.mjs` replays kept live games (or plays fresh v1 games) and saves every decision put to a seat with its `viewFor` and `offersFor`, grouped by shape; `client/e2e/prompt-render.mjs` draws each on the dev build's `/prompt-gallery` (`client/src/dev/PromptGallery.tsx`: `GameScreen` over a saved view, never in production) in headless Chromium and reads the banner, popups, buttons and lit cards; `scripts/prompts.mjs` joins them with the asking card's Oracle text and the engine's offer and writes Markdown parts to read. The `prompt-review` skill says how to run it and what to look for. Three days of kept games (87): 5,243 decisions, 701 shapes, 1,073 drawn at about half a second each. One page mounting screen after screen passed a gigabyte and stopped answering by the 217th, so the renderer opens a fresh one every 50 and notes any screen that hangs.
- **The backlog cleaned up** (2026-11-29, the user's ask; ~100 KB to ~82 KB). Removed as done: Clara Oswald, Soul Burn, Lich, Tallowisp, Rootwater Shaman, Grimoire Thief's re-key and the B336 re-keys (Caller of the Hunt, Mister Immortal, Clarion Ultimatum, Dichotomancy), all in the pool; Channel among the banned cards (3 left); `bot:ab`'s worker memory (fixed 2026-11-16); the engine's "distinct targets in one token stack" refusal the bots' token-stack line still cited (fixed 2026-11-09); Display of Dominance's and Lurker's targeting restrictions; 103.5c and 103.6b in the mulligan gap; hidden library order and a bot worker thread in the audit's leftovers. Removed as outdated: three 2026-11-14 notes on strong-deck lists replaced 2026-11-25 (Y'shtola's lands, Worldslayer in Giada's hand, Necropotence in Edgar Markov's) and the Ur-Dragon Stomping Ground puzzle from the same lists (its record stays in `docs/plans/bot-next-steps.md`, step 2), and a duplicate line for `exile-from-library.spec.ts`'s flake. Moved out as history or reference: the rank goal's batch-by-batch account (already here and in `docs/card-blockers.md`), the rules audit's slices (`docs/plans/rules-audit-2026-11.md`), replicated rooms' built steps (`docs/plans/replicated-rooms.md`), the removal-by-salt measurements (`bot-next-steps.md`, step 7), the deep horizons' readings and the playtest cards' keys (`card-blockers.md`, "Playtest cards"). Rewritten to what is left: the freed-card queue (26 by `cards:needs -- --stale`, not a hand list), the majors waiting on the user (one question), the set walk, the two weak-deck measurements (one re-measure line), and several engine-gap lines' "fixed on" asides.
- **`bot:flags`: the bots' casts that did them no good** (2026-11-26; the user, after the Pantlaza misplay: "an auto decision flagger that watches bots play games and flags choices where they end up in a worse state") — `engine/scripts/decision-flags.mjs`, over kept games replayed or fresh v2 games: a bot's spell that fizzled in the game, and a cast or activation that, played out until the stack settles against passing or declining (the caster answering as v1, casting nothing new), changed nothing but the card and the mana. `--worse N` adds "scores N below not doing it", off by default (the stack-deep score called fetch lands and tutors bad). `--self-test` rebuilds the Deflecting Swat board and must flag it.

- **A kept game as a replay to watch, every hand open** (2026-11-23; the user: the server's record "will have all the info the player doesn't have") — `npm run game:to-replay -- games/<day>/<file> [--seat <name>] [--open]` plays a record through once and writes a board after every input that added to the log, in the file the site's replay viewer opens (Settings, "Watch a replay…"): from one seat, or with `--open` every seat's hand cards in each board, so a player's panel opens their hand face up and the History names their draws (`scripts/record-to-replay.mjs`). A 415-input four-player game converts in about two seconds to 200 KB. A plain exported log works too (its room and seed find the record in `games/`), and where the engine has changed since the game, the record's own commit is built once in `.scratch/builds/` and the game converted there (the user's CQHMP log, 4668 inputs: 3.5 minutes the first time, 40 seconds after; `-- --clean` removes the builds).
- **How many different players the kept games came from** (2026-11-22) — each browser makes up a random number, keeps it in `localStorage` and sends only the first ten hex digits of its SHA-256 with the games it posts (`client/src/playerTag.ts`); the game store keeps the tag beside the record, tallies the tags a day (`games/players/`, left on the box by a pull) and ends `GET /games` with the different browsers today and within 7, 14, 30 and 90 days, which the `site-usage` skill reports; `npm run games:players` counts the same from fetched games. Nothing leads back from a tag to a browser or a person, it goes with nothing but kept games, and the About page says so.
- **Every game is kept, to be played again** (2026-11-22): a friend's report of a bot's play came with no log, since the text log could only be saved by the player while the game was up. A game is now recorded as its deal and every input (`server/src/game-record.ts`: who made each, and for a bot how it decided), posted by the browser for a solo game or written by the server for its own rooms and tables, gzipped into `games/` (`game-store.ts`, capped at 1 GB), fetched with `npm run games:pull` and replayed with `npm run game:replay` (the whole log with every card named, a position at any turn, the bot moves made out of time). It replays the same whoever held a seat and however the bots have changed; exactly only on the commit it names.

- **The site keeps its own usage numbers** (2026-11-21; the user: "I'd like to work on getting better tools for me to see who is using the site and metrics", choosing visitors, games, decks and errors, self-hosted): the page posts small anonymous events (`client/src/usage.ts` → `POST /usage`: a page opened, a game begun and ended, a decklist imported or failed, an uncaught error), the server appends them to a file a day in `usage/` on the box (`server/src/usage.ts`: no cookie, no stored id, no IP on disk — a visitor is a hash salted afresh each day) and prints the report on its loopback port (`curl localhost:4010/usage`, or `npm run usage` from the dev PC). The About page says so under Privacy. Not in it: bot-turn timings on visitors' machines, and the commander of a game played from a saved deck (commanders are read off imports).
- **CI and E2E wait less** (2026-11-18, `9c061b5ea` and `97e59d5ee`; the user, watching a deploy wait: "does the ci have to install chromium every time?", then "whatever speedups you can make are worth it"): the E2E jobs' `npx playwright install --with-deps chromium` took 20 seconds in some jobs and 2 to 10 minutes in others in every run (Chromium in seconds, its Ubuntu packages from a mirror that was often slow), so they run in Playwright's own image now, up in 20 to 30 seconds every time. The parts are dealt by each spec file's measured time (`client/e2e/shard.mjs`, `spec-seconds.json`; five a mode), where Playwright's `--shard` by test count had given four parts 250 to 550 seconds of tests. CI's engine suite is in four shards and the four-player fuzz in two jobs. E2E from 14-16 minutes to about 7 (9.9 in the first run, one part on a slow runner); CI from 6.5 to 4.9. A shared build job for the E2E parts was tried and undone the same day: it took longer to the first test than each part building for itself.
- **The dev-only endpoints answer the dev page only, and two tools do what they say** (2026-11-18, `3069279cb` and `99442530d`; the review): dev-rooms' command port (whose `eval` runs what it's sent) and Vite's `/__build-asap` took a POST from any page open on the machine; the port now refuses anything a browser sends it directly and Vite refuses another origin. `cards:needs -- --stale` lists the cards whose keys were all built on or before their triage day (ten were in no queue). `MTG_FREEZE_SNAPSHOTS=1` freezes on the plain fuzzer, whose worker now copies the state as it plays.
- **A bench's games can be watched as they play** (2026-11-17; the user: "would it be possible to have a localhost page that displayed miniaturized versions of all the games currently running so I could watch them progress?", and of the two ways offered, "light page"): `bot:ab` prints `watch the games at http://localhost:4020/` and serves a page with one tile a game being played: the turn and step, each seat's deck and which build sits there, life, hand, library and graveyard counts, lands, its other permanents with their sizes, the stack and the last plays in words; above them the finished games and the running share with its interval. A worker posts a snapshot of its game at most once a second as its seats decide (`scripts/watch.mjs`'s `watchGame` wraps `act` and changes nothing), so a watched game plays as an unwatched one. A tile dims when a game has sent nothing for 20 seconds. On by default (`--no-watch`, `--watch-port N`); a resumed run lists the games it had already played. Checked in the browser on a four-game run.
- **The E2E workflow runs in four parts a mode, side by side** (2026-11-17; the user: "We can't further split the e2e on the ci to reduce the number of tests being run on each instance?"): each of its two jobs (dev-rooms on the main thread, and on a worker) ran the whole Playwright suite one test after another, 20-22 minutes of tests after two of setup, and a deploy waits for it while CI beside it is done in nine. The tests share one dev-rooms, so a job can't run two at once, but jobs can: each mode is four jobs now, each a quarter of the spec files (`--shard=N/4`) against a dev-rooms of its own. The trial run (44164922093, on a side branch by `workflow_dispatch`, so it didn't cancel the push's run) was green in 10 minutes, its longest part 7 minutes of tests. The repo is public, so the extra jobs cost no minutes.
- **`bot:ab` gives its workers the two-build memory cap and sizes them to free memory** (2026-11-16): a worker holds two builds, so two card pools of some 33,000 definitions, under the one-build 768 MB cap; every game of an 18-worker run ended "JS heap out of memory". It now takes `TWO_BUILD_LIMITS` (1.5 GB, as `bot:diff` has since 2026-11-15) and defaults to as many workers as the free memory holds at 1.7 GB each (9 on the 32 GB machine), at which 157 of 158 games played out, about 1.8 a minute. The `ab-bench` skill says so, with how to watch a run and stop it once it's settled.
- **`local-blitz.spec.ts` no longer fails when its player goes first** (2026-11-16; the backlog's "fails on and off on `main`", which failed E2E run 44004452423 on its first test too): not load. The test's player passes every turn and plays nothing, so when the roll puts her first she ends that turn with eight cards and the game waits on her cleanup discard, which the test never answered: nothing reached the board in its 60 s, about one run in four. Both tests now pass through one helper that answers the discard; twelve runs in a row pass, where one of the first two had failed.
- **`run-check` plays any board, at any window size, and prints the stack as drawn** (2026-11-16): `--scenario board.json` loads a scenario's JSON through the builder's Import where a board isn't a manual check, `--size 1920x1080` sets the window, each step's printout lists the stack overlay's entries top first with the line each shows (a "prompted by" card among them), and `click:` reaches a labelled box, a setting. `--hold` never passes priority for the seat, for a run about how the stack resolves (`pass`, `click:Resolve stack`).
- **The E2E suite is green on `main` again** (2026-11-16, noticed while pushing): every E2E run on `main` had failed since 2026-11-15 21:24, on one stale check. Since "Strong decks: listed by their own titles" a seat shows a real player's deck by its creator's title, and `e2e/lobby-spectate.spec.ts` still looked for " by " in the seat's text. The seat's `.seat-deck-name` now carries the name as it travels in `data-deck`, and the spec reads that and checks the text is the title. A second test in the failed runs (`local-blitz`, a 60-second wait) passed on its retry.
- **Sixty-nine more precons for the bot tools, kept from players** (2026-11-16; the user: "try watching games from precons we haven't implemented yet, implementing them first... these precons wouldn't go in the list for players to use or see"): 86 of MTGJSON's 199 Commander precons were already whole in the pool. Those that aren't starter decks, less reprints, are `engine/data/tooling-precons.json` (written by `scripts/gen-tooling-precons.mjs` from the deck files the October survey cached; no stand-ins, 111 more are a card or more short), and `scripts/tool-decks.mjs` seats them by name in `bot:watch`, `bot:losses`, `bot:judge` and `bot:outs` after the strong and starter decks (`deck-winrates.mjs --pool tooling` too, with `--usage-min`). Nothing under `src/` reads the file, so no engine export, server deal or client list holds one. What watching them found is under "Bots" and "Engine rules gaps" here and in `docs/plans/bot-effect-knowledge.md`.
- **The backlog audited for what still belongs** (2026-11-15, the user's ask): 12 bullets removed or rewritten to what is left. Removed as done or answered: the progress bars, the salt-score exploration, `crackbackGrowth`'s rerun, the blind play of a face-down exiled card, a second line for the self-replacement gap, and the commander section's "ready to author: none". Rewritten: the rank goal (10 cards left, its history already here), the banned cards (4 left, not 7), the face-down leftovers (Illusionary Mask alone), B294's small gaps, the training scenarios' count, and a token with riot (checked: still a gap, and live since Spider-Punk was authored). Two details in `docs/client-gaps.md` had no backlog line because both were built: the library's printings panel (2026-10-10) and a cast copy's name in the log (checked: the log names it). A stray screenshot script committed 2026-10-11 (`client/src/zz-ban.mjs`) is deleted.
- **An on-screen progress bar for the long checks** (the user, 2026-10-06; finished 2026-11-15, `cbefc4d8f`): the runs write progress files (`engine/scripts/progress.mjs` into `.claude/progress/`) that the job-progress mod draws: the engine, server and client suites, verify's steps, the fuzzers, Playwright, the bot benches, and since 2026-11-15 `bot:scenarios`, `bot:losses`, `bot:outs`, `bot:judge`, `bot:benchmarks`, `bot:replay` and `bot:watch`.
- **The dev server reads a pasted list** (2026-11-15): `dev-rooms` never answered `POST /import-deck`, so a blitz or a deck builder import on it sat at "Reading your list…" for good; it now mounts the import route over its rooms' host, as the real server does (`server/scripts/dev-rooms.mjs`). Found checking the commander question live.
- **`bot:judge` says how much, judges blocks, and plays its games in parallel** (2026-11-15, the user: "a block that saved 23 more life should not be fully ignored if it also had a block that lost 1 more life", and whether the judging games were parallelized, which they weren't): the totals add the gaps up (net evaluation points, gained and lost, the largest each way, the decider's life and its opponents'), a line only one answer lived through is counted apart, `--kind blocks` asks block declarations, and `--seeds 1-8` with several deck sets (`;` between them) is a game each in a process of its own, `--parallel` at a time, totalled at the bottom. 21 games took six and a half minutes at eight at a time.
- **`bot:judge`: one kind of decision, on the decks that raise it, and whether a change was for the better** (2026-11-15): `bot:diff` plays the sample decks, where an optional payment is 1 decision in 12,000 (ten a game on the strong decks), and says what changed, not whether it was right. `bot-judge.mjs` asks payments, discards or attack declarations on named decks, the working build's answer beside a baseline's, and plays each disagreement on with fresh v2 seats, scoring the decider at the end of the turn or as its next one begins. It was three scratch scripts first, and what they showed dropped three versions of a rollout that plays the turn on and the first version of the wide attack; the `decision-diff` skill says when to reach for it.
- **`bot:diff` and `bot:ab` clean up after themselves** (2026-11-15): each run froze a whole copy of `engine/dist` under `.scratch/baseline/working-<time>/` and left it there, 134,000 files and 285 MB a run: 106 copies, about 30 GB. `workingDist` now copies only the `.js` files (33,600, in 27 s), removes its copy as the script exits, and clears any such copy over a day old, in a process of its own (`baseline-build.mjs`). `bot:diff`'s workers also run at twice the heap cap (`TWO_BUILD_LIMITS`), two builds' card pools having outgrown 768 MB.
- **The commanders list refetched and doubled to 1000** (2026-11-14): `top-commanders.txt` had been the 2026-09-22 snapshot of the top 500. `top-commanders.mjs` now defaults to 1000 and reads each of EDHREC's 32 colour-identity lists to its last page (92 pages; it read only the first 100 of each), so a partner's or a Background's count sums every pair it is in, not just the pairs big enough for a first page: 3,236 joined names resolved, 3,775 commanders ranked. 969 of the 1000 were already in the pool; all 500 of the old list are still on it, 480 of them in the new top 500. `cmdrs:gaps` reads ranks from the list and names the unimplemented commanders its gaps file has no record for (the 29 past the old 500, triaged in the sweep records).
- **`bot:diff` no longer reports differences between a build and itself; `watch-game.mjs` writes a bot game out to read** (2026-11-14): the baseline's bot read the working game's state through its own module's caches, which that game's mutations never reached, so it answered from stale statics (a 7/7 as 5/5): 12 attack and 5 block "disagreements" in 4,226 decisions between identical builds. The worker now invalidates the baseline's cache before each ask, and asks v1 through `propose` (told afterwards what was played) so its four activations a turn aren't spent on proposals. A build against its own commit: 0 of 9,994. `scripts/watch-game.mjs` plays v2 at the live clock on named decks and prints each turn's board and every decision with how it was reached.
- **"Playback stalls when your cast triggers your own targeted ability" was run-check's own early return** (2026-11-11): the game never stalled. `run-check`'s settle loop took the view's decision for the screen's, a second or so before the frame's animations ended and the banner came up, and the run ended there with "Resolving…" still showing. It now waits while the top strip says so (`Snapshot.playing`); the Ichormoon Gauntlet and Wasteland Strangler checks play through.
- **Verify faster: the plain fuzzers after the engine suite, one card registry per test worker**
  (2026-11-10): the fuzzers no longer take the suite's memory (2 players in two processes, 4 in
  five, beside the server suite), and `table()` shares one whole-pool registry per worker
  (`ownRegistry` for a test that registers a card): the engine suite 117 s to 92 s alone. Full run
  287 s to ~250 s, quick 192 s to ~145 s (`docs/plans/verify-speed-audit.md`).
- **Verify faster: five small changes from the speed audit** (2026-11-10, `dc9b9a552`): card:verify
  reads the bundled barrel (28 s to 1.5 s), the server suite imports the built engine through Node
  (47 s to 16 s), the typecheck runs only the two tests configs directly (9 s to 3 s), gen:cards runs
  once, and stand-ins and the marks left the main chain. Full run 330 s to 287 s
  (`docs/plans/verify-speed-audit.md`).
- **`batch-review.mjs` reads a card's own name** (2026-11-06): it searched from the
  `import { defineCard }` line, so a helper above the call could lend its `name:` (Captain Kirk,
  Boldly Going read as Starship Enterprise; 47 pool cards in all, mostly "Chandra's X" cards named
  as their planeswalker). It now takes the `defineCard({…})` call's top-level `name`, and a
  helper-built card's first argument (`painLand("Adarkar Wastes", …)`, 228 that read as "?").
- **A sacrifice cost's bare filter** (2026-11-06, checked, no change): `sacrifice: { subtype:
  "Food" }` already fails to compile against `AbilityCost` (TS2353). Batch 268's agent saw the
  runtime throw first because the card-author agents run their tests before they type-check.
- **The need-keys plan's Phase 1, steps 3 and 4** (2026-10-27, `docs/plans/need-keys-after-the-walk.md`
  → *Phase 1 progress*). The merge ran as 84 Haiku jobs. It applied 23 aliases after review,
  which took the open keys from 2,602 to 2,579, and recorded 617 generalisation groups in the
  vocabulary's `groups`. The existence check ran twice over the 333 keys of five or more cards:
  4 exist, 213 are partial (their descriptions now name what's missing) and 114 are missing.
  Each judged key is stamped `checked`. `cards:needs -- --recheck` lists step 2's 863 cards in
  batches.
- **The need-keys plan's model trial, Phase 0.5** (2026-10-27, `docs/plans/need-keys-after-the-walk.md`
  → *Trial results*): Sonnet and Haiku, two runs each, against an Opus answer key that was checked
  by hand. The existence check covered 40 keys and the merge three families. **Haiku takes both
  steps.** It made 0–1 false *exists* to Sonnet's 2, and no model made a wrong alias, at a sixth to
  a fourteenth of the cost. The existence check runs twice per page and counts *exists* only when
  both runs agree. The prompts are in `engine/scripts/needs-prompts/`.
- **The need-keys plan's tooling, Phase 0** (2026-10-27, `docs/plans/need-keys-after-the-walk.md`):
  `cards:needs -- --audit` (records with every need built, since triage or before; cards whose
  records disagree; undocumented open keys; merge candidates by family, to `needs-audit.txt` in
  the OS temp dir), `--greedy [--top N] [--family F]` (the build order over every record, a pair
  of keys as one step when two free more together, with milestones and the two-key pairs) and
  `--brief <family> [--open-only] [--page N]` (a family's open keys with counts, descriptions and
  whys, paged at ~4K tokens). `poolNames` now matches a multi-face card by any face that names no
  other card (Oracle snapshot). The numbers they report are in the plan.
- **`client/e2e/put-down.spec.ts` was flaky** (2026-10-24): not the test — a card landing froze
  short of its tile or the stack for 100–250 ms on a 4-player board. Timers ran out a frame or more
  before the flights they timed (a flight starts on a later frame), so the frame's end, and with it
  the next frame's whole-`Table` remount, and `aims.landed`'s `Table` re-render, ran ahead of the
  landing frame. A half now ends once its flights are down and that frame is painted
  (`usePlayback`'s `endWhenDrawn`, the bus's `addLanding`/`landingsDone`), and a stack landing
  notifies the same way (`afterLanding`).
