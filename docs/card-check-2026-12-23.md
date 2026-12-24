# The card check of 23 December 2026: what is left

Agents compared the 2,000 most played Commander cards (by EDHREC rank) with their Oracle text and rulings, 25 cards each,
and proved each fault with a failing test. They found 364. 363 are fixed, most of them in a shared cause and so for
every card that had it (`engine/src/test/card-check-*.test.ts`; `COMPLETED.md`). The one left has its own line in
`BACKLOG.md`: a cast that waits while its player makes mana by hand, which is a new question for the player. What
follows is what the fixers saw beside their faults: read in the code or tried once, not proven by a test.

## Seen by those who fixed the others, and left

**abilities**

- Lwaxana Troi's "that ability triggers an additional time" is a static given to the creature she chooses, so a vanilla creature loses Ruxa's bonus to it, though it's no ability (113.12). One card.
- Two lands-by-Ashaya setters that reach each other (Ashaya with Magus of the Moon and Harbinger of the Seas): both apply, the later wins, where the earlier would take the other's text (613.8b). `withoutTextLostSources` matches against printed types and the land's own effects alone, as before.
- A state trigger (603.8) held off while "that ability" is on the stack goes by its place in the list still (`checkStateTriggers`), so a copy's can hold off the next copy's.
- A card exiled by an ability of Mirage Mirror's that resolves once the Mirror is something else is linked to what the Mirror is by then.

**cards-a**

- `situation-fuzz.mjs --with "Spelltwine" --seed 14 --scenarios 1` throws "Profane Command takes at most 0 of those targets", at 47f5d7e74 as well: a copy cast free has X = 0, and is offered targets for "up to X target creatures" all the same.
- The scaffolder (`oracle-parse.mjs`) may still write "exile that card from your graveyard" without `fromGraveyard`; the pool test catches the card.

**cards-b**

- `edhrec-rank.ts` ranks thirteen names that are no cards.
- A choice of modes made as an ability resolves still offers what else is impossible (rule 608.2d asks it of every option): "discard two cards" with one in hand, say. I kept to counters; `mayBeDone` would answer for the rest, but it changes what is asked on many cards.
- A mode left alone by an `onlyIf` is still asked about, one button (by the code: Vial Smasher the Fierce with no planeswalker to choose); only the counters' case is done without asking.
- The Army's picture is one for all: Scryfall has an Orc, a Zombie, a Goblin and a Sliver Army's of their own (`card:lookup` names the printings).

**cards-c**

- Rule 121.2c is as true of two numbers in one sentence: Clockwork Fox ("you draw two cards and each opponent draws a card") and Sphinx of Enlightenment still draw in the printed order. `draw` takes one number for everybody it names.
- Form of the Dinosaur's "deals 15 damage to target creature … and that creature deals damage equal to its power to you" is dealt one after the other: two sources, and no ruling says. Mutalith Vortex Beast's "for each flip you lose, deals 3 damage to that player" is three events for three flips; nothing says there either.
- Anafenza, the Foremost's second ability has a paraphrase for its text ("a creature card an opponent owns"); what it does agrees with the card.
- A planeswalker that leaves and comes back between a creature's own leaving and its trigger's resolution would be dealt the damage of (18): `attacked` keeps no stint.

**casting**

- Emerge isn't offered beside another sacrifice the cast names (a card's own additional sacrifice, as before, or a permission's: Exploration Broodship): a cast names one.
- `whyCannotCastSpell` takes a transforming card's back face for any `via: "effect"` cast, whether or not the effect says "transformed" (cascade into Delver of Secrets, `face: 1`, free). It's never offered; only an action made by hand could.

**common**

