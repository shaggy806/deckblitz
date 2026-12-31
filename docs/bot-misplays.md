# Bot misplays from live games

Misplays the user saw on the live site that couldn't be captured, each rebuilt as a scenario in
`engine/src/bot/scenarios.ts` (the `bot-misplay` skill). Newest first. An entry stays until its
scenario passes and moves to the gate; then mark it `fixed` with the commit, or delete it.

## 2026-12-28 — A Forest played before Avenger of Zendikar came back through Conduit of Worlds

Status: **fixed**. Kept game 36GX2-1 turn 44, Tasigur's seat (Teval), on the live build of that evening. The user: "tasigur missed the line where they played avenger of zendikar using conduit of worlds then played their land for turn to
get the buff, instead playing a forest first and missing out on a large number of +1/+1 counters". Twelve 0/1 Plants, where Avenger first makes eleven and the Forest puts a counter on each, and on the ten already out.

- **Why**: the land drop waits for the search where a landfall permanent can be cast, and only a cast from the hand was looked for. The morning's fix for Nissa and Windswept Heath (below) read the same: its siblings were never probed, as the
  `bot-misplay` skill says to.
- **Fix**: `bringsLandfall`: a spell or an ability aimed at a card that is one counts too (Conduit, Reanimate), where played out it does arrive, so not where the land is what pays for it. And a planned line moves whichever step brings one in
  ahead of its first land, read off the boards it was played on. The turn ends at 123 and not 74, dave on 3 life and not 13.
- **Scenario**: "brings Avenger of Zendikar back through Conduit of Worlds before its land drop". Left: one a search finds (Natural Order), which isn't known until it is made.
- **Measured**: none of the 305 kept turns with a landfall permanent to bring in comes out otherwise. Rare, and worth fifty points of score where it comes.

## 2026-12-28 — CHU9L: the bot in the user's seat, a whole game turn by turn

Status: **23, 24 and 27 fixed the same evening, and what gave our own board to a wipe on turn 32; 25 tried again and left; 26 open**. The user: "there were a lot of misplays this game from the bot in my seat ... a lot of missed lethals in the endgame"; "analyze the whole game in detail". Nick Fury, Agent of S.H.I.E.L.D.
(alice) against Felothar (bob), Atarka and Eshki (dave), four bots on `861bac25c`, before that day's fixes; won on turn 40 (`npm run game:replay -- games/2026-12-29/CHU9L-1-865715901.json.gz`). Each of its 13 turns was played again on
`e99cb9534`, on the live clock and with every limit lifted (no clock, 6,000 simulations a plan, ten plays deep, twelve lines wide), and searched for kills against every way to block. **Turns 2 to 22 come out move for move the same with
no limits**, and two early plays that looked wrong aren't: Mjolnir spent on Eshki (keeping it 0.7 ± 1.5 over three rounds, 32 deals) and Captain America traded for a wall on turn 19 (level, 8 deals). Two wins were missed:

- **Turn 32, the whole game.** Chaos Warp's Thor trigger put 3 damage on a 2/10, and Relic of Legends and Training Grounds were cast after Blasphemous Act had killed Thor. Aimed at bob and cast before it, the same cards kill both
  opponents that turn (played out in the engine). Short of that, Relic and Origin of the Avengers finish dave at 5 life with all five of our creatures alive; the wipe took them. **Fixed, all but the double kill**: the bots could not read "damage
  equal to that spell's mana value" (nor a source's own power or counters: 93 cards of the pool), so Thor was aimed blind, and every look-ahead sent each trigger at a creature, so two cheap spells were never seen to finish a player.
  `knownAmount` reads the amounts, and `castToFinish` adds up what the hand takes from a player. From the start of the turn the bot now kills dave and keeps its board: level a round on, 14 of 14 deals won by the third and none lost, against 13 and one.
- **Turn 38, from 54 life.** Black Panther, Miles Morales, King T'Challa, Nick Fury and Captain Marvel, all the counters on Captain America, everyone attacks: dead whatever is blocked in 40 of 40 deals, on cards in hand and the
  command zone. The bot held Miles and T'Challa, kept Black Widow home and left bob at 16. No limit lifted finds it.

The faults:

- **23. Fixed: an attack that beat only the blocks it imagined left attackers home** (turns 36 and 38). The climb scores against v1's blocks; four attackers already read as a win, so Black Widow added nothing. Against the real blocks it was
  no win, and what was tried against those was the attack with somebody taken out, never with somebody more: 285 with her, 269 without. Over 1,406 kept turns 103 attacks left an able creature home, and in 12 sending more scored 2 to 58 points
  better. Those left home are tried now, all at once and each alone, and join for a card's worth or not at all (`WORTH_JOINING`: at any gain a fifth attacker at WAMFR turn 48 cost 51 ± 7 points of win chance). It sends the Hulk on turn 36 and
  Black Widow on 38. **All the evening's fixes together change ten of the 1,406 turns**, two won a turn sooner; played on from both ends they are level, -0.7 ± 3.6 points of win chance each over 159 playouts, nearly all of it one turn (2N8R6-1 turn 32: a fair trade, and then the mana went on a wider board and not on Lion Sash, the next turn's kill).
- **24. A commander's return was feared with the answer in hand.** Fixed (`bot/held-answer.ts`), and **not what was wrong on turn 36**, as this entry first said: one source was open there, too little for Mystical Dispute. Where the mana is open
  the swing back is read without the commander. It changes none of the 1,406 turns.
- **25. The turn plan is five plays deep and three lines wide**, whatever the clock. Deeper and wider was tried again over 703 kept turns and left: 0.3 ± 1.0 points of win chance, for 28% more thinking (`docs/bot-methods.md`, "Tried"). Turn 38 takes seven before the attack; on turn 34 Daredevil, who has haste, was cast after combat with Quinjet uncrewed and bob at 7 (cast first 6.7 ± 2.1
  better).
- **26. An attack decided out of time** (turn 29). With time: Mjolnir and Arcane Signet before combat, Thor's triggers kill Eshki, and bob goes to 11 instead of 19: 15.4 ± 8.2 better after a round over 11 deals, 8 won against 4.
- **27. Fixed: the automatic payment spent two lands to save a point of life** (turn 32; players' payments too): Chaos Warp's {2}{R} tapped four lands into Baxter Building and lost a mana, with Shivan Reef untapped.

## 2026-12-28 — The older games' turns, down to the slight misplays

Status: **six behaviours fixed the same day (13, 15, 16, 17, 19, 21), Feldon (14) tried and taken out, three left (18, 20, 22)**; and the equip where attacking wins, in the entry below. The user: "run this deeper exam workflow
on the older games where we only checked clear bot misplays", then "fix all the worth fixing ones, including Feldon".
The 1,105 turns people took in 195 games of 2026-11-22 to 12-21, played by that day's bot at the live clock: 668 differ in their moves. Blind judges found the bot's better in 358 (51 of them serious), the
person's in 227 (132 slight, 76 clear, 19 serious) and 83 even. All that favoured the person, and the turns the bot's own score did, were played on both ways over 8 shared deals, two of the player's rounds:
of 235 the person's was really better in 55, really worse in 28, and level in the rest; 1.2 ± 0.7 points of win chance over them all. The numbers below are the person's turn less the bot's.

- **13. Fixed: a wipe and the combat around it were planned apart.** With one held for after combat, removal still goes on creatures it will kill and creatures it will kill stay home (CD82Z-2 turn 37, 45.7 ± 11.8;
  E8TXS-1 turn 26, 23 ± 17; BWGSE-1 turn 25, 5.8 ± 3.1). And one cast through another card isn't seen as a wipe: Feldon copied Impulsivity to cast Sunfall before Etali had attacked (ZHEK9-1 turn 27, 10.4 ± 5.5).
  Until it is cast every score counts it now (`heldWipe`), and an ability that sweeps is held as well (Elspeth, Sun's Champion took our own Dreadmaw first). The first three are 52, 2 and 45 points better than they were. Left: a
  wipe another card casts, as Impulsivity's (`BACKLOG.md`).
- **14. Tried and taken out: Feldon of the Third Path's graveyard is left empty**: the fat creature he would copy isn't discarded, or a worse one is copied (TB95X-1 turn 14, 4.5 ± 1.2; NHUCG-1 turn 24, 7.8 ± 3.3; 2M6ZR-1 turn 17,
  5.3 ± 2.9; AES6Q-1 turn 21, 12.8 ± 5.8; nothing in it at ZHEK9-1 turn 20 and 7EBWH-1 turn 16). Counting his best card in the evaluation changed 11 of his 91 turns for -1.1 ± 1.0; without it, discards that pick the
  card and a plan from the discard to the copy changed none (`docs/bot-methods.md`, "Tried"). TB95X-1's gain was a lucky draw.
- **15. Fixed: the blocks a look-ahead makes didn't know first or double strike** (`blockersFor` in `controller.ts`). Our own stand-in blocked Tonberry (first strike and deathtouch on its own turn) with whatever was just
  cast, so casting anything read as losing it: three lands open, two creatures in hand, and it passed (R5UWA-14 turn 5, 3.5 ± 0.6). The same in reverse sent Heroic Intervention out for an attack twice (R5UWA-16
  turns 9 and 11, 4.2 ± 1.1 and 12.5 ± 2.0) and showed a win that wasn't there (2A3WT-1 turn 24). 15 of 1,406 turns change by it, over 24 deals six clearly better and two clearly worse, -1.0 ± 3.6 over them all: right, and worth little by itself. One of
  the two (ZN2K6-5 turn 16) had been right by accident: the false loss hid that an extra combat every turn counted for nothing (counted since the same evening, `bot/attack-again.ts`: that turn went from 31 worse to 18 better). The other was dead on the board both ways (2N8R6-1 turn 29).
- **16. Fixed: two wins missed.** The Wind Crystal opened a win and the mana for Propaganda then went on Adelbert Steiner (745Q7-1 turn 24): with a cast payoff out the rollouts cast the hand before they attack, so passing
  no longer looked like winning (`straightToCombat`, which found a third, GKZ5Q-1 turn 22). Invigorate wasn't cast before the land that doubles Tifa Lockhart (H6UYP-1 turn 9; `pumpBeforeTheLand`, only for a kill).
- **17. Fixed: mana paid by hand went to the first card it made castable** (`handManaLine`): Jeweled Amulet's paid for Chaos Warp on a Fellwar Stone, with the commander there to cast (PGPXN-1 turn 7, 11.7 ± 4.5). It goes to
  the spell whose turn is worth the most now (`pickByHand`).
- **18. What a card discards isn't picked for what reads it** (Ill-Timed Explosion; 18 cards; noted and left 2026-12-21): E8TXS-1 turn 26, and of the newer games MXAKN-1 turn 22 (11 ± 6) and VDC63-1 turn 16.
- **19. Fixed: a weak one-drop on turn one before the land that enters tapped** (7B4CR-1 turn 3, 2.3 ± 0.2; K2C24-1 turn 2, 1.7 ± 0.5): `tappedLandsFirst`, and two more turns like them gain 2.5 ± 0.6 and 1.3 ± 0.3.
- **20. A creature type that does nothing**: Arcane Adaptation, Leyline of Transformation and Xenograft name the commonest type, not one a payoff counts, and Cavern of Souls named Elemental in a Sliver deck
  (six turns; 3.9 ± 1.1 and 1.6 ± 0.5 at best, nothing in the others). 11 cards.
- **21. Fixed: being dead scored better than living beside a 10,000-power attacker**: dave at 17 life let Jumbo Cactuar through with a chump to hand (NWKWH-1 turn 27). `threat` came to 11,797, and `DEAD` is 10,000 (`living`
  in `bot/evaluate.ts`). Rare: in the kept games the bots chumped all seven they could.
- **22. One card or one board each**: Sin, Unending Cataclysm's counters aren't in the look-ahead (R5UWA-12 turn 17, 8.6 ± 2.3); an opponent's Burgeoning trigger blinds the choice of a land (MFUCG-1 turn 10, 2.5 ± 0.9).

**All 1,406 turns on the bot before and after: 38 change**, 22 scoring better and 11 lower, three of them wins it had missed. Played on from both ends over eight shared deals the changed turns are 3.9 ± 3.2 points of win chance
better each, with 69 of 299 lines won by then against 63 and 18 lost against 22.

**Looked bad, and isn't.** Turning a kill down to hit the leader: of four turns two were better with the kill and one worse, against 13.6 ± 4.0 for the rule over December's 64. An attack into blockers that gang up:
12, 40, 2, -4 and -38. Staying home for fear of the swing back. A new basic left unused beside a land that enters tapped (the item of that name in the entry below): people do it more often than the bot, 36 times in
1,203 land drops against 27. An equip with no attack after it: 9 people, 6 bots. On the same 1,343 boards the bot wastes less mana than people, casts more, removes more and kills more players.

**A truer picture that didn't play better.** At 432 of the bot's attacks the blocks it had imagined were set beside those the real defender made: 101 differ, and in 58 the imagined ones flatter the attack by three points or more,
mostly because v1's blocks chump only a lethal hit. Letting them chump whenever the hit costs more than the creature cut that by more than half (31 to 13 of 217), and gave S9HYT-1 turn 22 the person's play, 40 points
better. But it changed 53 of 1,105 turns, some much for the worse, for -0.3 ± 1.8 a turn. Not built (`docs/bot-methods.md`, "Tried").

## 2026-12-28 — People's turns of 2026-12-22 to 28, down to the slight misplays

Status: **seven behaviours fixed, five left** (below). The user: "Look at every even slight misplay, then list which behaviors are actually bad, then I'll approve fixes". 301 turns people took
in 45 games, played by the bot at the live clock: 208 differ, six blind judges (the person's better in 78, 39 of them slight; the bot's in 111; 19 even). Each of the 78, and each turn that
differed only in a land or an order, was asked again with four times the clock and played on both ways over up to 12 shared deals: 14 bad, 7 small, 9 one of a kind, 3 known, 45 no fault at all.

- **Fixed: an attack with Norin the Wary counted as losing him** (BK9AY-1 turn 12, QVD6L-1 turn 12, P966V-1 turns 9 and 13, 296KR-1 turn 20): any attack exiles him until the end step, and an
  attack is scored as its combat ends. `back-at-end-step.ts` plays the turn to its end with and without what comes back. And a spell cast first sent him away before he could attack for
  Guild Artisan's Treasures: the plan now goes on from an attack that makes mana (`attack-mana.ts`), and keeps the mana of all it cast after it, not the first spell's alone (`heldPlay.then`).
- **Fixed: "becomes 8/8" aimed at an 8/8** (HZGLH-2 turn 15, a win missed). `growth-aim.ts`: to a creature nobody can block, scored against the blocks they would really make.
- **Fixed: the card that makes creatures cast before the payoff for them** (P966V-1 turn 29, a win missed). On a crowded board the single moves took all the time. The payoffs for the best move so far
  are now tried once half the time is gone, and where the mana doesn't reach both, the same card another way (Call the Coppercoats at two players, not three).
- **Fixed: a library drawn empty** (6EWMJ-1 turn 33; in the game itself, DF6RY-1 turns 55 and 57): Starwinder's "you may draw that many cards" was read as one card, and a hand cast under The Endstone
  to the last card of the library. `WorthContext.triggerValue`, `LIBRARY_KEPT_CASTING`.
- **Fixed: free damage left at home** (GKZ5Q-1 turn 12, HZGLH-2 turns 9 and 13): a point of damage in a duel scores what a creature that could hold off an attack does, however few there are to
  hold off. A tie goes to the attack where those left at home are one more than the opponent could attack with (`coversEveryAttacker`). With none to spare it isn't free: on GKZ5Q-1 turn 8 the point cost
  1.0 ± 0.5 of win chance, Zur the Enchanter arriving with haste past the flier that had dealt it, so that turn stays as it was.
- **Fixed: its own creature sold for a land** (MXAKN-1 turn 6, Erode; DF6RY-1 turn 14, Path to Exile): `own-for-a-land.ts`. Not one that is lost to it anyway.
- **Fixed: an equip made after the search said no** (H3FH7-1 turn 15): `isEquipDue` plays one where the search would pass, and tapped the two creatures about to attack. Not two points below passing, nor
  ahead of a plan that casts after combat; nor, found in the older games the same day, where attacking now wins the game (745Q7-1 turn 26: {7} went on Ultima Weapon, and none was left for
  Propaganda's two).
- **Fixed on the way: a plan made as the clock ran out was followed to its end.** Its next step is searched again now, with the rest of the plan to beat (`turnPlan.hurried`). MXAKN-1 turn 30 wins
  the game by it, and DGXWV-1 turn 29 and P966V-1 turn 25, which nobody had flagged, score 18 and 24 better.
- **Left** (`BACKLOG.md`, `docs/bot-gaps.md`): an attack picked as its combat ends, not as the turn does (6 of 139 attacks besides Norin's); one imagined unseen card believed; a basic
  played and nothing cast while a tapped land waits (19 of 2,546 bot turns); card values that misread an "if" or a cost reducer; an instant kept for later that blocks a cast its lands didn't need to.

**All 301 turns on the bot before and after: 29 change**, 16 scoring better and four lower, two of those a flash creature and a Path to Exile kept for the others' turns. Played on from both ends
over the same eight deals, two of the player's rounds, the changed turns are **4.3 ± 1.2 points of win chance better each**; 50 of the 207 lines are won by then against 40. Work a turn is up 11%.

**Most slight calls came to nothing.** Of the 39 turns judged a little better the person's way four were a fault at all, the same free point of damage each time. The judges were wrong outright on two
clear ones (a double striker's trade, a loss to a card nobody could see).

## 2026-12-28 — A fetch land played before the Nissa it would have triggered twice

Status: **fixed**. Kept game YUBYH-1 turn 15 (the user: "the bot decided to play a land before a nissa at one point, why?"). Korvold's seat, four lands
untapped, played Windswept Heath, cast Nissa, Resurgent Animist and cracked the Heath: one landfall, where Nissa first makes two and the second finds an Elf or Elemental card.

- **Why**: the land did wait for the search, and Nissa was scored first (`isLandfallPermanent`). The planner's 48 simulations then ran out with Heath, Nissa, Exploration Broodship
  three moves long at -39.08 and the best line with Nissa first only two, at -42.03. Given 78 it finds Nissa first at -34.19; the best tried by hand is -31.34.
- **Fix**: `planLines` moves a landfall permanent the chosen line casts to just before the line's first land drop or fetch and plays the line again, kept if it scores
  no worse, as it does a cast payoff. The two orders of that line tie at -39.08. One replay, and only where a line lays a land and then casts such a permanent.
- **Scenario**: "casts Nissa, Resurgent Animist before the fetch land it will crack", which depends on the hand's order (another reaches the line in time).
- **Measured**: at the 208 turns of the kept games that replay on this build with a landfall permanent castable and a land to play, 8 change, each the same
  turn with the permanent first: Tifa Lockhart four times, Hedron Crab three, Nissa here.

## 2026-12-24, evening — Eight fresh games: one small fault fixed, three losses that were no pattern

Status: **closed**. A hunt the user asked for: five tables of EDHREC's average decks the day's first hunt hadn't used and `random:601` to `random:612`, at
`ab41c7d81`; four readers, 32 claims, the strongest played both ways over 12 deals. Three were large on their own boards, and **none held up when the same
choice was asked of every saved position like it**. Logs, boards, claims and judges in `.scratch/hunt3`, `lead`, `lead2`, `low2` and `bl` on the main PC.

- **Fixed: a bounce land laid before the spell** (b04 turn 12: Rakdos Carnarium took back an untapped Swamp, and Mayhem Devil stayed in hand). 26 of the 30 in 617 kept games were
  laid before any land was tapped. `bounceLandWaits`: it waits for the search, as a landfall permanent has the land wait. 15 of the 30 change, 1.1 ± 0.9 over 8 deals.
- **A certain kill let go for the leader** (q03 turn 39: 1 win of 12 against 12 with the kill). `atTheLeader` is right all the same: at the 55 saved positions where it turned a kill down,
  played to the end, the kill was **15.6 ± 4.4 worse** (18.5 ± 5.4 at the 40 where nobody died instead). Nor where its attack is feeble, with half the kill's creatures or fewer:
  7 ± 7 over 3 deals was -1.4 ± 8.8 over 12 new ones.
- **The player on 4 life left alone for one on 55** (b03 turn 31: 47 ± 13). The same attack sent at an opponent on 12 or less who lives only by chump blocks: -0.5 ± 4.9 at the 11 there are.
- **A haste creature that opens a kill isn't seen to** (q03 turn 39: 23 ± 6). `killOpened` finds it, then drops it because v1's attack in the line goes at another player who was already
  dying. 3 boards of 1,279 turns.
- **Also measured, and no fault:** a commander lost to a block at a healthy life total (today's bot makes 49 of the 55 in the kept games again; not blocking 0.4 ± 1.4). Swords to Plowshares on its
  own creature (b03 turn 13): the look-ahead's attack loses Yoshimaru with both creatures there, so exiling one looked better; never in 617 kept games. Creatures held till after combat beside
  Surrak and Goreclaw: 0.3 ± 3.3 over 36 deals. No gain at b05 turns 30 and 33, b02 turn 19, q02 turn 51, b04 turn 18, q01 turn 28.

## 2026-12-24 — Twenty-five games read whole, and what held up fixed

Status: **the big ones fixed; what is left is below**. The user: "Yes" to a hunt for misplays, then to going on with it. Four seats of
the day's bot on the work clock, at `35e2478c4`: sixteen games of EDHREC's average decks, five of decks people brought to kept
games, four of `random:397` to `random:412`, each with its board at every turn (`logs`, `boards`, `tables.json` under
`.scratch/hunt2` on the main PC). Six agents read them for what a strong player would clearly have done otherwise, 120 claims
(`claims/`), and six more tried to refute each on its board, playing both lines on over the same 12 deals or more (`verdicts/`).
Gains are points of win chance at the turn that showed the fault.

**Fixed**

| Seen | Why | Now |
|---|---|---|
| Gray Merchant of Asphodel cast before three free Zombies, a drain of 4 for 9 (a11 turn 30): 46 ± 10 | The planner ranks first moves by the turn passed after them, so the drain that is there now led | `countedLast`: a card that counts the board goes behind what raises the count, tried before the planner's lines take the time |
| Atraxa's triggers took the last seven cards of a library, twenty in hand (a15 turn 50): 48 ± 13 | `chooseFromZone` took all it may, in every look-ahead too, so every answer tied | An optional pick leaves eight (`LIBRARY_KEPT_PICKING`) |
| The best attacker kept home behind Sword of Hearth and Home (p04 turn 27): 32 ± 9 | Its "exile, then put it back" read as an exile, and was turned down | Read as a flicker |
| Kills that attack triggers make (p05 turn 40: 18 ± 7; p02 turn 24) | The arithmetic read the board before the attack | `attackedBoards`, `killsAtBlocks`. 16 of 1,848 saved attacks change; 16.7 ± 8.0 at the 14 whose old answer was legal. p02 also wants doubled damage, not counted |
| Fourteen payments of 2 life to Erebos, to 0 (p04 turn 28): 12 ± 4 | v1 paid each later one, so v2 found "no" as deadly as "yes" | v1 keeps five life (`LIFE_KEPT_PAYING`) |
| Wakening Sun's Avatar before combat, over our own lethal flier (r04 turn 34): 7 ± 2 | The rule read a spell's effect, not what a permanent does as it enters | `entersWith` |
| The kill on the weaker of two opponents let go (a01 turn 15, a04 turn 43) | `atTheLeader` looked again with the leader alone to attack | `finishedBeside`: 12 of 1,405 attacks, 4.5 ± 3.0 over 16 deals. a05 turn 35 has one attacker, and the choice is the rule's |
| Heliod's counters on Ghostly Prison, Forgotten Ancient's on an opponent's flier (a07 turn 27, p03 turn 33) | Ranked by worth, not by what a counter does there | `withoutIdleCounters`; ours only |
| Maze of Ith kept as one of two lands (p01) | Any land face counted | `landMakesMana` |
| Sakura-Tribe Elder cashed in during a combat it had no part in (a05 turn 25): 12 ± 5 | `holdsCreatureFetch` let go in any combat | Only when it blocks |
| A turn ended on 1 life with Black Market Connections out (a07 turn 30): 21 ± 9 | `lifeOwedAtUpkeep` read upkeep triggers alone | The first main phase's too, a modal at its cheapest. The seat knows it is lost now; on that board it still doesn't find Elas il-Kor before the creatures that would save it |
| Mana spent in the upkeep on saving one creature, with the winning spell in hand (a06 turn 28): 73 ± 9 | No rollout shows our main phase, so the spell it cost was in none | `keepsTheTurn`: an answer is weighed by the best turn it leaves, where a card in hand is castable only without it. 22 of about 7,200 saved windows, 3.5 ± 1.7 over 8 deals |
| Attackers tapped for mana with a kill on the board (a03 turn 24, Jodah): 33 ± 13 over 24 deals | With the turn's clock spent, v1's casts go out unscored, and nothing asked what the payment taps | `paysWithTheKill` in `unscoredCast`: the attack goes first. 17 ± 17 over 12 deals there, dead in none against 6. A player tapped a kill away 16 times in 617 kept games; with time to search today's bot mostly casts and kills all the same, so searched casts aren't asked. Still open: the payer taps attackers before creatures that can't attack |

**Held up, not fixed** (`BACKLOG.md`)
- **A repeatable mill isn't read as a clock** (a13 turn 29: 73 ± 13, the bot dead in 12 of 12). Folio of Fancies took a hand's size, 27 cards,
  a turn from a library of 13 with Despark and Void Rend in hand. `losesToNextDraw` waits for an empty library, the rollouts end before
  that player's turn, and neither removal was scored at the pieces. Tried 2026-12-24 and
  taken out: the mill read as a loss and the removal aimed at Folio still lost 12 of 12, since Forced Fruition draws seven for each spell cast.
  The line that wins takes Fruition first (Despark), then Folio (Void Rend). One game of 2,648 saved boards has such a mill.
- **Three combats from Moraug and an attack in none** (a14 turn 31: 37 ± 15). The first two untap the team, which the swing back doesn't see;
  taking the score on to the next combat's beginning was tried, and the attack still scored below none, since what the later combats
  add isn't in it. None in 586 kept games.
- Treasures spent after tapping the creatures that would block (a11 turn 33: 9.5 ± 3.4; `mana-payment.ts`, `priceOf`).
- Battle Hymn cast into its own Ruric Thar (r02 turn 39: 8.8 ± 3.6): v1's cast choice doesn't charge "whenever a player casts".
- Two big creatures sacrificed for a point of damage each (r03 turn 36: 7.3 ± 3.0): the pass's rollout has v1 attack badly with them.
- No mana kept for Nevinyrral's Disk (p05 turn 38: about 13 ± 7): `answersTheirAttack` prices kept mana for instants alone.
- Snap held where Azula's or the like's own trigger pays this turn (a15 turn 17: 5.5 ± 1.7; `waitsForItsMoment`).
- Curiosity, tutored for Niv-Mizzet, Parun, put on Goblin Electromancer (a05 turn 19: 16 ± 10): `comboWorth` counts an Aura piece in place on any creature.
- Reshape for a Citadel at X = 6 (a08 turn 26): out of time, `mostUsefulTo` ranks any land first under seven.
- Hullbreaker Horror with two rocks isn't among the known combos (a08 turn 14): `gen-combos.mjs` drops Spellbook's template combos.
- A leader's kill two points short (a04 turn 41).
A lead that didn't show here: `passMemoKey` leaves out that blocks are declared, and a checker saw a pump missed for it; two boards built for
it cast the pump all the same.

**Tried and not borne out**: Elspeth's -3 held (a03 turn 23: 22 ± 17 worse), Craterhoof held (a13 turn 26: 31 ± 14 worse), staying home at 8
life (p05 turn 51: 49 ± 15 worse), An Offer You Can't Refuse at Contagion Engine (a09 turn 22: 4 ± 1 worse), Toxic Deluge (p04 turn 34),
Treasures into Mr. House (a09 turn 33). Three lands kept of a five-card hand, where the bots keep two in 46 of 91: 0.8 ± 0.6.
The 44 cards Jodah's seat threw away (a03 turn 24: 42 ± 15 worse the reader's way), Nezahal (a04 turn 37), Universal Surveillance (a04 turn 36).
Nearest misses: Mystical Tutor with Yuriko (a16 turn 23: 16 ± 10 over 24 deals), Obyra kept for an opponent's turn (a02 turn 23: 5 ± 4).

In all 27 of the 120 held up. `line.mjs`'s JSON `--then` moves weren't tested for legality until the end of the day: a verdict that rests on
one may be wrong.

## 2026-12-23 — Four games of average decks read by eye, and 15 pods of random ones

Status: **two faults fixed, one recorded**. The user: "Test the idea, then hunt for more misplays". The random hunt
(`random:337` to `random:396`, 15 pods, 47 minutes) flagged nine turns, all of them noise on reading. The faults came out
of four games of EDHREC's average decks (the last four of `decks:average -- --pods 27`, seed 5, `--budget work`), a seat
at a time.

| Seen | Why | Now |
|---|---|---|
| The Wandering Minstrel's seat held Scapeshift from turn 22 to the end with Rampaging Baloths out and six lands: six 4/4s, and six cards once Aesi was there | "Sacrifice any number of lands" keeps seven (`LANDS_KEPT`), so each look-ahead gave up none and saw nothing. The probe for it had nine Forests | **Fixed** (`landsFetchedBack`): lands the spell fetches back aren't given up. The same turns now play the Minstrel, whose lands enter untapped, then Scapeshift |
| The same seat paid eight mana for "+X/+X" on turns 38 and 41, then attacked with nothing | The look-ahead attacks as v1, with everything: it read as Thrasios's player dead, 85 points. The attack step saw 33 power coming back at 25 life | **Fixed** (`pumpsForNoAttack`): the attack step is asked before such a play is made |
| Sephiroth's seat kept Jadar's decayed Zombie home beside Bastion of Remembrance | It counts as a whole creature, and an attack is scored once it is gone | Recorded, `docs/bot-gaps.md`: rare |

Looked at and right: Braids, Arisen Nightmare's sacrifice turned down twice (probed on five boards, it is taken where it
should be), and a free Craterhoof Behemoth with no attack after it (kept game 2N8R6-1 turn 33: Path to Exile answered it,
and 19 trample damage into eight blockers left a lethal swing back).

## 2026-12-22 — Could the bots have stopped the user? (2MH9R-1, Hearthhull against three bots)

Status: **fixed** (`bot/finishing.ts`; `bot-finishing.test.ts`). The user won on turn 24, their sixth: Nissa, Resurgent
Animist and Traveling Chocobo, the Scapeshift they drew that turn, then Hearthhull, the Worldseed and Will of the
Sultai, all three bots dead at once. Read with every hand open (`game:replay`).

- **The one chance was the turn before, and it was a kill.** Ramos's seat cast The Ur-Dragon beside Terror of the Peaks
  and Roaming Throne: 10 and 10 as it entered, 6 and 6 for the Utvara Hellkite its attack put in, 3 and 3 for Rivaz of
  the Claw. 38 damage and Terror's own 5 in the air, with the user on 29 and nothing that blocks a flier, and pbToast's
  seat on 23. All six triggers went at creatures.
- **Why.** Each trigger is aimed for itself, and one trigger's damage does more to a creature it kills than to a player it
  doesn't. v1 plans the triggers already waiting together, not the ones the attack will bring; and the kill looked for
  first (`killOpened`) asks only where our attackers have the power for six tenths of a life, 9 against 23 here.
- **The fix.** On our own turn, a trigger that could go at a player is also tried as the start of their death: the rest
  of the turn played out with every such trigger and the attack at them, against the blocks they would make and on a
  second deal of our library. It is worth the board it ends on, and once begun it is asked again at each question on
  the way. The seat now kills a player that turn: pbToast's, which it scores 43.6, where killing the user came to 19.8
  and its own six creatures to 20.8. It couldn't see the hand that won the next turn, so the user would still have won.
- **Not a chance after all: Nissa.** Rivaz's 3 would have killed her. With six counters on Quest for the Necropolis she
  comes back for {B}, and Scapeshift is still castable off the same lands (checked on the engine).
- **Nothing in hand to stop it.** The turn itself met no untapped mana and no answer but Edgar Markov's Teferi's
  Protection, drawn on turn 22 and never affordable beside what that turn cast.

## 2026-12-22 — Sixteen fresh games of complex decks, read by eye

Status: **most fixed**; what is left is in `docs/bot-gaps.md`, "What the games read by eye left". Sixteen games of four
v2 seats on EDHREC's average decks, on the work clock, every turn of every seat read by one reader with the scores
beside the moves: eight on seed 1, four on seed 2 with the first round's fixes in, four on seed 3 with the second's. No
screen and no judge with the same evaluation flags these: they are what the bot never listed, never had time for, or
prices wrongly in both lines. Letters are the pods (`COMPLETED.md` has each fix, the gate and `bot:probe --
read-by-eye` its board). 56 leads; two more came from judging the result on other decks, and they are the largest.

- **Fixed: the attack tax** (from a judged game: Hakbal of the Surging Soul, 23 power of unblockable Merfolk against 23
  life behind Ghostly Prison, every land spent before combat). v1's attack, and so every look-ahead, paid for its oldest
  creatures; v2's kill counted attackers it couldn't pay for. In the kept games 454 of 6,406 attacks met such a tax.
- **Fixed: the kill never looked at.** On a crowded board the search scores a few moves of a dozen, and the play that
  opened the kill wasn't among them (745Q7-1 turn 28: ten cards cast, Rogue's Passage on a 50/48 not tried). It is
  looked for first now. The 72 kept turns with the power for a player behind a tax: 23 kills before the two, 29 after.
- **Fixed: Command Tower laid last of every tie**, in every deck: v1's land pick read "your commander's colours" as the
  name of a colour, so it made none a hand wanted (N turn 14: Otawara, Soaring City went down ahead of it).
- **Fixed: mana spent before the main phase**: on one mode of a modal ability (Breya, Etherium Shaper sacrificed four of
  six lands in her upkeep, B turn 27), over anything of an opponent's on the stack (Urza, Lord High Artificer's {5}, A
  turns 16 and 20), over our own spell (H turn 17), on a cycling another card grants (N turn 18).
- **Fixed: cards cast at the wrong time**: Yuriko, the Tiger's Shadow for three beside an unblocked attacker (A); an
  overloaded Cyclonic Rift in our own main phase or the first upkeep after it (J turn 23, L turns 21 and 40); a creature
  with flash in the main phase it was drawn in (F turn 21, H turn 32); Beast Within at the first opponent with anything
  to hit, Sheoldred, the Apocalypse two turns on (L turn 27); a kill held through the attack that would have copied it
  (Fire Lord Azula, J turn 19); Pongify held past the one turn it was ours to cast (C turn 38).
- **Fixed: what a trigger or a payment is worth**: Hullbreaker Horror's free bounce declined (H turn 36) and its
  protection missed (F turn 23, 128 points); Hashaton, Scarab's Fist's copy of Elesh Norn priced at nothing (N turn 18);
  fourteen mana into Well of Lost Dreams for eleven discards, turn after turn (L turns 36 and 38); an optional draw
  taken to death under Sheoldred (G turn 26); wards read as free.
- **Fixed: what a hand keeps**: Sol Ring scried away (E turn 14) and discarded uncast (J turn 25), Demonic Tutor
  discarded (J turn 28), a card discarded to hold another's mana (L turn 15, from the first version of the flash rule).
- **Fixed: a counterspell held against the turn**: by colour and by the X it is worth holding for (E turns 4 and 8, G
  turn 4), and the second one held at half the first (M turn 13: Aesi, Tyrant of Gyre Strait a turn late).
- **Read, and not worth building:** an attack into a Vehicle its player could crew (C turns 30 and 31: 5 of the 6,178
  attacks in the kept games met one). **Tried, and no better:** under a cast payoff, planned lines weighed as the one
  move is (O turns 9 to 23, six to eleven points a time by the bot's own score; `linesPlayedOn`).
- **Well played, for the record:** Yuriko's ninjutsu win (I); Isshin with Mishra (E); Atraxa's win (G); Nekusar's wheels
  (J); Oloro's three-card win (L); Rise of the Dark Realms (M); Silas Renn's Mana Drain into two artifacts (O).

## 2026-12-22 — People's turns from every kept game, played by today's bot

Status: **fourteen causes fixed**; the rest read and left. All 799 turns people took in the kept games, played again: 151
that differ and hadn't been judged before, four blind judges: the bot's the better in 80, the person's in 65, 6 even.

- **Fixed: a turn passed to keep an instant wipe's mana** (NC5ZJ-1 turns 21, 25 and 37, U7XTV-1 turns 32, 36 and 41,
  RRFT7-3 turn 36): Aetherize or Cloud's Limit Break in hand, six to nine mana unspent. `answerPrice`, `COMPLETED.md`.
- **Fixed: an attack into blockers, or none, beside a player with nothing untapped** (XTP2N-7 turn 22, URAJ2-2 turn 19,
  RRFT7-3 turn 28).
- **Fixed: a mana creature sent to attack that the wipe held for after combat needed** (E95ZQ-1 turn 18).
- **Fixed: a turn's thinking spent looking for a win by Demonic Consultation** (YGDD4-1 turn 39).
- **Fixed, traced from the fourteen clearest calls for the person** (`COMPLETED.md`): Skullclamp's cards drawn after the
  mana was spent (88ZKL-3 turn 23); Thousand-Year Elixir not used for Feldon's second token (9VZLY-1 turn 32, 2M6ZR-1
  turn 33); the land played before Tifa Lockhart was equipped (THSZZ-1 turn 17, B5YUH-3 turn 13); a hand stuck on two
  lands spending its turn on removal (56NMD-1 turn 9); a plan dropped because the clock had cut it short (68SG2-1 turn
  15); Beamtown Beatstick left beside Slicer (PGPXN-1 turn 15); Feldon cast with nothing to copy (Z79GU-1 turn 12); a
  token about to be sacrificed gone before Industrial Advancement could eat it (NT8LV-1 turn 39).
- **Fixed, found on the way:** a free land declined for the luck of the shuffle that came with it (RRFT7-3 turn 32,
  Sword of the Animist, both times): a search is weighed on the same draws as no search now (`deal-order.ts`).
- **Read, and not the bot's mistake:** RNTCX-3 turn 23 (the person's line came last of three in each deal played on) and
  BWGSE-1 turn 13 (about even). 57PV3-1 turn 24 had been mended by the payoff order of 2026-12-21.
- **Read and left:** the equip onto the creature that could attack (NHUCG-1 turn 16: the rollouts attack as v1 does, and
  the other order cost another turn 24 points); Sword of Hearth and Home on an Assassin (2N8R6-1 turn 22: a blink counts
  for nothing, and with that mended the attack guard kept the Assassin home).
- **Read and left:** Angel of Destiny not cast after Sunblast Angel, 22 points ahead by the search (U7XTV-1 turn 28):
  paying taps three mana creatures, and the tap guard counts all three opponents' whole boards coming at once. Its
  price in place of the refusal was measured for attacks and was worse (`docs/bot-methods.md`, "Tried"). A blocker
  tapped by a sacrifice outlet's triggers for a kill (8WJ2A-1 turn 45). Which of two players to kill (63DN3-4 turn 16).
  A lifelinker kept from a player whose two creatures could block it together and kill it (URAJ2-2 turn 16).
- **Fixed: a killed commander counted as gone** (YGDD4-1 turns 15, 27 and 31): 12 life went three times to Fire Covenant
  on Ghalta, Primal Hunger, which its owner cast again for next to nothing. It counts as coming back now (`comingBack`,
  `COMPLETED.md`), and Fire Covenant is still cast on those turns: at Ghalta alone on turn 27, about even by what followed,
  and with Lathliss or two more beside it on turns 31 and 35, 6 and 12 points better.

## 2026-12-21 — People's turns of 2026-12-20 and 21, played by today's bot

Status: **five causes fixed**; the rest read and left. `npm run games:turns` over the eight new games a person played
in: 42 of 59 turns differ, three blind judges (`.scratch/turns-report4.txt`): the person's the better in 20, the bot's
in 14, 8 even; 13 clear calls against the bot. All one deck, Ephara, God of the Polis with Norin the Wary.

- **Fixed: a land that enters tapped over one that doesn't, with mana to use** (RH9MY-1 turns 15 and 23, VDC63-1 turns
  28 and 31, E8TXS-1 turn 12, CD82Z-2 turn 37): the land pick counted the spells to follow no further than two, and gave
  the tie to the tapped land. `manaSpendable`, `COMPLETED.md`. By the bot's own score those turns were 5 to 32 points
  behind the person's.
- **Fixed: Evolving Wilds sacrificed and nothing found**, twelve basics in the library (E8TXS-1 turn 32): a lucky draw
  in one rollout. `withALandFound`.
- **Fixed: a payoff cast after what sets it off, or not at all** (VDC63-1 turn 31, CD82Z-2 turns 29 and 37):
  Warleader's Call behind two creatures, Witty Roastmaster behind Cayth, and Sunscour over its own dozen creatures
  where Warstorm Surge before The Locust God scores 82 better. `payoffLed`, `COMPLETED.md`.
- **Fixed: a line that won refused for the swing back it left open** (VDC63-1 turn 31). `lineSafe`.
- **Fixed: Ephara, God of the Polis put off a turn** though Norin the Wary comes back every turn to feed her (E8TXS-1
  turn 16, VDC63-1 turn 20): read as a card a round, not one an upkeep. `creature-flow.ts`.
- **Read and left:** Ill-Timed Explosion with a six-drop discarded to it as a one-sided wipe (VDC63-1 turn 16, 7
  points; 18 cards read what is discarded, the most played of them 5,755th); a sticker's "when this leaves the
  battlefield" on Norin (HG2UB-1 turns 12 and 16). Two free spells for a 1/1 Bird (CD82Z-2 turn 29) cost nothing: the
  hand was twelve cards, and three went at cleanup.

## 2026-12-20 — People's turns of 2026-12-11 to 13, played by today's bot

Status: **one cause fixed, one recorded**. The third window: 62 turns that differ, three agents, the bot's the
better in 28, the person's in 18, 16 even; ten clear calls against the bot (`.scratch/turns-report3.txt`).

- **Fixed: Sword of the Animist moved off a 26/9 Tifa before the attack** (63DN3-4 turn 16). `movesEquipmentDown`.
- **Read again, not a misplay: Rogue's Passage on the 7/7, not on Jumbo Cactuar** (GEEU4-1 turn 31): both kill
  the same player, and the bot's keeps the Cactuar home. The reading it pointed at ("+9999/+0 whenever it
  attacks" missing from the attack arithmetic) is fixed (`COMPLETED.md`).
- **Left:** Tifa's Limit Break spent for +2/+2 on an empty board (N7NBB-1 turns 5 and 7), Demolition Field's land
  swap over development (63DN3-4 turn 13), an attack into a bigger board at low life (B793A-1 turn 25, 2C5CV-1
  turn 19): one turn each, not asked again on today's build.

## 2026-12-20 — People's turns of 2026-12-14 to 17, played by today's bot

Status: **one cause fixed**; the rest read and left. The same method on the 45 games of the week before (most of
them judged once on 2026-12-17, on that day's bot): 194 turns that differ, six agents, the bot's the better in 77,
the person's in 74, 43 even; 36 clear calls against the bot (`.scratch/turns-report2.txt`).

- **Fixed: Soul Immolation's blight on the seat's biggest creature** (NHUCG-1 turn 37 and two more). v2's answer
  search overrode v1's cheapest creature; the choice is v1's now.
- **Left, one cause behind about ten calls: a temporary hasty attacker is worth the attack it makes.** Feldon of
  the Third Path's copy of Balefire Dragon or Drakuseth scores under a permanent cast (-51.1 against -45.8 on
  7EBWH-1 turn 16), an equip before the attack ties with one after it (4H47Q-1 turn 25), and attacks are skipped
  after a setup (six calls): v1 makes our attack in the rollouts. `rolloutAttacks: "v2-for-setups"` was built for
  this the same night and judged worse (`docs/bot-methods.md`, "Tried").
- **Left: looting on the first turns to stock the graveyard for Feldon** (SMZK7-1 turn 2, PCX3V-1 turn 5,
  AES6Q-1 turn 5, YXCGA-1 turn 5: Faithless Looting with nothing else to cast). The bot prices a loot as a tie
  (`BACKLOG.md`, "Looting is worth a tie") and has no notion that this deck wants big creatures in its graveyard.
- **Left: a land played after combat by a landfall attacker's controller** (4H47Q-4 turn 17, Tifa Lockhart), and
  two lethal attacks the person found through landfall doublings (THSZZ-1 turn 28, NWKWH-1 turn 17).

## 2026-12-20 — People's turns since 2026-12-18, played by today's bot

Status: **three causes fixed**; the rest read and left. `npm run games:turns` over the 28 games kept since 2026-12-18:
96 turns a person and the bot played differently, judged blind by four agents (`.scratch/turns/judge`, the report
in `.scratch/turns-report.txt`): the bot's the better in 45, the person's in 27, 24 even; 16 clear calls against
the bot (13 by 2, 3 by 3). Nearly all from one deck, Helga, Skittish Seer.

- **Fixed: Sunblast Angel paid for with Helga** (Y9BDV turn 24, E2PWR turn 21, 2Z8A7 turn 27). The payer taps
  Helga, whose mana pays only for big creature spells, and the Angel destroys her as a tapped creature. A cast can
  now leave named permanents untapped (`keepUntapped`), and the search weighs that payment beside the usual one
  (`paidAround`). Gate scenario; the judge's best single change of the night, +77.7.
- **Fixed: Terramorphic Expanse on a first turn with nothing to cast** (E95ZQ turn 2; QJX3V turn 2 is the same
  idea with Sodden Verdure and still plays the Verdure, both being slow). `bestLand` and the land search's tie.
- **Fixed on the way: two removal spells at two blockers before a kill**, found by running the probes, not by
  the agents (`COMPLETED.md`).
- **Tried and left off: Rogue's Passage on a stopped attacker** (6JW4J turn 26, by 3). The activation ties with
  passing because v1 makes our attack in the rollouts and keeps the Angel home. `rolloutAttacks: "v2-for-setups"`
  finds it and loses more than it gains over 18 games (`docs/bot-methods.md`, "Tried").
- **Read and left:** Kindred Judgment cast from a winning board, taking the seat's own Helga (E95ZQ turns 26 and
  30: a line the search scores under the person's own, 155 against 223, and the game was won either way); Helga
  not cast before Overlord of the Floodpits where the seventh mana is Staff of Compleation's (2Z8A7 turn 19: the
  plan doesn't reach "Helga, then the Overlord", 9 points); Karmic Guide for Shalai, her counters, then Wave
  Goodbye as a one-sided bounce (NC5ZJ turn 45: four moves in order, 66 points by the bot's own evaluation); a
  land played before the Tatyova that the same turn's draw brought (E2PZB turn 38: the person took the land back);
  Staff of Compleation's life spent at 11 and 13 life to proliferate (E2PWR turn 21, 2Z8A7 turn 27 on today's
  build): not judged.

## 2026-12-19 — Old Gnawbone sent at the player whose spider blocks it

Status: **fixed**; scenario `sends Old Gnawbone at a player with nothing to block a flier` (gate). The user's
report from the kept game `6BMJM`, four bots
(`npm run game:replay -- games/2026-12-20/6BMJM-1-3999494726.json.gz --turn 32`).

- **Position:** turn 32, the Eshki seat on 25 life with Old Gnawbone (7/7, flying: a Treasure for each point of
  combat damage its creatures deal a player), Thunderbreak Regent and a fresh Eshki; ten lands tapped, one card in
  hand. The Teval seat, far ahead (Lord of Extinction 26/26, Avenger of Zendikar, thirteen Plants), had Nyx Weaver,
  a 2/3 with reach. The Zurgo seat had one Goblin token and nothing that blocks a flier; the Nick Fury seat had a
  flying Iron Man.
- **What it did:** Old Gnawbone alone at the Teval seat. Nyx Weaver blocked and died: no damage, no Treasures.
  Four turns later it hit the Zurgo seat unblocked for 7 and seven Treasures.
- **Why:** the attack search plays each attack out with every defender blocking by v1's rules (`blockersFor`),
  which chump only against lethal damage. It expected the 7 to land, and on the strongest player that scored 2.6
  above an open one (-88.0 against -90.6). The real seat's block is searched, and counts what the hit hands the
  attacker: blocking 4.28, not blocking 1.48.
- **Knowing the block would not have changed it:** the attack as it went scores -87.55, better still. The leader
  losing a 2/3 is 6.2 to the attacker; seven Treasures and 7 damage on the open player are 3.1 (`resourceTokens`
  0.5 each for four, `extraTokens` 0.25 after). With ten lands and one card in hand that price is not far wrong.
- **What that left out:** the attack is scored as its combat ends. Played on into the second main phase, the
  seven Treasures cast the Encroaching Dragonstorm in hand: 13 points, not 2.75. Hitting the open player is then
  -77.6 and the blocked attack -87.55.
- **Fix:** in the attack search (`bot/eval-bot.ts`). The attack picked is set beside one that sends an attacker
  something at its defender can block at a player with nothing to block it, where that makes mana we hold a card
  for. Both are scored against the defenders' own block search, with the second main phase planned from the mana
  (`secondMain`, `restOfTurnGain`). Off, or with either half off, the scenario fails and the kept position
  attacks the Teval seat; on, it attacks the Zurgo seat.
- **The first cut was wrong, and the judge caught it.** Crediting the mana in the climb's own scores, against
  v1's blocks, made a windfall to chase: v1 lets a hit through that the real seat chumps for what it pays. A
  Temur Roar seat split four attackers that were a kill so that Old Gnawbone's eight would cast Dragonlord
  Atarka; the Gnawbone was blocked (61 points worse; 8 decisions of 183 differed, 3 better and 4 worse, net -14.7).
- **Judged, as shipped:** `bot:judge --kind attacks` against `origin/main`, the same 12 games on four tables
  with hit payoffs: 3 of 189 attack decisions differ, two better and one worse, net +53.6 points.

## 2026-12-19 — Old Gnawbone cast, then its own Blasphemous Act: not a misplay

Status: **read, nothing to fix**. The user's question from the same game, turn 20
(`--turn 20`): "why did the bot play Old Gnawbone and then Blasphemous Act itself?"

- **What happened:** the Eshki seat drew Old Gnawbone and cast it. Eshki's own trigger on that cast (a creature
  spell of power 4 or more draws a card) drew Blasphemous Act. In its second main phase it cast the Act for {R}.
- **The board:** nineteen creatures across the three opponents, an Ob Nixilis at 9/9 and three commanders among
  them, against its Eshki and the Gnawbone. The Act read 67 points above passing (-14.4 against -81.6).
- **Why it stays:** the Act was not in hand when the Gnawbone was cast, so there was no order to get right. Holding
  the Act a turn for one Gnawbone attack is a line, with nineteen creatures pointed somewhere for a round.

## 2026-12-19 — Nick Fury left in the command zone on the first turn; his power-up on turn 27

Status: **fixed** for the first turn, scenario `casts its one-mana commander on its first turn rather than keep the
land for a counterspell` (gate), and for which mana pays for what (2026-12-20, below); no term for an unused
power-up was needed. The user's report from the kept game `ZYHGD`,
four bots, their deck in the first seat
(`npm run game:replay -- games/2026-12-20/ZYHGD-1-1280967779.json.gz --turn 3`): "why did the bot not prioritize
using Nick Fury's abilities?"

- **The card:** Nick Fury, Agent of S.H.I.E.L.D., {W}, 2/1. Power-up, {W}{U}{B}{R}{G}: two +1/+1 counters, then a
  Hero, Equipment or Vehicle from the top seven onto the battlefield. Once for each time he is out, and {W} less
  on the turn he enters (rule 702.193a).
- **What it did:** first turn, a land that makes white or blue, and a pass with Nick castable and An Offer You
  Can't Refuse in hand. Nick on its third turn; Sweltering Suns killed him. Again on its fourth, with Captain
  America's Shield; Citywide Bust killed him (2/9 under the Shield, and it destroys toughness 4 or more). Karolina
  Dean on its fifth, Terminate and Nick on its sixth, and the power-up as the first thing it did on its seventh,
  turn 27.
- **Why, first turn:** Nick was 3.5 (a body 4.5, his being out 1, less 2 for the tax a second cast would owe)
  against 6 for the counterspell the open land can cast: `answers` is 3 a counterspell, doubled while the opponents
  hold full hands (`answerHandScale`), on the first turn as on the tenth. v1 alone cast Nick.
- **Fix, first turn:** `answerManaScale` in `bot/features.ts`. The reserve goes by the turn of the game too: the
  opponents' land drops had and the one to come, over four. A quarter before their first land, whole from the
  fourth round. On the kept position Nick is cast, -19.4 against -20.4. `bot:judge --kind priority` against main,
  11 games on four tables that hold counterspells: one decision differs, a Y'shtola seat casting Lotho on its
  second turn where it held Counterspell, judged even.
- **The power-up, corrected.** The first reading here said Karolina Dean over Nick on its fifth turn cost a round.
  It didn't: her mana ({W}{U}{B}{R}{G} each first main phase, not for spells from hand) pays for the power-up,
  and on its sixth turn the mana was there for Nick and the power-up both. What took it was Terminate, cast first
  in its main phase: the Swamp's black went to it, the commander was paid with Karolina's mana, and the lands left
  had to find black and green from one Arcane Signet. Removal no longer goes first in a main phase (the instant's
  wait of the same day, not yet live for that game): on the kept position today's build casts Nick and powers
  him up that turn.
- **A census, so as not to guess:** 16 games at the four kept tables with this deck, today's build. The power-up
  was payable on 15 of the seat's turns and used on 11. On the other four a play scored higher: Karolina Dean
  twice, Jarvis once, and a turn that won the game. Resolved, the search reads it at about 12 points (the counters
  and the card it finds). No term for a power-up not yet used was built: nothing it would change was found.
- **Which mana pays for what: fixed 2026-12-20**, scenario `pays its commander from the lands to keep Karolina
  Dean's mana for his power-up` (gate). The fault was still there on the kept position once Terminate had been
  cast (`.scratch/replays/ZYHGD-1-1280967779-t23-precombat-main-i1171.json`): Nick cast at -88.34 with the equip
  as the plan's next step, his {4}{W} taken from Karolina's five floating mana because the payer spends floating
  mana first, and the power-up then unpayable. A cast or an activation can now be marked `sparePool` (paid with
  what's untapped, the floating mana left where it is; `Game.sparesPool` says whether that would change the
  payment), and the turn plan tries a move that way where mana is floating, keeping it only where it opens a move
  the usual payment doesn't (`planTurn`'s `spared`). On the kept position: Nick from the four lands and the
  Signet, then the power-up from her mana, -75.39.

## 2026-12-19 — Five lands and two plays thrown back for the free mulligan: judged, and left

Status: **read; a change was built and dropped**. From the same game: "the mulligans on that game were
questionable".

- **What it did:** the Nick Fury seat threw back Gwen Stacy, Monica Rambeau and five lands (white, blue and red)
  for the free mulligan, then two lands and five spells at the price of a card, and kept six. The other two
  mulligans of the game were one-landers.
- **Why:** five lands score 3 (four score 11), the two creatures 8 and 5: 16, against 12 to keep a seven and 5 more
  while the mulligan is free (`bot/mulligan.ts`). One point short. The second hand, two lands and no rock, scored
  5 against 12.
- **What it doesn't count:** the commander, {W}, a play on the first turn of any hand with a white source. Counted
  as the third play the first hand is 19 and kept.
- **Built, judged, dropped.** A commander the hand's own mana reaches counted among its three plays. At the kept
  games' own tables (377 different ones, fresh seeds) the rule throws back 46% of opening sevens for the free
  mulligan; the change kept 200 of 6,156 more. Each of the 200 was played both ways from the same deal, v2 at
  every seat. After the seat's fourth turn the kept hand's position was no better (score -1.5 ± 3.1), nor after
  its sixth (+3.3 ± 9.1); it had cast 0.7 and 0.9 fewer spells and spent 1.0 and 1.7 less mana, with 0.4 more
  land by the sixth. The arm that threw the hand back kept 6.4 cards on average. The patch and the log are in
  `.scratch/mulligan-experiments` (main PC).
- **The user's own ratings lean the bot's way too.** In the blind ratings of 2026-11-28, of six five-land hands
  with two spells that scored 16, the user threw back four and called two either way.
- **No scenario kept:** the games don't say keeping is the right answer.

## 2026-12-19 — Disenchant at a warded Cosmic Cube, then the ward declined for a Sky Diamond

Status: **fixed**; scenario `pays the ward on the Disenchant it cast at a Cosmic Cube` (gate). The user's report
from the kept game `KVAYQ`, four bots
(`npm run game:replay -- games/2026-12-20/KVAYQ-1-299020614.json.gz --turn 38`).

- **What it did:** the Kangee seat cast Angler Turtle, then Disenchant at a Cosmic Cube (ward {2}) with three
  lands left. It could pay. It declined, Disenchant was countered (rule 702.21a), and two of the lands went into
  a Sky Diamond.
- **Why:** two yardsticks. The cast was the turn plan's, where a removal is credited with what its target is
  worth to the player losing it: the line read 8.4 above passing. The ward prompt was priced by the turn each
  answer leaves (`byTheTurnItLeaves`), valued plainly: the Cube's death 3.1, one opponent's loss among three, and
  a mana rock from the two lands 3.2. Declined by 0.16 (-98.90 against -99.06), the worst of the three lines.
- **Fix:** a ward on the bot's own spell is not priced by the turn it leaves. The card is spent: the search sets
  the spell resolved beside the spell countered (-99.06 against -102.13), and v1 pays. The scenario fails without
  it; on the kept position the bot pays.
- **Kolaghan's attack in the same game was not a choice.** "On their last turn, Kolaghan attacking actually
  benefitted Dovin": Gideon Jura's +2 on the turn before ("creatures that player controls attack Gideon Jura if
  able") left the Elephant token one legal attack (rule 508.1d; the engine refuses a declaration without it).
  Isperia drew its controller a card and two blockers killed the token. Seen on the same turn and not judged: the
  seat held Syphon Mind with eight lands open and one opponent left, 0.25 below passing.

## 2026-12-19 — King T'Challa before Herald's Horn, on three lands with a full hand

Status: **fixed**; scenario `casts Herald's Horn before King T'Challa with a full hand and three lands` (gate)
and `test/bot-draw-engine-rates.test.ts`.
The user's report from the kept game `ZHTSY`, their deck played by the bot
(`npm run game:replay -- games/2026-12-20/ZHTSY-1-3572940115.json.gz --turn 17`).

- **Position:** turn 17, the deck's fifth turn, three lands, eight cards in hand: Herald's Horn (there since the
  opening seven), King T'Challa, three more Heroes, Deadly Dispute and Helm of the Host. Three Heroes out. Animar's
  seat had Dragon Tempest and a Territorial Hellkite.
- **What it did:** cast King T'Challa. Animar cast a second Dragon on the next turn and Dragon Tempest's 2 killed
  him before he drew a card. The Horn came down a turn later.
- **Why:** the two boards a turn on, T'Challa's 17.5 points against the Horn's 8.5. T'Challa is a body (5.5) and
  `drawEngines` 3, the cap, at 4 a card. The Horn is a permanent (2), a mana (1), the four Heroes in hand it
  discounts (4) and its early mana (1.5). v1 alone casts the Horn.
- **The misread:** "whenever a player draws their second card each turn". `engineRate` (`bot/features.ts`) counts a
  trigger on anyone's draw once a player a round and doesn't read `nthEachTurn`, which it halves for a trigger on
  an opponent's (Faerie Mastermind). In that game a player drew a second card on 15 turns of 36, 1.7 a round, so the
  half is about right at a full table: 2 a round, and T'Challa still leads the Horn, 13.5 to 8.5.
- **What nothing reads:** the hand was full and the lands short, so mana was worth more than cards; the Horn's
  upkeep look (a Hero on top goes to hand) counts as no draw; a Dragon Tempest across the table kills a 3/2 when
  the next Dragon lands.
- **Fix, two of the three parts first proposed:** `nthShare` in `bot/features.ts`. A trigger that counts to a
  player's second card or spell of the turn fires at the rate that happens, counted over the 544 kept games: a
  second card on 17% of turns (a third on 8%), a second spell on 25% (a third on 6%). Not the half proposed above:
  T'Challa is 0.7 cards a round at a table of four, 8.2 in all, and the Horn goes first by 0.28 on the kept
  position. And a trigger's look at the top of the library that may put a card in hand counts as part of a card
  (Herald's Horn a third, Dark Confidant one); the Horn's total doesn't move, its standing worth already covered it.
- **The third part was built and dropped:** a draw engine worth less to a hand with no room (`drawGlut`, the cards
  a round the hand would discard). Judged alone at a card's weight, 12 games: 9 decisions changed, one better and
  seven worse, net -110.6 points. The measured rate had already turned the play.
- **Judged:** `bot:judge --kind priority` against `origin/main`, 14 games on five pods: 7 decisions differ, three
  better and four worse by v2's own playouts, net +331.8 points with one seat out only under the new answer, and
  nearly all of both in one group-hug game. Five are a removal or a creature going at or behind a card whose
  reading changed (Director Nick Fury, Alrund, Boromir, Dragonlord Ojutai up; King T'Challa and Lotho down).
- **Still not read:** a trigger on our own second spell of the turn (17 such turns in the kept games: too few to
  set a rate); a Dragon Tempest across the table.

## 2026-12-19 — Read walls as harmless with their commander a recast away

Status: **fixed**; scenario `keeps its blockers home from walls their commander would turn into damage` (gate) and
`test/bot-coming-commander.test.ts`. From the kept game `BHWWH`, which the user asked to have read for the bots'
mistakes (`npm run game:replay -- games/2026-12-19/BHWWH-1-3445684222.json.gz --turn 33`).

- **Position:** turn 33, the Lathliss seat on 8 life. The Felothar seat had Felothar the Steadfast out and six
  creatures beside it, four of them with no power (Wall of Roots, Wall of Omens, Nyx-Fleece Ram, Crashing
  Drawbridge), every one dealing its toughness.
- **What it did:** killed Felothar that turn (Nogi's 3, then Dragon Tempest's 2 off the myriad copy of its
  attacking Goldlust Triad), and the two creatures that had power with him, and ended the turn with two blockers,
  Nogi and Atsushi.
- **What followed:** another player's Chaos Warp took Atsushi. Felothar was cast again on turn 35, ten mana with
  its tax, and three of the four attacked for 13 past one blocker.
- **Not the attack's fault.** The Triad's attack is what killed Felothar and paid for Atsushi; a first read of the
  game called it the mistake, and the log says otherwise.
- **Why it is here:** with Felothar in the command zone, the count of what could swing back read those creatures
  as dealing nothing, so that player's board counted as safe when it was one cast from 13 damage. A hasty
  commander's own attack out of the command zone was already counted (`commandersToCome`); what a commander does
  to the creatures already out was not.
- **Fix:** `comingStatics` in `bot/combat-math.ts`. Where an opponent can pay for a commander in the command
  zone, tax and all, its creatures are counted as that commander's statics would leave them: damage by toughness
  and attacking despite defender, over "creatures you control" or every creature (Felothar, Arcades, Doran).
  The scenario fails without it: both blockers attack at 8 life with Felothar six lands away.
- **Judged:** `bot:judge --kind attacks` on the two pods of that day with Felothar in them, eight games: 102
  attack declarations, none differ. `bot:diff` on the pod of the game itself, six games: none of 11,260
  decisions differ. The position is rare; the change costs nothing where it isn't there.

## 2026-12-19 — Named artifact for Serra's Emissary, every game

Status: **fixed**; `test/bot-chosen-word.test.ts`. The user: "the bot keeps choosing artifact on Serra's Emissary
and that is usually the least relevant choice". In the kept game `BHWWH` (turn 13) a Jace bot's Emissary named
artifact and went to a Swords to Plowshares two turns later.

- **Why:** a word chosen as a permanent enters is answered as a creature type is (`chooseCreatureType`). The
  board suggests nothing for card types, so the answer was the first listed, and artifact comes first.
- **Fix:** protection from the chosen card type names creature: no creature's damage reaches us or ours, and
  none of theirs blocks ours (`cardTypeToName`).
- **Two more of the same shape, found by asking them** (each failed in the test before the fix): Umori, the
  Collector named artifact for the spells it discounts, and now names the type most of our nonland cards are; an
  Aura's "protection from the chosen colour" (Flickering Ward, Ward of Lights) named a colour nobody at the
  table played, the one our own lands don't make, and now names the colour the opponents play
  (`protectsFromChosen`, `colorAgainstOpponents`).

## 2026-12-19 — Spent Bone Shards and a land on a 2/2 on its third turn

Status: **fixed**; scenarios `holds Bone Shards from a three-mana 2/2 on its third turn` and, from a game the
user played the same day, `holds Infernal Grasp from a two-mana 3/2 on its third turn`, both in the gate. From the
kept game `2QDTB` (a blitz: Teysa Karlov among Jace, Multiverse Architect, Kardur and Szarel, every seat a bot;
`npm run game:replay -- games/2026-12-19/2QDTB-1-23270810.json.gz --turn 11`). The user: "a questionable early
game removal use, discarding a card in hand to destroy a creature for little reason".

- **Position:** turn 11, its third turn after two mulligans. Three lands, Cruel Celebrant and Authority of the
  Consuls out; in hand Bone Shards and two Plains. Szarel's seat, on five lands, had cast Evendo Brushrazer (a 2/2
  for three) the turn before, the only creature any opponent had.
- **Chose:** Bone Shards at the Brushrazer, discarding a Plains: one card left in hand.
- **Right:** hold it. Two cards for a three-mana creature that had done nothing yet, with every real threat
  still to come.
- **What it went without:** Kaervek the Merciless came down on turn 33 and killed Teysa, then Lurrus, as spells
  were cast; the seat drew no other removal spell before another player's Sunfall exiled it on turn 40. Teysa was cast
  five times in the game, 40 mana in all. (It won on turn 60 all the same.)
- **Why:** the search set the cast 0.08 above holding the card. The kill counted 8.95: the body 6.0 and
  `drawEngines` 0.75 x 4 for what the Brushrazer exiles and plays. It cost 8.87: two cards at `hand` 2 each and
  `earlyRemoval` 7 at three-quarters, less 0.4 of small terms. The reserve for early removal is full for two
  rounds and three-quarters by the third; a second card is charged as any card is, with the hand at three.
- **The same in the user's own game** (`YGMLQ`, the Felothar seat): Swords to Plowshares at Agent Venom on turn
  10, a clear call by its count (4.1 above passing: Agent Venom reads as a draw engine), then on turn 12
  Infernal Grasp and 2 life for Umbral Collar Zealot, a two-mana 3/2, 0.99 above passing with nothing else to
  cast. There the reserve counted half: it is read at the end of the line, which for the last seat of a round is
  the next round.
- **Fix:** `earlyRemoval` is whole through each player's own third turn, fading to nothing by the sixth, and
  goes by the turns the player has begun (`turnsBegun`), not the round the line happens to end in. On the two
  positions, holding now reads 1.7 above the Bone Shards cast and 2.5 above the Infernal Grasp; Swords at Agent
  Venom still fires. Nothing else in the gate moved.
- **Judged** on removal decisions over nine games of the three pods these came from (`bot:judge --kind removal`,
  seeds 1-3, lines played two rounds on): the builds differ at 42 of 143 decisions, in two of the games; net +5.7
  points for the new one, its own life +1 and its opponents' 96 lower; better at 11, worse at 5, even at 26. A
  hold is counted once for every window it is held in, so the counts overstate how many plays changed.

## 2026-12-19 — Put permanent after permanent in while its draws piled up, and decked itself at 30 life

Status: **fixed**; `test/bot-library-pending.test.ts`. From `bot:losses` over fourteen pods of EDHREC average decks,
seed 3 (Bello, Bard of the Brambles among Avatar Aang, Baylen and Betor; `bot:watch … --seed 3 --turns 30`; the
position is `.scratch/replays/bello-t30.json` on the main PC).

- **Position:** turn 30, its own main phase, 43 cards in its library, far ahead. Out: Eidolon of Blossoms and
  Garruk's Uprising, with Bello making its enchantments 4/4s; Sunbird's Invocation cast that turn.
- **Chose:** Fiery Emancipation, off which the Invocation cast Kodama of the East Tree; then, with the turn's
  clock spent and v1 answering, every permanent Kodama offered from hand, each one two forced draws more on the
  stack, and each draw a new permanent to put in. Garruk's Packleader, Guardian Project and Path of Discovery
  went in that way and added theirs. With 16
  cards left and thirty triggers waiting it still said yes to a draw, and with 6 left it put three explored
  cards in the graveyard. It drew from an empty library with 33 cards in hand.
- **Right:** stop putting permanents in once the draws waiting are most of the library.
- **Why:** the library's reserve (15 cards) was held against the library's size, not against what the stack was
  already going to take of it. The cast-side check added the same day counted the stack; a "you may draw", a
  permanent put in from hand and explore's choice did not, and the last two had no reserve at all.
- **Fix:** `pendingLibraryLoss` (the forced draws and mills of ours on the stack) comes off the library wherever
  the reserve is asked: a draw's worth, explore's "put it in the graveyard", and a permanent we may put in from
  hand while one of ours draws as permanents enter (`entryRunsLibraryOut`). On the fixed build the turn ends
  with 6 cards in the library and the seat in the game; the whole game played again (`bot:losses`, the same
  pods and seed), it wins on that turn where it had lost.
- **And the free wipe:** with the library safe, the same turn took a free Blasphemous Act off Sunbird's
  Invocation over its own board, the biggest at the table: v1 takes a free cast for being free. It now turns
  down a sweep that takes more of ours than of theirs (`sweepsOurs`, by `effectWorth`'s theirs less ours).
  With both fixes the replayed turn ends with the seat attacking with that board and the game won.

## 2026-12-19 — Tapped a blocker for 1 damage in the attacker's upkeep, safe by the count

Status: **fixed** (`tapsBeforeTheAttack`); scenario "holds Prodigal Sorcerer in the upkeep of a player with eight
attackers". From a random-deck hunt on the build with the entry below already in (`bot:hunt`, pod
`random:209`-`212`, seed 1; `bot:watch … --turns 72-74`; the position is `.scratch/replays/hunt209-t74.json` on
the main PC).

- **Position:** turn 74, the next player's upkeep. Birgi's seat on 12 life with six creatures untapped, in front
  of sixteen small attackers.
- **Chose:** Sif's Spearmaster's ability ({T}: damage equal to its power to target opponent), 1 damage at the
  attacker. That player made a token, cast a creature and brought a 6/6 back, and attacked: five blocks, 12
  through.
- **Right:** hold it until the attack is declared; the point of damage is the same then.
- **Why:** nothing was wrong with the count. With the Spearmaster tapped 8 came through, four short of lethal
  with the reserve kept, so the tap guard passed it. The count is of the board in the attacker's upkeep, and
  the attacker had a main phase to add to it.
- **Fix:** in another player's turn, before that player's attack is declared, an activation that lets more of
  the attack through than passing does is refused: it waits for the declaration, where it is the same play.
  Not one aimed at something on the stack, nor one that takes an attacker out or makes a blocker. Asked only
  where the tap guard is up at all, so where some tap could matter.
- **On the fixed build** the seat holds the Spearmaster and blocks with all six. In that replay the attacker's
  turn goes a little differently and exactly 12 still comes through: this game isn't saved by it.

## 2026-12-19 — Tapped one of its two blockers in the attacker's upkeep, and died by a point

Status: **fixed**; scenario "keeps Iron Spider untapped in the upkeep of the player whose attack it holds off".
From a random-deck hunt (`bot:hunt`, pod `random:165`-`168`, seed 1, the work clock; `bot:watch … --turns 40-41`;
the position is `.scratch/replays/hunt165-t41.json` on the main PC).

- **Position:** turn 41, the next player's upkeep. Iron Spider's seat on 26 life with two creatures, Iron Spider,
  Stark Upgrade 3/4 and Grapeshot Catapult 2/3, in front of twelve creatures and 28 power (31 by the attack).
- **Chose:** Iron Spider's ability ({T}: a +1/+1 counter on each artifact creature), at once. The attack came at
  it: one block, 27 through.
- **Right:** hold the Spider until the attack is declared. Both home, 24 gets through and it lives on 2; the
  counters are the same at the end of the turn.
- **Why:** the search had the counters a point and a half ahead of passing (-99.03 against -100.53), its
  playouts' attacker taking 4 off it either way. The guard against tapping into the swing back
  (`tapsIntoCrackback`) is what should have refused it, and two readings let it through:
  - In the upkeep the tap read lethal as it resolved, and then safe on a second look at the end of the turn,
    which was added on 2026-12-17 for what an end step brings home (Norin the Wary). That turn is played with
    everyone passing, so the attack still to come is never made, and after it the attacker is no longer counted.
  - Before combat, with 31 power in front, 24.5 got through by the count with both blockers home. The count
    keeps two life in reserve, so at 26 that read "dead whatever stays home", which stands the guard down. Kept
    for calling a board safe, the reserve was calling one lost that the blockers were holding.
- **Fix:** the second look isn't taken while another player's attack is still to be declared. And a board dead
  only by the reserve, alive to the last point, is guarded: nothing may add to what gets through
  (`nearlyDeadGuard`). On the fixed build the seat holds the Spider, the attacker goes at the fourth player
  instead, the Spider is tapped for its counters once that attack is declared, and the seat ends the turn on 26.

## 2026-12-19 — Crewed before the attack, with its two best blockers, and lost the Vehicle

Status: **fixed**; `test/bot-crew-once.test.ts`. From a random-deck hunt (`bot:hunt`, pod `random:173`-`176`, seed
1, the work clock; `bot:watch … --turns 37-38`; the position is `.scratch/replays/hunt173-t38.json` on the main PC).

- **Position:** turn 38, the next player's first main phase, that player's Druid of Purification on the stack.
  Darigaaz's seat on 17 life with four creatures untapped (a 1/1, a 2/3, Skullport Merchant 1/4 and a 3/3 token,
  the last two from its own turn before) and Avengers Quinjet, Crew 3, in front of 25 power.
- **Chose:** Crew 3, in answer to the Druid. It named no creatures, so the engine tapped its own pick, the ones
  that came last turn first: the Merchant and the token, 4 power for a crew of 3 and the two best blockers it
  had. The Druid's trigger then destroyed the Quinjet. Two blocks, 18 through, dead by a point.
- **Right:** nothing until the attack is declared; then, if the Quinjet is still there, the token alone.
- **Why:** the search played the crew out with the Quinjet living to block (13 life against 10 for passing): in
  its playouts the Druid's player took something else. Nothing said a crew made for a block gains nothing by
  being made before the attack. And v2 names the creature a cost taps only where the cost is one creature
  (`withTapChoices`); a crew's were the engine's, whose order (summoning-sick first, then oldest) is about what
  can still attack on our own turn and says nothing of blocks on another's.
- **Fix:** two things. A crew on another player's turn is no move while that player's attack is still to be
  declared (`crewsForNothing`, v1 and v2). And `crewPick` names a crew's or a saddle's creatures: of every set
  with the power, the one of least size, a creature that could still attack this turn counted twice. On the
  fixed build the seat doesn't crew, blocks with all four and ends the turn on 4 life; with the choice of
  creatures alone it tapped the token, blocked with three and ended on 2.

## 2026-12-19 — Crewed one Vehicle five times, and had nothing left to block with

Status: **fixed**; `test/bot-crew-once.test.ts`. From a random-deck hunt (`bot:hunt`, pod `random:121`-`124`, seed
1, the work clock; `bot:watch … --turns 49-50`; the position is `.scratch/replays/hunt121-t50.json` on the main PC).

- **Position:** turn 50, the next player's first main phase, a spell of theirs on the stack. Esika's Chariot's seat
  on 22 life with twelve creatures untapped, in front of 30 power.
- **Chose:** Crew 4 on Esika's Chariot five times, all on the stack before the first resolved, nine creatures tapped
  for it. The attack came: three blocks, 24 through.
- **Right:** nothing, or one crew. A crewed Vehicle is a creature until the turn ends (rule 702.122a).
- **Why:** one crew scored level with passing (the same -3.95, to the hundredth). The search then tries an ability
  as a batch, the same activation up to five times, which is right for a pump and was allowed for a crew: batches
  leave out abilities that tap other creatures for their cost, and the read of that cost (`tapsOthers`) leaves a
  crew's out on purpose, being creatures tapped for an attack. A crew costs no mana, so nothing else priced it.
- **Fix:** a crew or a saddle is never batched (`crewOrSaddle`), and one is no move at all while the Vehicle is a
  creature already or a crew of it waits on the stack (`crewsForNothing`), for v1 and v2. On the fixed build the
  seat does nothing in that window and is alive two turns on.
- **Also from that hunt, cause not found:** Trophy Hunter's 1 damage was activated seven times at a Goldnight
  Castigator that five kill (it takes double), the last two paid by tapping the seat's only blockers for mana,
  and it died two turns on with nothing untapped (pod `random:137`-`140` turn 39). The game no longer plays out
  that way, and on the same board with a Trophy Hunter put in, today's build activates five times and stops. A
  Fierce Guardianship that fizzled in pod `random:129` wasn't read.

## 2026-12-19 — Its second effect took the target out from under its own first

Status: **fixed**; `test/bot-own-stack-targets.test.ts`. From `bot:flags` over 27 pods of EDHREC average decks
(seed 1, the work clock): five casts flagged, three of them fizzled by the seat's own next move.

- **Atraxa, Grand Unifier, turn 42** (pod 3): the seat cast Cloudshift at its Atraxa. Displacer Kitten triggers on
  the cast, and its blink, resolving first, went at Atraxa too: she came back a new object and Cloudshift had no
  target (rules 400.7, 608.2b). The same with Ephemerate that turn. Yarok and Soulherder stood beside her.
- **Leonardo, turn 23** (pod 14): Swords to Plowshares at Ms. Bumbleflower, then Special Move over it, whose damage
  mode went at her as well and killed her first.
- **Why:** nothing that aims a target read what the seat's own spells on the stack were already doing. The ranking
  knew damage on its way (`damageOnStack`), not an exile; and the Kitten's target was v1's, the most valuable
  permanent to blink, which is the one the blink spell was cast at.
- **Fix:** `rankTargets` puts a permanent our own decisive removal on the stack already takes (`leavingByOurStack`)
  behind every other target for harm; and v1's answer for a trigger that flickers or bounces its target leaves out
  a permanent a spell of ours on the stack is aimed at, where it has another (`aimedAtByOurStack`,
  `pendingTargetRemakes`). Both turns play right on the fixed build, and the screen over the same 27 pods flags
  two casts, both fizzled by an opponent.

## 2026-12-19 — Well ahead, cast into a loop nobody could stop, and the game was a draw

Status: **fixed**; gate "doesn't cast Ghostly Dancers with Secret Arcade unlocked: a Spirit for each Spirit, and a
drawn game". The same game as the entry below, seven turns on (the position is `.scratch/replays/b1-marina-t45.json`
on the main PC, saved from the build before these fixes).

- **Position:** turn 45, three players left. Marina Vendrell's seat at 26 life with twenty permanents, against 15
  and 4 life. Secret Arcade unlocked that turn: its nonland permanents are enchantments too.
- **Chose:** Ghostly Dancers, whose eerie ability makes a 3/1 Spirit whenever an enchantment of its controller's
  enters. Under the Arcade each Spirit is one. Nothing in it is a "may", so nobody can stop it (rule 104.4b): the
  engine called the loop after a thousand resolutions, 290 seconds in, and the game was a draw.
- **Why:** the cast was v1's, unscored. The search's playout of it never came back (it is the loop), the turn's
  clock was spent, and a cast with nothing scored is made as v1 would make it.
- **Fix:** an unscored cast, or free cast, is played out on a copy before it is made (`castEndsBadly`,
  `simulate.ts`'s `resolvingEnd`: one simulation, with no deadline). It is refused where we are out of the game by
  the time it has resolved (the entry below), and where it never does resolve: what is on top of the stack, who
  holds priority and what is asked come round four times alike, with no "you may" among them, the stack no shorter
  and the opponents no nearer dead (Sanguine Bond with Exquisite Blood goes round until they are, and is cast).
  From the saved position the seat keeps the Dancers, attacks, and the turn takes 15 seconds.
- **Not built:** a cast the search does score, and the unlock of a door, which is not a cast. A draw scores 0, so a
  seat that is behind would take one; whether a bot should is the user's call.

## 2026-12-19 — With the clock spent, cast thirty legends and drew its whole library

Status: **fixed**; gate "doesn't cast a legend onto its last two cards with Shanid and Jhoira out". From the 17
Bracket 1 averages players can face, in pods of four (`bot:losses`, ten games, the work clock: 28 seats out, 3
flagged). Jodah among Esika, Marina Vendrell and Kynaios and Tiro, seed 1 (`bot:watch … --turns 38`).

- **Position:** turn 38, Jodah's seat at 24 life with a dozen legends at 12/12 and more, lethal on all three
  opponents (16, 30 and 9 life, four creatures between them), 60 cards in its library, and Reki, the History of
  Kamigawa and Annie Joins Up out (a card for each legend cast, twice).
- **Chose:** to go on casting in its first main phase: its own legends, the ones Jodah found for each, the ones
  Kellan, the Kid let it cast free, Shanid and Jhoira among them, each drawing more. Thirty casts later it drew from
  an empty library with 38 cards in hand, and had not attacked.
- **Why:** the turn's clock ran out after two casts, and from there every cast and every free cast was v1's,
  unscored. v1's check for a cast that runs its library out (`runsLibraryOut`) read the spell and its own "when this
  enters", not what our permanents do when we cast, nor the draws already waiting on the stack; and a free cast
  (`chooseCastNow`) wasn't asked at all.
- **Fix:** `runsLibraryOut` counts what our permanents make us draw as the card is cast (`drawnAsCast`) against what
  the stack as it stands leaves of the library (`drawsOnStack`), and a free cast is asked too. A count read off the
  cards is still short by a trigger doubler, so v2 plays an unscored cast, or a free one, out on a copy and refuses
  one that ends with us out of the game (`castEndsBadly`, `simulate.ts`'s `resolvingEnd`). On the fixed build the
  same game is won on turn 38, by the attack.
- **Also in that game:** once Jodah's seat was out, Marina Vendrell's cast Ghostly Dancers with Secret Arcade
  unlocked, also unscored: every Spirit the Dancers make is then an enchantment that makes another, the engine called
  a loop of mandatory actions after a thousand of them (rule 104.4b), and the game was a draw after 290 seconds of
  it. The entry above.

## 2026-12-19 — On an empty library, attacked with the creature replacing its draws

Status: **fixed**; gate "keeps Eruth home on an empty library, the kill made without her". From the five Bracket 1
averages left out of the pool for winning none of 8 (`docs/backlog-notes.md`): each among three precons, seeds 1-3,
`bot:losses` on the work clock, none of the 15 won. Flubs, seed 2 (`bot:watch -- --decks
"<flubs>.json,Sultai Arisen,Mardu Surge,Token Triumph" --seed 2 --budget work --turns 28-34`).

- **Position:** turn 32, two players left beside it. Flubs's seat on an empty library since turn 30 behind Eruth,
  Tormented Prophet (each draw is two cards exiled instead), with thirteen 8/9 Plants and 250 Scute Swarms made that
  turn. Token Triumph at 21 with eleven creatures, Mardu Surge at 26.
- **Chose:** the Plants at Token Triumph, which killed it, and Eruth beside them. A 5/5 blocked and killed her, and the
  seat lost to its next draw step with lethal on the last player on the board.
- **Why:** an empty library cost fifteen cards' worth of `libraryDanger` and no more, and a rollout ends before the
  draw. The kill's margin (`alphaStrike`) and the climb after it add attackers on a simulated combat, where a player
  being killed blocks as they please: the simulation left Eruth unblocked.
- **Fix:** `losesToNextDraw` (`bot/next-upkeep.ts`): an empty library with nothing that skips or replaces the draw is
  out of the game in the evaluation, as a loss at the upkeep is; and `standsBeforeTheDraw`, what does the sparing, is
  no attacker unless the attack ends the game. On the fixed build the same game is won on turn 34.
- **The four other flagged losses, read the same day:** Flubs taking 24 in a turn with 31 untapped blockers is real
  and is the next entry. Tovolar "holding Moonmist as it died" died to Electrodominance, which a fog doesn't stop, on
  five lands in its twelfth turn. Urtet "attacking itself open" killed a player with that attack and died to a board
  that grew from 29 power to 37 on its controller's turn, the case judged and left on 2026-12-17. Zedruu died in its
  upkeep at 6 life to Magmatic Force's trigger under Dictate of the Twin Gods, nothing it chose that turn. The ten
  unflagged losses are unread.

## 2026-12-19 — At 9 life with 31 untapped creatures, blocked nothing of eight power

Status: **fixed**; gate "chumps the 2/2 at 9 life, among five Rat tokens whose deaths drain it". The same survey:
Flubs among Sultai Arisen, Mardu Surge and Token Triumph, seed 3, the work clock (`--turns 33-35`).

- **Position:** Flubs's seat at 9 life with a Containment Construct, a Lotus Cobra and 29 Scute Swarms untapped.
  Mardu Surge's Legion Loyalty sent myriad copies at it: a Morbid Opportunist, five Rat tokens and a Chittering
  Witch, 8 power, with Bastion of Remembrance out (a point of drain for each creature of its controller's that dies).
- **Chose:** no blocks, to 1 life, and died to the next point of drain that turn.
- **Right:** a Scute Swarm in front of the Witch and one in front of the Opportunist, to 4 life. A Rat blocked is a
  Rat killed, a point of drain for the point of damage it stopped. By the seat's own evaluation the two chumps end
  62 points above no block (12.9 against -49.4), and the one on the Witch alone 44 above.
- **Why:** a round of the block climb simulates its eight likeliest moves by a cheap estimate, and the four it tries
  first are the best block on each attacker with none. Five Rat tokens are five attackers, so those were Rat trades,
  and so were the rest: the estimate has a trade ahead of a chump, and prices the life a chump saves by the
  evaluation's `life` and `lifeDanger` alone, where nearly all of what the evaluation makes of 1 life against 3 is
  `threat` (the power that could come at us, over the life it would find). Nine simulations, none better than no block.
- **Fix:** attackers alike in everything a combat reads are one attacker to try a first block on, and moves that
  differ only in which of two like creatures they name are one move (`alike`, `shapeOf` in `declareBlockersSearched`);
  the estimate adds what the damage taken does to `threat` (`threatRise`, `features.ts`).
- **Judged** (`bot:judge --kind blocks`, six pods of precons, Bracket 1 and strong decks, seeds 1-2; eleven games
  ended, the twelfth stopped): five blocks differ of 72, all five better, net +170 points and 10 more life for the
  blocker. The largest: Tom Bombadil's seat put three blockers on Kotis, the Fangkeeper where it had put one (+121).

## 2026-12-17 — The agents' clear calls not read before

Status: **one fixed, one tried and dropped**. Of the 56 turns the agents called clearly for the person (2 or 3 of 3),
the ones not yet read were set beside today's line (29 already change with the fixes since).

- **A token due to be sacrificed stayed home** (Z52PF-1 turn 19): Feldon's hasty copy of Memnarch, an 8/9, was counted
  as a blocker for the opponents' turns, so attacking with it read as walking into a lethal swing back. The engine's own
  delayed sacrifice of copied tokens wraps the tokens as a list of targets, which `goneAtEndStep` didn't read. **Fixed**
  (`gone-at-end-step.ts`); of the 675 turns eight change, five better, 26 points.
- **Ormendahl made from five creatures and kept home** (GY7MJ-1 turn 29, the turn the "attack counted on" lead began
  with): after it attacks the bot is on 33 and no opponent alone kills it, but the first swing leaves it in reach of the
  second, which the cautious reading counts (`crackback`'s kill shot; judged and kept, 2026-12-17). The look-ahead had
  the attack because its own seat there attacks as v1, with no thought for the swing back. Giving that attack the same
  refusal was **tried and dropped** (`docs/bot-methods.md`, "Tried"). The person's line was a kill the bot doesn't see:
  Brash Taunter fights Multani for 18 at a player on 19, with one point from an attacker first.
- Not faults: Out of Time with no creatures of its own (a wipe of theirs), Fire Covenant at X=3 (X=10 today).

## 2026-12-17 — Answers that were the first option listed

Status: **four fixed**. Every question a v2 seat answered in 41 random-deck games (2,318: a mode, a target, a
sacrifice, a word, a card from a zone) was set beside the engine's plain default, the first option listed. Nearly all are
searched (1,446 of 1,473 in the first count), but the search starts from v1's answer and keeps it on a tie, so where v1
has no rule and the playouts can't tell the options apart, the first listed stands. Read kind by kind, most matches are
right (a suggested creature type, one's own lands untapped, the cheapest creature). Four weren't:

- **A council's vote** (Council's Judgment) went to the first card an opponent had: a 1/1 Iron Apprentice with a
  commander and a 4/4 on the list. Now the opposing permanent most worth removing (`rankTargets`), where the card's
  follow-up harms what is voted for.
- **Lands worth the same** were given up in listing order: Sunpetal Grove and Command Tower to Lotus Field, three basics
  kept. Now the fewest colours first, then the kind there is most of (a tapped land still goes before any other).
- **One mana of any colour from a trigger** (Lotus Cobra, The Warring Triad, Chromatic Sphere) was white, in a
  mono-green deck with green spells in hand. Now a colour of the deck's that the hand asks for.
- **Talion, the Kindly Lord** named 1. Now the number most of the opponents' shown cards match by mana value, power or
  toughness, and 2 with nothing shown (Sanctum Prelate by mana value).

Tests: `bot-first-listed.test.ts`. Left then: a gift promised to the first opponent listed (fixed since), Pirated Copy
copying the first creature listed, Masked Vandal with better on the table (the better was a legend of the bot's own, which
the legend rule would make it choose between, rule 704.5j: not a fault, checked 2026-12-20), and Abundance's draw taken
plain (taken since 2026-12-20, `bot-abundance.test.ts`).

## 2026-12-17 — The attack a play counted on, and the attack made

Status: **one fault fixed**, in v1's blocks. The lead was a play set up for an attack the bot then doesn't make (five
creatures sacrificed for a flier that stayed home). Over 28 random-deck games, of 296 turns whose last pre-combat choice
counted on six damage or a kill, 41 then attacked with nothing; after a play that wasn't a pass, 21 of 154 fell far short.
Read one by one, most were a creature cast that would be cast anyway, and the look-ahead and the attack agreed.

The one that didn't: the look-ahead had a player dead to Heliod and two fliers, 18 at 16 life, with five untapped
creatures who blocked nothing. **v1's chump to stay alive added up only the attackers it could block**, so two fliers it
couldn't went uncounted and it read 6 coming. v1's blocks stand in for every defender in v2's look-ahead, and are its
own when its clock runs out. Fixed: everything attacking it is counted (`controller.ts`, `coming`;
`bot-chump-fliers.test.ts`). Benched against the morning's build: 25.9% ± 2.6 over 54 full tables, even at 25; people's 675 turns replayed, three better and three worse.

## 2026-12-17 — Plays a rule threw out

Status: **one rule wrong, fixed**; the rest hold. The user: "Start with the vetoed plays". Five of the two days' faults
had been a good play scored and then refused, so every refusal was logged over 61 random-deck games: the twenty-odd
rules that drop or hold a play fired 15,441 times in 102,122 windows. 1,368 of the plays dropped were worth four points
or more over passing by a plain rollout; 378 were made later, and 159 never were before the seat's next turn, under
three a game.

| Rule | Fired | Costly, never made | Verdict |
|---|---|---|---|
| Mana kept for the main phase (`holdsManaForMain`) | 6,076 | 93 | Right: the main phase spent it, three lands idle after in 2 of 51 |
| Wasted now (`wastedNow`) | 4,693 | 19 | Right: pumps and crews in the upkeep |
| A commander kept from a pinger (`holdsCommanderFromPinger`) | 152 | 18 | **Wrong**: it never read what the shot costs. Aetherflux Reservoir's 50 life, from players on 22 and 31, and Seismic Assault's land kept Toralf, Mirri, Brawn and Edric in the command zone for good. Now mana and a tap alone, and damage dealt as it resolves |
| Leaves us dead (`tapsIntoCrackback`) | 904 | 8 | Read: sacrifices of the blocker, right |
| A wipe held for combat | 36 | 3 | Held, then the mana went elsewhere after combat. Three in 61 games: left |
| The rest | 3,580 | 18 | X of nothing, removal at a small target, a pump of an opponent's creature: right |

## 2026-12-17 — Passes made on a tie

Status: **four kinds fixed**. The user: "check how often the bot passes because of a tie in random games and check if the
pass is actually correct". Over 64 random-deck games 3,923 of 14,837 passes at a searched window (26%) had another play
at exactly the same score. Most were made later that turn; 521 never were, about eight a game over four seats. One case
of each kind with a late chance, 168, went to four agents: **133 passes right, 22 wrong, 13 either way**. The right ones
are equips of the creature already wearing it, effects that end before they matter, and untaps of what is untapped.

| Wrongly passed up | Why it tied | Fix |
|---|---|---|
| A planeswalker's plus (Gideon from 4 to 10, Wrenn, Jace) | It is killed in the swing back either way, so both lines end alike | After combat, a tie goes to the better board before the swing back (`BETTER_BEFORE`) |
| Rona's "{T}: Draw a card, then discard a card" | The free loot was kept from creatures at any time | A creature's is used at the end step before it untaps (`isFreeLootDue`) |
| Paradise Mantle, for nothing | A permanent counts what a card in hand does | `isFreeEquipmentDue` |
| (Equips where it already is: the largest group, searched for nothing) | Rule 701.3b | No longer a candidate (`equipsWhereItIs`) |

Left: a look at the top card for idle mana (Bucolic Ranch), Orb of Dragonkind, The Mind Stone's harness, one case each.
One "wrong" was the bot's: Prava's Soldier would have died to Night of Souls' Betrayal.

## 2026-12-17 — People's turns in the kept games, played by today's bot

Status: **seven causes fixed**; the rest read and left. The user: "read the recent live games", then "run against
all games on the machine" and "deploy opus or sonnet agents to compare moves". Of 1,086 turns people played in 299
kept games the bot plays 675 differently; nine agents judged each pair blind (`npm run games:turns`). **The bot's turn
was better 280 times, the person's 192, even 203**; blunders (3 of 3) were 6 the bot's and 19 the person's.

| The bot | Better | Why | Fix |
|---|---|---|---|
| Cast nothing with six lands and twelve cards, and discarded four (B793A-1 turn 25) | Its mana rocks | Norin the Wary is exiled by any spell until the end step; read while he was away, every cast left it dead to the swing back | The check is asked again of the board as the turn ends (`tapsIntoCrackback`) |
| On 3 life with nine mana, cast Neheb (NHUCG-1 turn 31) | Platinum Emperion | "Your life total can't change" wasn't in the swing back | `damageCantKill`, `combat-math.ts` |
| Looted away two of three Mountains on turn one (AES6Q-1) | Keeping them | Only the next land was worth more than an average card | `LATER_LAND`, `hand-worth.ts` |
| Discarded Blasphemous Act with eight creatures out (NT8LV-1 turn 23) | Casting it for {R} | Read at nine mana, out of reach; still discarded on that board, behind an engine | `costNow`, `hand-worth.ts` |
| Cyclonic Rift at a 2/2, twice (URAJ2-2) | Keeping it for the overload | The bounce rule compared mana values alone | `bouncesTooLittle` |
| Left Lightning Greaves on a Goblin Engineer (NT8LV-1 turn 15) | Feldon, the commander | Shroud was worth the same on anything | `GUARDED`, `features.ts` |
| Left Matzalantli's free loot unused (SMZK7-1) | Using it | One card for another is a tie, and a tie passes | `isFreeLootDue`, `controller.ts` |

**A win missed (NHUCG-1 turn 37), and the play it stood for** (the user: "Look into the burning away blockers for a lethal
attack line, as that is common strategy"). The bot cast Pathrazer of Ulamog where Soul Immolation for eleven cleared
every blocker. Thirteen boards of that play (`bot:probe -- clear-the-way`): plain removal, sweeps, a mass bounce and
Falter were found already, and five faults stood in the way of the rest, all **fixed**. (1) Blight's creature was the
first listed, in this game its own Platinum Emperion at 3 life. (2) A sweep of one player's creatures (Flame Wave) was
held for after combat as though it took ours. (3) So was an X sweep whatever the X. (4) And one that takes a small
attacker of ours but whose attack kills. (5) A kill scored less than crippling someone else, since the credit for what
an aimed spell takes was dropped when its player died (`aimedOutcome`'s `killed`). A kill with the blockers gone also
beats a plan to attack first and finish after. Of the 675 turns four change, all better, 123 points; the bot wins the game
on 42 of them, people on 28, and it misses two of theirs. This one is still missed: it takes Cursed Mirror as a second
It That Betrays after the wipe, three casts in.

Calls against the bot that were not faults, read on their boards: Sin held with nine lands up (it enters tapped, and the
swing comes first), Brash Taunter kept home (it is the blocker that keeps the bot alive), Invigorate on a Tifa that
couldn't attack (it saved her from a removal spell, which the turn lists don't show).

## 2026-12-17 — Decisions `bot:regret` takes back

Status: **two causes fixed**, the rest read and left. Twelve games of average decks, 240 decisions, each
answer played on over 24 reshuffled deals; "better" is the gain in the chance of winning.

| The bot | Better | By | Why |
|---|---|---|---|
| The Necrobloom returned Braids with Dread Return (turn 40) | Aftermath Analyst, and fifteen lands back under landfall | 75% ± 7 | The turn plan had found it, and the safety check refused it. **Fixed**: a trampler is held by every spare blocker, what ends with our turn isn't in the swing after it, and a line is safe if the board it ends on is |
| Muldrotha, on 7 facing Emrakul, cast Sol Ring and Swiftfoot Boots | Spore Frog, from the graveyard | 40% ± 9 | A fog on a permanent wasn't in the swing back. **Fixed** for those that cost no mana (`freeFogs`) |
| Hakbal stayed home with five Merfolk | Attacking Terra | 17% ± 6 | Attacks on today's build |
| Caesar stayed home on 12 life | A 2/3 sent anywhere, for Caesar's and Adeline's triggers | 70% ± 9 | The attack leaves it dead if every opponent swings at it: refused outright. Right on average, so left (below) |
| Muldrotha kept Syr Konrad home | Attacking | 33% ± 9 | Dead only as scaled up for growth: refused outright. Left (below) |
| Oloro cast Sheoldred | Drogskol Reaver | 18% ± 7 | Not looked into |
| Hakbal cast Wave Goodbye | A Merfolk lord | 9% ± 3 | Close in the score too (−19.7 to −20.0) |

**The refused attacks, judged as a kind** (2026-12-17; the user: "Look at the cautious attacks"): the 84 dangerous attacks
a bot without the rule would have made, in 135 games, each played out both ways over 16 deals. The refusals are
right where the board as it stands is deadly and cost nothing where only growth would make it so, so the rule stays
(`docs/bot-methods.md`, "Tried"). Caesar's and Syr Konrad's were the unlucky side of it, not a fault.

After the fixes, two short runs on 32 other average decks (60 decisions, 5 deals, 16 to confirm, six turns on):
five doubtful, none confirmed. They are too small to say the rate fell: the first run had 8 in 240.

## 2026-12-16 — The top commanders' average decks: seven misplays

Status: **fixed**, all seven, 2026-12-16 (what each fix is stands under the table). Twelve games of EDHREC average decks read turn by turn, and each of the
thirty-one suspects played on from the spot both ways, over eight or fourteen shuffles, by v2 in every
seat. The figure is how much better the other choice did, in evaluation points, with its standard error.
Two are scenarios; five are kept as exact positions in `captures/` (this PC only), and each now
comes out right.

| The bot | Better | By | Why |
|---|---|---|---|
| Hearthhull cast God-Eternal Bontu with 19 lands and sacrificed nothing | Five tapped lands, five cards (two life a land from its commander) | 103 ± 32 | "Any number" is asked as three answers: the default's, none, and all |
| Cloud discarded Clifftop Retreat, its only red source, with three red cards in hand | Fighter Class | 25 ± 11 | A land kept is worth the same whatever colours it makes (`qualityOf`, `hand-worth.ts`) |
| Kaalia's bot killed a 1/5 Ms. Bumbleflower on four lands | Casting Kaalia, with Sephara in hand | 24 ± 9 | What her attack brings lies past the rollout's end |
| Fire Lord Azula stayed home with Mothman's side empty | Attacking | 20 ± 10 | Damage to a player who isn't the strongest scores 0, a tie, and a tie stays home |
| Vivi aimed Pongify at its own Storm-Kiln Artist | Keeping it | 10 ± 5 | `removesTooLittle` held back every opponent's creature and doesn't read our own, the one target left |
| Sauron cast Dark Ritual in its upkeep with nothing to spend it on | Keeping it | 5 ± 3 | The rollout passes our whole turn, so it discards to hand size, and burning the ritual seems to save a better card |
| Hearthhull held Famished Worldsire from turn 29 to its death on 40, with 16 to 22 lands | Casting it, the scenario "casts Famished Worldsire to eat its spare lands" | 75 ± 46 for twelve lands, 38 ± 35 for eight, judged at turn 37 with the seat dying in nearly every line | `devourPicks` eats tokens, never a land, so each look ahead sees a 0/0 that dies |

**Looked wrong and weren't**: Isshin's Generous Gift on Hare Apparent, Ashling's Farseek before its commander,
and Kenrith's 10/10 attacking into eight blockers (staying home was 48 ± 24 *worse*); and Cloud's Ultimate
Magic: Holy in its upkeep, read from the code (it saved 10 damage; the seat died in every line either way).
**Settled later** (2026-12-16, thirty shuffles each way on that day's build; `bot-average-deck-suspects.test.ts`):
Shanid reanimated over Sheoldred was wrong (64 ± 19), and so was Saw in Half on an opponent's Nekusar (47 ± 17,
never worse), and very likely Feed the Swarm on Fevered Visions beside its own Sheoldred (21 ± 10): all three
fixed. "Whenever an opponent draws, they lose 2" had read as nothing (`punishRate`, `features.ts`) and "whenever
you play a legendary card, draw" as a card every round; a copy left behind had none of the record of what it
copies (`replacedBy`), and such removal is now held from opponents (`leavesCopies`); and an engine everyone draws
from is worth something to whoever punishes drawing (`drawsPunished`). Vampiric Tutor discarded beside two mana
rocks and nine lands couldn't be told either way (23 ± 34); it now throws a rock, which is a surplus land by
then. Ashling evoking Shriekmaw before her commander is close to even (6 ± 4) and left.
**No difference found**: Chaos Warp on a Talisman, Force of Negation on Relic of
Sauron, An Offer You Can't Refuse on Propaganda, Ghostly Pilferer's discard. Several more died in every line,
so playing on said nothing.

- **Fixes**: Worldsire, the stand-in's devour takes spare lands. Bontu, "how many?" is compared between
  none and all (`how-many.ts`) and scored halfway between the board as it leaves it and a turn passed out
  (`byHalfSpent`): the cards drawn are guesses no plan may use, and over a hand of seven they counted as
  discarded. Cloud, a land read for what to keep counts the cards only its colours pay for (`unlocks`,
  `hand-worth.ts`); it now throws Bonders' Enclave, better on 8 of 14 shuffles and worse on 2 (9 ± 10).
  Judged again the Fighter Class discard was worth 12 ± 10, not 25. Kaalia, half of the best creature her
  next attack would bring (`brings-in.ts`). Azula, an attack found to be nobody is searched once more where
  an opponent is open, with each life taken worth a little (`CHIP_DAMAGE`). Vivi, removal on our own
  permanent that beats passing only for what casting it triggers is held (`removesOurOwn`). Sauron, a
  ritual in the upkeep that makes nothing castable isn't a move (`wastesRitual`).
- `bot-average-deck-misplays.test.ts`.

## 2026-12-16 — Defense of the Heart finds the best card and the next, not the best pair

Status: **fixed** 2026-12-16 (`bot/enter-together.ts`, with the synergy table in `bot/entrance-table.ts`; the
scenario "brings the commander in twice with Defense of the Heart" is gated). Found by playing the site
owner's Ureni deck to fifteen upkeeps and scoring every pair of creatures in its library.

- **Chose:** in the first, Utvara Hellkite + Broodcaller Scourge, 40th of 351 pairs; on none of the fifteen
  the best pair. **Right:** usually Hellkite Courser + Miirym (the user: "to double summon the commander and
  then double summon whatever creatures ureni finds"): the best of all pairs on ten of the fifteen over
  sixteen shuffles, by about twice the next.
- **Why:** fourteen playouts in all. Each single card was scored, not every one of them, and the best paired
  with the next two. Miirym alone is worth little, so she was never the next. And one shuffle was played a
  pair, where what two Urenis find in eight cards each is worth more than the difference between most pairs.
- **Fix:** twelve measured alone, pairs built from that and from what a card's row says of another (Miirym is
  worth a second one of whatever enters), swapped while there is time, the leading ones averaged over five
  shuffles. Now the best pair on thirteen, inside the same second.

## 2026-12-15 — The user's Liliana game: five misplays

Status: **fixed**, all five, 2026-12-16. Kept game 352VY-1 (`games/2026-12-15/352VY-1-2243830032.json.gz`,
39 turns). The user led Liliana the Repentant and played to turn 17; a bot played the seat from
there and won. The user reported "several big misplays" and no more, so these are what reading every
bot's turns turned up, each put back to the build of 2026-12-16, which still made all five. The one
they had in mind is 3.
`npm run game:replay -- <file> --log` has the whole game.

**1. Tapped every creature to station a land that stayed short (turn 25, the user's seat)**

- **Position:** 26 life; Jhoira 4/5, Nighthowler 4/4, Liliana 2/2 and Millikin; Susur Secundi, Void
  Altar with no counters, which needs twelve; three opponents with creatures.
- **Chose:** Jhoira, Nighthowler and Liliana tapped for ten counters, then Millikin for mana with
  nothing to spend it on.
- **Then:** nothing could block, and it was on 14 life by its next turn. The twelfth counter came on
  turn 33 and the ability was never used.
- **Why:** three things. A tapped blocker cost half a point (`untappedCreatures`) whatever it would
  have stopped, and the guard that looks at the swing back (`tapsIntoCrackback`) speaks up only when
  the swing is lethal. Nothing said which creature was tapped: both bots left it to the engine, which
  takes the newest and then the oldest. And a threshold reached was worth no more than the counters.
- **Fix:** `blocksGivenUp` charges a tap for the attacks it lets in, played out (`openedUp`): each
  opponent attacks with what it safely can, with the creature home and without, and half the
  difference is the price. On that board Nighthowler and Liliana cost nothing while Jhoira is home,
  and the three together 22 points. The bot names the creature it taps (`withTapChoices`): to
  station, the one that lights the next symbol by itself, else the most power that isn't the best
  blocker (`stationPick`). With the next symbol out of reach this turn, a creature that can attack
  does that first (`holdsStationForCombat`): the counters are as good after combat. And each station
  symbol lit counts for three counters more (`LIT`, `features.ts`).
- **Now:** Nighthowler and Liliana attack two open boards and Jhoira stays home. Played on with v2 in
  every seat, the round ends on 22 life instead of 14. Cryptbreaker's draw waits for the end of the
  turn before ours.
- **Cost:** only where such a cost is on offer: 12 boards a decision at most, half a second more on a
  wide one. Every step of every planned line charged by itself took five times as long.
- **Also dropped:** each kind of creature tried as a move of its own. It took the search's simulations
  from the turn's other plays, and tapped four 4/4s before combat that had nobody to stop them
  (`bot:judge --kind priority`, six games: 4 better, 10 worse).
- **Tried first, and dropped:** the price by the block arithmetic (`crackback`). There a 0/1 that can
  chump stops as much as a 4/5 nobody attacks into, so the big creatures read as free to tap. It is
  kept for another player's turn and for when there is no time to play the attacks out.
- **Scenario:** "does not tap every creature to station toward a band still out of reach", gated.

**2. Blocked with a creature that was already nearly dead (turn 30, the user's seat)**

- **Position:** Narset's third combat of the turn, Combat Celebrant (4/1) attacking. Vein Ripper 6/5
  had taken 4 blocking in the first; Darksteel Angel (indestructible) stood untapped beside it.
- **Chose:** blocked with Vein Ripper, which died. The Angel would have killed the Celebrant and
  lived: -81.3 by the bot's own score, against -95.4.
- **Why:** two faults. v1's blocks read lethal damage off toughness and not what was left of it, so
  the Ripper read as living. v2 started from v1's blocks and added a blocker or took one off; it never
  traded one for another, and taking the Ripper off scored worse (-97.1) than leaving it.
- **Fix:** the bots' combat reads what is left of a creature this turn (`combatCreatures`' `thisTurn`;
  v1's `lethalDamageLeft`), and a later turn's swing still reads it whole. The block climb swaps a
  blocker for another and moves one to another attacker.
- **Wider than it looked:** the swap was missing with nothing damaged too. With an Air Elemental and a
  deathtouch 1/1 in front of a 6/4, v2 traded the Elemental at 8 life and at 20.
- **Judged** (`bot:judge --kind blocks`, 18 games): 9 of 118 block decisions differ, 4 better, 1 worse
  by 1.1, 4 even; +29 points and 19 life. A first version lost 40 points on one turn: a step of the
  climb simulates its eight likeliest changes, and with an indestructible attacker read rightly the
  block on it ranked ninth. The best block on each attacker with none is now always among them.
- **Scenarios:** "blocks with the creature that lives, not the one already damaged" and "trades a
  deathtouch 1/1 for a 6/4, not the 4/4 beside it", gated.

**3. Cast Mausoleum Secrets with nothing to find (turn 21, the user's seat): fixed 2026-12-16**

- **Position:** five untapped lands, Victimize and Mausoleum Secrets in hand, Nighthowler and Millikin
  in the graveyard, Liliana out (each other creature entering mills two).
- **Chose:** Victimize on both, sacrificing a 4/3 token, then Secrets with no creature card left in
  the graveyard. It found nothing.
- **Right:** Secrets first, with the two creature cards still there to count, or held: it's an instant,
  and the graveyard fills.
- **Why:** the turn was planned over cards dealt for the plan, where Liliana's mills turned up three
  creature cards and Secrets found Stitch Together. The real ones turned up none, and
  `continueTurnPlan` still played the step: it checked the board, our hand, life and mana (`boardKey`)
  and not our graveyard. Asked afresh at that window, v2 passes. The one lucky deal wasn't to blame,
  as this entry first had it: planned on twelve deals, v2 casts both cards on every one, Secrets first
  where the mill misses.
- **Fix:** our graveyard is in `boardKey`, so a mill that comes out otherwise is searched again, as a
  draw already was. And a search with nothing in our library it could find is left alone by what acts
  without playing the move out (`bot/empty-search.ts`): v1, v2 when its clock runs out, and the
  shortcut that cracks a fetch land.
- **Siblings:** nine cards that count the graveyard, each behind Stitcher's Supplier on eight deals with a
  mill that misses: cast into an empty graveyard 29 times in 72 before (Necrotic Wound, Boneyard Wurm,
  Secrets, Traverse the Ulvenwald), 8 after, all Traverse, which finds a land all the same. Twenty-two
  tutors and fetches with nothing to find: v1 made 17 of them, and v2 cracked Evolving Wilds and
  Windswept Heath; none now, but for v2 climbing Yisan's verse counters.
- **Scenario:** "does not play a plan's tutor once the mill it counted on has missed", gated.

**4. Cast Aetherize with nothing attacking (turn 34, Narset)**

- **Chose:** Aetherize in its own second main phase, after its combat. It returned nothing.
- **Why:** its board outlasted the clock, so it played the rule-based bot's cast, and v1 cast what it
  could. Given time, v2 passes. v1 did the same with Fog, Holy Day, Settle the Wreckage, Comeuppance,
  Spore Frog and more: in its own main phases, in an opponent's upkeep, for an attack on someone else,
  for a 3/3 at 40 life, and after the damage was dealt. Rare on the site: 6 of the last 80 kept games
  have any cast made that way.
- **Fix:** `combatOnly` (`effect-worth.ts`) reads off a definition whether an effect does nothing
  without a combat and what it waits for there, and both bots leave such a one alone until a creature
  attacks (`wastedNow`). v1 keeps a fog for an attack on us worth a third of our life, and a rally for
  our own (`waitsForAttackOnUs`).
- **Scenario:** "does not cast Aetherize with nothing attacking when the clock runs out", gated.

**5. Hid a land under Mosswort Bridge (turns 7 and 35, Animar)**

- **Chose:** Command Tower, over Gadrak, the Crown-Scourge, Kodama's Reach and Farseek. The free
  card on turn 35 was a land drop.
- **Why:** a card exiled face down is nothing to the evaluation, so the four picks scored the same,
  and the tie went to v1, which picked as if the card were going to hand: with lands still wanted, the
  land. With two lands out it hid a land under all eleven hideaway cards tried.
- **Fix:** the pick goes by what the source will do with the card (`bot/exiled-for-later.ts`), and v2
  takes it unsearched. The same for imprints: v2 cast Isochron Scepter, Summoner's Egg and Semblance
  Anvil and put nothing under them, seeing only a card lost from hand.
- **Scenarios:** "hides a spell under Mosswort Bridge, not a land" and "puts a spell under Isochron
  Scepter", gated.

Seen and not recorded as wrong: Dread Return's three creatures for Darksteel Angel (which kept the
seat alive at -5 life, and it won); Narset's commander sent into two untapped fliers on turn 30 (today's bot sends
it elsewhere); Narset exerting Combat Celebrant on turn 26 for a combat it then attacked with nobody in.

## 2026-12-15 — Captain N'ghathrod taps two blockers to mill a few cards, and dies by one

Status: **fixed 2026-12-19** by the tap guards `deadTogetherGuard` and `nearlyDeadGuard` (`COMPLETED.md`, "Read as dead
anyway, blockers tapped for mana"); this position was not replayed, and `EvalBotOptions.nearlyDead` stays built
and off (deleted 2026-12-24). From ten pods of decks people
played on the site (`bot:losses`, seed 2, turn 43).

- **Position:** 6 life, three opponents' boards that together are lethal whatever stays home.
- **Chose:** tapped Phenax, God of Deception and Sludge Monster for small mills.
- **Right:** keep both up: no one board alone was lethal through them, and it died by one point.
- **Why:** as Bello below (2026-12-14): read as dead anyway, the tap guard protects nothing.
- **Likely fix:** `nearlyDead` charges what a tap or an attack lets through there too. Both boards
  play right with it, and so does `scripts/probes/taps.mjs`. Judged on own-turn moves over 17 games it
  changed three decisions, all even, so it stays off; the attacks' half was never judged.

## 2026-12-14 — Paid 24 life for cards down to 2, and died to the next ping

Status: **open**; a fix is built and off (the weight `lifeBrink`), judged below. From the wider
average-deck survey (the K'rrik / Kuja / Kynaios and Tiro / Leonardo pod of `decks:average --pods
25`, seed 1, count budgets; `bot:watch … --count --turns 20-23` reads it).

- **Position:** K'rrik's seat at 26 life with K'rrik, Vilis, Broker of Blood and Opposition Agent,
  seven cards in hand, in Kuja's draw step. Each Vilis activation ({B}, pay 2 life, the {B} two
  more life through K'rrik) is four life for four cards.
- **Chose:** six activations at its own Opposition Agent: 26 life to 2, 30 cards in hand.
- **Then:** Kuja's Wizard tokens pinged every opponent for the next noncreature spell, and it was
  out at the end of the following turn with those 30 cards.
- **Right:** stop with life to spare; the hand was already past seven and discards down.
- **Why:** below 15 a point of life is 1.5 (`life` + `lifeDanger`) and a card in hand about 2, at
  any total: the trade reads the same at 6 life as at 14. Nothing prices the last points, where any
  source of damage on the table is the game, and cards past the hand size are counted though they
  are discarded.
- **Likely fix:** `lifeBrink`, each point below 6 priced again. At 2 the probe board
  (`scripts/probes/life-payments.mjs`) stops at 6 life instead of 2. Judged at 2 on nine pods' own
  turns: two decisions differ, both worse. In one, Hearthhull's seat at 5 life kept the 2 life
  Infernal Grasp costs and died to the Goldspan Dragon it would have killed. Left at 0: the last
  points are worth spending on what is about to kill us, and a flat price can't tell.

## 2026-12-14 — Read as dead anyway, tapped two of its five blockers for mana

Status: **fixed 2026-12-19** by the tap guards `deadTogetherGuard` and `nearlyDeadGuard` (`COMPLETED.md`); the game
no longer reaches this turn to replay it, and `nearlyDead` stays built and off (deleted 2026-12-24). From the EDHREC average-deck survey (pod 2, Baylen / Bello / Caesar /
Chatterfang average decks from `decks:average`, seed 1, count budgets; `bot:watch … --count --turns
26-29` reads it).

- **Position:** Bello's seat at 27 life with five creatures (Goblin Anarchomancer, Bello, Eidolon of
  Blossoms, Birds of Paradise, Sanctum Weaver cast this turn under Lightning Greaves), in front of
  Baylen's thirty-odd Rabbits and Hares.
- **Chose:** after combat, tapped the Birds and the Weaver for mana for Big Score and Hedron Archive.
- **Then:** Baylen's seat attacked it three turns on with everything (the other two seats did not
  attack it in between, and its creatures stayed tapped: the attack came before its untap). Three
  blocks, and it was out; `bot:losses` reads it alive with the two home.
- **Right:** cast what the lands and the artifacts pay for and keep the two creatures up.
- **Why:** at every move of the turn the crackback reads the seat as dead to Baylen's board whatever
  stays home, at no margin too (25 to 29 through at 27 life, the estimate's paranoia over the
  count). Dead anyway, the tap guard (`crackbackGuard`) has nothing to protect and a creature's mana
  is free. The reading was a point or two out, and where it is that close two chump blocks are the
  difference.
- **Likely fix:** the tap guard's sibling of "no race for nothing" (`racesForNothing`,
  `attackersSearched`): dead to one opponent's whole swing, a tap that lets more of it through is
  free only if the estimate is right, so charge it where the margin is a blocker or two. Not built:
  one loss in the survey's eight pods, and the same band `dangerHold` works in for attacks, so its
  judge comes first.

## 2026-12-14 — At 15 life in front of 30 power, attacked for 1 with its only flying blocker

Status: **open**; a fix is built and off (`EvalBotOptions.dangerHold`), judged below. From the
random-deck survey (pod `random:501,random:502,random:503,random:504` seed 1, count budgets;
`bot:watch … --count --turns 51-53` reads it; the turn-51 board is a `--snapshot-at 51` away).

- **Position:** three players left. Bilbo's seat at 15 life with Glider Kids 2/3 and Hushbringer
  (1/2, flying, lifelink), casting Losheel and its commander this turn. Kibo's seat: Realmwalker 7/8,
  Chomping Changeling 6/7, Goldspan Dragon 4/4 flying, Hoard Hauler, two more. Kilo's: Toothy 7/7.
- **Chose:** attacked Kibo's seat with Hushbringer: 1 damage, 1 life.
- **Then:** Kibo's seat attacked with four: three blocked (every blocker died), the Dragon and 3
  more through, 14 to 7. Kilo's Toothy attacked for exactly 7. Hushbringer was tapped for both, the
  seat's untap step never having come between.
- **Right:** keep it home: it blocks the Dragon (14 to 11) and then chumps Toothy.
- **Why:** with everything home the plain crackback (`crackbackLethal`) reads the board as safe and
  the cautious and scaled ones as lethal, so `attackersSearched` sorts attacks by the plain one
  alone (the cautious one would call every attack lethal). By it the Hushbringer attack is safe, and
  it scores a point of damage and a point of life over staying home. Nothing prices the blocker
  between "safe" and "dead": two opponents' swings in a row, the first killing the blockers the
  second needed, is what the cautious reading sees and the plain one doesn't.
- **Likely fix:** `dangerHold`: in that band (holding back lethal by the cautious or scaled reading,
  not by the plain one), an attack's score loses the price (`lifeCost`) of what the cautious
  crackback lets through beyond what it does with everything home. On the turn-51 board the seat
  then attacks with nothing. Over 30 judged games three attacks differ: this one better, one 2.9
  points worse, and one where holding back lost the game (Maralen at 6 life; the attack it gave up
  removed the seat that killed it). Left off.

## 2026-12-14 — Returned its last lands to hand to bounce one creature for a turn

Status: **fixed** 2026-12-21, in two halves (`comingBack`, then `landsReturned`). From the random-deck
survey (`bot:hunt`, pod `random:501,random:502,random:503,random:504` seed 1, count budgets;
`bot:watch … --count --turns 30-36` reads it). Probe board "three lands are not returned to hand to
bounce one attacker for a turn" (`scripts/probes/lands.mjs`).

- **Position:** Kilo's seat at 40 life with four lands, Thran Dynamo, Arcane Signet and Soratami
  Mirror-Mage ("{3}, Return three lands you control to their owner's hand: Return target creature to
  its owner's hand"), its commander uncast in the command zone.
- **Chose:** on turn 30, as Kibo, Uktabi Prince (a 3/3) attacked it, paid the cost to bounce it:
  four lands to one. On turn 36, back on three lands, paid it again in Gandalf the White's upkeep to
  bounce that commander: no lands and eight cards in hand, seven of them lands.
- **Then:** both creatures were recast the next turn. The seat cast nothing more for seventeen turns.
- **Right:** pass. A 3/3's attack at 40 life, or a commander for one turn, is not worth three turns
  of land drops.
- **Why:** two things, measured on the turn-36 board (pass -107.5, activate -99.9). The evaluation
  prices the three lands at `lands` 4.5 each on the battlefield and `hand` 2 each back in hand, so
  -7.5 for the lot, though one land is played a turn and the hand already held four. And the bounce
  is scored as a removal: the playout ends with the turn, so the creature's 13 points (and the 4
  commander damage it would have dealt) are gone and its recast is never seen.
- **Fix:** a bounced permanent its controller can cast again keeps about half its worth
  (`comingBack`, `bot/coming-back.ts`), and each of our lands a line returns to hand, behind the first
  there, is worth a point less while the board wants lands (`landsReturned`, `bot/lands-back.ts`).
  Built first as `spareLands`, on every land in hand behind the first: at -2, before the other half,
  the survey's eight pods judged mixed (one better by 122, three worse by 61 together) and the probe
  board still failed; at -1 with both it passed, but a land drawn counted too, and the gate's draws on
  libraries of lands were turned down, a free Ancestral Vision among them.

## 2026-12-11 — On 4 life, raced for 19 short because the blocker in hand wasn't counted

Status: **fixed** 2026-12-11 (`blockersInHand`, `combat-math.ts`: during our own combat the swing back counts the creature cards in hand our untapped mana can cast; the scenario gates; found by a random-deck hunt: `bot:hunt`, pod `random:81,random:82,random:83,random:84`
seed 1, count budgets, turn 53; `bot:watch … --count --turns 53-54` reads it while the bots play that
seed the same way; the decks are kept in `engine/.scratch/random-decks/`). Training scenario "on 4 life,
two players left, keeps its two big blockers home when their attack can't kill" (gate).

- **Position:** two players left. Rishkar's seat at 4 life with Contaminant Grafter (23/23, trample),
  Rishkar, Peema Renegade (10/10) and Prize Pig (4/7), Setessan Champion in hand and the mana for it.
  Spider-Rex's seat at 24 life: Spider-Rex 6/6, Ruins Recluse 7/7 and Ezekiel Sims 3/5 tapped from its
  attack, Rib Cage Spider, Solemn Simulacrum and Penumbra Spider untapped: 21 power to swing back.
- **Chose:** attacked with the Grafter and Rishkar. Three chump blocks, 19 through: Spider-Rex's seat
  on 5. Then Setessan Champion after combat.
- **Then:** Spider-Rex's swing (20 power, Penumbra's token among it) into Prize Pig and the Champion:
  5 through, and it was out.
- **Right:** hold both back and cast the Champion: four blockers take the four biggest attackers, 3
  come through, and it lives on 1 with a 23/23 trampler for next turn.
- **Why:** the attack check (`attackersSearched`, `eval-bot.ts`) reads the board held back as dead
  anyway (`deadAnyway`, even at no margin: three blockers against six attackers let 5 through at 4),
  and dead anyway it races. The swing back (`swingBack`, `combat-math.ts`) counts the blockers on the
  battlefield only: the Champion, castable from hand in the second main phase, is not one.
- **Likely fix:** count as blockers, in the held-back reading only, creature cards in hand that the
  untapped mana left after the attack can cast (the cheapest first, sorcery-speed ones included: the
  second main phase comes before the swing back), as `commandersToCome` counts an opponent's commander
  on its way back. It could make the bot hold back more on boards where it then casts something else
  with that mana; judge it with `bot:judge --kind attacks`.

## 2026-12-10 — Riot's counter on four Dragons at once, when their haste together finished a second seat

Status: **fixed** 2026-12-10 (`eval-bot.ts`: each riot answer is played out as the answer to every riot asked after it in the playout, `DecisionRolloutController.riotWord`; the scenario is gated; from the live board v2 now takes haste on three of the four and puts out Player 1's seat that turn as well). Reported by the user from a live game (room NCCSY, all four seats bots, kept game
`games/2026-12-10/NCCSY-1-3709003872.json.gz`, turn 30, the Surrak seat, Ureni of the Unwritten's
deck). Today's build answers the same at every riot question of the game. Training scenario "takes
riot's haste on every creature a spell puts in when their attack together wins" (reads wrong: the
counter).

- **Position:** precombat main, Rhythm of the Wild out; Last March of the Ents puts Broodcaller
  Scourge, Atarka, World Render, Old Gnawbone and Hellkite Tyrant in at once, each asked riot's
  "+1/+1 counter or haste". The Ur-Dragon's seat was on 4 and already dead to the attack that came.
- **Chose:** the counter, all four times (and on Hellkite Courser in the upkeep).
- **Right:** haste. Played out from the live board with v2 in every seat, haste on all four also puts
  out Player 1's seat (18 to -8); with the counters it lives on 4.
- **Why:** each riot question is searched alone (`decisions/choose-creature-type.ts` lists both
  words; v2's `bestDecision` plays each out to the end of the turn). In both playouts the seat on 4
  dies anyway, and the rollout's attack sends the one hasty Dragon at it too, where it adds nothing
  and ends the turn tapped; the counter stays. Counter 103.3 against haste 102.3 on the first Dragon.
  What only the four together do, no one question sees.
- **Fix (likely):** answer riot for every creature entering in one event together: where several
  riot questions come from one event, play out "haste on all of them" against "the counter on all"
  once, and give each the winner. Or let the rollout's own attack aim past a player already dead
  (that is the attack planner's question too, so more reach). To watch: riot cards in the sample decks
  (Rhythm of the Wild decks), and the two gated riot scenarios.

## 2026-12-10 — Defense of the Heart puts in one creature of "up to two"

Status: **fixed** 2026-12-10 (`eval-bot.ts`'s `freeGain`: a free "up to N" gets `GAIN_STEPS` more playouts to grow its best single card, and is topped up to `max` with the next best cards for nothing when the search runs out; the scenario is gated; at the live position v2 now takes Hellkite Courser + Marang River Regent). Same live game (NCCSY, turn 30 upkeep, the Surrak seat). Today's build answers
the same. Training scenario "takes two creatures with Defense of the Heart from a library full of
them" (reads wrong: one Shivan Dragon).

- **Position:** the trigger offered 22 creature cards, up to two, onto the battlefield.
- **Chose:** Hellkite Courser alone. **Right:** two, Hellkite Courser and another.
- **Why:** v2 searches the candidates `decisions/choose-from-zone.ts` lists: every legal-sized subset,
  smallest first, capped at `MAX_DECISION_CANDIDATES` (32, `bot/decisions.ts`). Taking none and the
  22 single cards use 23 places, so only nine pairs are listed, each with the one top-ranked card.
  v1's pair (Ureni, the Song Unending + Utvara Hellkite) is the baseline; the single Courser beat it
  in the playouts, and a pair with Courser in it was never tried.
- **Fix (likely):** for a choice that only gains (cards onto our battlefield or into our hand for
  free, no cost or loss attached), list the largest subsets first, or build pairs from the best
  singles, so "Courser and the next best" is among them. To watch: tutors with "up to" counts, and
  any choice where taking fewer is right (exile as a cost already ranks the other way).

## 2026-12-10 — The Hearthhull seat sacrifices six lands to Zuran Orb at 18-26 life

Status: **fixed** 2026-12-10 (`features.ts`'s `lifeAtWill`: `threat` counts life the seat can gain at will for no mana as life it already has, so cashing it in early no longer lowers `threat`; the scenario is gated; at the live game's six sacrifices v2 now passes at five, and gives its last land in an opponent's upkeep only where the playout has that opponent attacking it). Same live game (NCCSY, from turn 21, the seat named Korvold playing Hearthhull, the
Worldseed; Hearthhull never came out, so no land drained anyone). Today's build answers the same at the
first three. Training scenario "keeps its lands rather than sacrificing them to Zuran Orb at a healthy
life total" (reads wrong: activates the Orb).

- **Chose:** four lands in one turn (21) at 18, 20, 22 and 24 life, six lands to two over the game.
  v1 passes. **Right:** keep the lands; 2 life at 18 isn't worth one.
- **Why:** the search scores one sacrifice above passing. The land costs `lands` (4.5); the 2 life
  gains `life` (1) and also lowers `threat` by 3 (subtracted: the opponents' power that could hit us,
  scaled by `THREAT_LIFE`/life, `bot/features.ts`; 34.4 to 31.4 on that board); and the land in the
  graveyard counts as castable (`graveyardCastable` +1: Ramunap Excavator was out). Net +0.55. The
  next sacrifice is searched again from the board the last left, and wins again.
- **Fix (likely):** `threat` is a whole-game worry read at the end of one turn: gaining life that
  doesn't change whether we live through the next swing shouldn't be paid for in lands. Either read
  life gain's drop in `threat` only where the swing back would otherwise kill or nearly kill us, or
  make a sacrificed land cost what it does for the rest of the game (the mana it would make, past
  `lands`). And a graveyard land counts castable only with a land drop left to play it. To watch:
  lifegain payoffs and the "chump for life" scenarios that `threat`'s scaling was built for.

## 2026-12-10 — Kodama of the West Tree, double-blocked, kills the Goblin token and leaves Ironwill Forger

Status: **fixed** 2026-12-10 (`controller.ts`'s `worthiestKills`, in `HeuristicBotController.assignCombatDamage` so v2 and the rollout seats have it: where the damage can't kill every blocker, lethal to the set worth the most by `blockWorth`, a knapsack over the damage; the standard split everywhere else; `test/bot-damage-split.test.ts`; the scenario is gated). Reported by the user from a live game (room BFX2V, their own seat played by a bot
all game, turn 33; the exported log and the replay kept in it). Today's build answers the same.
Training scenario "kills the blocker worth more when its damage can kill only one" (reads wrong:
2 to Ironwill Forger, 1 to the Goblin token).

- **Position:** the bot's Kodama of the West Tree (3/3) attacks alone and is blocked by Ironwill
  Forger (3/3) and a Goblin token (1/1). It is asked to divide Kodama's 3 damage (rule 510.1c: any
  division among the blockers is legal).
- **Chose:** 2 to the Forger, 1 to the Goblin. The token died, the Forger lived, Kodama died.
- **Right:** all 3 to the Forger. Kodama dies either way; one answer takes a four-mana 3/3 with it,
  the other a token.
- **Why:** no bot chooses this. `AutomaticController.assignCombatDamage` (`engine/src/controller.ts`)
  is the answer v1 and v2 both inherit, nothing under `engine/src/bot/` overrides it, and it is the
  engine's standard split (`standardAssignment`, `engine/src/combat/damage.ts`): lethal damage to
  the blockers cheapest to kill first, as many as the damage reaches, and what is left on the next
  one. Lethal was 3 and 1, so the Goblin's 1 went first and the 2 left, short of the Forger's 3, were
  put on it for nothing. Both answers kill one blocker: the split counts kills and never asks which.
  The bots' blocks already assume the opposite. `gangLoss` (`controller.ts`) prices a double block at
  the worth of the best blocker the attacker can kill (`blockWorth`: the Forger 11, the token 7), so
  the defending side plans for a sharper attacker than the bots are.
- **Fix (likely):** the bots' own answer, in `HeuristicBotController` so that v2 and the rollout
  seats (`CombatRolloutController`) get it: kill the blockers worth the most by `blockWorth` whose
  lethal damage fits in what there is to assign (two blockers: `gangLoss`'s own choice; more: a
  small knapsack over the damage), a blocker lethal damage won't destroy or no damage reaches
  (`damageProof`) worth nothing, then the standard split's rules for the rest (trample over only once
  every blocker has lethal). The engine's automatic split and the page's damage bar keep
  `standardAssignment`. To watch: every rollout's fights divide the same way, so attacks into a
  possible double block are judged differently (the gate, `bot:judge --kind attacks` and `--kind
  blocks`); an attacker blocked by a woken token stack has hundreds of blockers and must stay cheap.

## 2026-12-10 — Hythonia's seat blocks the 2/2 and takes 8 from a menace Ultimecia at 8 life

Status: **fixed** 2026-12-10 (v1's chump step in `declareBlockers`, `engine/src/controller.ts`: a
lethal menace attacker short of free blockers takes blocks made for value off attackers dealing less;
the scenario is gated; `bot:judge --kind blocks` over 9 random-pod games, 97 decisions, none differ, so
narrow). Found by a random-deck hunt (`bot:hunt`, pod `random:29,random:30,random:31,random:32` seed 1,
count budgets, turns 42-43; `bot:watch … --count --turns 42-43`; the decks are kept in
`.scratch/random-decks/`, seeds 29-32). Training scenario "double-blocks a lethal menace attacker with
a blocker it would otherwise trade elsewhere" (read wrong: the 3/3 on the 2/2, the 6/5 through).

- **Position:** Hythonia's seat (dave) at 8 life, Masked Gorgon (5/5) and Universal Automaton (1/1)
  untapped, Hythonia and Infernal Medusa tapped from its own attack. Ultimecia's seat attacks it
  with Ultimecia, Omnipotent (8/8 menace) and Necroplasm (2/2).
- **Chose:** Masked Gorgon blocks Necroplasm; Ultimecia unblocked for 8: out.
- **Right:** both on Ultimecia: 2 through, the seat on 5 (checked by playing it).
- **Why:** v2's block climb starts from v1's blocks. v1 made no gang block on Ultimecia (the pair
  doesn't kill it), then the Gorgon's free block on Necroplasm, and its chump step, needing two for
  menace with only the Automaton free, skipped Ultimecia: moving a block already made was ruled out
  for menace. From there v2's pair needs the Gorgon back (two moves, each as dead), and the wide
  block it tries when the climb dies skips menace attackers. 7 simulations at four players.
- **Fix:** v1's chump step moves blocks made for value (on attackers dealing less, not required
  ones) onto a lethal menace attacker to make up the two; v2's climb then starts there.

## 2026-12-10 — Numa's seat taps out at 26 life, and three swings in a row finish it

Status: **fixed** 2026-12-09 (`crackback`'s cautious reading, `engine/src/bot/combat-math.ts`: a
blocker that dies blocking one swing is gone for the next, and a later kill shot is judged at the life
the earlier swings leave; calling a board lost keeps the older reading; the scenario is gated;
`bot:judge --kind attacks` over 12 games +517 points). Found by a random-deck hunt (`bot:hunt`, pod
`random:17,random:18,random:19,random:20` seed 1, count budgets, turns 31-34; `bot:watch … --count
--turns 31-34` reads it while the bots play that seed the same way; the hunt of 2026-12-09 flagged the
same pod at turns 51-52, before `commanderTax` changed the game). Training scenario "keeps a blocker
untapped when the three swings to come together kill it" (reads wrong: only Lotus Cobra home).

- **Position:** Numa's seat (carol) at 26 life on its own turn, with Numa, Joraga Chieftain, Arbor
  Adherent, Lotus Cobra, Yeva, Broodlord, Hulking Raptor and Briarknit Kami, Strength Bobblehead
  and six lands. Next to act: Tinybones (32 life, about 6 power), Abdel (37, about 7), Arno (41: six
  creatures, 19 power).
- **Chose:** paid Numa's {X}{X} with Arbor Adherent's mana among the rest (Numa 9/9), sent Numa
  and four more at Tinybones for 9 and no kill, kept only Lotus Cobra untapped.
- **Then:** Tinybones hit back for 4, Abdel for 3 (Cobra chumped and died), and Arno's 19 found no
  blocker: out from 19.
- **Right:** Numa home, or Arbor Adherent untapped: Adherent blocks one of Arno's 4/1s and the
  seat lives on 4. Nine damage to a player at 32 bought nothing.
- **Why:** the attack's crackback (`crackback`, `engine/src/bot/combat-math.ts`) counts the next
  opponent in full and the later two at `crackbackParanoia` (half), and a later one in full only
  when it kills alone (`crackbackKillShot`): Arno's 19 isn't lethal at 26. The players before
  Arno bringing the seat into his range isn't counted, and a seat tapped out after an all-out
  swing is the table's obvious target. Even at paranoia 1 the sum reads 19 through: home blockers
  are reused against every opponent, so the Cobra blocks all three swings though it dies to the
  first.
- **Likely fix:** a chump blocker counts once across the swings (the first opponent it can block),
  and a later opponent's kill shot is judged at the life left after the earlier swings at their
  weights, not at today's life. Risk: more caution everywhere, so judge it by `bot:judge --kind
  attacks` and the gate; "must not make the bot passive" is gated.

## 2026-12-09 — The only blocker sent out, and Rix Maadi Guildmage finishes the swing back

Status: **fixed** 2026-12-09 (`activatedReach`, `engine/src/bot/combat-math.ts`; the scenario is gated; not benched). Found by a random-deck hunt (`bot:hunt`, pod `random:9,random:10,random:11,random:12`
seed 1, count budgets, turn 35; `bot:watch … --count --turns 35-37` reads it while the bots play
that seed the same way). Scenario "keeps its only blocker home when Rix Maadi Guildmage's
three activations finish what the swing back starts".

- **Position:** Sauron's seat at 20 life with one creature, Fandaniel, Telophoroi Ascian (4/5,
  indestructible that turn from Endurance Bobblehead). Kaervek's seat at 38 life: Rix Maadi
  Guildmage ({B}{R}: target player who lost life this turn loses 1 life), Judith, the Scourge Diva
  and four more creatures, 17 power in all, tapped from their own attack, and six lands with a
  seventh to come.
- **Chose:** attacked Kaervek's seat with Fandaniel for 5.
- **Then:** on Kaervek's turn, a Judith ping (Anowon's sacrifice), the Guildmage three times, and
  17 through an empty board: out from 20.
- **Right:** keep Fandaniel home. It blocks the largest attacker and the seat lives; 5 damage to a
  player at 38 buys nothing.
- **Why:** the attack's crackback check (`crackback`, `engine/src/bot/combat-math.ts`) adds up
  attackers against the blockers left home and a flat 2 life for what it can't see
  (`crackbackMargin`): 17 + 2 is under 20, so the attack read as safe. Damage and life loss from
  abilities the opponent can pay for on its own turn aren't counted: `pingsOf` reads only triggered
  "each opponent" pings.
- **Fix:** the crackback adds each opponent's activated "deals N damage / loses N life" abilities
  that can name a player for nothing but mana and a tap: free ones once a permanent, the rest as
  often as its lands pay for, "who lost life this turn" only when the swing gets through. Not the
  margin: at 3 the scenario passed and two gated scenarios failed (381/383).
- **Left out:** an ability with any other cost or rider (a sacrifice, a condition, sorcery timing,
  X), and triggered pings on events an opponent can set off at will.

## 2026-12-09 — Kaheera recast for eleven mana into the Siege-Gang Commander that had just shot it

Status: **fixed** 2026-12-10 (see "Fix" below): the search sees the shot (2026-12-09), and
`commanderTax` at 2 a cast turns the recast down (2026-12-10, benched level). Found by reading a bot game on random decks (`random:1-4` as they were dealt
that day, live clock, turn 58; not a kept game, and the decks have since changed with the draw's
weights, so the scenario is the record). Scenario "doesn't recast Kaheera for eleven
mana into the Siege-Gang Commander that just shot it", gated since 2026-12-10.

**What happened:** Wort's seat had Siege-Gang Commander ({1}{R}, sacrifice a Goblin: 2 damage to
any target), two more Goblins, nine lands and Night of Souls' Betrayal, under which Kaheera, the
Orphanguard is a 2/1. Kaheera died on turn 54 (Harvest Pyre), was recast, was shot by Siege-Gang
on turn 57, was recast on turn 58 for eleven of its seat's twelve lands (its fifth cast) and shot
again before combat. Felidar Guardian (a 0/3 there, which the ping doesn't kill) and Vastwood
Animist stayed in hand, and the seat attacked with nothing.

**Why** (the board rebuilt and the search traced): every rollout of the cast ends at the next
untap with Kaheera still on the battlefield, -37.1 against -39.8 for Felidar Guardian and -44.1
for passing. The other seats in a rollout are v1, and v1 holding Siege-Gang never activates it at
a creature that has just come down (checked: a v1 Wort passes the whole turn), where the v2 seat
in the real game shoots it every time. So the search never sees an answer that is face up on the
table, and nothing remembers that the same ability killed the same card a turn ago.

**Fix** (2026-12-09, both halves; `engine/src/test/bot-standing-kill.test.ts`):
- v1 counts a kill: `activationWorth` adds a card (half for a token) when an ability's damage,
  aimed at an opponent's permanent, kills it. `effect-worth.ts` reads no targeted effect, so this
  was 0 and a sacrifice in the cost (-2) meant the ability was never used.
- A rollout's stand-ins use a standing kill: `CombatRolloutController` passed every priority
  window, so the "v1 never activates it" above was only half the reason. It now uses a
  one-target damage ability it controls on a creature the active player put down this turn, where
  the damage kills it and v1's arithmetic says yes (`standingKill` in `controller.ts`). A board
  with no such ability pays one scan of it.

**What's left:** with the shot in the rollout the recast scores -38.8, down from -37.1, and
Felidar Guardian -39.8, so it is still cast. The exchange isn't one-sided on the evaluation's
terms: the shot costs Wort's seat a Goblin and {1}{R} (in the game it ended up sacrificing
Siege-Gang Commander itself), eleven mana is worth nothing once the turn ends, and a fifth cast's
tax is half a point. `commanderTax` at 2 a cast (from 0.5) turns it down with the gate still at
383/383; that is a shared weight and wants a bench (`ab-bench`) before it moves.

**Benched and shipped** (2026-12-10): `bot:ab`, one seat at `commanderTax` 2 against three of the
build at 0.5, came out level at 25.2% [17.8, 34.5] over 102 four-player games, so 2 shipped and
the scenario gates (424/424). The same day the build with `standingKill` and `activatedReach`
against the commit before them came out level too: 25.7% [18.5, 34.5] over 112 games.

## 2026-12-08 — Muldrotha never sacrificed Lord of Extinction to Jarad for a two-player kill

Status: **fixed** 2026-12-08 (see "Fix" below). Kept game QYAYL-1 (all four seats bots), turn 28,
Muldrotha's precombat main, build 72c7e666b. Scenario "sacrifices Lord of Extinction to Jarad,
Golgari Lich Lord to kill both opponents this turn", gated since the fix.

**What happened:** Player 1 at 35 and Teferi at 34 (Xenagos out). Muldrotha had Jarad, a 29-power
Lord of Extinction, about 19 attackers and plenty of mana. Jarad's {1}{B}{G} sacrificing the Lord
puts both opponents at 6 and 5, and an attack split between them finishes both. Instead it
attacked Player 1 with everything (the Lord was chumped by Thraben Watcher), spent its mana on
Phyrexian Reclamation and Putrefy, and won only on turn 30. On turn 25 it had used Jarad to
sacrifice a 1-power Stitcher's Supplier.

**Why** (re-asked on the game's own build in a worktree, `.scratch/probe/kept/ask-at.mjs`):
- The live move was v1's: v2 ran out of its 1 s clock ("out of time" in the record).
- v2 with time also passes it over. The sacrifice is offered (`withSacrificeChoices` tries the
  biggest creatures first for an ability that reads the sacrificed one), but its playout attacks
  with v1's planner, whose `wideLethal` sends everything at the one player it can kill. So the
  sacrifice is scored as the same single kill plus the other opponent at 7, minus the Lord: 306
  against 335 for passing.
- At that point the evaluation prefers the Lord to the life: the last opponent's 28 life is about
  22 points (`life` 0.5 a point, plus 8 of `lifeDanger`). The Lord is about 50 of Muldrotha's own:
  its 28 power counted twice (`power` and `evasivePower`), plus toughness, a creature and mana
  value.
- In the scenario, six Bears and no blockers let the bot find the sacrifice and the split. Three
  blockers per opponent and twelve Bears bring back the live play: everything at one player, the
  Lord sacrificed after combat, the other opponent alive at 5.

**Fix:** v1's `wideLethal` (in `attackersFor`, which v2's playouts attack with) now splits a
swing when separate groups of attackers each kill a different player through their blockers:
players lowest life first, each given the fewest attackers that kill them, smallest first. One
kill still piles everything on. Its lethal check (`lethalCheck`) also counts a lifelink blocker's
power as life to cover. The scenario needed that: with only the split, Baneslayer Angel blocking a
Bear left bob alive at 5. Re-asked on the live turn-28 position, v2 now sacrifices the Lord
first, and its playout ends with both opponents dead.

## 2026-12-08 — Tymna's "pay 1 life, draw 1" declined at 35 life with two cards in hand

Kept game FQNSM-1, turn 21, postcombat main (all four seats bots, Tymna's deck). Live build
0ff717c20; today's build does the same, though the margin is a fraction of a point and the 1 s
clock flips it now and then.

**Why:** Eladamri, Korvecdal let the seat see its top card, a Swamp, so the trigger offered
exactly that Swamp. Both answers were played to the turn's end by `byTheTurnItLeaves`: paying
drew the Swamp and played it; declining left it on top, where the Silverback Elder trigger from
casting Esper Sentinel and Tana put it onto the battlefield for free. Either way the seat ended
with the same hand (Ohran Frostfang) and the Swamp in play. Paying bought one card deeper for
Silverback to dig, a further land on a board already past `landCap` (worth nothing), for 1 life.
Declining won by 0.28 points.

**Verdict: defensible, not changed.** A first guess blamed the seen card being valued as a
Swamp rather than as a fresh draw. Re-planning the drawn card as an unknown one (2026-12-08,
reverted) scored paying lower still (280 against 282.28). At the live clock it seemed to fix
the decision only because the second plan ran out the clock before declining was valued.

## 2026-12-08 — The December kept games: 64 screened, the 17 a person won read

Status: eight fixed 2026-12-08 (below); the rest open, one line each in BACKLOG "Bots". Not
live reports: `games:pull` brought 64 games of 2026-12-01..08; `bot:flags` screened every bot
decision (42,704; 5 flagged), and four reader agents read the 17 games a person won, each claim
re-asked of today's bot with `.scratch/probe/kept/ask.mjs` (their scratch in `.scratch/read-dec/`).

**Fixed:**
- **Flurry of Wings with nothing attacking** (RRFT7-3 t31): v2's clock ran out with passing
  scored higher, and it played v1's unscored cast. `doesNothingNow` reads a spell whose whole
  amount counts attacking creatures (`countsOnlyAttackers`).
- **One chump on a trampler, when all five blockers lived** (4FW2C-1 t29, at 12 life against a
  22/10 trample-lifelink Cloud): every block added one at a time still died, and the wide start
  (`wideBlock`) put one blocker on each attacker, the same one chump. It now piles what's left
  onto the tramplers. Scenario "piles its blockers onto a trampler when one chump leaves it dead".
- **Fated Clash never cast** (R5UWA-13, held turns 4-19; also held all game in 4FW2C-1 and
  RRFT7-3): `opponentPump` dropped every filling of its "target creature an opponent controls
  gains indestructible" (an opponent's creature at home). A spell that then destroys all
  creatures is exempt (`destroysAllCreatures`): the spared creature is the wipe's price. Scenario
  "casts Fated Clash into a bigger board, sparing one of theirs".
- **Adapt on a creature that already has counters** (XTP2N-7 t21): Rafiq adapted Incubation Druid
  (3 counters) twice, the second tapping both its blockers, and took 20 unblocked. `wastedNow`
  reads it (rule 701.46a).
- **Beast Within discarded to hand size** (S9HYT-1 t25, at 47 life with Queen Marchesa on 18
  commander damage): v1's discard order kept the big spells. With a commander one hit from 21 or
  the crackback lethal, a discard keeps every answer (`answersToKeep`). Scenario "keeps Beast
  Within through a discard to hand size with a commander one hit from 21".
- **The live clock stopped the search before the play that mattered**: Derevi passed at 13 life
  with Incubation Druid in hand (RNTCX-3 t30: two rollouts fitted, Pass and v1's Clever
  Concealment), and Vandalblast went at one artifact (XTP2N-7 t23: fifteen single-target
  fillings scored, the overload never). An overload is now scored before single targets and,
  dead to the crackback, creature casts before v1's pick. Two scenarios on count budgets.
- **Cid's deck idle on seven mana** (745Q7-1 t25): not the clock — it passed at 5 s too. In the
  swing-back the search plays, v1 chumped a 33/31 double striker with Cid rather than block it
  for free with a 14/14 indestructible Hero token, which it read as dying to its toughness, so
  every line casting Cid lost it. v1's blocks now read indestructible as surviving (702.12b).
- **Heroic Intervention with nothing to save** (68SG2-4 t14): fixed by the same change. The
  rollouts' v1 blockers had blocked and killed the indestructible attacking token, so the spell
  read as saving it; now they leave it alone and the bot passes (15.22 against 16.48).

**Read again:** Reclamation Sage at Spectrum Sentinel (2N8R6-1 t35) was at an 8/5 attacker
carrying Sunforger, two players left, a fair target. Parapet Thrasher at Worn Powerstone and
Chromatic Lantern (PZV3D-3 t8/t10): a rock on turn 8 is defensible, but Greatsword of Tyr and
Mjölnir read as bare permanents (attack triggers only); since 2026-12-08 such an Equipment gets
the standing floor while there is a creature to carry it, and turn 10 takes Mjölnir. Roon's Hero token attacking Tifa (2A3WT-1 t31) was not the loss: played out by
the bot's own swing-back with everything home, Tifa's turn still kills it (Ultima Weapon destroys a
blocker on each attack, Genji Glove gives a second combat, Jumbo Cactuar gets +9999/+0). The token
mattered only because alice exiled her own Cactuar. A played-out check on every attack that sends a
blocker was built and dropped, 2026-12-08: it held nothing here. Squall's number left at 0 is the known as-enters menus item.

## 2026-11-30 — Prossh attacks into blockers no damage can touch (and Alice's Kurbis shields bait it)

Status: **fixed** (2026-11-30, `bot/damage-proof.ts`). Kept game Y9RMC
(`games/2026-11-30/Y9RMC-1-36740280.json.gz`, turn 30). In Prossh's main phase, with Lotus Cobra's
trigger on the stack, Alice's seat (a bot) removed all 17 counters from Kurbis, Harvest Celebrant, each
activation shielding Vigor from all damage this turn (input 1430). Vigor already prevents all damage to
Alice's other creatures. Prossh's bot then attacked Alice with Multani, Yavimaya's Avatar and Korvold
(input 1517). Alice blocked with five creatures, every point of damage to them was prevented, Multani
died, and Vigor put the prevented damage on her creatures as 27 +1/+1 counters.

The user first asked why Alice spammed Kurbis, then read it right: it was a trap that works on bots and
never on a person. The misplay is Prossh's attack. Captures, both resolved: `2026-11-30-Y9RMC-i1430-alice`
(pass is right once the trap is worth nothing) and `2026-11-30-Y9RMC-i1517-dave` (anything but that attack).

**Why.** Every attack search predicts its defenders with v1's blocks, and v1 read a blocker's
survival from its toughness alone. So none of Alice's creatures blocked an 18/18, the attack read as
lethal (+81.51 for Prossh), and only the search's last check, a rescore with the defenders' own block
search seated, saw through it. On the live clock that check never ran: the clock ran out first. On
Alice's side, a batch of shields scored +20.40 against -7.64 for passing, because her rollout's v1
Prossh attacked into the shielded board as surely, and lost Multani.

**Fix.** `damageProof` (`bot/damage-proof.ts`) says whether all damage to a creature is prevented, from
a shield on it or a battlefield static that reaches it, unconditional prevention only. v1 reads it in
three places:

- **Blocks:** such a creature survives any block and deathtouch can't reach it, so its block costs
  nothing.
- **Gang blocks:** `gangLoss` counts such a creature as lost to nothing.
- **Attacks:** `wouldDieAttacking` counts the power of all such blockers together against the
  attacker, since all of them block it for free.

Today Prossh attacks Ojutai with Korvold (Multani and Korvold at Alice now score -100.34), and Alice
passes (the batch scores -20.64).

## 2026-11-30 — Paradise Druid chumps Mirri, a first striker, instead of killing Tana

Status: **fixed** (2026-11-30: blocks are scored through every combat the turn already owes, `simulateCombat`'s `throughLaterCombats`; today's bot declares no block, keeping Druid back for Aurelia's combat, where Tana attacking into it would die: -117.2, against -155.1 for blocking Tana and -160.0 for Mirri; the capture takes either, and is resolved). Kept game 3HGAB (`games/2026-11-30/3HGAB-1-1565337695.json.gz`, round 6, turn 23,
input 1151): Alice attacked Garruk (a bot, at 29) with Aurelia, the Warleader (3/4 flying), Mirri,
Weatherlight Duelist (3/2 first strike) and Tana, the Bloodsower (2/2 trample, her commander),
Aurelia's trigger having already untapped them and given her another combat. Garruk's one untapped
creature, Paradise Druid (2/1), blocked Mirri and died dealing nothing. Blocking Tana kills it: Tana
goes to the command zone, makes one Saproling rather than two, and isn't there for the extra combat,
where it attacked Garruk again for 2 and two more Saprolings. Capture
`captures/2026-11-30-3HGAB-i1151-bob.json` (training; today's bot still blocks Mirri, on counts and at
the clock). `.scratch/probe/3hgab/score.mjs` scores the three answers.

**Why.** The block search (`declareBlockersSearched`, `eval-bot.ts`) scores each declaration at the
end of this combat (`simulateCombat`) with `evaluateState`. There Mirri's block scores -107.2,
Tana's -110.9:

- Garruk's own life counts in full. Tana's block leaves it at 20 instead of 23: Mirri's 3 and the 1
  Tana tramples over get through, and Syr Konrad, the Grim pings it once more as Tana dies. That's
  7.3 points of its own features.
- Alice counts for a quarter. Carol is the strongest opponent (164 points to Alice's 105), and an
  opponent who isn't is averaged with the others at `otherOpponents` (0.5), so Alice losing her
  commander and a Saproling, 14.2 points of her features, comes to 3.6 for Garruk.
- The extra combat isn't in the score. The combat simulation stops at the end of this combat. Played
  on to the end of the turn (v1 seats), Tana's block comes out ahead, -159.3 against -163.7: Alice
  ends with one Saproling instead of four.

**Fix.** Score a block on through any additional combat phase this turn already holds: the
simulation stops at the end of the combat in progress, which is the end of the attacks only when no
other combat is coming (Aurelia, Relentless Assault, Moraug). The rest of the turn is v1's choice of
attacks, so it's noisier than one combat; a horizon that runs only through the combats already
granted keeps it narrow. Taking the commander's damage counter and recast tax into account would
also count Tana, but the threat-marks work found the commander's worth hard to judge (they come back).
Might break: block scenarios that read the end of combat exactly; the gate will say.

## 2026-11-28 — Ancestral Vision's free cast declined off suspend

Status: **fixed** (2026-11-29: a free `cast-now` is played out to the `"stack"` horizon, so only
what the spell does is compared; today's bot casts it on the live board, -122.63 against -126.39,
and the scenario gates). Kept game YHMMB (`games/2026-11-28/YHMMB-1-2236279304.json.gz`, round 6, turn
22, input 979): Narset's last time counter came off its Ancestral Vision in its upkeep and the bot
declined the free cast ("fizzles — not cast"), so the card stayed in exile, no longer suspended
(rule 702.62a), with no counters. The user saw it there and took it for time counters not shown.
Narset had 5 cards in hand and 85 in its library: three free cards are always worth the cast.
Scenario: `casts Ancestral Vision as its last time counter comes off` (gate). `.scratch/probe/kept/ask2.mjs` with `FEATDIFF="Cast Ancestral"` re-asks today's bot.

**Why.** v2 searches a free instant or sorcery's `cast-now` against declining
(`castNowCandidates`, `eval-bot.ts`, since 2026-11-26), one playout each through the other
players' turns. On the live board the bot declined, -120.50 against -122.28. On
Narset's own features the cast is about +7.4 points: a card more in hand after cleanup's discard,
a creature more, three cards off the library into the graveyard. But the two playouts went their own ways
afterwards: in the cast's, Bob ended with a creature more and Dave with 3 more power. That noise
from the opponents' turns outweighed the three cards.

**Fix.** A free cast's answers are scored on how they leave the stack (horizon `"stack"`), not
through other players' turns, so only what the spell does is compared. The cases the search was
added for still show by then (a discovered Deflecting Swat aimed at its own discover, a cascaded
wipe of the bot's own board): the gate's cast-now scenarios pass.

## 2026-11-29 — Aetherflux Reservoir's 50 life paid into Y'shtola's ping

Status: **fixed** (2026-11-29). Not a live report: a watched Bracket 4 game (`bot:losses --seeds
4-6`, seed 4, Pantlaza, Y'shtola, Liesa, Etali averages). Liesa at 52 paid Aetherflux Reservoir's
50 life to deal 50 to Pantlaza on 17, which Bloodthirsty Conqueror gives back. With the gain still
on the stack she was on 2, and Y'shtola, Night's Blessed's controller cast Teferi's Protection: 2
to each opponent, and Liesa was out. Scenarios: `holds Aetherflux Reservoir's 50 life with
Y'shtola's ping across the table` and its twin without Y'shtola (gate).

**Why.** Three paths could fire it, and none saw the answer: the search's rollouts deal the
opponents other cards than the one they held; a turn plan made before combat replayed the step
unscored; and with the Conqueror out, Aetherflux is a Spellbook combo, whose step `comboStep`
plays first. **Fix:** `noncombatReach` (`bot/combat-math.ts`) reads the "each opponent" pings an
opponent's permanents fire on its own spells while it holds a card, and `paysLifeIntoPing`
(`eval-bot.ts`) makes an activation whose `payLife` leaves us within one unsafe in the search,
drops it from a plan's replay and from a combo line. Pings on other events (a death) aren't read:
no one can set those off at will.

## 2026-11-29 — Karametra's Favor on a 10/10, then the 10/10 tapped for mana

Status: **fixed** (2026-11-29: `grantsOnlyTapAbility` / `tapGrantValue` in `target-polarity.ts`
rank an Aura that gives only a {T} ability onto our least valuable creature, summoning-sick ones
and ones with a {T} ability of their own last, in v2's `aimTargets` and v1's cast; the scenario
gates, beside "puts a mana Aura on a creature that can tap now, not on a new 1/1"). Left: the mana
payer still doesn't rank one creature source against another by what its tap costs.
Was: open. Reported by the user from a live game, room CHH2A (kept: `games/2026-11-29/
CHH2A-1-813089473.json.gz`; it replays exactly only on its own build, c43cddfed, past turn 32).
On turn 34 Dromoka's bot cast Karametra's Favor ("enchanted creature has '{T}: Add one mana of
any color'") on its 10/10 Eldrazi token, with two 1/1 lifelink Soldier tokens, Mentor of the Meek
and Avacyn's Pilgrim beside it. Later that turn it tapped the Eldrazi for mana, so the Eldrazi
didn't attack and was tapped when Player 1 attacked Dromoka with four creatures the next turn.
Scenario: `puts a mana Aura on a 1/1, not on its 10/10` (training). Alice, turn 34-ish, six lands,
the Eldrazi, two Soldier tokens and Mentor; v2 puts the Favor on the Eldrazi.

**Why.** Each target is a separate cast candidate, and the search scores them all **exactly the
same** (15.03 each, against 8.67 for passing): the rollout plays every line the same way and
attacks with the Eldrazi in each, so nothing it sees makes the mana ability on the 10/10 cost
anything. On a tie the first candidate wins, and `aimTargets` (`bot/eval-bot.ts`) orders the slot
through `rankTargets` (`target-polarity.ts`): a helpful slot ranks our own options *most valuable
first* by `targetValue` (1.5 × power + toughness…), right for a pump or protection and wrong for an
ability that only works by tapping the creature. Tapping it for mana later is the mana payer's
choice (`mana-payment.ts` reaches for creatures last, `isCreature`, but doesn't rank one creature
against another by what its tapping costs). So the mana ability was there to be used, and the
search's tap of the biggest mana source it had went unpriced.

**Likely fix.** Rank a helpful slot whose effect grants a `{T}` ability (a mana ability most of
all: Karametra's Favor, Utopia Vow, Multani's Harmony, Nature's Embrace) or otherwise asks the
creature to tap least valuable first: its tapping costs its attack and block, which `targetValue`
measures. And in the payer, among creature sources, tap the one whose combat worth is lowest
first. What it might break: an Aura that grants a tap ability *and* a pump (the rank should read
the granted ability, not the Aura), and the colour planner where only the big creature makes the
colour needed.

## 2026-11-28 — Screaming Nemesis's damage goes at creatures first

Status: **fixed** (2026-11-28: `target-polarity.ts`'s `lifeGainWorth` adds to a player's worth as
the target of a trigger that stops their life gain, in v1's ranking and v2's `aimPremium`; the
scenario gates, beside "kills a 2/2 with Screaming Nemesis's damage when no one gains life").
Was: open. Reported by a friend of the user's, from games on the live site, no capture
or game named: the bots' Screaming Nemesis "tends to point the damage at creatures first".
Scenario: `aims Screaming Nemesis's damage at the life-gain player, not at a 2/2` (training).
Alice's Nemesis is dealt 3; bob plays Oloro, Ageless Ascetic as his commander and is up to 52
life; carol has a Grizzly Bears. v2 aims the 3 at the Bears.

**Why.** The trigger is aimed as a burn spell is. v1's `chooseTargets` (`controller.ts`) goes to
`planDamage` (`target-polarity.ts`), which only claims the damage when it finishes a player; then
`aimedTargets` ranks with `rankTargets` and `targetValue`, which puts what the damage kills ahead
of a healthy opponent's face: a player is worth 3 plus a quarter of the life they're below 40
(nothing above it), a creature 1.5 × power + toughness + half its mana value + its keywords, so
a Grizzly Bears is 6. v2 takes the same ranking for a trigger's targets (`eval-bot.ts`, the
`choose-targets` branch that ranks and trims the options), and its evaluation has no term for a
player who can't gain life. So the second half of the card, "If a player is dealt damage this
way, they can't gain life for the rest of the game", is priced at nothing. Against most boards
killing a 2/2 with 3 damage is fine; against a life-gain deck the rider is the point of the card,
and Nemesis is usually dealt damage again and again.

**Likely fix.** Price the rider where the target is ranked: a harmful slot whose effect also
stops its player's life gain (the `prohibit` of `gain-life` for `players-dealt-damage-this-way`)
adds to a player's value by how much life they gain, read off their board (life-gain triggers
and statics, a commander like Oloro) and what they've gained this game (the journal's
`life-gained`). Not a flat bonus: against a deck with no life gain it should still kill the 2/2.
What it might break: the same ranking aims every burn spell, so the bonus must apply only to an
effect that carries the prohibition.

## 2026-11-28 — Deceptive Frostkite cast as a 1/1 on turn 2, from a full hand

Status: **fixed** (2026-11-28, the likely fix below: the three holds read a hand *past* seven;
the capture now holds Frostkite and casts Stormshriek Feral's Flush Out, and is resolved in
`captures/resolved/`). Was: open. Kept game `games/2026-11-28/AHNJP-2-4216267569.json.gz` (every seat a bot; dave the
Temur Roar deck, Eshki, Temur's Roar). The position is a local capture
(`captures/2026-11-28-AHNJP-t7-dave.json`, `expect: not-this`, made from the record with
`game:replay --to 232`), and today's v2 casts it again. A scenario rebuilt by hand didn't
reproduce it (the board's every card, hand and opponents' permanents, still held Frostkite), so
there's none in `scenarios.ts`: the capture is the reproduction.

**What happened.** Turn 7 (dave's second turn): two lands (Frontier Bivouac, the Island just
played) and seven cards in hand: Deceptive Frostkite, Keiga, the Tide Star, Stormshriek Feral,
Mountain, Temur Ascendancy, Rapacious Dragon, Chaos Warp. The bot cast Frostkite with nothing of
power 4 or more to copy, so it entered as a 1/1 flier. Held, it enters later as a second Keiga.

**Why.** v2 drops a clone with nothing worth copying from its candidates
(`holdsCloneForMore`, `controller.ts`). But that rule, like two other holds beside it, doesn't
apply once the hand holds `FULL_HAND` (7) cards: "a spell held from it would be discarded". That's
true only past seven, since cleanup discards down to seven. With the Frostkite a candidate, the
search scores a 1/1 flier on the board above the card in hand. Checked on the same position:
with Chaos Warp taken out of the hand (six cards), the hold applies and the bot casts Stormshriek
Feral's Flush Out (discard a card, draw two) instead.

**Likely fix.** `hand.length > FULL_HAND` in place of `>=` in the three holds that read it
(`controller.ts`: a one-for-one spell or Aura waiting for a target worth it, the clone, and an
X spell cast for too small an X). A hand of seven then keeps a held card without a discard. Risk: with eight cards and a land
drop left, holding still discards, which is what the rule is for. The capture would then pass;
`bot:diff` for what else the three holds change.

## 2026-11-28 — Nick Fury's deck: a blank Copy Enchantment, and Final Fortune into a certain loss

Status: both fixed 2026-12-08, their captures resolved: 1 by `features.ts`'s `blankCopier` (its
scenario gates), 2 by `bot/extra-turn-win.ts`, the extra turn played out and cast only when it
wins (gates "holds/casts Last Chance when the extra turn …"). Kept game `games/2026-11-28/XJUJR-1-3144662200.json.gz` (every seat a bot; alice
Nick Fury, Agent of S.H.I.E.L.D., against Kenrith, Sharuum, Krenko). Both positions are local
captures (`captures/2026-11-28-XJUJR-t13-alice.json`, `-t24-alice.json`, `expect: not-this`),
and today's v2 makes both choices again.

**1. Copy Enchantment cast with no enchantment to copy** (turn 13, round 4). Scenario
`holds Copy Enchantment with no enchantment to copy` (training): reads wrong. It entered as a
three-mana enchantment that does nothing. **Why:** `features.ts` counts every nontoken,
noncreature, nonland permanent as `otherPermanents` (weight 2) + `permanentManaValue` (0.5 a mana
value). Those weights are kept above `hand` (2) on purpose, so a deployed card never scores below
the card in hand (the Sol Ring trap, `evaluate.ts`). The rollout sees the Copy Enchantment as it
entered, as itself, so the blank scores 3.5 against 2 in hand. **Likely fix:** a permanent whose
rules text (`rulesTextName`) has no ability left but its `copyOnEnter` counts as nothing, not as
`otherPermanents` or its mana value: Copy Enchantment, Copy Artifact, a noncreature clone that
found nothing. Risk: small, since only an uncopied clone has no abilities at all. A copy that did
copy reads through the copied card.

**2. Final Fortune with no way to win in the extra turn** (turn 24, round 7). Alice was at 37
life against 35 and 35, with Kenrith's untapped Dragons (Lathliss, Goldspan, Ancient Brass,
Roaming Throne, Dragon tokens) past her life total. She cast it, attacked Sharuum for 9, and lost
at the extra turn's end step. **Why:** replayed today, v2 scores **Cast Final Fortune −102.53
and Pass −102.53**: it reads itself as dead to Kenrith's swing back either way (`ESCAPES`, the
lose-game −100 of `effect-worth.ts` and the evaluation's elimination), so a certain loss ties a
likely one and the tie goes to the cast. Underneath that, `effect-worth.ts` prices any
`take-extra-turn` as three cards and never reads its `thatTurn` rider (`atEndStep: lose-game`).
The search passes out this turn only, so the extra turn's end step lies past everything it
looks at. At four players Kenrith needn't swing at alice (he had just killed Krenko), so passing
kept a chance that Final Fortune threw away. No hand-built scenario yet: a board of nine Shivan
Dragons against alice at 36 reads right, so the live board carries something it lacks (the kept
game's capture stands in). **Likely fix:** read an extra turn's `thatTurn` lose-game as the game
lost unless that turn wins. Play the extra turn out, as `dig-win.ts` plays a dig's card, and take
it only when the win comes first. Never let "dead to one opponent's swing back" score as low as
a certain loss. Risk: a Final Fortune that does win (lethal across two turns) has to be seen, so
it needs the playout, not a flat −100.

## 2026-11-27 — A friend's notes on the Slicer bot: ten habits, checked against 53 kept games

Status: all nine fixed 2026-11-28, each with gate scenarios or tests (thirteen scenarios and five
tests; each "Fixed" below says what). Eight of the local captures
(`captures/2026-11-2*-<room>-t<turn>-alice.json`) read right; two still read wrong for reasons
their items give (8's Fish, 9's full hand), and `BACKLOG.md` "Bots" has what each fix leaves.
One note was already fixed (Sword of the Chosen), one isn't a misplay (Fountainport).

The same friend's notes, taken over a day of watching bots play their Slicer deck. Checked on the
53 kept games where every seat was a bot and alice's had the deck (`games/2026-11-27`,
`games/2026-11-28`); nearly all were played on `92db4139`, `b2659f954` or `1a33ca20d`, before
`3ebb7eeb3` (pumps held until blocks) was live. Each position below was asked again of today's
build (`e883b77e2`), so "today" is what a fix has to change. In order of what each costs.

**1. Slicer's Vehicle side sent at the one player who can block it.** YK9SU-1 turn 8: bob and dave
had no creature, carol an untapped Hexing Squelcher; the bot attacked carol, the Squelcher blocked
and died, and Slicer stayed a Vehicle. The same choice seven times in 19 games (five went
unblocked). Played on a round by v2 from that declaration: −19.2 at carol against +0.6 at bob and
−1.7 at dave (Slicer converted, 15 damage dealt while handed round). **Why:** the attack search
scores each declaration by the board after a simulated combat (`simulateCombat`), and there the
Squelcher's death is worth more than the conversion: −7.76 at carol against −9.96 at either open
player. The front face reads as the same creature with 2 more toughness. Nothing counts that it
attacks on every other player's turn (the evaluation counts a handed-round creature as a threat
to the others, `features.ts` "roams", and as its owner's body, no more), and double strike is one
keyword like first strike. Capture `2026-11-28-YK9SU-t8-alice`. **Fixed 2026-11-28:** a creature
handed round the table is a value engine for its owner (`features.ts`'s `roamRate`, in
`valueEngines`): its combat damage, twice with double strike, on each opponent's turn, at four
life a card and capped at the other engines' 1.5 cards a round, and nothing with one opponent
left, where handing it over is an attack on ourselves. The simulated combat now reads −3.96 at
an open player against −7.76, and the bot attacks bob. Scenario: "sends Slicer's Vehicle side at
an open player, not at the one with a blocker". The same worth counts for an opponent's Slicer,
so it also reads as more worth answering.

**2. Welding Jar never spent on a Slicer another player holds.** CMZMH-1 turn 18: the player
holding Slicer aimed Terror of the Peaks' trigger at it (on purpose: `onLoan`, a borrowed
permanent is fair game for its holder's removal, 2026-11-22), and alice passed with Welding Jar
out. YPHL5-1 turn 17: the same under Supreme Verdict, which regeneration survives. The Jar was
used on a held Slicer once, Y2A8Z-1 turn 14, while it attacked. **Why:** `opponentPump`
(`eval-bot.ts`, the 2026-09-27 rule that helping an opponent's creature is only for one attacking
someone else) drops any helpful target a player other than us controls unless it is attacking a
third player. It reads the controller, so our own commander on loan until end of turn is "an
opponent's creature at home" and "regenerate Slicer" is never scored: in CMZMH the search scored
the Jar at itself and at two of the holder's mana rocks, all equal to passing. `rankTargets`
(`target-polarity.ts`) has the same blind side: `onLoan` puts a borrowed permanent on the right
side of a harmful slot, and nothing puts our lent one on the right side of a helpful one, so it is
ranked last. The evaluation is not the cause: it counts a handed-round creature as its owner's.
This holds for every helpful effect (a pump, a protection, Maze of Ith), not the Jar alone.
Capture `2026-11-27-YPHL5-t17-alice`. **Fixed 2026-11-28:** `handed-round.ts`'s `lentOut`, a
permanent we own that another player holds until end of turn or by a hand-round, is ours for a
helpful slot in `opponentPump`, `rankTargets` and `onlyWrongSide`; one attacking us keeps the old
rule, since a pump still hits us. Scenario: "regenerates its own Slicer with Welding Jar while
another player holds it" (YPHL5's board; it fails with `opponentPump`'s half alone taken out).
CMZMH-1 turned out to be no test: with the target scored, every line there still reads as lost,
and alice did die that turn whatever she did, so its capture was dropped.

**3. Skirk Prospector is never sacrificed for mana.** Cast in 5 of the 53 games, sacrificed in
none. **Why:** the bot can't see the mana. The engine's payer takes `{T}` sources and a Treasure's
own sacrifice (`Game.manaSources`) and leaves "Sacrifice a Goblin: Add {R}" to the player, so a
spell that needs it is never among the legal casts; the bot's `handManaLine` makes mana by hand
only from a card in hand (Simian Spirit Guide) and from stored counters (Jeweled Amulet). In
VUPJG-1 the one turn-one Prospector did get Slicer out on the second turn, through a Spirit Guide
from hand. **Fixed 2026-11-28:** a third kind of by-hand source in `byHandMana`
(`controller.ts`'s `sacrificesFodderForMana`): a mana ability paid by sacrificing a permanent and
not tapping, under the same test as the others (it makes castable a spell of mana value 3 or
more we would cast), while the fodder is worth about a mana: a token, or a creature card of mana
value 1 or less, and no commander. So Phyrexian Altar and an Eldrazi Spawn's own sacrifice are
mana to the bots now too; the strong decks' Krenko, Mob Boss list runs the Prospector. Two more
conditions came from a decision diff on the first cut, where Edgar Markov's bot fed Phyrexian
Altar with a land still in hand: such a sacrifice waits for the land drop, and is made only for a
spell bigger than any castable without it. Scenarios: "sacrifices Skirk Prospector for the third
mana of Slicer", "sacrifices a token to Phyrexian Altar for the third mana of Slicer", "keeps a
four-drop off Phyrexian Altar: one mana isn't worth a real creature" and "plays its land before
Phyrexian Altar takes a token for the same mana".

**4. A planeswalker's last loyalty spent the turn it arrives.** BKSBJ-1 turn 9: Jeska, Thrice
Reborn cast on 1 loyalty and at once −1 for a Birds of Paradise and 1 at two players (−6.3 against
−11.8 for passing); today the same. The friend's rule: a planeswalker with a standing ability and
no plus ability is for keeping (Jeska's 0 triples Slicer's damage every turn he is out; Narset,
Parter of Veils; Kiora, Behemoth Beckoner). **Why:** a planeswalker on the battlefield is worth
its loyalty counters at 1 each and its mana value as a permanent, and `standingWorth`
(`features.ts`) leaves planeswalkers out by name ("which `loyalty` prices"), so Narset's static,
Kiora's trigger and a 0 ability that can be used every turn are worth nothing. Losing Jeska moved
three features (`otherPermanents` −1, `permanentManaValue` −3, `loyalty` −1), and the Birds and 2
life paid more. Capture `2026-11-27-BKSBJ-t9-alice`. Narset's −2 from 5 is ordinary play and not
recorded; taking her to 0 would be this. **Fixed 2026-11-28**, as the friend's rule and no wider:
the search doesn't take the last loyalty counter off a planeswalker that has no ability adding
loyalty and does something by staying (`features.ts`'s `staysToWork`: a static of its own, a
trigger that can fire again, or a loyalty ability that costs nothing; 34 of the pool's 329
planeswalkers), unless an opponent it is aimed at dies (`spendsLastLoyalty`). Scenarios: "keeps
Jeska, Thrice Reborn's last loyalty counter: no −1 at a Birds of Paradise" and "spends Jeska,
Thrice Reborn's last loyalty counter on a player it kills". Left: such a planeswalker is still
worth only its counters on the board, so nothing makes it cast sooner or guarded better.

**5. Homeward Path is always tapped for mana.** Its second ability was never activated. With the
Path out, it was tapped at the end of alice's turn 25 times of 31, six of them with another mana
land of hers untapped. **Why:** two things. The payer orders sources "fewer colours first"
(`Game.manaSources`), so a land that makes only {C} is the first tapped for any generic cost,
before a Mountain. And nothing holds mana back from a turn's plays for a land's other ability.
The search does value the play when the land is untapped: in 3JEMN-1 turn 30 (today's build),
Slicer held by bob and about to die in a block, the Path was tapped; untapped in the same
position, activating it scores −24.8 against −36.3 for passing. Not recorded as a capture: the
tap is the payer's choice inside a cast, not a decision the bot is asked. The friend's other line
for it, handing Slicer over in a two-player game and taking him back in the upkeep so he never
converts, is not looked for at all: the "hand it over" question is scored with v1 playing the
rest of the turn. **Fixed 2026-11-28, the payer's half:** a source whose tap has another use
(`ManaSource.otherUse`: a `{T}` ability that isn't a mana ability) pays generic mana after one
the rest of the hand needs no more than it (`mana-payment.ts`'s ranking, between the hand's need
and "fewest colours"). So a Mountain pays before Homeward Path unless the hand wants red. For
every player's auto-pay, not the bots' alone. Tests in `auto-payer-plans.test.ts`. Left: the 19
turns of 25 where all the mana was spent (nothing holds mana back for a land's ability), and
the two-player line.

**6. Smoke Bomb cast in the main phase.** Cast twice, both times in her own first main phase.
Z7A95-1 turn 2: on alice's first turn off Mishra's Workshop with no creature anywhere, so it was
sacrificed next upkeep for nothing (−15.4 against −21.5 for passing; today the same). MPDXX-1
turn 9: before combat with Slicer out, and two turns later Slicer died in a block on Meren's turn
with Maze of Ith untapped: every creature had the Bomb's shroud, so Maze had no target. **Why:** Smoke Bomb's static
earns `standingEffects` 4.5 beside a permanent's 1 and its mana value, against a card in hand, and
the rollout ends before the upkeep that sacrifices it; `goneAtEndStep` reads what the end step
takes, not an upkeep. Nothing says a flash permanent gains by waiting. Capture
`2026-11-27-Z7A95-t2-alice`. **Fixed 2026-11-28:** a noncreature permanent with flash that its
controller's next upkeep sacrifices (`gone-at-end-step.ts`'s `goneAtOwnUpkeep`) counts for
nothing lasting on the board, so it is cast only where a rollout shows what it saves. Scenarios:
"holds Smoke Bomb with no creature to hide: its next upkeep sacrifices it" and "casts Smoke Bomb
in answer to a Murder aimed at Slicer". One without flash (Goblin Boom Keg, the pool's only
other) counts as before: the main phase is its only time. Left: casting it at the end of the
turn before ours for the unblockable attack, `BACKLOG.md`'s "Waiting for the later window" (b).

**7. Pump spells before blocks.** Three cards, three answers. *Sword of the Chosen*, activated
in alice's first main phase four times in the games: fixed by `3ebb7eeb3`, today's bot passes
there (MBALN-1 turn 35). *Built to Smash* at the declare-attackers step, three times: still cast
today (56.2 against 48.2). `wastedNow` holds a pump until blocks only if it raises power and
toughness and nothing else (`onlyRaisesPowerToughness`), and this one also gives an artifact
creature trample. Capture `2026-11-27-Y8G7T-t8-alice`. *Monstrous Rage* in the first main phase,
seven casts of seven: still cast today (NQ3ME-1 turn 7, −1.4 against −6.9). Its Monster Role
lasts, so it isn't `onlyUntilEndOfTurn` and is never held; not captured, since a lasting Aura
cast before combat isn't plainly wrong. **Fixed 2026-11-28, Built to Smash:** a keyword that
changes nothing until damage is dealt (trample, lifelink, deathtouch, first and double strike,
indestructible) may ride a pump that waits for blocks (`controller.ts`'s `damageKeywordRider`),
and a conditional is as temporary as its branches (`onlyUntilEndOfTurn`). Evasion doesn't ride:
Mighty Leap's flying has to be there when blockers are chosen. Played on from the kept
position, the pump is cast after blocks for the same 12 damage. Tests in
`bot-pump-timing.test.ts`. Left: Monstrous Rage.

**8. Maze of Ith on its own attackers.** Five times in the later 31 games, on alice's own turn:
after damage to untap Slicer or Rug of Smothering, and once (E7GY2-1 turn 33) on a Fish it had
just attacked with, undoing the attack. Today two of the four re-asked still happen (the Fish,
121.9 against 119.8; the Rug by 0.5). **Why:** the untapped creature or the saved token is on the
board the rollout ends on, and nothing prices Maze of Ith untapped through three opponents'
turns. For Slicer the untap buys nothing either way: the hand-over untaps him, and the Vehicle
can't block. Capture `2026-11-27-E7GY2-t33-alice`. **Fixed 2026-11-28, the untap after
damage:** a new evaluation term, `shields` (weight 2.5): a permanent that taps to answer an
attacking creature (`features.ts`'s `answersAttackers`), there for the next attack on us —
untapped, or untapping before anyone attacks again (the player before us past their combat) —
while an opponent has a creature. So Maze costs something to use on any turn but the last
opponent's, and goes at a hit worth more. Scenario: "keeps Maze of Ith for the opponents'
attacks: no untapping its own attacker after damage" (fails at weight 0). On opponents' turns
it now passes on an attacker it stopped live with two more opponents to come (MPDXX-1 turn 15,
2.4 points worse than passing), and still stops a Hunting Velociraptor (YK9SU-1 turn 60).
Left: the Fish. There the swing back prefers the untapped Fish as a blocker, and nobody answers
an attack in a swing back, so an untapped Maze saves nothing in it; it flips only at weight 5,
which would hold Maze from most attacks.

**9. Untimely Malfunction at a mana rock.** All three modes were used in the games: five casts,
at Sphere of Resistance, Skullclamp and an Arcane Signet, one redirecting a Boros Charm and one
stopping a blocker (its second target a creature of alice's own). The note that stands is the Signet (39D25-1 turn 17, in alice's own
attack; today the same, 67.3 against 63.4), with the deck's answer to a spell aimed at Slicer
spent. **Why:** the hold-for-value floors cover a plain creature (`removesTooLittle`), and
nothing asks more of artifact removal than that the artifact be worth something. A modal spell's
other modes are tried at their first target alone: the can't-block mode was scored once, at an
opposing creature and our own Slicer. Capture `2026-11-27-39D25-t17-alice`. **Fixed
2026-11-28, another way:** a spell that changes a spell's target is an answer as a counterspell
is (`features.ts`'s `isAnswer`: 22 more cards, Deflecting Swat and Bolt Bend among them), so
held with the mana to cast it, it is worth the `answers` reserve, and its removal mode is for
something worth more. Asked again, the bot now holds it from Skullclamp and Sphere of
Resistance too, and still redirects the Boros Charm. Scenarios: "holds Untimely Malfunction
from an Arcane Signet: its redirect is an answer" and "spends Untimely Malfunction on a Bolas's
Citadel all the same". A floor on mana rocks was not the way: in the first six rounds killing
acceleration is what the evaluation wants (`earlyMana`). The capture still reads wrong: alice
held eight cards there, one had to go either way, and no feature of hers but untapped mana
differed between casting and passing. **Judged right, 2026-12-19**, and the capture resolved
with the cast as its expected move: alice's own Blood Moon was out and dave, on The Ur-Dragon,
had three nonbasic lands, so the Signet was his only mana that isn't red, and Tibalt's Trickery
stayed in hand as the answer. A hold for modal spells from a one-mana rock was drafted and
dropped that day: nothing but this board asked for it.

**10. Fountainport Fish, not a misplay as played.** Six activations in the later 31 games, five
of them Fish and five in alice's first main phase. In the two asked again her hand was empty or
held one card she couldn't cast, so no mana was held for anything. Making the Fish at the end of
the turn before hers instead is the same unbuilt window as 6.

On "opponents colluding to get him killed": Slicer died in combat on another player's turn ten
times in the later 31 games. Asked again at each block, alice had no play to make in nine: her
mana was spent on her own turn (in MPDXX-1 Maze of Ith stood untapped behind her own Smoke Bomb).
That is 5 and the end-step window again. The holder's removal aimed at him (2) is on purpose.

## 2026-11-27 — The First Sliver a round late: Moldering Gym over the commander's colours

Status: fixed 2026-11-27. Scenario: "cracks Krosan Verge for the commander's colours, not a
three-drop, a turn before it could cast the commander" (gate; fails with `commanderReady` 0).

The friend asked why their First Sliver bot (`games/2026-11-27/HK3Z2-1-1220261709`, pbToast's seat)
didn't cast it sooner. On turn 12, with Krosan Verge and a Plains out and Windswept Heath, Polluted
Delta and Prismatic Vista in hand, it fetched a Forest and cast Moldering Gym. On turn 16 its lands
made four colours of five (Blood Crypt makes black or red, not both), and Krosan Verge's two lands
came in tapped, so The First Sliver waited until turn 20. Cracking the Verge on turn 12 instead
leaves all five colours with turn 16's land drop from hand; scripted from the kept position, the bot
then cast it on turn 16 by itself.

**Why:** nothing in the evaluation read whether the lands can pay the commander. The Gym's
permanent and standing effect scored 5.4 above the Verge's line, and the search's rollout ends with
this turn, so the commander a round sooner never showed.

**Fix:** a feature, `commanderReady` (weight 2, `land-colors.ts`'s `commanderReadiness`): each of our
commanders times its mana value, by how near it is to being cast next turn. One waiting in the
command zone is 1 when our mana sources and one land drop from hand (a fetch by what it can find in
the library) pay its whole cost, tax included, each coloured symbol by a source of its colour; else a
quarter of the share they pay. One already out counts 1, so casting it loses nothing. On the kept
position the bot now cracks the Verge on turn 12 and casts The First Sliver on turn 16.

## 2026-11-27 — Slicer never equipped Beamtown Beatstick for the 21st commander damage

Status: fixed 2026-11-27. Scenario: "equips Beamtown Beatstick for menace past a lone blocker, at
20 commander damage" (gate; fails without the fix). The live position is also a local capture,
`captures/2026-11-27-A2TMG-t26-alice.json` (wrong before the fix, right after).

**Fix:** as below. v1's `wouldDieAttacking` lets a menace attacker through fewer than two untapped
blockers. Its `wideLethal` counts menace as unblocked past fewer than two blockers, and sends
everything at a player that an unblocked commander's damage brings to 21. On the live board v2 now
plans Pyrokinesis, equip, attack, and wins that turn.

A friend's report, kept game `games/2026-11-27/A2TMG-1-1205635565` (every seat a bot, the friend's
Slicer deck in alice's): "last opp on 20 commander damage and the bot just doesn't equip a menace
giver for like 5 turns of doing nothing in a row to get past their one-at-a-time blockers". Xenagos
ran Smoke (one creature untaps a turn), sat at 20 commander damage from Slicer from turn 18, and
alice lost to poison on turn 33. The Beatstick fell off on turn 19 when Slicer converted to its
Vehicle face (rightly, 301.5c), and was never equipped again. On turn 26 alice's Pyrokinesis killed
Rionya, leaving Etali the one untapped blocker; then it passed with {2} open. Forced to equip, v2
attacks and wins that turn.

**Why:** not the evaluation: menace is in `features.ts`'s `EVASION`. But High-Speed Antagonist is
a creature only on its own turn, so on the board a rollout ends on (the next player's turn) the
menace counts for nothing, and the equip is worth only the attack it enables. The turn plan's
"combat" step and the rollouts play our attack as v1 does (`controller.ts`'s `attackersFor`), and v1
said "attack with nothing" on the equipped board: `wouldDieAttacking` counts Etali as a blocker
that kills Slicer though menace stops one creature blocking alone, and `wideLethal` ignores menace
("deliberately cautious") and reads only life, never commander damage. So equip-then-attack scored
83.68 against the pass's 84.68: two mana spent for nothing.

**Likely fix:** in v1's `wouldDieAttacking`, a menace attacker can't be blocked by a lone
untapped creature (and a single killer counts only beside a second blocker); in `wideLethal`,
count menace (fewer than two blockers stop none of it) and a commander's damage against the 21
(903.10a). Risk: v1 is every opponent's model in v2's rollouts too, so more v1 menace attacks
change what v2 expects to be swung at; run `bot:diff` and the gate.

## 2026-11-27 — Ten Umezawa's Jitte counters pumped into a Slicer handed to the last opponent

Status: fixed 2026-11-27. Test: `bot-pump-timing.test.ts`, "a modal ability's until-end-of-turn
mode" (fails with either half of the fix taken out). A rebuilt scenario board (two players, Slicer
with Jitte and Destructive Urge, Simian Spirit Guide, Bob at 18 commander damage) didn't reproduce,
so the live position is kept as a local capture, `captures/2026-11-27-THRQJ-t14-alice.json`
(wrong before the fix, right after).

**Fix:** two holes in v1's `wastedNow`, the pump gate both bots' candidates obey. A modal ability's
offer is matched to its ability by text, and the offer's text names only its mode, so the Jitte's
"+2/+2 until end of turn" read as an unknown effect and was never held; `chosenModesEffect` reads
the chosen mode. And any object on the stack counted as something a pump could answer; now a stack
of nothing but our own abilities that target nothing and harm no creature
(`onlyQuietOwnAbilitiesOnStack`) doesn't. The rollout's v1 block that made the pump look good is
left as it is.

Same friend, kept game `games/2026-11-27/THRQJ-1-2942950596`: "wtaf was the bot even doing with
the jitte". Two players left; in Ajani's upkeep, with Slicer's "hand it over" trigger on the
stack, alice removed all ten charge counters for +2/+2 on Slicer, then (searched, 80.28 against
converting's 78.28) handed the 23/24 Slicer to Ajani. Goaded, with no other player to attack, it
attacked alice, who chump-blocked with Simian Spirit Guide. Played without the pumps, the turn ends
at the same life with the ten counters kept (two after).

(The friend's other remark, "someone died on turn 2": Kaya lost on round 2 to 21 commander damage
from Slicer, which hit her on three other players' turns while handed round. Correct, 903.10a.)

**Why:** the first pump scored 78.01 to the pass's 76.45. The difference is in the rollout's
block: alice's side blocks as v1 there, letting the unpumped 3/4 double striker through for 6
(life and commander damage from its own commander) but chump-blocking the pumped one. So the pump
read as 6 damage saved. The real block is v2's, which chump-blocks either way. The batch search
(`simulateRepeated`, "batch replay") then took the other nine pumps at the same price.

**Likely fix:** don't score a pump ("equipped creature gets +N/+N until end of turn") on our
creature on another player's turn when it is about to leave our control or can't attack for us
this turn. Narrower: price a pump only by our own attack or block it changes, as v2 would make it,
not v1's. Possibly also decline Slicer's "hand it over" when the only player it can be goaded at
is us (to be judged by playout; it collected two Jitte counters on the chump block here).

## 2026-11-26 — Five Skarrgan Hellkite pings at a creature four kill

Status: fixed 2026-11-26. Scenario: "a batch of Skarrgan Hellkite pings at one creature stops once
the pings on the stack are lethal" (gate; fails without the fix).

Found by `bot:flags` in local bot games (four starter decks, seed 1, on the live clock), and caught
with `--keep` after the user asked to keep hunting: alice's Skarrgan Hellkite activated five times
at a 5/7 Dragonlord Dromoka, sacrificing three Treasures for the mana. Four pings killed it; the
first, at the bottom of the stack, fizzled. Earlier flags of the same kind (Felothar, Zurgo,
Weathered Sentinels) were the same mistake. Rebuilt from the kept position, v2 stacked five every
time, at the live clock and on count budgets.

**Why:** v2's search scored a *batch* of activations (`nextInBatch`, unspread): the same activation
repeated "while its targets are still legal". A target stays legal until the first activation
aimed at it resolves, and the batch stacks them all first, so it repeated until the mana ran out.

**Fix:** `lethalAlreadyStacked` stops the batch once this ability's activations already on the
stack deal lethal damage to its one creature target (each one's `division`, or the printed
damage; any, from a deathtouch source).

## 2026-11-26 — Mox Diamond with no land in hand, Backdraft with no sorcery cast

Status: fixed 2026-11-26. Test: `casts-that-do-nothing.test.ts`.

Found by `bot:flags` over the 204 kept games of 2026-11-22 to 26, not by a person: carol cast Mox
Diamond with no land card in hand (`games/2026-11-25/Y7KT2-1-302401641`, turn 24), so it went
straight to the graveyard; alice cast Backdraft when no player had cast a sorcery that turn
(`games/2026-11-25/SPHLA-1-4096453173`, turn 38), so it chose no one.

**Why:** both were v1's casts (the record's `via`: "v1's cast" — v2's clock had run out, or the
cast was left to v1), and v1 casts anything castable that none of `wouldCast`'s holds stops.

**Fix:** `HeuristicBotController.doesNothingNow`, one more hold in `wouldCast`, read off the
definition: a permanent whose own replacement has it enter only by discarding a card of a kind
not in hand, and a `choose-opponent` whose `whoIf` ("a player who …") fits no opponent now.

A third, found by the same scan in the newest games (`games/2026-11-26/4MWNZ-1-1278448100`, turn 24):
v1 cast Deflecting Swat free at Sigarda, a creature spell with nothing to retarget, with Forbidden
Orchard's trigger, which has a target, right above it. A "change the targets of target spell or
ability" spell is now held when no stack object it could aim at has a target (`doesNothingNow`), and
aimed only at one that has (`retargetableOnly`, in `toCastSpell`).

A fourth, reported by the user from a live game the same evening: a bot cast Gamble with no other
card in hand, so its random discard could only take the card it had just found. Held now when a
tutor to hand is followed by a random discard and there's no other card to hold (v1 and v2 alike).

## 2026-11-26 — Etali's free Phantasmal Image copies an Angel of Vitality, not Etali

Status: fixed 2026-11-26. Scenario: "a Clone with our own Etali, Primal Conqueror on the battlefield
copies Etali, for its enters trigger" (gate); test `copy-own-legend-etb.test.ts`.

Reported by the user from a game in progress (kept as `games/2026-11-27/C7X8P-1-2827367674`, turn
28): Domri's second Etali, Primal Conqueror cast a Phantasmal Image among its free spells, and the
Image copied carol's Angel of Vitality. Copied as Etali, it would have entered as a second Etali:
its enters trigger is another card exiled from each library and cast free, and the legend rule
then has Domri keep one of the two.

**Why:** v2 does search a `choose-copy`, but this one's search ran out of the live clock (the
record marks it `expired`) and took v1's answer, `HeuristicBotController.chooseCopy`, which never
copied a legend of its own: the legend rule would take one. With time, v2's search does copy Etali
(the scenario passes either way); v1's answer was the gap.

**Fix:** `chooseCopy` copies a legend of ours when its enters trigger, fired once more by the copy
(`entersAgainWorth`: a free cast about a card's worth of permanent, once per player when it casts
from what each player exiled, anything else by `effectWorth`), beats the best other copy's
`targetValue`. A legend with no enters trigger is still never copied.

**Also reported, and not a misplay:** the same game's Etali cast into Raffine's Rule of Law (turn
32), whose enters trigger could then cast nothing. Domri's board was ten lands; the hand was
Hellkite Courser, Squee, Dualcaster Mage, Sylvan Library and three mana rocks, one spell allowed.
Etali as a 7/7 trampler was still the strongest single card. And its first Etali (turn 20) cast
none of the four cards it exiled because carol's Grand Arbiter Augustin IV made each cost {1}
more with Domri tapped out (rule 601.2f: a free cast still pays added costs).

## 2026-11-26 — Pantlaza discovers into Deflecting Swat and casts it at the discover itself

Status: fixed 2026-11-26. Scenario: "discovers into Deflecting Swat with nothing on the stack but
the discover itself: puts it into hand, not a cast that fizzles" (gate; it read wrong, "cast alice's
Deflecting Swat", before the fix).

Reported by a friend of the user watching a bot game on the live site (no capture): a bot's
Pantlaza, Sun-Favored discovered into Deflecting Swat ("You may choose new targets for target spell
or ability"). The only thing on the stack was the discover trigger itself, which stays there while
it resolves (rule 608.2n), so the free cast was legal with that one target. The bot cast it, the
trigger finished resolving, and Swat fizzled with its only target gone (608.2b). Declining puts
the card into hand (701.57a), kept for something worth redirecting. Not an engine bug: the engine
offers both, as the rules do.

**Why:** v2 doesn't search a top-level "you may cast": `decisions/cast-now.ts` has no candidate
list (a cast needs the bots' whole cast building, which a decision module can't import), so the
answer is v1's `chooseCastNow` in `controller.ts`. That casts the offered card of highest mana value
whenever it builds into a cast (`toCastSpell`), and never declines. Swat builds into a cast aimed
at the one legal target, our own resolving trigger, so it's cast.

**Fix (made):** in `chooseCastNow`, don't take a cast whose every chosen target is the stack object
now resolving (`state.resolvingController` set, the top of the stack): that object is gone before
the spell resolves, so the spell does nothing, and declining is never worse (discover's hand,
cascade's bottom of the library). Narrow, so it risks little; a cast aimed at the resolving
ability among other, real targets still goes ahead. The wider question, whether a redirect or
counter aimed only at our own things is worth casting at all, is a search for the cast-now
decision, which this doesn't attempt.

## 2026-11-25 — Jace, Multiverse Architect's −3 never used

Status: fixed 2026-11-25. Scenarios: "aims Jace, Multiverse Architect's −3 at a token, whatever
the deal of its library" and "makes a token for Jace, Multiverse Architect's −3, then uses it"
(both gate).

Reported by the user: "the bot needs to try and get a token out and then activate the commander
jace's -3 ability asap, the bot is not using that ability over multiple turns". No game was kept
with it (the box's games held none where the deck cast Jace), so the boards came from bot games
of the deck (`Multiverse Reforged` against three Bracket 2 starters, count budgets). The −3 exiles
a creature of ours and puts the library's next creature or planeswalker onto the battlefield: a
token for an Akroma. In six games v2 mostly did fire it at 4 loyalty, at a token. In seed 6, turn
25 it passed the whole turn: Jace cast that turn on 4, an Army token and four Mites out, every
land tapped.

**Why:** two things in `bot/determinize.ts`, where v2 deals out the cards it can't see.
1. v2 reads a reveal on its own deal of its library: one deal a turn, the same for every line.
   In that deal the first creature was Dack Fayden, Helping Hand, whose enters trigger gives
   three creatures from the library to the opponents. So the −3 scored 15 under passing (−7.1
   against 7.7), and the +1, priced by `handQuality`, came out 0.4 under passing too. Over ten
   deals of that board the −3 ran from −14 to +25 against passing's 6.7, and four of the ten
   declined it.
2. Worse, the deal was hardly a deal. Its hash (FNV-1a over the turn, the seat and the card's
   id) had no final mixing, so the card ids decided the order much as the turn did, and the same
   cards came first turn after turn. On that board Dack was the first creature in 42 turns of
   200 (his share 12.5), and Contaminated Landscape was the top card in 26 (share 2.4). That is
   the "over multiple turns": a bad card the hash favours reads as the reveal every turn.

**Fixed:**
- The hash now ends in murmur3's finaliser, and the 200 turns come out even (Dack 17, the rest
  15-16). This changes every deal of hidden cards, not just this one.
- A move whose effect reveals from our own library (`reveal-until` of ours, or discover; for a
  spell, its triggers too) is now scored over five deals of that library alone
  (`withHiddenCards`' `ownLibraryDeal`). It is judged by the median deal, and that deal's end is
  the one the turn planner builds on (`EvalBotController.typicalDeal`). It costs four
  simulations more per such candidate. Either fix alone passes the scenario; with neither it
  reads wrong.
- The turn planner does the same for such a move later in a line (`TurnPlanHooks.redeals`). The
  first `bot:diff` on the deck's table found the planner still playing "cast Jace, +1" over
  "cast Jace, −3": it judged the second step on the turn's one deal.

The new hash exposed one more bug, in the `libraryTop` feature. A shuffle in a line is detected
only by a remembered card lying under one the seat can't name. Worldly Tutor's "shuffle and put
that card on top" left the Grizzly Bears the seat had seen second, so the pair read as a known
top run, and the gate's "casts Worldly Tutor at the end of the turn before its own" chose nothing
to put on top. That gate had passed on a tie that the old deal's random numbers broke. A
`library-shuffled` event of that library since the decision began (`LibraryTop.since`) now
forgets every remembered place.

Not fixed: the +1 ("draw two, then put a card back") can score under passing. Its rollout left
the hand a card bigger but 1.5 cards worse by `handQuality`, its mana value 7 lower, so the card
put back looks like one worth keeping. Recorded in `BACKLOG.md`.

## 2026-11-24 — Logic Knot cast at X = 46, exiling the whole graveyard

Status: fixed 2026-11-24. No scenario: the choice is made where candidates are built, not by the
search, so `engine/src/test/bot-enough-x.test.ts` holds it (both bots).

Reported by the user from an exported log (game S7AH5, seed 1576104530): "How did half the deck
get exiled this game?" The bot in alice's seat, 43 cards in its graveyard and five mana up, cast
Logic Knot at X = 46 against a Swan Song and exiled all 43 cards to delve. Earlier in the same game
two other seats cast it at X = 9 and X = 3, each the most they could pay.

**Why:** both bots cast every {X} spell at the largest X the offer allows (`bot/candidates.ts`'s
`xValueOf`, v1's cast in `controller.ts`) and delve as many cards as that X takes (`delvePicks`,
"most"). Delve pays X too (rule 702.66a), so the largest X counts the whole graveyard. That is
right for Empty the Pits; for "counter target spell unless its controller pays {X}", X past what
that player can pay buys nothing.

**Fixed:** `bot/enough-x.ts` caps the X of a delve spell whose X a target's controller pays to
stop it at one more than that player could pay now (pool, and the most each untapped land or mana
permanent makes), and never below the largest X mana alone pays. `aimOffer` lowers the offer's
`maxX` for v2's candidates and v1 takes the same cap. Only a delve offer is capped: Syncopate and
the other eleven pay-{X} spells are cast as before.

## 2026-11-24 — Basalt Monolith left tapped for the rest of the game

Status: fixed 2026-11-24. Scenario: "untaps Basalt Monolith before its own turn, with lands that
untap there anyway" (now gates), with two for Mana Vault's upkeep payment beside it.

Reported by the user: "not untapping basalt monolith on opponent's endstep in game B8NWK". In the
kept game (`games/2026-11-25/B8NWK-1-2163417874.json.gz`, which replays to the last event on
today's build) the bot in alice's seat (Dack Fayden, Helping Hand) tapped the Monolith on its
fifth turn (turn 20) and never untapped it again. The clearest window is input 1257, Zurgo's end
step on turn 27, the last before its own turn 28: Ancient Den, Arcane Signet and Exotic Orchard
untapped, the Monolith tapped, "{3}: Untap this artifact" on offer, and a seven-mana Boonweaver
Giant in hand. It passed, cast and activated nothing on turn 28, did the same at the end of turn
31 and on turn 32, and died the turn after with the Giant still in hand: after turn 20 it never
cast another spell.

**Why:** v2 searched it (23 simulations, `via: "search"`, not out of time) and every answer came
out the same to the last digit, -83.92: passing, the Monolith's own untap, and either Key at any
artifact. The evaluation counts a permanent's mana from its definition, tapped or not
(`bot/features.ts`'s `nonlandMana`), and `untappedMana` is weighted 0 on purpose (`evaluate.ts`:
"that mana untaps"; any weight makes every cast read as a cost). That is right for a land and
wrong for a permanent that `doesntUntap`: the Monolith's mana stays gone until something untaps
it. The rollout ends with the turn, so it never sees the next turn's six mana either. A tie
passes.

A second thing on the same board, not the report: on turn 28 the bot could have cast the Giant
with no end-step untap at all, through its two Keys (three mana; Voltaic Key at the Monolith, tap
it, Manifold Key at the Monolith, tap it: seven). `bot/untap-plans.ts` finds "tap a land, untap
it, cast what that pays for" in our own main phase; it only tries our untapped lands, so a rock
that is already tapped, and a line two untaps long, are outside it.

**Fixed:** a tapped permanent that makes mana and doesn't untap by itself (an unconditional
`doesntUntap` of its own: Basalt Monolith, Grim Monolith, Mana Vault) counts half its mana in
`nonlandMana` (`features.ts`'s `STUCK_MANA_SHARE`), so the untap is worth 0.75 wherever what pays
for it untaps anyway, and tapping the rock for a spell costs the same 0.75, under what a spell is
worth. `earlyMana` keeps the full count (at 6 a mana, tapping it on turn four would read as nine
points lost). On the live board the bot now untaps the Monolith with Voltaic Key in Zurgo's end
step; and from the game's own turn 24 and turn 28 positions, Monolith tapped, it plays both Keys
at the Monolith and casts Boonweaver Giant, so the second miss needed nothing of its own: each
Key's untap is now a gain by itself, where before it was a tie two activations away from a cast.
Mana Vault's upkeep payment is where it was (paid with nothing to cast, declined when the {4} is
the turn's spell; two gate scenarios). The plan was:

**Likely fix:** two parts, the first enough for the report.
- A term for mana that won't come back: our tapped permanents that make mana and don't untap in
  our untap step (`doesntUntap`: Basalt Monolith, Grim Monolith, Mana Vault) count their mana as
  lost while tapped. Then the untap scores above the pass wherever the mana paying for it untaps
  anyway, and the search takes it by itself. Might break: tapping such a rock for a spell now
  reads as a small cost (it is one), so the weight has to stay well under what a spell is worth;
  and Mana Vault's untap costs {4} on our upkeep for three mana, where the same term would pay
  it every turn (right when the mana is spare, wrong when it eats the turn's spell).
- Or narrower, as `holdsTopTutor` did for tutors: in the last window before our untap step (the
  end step of the turn before ours, stack empty), activate an untap of our own tapped mana
  permanent when what pays for it untaps in that untap step. Touches no weights; misses the same
  untap on our own turn when a land drop leaves three spare.
- For the Keys: let `findUntapPlans` aim an untap at a tapped mana rock of ours as well as a land
  it taps first, and chain a second untap. Each plan is a copy and a rollout, so it needs the
  same caps (`MAX_LANDS`, `MAX_PLANS`).

## 2026-11-24 — Force of Will at a spell that can't be countered

Status: fixed 2026-11-24. Scenario: "holds Force of Will rather than aim it at a spell that can't be
countered" (now gates); test: `bot-counters-nothing.test.ts`.

Reported by the user: the strong Y'shtola deck "used a force of will on an uncounterable spell".
Found in the kept games (`games/2026-11-24/TCZDM-1-1437207098.json.gz`, input 1520, turn 28): the
Y'shtola bot (dave) exiled a blue card to cast Force of Will at alice's Dragonlord Dromoka, whose
own text says it can't be countered (rule 701.5f: a spell that can't be countered is still a legal
target, and the counter does nothing to it). It resolved anyway, and the bot was down Force of
Will, the blue card and a life.

**Why:** the record's `via` is "v1's cast": on that board the clock ran out before v2's search
scored anything, so v1's cast went out unscored (`unscoredCast`). v1's counterspell rules
(`controller.ts`'s `tooLittle`, with `COUNTER_FLOOR`) weigh the spell's mana value, whether it's
aimed at the bot or its things, whether it's a commander and whether any opponent still holds
cards, never whether it can be countered, and a 6-mana Dromoka is well over the floor. Searched in
full, v2 holds it: its rollouts see the Dromoka resolve anyway. So the scenario asks out of time
(`outOfTime`), as the live clock did.

**Fixed:** `HeuristicBotController.countersNothing` finds the `counter` effects in the spell (or its chosen
modes) and the target slot each acts on, and says whether that target is a spell or ability this
spell can't counter. v1 won't cast it (`wouldCast`), v2 drops it from its candidates, and v2's cast out
of time (`unscoredCast`) is held instead of made. Copying or redirecting such a spell is still cast.
The plan was:

**Likely fix:** in v1, never aim a counter at a spell that can't be countered by it, through the
engine's own read (`spellCantBeCountered`, which takes the counterer for a "can't be countered by
blue spells" grant, and `GameObject.uncounterable` for Cavern of Souls). Most simply in
`tooLittle` (a target that can't be countered is too little), or wider: in what v1 offers itself
as a counter's targets, which would cover every counterspell and ability v1 casts. Might break:
a counterspell with a rider that still does something to an uncounterable spell (Disallow-style
"counter target spell, activated or triggered ability" doesn't; Dovin's Veto's text is its own
uncounterability; a "counter unless its controller pays" against an uncounterable spell does
nothing either) — riders that act regardless (draw a card, Mystic Confluence's other modes) would
want the counter mode skipped, not the whole spell.

## 2026-11-23 — Chrome Mox cast and nothing imprinted

Status: fixed 2026-11-23. Scenario: "imprints a card on Chrome Mox" (now gates); test:
`bot-linked-mana.test.ts`.

Reported by the user: a bot "played a chrome mox without imprinting anything". No board was given;
the scenario is the Ur-Dragon deck (the strong deck that runs one) on its second turn, two lands
out and a hand of spells. Chrome Mox's imprint is a `look-and-choose` of 0 or 1 nonartifact,
nonland cards from the hand, answered as a `choose-from-zone`.

**Why:** v1 takes a card (`controller.ts`'s `chooseFromZone`, its last branch: `mostUsefulTo`,
the hand's *best* card, itself wrong for an imprint). v2 searches the answer
(`decisions/choose-from-zone.ts`'s `candidates`: the empty set first, then one card at a time from
the least valuable) and plays each out. The evaluation reads a permanent's mana from its
definition (`bot/features.ts`'s `manaPerTurn`, into `nonlandMana` and `earlyMana`): Chrome Mox's
`{T}: Add one mana of any of the exiled card's colors` counts as one mana a turn whatever is under
it. So on the board an empty Mox and an imprinted one score the same, and the empty one has a card
more in hand: `[]` wins every time there's a card to imprint.

**Fixed:** `bot/linked-mana.ts` says which sources make only the colours of the cards exiled with
them, and whether a coloured one is under a permanent in its current stint; `features.ts` counts
such a source's mana (`manaPerTurnOf`) only then. v2 now prices the imprint as a card for a mana
rock, as it does Sol Ring and Signets, and imprints. v1 gives such a source the hand's least useful
coloured card, and nothing when only colourless cards are on offer, where before it gave the hand's
best; Isochron Scepter, Panoptic Mirror and the other imprints that use the card still take the
best. On the scenario's board both now imprint Ancient Copper Dragon, the hand's 8-drop.

## 2026-11-23 — Creatures the end step takes kept home as blockers; Demonic Consultation aimed at an opponent

Status: both fixed 2026-11-23 (two gate scenarios and a test).

Reported by the same player (room 7LSU2 game 1, 41 turns, one person and three bots on the Breena
list, two Rite of the Raging Storm out): "bots seem to treat temporary creatures that get
sacrificed at the end of turn as worth keeping home as blockers", and "I'm willing to bet they
could know how to use Demonic Consultation, unless they don't have the information of what's in
their decklists".

**1. Lightning Ragers kept home.** Each upkeep a seat got two 5/1 trample, haste Lightning Ragers
that are sacrificed at its end step. Over the game's 16 attack declarations by a seat holding one,
the Ragers went in 3; at turn 25 one stayed home in front of a player with no untapped creature.
**Why:** the evaluation left out a permanent only when it carried the per-object end-step flag a
token is made with (Kiki-Jiki, mobilize, blitz). A creature whose own text sacrifices it, or one
under a delayed sacrifice (Sneak Attack), counted as a body on the board and as a blocker in the
swing back, and the simulated combat stops before the end step that takes it: attacking risked
"losing" a 5/1 and holding it "kept" a blocker. **Fixed:** `bot/gone-at-end-step.ts` reads all
three, and the evaluation, the swing back's blockers and attackers and the attack search's count
of creatures lost use it. On the game's 16 boards today's bot sends the Ragers in 14 (the other
two are Edgar Markov's, who could attack only one player). Scenarios: "attacks with a Lightning
Rager the end step takes anyway", "attacks with the creature Sneak Attack put in for the turn".

**2. Demonic Consultation.** The bots do know their own library (a player knows their list). But
the card's name choice had no aim, so it suggested opponents' spells, and a bot names the first
suggestion: an opponent's commander, which its library doesn't hold, so the whole library would be
exiled. **Fixed:** aimed at the caster's own library (`aim: "own-library"`), most copies first, so
a bot names the card it has most of — the name least likely to sit wholly in the six exiled — and
a player's suggestions are their own cards. The same for Spoils of the Vault, Divining Witch, Petra
Sphinx and Vexing Arcanix; Cursed Scroll, Magus of the Scroll and Liar's Pendulum suggest the
chooser's hand. Test: `choose-card-name.test.ts`. **Since then** (the same day): both dig for a
card as a tutor picks one (`bot/dig.ts`). Consultation names the card the hand most wants while
the library is big enough that one copy is rarely in the six exiled (sixty cards for a singleton
deck), and the search casts it; Tainted Pact turns cards down until one near the best in the
library, and takes anything once thirty are left. `bot-dig.test.ts` and the gate scenario "casts
Demonic Consultation for the best card in its library".

## 2026-11-23 — A friend's Breena deck: Tainted Pact decks itself, Fountainport Fish in the upkeep, Sunforger unused

Status: the first two fixed 2026-11-23 (a test and a gate scenario); Sunforger open (BACKLOG
"Bots").

Reported by a player watching four bots play their Brash Taunter / Breena deck (room HVXBA game 1,
2026-11-23, all four seats bots on copies of the same list, 65 turns; the same list was in C2483-1,
C2483-2 and YGDD4-1). Replayed exactly with `game:replay`.

**1. Tainted Pact exiled the whole library (turn 63).** Player 1's bot cast it on Alesha's turn
with 26 cards in its library and declined every one; the deck is singleton, so nothing stopped the
process, and it lost to a draw the next turn. **Why:** v1 answers the "you may put that card into your hand" (`via: v1's
answer` in the record), and `effectWorth` had no case for `move-exiled-this-way`: worth 0, so
declined. **Fixed:** a card exiled this way put into our hand is worth a card. Test:
`bot-optional-choices.test.ts`, "takes the card Tainted Pact offers".

**2. Fountainport Fish made in the bot's own upkeep, turn after turn.** 27 Fountainport
activations in the game, nearly all `{3}, {T}, Pay 1 life` for a 1/1 Fish, most in the activating
bot's own upkeep or draw step, with that turn's mana. **Why:** `holdsManaForMain` keeps upkeep mana
for the main phase only while the stack is empty or holds only the bot's own abilities, and carol's
Rite of the Raging Storm triggered in every opponent's upkeep. On the replayed turn 40 today's bot
still made the Fish there. **Fixed:** another player's triggered ability with no targets counts as
ours for that rule (in the main phase too: held in the upkeep, it then made the Fish over bob's
Spectrum Sentinel trigger from its land drop). Turn 40 now makes the Fish in the main phase beside
Boros Signet and an equip. Scenario: "makes no Fountainport Fish in its own upkeep over another
player's trigger". Making it at an opponent's end step instead isn't planned: the search passes at
those windows.

**3. Sunforger equipped often, its ability used once, for nothing.** Three bots found it and
equipped it six times; one unattached it once (Edgar Markov, turn 64), in response to bob's Wing
Shards aimed at Player 1, fetching Comeuppance, which prevents damage and so did nothing there (a
searched choice, not a fallback). **Why, so far:** the +4/+0 is priced on the board; the free
instant it fetches is worth something only in a rollout that reaches the right window (Boros Charm
at an opponent's end step, Deflecting Palm or Angel's Grace as an answer), and nothing tells the
search to look there. Open.

## 2026-11-22 — The kept games read for what lost them: a winning wipe held, the kill on the wrong player, stored mana never spent

Status: the three below fixed 2026-11-22, four scenarios gate; the rest of the read is open (the
list at the end).

All 35 kept games of the day (`games/2026-11-22/`, each replayed exactly on the commit it was
played on) were read for the plays that lost a game or passed up a win. Each fix was checked on the
live game's own board, not only on its scenario.

**1. A Deadly Tempest that won on the spot, held for after combat and never cast (DV2N6-3, turn
35).** Kardur's bot, 25 life and six creatures, against the last opponent on 14 life with fifteen
creatures and no untapped land: Deadly Tempest ("destroy all creatures; each player loses life
equal to the creatures they lost") ends the game. It passed, attacked, and lost the next turn with
the Tempest in hand. **Why:** a wipe that takes our own would-be attackers waits for the second
main phase (`holdsWipeForCombat`); cast and pass both scored 999965, a won game, so nothing told
them apart. Then, with Kardur's three "dies" triggers on the stack in the combat damage step, it
activated Stensia Bloodhall for five of its nine mana: `spendsHeldMana` asks whether the held play
is still castable, and a sorcery isn't over a stack, so it answered "not on offer anyway".
**Fixed:** a wipe that ends the game as it resolves isn't held (`winsAsItResolves`), and the held
play is read on the board the stack leaves. Scenarios: "casts the Deadly Tempest that wins now,
not after combat" and "keeps a held Wrath of God's mana with its own trigger on the stack".

**2. Ghalta's commander-damage kill taken on the seat with nothing (8ZY28-1, turn 35).** Ghalta,
24/24 trample, could kill any of three opponents; its own Whiptongue Hydra had just destroyed the
leader's creatures (64 life, seven cards, tapped out). It killed the seat with no board and three
lands in hand; the leader untapped, destroyed Ghalta and won on turn 50. **Why:** `alphaStrike`
tries the killable players in turn order and takes the first kill that leaves it alive. **Fixed:**
among plans with as many kills that take other players, each is played out and the board it
leaves scored. Scenario: "kills the leader, not the seat with nothing, when one attacker can kill
either".

**3. Insurrection never offered: Jeweled Amulet's stored mana (D75RS-1, turn 29).** Slicer's bot
had six lands, Ruby Medallion and a charged Amulet, and Insurrection at seven against an opponent
on 15, tapped out, with 17 power of creatures to take. The payer leaves a cost that removes
counters to the player (AUTHORING §15), so the cast wasn't legal until the Amulet was tapped by
hand, and no bot taps mana by hand. It lost the next turn. **Fixed:** `handManaLine` (Simian Spirit
Guide's) also spends a mana ability whose cost is a fixed number of counters off its own source
(`paysWithStoredCounters`). On the live board it now casts Insurrection and wins that turn.
Scenario: "spends Jeweled Amulet's stored mana on the spell it makes castable".

**Open from the same read** (today's v2 at count budgets makes the same choice in every one
re-run; positions are rebuilt by replaying the game to the turn):

- **No blocker kept for an attack already countable** — fourteen eliminations, the most common
  cause. A seat on a commander-damage clock (mostly a Slicer handed round the table) taps its only
  blockers for damage that changes nothing: D75RS-1 Domri t14 (9 + 6 + 6 = 21), D75RS-3 Lazav t21,
  D75RS-5 Domri t16, D75RS-8 Domri t22 (three Dragons out at 18 Slicer damage) and Zurgo t17,
  8WNCA-1 Sidisi t19, 8WNCA-2 Surrak t21, NX4BN-1 Yasova t19 and t22, RCSBH-3 Korvold t13, TPGJ6-1
  Chandra t12; and by life, YA57F-2 Kykar t50, YA57F-1 Kykar t24, 8G96K-3 Jaya t36, FU89K-1
  Muldrotha t33 (died by 1).
  **Partly fixed 2026-11-22** (`combat-math.ts`'s `swingBack`; scenario "keeps its Dragon home at
  9 commander damage from a Slicer that comes round three times"): the crackback counted Slicer
  once, on the side it stood, and as the borrower's own blocker while the borrower held it. On
  D75RS-1 t14 it read 0 commander damage to come where 12 was; now a creature handed round the
  table (Slicer, Alexios, Karona) is in every opponent's swing, and a creature held until end of
  turn is no blocker. On the live boards D75RS-1 t14 and NX4BN-1 t22 now keep their creatures
  home, and RCSBH-3 t13 keeps one. **Later the same day**: a permanent that is a creature only on
  its controller's turn (living metal: the converted Slicer) is among that controller's attackers,
  and a hasty commander in the command zone its owner can pay for, tax and a land drop counted
  (`commandersToCome`), is in its owner's swing and, handed round, in the swing of whoever acts
  after. D75RS-8 t22 now keeps a Dragon home; 8WNCA-2 t21 and TPGJ6-1 t12 keep their creature
  home. **The attackers a kill doesn't need, and the race for nothing** (the same day; scenarios
  "sends the kill what it needs, not every creature it has, at a player one attacker kills" and
  "keeps its blockers home when one opponent's whole board kills it and the attack kills
  nobody"). Traced on the five turns left, the attack search did three different things.
  *Piled on*: `alphaStrike` put every attacker left over onto the player being killed, as a
  margin against a trick. The margin is now measured (the user: "an excess swing without sending
  a ridiculous amount"; scenario "takes a margin on a kill, one attacker more than it needs, not
  everything it has"): where that player could answer the kill (a creature able to block, or mana
  open with a card in hand), the fewest more attackers that leave it lethal with its biggest one
  taken out; where no number of them does, or the player can't answer, none; and everything only
  when the attack ends the game. Capture WAMFR t48 (a full swing of six at a player on 9, judged
  right on 2026-10-10) is now three Dragons at that player, two to kill and one over, a 1/4 at
  the other opponent and the rest home; its gate takes either. Each attacker left over is added
  only where the simulated result is better for it: D75RS-3 t21's two Zombies now hit another player for 6 where they hit a dead
  one for nothing (they are still tapped under Smoke, which nothing here reads), and 8G96K-3 t36
  is now a four-Dragon kill on the player who went on to win that game. *Raced*: FU89K-1 t33 was
  dead on paper to the Zombies' whole swing whatever stayed home, so every attack was free; an
  attack that kills nobody and lets more of that one opponent's swing through is now unsafe
  (`racesForNothing`), and it keeps Uro and Jarad home, the two blockers it died without.
  *Judged safe, and wasn't*: YA57F-2 t50 and YA57F-1 t24 kept blockers that covered the board as
  it stood, and died to a Thunderfoot Baloth from hand, and to Swords to Plowshares on a blocker
  with a stolen Collective Blessing. Nothing on the board said so; left as they are. Also open: a
  Slicer that came back with Equipment the board didn't show (D75RS-8 Zurgo t17).
- **Dictate of the Twin Gods cast by the seat it then kills** — RCSBH-3 t17, RCSBH-2 t26 (at 6
  Slicer damage; 12 doubled, then first strike), YA57F-2 t35 (15 became 30 at 30 life).
  **Fixed 2026-11-22** (`features.ts`'s `damageTimes`; three scenarios, "holds Dictate of the Twin
  Gods at 6 commander damage from a double striker", "… with the weakest board at the table",
  "casts … with the only creatures at the table"). A noncreature permanent that keeps working was
  worth a creature of its cost whoever it worked for, and damage was read at its printed size: on
  RCSBH-3 t17 Dictate scored 20 against 5 for passing. Now the damage that could come at us
  (`threat`) and what is left of a commander's 21 on us are read through the multipliers on the
  battlefield, and one that doubles everyone's damage is worth its cost only as far as our power
  outweighs what comes at us. All three live boards now leave it in hand (2.8 against 5 on
  RCSBH-3 t17). The commander clock is read for our own seat alone: counted for the opponents
  too, one doubled hit of Kardur's paid for the Dictate by itself.
- **Pillow fort held to the grave** — YA57F-1 t27-t32: Inniaz's bot died tapped out with Ghostly
  Prison, Windborn Muse and Aetherize in hand, 7 mana for the first two, after the same board had
  hit it for 25. **Fixed 2026-11-22** (`combat-math.ts`'s `attackTaxAt`; scenario "casts Ghostly
  Prison, not one more blocker, in front of a board it can't block"): `threat` and the crackback
  counted every creature that could attack, tax or no tax, and a standing permanent's worth goes
  to nothing in front of a lethal board, so the Prison scored 1.4 over passing. Both now count
  only the attackers their controller can pay for, the hardest hitters first. On the live board
  (t30) it casts Windborn Muse and Ghostly Prison. Aetherize held with attackers declared is
  still open.
- **Removal held or aimed elsewhere** — D75RS-7 Zurgo t23 (Stroke of Midnight held while Alexios
  could only attack it), D75RS-9 Domri t15 (Clan Defiance at a commander, not the Slicer about to
  deal its last 3), FU89K-1 Muldrotha t29 (tapped out with Counterspell and Army of the Damned's
  flashback in view), 8WNCA-1 Surrak t27 (Rapid Hybridization on Slicer's back face at upkeep, so
  it came back as the double-strike face for exactly 21).
  **The first two fixed 2026-11-22** (scenarios "destroys the Alexios it holds for the turn" and
  "aims Clan Defiance at the Slicer it holds for the turn, at 18 commander damage from it"). In
  both the bot held the creature itself that turn, and a target was sorted by who controls it:
  last among a harmful spell's targets, and an 11/11 of its own to the evaluation. Three changes.
  A creature on loan (`handed-round.ts`'s `onLoan`: held until end of turn, or handed round) is
  a right target for a harmful slot. The evaluation counts a handed-round creature as its
  owner's, and as a threat to every other seat by its share of the attacks it makes under each
  holder. And a target is ranked with the commander damage it has dealt us on top, since a modal
  spell's slots are tried at their first target alone. Behind them, a rule for any board that has
  us dead to one opponent's swing back on our own turn: a move whose turn ends with us no longer
  dead comes before every move that leaves us dead (`ESCAPES`). On the live boards Zurgo attacks
  with Alexios and then Strokes it, and Atarka's bot casts a blocker (the Clan Defiance at
  Slicer scores just under it). The Counterspell and the Rapid Hybridization timing are open.
- **Overkill instead of splitting** — D75RS-7 Domri t25: everything at a player one attacker
  killed; the spare 4 at the other would have made its next attack lethal, and it lost by 1.
  Today it sends the one attacker the kill needs and keeps the spare home (the crackback reads
  the board it leaves as unsafe with it tapped); whether it should go at the open player is the
  attack search's ordinary call.
- **Slicer handed to the last opponent** — RCSBH-3 t21, D75RS-3's last upkeep: goad then points it
  at its owner. Looked at 2026-11-22 and left: on a bare two-player board the bot declines. On
  those boards Slicer carried Equipment, and declining converts it, which unattaches all of it
  (a Vehicle is no creature off its owner's turn, rule 301.5c): 6 life against re-equipping
  Mithril Coat and Infiltration Lens is the evaluation's call, and not clearly the wrong one.
- DV2N6-3 Teferi t31-t32: 4 named for Wheel of Misfortune under a damage doubler, then a
  Generous Gift on its own Darksteel-Mutated commander would have been lethal commander damage
  (the reader's line, not engine-checked).

## 2026-11-22 — Slicer's bot: Kusari-Gama left off the commander, Welding Jar held (TPGJ6-2)

Status: fixed 2026-11-22. All four scenarios gate.

**What was done.** (1)-(2) The real cause was v1's chump block, which every rollout's defenders
play: it summed power against life, so commander damage and double strike never made an attack
lethal, and it chumped a menace attacker with one creature, which the menace rule then dropped.
Beamtown Beatstick gives menace, so Elsha's rollouts never blocked Slicer at all. It now chumps
while `isLethal` holds over `damageThrough` of the unblocked attackers (rule 903.10a, double strike
twice), an attacker lethal alone first, and sends two at a menace attacker (702.111b). With the
block predicted, Kusari-Gama on Slicer scores 62.2 against 43.3 for passing. `bot:diff` (six games):
3 of 10,470 decisions changed, Lathliss's controller casting Leyline Tyrant before combat instead
of pumping Dragons into blocks it had expected not to come. (3) A new evaluation feature, `guards`
(`features.ts`'s `guardsAnother`, weight 0.5): a noncreature permanent that can regenerate another
of ours worth keeping (nonland, nontoken, mana value 1+). Welding Jar is cast once there's an
Equipment out and held with nothing to protect.

From a kept live game (`games/2026-11-22/TPGJ6-2-4141081779.json.gz`, four bots, played on
772fd79d2; it replays exactly there). Alice's bot on Slicer, Hired Muscle lost to Elsha on turn 42.

**1. Kusari-Gama not equipped to Slicer (turn 39).** Elsha was at 16 life with 16 commander damage
from Slicer, so Slicer unblocked killed her: she had to block. Alice put Beamtown Beatstick on
Slicer (two of six mana) and attacked; Elsha chump-blocked with two Monk tokens and kept her board.
Kusari-Gama ("whenever equipped creature deals damage to a blocking creature, this deals that much
to each other creature defending player controls"), equip {3}, stayed unattached. **Why:** after the
Beatstick equip, every candidate scored 999961, a won game: the rollouts let Slicer through, so
pass, Kusari-Gama on Slicer and every other equip tied, and ties go to passing. An equip whose value
is only in a block can't show where the rollouts never block. Scenario: "equips Kusari-Gama to a
commander the opponent must block". **Likely fix:** when the best candidates all score a win (or
tie at the top), score them again against the defenders' best blocks (`combat-math.ts`'s
worst-case blocks, the attack search's) so a line that wins only if the opponent declines a
forced block stops looking like the others. Might change: how often v2 commits to an all-in swing.

**2. Kusari-Gama on Goblin Welder (turn 41).** Slicer, untapped and still lethal by commander
damage, stayed home; The Sound of Drums and Kusari-Gama went on Goblin Welder, which Elsha let
through for 8 and kept all nine creatures, which killed Alice next turn. **Why:** the search scored
The Sound of Drums on Welder (74.4) far above everything; Sound of Drums on Slicer was never scored
in that search (out of its 92 simulations, or left out of the candidates: not yet found), and
Kusari-Gama followed on Welder from the turn plan's replay, unsearched. Scenario: "equips
Kusari-Gama to the commander, not the creature they'll let through". **Likely fix:** the same
re-scoring as 1, and finding why the commander's target was missing from the search.

**3. Welding Jar held three turns (turns 30-35).** "Sacrifice this artifact: Regenerate target
artifact", {0}. Cast scored exactly equal to pass at every main-phase decision (1.792 = 1.792 on
turn 30, 33.137 = 33.137 and 75.657 = 75.657 on turn 33): a noncreature permanent on the
battlefield is `otherPermanents` (2) + `permanentManaValue` × mana value, the card in hand `hand`
(2) + `handManaValue` × mana value, the same at mana value 0, and the tie goes to passing outside
the `"acting"` rollout. The user's call: cast it when there's something to protect, not earlier,
where it only waits for an artifact wipe — so not a flat weight change. Scenarios: "casts Welding
Jar once there are artifacts worth protecting" (training) and "holds Welding Jar with no artifact
to protect" (gate). **Likely fix:** value a permanent whose ability protects our permanents
(sacrifice-to-regenerate, -to-give-indestructible) by the best permanent it can save, in
`features.ts`, so it's worth more on the battlefield only when there is one.

## 2026-11-21 — One game's log, seven misplays (seed 230659861), and Slicer on turn one

Status: fixed 2026-11-22. All seven scenarios gate.

**What was done.** (1) `unscoredCast` no longer plays a cast only a rollout could vouch for: a
spell with targets to choose and none chosen, an X too small (`xTooSmall`, which no longer lets an X
paid in life through at low life or from a full hand), or one that would run the library out
(`runsLibraryOut`: the spell's own forced draws and mills, a permanent's "when this enters", and
for a whole-graveyard return every returning creature's, asked at fifteen cards or fewer). v1
holds a guard on its own life for a turn nothing threatens (`onlyGuardsPlayerThisTurn`,
`guardCanMatter`, through `wastedNow`, so v2's candidates leave it out too). (2) The share of
our power that has no one to hit because an opponent has protection from us counts as idle
(`idlePower`, `playerProtectedFrom`), which prices Noble Heritage's offer; v1's attack and v2's
attack search leave a protected player out of the defenders. (3) `effect-worth.ts` prices
`add-counter-all`, so v1 takes Avenger's counters and a tie no longer declines them. (4)
`handManaLine`: in our own main phase, where everything else has been passed over, a look plays
the free rocks in hand and then the hand's mana abilities one more at a time, and takes the first
step of the first line that makes castable a spell of mana value 3 or more that v1 would cast;
v2 plays the line's steps and then the spell without a search.

From the log of a live four-bot game a friend of the user's sent (bots on his Queen Marchesa
deck and on Teval, Kangee and Eshki decks; Queen Marchesa won when Teval's bot drew from an
empty library), and one report from another game. Four causes between them.

**1. Out of time, v2 plays v1's cast unscored — and v1 casts anything.** Three misplays, one
path: on a board too big for one rollout to fit the 1 s clock (some forty permanents), a
priority search with nothing scored plays v1's cast (`unscoredCast`, `eval-bot.ts`), and the
rest of the turn is answered the same way (`tooSlow`). Searched in full, v2 gets all three
right; each scenario runs v2 on a clock that has always run out (`outOfTime`).

- *Living Death onto a three-card library.* Teval's bot, on 27 life with thirty creatures and
  one opponent left, cast it; Stitcher's Supplier milled the three and Uro's draw lost the game.
  It had milled itself there with Syr Konrad's ability, eight activations that turn, the last
  four after the only player they could hurt was dead. Scenario: "doesn't cast Living Death when
  what it returns runs its library out". Beside BACKLOG's "A draw the bot can't decline can
  still deck it".
- *Fire Covenant for X=1 at no target.* Queen Marchesa's bot, on 10 life. The log has no target
  and no damage for it (the friend remembered it killing a 1/1 Insect; the Insect died in combat
  after). The scenario's v1 cast is exactly that: `xValue: 1, targets: []`. Scenario: "keeps Fire
  Covenant for a creature worth its life, not X=1". *Found later the same day:* no target was
  all the engine offered. A life-paid X was missing from the cast offer, so the "up to X"
  group was offered at X = 0 for bots and players alike; fixed in the engine, with v1's
  `lifeX` and v2's shares by what kills (`COMPLETED.md`, "Fire Covenant could be cast at no
  target only").
- *Angel's Grace in its own main phase*, on 25 life, among five other spells. Scenario: "keeps
  Angel's Grace in hand on its own turn with nothing threatening it".
- **Likely fix:** `unscoredCast` takes v1's cast only where a cheap test says it does something
  (a spell with targets has one; an X spell isn't cast at its least; nothing whose effect ends
  this turn on our own turn; no cast while the library is inside the reserve), or v1 learns
  those. Risk: the bot audit's S1 (2026-11-10) was the opposite failure, 180 of 180 expired
  windows passing; a filter must not bring that back for ordinary creatures and rocks.

**2. Protection from a player is invisible to the bot.** Nothing in `engine/src/bot` reads
`protectionFromPlayers`.

- *Noble Heritage's counters taken twice.* Teval's bot took two +1/+1 counters each time, which
  gave Queen Marchesa's bot (on 11) protection from it until her next turn: every Syr Konrad
  ping and any attack prevented. v1 declines; v2 searches (two simulations) and takes them,
  because the rollout ends before its own next attack, where the protection would cost it.
  Scenario: "declines Noble Heritage's counters when they give the player it is about to kill
  protection from it".
- *An attack at the protected player.* Kangee's bot, having taken the counters too, sent 12
  power at her on its next turn; all prevented. The all-in looked lethal to the combat
  arithmetic, which doesn't read the protection, so v1's swing stood after one simulation.
  Scenario: "doesn't attack a player who has protection from it".
- **Likely fix:** the lethal read (`combat-math.ts`) and the attack's candidates drop a defender
  with protection from us; an offer whose `ifDid` hands an opponent protection from us is priced
  as a turn of our damage at them lost (`effect-worth.ts`). Small risk: both are rare.

**3. A free "may" that changes nothing this turn is declined.** Teval's bot took Avenger of
Zendikar's landfall counters the turn it landed and declined them ten times the turn after. By
then its twelve Plants killed a player as they stood, so the rollout ended the same with the
counters or without; a tie keeps v1's answer, and v1 declines. (Rebuilt: twelve Plants at one
counter against 20 life, taken; at two counters or more, declined; two Plants at four, taken.)
The game went on two more turns. Scenario: "takes Avenger of Zendikar's landfall counters on
twelve Plants". **Likely fix:** v1 takes a costless "may" whose effect is good by polarity
(`chooseModes`, `effect-worth.ts`), so a tie falls on taking it.

**4. Mana a card in hand makes isn't counted.** Another game: a bot on a Slicer deck held a
land, Lotus Petal and Simian Spirit Guide on turn one and didn't cast Slicer converted for
{2}{R}. The auto-payer never reaches into a hand (`Game.manaSources`; the Guide is activated by
hand before the cast), and the bot's reads of what it can pay follow it: rebuilt, it plays the
Mountain and nothing else, not even the Petal. Scenario: "casts Slicer on turn one off a land,
Lotus Petal and Simian Spirit Guide". **Likely fix:** the candidates include a cast that hand
mana abilities would complete, played as the activation first. Costs a card, so only where the
cast is worth it.

Also in the log, not rebuilt: Path to Exile aimed at a commander (BACKLOG, the threat marks);
three lone attacks into a wide board, one of them trading a Shadowspear carrier for Wonder;
Disenchant on Gleaming Splendor with Smothering Tithe beside it.

**Brass Squire "tapped for its ability and still attacked"** (the same friend, another game):
not reproduced. The engine refuses both orders — tapped by its ability it isn't offered as an
attacker and a declaration naming it is refused ("is tapped and cannot attack"); once attacking
it is tapped and the ability is refused ("already tapped"). Needs that game's log.

## 2026-11-17 — Scourge of Valkas, then Atarka: Terror of the Peaks left in hand

Status: half fixed 2026-11-17. The library's order no longer reaches a decision (its scenario
gates); an engine's turns to come are still unpriced (its scenario is training).

- **Seen:** the same live game and seat as the entry below, round seven (the user played the
  seat until about the Wrath, then let a bot take over). Fifteen mana in the first main phase:
  eight lands, Arcane Signet, Frontier Siege's {G}{G}, Bloom Tender. Out: Garruk's Uprising,
  Dragonhawk, Ureni of the Unwritten and Ureni, the Song Unending. In hand: Terror of the Peaks
  (since the opening hand), Atarka, World Render, Scourge of Valkas, Sakura-Tribe Elder, Fanatic
  of Rhonas, Carnelian Orb of Dragonkind, Heroic Intervention. It cast Scourge (its 4 killed
  Giada), Atarka (Scourge's 5 killed Krenko) and Fanatic of Rhonas, attacked joedf, on 18, with
  three fliers Atarka had given double strike, and cast the Elder after combat. Terror was never
  cast in the game. The user: "why did it play Scourge of Valkas before Terror of the Peaks?"
- **Right:** Terror, Scourge, Fanatic and the Elder, 14 of the 15 mana: 11 damage from the
  triggers (5 from Scourge, 4 + 1 + 1 from Terror) against the 9 it got, the same lethal attack
  (22 in the air at a player on 18: the double strike was overkill), and Atarka the turn after
  under both.
- **Why, part one: Scourge before Terror is not itself the loss.** Scourge then Terror is 4 and
  5 from Scourge's trigger; Terror then Scourge is 5 from Scourge and 4 from Terror. The plan
  scores the two lines the same to the last digit. What left Terror in hand was the second
  spell: Scourge then Atarka scores 1.7 over Scourge then Terror. Atarka is a 6/4 that doubles
  this turn's attack; Terror is a 5/4, and its trigger is worth only what enters under it inside
  the same line. Nothing in the evaluation prices what it does on the turns to come, as
  `drawEngines` and `tokenEngines` price theirs.
- **Why, part two: the turn depends on the library's hidden order.** Each rollout of a line
  draws for Garruk's Uprising, exiles and plays for Dragonhawk's attack and looks at the top
  eight for Ureni, off the library in its real order, which the seat can't know. On the rebuilt
  board, changing only that order changes the turn. Forty Forests: Scourge, Atarka, Fanatic and
  the Elder after combat, the live turn cast for cast. The log's cards on top (Hellkite Courser,
  Mountain, then Dragonhawk's five): the same three, then Hellkite Courser and Terror after
  combat. The same cards under two draws and eight lands (Ureni's look found no Dragon in the
  game): Fanatic, the Elder, Heroic Intervention at the beginning of combat, and Blasphemous Act
  off Dragonhawk's exile. A line's value moves by tens of points on what its rollout turned up
  (144 against 118 for Scourge then Atarka, over two of those libraries); on one order, casting
  Terror alone scored *below passing*, the pass being credited with a Hellkite Courser cast from
  Dragonhawk's exile. A plan may not *use* an unseen library card (`unknownCards`), but every
  line's value still counts them.
- **Scenarios:** "casts Terror of the Peaks beside Scourge of Valkas, not Atarka: the engine
  before the bigger body" (training; reads "cast Scourge of Valkas, then Atarka, World Render,
  then Fanatic of Rhonas") and "casts the same first spell whatever order its library lies in"
  (training; "cast Scourge of Valkas over a library of Forests, Fanatic of Rhonas over the
  game's"). Both on `urenisSeventhTurn`, the board rebuilt from the log. The exact hidden cards
  of that turn aren't in the log (eight of them went to the bottom unseen), so the reproduction
  is of the casts, not of every number the live bot weighed.
- **Fix, two separate pieces; the first built.**
  1. *The library's order (built, the user's yes, 2026-11-17).* Every decision of v2 now reads
     and copies a state in which each library's unseen cards lie in an order made up for the
     turn (`bot/determinize.ts`'s `withHiddenCards`, as it's now named, through `EvalBotController.fairView`).
     The order is made from the cards themselves, each keyed by a hash of the turn, the seat and
     its id, so the real order has no say at all: the same cards lying two ways give the same
     answer, which is what the scenario asks ("casts the same first spell whatever order its
     library lies in", now gate: Fanatic of Rhonas one way up and Scourge of Valkas the other
     for a bot that reads the real order, Scourge both ways now). A top card the seat can see
     stays on top (Future Sight, Oracle of Mul Daya, an opponent's revealed top); the
     opponents' libraries are hidden the same way; and a simulation's random numbers are no
     longer the real game's, so a shuffle or a coin flip in a rollout isn't the one that will
     happen. One order a turn rather than a decision: a plan made in one window reads the same
     in the next, and the pass memo still knows a board it has searched. Left as it was where
     an order can't be made up safely: while a resolution waits to go on, or the decision asked
     names a library card (a scry, a search). Not done: the opponents' hands, which a rollout
     still reads; what a player knows of a library beyond its top (a card they put there),
     which the bot now forgets; several orders averaged, where one sample is still one sample.
     `libraryOrder: "real"` keeps the old reading, for measuring what the knowledge was worth.
     Measured (`bot:ab`, one seat new against three old): 27 wins in 111 four-player games,
     24.3% where even is 25% (95% interval 17.3 to 33.1). Level: the knowledge was worth
     nothing that shows in who wins.
  2. *An engine's turns to come.* A feature beside `drawEngines` and `tokenEngines` for a
     permanent whose trigger pays for every creature (or spell) that comes after it (Terror of
     the Peaks, Scourge of Valkas, Dragon Tempest, Garruk's Uprising, Warstorm Surge), worth
     something on the board before anything has entered under it. `entersPayoffFilters` already
     finds them. Risk: priced too high, they go down ahead of what should be cast; fit it with
     `bot:fit-scenarios` against the scenario and bench.

## 2026-11-17 — Garruk's Uprising cast after Dragonhawk, on an empty board

Status: fixed 2026-11-17 (its two scenarios gate).

- **Seen:** a live game, read from its exported log (seed 4022047087, four players, the seat
  named Player 1). Round five. A Wrath of God two turns before had emptied the board, Ureni and
  Miirym with it. The seat had Stomping Ground, Bountiful Landscape, Shivan Reef, Forest and the
  turn's Mossfire Valley, Arcane Signet, and Frontier Siege on Khans: eight mana in its first
  main phase, the eighth from Mossfire Valley's filter. In hand were Garruk's Uprising,
  Dragonhawk, Fate's Tempest, Terror of the Peaks, Scourge of Valkas and Atarka, World Render.
  It cast Dragonhawk (which exiled Bloom Tender), then the Uprising (which drew an Island), and
  Bloom Tender from exile in its second main phase. The user: "played Garruk's Uprising after
  Dragonhawk instead of before it."
- **Not held too long:** the Uprising was drawn on turn 7 and no earlier turn could cast it
  beside what the seat cast instead: Arcane Signet on two lands, Frontier Siege on four mana
  (the Uprising alone was the other choice, and the Siege is the better one), Ureni on exactly
  seven with {G}{G} left for the second main phase.
- **Right:** the Uprising first, then Dragonhawk. **On this board both orders draw one card**:
  cast second, the Uprising's own enters-draw sees the Dragon, so the turn lost nothing. What
  the order changes is what that card depends on. The enters-draw has an intervening "if" (rule
  603.4): a removal spell on the Dragon in response and there is no card, where "whenever a
  creature … enters" has triggered by then whatever becomes of the creature. And with a
  power-4 creature already out it is two cards against one; there v2 already cast the Uprising
  first, since its enters-draw makes it a good first move by itself.
- **Why:** two things in the turn plan (`planLines`, `bot/turn-plan.ts`), found by tracing the
  rebuilt board.
  1. Its lines begin from the three best single moves (`PLAN_BEAM`), each scored with the turn
     passed after it. The Uprising alone is an enchantment that does nothing: 5.9 over passing,
     beside Dragonhawk's 14.2, Atarka's 11.6, Terror's 9.5 and Scourge's 9.2, the worst of
     five. So no line beginning with it was played at all; the plan had Dragonhawk-then-Uprising
     at 22.5 over passing and no other order to set beside it.
  2. With only the two cards in hand both orders are tried, and they score the same to the last
     digit (48.665 each). Lines are sorted by value, a tie keeps the order they were found in,
     and the better first move's lines are found first: the Dragon's.
  `payoffFirst` named the Uprising throughout (v1 alone casts it first here, then Terror of the
  Peaks), but since the bot audit's Q7 (2026-11-10) it only puts the payoff first among the
  one-move search's candidates, where it wins ties. The plan had no such rule.
- **Scenario:** "casts Garruk's Uprising before the Dragon it would see enter, with three more
  creatures castable" (gate): the live board. Read "chose alice's Dragonhawk, Fate's Tempest"
  with the fix switched off.
- **Fix (built):** once the plan has its line, a payoff (`payoffFirst`'s) that the line casts
  after its first move is moved to the front and the line played again (`replayLine`: each
  move resolved, the turn passed out, scored as any line). That order replaces the line when it
  scores no worse and passes the same crackback check (`lineSafe`). It reorders the moves of the
  line already chosen, so it can't change which cards are cast, and costs one more line's
  simulations, only when the chosen line holds the payoff further back. The strictly better
  case comes with it: Dragon Tempest or Beast Whisperer behind three stronger first moves was
  never tried first either. `scenario-fit.ts`' replay is told (`lastPayoffAhead`), since it
  otherwise plays the first of the best.
- **"No worse" had to mean more than the score.** The first version compared the two lines'
  values, and passed on the scenario's library of forty Forests. On the live game's own library
  (Bloom Tender on top, the Island under it) it still cast the Dragon first: the Dragon first
  exiles Bloom Tender and draws the Island, the Uprising first draws one and exiles the other,
  and the evaluation prices a land in hand 0.4 over a spell. The rollouts turn the library up
  in its real order and the seat doesn't know it, so that difference is nothing it could act
  on; three of four library tops tried went the wrong way by it. So an end that differs only in
  which cards of the library went where also counts as no worse (`sameKnownEnd`: every
  player's life and counters, every permanent, the size of every hand, library, graveyard and
  of exile). The scenario now stacks the live library's top two. The planner's other
  comparisons still read the library's order that way; noted in BACKLOG ("Bots").
- **What the decision diff found: the reordered plan was not kept.** With the reorder alone,
  `bot:diff` against `origin/main` disagreed once in 12,114 decisions on the bench decks (none
  in 8,584 on four decks that run these payoffs): seed 2, turn 30, Aligned Heart ahead of
  Caldera Pyremaw, so the Dragon is the second spell and the Heart's Flurry sees it. Read on
  its board, that turn came out worse. The Heart went on the stack under a cast trigger of the
  bot's own; `holdPass` passes on a searched cast when it is the one new object on the stack,
  and two made the window a searched one. The search there can't see the plan: it cast Abrade
  in response and cracked five Lander tokens, and the Dragon the plan still held had no mana.
  The old order had hidden this, the dear spell being paid for before any window opened. It is
  older than the reorder: on a small board (Monastery Mentor out; Aligned Heart, Caldera
  Pyremaw and Abrade in hand; eight lands) `origin/main` casts the Heart first by itself, then
  Abrade in answer to its own Mentor trigger, and keeps the Dragon in hand.
- **Second fix (built):** a step of the turn plan resolving, with more of the plan to come, is
  passed on rather than searched (`planResolving`): our own main phase, nothing asked, a stack
  of nothing but our own spells and abilities. The line was scored with each step resolved
  before the next. An opponent's spell or ability on the stack is searched as ever, so is our
  own wipe (`holdPass`'s exception), and so is the plan's last step. Scenario: "casts the
  Dragon its plan holds after Aligned Heart, not Abrade in answer to its own cast trigger"
  (gate; `origin/main` ends that turn with the Pyremaw in hand).
- **Checked:** the gate, 277 of 277, with both boards. `bot:diff` against `origin/main`, v2,
  every row read on its board (the game replayed on the working build): six turns differ on the
  bench decks (12 rows in 11,840 decisions over six games), and one turn (2 rows) in 8,808
  decisions on four decks that run these payoffs (`--decks`, new for this: Ureni,
  and the upgraded Draconic Destruction, Tramplesaurus Rex and Temur Roar). One is the reorder:
  Aligned Heart, the Pyremaw from the plan as the second spell, then Abrade. The others are the
  bot passing where it used to answer its own spell: Idol of Oblivion's draw and a Nullmage
  Shepherd activation, both then made as the plan's last step (the Shepherd after the convoke
  spell it would have taken creatures from); Frantic Search cast once Prismari Command has
  resolved, not over it; a Rhonas pump skipped for four more creatures from the plan; and
  Thrill of Possibility, twice left uncast for the plan's Dragon and its Signet. Those two are
  a judgment call, the plan's against the one-move search's. Not benched: the seed 2 game went
  on from its turn 30 to another winner, which is one game and says nothing either way. v1 is
  untouched.

## 2026-11-16 — Terror of the Peaks' triggers at the creatures, when all of them at the player is lethal

Status: fixed 2026-11-16 (its scenarios gate).

- **Seen:** live games, more than once. Several creatures enter together under a bot's Terror of
  the Peaks, their triggers add up to an opponent's life, and the bot kills that opponent's
  creatures with them. The user: "I keep seeing the bots kill an opponent's board before they
  point any damage at face even when the cumulative total of the stack would be lethal."
- **Right:** all of it at the player: they lose, and their creatures go with them.
- **Why:** the triggers go on the stack one at a time, each asking for its target with the ones
  after it still waiting (rule 603.3d). v1 plans them together (`planDamage`,
  `target-polarity.ts`, 2026-10-07), but the plan counted only what the damage kills among
  *permanents*: a player was never one of its kills (`damageToKill` is null for one), and damage
  already on the stack at a player wasn't counted (`damageOnStack` maps objects). v2 searches
  each target, but inside a rollout the triggers still to come are aimed by v1 (`choose-targets`
  is not in `NESTED_DECISION_KINDS`), so by that same plan: at the first trigger, no line it
  played had the rest at the player, and 3 at a player on 9 lost to killing a 3/3. On the
  scenario's board (three triggers of 3, bob on 9 behind Serra Angel, Hill Giant and Grizzly
  Bears, a Hill Giant each for carol and dave) v1 alone aimed Angel, Angel, bob; v2 aimed a Hill
  Giant of each opponent's. With the first trigger put at bob by hand v2 sent the other two
  there: the second one's rollout had a single trigger left, which v1 aimed at bob there whatever
  was on the stack (it did in its own run too), so that line did end with bob dead. One trigger
  that kills alone already went at the player (the 2026-10-14 entry).
- **Scenarios:** "sends three Terror of the Peaks triggers at a player they kill between them"
  (gate; read "aimed at bob's Hill Giant, dave's Hill Giant, carol's Hill Giant" without the
  fix), "sends at a player only the Terror of the Peaks triggers that kill them, the third
  elsewhere" (bob on 6: two at him, the third past him and his creatures) and "kills creatures
  with three Terror of the Peaks triggers that leave a player on 1" (bob on 10: none at him).
- **Fix (built):** a player is a kill in `planDamage`, ahead of every permanent: an opponent
  needs their life less the damage already on the stack at them (`damageOnStackAtPlayers`,
  beside `damageOnStack`), the one who needs the least first, and takes the cheapest set of the
  chunks that covers it, as a permanent does; if the trigger being aimed is in that set it goes
  at the player. Asked for a single chunk too (the last trigger). v1's answer is then the player,
  every rollout aims the later triggers there, and v2 keeps it. `rankTargets`' "damage that ends
  a player" counts the stack's damage at them the same way, for a spell cast over such triggers,
  and passes over a player the stack already kills, and over that player's permanents, which
  leave with them (`bot:diff` on the first cut: a Dragon Tempest trigger behind the ones that
  ended a player went at that player's commander). It reads the life total only (and "can't
  lose life" or "the game"): prevention and life gained in response aren't seen, so a plan can
  come up short against those, as a lethal attack can.

## 2026-11-15 — Dragonlord Atarka's 5 all on one creature

Status: fixed 2026-11-15 (its scenarios gate).

- **Seen:** a live game, round 4. A bot cast Dragonlord Atarka and its trigger dealt all 5 to
  Gisa and Geralf, a 4/4. The user: "bots still don't understand splitting damage".
- **Right:** divide it to kill: 4 on the 4/4 and 1 on something 1 kills.
- **Why:** dividing is two choices, the targets and the shares (rules 601.2d, 603.3d), and the
  bots made only the first. An answer with no `division` is split as evenly as it goes
  (`divisionOf`): over a 4/4 and a 1/1 that is 3 and 2, the 4/4 lives, and the search rightly
  scored all 5 on the 4/4 above it. 4 and 1 was never a candidate. The same for a cast (Forked
  Lightning, Arc Lightning) and an activation.
- **Scenarios:** "divides Dragonlord Atarka's 5 to kill the 4/4 and the 1/1" and "casts Forked
  Lightning for 3 and 1 to kill the 3/3 and the 1/1" (gate; each read all of it on the bigger
  creature without the fix).
- **Fix (built):** `bot/divisions.ts`. Each candidate naming two targets or more carries its
  shares: every target what is lethal to it, the cheapest kills first, and the dearest first
  where that differs; the search plays both out. What it leaves is in BACKLOG ("three tokens of
  one stack as three targets"): the engine's refusal of one stack in two slots, v1's own answer,
  and splits that skip the best creature.

## 2026-11-14 — Reanimate on a one-drop, instead of waiting for something stronger

Status: fixed 2026-11-14 (its scenarios gate), for reanimation and then removal, steal effects, Clones, X spells and tutors to the top of the library.

- **Seen:** room K6DYC, turn 15 (the bot's fourth turn). Jodah's bot cast Reanimate at the user's
  Walking Bulwark, a one-mana 0/3 and the only creature card in any graveyard, with a table of
  Dragons and commanders still to die. The user: bots "struggle to know when they should hold off
  on using a spell to get more value". A watched game had the same: Reanimate on a Wood Elves.
- **Right:** hold it. The same card brings back a seven-drop a few turns on.
- **Why:** a card in hand is worth `hand` (2), a targeted spell an average card (`hand-worth.ts`),
  and a creature on the battlefield more than that, so any target beats holding. The search can't
  see the better target either: nothing in its rollouts dies and is brought back.
- **Scenarios:** "holds Reanimate when the graveyards hold only a one-drop" and "casts Reanimate
  at the six-drop in a graveyard" (gate). The first read "cast at the Bulwark" without the fix.
- **Fix (built):** a spell that takes a card from a graveyard for us (a `take` slot aimed at a
  graveyard) waits for a card of mana value four, or three quarters of what the battlefield's
  creatures cost on average, whichever is more (`takeSlot` in `controller.ts`). v1 doesn't cast
  it below that; v2's search leaves out the targets below it and chooses among the rest. At ten
  life or less it takes what there is. `test/v1-self-harm.test.ts`.
- **The same habit with other one-for-one spells** (the user asked for these too). In the same
  game Abrupt Decay went at a 1/1 Army token and Collective Resistance at the Walking Bulwark; a
  watched game had Progenitor Exarch cast for X = 0. Each waits now, all in `controller.ts`, with
  v2's candidates leaving out what v1 wouldn't cast:
  - *Removal* at an opponent's creature worth less than a Grizzly Bears (6 on `targetValue`'s
    scale; v2 prices it with `rankValue`, so an engine counts) is held (`removesTooLittle`). Not
    from a commander or an attacking creature; a noncreature target is the search's.
  - *A steal* (`gain-control`, or an Aura's "you control enchanted creature") is the same at 9, a
    vanilla 3/3 for three.
  - *A Clone* (`copyOnEnter`) waits for something on the battlefield worth 9
    (`holdsCloneForMore`).
  - *An X spell* isn't cast below X = 3 for an instant or sorcery, or at X = 0 for a permanent,
    unless it kills a player it's aimed at (`xTooSmall`).
  - *An instant tutor to the top of the library* waits for the end of the turn before ours
    (`holdsTopTutor`): the card is drawn in the same draw step, and until then the tutor is still
    in hand. Other tutors are priced by what they find (`hand-worth.ts`) and are cast as before.
  - All of them are off at ten life or less and (but the tutor) with seven cards in hand.
  - Scenarios (gate): "holds Abrupt Decay from a 1/1 token", "spends Abrupt Decay on a creature
    worth the card", "holds Clone with only a mana Elf to copy", "does not cast Progenitor Exarch
    for X = 0", "casts Progenitor Exarch for X = 1"; the rest in `test/v1-self-harm.test.ts`.

## 2026-11-14 — Crux of Fate at its own Dragons, with no opposing creature

Status: fixed 2026-11-14 (its scenario now gates).

- **Seen:** room K6DYC, turn 24, the game's log in hand. Player 1 and Atraxa were out; Meren had
  lands only. Jodah's bot cast Crux of Fate choosing "destroy all Dragon creatures" and destroyed
  nine of its own (The Ur-Dragon, Old Gnawbone, Two-Headed Hellkite, Scion, Morophon, and more).
- **Right:** not to cast it. Neither mode reaches an opponent's creature.
- **Why:** two things together.
  - Jodah's board was 30-odd permanents and a 30-card hand, so one rollout outlasted the 1 s
    budget. The search was cut before it scored anything, and played v1's cast unscored
    (`unscoredCast`), as it does for the rest of such a turn (`tooSlow`).
  - v1 casts what it can. A modal spell's modes are chosen by their targets alone
    (`aimableModes`), so with no targets both of Crux's modes pass and the first is taken, and v1's
    wipe checks read no modal spell (`offerEffect` returns nothing for one).
  - Searched in full, v2 passes on the same board.
- **Scenario:** "does not cast Crux of Fate at its own Dragons when the clock runs out" (gate),
  with a clock that runs out in the first rollout. Before the fix it read `modes: [0]`.
- **Fix (built):** `effectWorth` prices a sweep (`sweepWorth`): what it takes from the opponents,
  shared across them, less what it takes from us. v1 leaves out an untargeted modal mode worth less
  than nothing (`modeHarmsUs`) and doesn't cast an untargeted instant or sorcery that is
  (`harmsOnlyUs`: Wrath of God with only its own creatures). With an opponent's creatures to take,
  it casts the mode that takes them. `test/v1-self-harm.test.ts`.
  - The same game's turn 26, from the log: Teferi's Protection cast in its own upkeep with Meren on
    2 life, phasing out every attacker. v1 now holds "all permanents you control phase out" for an
    opponent's spell or attack to answer (`holdsOwnPhaseOut`), and keeps its mana in its upkeep and
    draw step while only its own abilities are on the stack (`holdsManaForMain`).

## 2026-11-14 — Scion of the Ur-Dragon activated 19 times at once

Status: fixed 2026-11-14 (its scenario now gates).

- **Seen:** room K6DYC, turn 22, Jodah's upkeep. With ~45 Treasures from Old Gnawbone, the bot
  activated Scion 19 times in response to Mana Vault's trigger, all on the stack together: 16
  Dragons went to the graveyard, three activations found none, and only the last copy stood.
- **Right:** one activation. Each copy lasts until end of turn and the last to resolve wins, so
  every one past the first spends {2} to put a Dragon in the graveyard.
- **Why:** the priority search's batches (`simulateRepeated`, `eval-bot.ts`) try an ability as
  many times in a row as the mana allows (up to `MAX_BATCH`, 20), as one candidate. They're meant
  for pumps whose activations add up ("Lathliss on a pile of Treasures"). Scion's don't, but
  only the batch of 20 is compared with the single activation; every activation after the first
  is then "batch replay", unsearched.
  - Measured on the scenario's board: 1, 2, 5 and 20 activations all score 64.30. The evaluation
    counts the 31 Treasures spent for nothing (`extraTokens` and `untappedMana` each fall by 31,
    the score doesn't move), so the batch ties with one activation and whichever Dragon the
    rollout happens to leave copied decides it.
- **Scenario:** "activates Scion of the Ur-Dragon once, not a batch of twenty" (gate). Before the
  fix it read "activated Scion 20 time(s) in a row".
- **Fix (built):** an ability whose effect makes a copy isn't batched (`replacesItself`), and each
  activation past a batch's first costs its score a tenth of a card (`BATCH_STEP_COST`), so a
  batch that only ties with one activation loses to it. The upkeep hold above also keeps mana
  out of an answer to the bot's own upkeep trigger, which is where this batch was played.
  - Still open (`BACKLOG.md`): spare Treasures and untapped mana scoring nothing.

## 2026-11-14 — Lathril (menace) swung into a 7/7 and a 5/5 and died

Status: fixed 2026-11-14 (its scenario now gates).

- **Seen:** room K6DYC, round five, four players, no capture. Meren's bot had its commander,
  Lathril, Blade of the Elves (2/3 menace), and only lands besides. It attacked Jodah, who had
  Old Gnawbone (7/7), Two-Headed Hellkite (5/5), Scion of the Ur-Dragon, Wood Elves and Walking
  Bulwark untapped. Gnawbone and the Hellkite blocked together and Lathril died.
- **Right:** keep Lathril home, or send it at Atraxa, whose Orcish Bowmasters and Rona (1/1 and
  1/3) can't kill a 2/3 together. The user: it killed its commander "for no reason".
- **Why:** v2's attack search predicts every defender's blocks with v1's `declareBlockers`
  (`simulateCombat`). v1 never double-blocks a menace attacker that one of its creatures kills
  alone (`controller.ts`):
  - Gnawbone takes Lathril as a "favorable" single block (it kills it and survives).
  - The gang-block step skips any attacker a lone blocker already kills.
  - The final menace filter drops Gnawbone's lone block (rule 702.111b needs two or more).
  - So v1 answers **no blocks at all**, checked directly on this board. The search saw Lathril
    unblocked, 2 damage and two Elf tokens, while the real defender (a v2 seat) blocked with two.
- **Scenario:** "keeps a menace commander out of a board with two blockers that kill it"
  (gate). Before the fix it read "attacked carol" (Jodah's seat); it now attacks bob (Atraxa's).
- **Fix (built):** v1's blocks keep a menace attacker out of the lone favorable block, and the
  gang-block step pairs it up even when one blocker kills it alone: the pair that kills it for the
  least `gangLoss`, still only when the attacker is worth more than that loss. A blocker that a
  menace attacker used to waste (a lone block, dropped as illegal) now blocks another attacker.
  `test/v1-blocks.test.ts`.

## 2026-10-14 — Terror of the Peaks' 7 at a creature of a player on 4

Status: fixed 2026-10-14 (its scenario now gates).

- **Seen:** room NBMGP, round eight, four players, no capture. Tasigur was on 4 life. The bot cast
  Ureni of the Unwritten, whose trigger put Drakuseth, Maw of Flames onto the battlefield.
  - Terror of the Peaks' trigger for Ureni went at Ghave's Felothar the Steadfast.
  - Its trigger for Drakuseth dealt 7 to Tasigur's own Avenger of Zendikar.
  - Terror then attacked Tasigur for the last 5.
- **Right:** the 7 at Tasigur. It ends them before combat, Avenger and all, and Terror is free to
  stay home as a blocker (the user: it "could have just killed the player before to save a
  blocker").
- **Why:** the answer is v1's aim, the first one v2 scores and what it keeps when its search is
  cut short. On that board, with the live clock, the search most likely was. `rankTargets`
  (`target-polarity.ts`) puts every opponent's target the damage "lands" on first: a player, or a
  creature it kills. Among those it sorts by `targetValue`, so the most valuable creature it kills
  beats the player, even when the damage is lethal to that player.
  - Searched in full, Avenger never wins; it ties with the Plant tokens. The rollout attacks
    Tasigur for lethal whatever the trigger hits, so Tasigur dies in every line. The search then
    sends the 7 at Ghave's Faeburrow Elder.
  - That is defensible, but the user's blocker isn't in it: the rollouts end at the next player's
    untap, so an untapped Terror is worth nothing to them.
- **Scenario:** "aims Terror of the Peaks' 7 at a player on 4, not at that player's creature"
  (gate). It replays the stack as it went, with one simulation so v1's aim stands. Before the fix
  it read "aimed at bob's Avenger of Zendikar".
- **Fix (built):** `rankTargets` now ranks first an opponent whose life a harmful damage slot's
  damage meets (rule 704.5a), ahead of every creature it kills. Their whole board leaves with them
  (800.4a), so no creature of theirs is worth more.
  - Not a player who can't lose life or can't lose the game (`playerCantLoseLife`,
    `playerCantLoseGame`: Platinum Angel), pinned in `target-polarity.test.ts`.
  - The full search is unchanged: there the rollout's attack kills the player anyway. With them
    dead before combat, whether Terror attacks someone else or stays home is the attack planner's
    crackback call.

## 2026-10-14 — Garruk's Uprising before Carnelian Orb of Dragonkind

Status: fixed by 7ab7dcdd (its scenario gates from the start).

- **Seen:** the live site, which was still running e947bf60. Round four, four players. The bot had
  five untapped lands: Forest, two Mountains, Frontier Bivouac and Sheltered Thicket. In hand were
  Garruk's Uprising ({2}{G}), Carnelian Orb of Dragonkind ({2}{R}, taps for {R}), Balefire Dragon
  and Utvara Hellkite. It cast the Uprising, which left two mana and no Orb.
- **Right:** the Orb first, paid with the Mountains and the Forest. Bivouac, Thicket and the Orb
  then pay {2}{G} for the Uprising, so the bot casts both rather than one.
- **Why:** the one-move search scored each move with our own seat passing for the rest of the
  turn. That way the Orb was worth only a rock on the board, while the Uprising was an enchantment
  worth something by itself, so the Uprising won. 7ab7dcdd's `followUps` also rolls out each move
  played to resolution, followed by every move it opens up. Measured that way, the Orb is worth
  the Uprising cast after it.
- **Scenario:** "casts Carnelian Orb of Dragonkind before Garruk's Uprising, then has mana for
  both" (gate). It reproduces at e947bf60 ("chose alice's Garruk's Uprising") and passes at
  a363d84e.

## 2026-10-12 — Roiling Dragonstorm on turn two over Rampant Growth

Status: fixed 2026-10-12 (its scenario now gates).

- **Fix (built):** `earlyMana` (`features.ts`) counts each land past one per land drop the player has
  had (`landDropsHad`: one a turn begun, less the active player's own while it hasn't played one) on
  top of `nonlandMana`, so Rampant Growth's land is a turn-two Arcane Signet: it now scores +8.39 over
  passing against Dragonstorm's +2.44. The leftover enchantment (`otherPermanents` 2 +
  `permanentManaValue` 1) is the other half of the margin, but that's how every noncreature permanent
  is priced, and a mana rock below a card in hand made casting one a loss; the missing term was the
  ramp, not the enchantment.
  - Counting "turns begun" alone read the next player as behind at a rollout's end (the turn has
    begun, its land drop not yet made), so a ramped opponent whose Llanowar Elves was killed fell below
    the two who weren't, and the bot held its Swords to Plowshares in "kills an early Llanowar Elves"
    and "kills a Craw Wurm ramped out on turn two"; counting land drops had keeps both right (margins
    1.8 and 1.0, as before).
  - `bot:diff` against c0568051 (six four-player games): 5 of 12,567 decisions, all in rounds 3–5 —
    two attacks moved to another opponent, Myriad Landscape and Harvest Season fetching lands over a
    spell or a token, and Sakura-Tribe Elder cracked in its own main phase. The last is wrong (its land
    enters tapped either way, and the 0/2 loses a round of blocking; the rollouts end with the turn, so
    they never see the crack at the end of the turn before ours). Held in its own turn, it cracked in
    the next player's upkeep instead, so a creature fetch is now held whenever it isn't due and the
    stack is empty, outside the declare-blockers and damage steps (`holdsCreatureFetch`,
    `controller.ts`; in its own turn, unless a landfall permanent of ours is out), gated by "keeps
    Sakura-Tribe Elder in its own main phase early on" and "… in another player's upkeep early on".
    The rest stand: the two attacks are judgment calls (the same attacker at another opponent, the
    table's strength read differently once ramp counts), and Myriad Landscape and Harvest Season
    ramping in rounds 4–5 is what the term is for.

- **Seen:** room LCKCN, round 2 (four players, the user's seat bot-played): a Temur Dragons deck
  with Temple of Mystery and Shivan Reef out and its land drop made cast Roiling Dragonstorm ({1}{U}:
  draw two, then discard one) with Rampant Growth and Farseek in hand, beside Defense of the Heart,
  Maelstrom Colossus and Scourge of Valkas.
- **Right:** Rampant Growth (or Farseek). On turn two a land ahead of the curve is mana every turn
  after, and the hand is four- and five-drops under a six-mana commander; looting only sorts the hand.
- **Scenario:** "casts Rampant Growth on turn two, not Roiling Dragonstorm" (a gate since the fix; it
  read wrong before it, casting Dragonstorm by 0.05).
- **Why:** v2's search scores the two against passing (18.43): Dragonstorm **+2.45**, Rampant Growth
  **+2.40**.
  - Dragonstorm leaves the hand at seven (cast one, draw two, discard one) and puts an enchantment on
    the battlefield worth `otherPermanents` 2 + `permanentManaValue` 1. That enchantment does nothing
    more until a Dragon bounces it, but it scores like a Sol Ring.
  - Rampant Growth is a land (`lands` 4.5) for a card (`hand` 2).
  - `earlyMana` (+6 a mana through round 2, fading by round 6) prices exactly this acceleration, but
    it reads `nonlandMana`, mana from rocks and creatures only. So a turn-two Arcane Signet counts
    the early bonus and a turn-two Rampant Growth doesn't.
  - `bot:fit-scenarios`: `permanentManaValue` 0.5 → 0.38 or `handManaValue` 0.05 → 0.08 flips it
    and breaks nothing, but only by 0.19 — tuning to one board, not a cause.
- **Likely fix:** count a land beyond the curve (lands on the battlefield past one per round played)
  toward `earlyMana`, the same as a mana rock. That would put Rampant Growth about +6 ahead on turn
  two, and Explore and Sakura-Tribe Elder ahead with it.
  - Risk: an opponent who ramped reads as a bigger threat early, and removal aimed by `earlyMana`
    could go at a ramped player's creatures. The removal scenarios (`kills an early Llanowar Elves`,
    `kills a Craw Wurm ramped out on turn two`) would show it.
  - Lands from the bot's own natural drops never count, so a land-pass turn gains nothing.

## 2026-10-10 — Attackers sent in to die, or to trade, at four players

Status: fixed 2026-10-10 (its scenario now gates).

- **Seen:** "bots keep sending attackers in when they will die, which most of the time is not a good
  idea" — in a four-player game a trade leaves you and the player you traded with behind the other
  two (the user's words; no board saved).
- **Reproduced:** two Hill Giants, a Craw Wurm, and Giant + Grizzly Bears across three opponents against
  a Centaur Courser: v2 sends the Courser at the Giant + Bears player, at the room's 300 ms and unbudgeted
  alike. Bigger boards do the same (a Craw Wurm at a Craw Wurm + Hill Giant). With every opponent level
  (a Giant each) it keeps home, so it's the leading or the double-blocking player it goes at.
- **Right:** keep the creatures home — every attack there dies to a block or a trade.
- **Scenario:** "keeps a creature home when every attack dies to a block" (a gate since the fix; it read
  wrong before it, the Courser at dave).
- **Why (two causes, measured):**
  1. *The block isn't foreseen.* The attack planner (`eval-bot.ts`, `declareAttackersSearched`) scores
     each attack by `simulateCombat` (`bot/simulate.ts`), whose defenders are v1
     (`CombatRolloutController`). v1's `declareBlockers` (`controller.ts`) takes a trade only for an
     attacker worth 2 more than the blocker, and a gang block only where no single blocker kills the
     attacker — so it blocks none of these, and the planner reads the Courser as 3 unblocked damage
     (+1.0, the Wurm +0.5). Live defenders are v2, whose own block search double-blocks both
     (−3.55 and −7.96 against keeping home).
  2. *A trade with the leader scores as a gain.* Foreseen, a Courser-for-Hill-Giant 1-for-1 with the
     leading opponent scores **+1.5**; the same trade with a trailing one, −4.46. `scoreOutcome`
     (`evaluate.ts`) subtracts the strongest opponent at `opponent` 1.0 and the rest at
     `otherOpponents` 0.5 over their average, so the leader's lost creature pays for ours in full,
     and the two who sat out barely count.
- **Fix (built):**
  1. The combat stand-in takes any trade (`CombatRolloutController` sets v1's new `tradeMargin` from 2
     to −∞; v1's own blocks are unchanged). Even trades weren't enough: a live v2 defender traded a
     Colossal Dreadmaw (worth 17) for a Craw Wurm (15), counting the damage the block stopped. The
     planner now assumes the worst a defender will do with a blocker that kills the attacker.
  2. At three or more live players, an attack pays `bystanderShare` (`(n − 2)/(n − 1)`: half at three,
     two-thirds at four) of the creature value it costs us, measured as our creatures' value before
     less after (`eval-bot.ts`, `lessBystanders`; by id it misread a token stack the attack split as
     tokens lost). Kept out of `scoreOutcome`, where removal needs the leader counted in full.
  Every four-player board above now keeps home; head to head the Courser still trades into a Hill
  Giant, which the user's reason doesn't cover. Risk: fewer attacks into a leader about to win who
  could trade; lethal swings are unaffected (the win term dwarfs it).

## 2026-10-10 — A Mountain played where the Forest would cast Sakura-Tribe Elder too

Status: fixed 2026-10-12 (its scenario now gates).

- **Fix (built):** a land drop is ranked first by whether the spell the bot casts first after it —
  the dearest it would cast, as v1's `act` picks — leaves another castable once it has resolved
  (`castTogether` in `controller.ts`), then by the one-at-a-time count as before (the two a
  `LandReach`, compared by `compareReach`); v1's `bestLand` and v2's land search (`eval-bot.ts`,
  which searches only the lands that reach furthest) both use it. The Forest now reads 2 together
  against the Mountain's 1.
  - Not "the best pair", as the outline had it: with the Mountain, Sakura-Tribe Elder and Frostcliff
    Siege fit together too, so every pair tied; but the bot casts Battlecrier first (the dearest,
    level with the Siege and listed first) and then neither. Following its own first pick measures
    the turn it will actually play, at one simulation a land.
  - `bot:diff` against the earlyMana fix (six four-player games): 4 of 12,579 decisions, all land
    drops from round 5 on — Smoldering Marsh over a tapped Dakmor Salvage, Command Tower over
    Evolving Wilds and Sulfur Falls over a Mountain, each an untapped land or a colour that lets the
    turn's first spell be followed (right), and Cabaretti Courtyard over Fabled Passage (a judgment
    call, not checked by hand: the replay's board drifted from the diff's).

- **Seen:** room FU6RP, turn 11 (four players, the user's seat bot-played): the bot played a Mountain
  and cast Temur Battlecrier, with a Forest in hand that would also have cast Sakura-Tribe Elder.
- **Board:** Island, Hinterland Harbor, Mountain and Sol Ring out; in hand a Mountain, a Forest,
  Temur Battlecrier ({G}{U}{R}), Sakura-Tribe Elder ({1}{G}, {G} once Battlecrier's out), Frostcliff
  Siege and An Offer You Can't Refuse. The Harbor was the only green source.
- **Right:** the Forest — Forest, Island and Mountain cast Battlecrier, the Harbor the Elder. With the
  Mountain, Battlecrier takes the Harbor's {G} and the Elder has none.
- **Scenario:** "plays the Forest that casts Temur Battlecrier and Sakura-Tribe Elder, not a Mountain"
  (a gate since the fix; it read wrong before it, choosing the Mountain).
- **Why:** v1's `bestLand` (`controller.ts`) ranks lands by `castableAfterPlay` — how many spells are
  castable *one at a time* after the land — and every spell here is, after either land, so they tie.
  The colour tie-break ties too (green and red are both on the board already: 2 wanted pips each), and
  a tie keeps enumeration order: the Mountain, listed first. v2's search scores each land, but its
  rollouts pass our own seat, so neither land's rollout casts a second spell; v1's pick, scored first,
  wins the tie.
- **Fix (outline):** in `castableAfterPlay`, look one spell deeper: for each castable spell after the
  land, cast it (and let it resolve) and count what's still castable, keeping the best pair — "how
  many spells this land casts together this turn" — as the first key, the single count after it.
  Risk: cost (a simulation per spell per land, on top of today's one per land; capped to the few
  spells the bot would cast), and a pair that isn't what the bot then plays (it may cast the bigger
  spell alone); the land drop is cheap to get right here, as the mana is all known.

## 2026-10-10 — Sarkhan, Soul Aflame copies a Dragon and loses the discount the next one needs

Status: open, fix not wanted for now (the user, 2026-10-10); the scenarios stay as recorded.

- **Seen:** "the bot doesn't know when to let Sarkhan, Soul Aflame transform into a Dragon" (no
  board saved) — the user's case: it didn't copy **Summon: Bahamut** as it entered.
- **Not reproduced (Bahamut):** precombat with Sarkhan unsick, at two and four players, with and
  without the room's 300 ms clock, v2 casts Bahamut before combat, copies it and attacks as the
  9/9 every time; the engine's copy is right too (no lore counters, so rule 714.4 leaves him). The
  one way it declines is when chapter I's "destroy up to one target nonland permanent" is aimed at
  Sarkhan himself — rightly, as he's about to be destroyed — which the bot's own aim doesn't do.
  Held as a gate: "has Sarkhan, Soul Aflame become Summon: Bahamut". The live board differed in
  something not yet known (whether Sarkhan came down that same turn, whether Bahamut came after
  combat or some other way than cast).
- **Reproduced instead:** over the other spots that matter, v2 copies precombat with Sarkhan unsick
  and declines postcombat or with Sarkhan summoning sick, and gets this one wrong.
- **Wrong spot:** precombat, ten Mountains, two Shivan Dragons in hand. The first is cast at the
  discount ({3}{R}{R}); Sarkhan's trigger asks, and the bot copies it. As a copy, Sarkhan has Shivan
  Dragon's abilities, not "Dragon spells you cast cost {1} less", so the second Shivan ({4}{R}{R},
  five Mountains left) can't be cast this turn.
- **Right:** decline, cast the second Shivan at the discount, and copy *that* one when its own
  enters trigger asks: two Dragons on the board and Sarkhan still attacking as one.
- **Scenario:** "keeps Sarkhan, Soul Aflame himself while his discount casts another Dragon"
  (training; reads wrong today, choosing the copy). Its gate twin, "has Sarkhan, Soul Aflame become
  the Dragon it can attack as", holds the spot it gets right.
- **Why:** v1's `chooseModes` prices the "you may" with `effect-worth.ts`, which has no worth for
  `become-copy`, so it's a tie and declining wins. v2's decision search (`bestDecision`,
  `eval-bot.ts`) overrules it: it plays each answer out, but the rollouts pass our own seat, so
  neither answer's rollout ever casts the second Dragon. What's left is the copy's 5 in the air
  this combat against Sarkhan's 2/4, and accepting wins.
- **Fix (outline):** before accepting a "you may" whose effect changes the source's own text (a
  `become-copy` of the source, until end of turn), ask what it costs this turn — as
  `reducerFirst` does: compare the spells castable once each answer resolves
  (`legalActionsAfter` on `[accept, passes…]` and `[decline, passes…]`), and if declining keeps a
  cast that accepting loses, decline (the next Dragon's trigger offers the copy again). Contained
  to `chooseModes` / the decision search for this effect kind. Risk: declining a copy when the
  spell kept is one the bot then doesn't cast (a sorcery-speed one after combat), losing the
  attack for nothing — so only where the lost spell is a Dragon that would re-offer the copy, or
  check that the bot's own priority answer casts it.

## 2026-10-08 — Klauth's mana: all white, asked one unit at a time

- **Seen:** the bot "has no clue how to add mana in any combination of colors", and the choice is
  asked as modes — 50+ decisions when a lot of creatures attack (Klauth, Unrivaled Ancient: "add X
  mana in any combination of colors, where X is the total power of attacking creatures").
- **Right:** the colours the hand's spells need — Klauth's deck is red and green, the mana only casts
  spells — asked as one decision, not one per unit.
- **Scenario:** "splits Klauth's mana into the colours its hand casts" (training) — Klauth and two
  Craw Wurms attack (16 power), Lightning Bolt and a Craw Wurm in hand: the pool comes out
  sixteen {W}, after sixteen `choose-modes` decisions.
- **Why, the decision:** `addManaChoice` (`effects.ts`) offers "N mana in any combination of …" as
  one choice of split only while there are at most `MAX_MANA_SPLIT_MODES` (35) splits; over five
  colours that's three units. Past it, each unit's colour is its own `modal` choice of five, up to
  1,000 — for a human seat too, one prompt per point of power.
- **Why, the colour:** v1's `chooseModes` scores each mode by `effectWorth`, which prices {W} and
  {R} alike, so the tie goes to mode 0, white, every unit. v2 searches each of the sixteen (a
  rollout per colour per unit) and the evaluation doesn't read the pool's colours either, so v1's
  pick stands.
- **Fix (outline):** two parts.
  1. *The bot's colours* (contained): in v1's `chooseModes`, when every mode is a single-colour
     `add-mana`, pick the colour the hand needs most that the pool (already holding the earlier
     units) and the untapped lands don't cover — the coloured pips of the spells in hand, honouring
     a spend restriction (Klauth's is spells only), then the commander's colours. v2 takes v1's
     answer for these without a search: the evaluation can't see the difference, and sixteen
     searched units are most of a big attack's time.
  2. *The decision's shape* (a design call): one decision for the whole split — a new decision kind
     ("share N mana among these colours", counts per colour summing to N) through the decision
     registry, with a client prompt of per-colour steppers and a bot answer from part 1. Cheaper
     middle ground: give each per-unit choice "the rest as {X}" modes, ending the run in one pick.
  Might break: a deck whose hand needs nothing still gets some colour, which is harmless; the new
  decision kind touches engine, protocol, server and client together.
- **Status:** fixed, both parts (the user chose the one split prompt, 2026-10-08). Past 35 splits
  `addManaChoice` raises one `split-mana` decision (`decisions/split-mana.ts`, `Game.applyManaSplit`):
  how many of each colour, summing to N. v1's `chooseManaSplit` fills the hand's coloured pips
  less the pool first, then shares the rest among the commander's colours (or the hand's); v2 has
  no candidates for it and takes v1's. The client's prompt is a `CountStepper` per colour. The
  scenario gates: sixteen mana as eight {R} and eight {G}, in one decision.

## 2026-10-08 — a basic played over a fetch land with a landfall payoff out

- **Seen (the user's rule):** with landfall triggers on the board and the mana not needed, the bot
  plays a regular land where any fetch land would do more: a fetch is two lands entering, itself and
  the land it finds, so two landfall triggers to a basic's one.
- **Right:** the fetch, whenever every land in hand casts the same this turn.
- **Scenarios:** "plays Evolving Wilds over a Forest for two landfall triggers", "plays Wooded
  Foothills over a Forest …" and "plays Evolving Wilds over a tapped Jungle Hollow …" (training) —
  five Forests out, Rampaging Baloths, and a Grizzly Bears in hand that casts either way: all three
  play the other land.
- **Why:** every land casts the same (`castableAfterPlay` looks past a fetch's crack already), so
  v2 searches them all with v1's pick first, and the search can't tell them apart: its rollouts
  never crack the fetch, so the second landfall trigger never appears, and the lands tie. On a tie
  v1's `bestLand` decides: first the tapped land (Jungle Hollow), then the land making the colours
  the hand wants — the Forest's green for the Bears, where a fetch makes no mana itself. With an
  empty hand the fetch scored 0 like the Forest and won only by being listed first, so a board with
  nothing to cast hid the miss.
- **Fix (outline):** in `bestLand`, ahead of the tapped and colour tie-breaks, prefer a land with a
  free fetch (`isFreeFetch`, or any fetch the bot would crack) when a landfall permanent of ours is
  on the battlefield (`isLandfallPermanent`) — the castable count already tied, which is the user's
  "doesn't need the mana". Separately, a fetch could count the colours of what it can find in the
  colour score, which would help without a landfall payoff too. Might break: a fetch whose life
  payment the bot won't make (`FETCH_LIFE_FLOOR`) or with nothing left to find shouldn't win —
  gate it on the crack being one the bot would make; and v2's search still ties, so v1's order has
  to carry it, as it does today.
- **Status:** fixed (the user asked, 2026-10-08), in both bots. v1's `bestLand` puts a fetch it would
  crack at once (`crackedOnPlay`: `isFreeFetch` asked of a copy with it played, and a land left in
  the library) ahead of the tapped and colour tie-breaks while a landfall permanent of ours is out.
  v2 alone still lost to Jungle Hollow's life, its rollouts never cracking the fetch, so its land
  search now scores such a fetch as the drop and the crack together (`scoreLandDrop`, any fetch,
  landfall or not). All three scenarios gate, with a guard: no landfall payoff, the Forest over a
  Wooded Foothills that only costs life. bot:diff v1 (40 games): 39 of 82,803 decisions, every one
  a fetch over another land with a landfall payoff out (Bojuka Bog six times — its graveyard exile
  held for later).

## 2026-10-08 — Young Pyromancer cast before Shiko and Narset, so Swords to Plowshares wasn't copied

- **Seen:** Kykar cast Young Pyromancer, then Shiko and Narset, Unified from the command zone,
  then Swords to Plowshares at Adeline with Shiko still on the stack. Swords was the turn's third
  spell, so Flurry ("whenever you cast your second spell each turn") had nothing to copy, even had
  Shiko resolved first.
- **Right:** Shiko first, Swords second — Flurry copies it and a second creature is exiled — then
  Pyromancer.
- **Scenario:** "casts Shiko before Young Pyromancer so Swords to Plowshares is copied" (training)
  — Shiko in the command zone, Young Pyromancer and Swords in hand, eight lands, Adeline and a Serra
  Angel across: casts Young Pyromancer first. Beside the gate's "casts Shiko first so the Lightning
  Bolt after her is copied", which passes: there's no second payoff in that hand.
- **Why:** no search at all (`via: "payoff first"`, 0 simulations). `payoffFirst`
  (`controller.ts`, both bots) returns the first cast payoff in the offer list that leaves another
  spell castable after it, and Young Pyromancer and Shiko are both cast payoffs (`isCastPayoff`).
  Pyromancer came first. Then Shiko went second through the same return, which doesn't record
  `actedOn` — the Guttersnipe entry's miss — so Swords was searched afresh and cast in response.
- **Fix (outline):** in `payoffFirst`, with several cast payoffs on offer, put one whose trigger
  counts the turn's spells (`nthEachTurn`, Flurry) first, since its window is the turn's first
  spells; and while such a payoff is ours with its spell still to come (spells cast this turn one
  short of its `nthEachTurn`), don't hand that spell to another payoff through `payoffFirst` when
  a spell it would copy (one that targets) is castable — leave the choice to the search, whose
  `"acting"` rollout sees the copy. Plus the Guttersnipe fix, so Swords waits for Shiko to
  resolve. Might break: a hand where the plain payoff first is better (Pyromancer before a pile
  of instants, with Flurry worth only a card) — the search would still weigh that once the
  shortcut stops deciding.
- **Status:** fixed as outlined (the user asked, 2026-10-08): `payoffFirst` tries a spell-count payoff
  (`spellCountPayoff`, read off the trigger's `nthEachTurn`) before the others, and while one of ours
  waits for its spell (`spellCountPayoffWaiting`) doesn't hand that spell to a payoff that targets
  nothing when a spell Flurry would copy is castable. With the Guttersnipe fix below, the scenario —
  now the whole turn: Shiko, Swords (copied, both creatures exiled), Pyromancer — gates. v1 shares
  `payoffFirst` but has no search for the held slot, so it falls to v1's usual order (bot:diff, 40
  games: seed 25 cast Lier there, not Monastery Mentor; Flurry draws either way).

## 2026-10-08 — a kill through Towering Titan's trample passed up

- **Seen:** found while chasing the Titan report below, not in a live game. Twice the bot could
  sacrifice one wall to Towering Titan for trample and kill an opponent, and passed both times.
- **Right:** one wall for a player eliminated, every time.
- **Scenarios:** "gives Bob's attack on Carol trample with Towering Titan to finish her"
  (training) — a bystander: Bob's Craw Wurms and Colossal Dreadmaw into Carol's chump blocks,
  Carol on 12, trample takes her to −2; and "tramples a chump-blocked Towering Titan over for
  lethal" (training) — Alice's 17/17 Titan chumped by a Bear, every opponent on 15. Both pass
  when the Titan is activated once (checked by forcing it).
- **Why:** the search sees both kills and scores them below passing: −19.2 against −7.1, and
  24.5 against 33.1. `scoreOutcome` (`evaluate.ts`) is our position minus the strongest
  opponent's and a share of the *average* of the rest, and nothing counts how many opponents are
  left. Killing the weakest opponent (Carol, low on life and cards) takes her out of that average,
  which goes *up* — the kill reads as a loss. With opponents alike, the player removed leaves the
  strongest and the average where they were, so the kill scores about nothing and the wall
  sacrificed decides it. The same blind spot prices every elimination, not just this card's:
  a burn spell at a player's face, an attack that finishes someone off.
- **Fix (outline):** reward each opponent eliminated. Either a fixed bonus per opponent who has
  lost (a new weight, well above a creature and well below `WIN`), or let an eliminated opponent
  stay in the average at a floor score, so removing the weakest lowers it rather than raising it.
  Might break: kill-chasing over the real threat (finishing a harmless player while the leader
  runs away), and the four-player benches' balance — it needs the scenario gate, `bot:diff` and
  an A/B run, not just these two scenarios.
- **Status:** fixed with the first part, valued as the user suggested — more as the game goes
  on: a new weight, `eliminations` (20), adds each opponent eliminated scaled by the round
  (`eliminationShare`: a quarter in round 1, all of it from round 10). Both scenarios gate (the
  bystander one flips between 8 and 12). The second part was tried and dropped: averaging over
  the starting seats closed only 3–4 points of each gap, and a decision-diff showed it also
  halved the second opponent's weight in every three-player endgame (Jaws of Defeat moving off
  the trailing player). Champions keep `eliminations` 0.

## 2026-10-08 — Towering Titan's sacrifice activated several times

- **Seen:** while one opponent attacked the user with everything, a third seat's bot (Abzan
  Armor, Felothar's deck) activated Towering Titan's "Sacrifice a creature with defender: All
  creatures gain trample until end of turn" several times, throwing away walls. The first
  activation can be a real play (the attacker's blocked creatures trample over the user's
  blockers), but every one after it gains nothing: trample doesn't stack.
- **Right:** at most one activation a turn, and only when the trample changes a combat.
- **Scenario:** none kept — **not reproduced.** Every board tried had v2 activate the Titan zero
  times: the bot's own turn with the Titan chump-blocked (Felothar out or not); an opponent
  attacking the bot, lethal or not; and the reported shape, Bob attacking Carol with Craw Wurms and
  a Colossal Dreadmaw into chump blocks while Alice holds the Titan and four walls. Likewise v1,
  and v2 under a live-room clock (`timeBudgetMs` 300 and 40).
- **What's known:** the default `"turn"` horizon rolls out past cleanup, so trample itself never
  scores (`evasivePower` in `features.ts` counts it only while it lasts); only the damage it
  lets through does. A second activation lets no more through, and a sacrificed wall costs
  `creatures`/`toughness`, so the repeat should score below passing. Something on the live board
  made a sacrificed wall read as a gain, or a repeat look like a fresh choice. Leads: a wall with
  value when it leaves (a token, a death trigger), the batch path (`simulateRepeated`, which
  re-offers `previous` with a fixed `sacrifice`), or the repeats spread over separate windows.
  The Capture button on the next sighting would settle it.
- **Seen on the way (not the report):** the opposite miss is reproducible — the entry above.
- **Status:** not reproduced.

## 2026-10-08 — an instant cast in response to the bot's own Guttersnipe

- **Seen:** the bot cast Guttersnipe, then an instant with Guttersnipe still on the stack. The
  instant resolved first, and Guttersnipe's 2 damage to each opponent was lost.
- **Right:** let Guttersnipe resolve, then cast the instant, which triggers it.
- **Scenario:** "lets Guttersnipe resolve before casting Lightning Bolt" (training) — four
  Mountains, Guttersnipe and Lightning Bolt in hand, Grizzly Bears across: casts Guttersnipe,
  then Bolts the Bears in response.
- **Why:** the same miss as the Archmage Emeritus entry below (2026-10-06), and a second gap
  behind it. Guttersnipe goes out through `payoffFirst`'s early return in `EvalBotController.act`,
  which doesn't record `actedOn`, so the next window isn't a held pass (`holdPass`) but a
  fresh search. In that search `castPayoff` — which turns on the `"acting"` rollout, the one
  where our own seat casts its spells later in the turn — reads the battlefield, hand and
  command zone but not the stack, so with Guttersnipe on the stack it's false and the rollout is
  the default `"combat"`, where our seat casts nothing. Passing is scored as Guttersnipe
  resolving with the Bolt never cast; Bolting the Bears now scores higher.
- **Fix (outline):** both parts. Record `actedOn` on the early returns that cast our own spell
  (`payoffFirst`, landfall-first, reducer-first), so the window after passes while it resolves —
  the Archmage entry's fix. And let `castPayoff` count our own payoff on the stack, so a window
  that is searched with it there (an opponent responded, a trigger landed, so `holdPass`
  doesn't apply) rolls our seat out acting, where the Bolt cast after it resolves scores the
  2 damage to each opponent. Might break: the first, nothing deliberate (a response to our own
  spell was never a searched choice). The second turns on `"acting"` in more windows — those
  rollouts cost more, and the tie in `act` goes to acting, so a window with a payoff on the
  stack could still cast in response on a tie; the scenario would show it.
- **Status:** fixed, both parts: `payoffFirst`, `reducerFirst` and landfall-first record `actedOn`
  (`EvalBotController.acted`), so the window after passes while the spell resolves; and `castPayoff`
  counts a payoff of ours on the stack. The scenario gates.

## 2026-10-07 — a fetch land not counted as this turn's mana

- **Seen:** the bots don't see a fetch land that can get an untapped land as mana for this turn,
  so they don't favour it even when cracking it would let them cast a spell that turn.
- **Right:** a fetch that finds an untapped land (Wooded Foothills for a Forest) is as good as
  that land this turn. Played and cracked, it casts what the land would.
- **Scenario:** "plays Wooded Foothills over a tapped Jungle Hollow to cast Birds of Paradise"
  (training) — turn one, Wooded Foothills, Jungle Hollow and Birds of Paradise in hand, a library
  of Forests: plays Jungle Hollow.
- **Why:** both bots rank land drops by what each casts right after it's played: v1's
  `bestLand` by `castableAfter` (`controller.ts`, `castableAfterPlay`), and v2 only searches the
  lands that cast the most. That look stops at the land drop, before the crack, and a fetch
  makes no mana itself, so the fetch reads as casting nothing: a tie with Jungle Hollow, and on
  a tie `bestLand` takes the tapped land. (Cracking itself is fine: once the fetch is down,
  `isFreeFetch` cracks it at once.)
- **Fix (outline):** in `castableAfterPlay`, look past a fetch as it does past a shock land's
  "pay 2 life?": when the land just played has a free fetch ability (`isFreeFetch`), carry the
  look on through activating it, every player passing so it resolves (as `reducerFirst`
  resolves a reducer), and answering its search as the bot would (the land its
  `choose-from-zone` answer picks), then count what's castable. A fetched land that enters
  tapped (Evolving Wilds, Terramorphic Expanse) then rightly counts as nothing, and a fetch
  whose life payment the bot wouldn't make (`FETCH_LIFE_FLOOR`) isn't looked past. Might break:
  the extra simulated steps cost time on every land drop holding a fetch (a few
  `legalActionsAfter` calls, each a cloned game), and the search's answer has to be the same
  one the bot gives later, or the land drop counts a land the crack won't find.
- **Status:** fixed: `castableAfterPlay` looks past a free fetch's crack (`fetchCrack`, `settledAfter`, on
  `ControllerView.viewAfter`, a new whole view of the throwaway copy): the activation, every player
  passing so it resolves, and its search answered through `answerAwaited`, the bot's own answer.
  The scenario gates, beside "plays a Forest for Birds of Paradise, not Evolving Wilds" (a fetch
  whose land enters tapped still counts as nothing)). Settling the stack fixed an older miscount on the way: a land with
  an enters trigger (a scry land, a gain land, Bojuka Bog) read as casting nothing while the trigger
  waited, so an untapped basic always beat it; now a tie plays the tapped land, as `bestLand` intends
  (bot:diff: 16 of 14,295 v2 decisions and 61 of 82,489 v1, all land drops of that kind).

## 2026-10-07 — a second destroy trigger aimed at what the first was already destroying

- **Seen:** with two Summon: Bahamuts, one's "destroy up to one target nonland permanent" chapter
  trigger was on the stack, and the other's was aimed at the same permanent.
- **Right:** the permanent the first trigger destroys is gone either way; the second goes at the
  next-best target.
- **Scenario:** "aims a second Summon: Bahamut trigger away from the first one's target"
  (training) — two Bahamuts enter, Serra Angel and Grizzly Bears across: both triggers take the
  Angel. The bot there gets one simulation, standing in for the live clock.
- **Why:** both bots aim a trigger with v1's `chooseTargets` (`controller.ts`: `aimedTargets`,
  `rankTargets`), which ranks the legal targets by value and never reads the stack, so the Angel
  is still the best target. v2 searches the choice with v1's pick scored first, and with its
  full budget it finds the Bears on this small board. Live, rooms give the bot a clock
  (`timeBudgetMs`, `Room.addBot`), and on a big board it runs out early, so v1's pick stands.
- **Fix (outline):** in `chooseTargets` (and the cast path through `aimedTargets`), drop from a
  harmful slot any permanent already doomed by our own destroy/exile effect on the stack (a
  stack object we control whose effect is destroy or exile and whose target is that permanent),
  unless no other worthwhile target is left. Might break: a permanent with indestructible or a
  regeneration shield, where a second destroy doesn't help either, and a target the first
  effect might lose (a hexproof grant in response) — rare, and still better aimed elsewhere.
- **Status:** fixed: v1's `aimedTargets` (which v2 scores first, and falls back on when its clock
  runs out) passes over, in a harmful slot, a permanent our own destroy or exile on the stack is
  already taking (`doomedByOurStack`: the stack object's card effect, a `destroy`/`exile` of a slot
  at its top level or in a `sequence`) while something else on the opponents' side is left. The
  scenario gates, still at one simulation.

## 2026-10-07 — Miirym cast instead of Urza's Incubator, which would have paid for both

- **Seen:** the bot cast Miirym, Sentinel Wyrm with Urza's Incubator also in hand. Incubator
  first, naming Dragon, would have made Miirym cost {2} less, and both fit in the turn's mana.
- **Right:** Incubator (3) naming Dragon, then Miirym for {1}{G}{U}{R} (4): two spells for
  seven mana instead of one.
- **Scenario:** "casts Urza's Incubator first so Miirym fits in the same turn" (training) — seven
  lands, both in hand: casts Miirym.
- **Why:** no bot knows a cost reducer makes the next spell cheaper. v1 casts the castable spell
  with the highest mana value (`controller.ts`'s `act`, the `spells.reduce` on `manaValueOf`), so
  Miirym (6) beats Incubator (3); v1 gets this scenario wrong too. v2's search scores each cast
  with rollouts that pass our own seat (the `"acting"` rollout is only for cast payoffs,
  `castPayoff`), so Incubator first reads as a three-mana artifact that does nothing this turn,
  and Miirym's later cast is never seen.
- **Fix (outline):** a sequencing rule beside "payoff first" (`payoffFirst`, `eval-bot.ts`): when
  a castable cost reducer (`costModification.reduceGeneric`, Incubator's chosen type included)
  lets the mana left after it still cast a spell in hand it reduces — one that the mana couldn't
  cast with the reducer's cost spent unreduced — cast the reducer first. Then the "choose a creature
  type" answer must name the type that spell has (check `answerAwaited`'s `choose-creature-type`
  picks Dragon here). Might break: a reducer cast first when the bigger spell alone was the
  better play (a wipe, a must-answer threat); keep it to turns where both fit.
- **Status:** fixed, in two parts. `reducerFirst` (`controller.ts`, both bots, beside
  `payoffFirst`): a castable reducer goes first when, resolved with its creature type named as the
  bot would (`chooseCreatureType`: Dragon), a spell castable now still is and that spell first
  would leave the reducer uncastable. And the auto-payer had paid Incubator's {3} with all three
  Forests, so even then Miirym had no green: generic mana now weighs each colour against the
  sources the payment leaves, and a reducer being paid for counts the cards it reduces at their
  reduced cost (`mana-keep-colors.test.ts`). The scenario gates; played out, the bot casts
  Incubator, names Dragon and casts Miirym.

## 2026-10-07 — fetch lands cracked before a landfall payoff was cast

- **Seen:** Kresh cracked five fetch lands (Rocky Tar Pit, Terramorphic Expanse, Escape Tunnel,
  Evolving Wilds, Fabled Passage), then cast Omnath, Locus of Rage and played Cinder Glade — one
  landfall trigger where Omnath first would have made six.
- **Right:** cast the landfall payoff first, then crack the fetches: every land that enters after
  it is another trigger.
- **Scenario:** "casts Omnath, Locus of Rage before cracking its fetch lands" (training) — six
  basics, Evolving Wilds, Fabled Passage and Terramorphic Expanse out, Omnath in hand: cracks a
  fetch.
- **Why:** not the search — a fixed rule ahead of it. Both bots crack a free fetch
  (`isFreeFetch`: a land that sacrifices itself for a land and costs no mana) the moment they
  can, before any spell: v2 in `eval-bot.ts`'s priority choice ("fetch"), v1 in `controller.ts`'s
  `act`. The rule that puts a landfall permanent first ("landfall first", `isLandfallPermanent`)
  only runs when a land drop is available, so it never weighs a fetch.
- **Fix (outline):** in both places, let a castable landfall permanent go before a free fetch, as
  it already goes before a land drop. Care where the fetch's land pays for the payoff (Fabled
  Passage's land enters untapped at four lands): crack only what the cast needs, or compare
  `castableAfter` with and without the fetch. Might break: the gate's fetch scenarios and a turn
  where the payoff costs more than the mana on hand.
- **Status:** fixed as outlined, both bots: a castable landfall permanent goes before a free fetch
  as it did before a land drop. The scenario's board was given a seventh basic: Omnath costs seven,
  so with six it wasn't castable before a fetch at all, and the right line there — crack only
  Fabled Passage, whose land enters untapped, cast Omnath, then the rest — is still not one either
  bot plays. The scenario gates.

## 2026-10-07 — Dragon Tempest cast after a Dragon instead of before it

- **Seen:** with Dragon Tempest and a Dragon in hand and mana for both, the bot cast the Dragon
  first and Tempest after, so neither of Tempest's triggers saw the Dragon enter.
- **Right:** Tempest first, then the Dragon: it enters with haste and deals X damage (X = Dragons
  you control) to any target.
- **Scenario:** "casts Dragon Tempest before the Dragon it pays off" (training) — eight Mountains,
  Furnace Whelp out, Tempest and Shivan Dragon in hand, Grizzly Bears across: casts Shivan Dragon.
- **Why:** the priority search (`bot/eval-bot.ts`) scores each cast with rollouts that pass our
  own seat for the rest of the turn, so Tempest first reads as an inert two-mana enchantment and
  the Dragon first as a 5/5 flier. The `"acting"` rollout, which plays out the rest of our turn,
  is switched on by `castPayoff` only for "whenever you cast" payoffs (Shiko and Narset, prowess),
  not for "whenever a creature you control enters" ones.
- **Fix (outline):** widen `castPayoff` to an enters payoff (an `enters-battlefield` trigger with
  `who: "you-control"`) on the battlefield or in hand while a creature it would see is also in
  hand, so the search scores Tempest with the Dragon cast after it. Then check v1's own cast order
  (`controller.ts`) under that rollout puts the payoff first — if v1 casts the Dragon first in
  the rollout, the line still isn't seen — and it does: v1 casts the highest mana value first
  and gets this scenario wrong too (checked 2026-10-07), so it needs a "payoff first" rule for
  enters payoffs as well. Might break: turns where the wider `"acting"` rollout
  costs time (Soul Warden-style lifegain triggers are common enters payoffs); check with the gate
  and `bot:diff`.
- **Status:** fixed through `payoffFirst` rather than the `"acting"` rollout: an enters payoff
  (`entersPayoffFilters`) goes first when a creature it would see enter is castable now and still
  castable once the payoff has resolved (every player passing once, asked of `legalActionsAfter`),
  both bots. The scenario gates.

## 2026-10-07 — a Spacecraft stationed past its last threshold

- **Seen:** bots station Spacecraft that already have every station band lit, tapping a creature
  for charge counters that do nothing.
- **Right:** past a Spacecraft's highest station threshold (rule 721.2; Hearthhull's 8+), more
  charge counters add nothing, so stationing only costs the tapped creature — a blocker or an
  attacker lost. Almost never worth it.
- **Scenario:** "does not station a Spacecraft past its last threshold" (training) — Hearthhull,
  the Worldseed at 10 charge counters, Craw Wurm untapped, a Centaur Courser across the table,
  postcombat main: the bot stations with the Wurm.
- **Why:** nothing in the bots knows about station. The evaluation's `counters` term
  (`bot/features.ts`) counts every counter not in `UNSCORED_COUNTERS` — charge counters included,
  uncapped — at weight 0.5 each (`bot/evaluate.ts`), so tapping a 6-power Wurm reads as +3.0
  against about 0.5 for keeping it untapped (`untappedCreatures`).
- **Fix (outline):** in `features.ts`, cap a station card's charge counters at its highest
  `stationBand` threshold (the largest `gte n` among its statics' charge-counter conditions), so
  counters past it score nothing and stationing reads as just the tapped creature. Might break: a
  Spacecraft whose own ability spends or counts charge counters (check the pool's Spacecraft for
  one before capping), and the gate's station scenarios.
- **Status:** fixed as outlined (`chargeCap`; no Spacecraft in the pool spends charge counters, and
  The Eternity Elevator, which counts them for mana, stays uncapped). A partner gate scenario
  checks the bot still stations Hearthhull from 4 counters to 10. This was most of World Shaper's
  trouble (the user: Hearthhull stationed with practically every creature); the wider point — any
  tapped creature is a blocker gone — landed the same day: a cast or activation that leaves the
  crackback lethal ranks below every safe move (`tapsIntoCrackback`; gate: "does not station its
  only blocker into a lethal crackback").

## 2026-10-07 — a Mountain played over Stomping Ground with Birds of Paradise in hand

- **Seen:** on turn one, alice played a Mountain with Stomping Ground and Birds of Paradise in
  hand (and no Forest), so nothing was cast.
- **Right:** Stomping Ground, paying 2 life so it enters untapped, then Birds of Paradise: three
  mana on turn two.
- **Scenario:** "plays Stomping Ground over a Mountain to cast Birds of Paradise" (training) —
  plays the Mountain.
- **Why:** two halves. v1's `bestLand` ranks lands by `castableAfter`, the spells it could cast
  after playing each; for Stomping Ground the engine's next question is "pay 2 life?"
  (`pay-life-for-untapped`), so the look-ahead stops there and counts 0, a tie with the Mountain
  (Valgavoth's Lair's colour choice is answered and looked past; this isn't). And v2's land search
  (`eval-bot.ts`, `lands.length > 1`) scores each land with rollouts that pass our own seat for the
  rest of the turn, so Birds is never cast in them: the shock reads as 2 life for nothing and the
  Mountain wins outright, not just on a tie.
- **Fix (outline):** in `castableAfter`, answer a shock land's pay-or-not as we would (pay when it
  casts something) and look past it, as for the Lair, so v1 counts Birds. Then in v2's land
  search, don't let a land that casts fewer spells this turn (`castableAfter`) beat one that casts
  more, since its rollouts can't see the cast — or score each land together with v1's first cast
  after it. Might break: the land search's other uses of its score (a fetch, a land that draws);
  check with the gate's land scenarios and `bot:diff`.
- **Status:** fixed (2026-10-07, the user asked): `castableAfter` looks past the shock as paid,
  and v2's land search keeps to the lands that cast the most this turn; the scenario gates.

## 2026-10-06 — Felothar sacrificed Seedborn Muse over Tree of Redemption

- **Seen:** a bot activated Felothar the Steadfast ("{3}, {T}, Sacrifice another creature: draw
  cards equal to its toughness, then discard cards equal to its power") sacrificing Seedborn Muse
  (draw 4, discard 2) with Tree of Redemption (draw 13, discard 0) on the board.
- **Right:** sacrifice the Tree.
- **Scenario:** "sacrifices Tree of Redemption to Felothar, not Seedborn Muse" (training) — the
  activation it chooses doesn't name the Tree (no sacrifice named, left to the engine's default).
- **Why:** an ability's sacrifice cost is never searched. v2's candidate fixes it to the last
  eligible permanent (`bot/candidates.ts`'s `abilityCandidates`, "settled deterministically"),
  and v1's activation picks the cheapest (`cheapestPermanents`); neither reads what the effect
  does with the sacrificed creature (`toughnessOf`/`powerOf: "sacrificed"`).
- **Fix (outline):** when an ability's effect reads the sacrificed creature, offer one candidate
  per sacrifice choice (capped, cheapest and highest-reading first) and let the search score
  them; the same for a spell's additional sacrifice cost (`castExtras`). Might cost a few more
  simulations on boards with many creatures.
- **Status:** fixed as outlined (the user asked, 2026-10-08): v2's `withSacrificeChoices` offers
  each candidate once per sacrifice (up to five, identical tokens as one, largest power plus
  toughness first) when the offer's effect reads `"sacrificed"` — 44 pool cards' effects do — for
  spells as for abilities. The scenario moved to the end of the turn before alice's, where the
  ability belongs: in her precombat main the search rightly passes (tapping Felothar costs his
  attack, and her cleanup discards thirteen to seven). It gates, and reads wrong with the
  expansion switched off.

## 2026-10-06 — Abrade cast over its own Archmage Emeritus

- **Seen:** Narset cast Archmage Emeritus, then Abrade at Weathered Sentinels with the Archmage
  still on the stack; Abrade resolved first, and magecraft's draw was missed.
- **Right:** let the Archmage resolve, then cast Abrade, drawing a card off it.
- **Scenario:** "lets Archmage Emeritus resolve before casting Abrade" (training) — casts Abrade in
  response.
- **Why:** v2 casts a cast payoff first (`payoffFirst`), but that early return doesn't record
  `actedOn`, which is what makes the next window a held pass while our own spell resolves
  (`holdPass`). So the window with the Archmage on the stack is searched afresh, and Abrade now
  scores as well as Abrade later — under the "acting" rollout a payoff turns on, the tie goes to
  acting.
- **Fix:** record `actedOn` on the payoff-first return (and the other early returns that cast our
  own spell — the landfall-first one), so the next window passes while it resolves. Might break:
  nothing that was deliberate — a response to our own spell was never a searched choice; an
  opponent's response still gets searched.
- **Status:** fixed with the Guttersnipe entry (2026-10-08): the shortcuts record `actedOn`. The
  scenario gates.

## 2026-10-05 — an untapped land over Glacial Fortress on turn one

- **Seen:** on turn one a bot played its untapped land over a Glacial Fortress (tapped, with no
  Plains or Island out). The untapped land made Sticky Fingers castable, but it had nothing of
  its own to enchant.
- **Right:** the Fortress, tapped, now. The user: "A land letting you cast a spell is of no value
  if you wouldn't cast the spell if you had the mana."
- **Scenario:** "plays Glacial Fortress tapped on turn one over a Mountain for nothing it would
  cast" (gate).
- **Why:** `bestLand`'s `castableAfter` counted every spell the engine called castable, Sticky
  Fingers at an opponent's creature included; and its tapped-land tie-break skipped check lands,
  whose tapped-ness is a condition.
- **Fix:** `castableAfter` (and the shock land's `payLifeForUntapped`) count only what v1 would
  cast (`wouldCast`, the filter `act` casts from), and `entersTapped` reads a check land's
  condition on the board as it is (`staticConditionMet`).
- **Status:** fixed.

## 2026-10-05 — a land sacrificed untapped (the user's rule)

- **Rule:** "spells that sacrifice lands should always prioritize tapped lands."
- **Scenario:** "sacrifices a tapped land to Harrow" (gate).
- **Why:** `cheapestPermanents` ranked by value alone, so a tapped and an untapped Forest tied
  to the first listed. And the engine paid a cast's mana before its sacrifice (rule 601.2g–h)
  without knowing which land was going, so it could tap the others and sacrifice one untapped.
- **Fix:** among the lands it may give up, a tapped one goes first (the lands keep the places
  the value ranking gave them, so a mixed choice still gives up the cheapest); and a single
  sacrificed permanent pays the spell's mana first where it can (`ManaSourceArrangement.first`,
  `additional-costs.test.ts`).
- **Status:** fixed.

## 2026-10-05 — Explore held on turn two

- **Seen:** on its second turn, with a Forest and a Mountain out and two Swamps in hand, a bot
  passed with Explore in hand — nothing else in hand cost two.
- **Right:** cast Explore, play the second Swamp: three lands on turn two and a card back.
- **Scenario:** "casts Explore on turn two with a land to play off it" (gate since the fix).
- **Why:** Explore isn't a cantrip to `controller.ts`'s `isCardFlow` (an `additional-land-drop`
  is neither a draw nor a filter), so `isCantripDue` never plays it and v2's search decides. Its
  rollouts pass our seat for the rest of the turn, so the extra land is never played: two mana
  for a card back scores no better than passing, and passing is scored first.
- **Fix:** an extra land drop with a land in hand to use it is due like a cantrip — in
  `isCantripDue` (or beside it), count `additional-land-drop` as worth a card when the hand
  holds a land and this turn's drop is used or about to be, so the search's pass turns into the
  cast. Explore, Growth Spiral, Urban Evolution and the like. Might break: casting one with no
  land to follow (the hand check guards it), or ahead of a better two-drop the search did want
  (it only applies when the search would pass).
- **Status:** fixed, more simply: `isCardFlow` reads an `additional-land-drop` as neutral, so
  Explore and Urban Evolution are cantrips (`isCantripDue`), cast in our main phase when the
  search would pass, and the land drop that follows is the bot's usual land-first play.

## 2026-10-05 — thirteen tokens at a five-loyalty planeswalker

- **Seen:** a bot attacked a planeswalker with 5 loyalty with all thirteen of its creature
  tokens.
- **Right:** five kill it; the other eight stay home as blockers.
- **Scenario:** "sends only enough of a token stack to kill a planeswalker" (training) — sends
  all 13 at Garruk, keeps none home.
- **Why:** neither bot can send part of a token stack. v2's attack climb (`bot/eval-bot.ts`,
  `declareAttackers`) adds one `{ attacker, defender }` at a time with no `count`, so a stack
  goes whole or not at all; v1's swing (`controller.ts`) declares whole stacks too. Only the
  kill planner (`alphaStrike`) splits stacks, and it plans kills on players, not planeswalkers.
  So the choice was 13 or 0, and 13 scored better.
- **Fix:** give the climb a move that sends `count` tokens of a stack — the fewest that kill a
  planeswalker or player through its blockers, and one more token at a time after that — as the
  blockers' climb already moves one token of a stack per step. Might break: more simulations per
  attack on wide token boards (the climb's budget is per simulation), and the crackback check
  then decides how many stay home, so it inherits that check's gaps (BACKLOG).
- **Status:** fixed. v2's attack climb sends a stack in parts — one token more, the fewest that
  finish a planeswalker, or all it has left, smallest first so a tie keeps the leaner attack.
  That alone sent the other eight at the walker's controller, since `untappedCreatures` counted
  only blockers that hold an attacker off alone. The user: "in most cases you want to keep at
  least a few blockers back if there are creatures on opponents' boards". `deterringBlockers`
  now counts small blockers in gangs that kill an attacker together, as many as the opponent
  with the most attackers would take; the scenario (gate) sends 5 at Garruk, 2 at bob and keeps
  6 home against two opponents' three 2/2s each.

## 2026-10-05 — Valgavoth's Lair named white in a Temur deck

- **Seen:** a Temur bot played Valgavoth's Lair and chose white.
- **Right:** a colour of its own deck — red here, for the dragons' {R}{R}{R}.
- **Scenario:** "names a colour its deck plays for Valgavoth's Lair" (training) — chooses W.
- **Why:** an "as this enters, choose a colour" (`chooseOnEnter`) is asked as a
  `choose-creature-type` over the five colours. Its `suggested` list is only computed for the
  creature-type catalog (`decisions/choose-creature-type.ts`), so it's empty, and every
  controller answers `suggested[0] ?? options[0]` — white, every time. Neither bot overrides
  it. The Thriving lands (`helpers.ts`, `chooseOnEnter: others`) take the first option too.
- **Fix:** when every option is a colour, v1's `chooseCreatureType` names the colour the hand's
  pips want most that the lands on the battlefield don't already make (`bestLand`'s tallies),
  within the commander's colour identity, falling back to the identity's first colour. v2
  inherits it. Low risk: today's answer is never deliberate.
- **Status:** fixed (`colorToName` in `land-colors.ts`, v1's `chooseCreatureType` override);
  the scenario gates.

## 2026-10-05 — untapped Forest played over a tapped Valgavoth's Lair

- **Seen:** a Temur dragons bot on four lands played a Forest while holding Valgavoth's Lair,
  with nothing in hand a fifth untapped mana could cast.
- **Right:** play the Lair now, while entering tapped costs nothing; the Forest comes down untapped
  on a turn it's needed (and Rorix Bladewing's {R}{R}{R} isn't a turn later).
- **Scenario:** "plays its tapped land when the untapped one casts nothing more" (training) —
  chooses the Forest.
- **Why:** v1's `bestLand` ranks by `castableAfter` (equal: Heroic Intervention either way),
  then by pips no land on board pays — the Lair's `"chosen"` mana counts for no colour in
  `colorsProducedBy`, so the Forest's green wins. Nothing weighs "enters tapped". v2's land search
  tries v1's pick first, and its rollouts pass our seat, so every land ties and v1's stands.
- **Fix:** in `bestLand`, among lands with the same `castableAfter`, prefer one that enters
  tapped (ahead of the pip score), and count a chosen-colour land as making any colour the
  identity allows. Might break: a tapped land played when the untapped one would have held up
  an instant — `castableAfter` already counts instants castable now, so that tie shouldn't
  arise; worth a `bot:diff`.
- **Found on the way:** `castableAfter` stopped at the Lair's colour choice and saw nothing
  castable behind it, so the Lair lost even to a land that cast no more. It now answers the
  choice (`legalActionsAfter` takes a sequence) and looks past it.
- **Status:** fixed (`bestLand`'s `entersTapped` tie-break); the scenario gates.

## 2026-10-04 — Jaddi Offshoot after the land drop

- **Seen:** on turn 2 a bot played a Swamp, then cast Jaddi Offshoot.
- **Right:** cast the Offshoot off its Forest first; the Swamp's landfall then gains a life.
- **Scenario:** "casts Jaddi Offshoot before its land drop" (gate since the fix).
- **Why:** both bots play a land before anything else whenever one can be played. v2 returns
  the only land outright (`bot/eval-bot.ts`, `lands.length === 1`) and scores several only
  against each other; v1's `act` plays `bestLand` first. Nothing ever weighs "a spell, then the
  land".
- **Fix:** a permanent with its own landfall trigger that's castable now goes before the land
  drop, in both bots (`controller.ts`'s `isLandfallPermanent`; v2 only from its own candidates,
  so its holds still apply). Mana is the same in either order, so it costs nothing.
- **Status:** fixed (`bot:diff` over 12 four-player games: 4 of 28,314 decisions, each a landfall
  permanent before the land — Avenger of Zendikar, Floral Evoker, Jaddi Offshoot).

## 2026-10-04 — Stomping Ground played tapped over a Forest for Birds of Paradise

- **Seen:** with Forest, Mountain, Stomping Ground and Birds of Paradise in hand, a bot played
  Stomping Ground, let it enter tapped, and couldn't cast the Birds.
- **Right:** play the Forest and cast the Birds (no life spent).
- **Scenario:** "plays a Forest for Birds of Paradise, not a tapped Stomping Ground" — **passes on
  the current build**, so it went straight to the gate. The land ranking learned "the land that
  lets you cast a spell this turn" on 2026-10-01 (95fe54c5); the site was most likely running an
  older build.
- **Found on the way:** neither bot paid a shock land's 2 life
  (`AutomaticController.payLifeForUntapped` returns false and nothing overrides it), and v1's
  `castableAfter` can't see a spell behind a shock land, since playing one stops at the pay
  decision. Scenario "pays 2 life for an untapped Stomping Ground to cast Birds of Paradise".
  **Fixed:** v1's `payLifeForUntapped` pays when the untapped land casts more spells this turn
  than the tapped one (`legalActionsAfter` both ways) and life stays above 15 after paying; v2
  takes v1's answer, since its rollouts pass our seat for the rest of the turn and never see the
  spell. "Lets Stomping Ground enter tapped with nothing to cast" holds the other side.
- **Status:** the report: not reproduced (fixed before it was seen). The shock-land payment: fixed.
