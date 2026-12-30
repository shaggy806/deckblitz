# Engine rules gaps

The detail behind `BACKLOG.md`'s "Engine rules gaps": where the engine departs from the
Comprehensive Rules (`docs/rules/`), or can't yet express something real cards need, with the
rule number, the code that does it today and the cards it blocks. `BACKLOG.md` keeps one line
per gap under the same bold title; when a gap closes, delete it here and move its
`BACKLOG.md` line to `COMPLETED.md`.

The 2026-11-30 run (eight agents, one area each) closed or checked every gap this file held;
what each closed is in `COMPLETED.md`. What follows is what it left: each one needs the user's
call, is larger than its worth today, or is reached by no pool card.

## Deliberate departures (not open work)

- **Mulligans are declared at once** (the user's call, 2026-12-04). Rule 103.5 has the starting
  player declare first, then each other player in turn order, with every declared mulligan
  taken together; `beginMulligans` (`game.ts`) asks every player in parallel instead, so nobody
  waits on the table. Turn-order declarations were built (9ab01c0e0) and reverted the same day
  at the user's word: the parallel phase is intended. Don't list it in `BACKLOG.md` or build it again.

## Waiting on the user's call

- **Rhystic Cave** (paying an "unless … pays" inside a mana ability,
  `cost:pay-unless-inside-mana-ability`, its build is commit 401281830) needs nested waiting
  decisions. The other "unless … pays" are paid by hand since 2026-12-04 (`COMPLETED.md`).
- **Replacement order at the sites that can't wait** (616.1). The `replacement-order` decision
  (2026-11-09) asks for damage, combat, destroy, `add-counter`, `counters-divided`, `gain-life`,
  `lose-life` (2026-11-30), a dying permanent's own "instead" beside an exile, and lifelink's
  gain with the damage it comes with (2026-12-04). Still chosen for the player, the best order
  as Arena does: pain from mana abilities, life lost or gained as a cost, redirected sub-events, counters from wither, infect or entering, player
  counters, connive and proliferate, two opponents' Crafty Cutpurses on one token, the Words
  cycle's next draw beside Notion Thief, and a token minted straight onto the battlefield under
  two "enter as a copy of" effects (`Game.mintFreshTokenObject`). Each would carry the dry run
  and resume (`replacementOrdersAsked`) to its site, or defer like 903.9b — which changes how
  mana abilities and costs resolve.
- **The rest of leaving the game** (rule 800.4). The controller picking a departed player's
  stand-in (800.4g) was built 2026-12-04 (`COMPLETED.md`). Still left: options a leaving makes
  legal aren't added to an open `choose-targets` (each of ~6 offer builders would need its
  per-slot builder pulled out; a departed player's shroud Aura is the case); a cost's
  `remove-counters` the rest can't pay is left as it was (the activation should be reversed);
  `choose-permanent-or-player` left with nothing. Checked 2026-11-30 and found unreachable:
  800.4h (no rule-asked choice reaches a departed player: what it concerns left with them, or
  their turn is skipped, 800.4j), and a loss by an effect with `choose-targets` open.
  `Game.abandonResolutionOf` (a conceding player's own resolution ends) empties every
  suspended resolution and leaves `state.voting` and `pendingRollShifts` alone.

## Larger than their worth today

- **Limited-duration control of a player: Word of Command** (rule 723.2). Opposition Agent is
  built (`during: "search"`). Word of Command needs: a payment restriction (the controlled player
  may activate only their lands' mana abilities, and that mana pays only for the chosen card or
  other land mana abilities — nothing in `mana-payment.ts` or `mana.ts` restricts by source, and
  the client's manual payment would need it too); a `PlayerControl` duration "while that spell
  resolves", ended in `endResolutionIfDone`; picking a card from the opponent's hand, then
  `cast-now` with `by` that player and `mustCast`; a land in hand not playable off their turn
  (305.3). About a day; the payment restriction is the costly part.
- **Face-down leftovers: Illusionary Mask** (cast face down for X). A "payable by the mana spent
  on X" filter, a free face-down cast from hand, and a replacement turning it face up as it
  would assign or deal damage, be dealt damage or become tapped: there is no
  would-become-tapped or would-assign-damage replacement point. About 400-600 lines.
- **A delayed trigger's choice among simultaneous events** (603.7b). A `once` watch takes the
  first of several events that happen at once, where its controller chooses; Lagrella chooses as
  it resolves, which differs only if a candidate leaves first. Needs candidates gathered across
  separately emitted events and a question as the trigger goes on the stack, with the client.
  (A `once` `dealt-damage` watch now counts every source's damage in the event that uses it,
  2026-11-30; a second recipient in that event is still not taken.)
- **Goad or encore against an "at least one creature attacks" requirement** (508.1d).
  `attackRequirementsForbid` (`combat/eligibility.ts`) narrows each creature's defenders
  creature by creature, assuming one creature's best is the declaration's best; a Trove of
  Temptation group ties creatures together, so in a tie the engine forbids sending a goaded
  creature at the Trove player. Fix: widen a grouped creature's `defendersFor` to the group's
  defenders, carry per-defender obeyed weights on the offer (`company.weights`), count them in
  `groupPlanAtSize`/`restObeyed` and `attackCompanyViolations`, and keep the bots' repair to the
  preferred defenders. 200-300 lines across eligibility, attacking, the attackers decision and
  actions, with a fuzzer risk. (`groupPlanAtSize`'s 20,000-step cap is a search bound, not a
  gap: it can only accept a declaration obeying too few, never refuse a legal one.)
- **Two Thieves of Blood entering at once**: the first applied takes every counter. The ruling
  lets the player apply any one's replacement: in `withEnterBatch`, when two or more entering
  objects have `removeAllCountersFrom`, defer the batch as 903.9b does and ask a
  `replacement-order` over them (two controllers have no clear chooser). About 150 lines.
  Thief of Blood is the only card with it, and two of them come out the same whichever is
  applied first (one takes every counter, the other none: it isn't on the battlefield yet to
  lose any), so the choice matters only between Thieves that differ, a copy with something
  else of its own entering beside one (looked at 2026-12-09, left).
- **Token events a `may` replacement doesn't reach (Moonlit Meditation)**. A `create-token` whose
  `who` names one player is offered to that player's replacements (2026-11-30). Not: a scope
  naming several players, a gift's tokens (`Game.createTokens` from a callback that can't
  wait), amass with `who`, and the riot of a token the direct callers make (an Army or
  Incubator a static gives riot takes haste unasked; reachable only with an every-creature-type
  static).
- **"Each player may" acts on each answer before asking the next** (101.4, `each-player-may` in
  `effects.ts`). A find bound for a hand waits in its library until the last player searched
  (2026-11-30), and so do Indentured Djinn's and Shah of Naar Isle's "draw up to three"
  (2026-12-09: each mode's draw is `atRelease`). Left: Truce and Temporary Truce, whose life
  for each card not drawn reads `thisWay: "drawn"`, which a held draw hasn't happened for yet
  (the gain would move to the release too), and `options` payments (pay mana or life, `doing`):
  the option would be recorded with each answer and carried out at release. Both change only
  the order of what's public anyway. Medium.
- **A cast that waits while its player makes mana by hand** (601.2f-h). A cost is worked out and paid
  in one step, so nothing can be sacrificed for mana between the two: Ghalta, Primal Hunger with
  her cost locked in, then Blood Vassal or Krark-Clan Ironworks. The window for a payment a player
  is asked for exists (`manaWindowFor`), and so does the list of what they could make by hand
  (`handManaSources`); a cast would wait on the first and be offered by the second. A new kind of
  question for the client and the bots. Found by the card check of 2026-12-23 (N96). Medium.
- **"Defending player" is fixed as the ability triggers on some 115 abilities** (508.5): annihilator,
  afflict, Agate-Blade Assassin, Brutal Hordechief say `"trigger-player"` where the text says
  "defending player", as myriad did. It tells only when the attack is sent on to someone else in
  response, which six cards do (Portal Mage, Misleading Signpost). `{ defendingPlayerOf: "source" }`
  is the word; a trigger that names nobody else has it already (`meansDefendingPlayer`). Small, a
  mechanical change with the parser's templates.
- **A cost "reduced by {N}" doesn't reach {X}** (107.4b: {X} is generic mana; 118.7a). A cost
  written from another one, "its miracle cost is equal to its mana cost reduced by {4}" (Aminatou,
  Veil Piercer; Dream Devourer's foretell; the planes Terminus, Flamekin Village Square and
  Singing Towers of Darillium), is a string: `withGenericReducedBy` (`mana.ts`, from
  `keywordCostString` in `keyword-values.ts`) takes the printed number off, and
  what is left of the {4} is lost. The Meathook Massacre as a miracle for X = 4 costs
  {4}{B}{B}, where {B}{B} is right. What's left over would have to go with the cost to where X is
  known, as a reduction does in the total cost (601.2f). Found 2026-12-22 by the planes' read; the
  cards' rulings say only "generic mana". Small to medium.
- **A granted foretell refuses a card with no mana cost** (702.143a, 118.6). "Each nonland card in
  your hand without foretell has foretell" (Dream Devourer, Singing Towers of Darillium) reaches
  Ancestral Vision too: it can be exiled for {2}, and only its foretell cost can't be paid, so
  Singing Towers' chaos ability could cast it free. `Game.grantedForetellReduction` answers `null`
  for one. A bot must not foretell a card it could never cast, so its candidate needs the check
  the engine drops. Small; `planes-c.test.ts` pins today's answer.
- **An object's own "instead" against an exile replacement**: asked for a dying permanent and a
  resolving spell (2026-11-30). Not: a Blightsteel Colossus or Wheel of Sun and Moon card milled
  or discarded beside Rest in Peace (the "instead" applies unasked), and a spell countered by
  another spell's resolution (nothing can be asked mid-resolution; the move would wait as the
  commander's 903.9b move does).
- **Chorus of the Conclave's counters after Chorus left.** `grantsToSpells.anyAmountOfMana`
  counters go on the spell's `entersWithCounters` as it's cast, so they apply if Chorus left
  before the creature resolved (Mikey & Don's precedent). Rule 611.3b read strictly says the
  replacement exists only while Chorus is there; no ruling (Chorus, Mikey & Don, the Defilers)
  says either way. The strict reading: tag the counters with Chorus's object and stint and drop
  them at entry if it's gone, about 20 lines.
- **Cost exiles inside a resolution count as "exiled this way".** `exileCause` takes
  `byEffectOf` from `resolvingController`, and `this-way.ts` counts every `cards-put-into-exile`
  since `resolutionSince`, so a spell cast during a resolution (Invasion of Alara, Gix, Herald of
  Amity) would count its delve or exile cost. Fix: a depth flag around cost payment in
  `castSpell` and `activateAbility`, `asCost` on the exile and leave events, this-way skipping
  them. No real card is shown wrong (a free cast can't delve).
- **Dinosaur Headdress chooses after it attaches, not as it does** (614.1e's timing; 611.3a).
  Every `asBecomesAttached` choice waits for `prepareForPriority`
  (`applyNextAsBecomesAttached`), after the attaching ability has resolved, so a trigger on the
  `permanent-attached` event sees the host before its copy. The copy itself begins as soon as the
  card is chosen (the state-based check runs `refreshStaticCopies` first; checked 2026-12-04).
  Fix: ask the choice before the attach where the attach is done, holding the resolution.

## Latent

The engine departs from the rules here, but no pool card reaches it yet.

- **An offer's delve counts cards the spell's own X exiles** (2026-12-30, game 2526 of `bot:strength --dir far`): Gorex, the
  Tombshell exiles X creature cards from its caster's graveyard to cost less, and under Teval, Arbiter of Virtue it has delve
  too. The cast is held to both (`whyGraveyardPaysTwice`: one card pays one cost), but the offer's `delve.byX` still counts
  every card there, so the quick bot named X = 1 and delved the one card it needed, and the cast was refused. Rare: it takes a
  card with `exilesFromGraveyard` and delve from elsewhere. Fix: take X off `maxCards` at each X (`castSpellVariants`).
- **A `grant-play` after a merged permanent left names its own card alone** (730.3c). Exile,
  graveyard and library arrivals name every card it was (2026-12-09), and an exile's own
  `mayPlay` (Hostage Taker) reaches each. A separate `grant-play` step does not; every pool card
  with one names graveyard or revealed cards, never a permanent as it leaves. Widening
  `Game.grantPlay` to a card's `leftWith` would be wrong (Emry targeting one card in a graveyard
  would grant the others it once left with): it needs the reference to say it followed the
  permanent out, as `objectSet` members carry stints.

- **A created token records no entry source.** Only `moveObject` sets an entry's `by`, so
  "created with [this ability]" (rule 607.2c) can't be read for a token. A token's `entry` would
  take part in `exactTokenShape`, so tokens of different sources would no longer fold into one
  stack; build it with the card that needs it.
- **Henzie's blitz discount never moves an `{X}`.** `Game.blitzCostAnywhere` takes the discount
  off the cost string's generic part before X has a value. Move it into `castingCostOf`'s
  `reduction` (X already folded in, 601.2f) with a probe field like `harmonizePower`, which needs
  the cast to say it's a blitz cast. Open question: whether Henzie's "mana value 4 or greater"
  counts X (202.3e). No printed blitz cost has an X.
- **Splice's last limits** (702.47): a splice card with targets onto a modal spell (Hela's
  Arcanum, the one modal Arcane spell: offers' targets would follow the chosen modes plus the
  spliced cards'); more than four splice cards in hand offered only as the first four, as 2^N
  variants (a choose-subset prompt would fix it).
- **A target moved by a set-wide step earlier in the same resolution is still followed by its
  slot** (400.7): `exile-graveyard` then `put-onto-battlefield target 0` returns the card from
  exile. Set-wide moves don't go through `objectRefAct`, so nothing calls `noteNamedOffSlot`;
  the fix notes it in each set-acting effect (a hook in `moveObject` would break the ~104 reads
  of `ctx.targets` meant to follow).
- **Dichotomancy names a slot by the object now there** if a permanent leaves mid-resolution: a
  fix carries each member's stint through `oneEachSameNameAsMembers` and a `choose-permanents`
  `then`.
- **`dealtDamageToSourceThisTurn` skips a token stack** (Giant Albatross, Brine Hag): a
  split-off token's record is keyed on the stack, and nothing records when it split. Stamp a
  split time on the token, or copy the stack's damage entries onto the new id in
  `splitOneFromStack`; about 30 lines. Glen Elendra (Planechase) has it too: over 100 tokens of
  one stack attack as one counted object (`MAX_MATERIALIZED`), the token peeled off as its target
  has no combat damage on record, and the exchange does nothing (150 Soldiers; 3 of 20 works).
- **A once-a-turn ability a one-shot effect gave keeps its limit by its place in the list**
  (Touch of Vitae; `grantUsageKey` in `game.ts`, 2026-12-22): a grant listed before it that ends
  the same turn moves it, and it could be used again. Key it on the modifier's timestamp and the
  ability's text. Not seen in play.
- **A spell's gained enters-with ability outlives losing all abilities** (`nextGainedDevour` and the granted
  bloodthirst and sunburst beside it in `game.ts`): Dress Down cast in response to Jund's "it gains devour 5" should
  leave the creature nothing to ask as it enters (rule 614.12), and it still asks.
- **Two prevention shields made in one resolution share a share key** (`shieldShareKey`, source
  + `madeIn`); no pool card makes two covering one recipient.
- **`spell-would-destroy` on a spell with its own resolver**, spliced cards or fused halves
  reads as destroying nothing (Equinox); no pool land-destroyer is one.
- **A Room whose text box was exchanged** falls back to the Room's timestamp for its door
  statics.
- **A damage replacement's `may` on a modify or prevent** isn't asked (`gate()` doesn't carry
  `may` into modify steps), so a static "may" doubler would apply unasked; no card has one.

## Planechase

- **Planechase** (rule 901; `docs/plans/planechase.md`; the engine core and 49 planes 2026-12-02 and -04, the client, room setting, bots' rolls and 178 more 2026-12-22): the room setting is out of sight on the site until the user has seen it (`offersPlanechase`, `client/src/ui/planechaseOption.ts`). Susan Foreman's and Ichor Elixir's planar replacements work since 2026-12-22, so nothing in the engine keeps players from it. Left, of the official ones: Deceptive Divination (the text of every sorcery spell, and every sorcery card not on the stack, changed from "sorcery" to "instant"), Imaginary Friends (any spell cast as though it were another card legal in the format with the same type and mana cost: a choice over the whole pool, a decision of its own kind), and Finally! Left-Handed Magic Cards (base power equal to "printed" toughness: what is printed for a token, a copy, a face-down creature or a `*`, no rule found). Of the playtest ones, 23 ask about the world outside the game (who is oldest, what someone is wearing), which nothing here can answer, and four are left: Stroopwafel Cafe (is the top card of a library, a Food there, able to pay "{T}, Sacrifice this artifact", rules 107.5 and 701.21a, and may its chaos ability sacrifice one?), Team-Up! (a game several players win at once: `GameResult.winner` is one player in the state, the protocol, the server's records and the client; and whether "the player to their left" is the seat as the game began), Ultimate Team-Up (teamwork given to spells that don't print it, and a record of every creature tapped or sacrificed for a spell's costs or for the mana spent on it: `SpentMana.from` knows the permanent whose ability made the mana, not the creature tapped for Springleaf Drum) and Year-End Review (a commander named in the middle of a game, and what that means in one that isn't Commander).