- A spree mode paid for by delve (Smuggler's Surprise under Teval, Arbiter of Virtue; N296) isn't offered: the page asks what to delve before the modes are chosen.
- Thrill of Possibility under Dream Halls with one other card (in the finder's `b064.test.ts`, not in this lane): the alternative cost's discard and the spell's own are each checked against the whole hand.
- A window in which all a player could do is untap Pili-Pala for mana is passed like any other with only mana abilities, though untapping it could make it a blocker.

**convoke**

- "Unless they pay {2} or discard a card": where the discard can be done, mana that only comes by hand isn't offered beside it (`optionModes`); it is where nothing else can be done.
- With mana alone enough, a bot and the page's first picks improvise nothing, so a Treasure can be spent where an idle artifact would do (`castSpellVariants`, `provenTaps`).
- A spell cheaper for each thing sacrificed (Dargo, the Shipwrecker) under Chief Engineer says mana alone pays even where taps must (`sacrificeRange`, `manaAffordable = true` in `castSpellVariants`): the page then offers "Pay with mana", which is refused. It did before.
- `waterbendProof` keeps a search of its own: it could ask `searchTaps`.
- `searchPayment` leaves to the passes a cost with symbols the player chose to pay in life, Emblazoned Golem's X and mana spent "as though it were any color" within a source.

**costs2**

- A stack of more than sixteen tokens of which some convoke makes no mana with the rest: a payment withholds the whole stack (`arrangeManaSources`, `withheld` by id). It was so before.
- One payment taps at most sixteen artifacts for Urza (`MAX_TAP_COST_MANA_USES`, older than this): a seventeenth Treasure is sacrificed.
- `bot/own-cost.ts` works out a spell's own reductions for the bots by itself and still counts the spell in hand; `bot/live-mana.ts` doesn't count Urza's use of a mana rock. Neither changes what a bot may do.

**entering**

- **"Defending player" is fixed as the ability triggers on some 115 other abilities** (`"trigger-player"` where the text says "defending player": annihilator, afflict, Agate-Blade Assassin, Brutal Hordechief …), as myriad's was (rule 508.5). It tells only when the attack is reselected in response, which six cards do (Portal Mage, Misleading Signpost, Windshaper Planetar, Tuvok, Portal Manipulator, Capricopian). `{ defendingPlayerOf: "source" }` is the word.
- `{ defendingPlayerOf }` of a creature no longer attacking reads whom it was declared at, not whom it was last attacking after a reselection (`defendingPlayerOf` in `game.ts`, from the journal).
- Myriad's copies are exiled by one delayed trigger for each opponent, where the rule has one for all; so is every `create-token-copy` of several things (`finishTokenCopies`). Lane "together" has `carryOutTokenCopies`.
- A token entering at night by a choice of its own (a copy of a daybound card with an "as this enters" choice) enters with its back face up instead of turning over just after (702.145b-c): only a "transforms" trigger could tell.

**gone**

- **The Motherlode, Excavator**: its "when you do" ability goes on the stack with the defending player it had; a Signpost after that sends the attack on, and it still aims at the first one's land. A reflexive ability carries no trigger to read it off. By reading; the only card of its kind I found.
- The spell cards of a player who leaves go to their graveyard, so an amount over that graveyard counts one more than they had (Animus of Night's Reach, with a creature spell of theirs on the stack). By reading.

**last**

- `for-each-player` and `applyToEach` park the rest on `decisionPending`, which counts a token's waiting choice of what it attacks (`pendingEnterAttacking`). Run: Adeline with three opponents who each have a planeswalker makes her Humans in three creations, not one (Staff of the Storyteller gets 3 counters, not 1). The rest should wait only when `state.awaiting` is set.
- `for-each-voted` at once still has each step ask over the last (Mad Labs, a plane, beside Jinnie Fay). Read, not run.
- One question an event: with Jinnie Fay declined, Esix isn't asked about the same tokens. As it was.
- `chosenTokensInstead` (Jinnie Fay's pick) isn't kept if the tokens' own effect stops to ask again midway. As it was.

**paying2**

- A card with retrace and morph isn't offered face down for retrace (the casting lane left it, and so did I).
- The window's question can pay Mage-Ring Network's own "{1}, {T}" with the mana of its other ability, so with one storage counter and nothing to cast it is held rather than passed.
- Primitive Justice (two kickers, each any number of times) still stops at the mana there is, not at what a reduction lets in.

**rare-cards**

Not begun, nothing beyond the lane file learned; each one's finder's test fails on `35e2478c4`: N278, N262, N261, N212, N241, N290, N284, N285, N293, N298.
- **N237 Fell the Mighty**: `bindDynamicCompares` and `filterAmounts` read with `amountValue` (never below 0) where `signedAmountValue` is wanted. Not tried: 106 cards compare so, and it wants the whole suite behind it.
- **N281 Hit the Mother Lode** (Franklin Richards): the `discover` effect has no field to do something with the discovered card, which the Treasures need. It wants one; not a change of the definition alone.
- **N287 Ripples of Potential**: in `applyChoosePermanents`, which is fix-last's. Not begun.
- **N288 Hunter's Insight**: the definition alone, by the lane file: `delayed-trigger` with `at: { whenever, watching: 0 }`, as The Inner Light. Not begun.

**rare-draws**

- With several doublers and Abundance or dredge, each card is its own question (eight cards, eight questions).
- The Words cycle's "the next time you would draw" still goes before a doubler, unasked (`nextDrawReplaced`).
- Bots always take the doubler first, also beside an opponent's Chains of Mephistopheles, where it is worth nothing. They aren't told that a declined dredge now comes round again.
- A draw an effect replaces with one draw (Enduring Renewal beside Fa'adiyah Seer) isn't marked as `instead`: her discard is still done there, by reading, not run.
- A recorded game with these cards may replay differently, for it now has questions it hadn't.

**rare-events**

- **N194 Vexing Bauble**: understood, not begun. `activateAbility` already does it right: `pendingActivation` holds the announcement until the cost is paid (`announceActivation`, 2ed39d8f6). `castSpell` could hold `spell-cast` the same way when a part still to be paid takes permanents: `severalSacrificed`, an `also` with `do` or `returnToHand`, `returnToHandX`, the alternative cost's `returnToHand`, a permission's `do`, a behold that exiles. One trap: `announceActivation` waits for `suspendedResolutions` to be empty, and a spell cast during a resolution has that resolution parked beneath it, so it must compare with how many there were as it was cast. Casualty has its own way round it (`dropCastTriggersOf`).
- **N297 Return the Favor**: a delayed ability's `targets` reach `mintAbilityObject` with no `autoTargetSlots`, the field `chosenTargetCount` and `aimedTargets` leave out as no target. Marking them all there looks like the fix; I didn't check what else reads that field (some ten places in `game.ts`).
- **N259 Terrasymbiosis**: `by: enteringController` on the entry's `counter-added` in `moveObject`; who paid is in `enterChoice.tributeFrom`. What changes the number is asked about the same wrong player, so both have to be told.
- **N260 Thousand-Year Storm**: `triggerSpellOf` reads `state.objects`, where a copy that was cast is gone once it leaves the stack. It needs a record that outlives it.
- **N236, N234, N235** (several destroyed at once), **N291** (`simultaneously` takes no `snapshotLeaving`), **N258** (one `counter-added` a kind as a permanent enters), **N232** (Saw in Half and Esix), **N217** (Twinning Staff): not looked at beyond the finder's words.

**sagas**

- What an *effect* gave a spell (Henzie's blitz, Ashling's evoke) is still the newest effect on the permanent, where it has its granter's timestamp (613.7a): under a Dress Down newer than Henzie the creature keeps haste. The timestamp would have to be noted as the spell is cast.
- Where a **token copy** of a mutating spell lies on top of a card, the permanent is a token, and by 730.3e the card should be exiled by "a card would be put into a graveyard"; it still goes to the graveyard, since it is the object that dies.
- A ninja, or a creature cast for its sneak cost, whose returned creature was attacking a planeswalker that has left and come back attacks the new one (`recordReturnedAttacking`, `sneakAttacking`).
- The client draws the attack arrow by the planeswalker's id, so to one that is back though nothing attacks it (`attacking` in view.ts). The bots ask `defendingPlayerOf(state, attacker.attacking)` in seven places, which `defenderAgainst` answers better.
- Several cards put on one end of a library by "put it on top" aren't arranged by their owner first (730.3a).
- A copy of a mutated creature that enters makes no "as this enters" choice of a card that lay underneath (`nextEnterChoice` reads the topmost; left alone because of the entering lane).
- Rule 607.5's first example, cards "exiled with" a permanent that then becomes a copy: only choices were made to go with their abilities, not `exiledWith`.

**together**

- "For each opponent who can't, you gain 4 life" (Cruel Grimnarch; run) is still three life gains with three opponents, so Marauding Blight-Priest drains three times: no frame joins the gains of one source outside damage, and I found no ruling that settles it.
- Frost Fair Lure Fish ("create two … and create two …") is left as two creations: two verbs, and I found nothing that settles it.
- `conjure` for several cards onto the battlefield is a loop with no frame (`effects.ts`, `case "conjure"`); Alchemy only, not in the rules, not run.
- Esix beside Adeline: the copies of the creature chosen aren't tapped and attacking (the riders go only on copies of what the replacement is attached to). Read, not run; as it was before.

**triggers2**

- A filter on "descended" ("if a creature card was put into your graveyard", Raphael, Cloakwood Hermit; `journalCount` in characteristics.ts, `asNow`) still reads the card as it is now: a creature card played from the graveyard as the land on its back isn't counted. Not in my list, and not mended.
- A "may" that is paid for and then draws, discards or mills what can't be done (`mayBeDone`, called with a cost) isn't offered, though the payment could be made; only life is told apart there. Read, not run.
- Two `When you do` of a copy as it enters (Wall of Stolen Identity, Superior Spider-Man; `whenYouDo` in `moveObject`) are abilities the creature has too and aren't doubled. Twice would do nothing more.

**whose**

- **A planeswalker that changes hands in combat is still attacked** (506.4, 506.4c). Tried: Karn, the Great Creator taken by a third player in the declare attackers step still loses 3 loyalty to the Hill Giant that was attacking it. `removeFromCombat` (game.ts) ends only the permanent's own attack or block. The place is beside `unpair` in `recomputeControlNow` and in the function that hands control over, setting `attackingNothing` on what attacks it as `leaveGame` does now; trample over planeswalkers (702.19e) then wants who controlled it before.
- **"Its controller adds" under Piracy goes to who taps** (Wild Growth and the thirteen Auras like it, Vernal Bloom, both Gauntlets, Extraplanar Lens, Snowfall; Sasaya's Essence, whose "add" is its own controller's). Tried with Wild Growth: the land's controller should have the extra {G}. It needs a word in the definition beside Mana Flare's "that player adds", and Fertile Ground's color is then the other player's to choose.
- The bots read a condition inside an ability's damage from its source's controller (`holds`, `target-polarity.ts` 2,623): only for an ability whose source has been taken, by reading.

**stacks-review**

- **Speed.** A thousand tokens entering beside Good-Fortune Unicorn: 3.9 s before commit 2, 10.7 s after (one run each, on a loaded PC); a hundred, 0.12 s and 0.28 s. Tokens of the kind in commit 8 are no longer one object below 100 of them.
- A trigger that only *reads* "that creature" (Warstorm Surge, Trostani, Mana Echoes) still reads the stack when its token was pumped in response. As before; waking them costs a bot a search a window.
- Commit 3 tells by an ability's words whether the difference shows, so it may resolve one by one needlessly; past 100 they are made at once as before.
- Commit 7 carries triggers used up, damage dealt to it and tapping. Not "counters put on it this turn" (Kid Loki), whose entry holds the stack's total, nor what targeted it.
- Not tried: more than 100 attackers, Circle of Protection, Ulalek's copy of everything.
- The fifteen cards of triggers.md authored `who: "you"` are untouched.

**source-review**

- **Who puts a card there, outside searches.** With "that player puts it onto the battlefield", the spell's controller is recorded, not that player. Run with Dryad Arbor: Chaos Warp, Wild Evocation, Warp World, Second Sunrise and Proteus Staff are wrong. About sixty cards have such wording (Polymorph, Oath of Druids, Living Death, Omen Machine, Audacious Swap). Only Land Equilibrium, Thelon's Chant, Tourach's Chant and Nature's Wrath ask. It was so before the lane. Where: `entryPutter` (game.ts:82200) falls back on the resolving controller; `putOntoBattlefieldByEffect` (69141), `returnFromGraveyardByEffect` (74097), `placeFound` (53330) and `putExiledThisWayOntoBattlefield` (50360) pass no `putBy`.
- An `unless`'s "sacrifice another creature" isn't offered when the only other creature is the one that came back (`payable`, game.ts:56886).
- `sourceStillOn()` (game.ts:47491) doesn't ask `sourceLost`, and a choice from a zone notices only a source that is back on the battlefield (16059). I found no card that shows either.
- "Another target" goes by id when a copy of the ability is given new targets. Lembas animated under Teysa isn't doubled.

**paying-review**

- The automatic payment still taps a mana creature where a rock or land left over would do (one cast in ten on boards full of Signets and filter lands), or takes 1 life it could spare (one in 28), as on `main`: `planManaPaymentOrdered` in `mana-payment.ts`, what funds a Signet's {1}. Worth a backlog line.
- A cost that taps several creatures ("Tap five untapped creatures you control") still holds a whole stack of tokens back from making mana (`withheld: new Set(tapPicked)`, twice in `game.ts`). Convoke no longer does.
- A window is held for nothing where the permanent given up for the mana is the spell's only target.
- Thermopod's own {S} isn't seen as payable by the snow mana it makes: that window is passed over.
- The planner stops after 1,500 tries. On made-up costs of up to 15 symbols it gave up on 1 of 7,200 that could be paid; on the 850 costs the pool's cards have, 758,000 payments, on none.
- Where only the last try could make a Phyrexian symbol's color (Springleaf Drum's second choice), 2 life pays for it.

**the last 38** (24 December)
- A permanent sacrificed for casualty, returned to hand as a cost (Thwart) or given up by an act cost (`do`) still sees the spell cast that it paid for: several sacrifices, a kicker's and a bargain's no longer do (N194).
- What is offered and what can be cast still differ in three narrow cases: a target that costs life (Terror of the Peaks) when painlands or K'rrik must pay life too, a modal spell's life for each mode, and a March under both Trinisphere and Teval.
- Esix, Fractal Bloom alone on the board still offers her option, which then makes nothing.
- Copies another player creates and then replaces (Life of the Party) are goaded by their creator, not by the effect's controller.
- Change of Plans phases its creatures out one at a time: it wants one question over the spell's targets.
- Promise of Loyalty under Solemnity: each player still keeps one creature, with no counter on it. No ruling covers it.
- A tribute creature that also enters with +1/+1 counters of its own counts as two placements, one for each player, so Hardened Scales would add one to each. No ruling found.
