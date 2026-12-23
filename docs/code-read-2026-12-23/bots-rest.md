# bots-rest: `engine/src/bot/` without `eval-bot.ts` and `scenarios.ts`, `deck-bias.ts`, `deck-reading.ts`

Nothing was run on the engine. "Counted" means read from data files (`engine/.cache/pool-index.jsonl`,
`pool-vocab.json`, the Oracle snapshot, `spellbook-combos.json`). Paths without a folder are in `engine/src/bot/`.
`controller.ts`, `eval-bot.ts` and `target-polarity.ts` were being edited while I read: every line number is that of
`dea78bb3f`. Findings 1 to 5 and 7 to 9 change play, so each needs the gate and `bot:diff` beside the tests named.

## 1. A combo piece with two faces is matched by name three ways, and in a room most never match — POSSIBLE BUG

**Case.** Kefka, Court Mage and Psychosis Crawler, a decisive two-card combo. The table's name is "Kefka, Court Mage //
Kefka, Ruler of Ruin"; the card's `cardName` is the front alone. `deckCombos` wants *every* half of the name in the deck,
so the seat never learns of the combo: it doesn't play it, tutor for it or keep its pieces. An opponent with both on the
battlefield is no threat either. The other way round, "Multiverse Reforged" is given a combo with Harmonized Trio //
Brainstorm because it holds Brainstorm.

**Where.**
- all halves: `combo-lines.ts:162` (`deckCombos`)
- the whole name only: `combo-lines.ts:332-333` (`assembledThreats`), `:308` with `eval-bot.ts:3431` (`keepPieces`),
  `eval-bot.ts:10393` (the name a dig asks for)
- any half: `combo-lines.ts:196`, `:260`, `:348`, `:581`, `eval-bot.ts:733` (a second copy of `goesBy`),
  `scripts/gen-combos.mjs:63`

**Same and different.** All ask "is this card that piece". Split cards and Rooms pass everywhere, since their `cardName`
is the full name. Counted: 213 of the table's 238 two-faced names are known in play by the front only; they are in 8,113
of its 115,662 combos, 1,990 of them decisive. A room's bots always get the table (`server/src/room.ts:627`).

**Gain and risk.** One `isPiece(cardName, name)`: the full name, or its front half. More combos known means more turns that
run the combo search, on its own clock. `combo-lines.test.ts` has no two-faced piece; that is the test to add to.

**Size** S. Sure.

## 2. "Is it a board wipe" is read four ways, and what a cast does six — POSSIBLE BUG

**Case.** Four players, a wipe that takes 20 points off the second-best player and nothing off the leader. As Damnation that
counts +20, as Toxic Deluge +5 (worked out from `scoreOutcome`, our own losses aside). `aimedAt` marks a wipe so that the
board it hit counts in full, and it knows neither Toxic Deluge nor an overloaded Cyclonic Rift.

**Where.**
- the good reading (2026-12-20): `controller.ts:11292` `sweepsOf` for the kinds, `:5970` `wipeEffectsOf` for overload and
  modes
- older kinds: `interaction.ts:28` (`MASS`), `exiled-for-later.ts:82` (`ILL_TIMED`), `controller.ts:10900` (`SWEEPS`, for
  `sweepsOurs`); two scripts copy `MASS` (the scripts report has them)
- the plain text only, no overload and no other face: `interaction.ts:57-72`, `controller.ts:6100` (`ownWipeOnStack`),
  `:6120` (`payoffBeforeWipe`), `:6786` (`offerEffect`), `target-polarity.ts:2579` (`stackEffectOf`)
- all of it: `open-kill.ts:125-147` (`castDoes`)

**Same and different.** Counted: 100 instants and sorceries are wipes to `sweepsOf` and not to `interaction.ts` (Toxic
Deluge, Blasphemous Edict, Black Sun's Zenith, Mutilate), 34 the other way (Single Combat), so the union is wanted. Beside
them go the overloads (Cyclonic Rift, Vandalblast, Damn) and 23 wipes that are a half or a back face (Dusk // Dawn).
`stackEffectOf` reads an opponent's overloaded Rift as a bounce with no target, so `asksForAnswer` says it asks nothing of
us and Teferi's Protection is held back in our own main phase.

**Gain and risk.** One reader of a cast's text (offer, action or stack object) and one of the kinds. `bot-interaction`,
`bot-wipe-shapes` and `bot-card-readers` tests; `bot:judge --kind priority --about wipes`.

**Size** S for `interaction.ts` alone, M for all. Sure of the code; the effect on play isn't measured.

## 3. "Would this damage kill it" forgets indestructible in five places of thirteen — POSSIBLE BUG

**Cases.** (a) v1 keeps an indestructible 5/5 home from a player with an untapped 5/5, or a 1/1 with deathtouch. (b) It
sends a 6/6 into two untapped indestructible 3/3s, and its blockers pass up that free kill. (c) With our own Avacyn, Angel
of Hope out, Blasphemous Act is weighed as if it killed our team. v1's attacks and blocks are every look-ahead's, for both
sides.

**Where.**
- forgets: `controller.ts:10371-10381` (`wouldDieAttacking`, for the attacker and for the blockers it calls free),
  `:10780` (`gangLoss`), `:6226-6238` (`sweptAway`, damage only), `effect-worth.ts:467-470` (`sweepWorth`, damage only),
  `features.ts:2928-2930` (`deterringBlockers`)
- reads it: `controller.ts:10426-10442` (`damageProofHere`) and `:8960`, `divisions.ts:50`, `relevant-x.ts:145`,
  `combat-math.ts:472` and `:498`, `target-polarity.ts:2401` and `:2849`

**Same and different.** Each compares damage with `lethalDamageLeft`. Block declarations learned about indestructible on
2026-12-08 (`8cfa16b7c`, after a kept game); the attack and the gang arithmetic next to them didn't.

**Gain and risk.** One "damage it takes to kill it" beside `damageProof`, `Infinity` for either. Look-aheads change on
every board with an indestructible creature. `damage-proof`, `v1-blocks` and `heuristic-bot` tests.

**Size** S to M. Sure.

## 4. What mana a permanent makes, and how much a player has, is counted eight ways — POSSIBLE BUG

**Cases.** (a) Barkchannel Pathway played as Tidechannel makes {U}; `land-colors.ts` says {G}. Fell the Profane played as
its land is no source at all. (b) Two Swamps and Sol Ring, Go for the Throat at a creature with ward {2}: the ward can be
paid, `openForWard` says it can't, and that target goes last. (c) `blockersInHand` says Command Tower and Arcane Signet
make no colour.

**Where, and what each one misses.**
- `land-colors.ts:112-116` and `:307-309`: read `object.cardName`, the front face, where the rule is `rulesTextName`.
  Behind it are `commanderReady`, the counterspell reserve, the off-colour discount, fetches, scries and a Pact's bill
- `combat-math.ts:830` (`colorsMadeBy`): the right face, but no commander-identity or chosen colour
- `scry-pick.ts:45` (`landColors`): no fetch lands, and counts mana that only some spells may use
- `ward-price.ts:100` (`openForWard`): Sol Ring is 1, and its comment says "with what floats" but the pool isn't read;
  the same loop as `features.ts:610` (`openManaSources`)
- `combat-math.ts:635` (`manaToAttackWith`): Sol Ring is 1, though `payableAttackers` calls it the generous reading, so
  that a board behind Ghostly Prison is called safe only when it is
- `enough-x.ts:70` (`manaPayableNow`): the pool and Sol Ring right, Gaea's Cradle 1 though `live-mana.ts` can count it;
  reads `cardName`; its `manaMade` is a copy of `target-polarity.ts:2157`
- `dig-win.ts:106` (`manaLeft`), `find-card.ts:230`: one a permanent, by `cardName`

**Gain and risk.** `rulesTextName` in `land-colors.ts` is two lines and fixes (a). The amounts could all come from
`manaPayableNow`, tapped or not, with `liveMana` in it. `commander-readiness`, `bot-ward-aim`, `bot-enough-x`,
`scry-pick` and `bot-blockers-in-hand` tests.

**Size** S for (a), M for the rest. Sure.

## 5. A spell with a land on its back is a land to the mulligan and to nothing else that reads the hand — POSSIBLE BUG

**Case.** Three lands out, Sea Gate Restoration on top of the library. `scryAway` reads a seven-drop out of reach and
bottoms it, where a land would stay. In hand it is marked down to 0.55 for being out of reach, where a land is marked up as
the next land drop, so a discard takes it early.

**Where.** Any face: `mulligan.ts:120-127` and `:217`. The front only: `hand-worth.ts:273` and `:416`, `scry-pick.ts:86`,
`land-colors.ts:329` and `:583`, `features.ts:2686`, `find-card.ts:209`. Both in one function: `controller.ts:6629-6636`
(`cyclesNeededLand` takes any face for the card it is asked about and the front for the lands it counts).

**Same and different.** The mulligan says why: "it's a land drop whenever the hand needs one to be". Counted: 50 such cards
in the pool, 16 of them in EDHREC's first thousand; the bots' own Esika deck holds ten.

**Gain and risk.** One `landFaceOf(def)`. In `hand-worth.ts` the card is then worth the better of its two readings, so a
removal spell with a land behind it isn't thrown away as a surplus land. `bot-hand-worth`, `scry-pick` tests.

**Size** S to M. Sure of the code.

## 6. Three walks of the whole battlefield inside a loop over creatures or cards

**Where and how it grows.** N permanents, by the code; none of it timed.
- `legalDefenders` (`combat/eligibility.ts:287`) looks through all N for planeswalkers and battles and isn't kept.
  `whyCannotAttack` (`:430`) calls it for each creature and defender, and `attackersOffer` (`decisions/attackers.ts:81-84`)
  once for *every* permanent on the table: N² for each attack offered. The evaluation does it twice for each opposing
  creature (`features.ts:2915` and `:3269`), 1 + defenders times each. With N = 120, 20 such creatures and three
  defenders: about 19,000 reads an evaluation and 14,000 an attack offer.
- `damageProof` (`damage-proof.ts:101`) looks through every permanent's statics for one creature. `wouldDieAttacking`
  (`controller.ts:10378-10395`) asks it for each blocker, then up to four times for each *pair* of blockers (`gangLoss`),
  for each attacker and defender. Nearly every board has no such static.
- `handCardQuality` (`hand-worth.ts:475`) works out our mana sources again for each card; `wantedInHand`
  (`controller.ts:8735-8743`) asks it of every card a tutor offers, and `features.ts:2705` of the whole library.
  `handQualities` in the same file does it once.

**Gain and risk.** The first two are `computedCacheMemo` in the region already open, as the other board-wide combat
statics are (`eligibility.ts:54-217`); the third is working the sources out before the closure. Same answers, so
`bot:speed --against` can show every game the same move for move. No caller changes the list `legalDefenders` returns.

**Size** S each. Sure of the growth, not of the share of a turn.

## 7. The standing floor takes mana off at half the weight it is scored at — POSSIBLE BUG

**Case.** Urza's Incubator (three mana, spells cost {2} less) should come to a creature of its cost, 4.5 points past a bare
permanent. It comes to 5.5; Jet Medallion and Thought Vessel are half a point over.

**Where.** `features.ts:2153`, `PRICED = { draw: 4, value: 4, token: 2, mana: 0.5 }`, "the shipped weights of …
`nonlandMana`"; read at `:2216-2221`. The weight is `evaluate.ts:432`, `nonlandMana: 1`.

**Same and different.** The weight went from 0.5 to 1 on 2026-12-11 (`4528adb9d`) and the copy of it stayed. The other
three still agree. `STUCK_MANA_SHARE` (`features.ts:938`) was argued from 0.5 too: tapping Basalt Monolith now costs 1.5
points, not the 0.75 its comment calls less than any spell is worth.

**Gain and risk.** Cost reducers and rocks with a static or a trigger drop half a point for each mana. `features.ts` can't
import `evaluate.ts`, so one line in a test should hold the four numbers to `DEFAULT_WEIGHTS`.

**Size** S. Sure.

## 8. A new way to cast has to be added to two or three lists by hand, and some were missed — POSSIBLE BUG

**Castable from the graveyard**: `features.ts:658`, `scry-pick.ts:65`, `deck-plan.ts:67-73`.
- None has harmonize (11 cards, Nature's Rhythm first) or an aftermath half, so those cards are worth nothing in a
  graveyard where a flashback card is worth a point.
- `scry-pick.ts` lacks `mayPlaySelf`: a surveil keeps Gravecrawler on top where it would bin a flashback card.
- `deck-plan.ts` lacks abilities that work from the graveyard (unearth, embalm, encore, Reassembling Skeleton): counted,
  253 of the 332 cards with one don't count toward a graveyard deck.

**The choices a cast echoes**: `castExtras` in `candidates.ts:48-128` and another in `controller.ts:2042-2118`, seventeen
fields in both. v2's lacks `otherChooser`, so every candidate it builds of Fatal Lore, Misfortune, Library of Lat-Nam or
Evangelize is refused ("an opponent chooses … cast it naming one", `game.ts:25167`), and they are cast only when v1 picks
them. Four cards today; the next cast option will need both lists again.

**Gain and risk.** One of each, `castExtras` taking which sacrifice to name, as v1's does. `scry-pick`, `bot-deck-plan`,
`bot-features`, `bot-convoke` tests; and list which decks now read as graveyard decks.

**Size** S each. Sure.

## 9. The poison count is the damage count as it was before 17 December — POSSIBLE BUG

**Cases.** Blightsteel Colossus (11/11, trample, infect) at ten untapped 1/1s: all ten can block and one poison gets
through, but `poisonThrough` puts one in front, counts ten poison and calls the player dead. And Triumph of the Hordes over
creatures with deathtouch: each blocker holds back one damage, and it takes off the blocker's whole toughness, so a kill
isn't seen.

**Where.** `combat-math.ts:414-528` (`damageThrough`) and `:539-578` (`poisonThrough`).

**Same and different.** The same greedy blocks: order, menace, the choice of blocker, trample. `932dd636c` (2026-12-17)
gave `damageThrough` `holdsBack` (deathtouch) and the blockers left over joining a trampler; the twin has neither.

**Gain and risk.** One pass, given what an attacker's unblocked damage is worth. `isLethal`, the swing back and
`killsByAttack` read both. `bot-poison-math`, `bot-poison`, `eval-bot-combat` tests.

**Size** S to M. Sure.

## 10. Dead code

- `keepEvents` on `simulateAction` and `simulateRepeated` (`simulate.ts:260`, `:358`, `:369`), passed only by
  `dig-win.ts:185` and `:211`. Since `468042b38` (2026-12-13) `withoutLog` keeps the part of the log a resolution reads.
- The weights `opposingCommander` and `opposingTokenEngines`: 0 everywhere, every champion included. The commander half is
  in `docs/bot-methods.md`'s table of what was dropped; the token half is kept, by its comment, for a run of 150 games that
  would settle it (since 2026-11-16: yours to call). With them go `aim.ts:38-60`, `:78-82` and `:112-133`,
  `eval-bot.ts:5031-5053` (`reaimed`) and its call at `:4313`, `scenario-fit.ts:401-402`, two lines in each champion,
  `eval-bot-scenarios.test.ts:112-113` and `bot-opposing-weights.test.ts`. The life-gain half of `aim.ts` stays.
- The weight `lifeBrink`: 0 everywhere, "off … both worse" (`evaluate.ts:570-574`); `features.ts:143`, `:164`, `:189`,
  `:3481`.
- Two wrong words: `"flip"` in `uncertain.ts:23` is a flip card turning over (rule 710), not a coin, so seven cards'
  abilities (Nezumi Graverobber) are played out over five to ten deals for nothing; `"investigate"` in
  `relevant-x.ts:269` is no effect kind.

**Size** S. Sure; checked with `git grep` over engine, server, client, scripts and tests.

---

Read closely: `features`, `combat-math`, `interaction`, `asks-answer`, `open-kill`, `aim`, `relevant-x`, `hand-worth`,
`mulligan`, `exiled-for-later`, `deck-plan`, `combo-lines`, `combo-worth`, `candidates`, `simulate`, `turn-plan`,
`divisions`, `damage-proof` and the small readers; outside, `scry-pick`, `land-colors`, `ward-price`, `card-flow`,
`draw-toll` and the wipe, block and attack parts of `controller.ts`. Skimmed: `evaluate`, `block-order`, `find-card`, `dig`,
`dig-win`, `finishing`, `untap-plans`, `determinize`, `seat-memory`, `capture`, `deck-bias`, the first half of
`deck-reading`. Not read: `enter-together`, `scenario-fit`, `benchmarks`, the champions.
