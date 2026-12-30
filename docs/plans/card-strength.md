# Which cards unbalance a game

Status: **measured** (the night of 2026-12-28 to 29); the tool is `npm run bot:strength`. Telling the
bots what the cards are worth didn't make them win more, so no bonus was built. The cards they lose
with are the useful part ("Cards that lose games"). **Read "The method, reviewed" before running more of it**: it
is eight times longer than finding the outliers takes.

## The question

The user, 2026-12-29: which cards have an unbalanced effect on the games they are in, "in the form of
decks winning more when the card is played or just overall card strength"? Two warnings came with it.
Things around a card skew what it seems to do, such as removal cast before combat at an untapped
creature. And some cards do their work as they arrive, so they aren't worth removing, though they change
the game. The suggested way in was a small pool with clear outliers, to see whether a method finds them.

## Three ways to ask

1. **The shuffle's test** (`bot:strength`). Random decks from one pool of cards, whole four-player games
   between quick bots. A card counts for a seat when the shuffle dealt it in the opening hand or the next
   eight draws, cast or not. Next to nothing a player did chose that (the hands are the kept ones: "The
   method, reviewed"), so the difference in games won is the
   card's own. One permanent in four is *fleeting*, exiled as soon as its arrival is done: the gap
   between a card and its fleeting copy is what its staying is worth, and so what removing it takes.
2. **The swap.** A real mid-game board of four average Commander decks, the card given and cast, against
   a plain creature of the same cost, and the game played on.
3. **Winning when it is cast**, the obvious one. It is wrong by more than the thing it measures: whoever
   lived to cast a card was doing well. On the first run's games the cards of each mana value won this
   much above even, against what the shuffle says they did:

   | Mana value | 1 | 2 | 3 | 4 | 5 | 6 | 7 and up |
   |---|---|---|---|---|---|---|---|
   | when cast | +7.6 | +8.3 | +9.9 | +11.4 | +13.7 | +16.4 | +26.2 |
   | by the shuffle | +0.1 | +0.2 | +0.7 | +2.0 | +2.6 | +3.4 | +6.9 |

## Does it work?

Asked first of 20 cards known to be bombs and 16 known duds, as the user suggested.

- **The shuffle's test**: 21,174 games of 460 cards (53 for the check, the 70 creatures met most in the
  kept games, and the most played nonland cards down to EDHREC rank 585), ±2.4 points on a card. Bombs
  average +5.4, duds -0.5, and a bomb beats a dud 74% of the time. Played again, the list would match
  itself at 0.93.
- **The swap**: 153 boards, ±5 a card. Bombs +8.4 ± 1.8 over a plain creature of their cost, duds -1.1 ±
  0.6; a bomb beats a dud 91%.
- **The two agree** at 0.71 over 52 cards, though one asks random decks and the other real boards.
- **The real bots say much the same, at half the size**: 3,765 games of v2 on a short clock (`work:25`) with the 132 cards
  at the two ends, ±3.0 a card. Their list and the quick bots' go together at 0.84, and at 0.83 in the second batch (3,477
  games, 128 cards). Cards picked for being far apart agree more than cards at large would: over a whole batch it is about
  0.75, the luck taken out. What is worth a point to the quick bots is worth about half of one to the real ones.

- **Real decks keep the order, at half the size**: 6,748 games of the 111 EDHREC average decks by the quick bots, each
  seat set against the other seats of its own deck. Over the 675 cards in both, a point in the random decks is 0.45 ± 0.06
  in the real ones, 0.49 with the noise of the first number taken out, and the same for both batches (0.44, 0.47), though
  the second's cards were measured after those games were played. The 48 cards at 8 points or more average 13.1 there and
  5.3 ± 1.2 here; the 25 under -5, -8.2 and -4.0 ± 1.5. (It was first put at 0.37, a third: a deck's own share of wins, which
  a seat was set against, had the seats with the card in it too.) Sol Ring, in every deck, adds 4.6 ± 1.3; Smothering Tithe
  +9.2 ± 3.2 in 25 of them, Propaganda +9.1 ± 4.4 in 12, Skullclamp -3.8 ± 2.6 in 27. A real deck is better all through, and
  has its commander whatever is dealt.
- **A deck's cards say how it does**: the sum of the measured strengths in each of those 111 decks goes with its share of
  wins at 0.52 (0.37 to 0.65), with only 58% of a deck's nonlands measured. How dear its cards are goes with it at 0.21, how
  popular at 0.04.

- **It comes out the same again.** Twelve cards of the first batch played in the second came out 0.5 ± 1.1 points lower on
  average, none far off: Sheoldred +23.9 and +22.5, Soul's Attendant +17.1 and +16.0, Hill Giant +1.0 and -0.1.
- **A blank card is worth -2.1 ± 0.8**, dealt 9,000 times in the second batch (each deck holds one), and so about -1.6 in the
  first, where it was too rare to measure and was put at -4.2. What a card adds once cast is read from it; the first batch's
  numbers were given 3 to 6 points too high for a morning.

The bombs that come out as duds are the finding, not a fault: see "Cards that lose games".

**Being dealt a card favours the cheap ones** (the user, 2026-12-29). One of six mana or more was cast 59% of the
times it was dealt early, one of three or less 79%. The strong cards by when they came:

| | Opening hand | First seven draws | Next seven |
|---|---|---|---|
| 27 cards of 1 to 3 mana | +13.7 | +7.3 | +2.2 |
| 17 of 4 or 5 | +13.4 | +10.2 | +3.9 |
| 12 of 6 or more | +10.4 | +9.2 | +5.7 |

So there are two lists. What a card adds *when it's drawn* is which card to want. What it adds *once it's cast* (over a
blank card, shared over the times it was cast, a card never cast taken for a blank) is which card changes a game: Elesh
Norn +30 and Toxrill +29 come close to Sheoldred's +33, Koma and Etali, Primal Conqueror to Authority of the Consuls' +27,
and of the top 25, seven cost six or more where the first list had five. What the bots were told ("Telling the bots") was
on neither: a scale fitted by mana value on vanilla creatures.

## The strongest

Points of win chance, by the quick bots: what a cast of the card adds over a blank; what being dealt it early
adds, where 25% is even; and the same if it leaves as soon as it has arrived. Last, being dealt it early by the
real bots, for whom everything stands out less. In a real deck each is worth about half of what is said here.

| Card | Cost | Once cast | Dealt early | Leaves at once | Real bots |
|---|---|---|---|---|---|
| Sheoldred, the Apocalypse | 4 | +32.5 ± 3.7 | +23.9 ± 2.9 | -2.0 | +13.6 ± 3.6 |
| Elesh Norn, Grand Cenobite | 7 | +30.0 ± 5.0 | +15.8 ± 2.9 | -1.0 | +9.1 ± 3.7 |
| Toxrill, the Corrosive | 7 | +29.2 ± 5.0 | +14.9 ± 2.8 | -2.1 | +15.1 ± 3.7 |
| Authority of the Consuls | 1 | +27.0 ± 3.3 | +21.2 ± 2.7 | -3.6 | +16.1 ± 3.4 |
| Koma, Cosmos Serpent | 7 | +24.6 ± 4.9 | +12.5 ± 2.8 | -4.3 | +6.2 ± 3.4 |
| Etali, Primal Conqueror | 7 | +24.0 ± 6.1 | +9.1 ± 2.7 | -1.9 | +2.5 ± 3.4 |
| Exquisite Blood | 5 | +23.6 ± 3.8 | +16.0 ± 2.8 | -6.1 | +13.9 ± 3.6 |
| Y'shtola, Night's Blessed | 4 | +23.1 ± 3.6 | +16.4 ± 2.8 | -4.2 | +9.6 ± 3.5 |
| Soul's Attendant | 1 | +22.0 ± 3.3 | +17.1 ± 2.8 | -8.1 | +12.1 ± 3.5 |
| Sunscorch Regent | 5 | +21.1 ± 3.8 | +14.2 ± 2.8 | -2.8 | +16.8 ± 3.8 |
| Adeline, Resplendent Cathar | 3 | +20.9 ± 3.3 | +15.3 ± 2.7 | -1.2 | +4.2 ± 3.3 |
| Felidar Retreat | 4 | +20.5 ± 3.5 | +14.6 ± 2.8 | -2.6 | +9.0 ± 3.5 |
| Soul Warden | 1 | +20.3 ± 3.3 | +15.5 ± 2.8 | +0.5 | +8.2 ± 3.3 |
| Blind Obedience | 2 | +19.0 ± 3.3 | +14.4 ± 2.8 | -1.4 | +5.3 ± 3.2 |

- **They win by staying.** None of the strongest keeps its strength when it leaves at once, so all of
  them are worth a removal spell. A single fleeting copy is only known to ±4, too rough yet to name the
  cards that do their work on arrival.
- **Small life gain, again and again, is stronger than it looks** in a four-player game of eleven rounds
  with creatures entering all round the table.
- **The second batch** (2026-12-29: 20,719 games of the 344 permanents at EDHREC ranks 586 to 1,171, the next 150 spells
  and 15 cards of the first batch, `bot:strength --ranks 586-1171 --spells 150-300`):

  | Card | Cost | Once cast | Dealt early | Leaves at once | Real bots |
  |---|---|---|---|---|---|
  | Gisela, Blade of Goldnight | 7 | +33.6 ± 5.2 | +18.1 ± 3.1 | -4.4 | +11.5 ± 3.8 |
  | Inkshield | 5 | +31.5 ± 9.0 | +6.7 ± 2.5 |  | +6.6 ± 3.0 |
  | Bloodthirsty Conqueror | 5 | +31.4 ± 3.9 | +23.2 ± 3.1 | -6.2 | +11.7 ± 3.7 |
  | Avacyn, Angel of Hope | 8 | +30.0 ± 6.0 | +13.2 ± 3.1 | -3.7 | +5.4 ± 3.5 |
  | Charismatic Conqueror | 2 | +27.7 ± 3.6 | +21.0 ± 3.0 | +0.0 | +2.3 ± 3.1 |
  | Sheoldred, Whispering One | 7 | +27.0 ± 5.3 | +13.1 ± 3.0 | -2.6 | +6.8 ± 3.5 |
  | Archon of Cruelty | 8 | +25.9 ± 6.2 | +10.4 ± 3.0 | -2.9 | +7.4 ± 3.7 |
  | Serra Ascendant | 1 | +25.3 ± 3.4 | +19.7 ± 3.0 | -3.6 | +14.1 ± 3.5 |
  | Bloodchief Ascension | 1 | +23.0 ± 3.3 | +18.3 ± 2.9 | -4.7 | +5.0 ± 3.3 |
  | Lumra, Bellow of the Woods | 6 | +21.8 ± 4.5 | +12.8 ± 3.1 | -2.7 | +5.3 ± 3.5 |
  | Summon: Bahamut | 9 | +21.5 ± 7.5 | +6.4 ± 3.0 | +0.3 | +1.8 ± 3.5 |
  | Ocelot Pride | 1 | +21.1 ± 3.4 | +16.4 ± 3.0 | -4.8 | +3.2 ± 3.3 |
  | Portal to Phyrexia | 9 | +20.2 ± 7.9 | +5.4 ± 2.9 | -1.5 | +5.9 ± 3.8 |
  | Kalonian Hydra | 5 | +19.1 ± 3.8 | +12.9 ± 3.0 | -6.6 | +9.7 ± 3.6 |
  | Aurelia, the Warleader | 6 | +19.1 ± 4.4 | +11.1 ± 3.0 | -7.7 | +4.5 ± 3.5 |
  | Anim Pakal, Thousandth Moon | 3 | +19.0 ± 3.6 | +13.4 ± 2.9 | -2.4 | +6.4 ± 3.3 |

  Charismatic Conqueror is the quick bots' own doing: they never tap what enters, so it makes a Vampire each time. The
  real bots tap it.

- **Popularity says nothing of it**: over the 600 most played cards, played more and stronger go
  together at -0.07.

## Two players against four

The user asked what testing with two would lose (2026-12-29). The same cards in 11,384 two-player games of quick bots
(`--players 2`; 24 turns each, where four take 43), even now being 50%:

- **The list changes.** It goes with the four-player one at 0.71, 0.83 but for the luck in both.
- **What feeds on every opponent is worth half**: 20 such cards add +11.3 ± 0.6 at four and +5.8 ± 1.2 at two, though
  most cards count for more at two (11 plain creatures +2.9 and +3.9). Authority of the Consuls falls from +21 to +3,
  Soul's Attendant from +17 to +2, Exquisite Blood from +16 to +1. Sheoldred hardly moves (+24, +20).
- **Removal is worth a little more** (17 one-for-one spells, -1.6 ± 0.5 and 0.0 ± 1.2), counterspells no more (-2.0, -1.9).
- **A bot's own mistakes show more**: Goblin Bombardment goes from -17 to -41 ± 3 and Necropotence from -12 to -28.

So two players do for finding cards a bot misuses, in half the time, and not for ranking cards: of the 669 games kept from
the live site 571 had four seats. Whom to attack and whose creature to answer don't come up in a duel at all. The user,
on seeing it: test games stay at four players.

## What the bots' score misses

`evaluate.ts`'s own worth of each of 305 permanents, exiled from some 60 real mid-game boards, against what its
staying was measured to be worth, on the scale of the vanilla creatures. The two agree at 0.59. The misses
follow what a card does, against the other permanents and in the score's points:

| What it does | Cards | Undervalued by |
|---|---|---|
| gains life again and again | 31 | 7.3 ± 2.6 |
| grows with +1/+1 counters | 15 | 7.2 ± 3.9 |
| makes tokens again and again | 29 | 4.4 ± 3.1 |
| makes mana | 66 | -3.3 ± 1.3 |
| doublers, combo pieces | 26 | -4.4 ± 1.8 |
| costs its owner life | 18 | -5.3 ± 1.9 |
| makes spells cheaper | 12 | -6.7 ± 1.3 |

The last ones are partly the test's doing: a random deck has nothing to double and one card in five of a
Medallion's colour. A ridge fit on the card's text alone (31 yes-or-no questions and its size) tells the
measured worth of cards it wasn't fitted to at 0.81, where the score manages 0.59.

## Telling the bots

The user's idea of a bonus for strong cards, tried where it should help most: random decks full of the
measured cards, two real bots told and two not, every deal played both ways round, the real bot on a
short clock (`work:25`).

| What they were told | Games | Won by the told pair (even is 50%) |
|---|---|---|
| the 74 cards worth 3 points or more past the score | 707 | 50.0 ± 2.9 |
| all 305, up or down | 1,059 | 50.5 ± 2.6 |

It wasn't for want of listening: with Swords to Plowshares in hand the told bot takes Soul's Attendant,
Aerith Gainsborough or Orcish Bowmasters where the other takes Craw Wurm. It hardly pays, for two reasons.
At a table of four, two thirds of what a removal takes goes to the other opponents. And a strong card in
hand is cast whatever the score makes of it. With the threat test (`threat-plus-minus.md`), that is two
measurements against threat assessment being where the bots lose their games.

## Cards that lose games

A card worth less than one nobody can cast (about -2) loses games in its player's hands. For the quick
bots: Goblin Bombardment (-16.9 ± 1.6), One with Nothing (-13.1), Necropotence (-12.1), Mondrak, Glory
Dominus (-11.3), Bolas's Citadel (-10.1), Redirect Lightning (-8.1), Ripples of Undeath (-7.6), Imperial
Seal (-7.3), Mana Vault (-7.0), Black Market Connections (-6.3). Among them are cards people count with
the format's best. Two causes are the bots' own; a third is the test's.

- **What it pays with had no price.** Three faults in v1, found by playing the worst cards' games again:
  - *A hand thrown away was free.* `discard-hand` had no case in `effect-worth.ts`, so One with Nothing
    was cast with six cards in hand, and a wheel's seven cards were seven gained whatever went for them
    (132 cards say it).
  - *Any damage was worth a card.* With one opponent left a creature went to Goblin Bombardment for each
    single point; and any creature for any other, Oracle of Mul Daya for Norin the Wary.
  - *Several permanents sacrificed at once were free* (78 cards): Mondrak took two a turn for an
    indestructible counter it already had.

  All three were priced the same day, with everything given up where it finishes a player. In decks with four
  sacrifice outlets each, the quick bot with the prices won 53.0% ± 1.0 of 3,116 games against itself without
  them, where even is 50, and the real bot on a short clock 50.2% ± 1.2 of 882: no worse and no better. On its
  full search it hardly turns on them: 17 of 12,098 decisions in six games of sacrifice decks, 14 of them a
  creature no longer given to Goblin Bombardment.
- **Life paid every turn** (Black Market Connections, Ripples of Undeath, The One Ring, Mana Vault) adds
  up over eleven rounds.
- **Cards it can't use.** The quick bots hold three or four cards all game for want of mana, so two more
  for two life (Night's Whisper, -4.4) are worth nothing here. That is a random deck with 37 lands and no
  plan, and says little of Necropotence in a deck built for it.

**The real bots** do better by them, and still get nothing out of them. One with Nothing is the one clearly
below a blank (-9.1 ± 2.2, the blank -4.1 ± 3.2). Goblin Bombardment (-5.9), Necropotence (-5.4), Mana Vault
(-3.0), The One Ring (-2.4), Black Market Connections (-2.2) and Bolas's Citadel (-1.8) are about a blank card
to them, where Sol Ring is +7.6 and Rhystic Study +4.6.

**The second batch's** (dealt early, by the quick bots): Spellskite -19.6 ± 1.4, Sylvan Safekeeper -19.4 ± 1.4, Plumb the
Forbidden -11.5, Reconnaissance -9.3, Demonic Consultation -8.2, Peer into the Abyss -7.9, Skrelv, Defector Mite -7.5. Each
of these showed itself on a small board in one turn and the opponent's next, and none is fixed:

- Sylvan Safekeeper: all six lands sacrificed, for shroud on a Grizzly Bears nothing was aimed at.
- Spellskite: used four times a turn on whatever is on the stack, 16 life in one go round, since a Phyrexian mana symbol paid
  in life isn't counted as life. Skrelv is the same.
- Reconnaissance: its own Craw Wurm taken out of combat, four times, and no damage dealt.
- Plumb the Forbidden: every creature sacrificed for a card each.

They are one fault again: v1 does whatever reads as worth nothing or more, and the cost, or the harm, isn't read. All of
them are priced since 2026-12-30 (`COMPLETED.md`, "The rest of what the quick bot pays with has a price").

**Three of the batch's looked like the real bots' too** (3,477 games, a blank there being -2.3 ± 2.0): Plumb the Forbidden
-10.0 ± 2.3, Demonic Consultation -8.3 ± 2.3 and Cryptolith Rite -7.8 ± 2.7. Watched the same evening, one is:

- *Plumb the Forbidden* is v1's. The short clock (`work:25`) plays v1's pick when its time is out, and v1 gives up every
  creature, Koma and Sheoldred included, for a card each. v2 on its full clock, asked at four of the moments, refused each
  time. **So a card `work:25` loses with is not yet one the live bot loses with: ask the full clock.**
- *Demonic Consultation* was real. About one cast in four ended on an empty library, and v2's full clock still cast it in 5
  spots of 10. Mended the next day (`bot/dig.ts`): on the same 739 deals its seat won 18.0% with the old rule and 25.8% with
  the new, 7.8 ± 3.3 points.
- *Cryptolith Rite* is no misplay. **A card that costs mana and does nothing is worth -4.0 ± 0.5**, the same at every mana
  value (302 "leaves at once" copies with nothing on arrival; -3.7 ± 1.5 for the real bots' two-drops): that, and not the
  uncastable blank's -2, is the line for a card that gets cast. The Rite's -5.7 ± 2.4 and -7.8 ± 2.7 are near it. In 11
  games its creatures were tapped for mana 34 times, 18 of them in one game its seat won.

The rest are about a blank in their hands: Spellskite
-1.5, Sylvan Safekeeper -4.3, Reconnaissance -1.6, Peer into the Abyss -4.3, Skrelv -3.4, each ± 3. A card the quick bots
misuse is a lead, not yet a fault anyone meets.

v1 is the real bot's stand-in for every player in its look-aheads, and its own pick when a search runs out
of time. Given One with Nothing on real boards, v2 cast it on eight of ten on the short clock, twice with
six cards in hand; on its full clock on one of six, with nothing in hand.

## The method, reviewed

The evening of 2026-12-29, after two batches with the quick bots and one with the real ones on each batch's two ends; the
user asked whether anything should be done differently. Read twice, the second time by an agent given the code and the games
and none of the first reading's conclusions. The two agreed on nearly everything below.

**What holds.** Two halves of the games differ by 0.99 of what the error bars say. The top 25 once cast, picked on half the
games, keep 93% of their strength on the other half. The hands counted are the ones kept, and a seven-drop is in those 0.7
times as often as it was dealt; but with the same games dealt again and counted from the hands before any mulligan, no cost's
cards move by 0.3 of a point.

**What to do differently.**

- **Screen wide, then go deep on the two ends.** A batch was 21,000 games of some 480 cards. After 2,600 the best fifth of
  the list already holds 96 to 98% of the 20 strongest, and the worst tenth 76 to 85% of the 10 worst. The same games would
  screen eight times the cards. `--ends DIR` makes the second pool.
- **Don't go down the list by popularity**, which says nothing of strength (-0.01 in the second batch). A ridge fit on what
  the cards say, made on one batch, has 16 to 20 of the other's 20 strongest in its best fifth. It doesn't find the ones the
  bots misuse (2 to 4 of 10 in its lowest fifth): those only a screen does. So up to rank 5,000, some 3,500 cards not yet
  measured, screen them all (18,000 games, an hour and a half on 13 workers), and past it only what the fit picks out.
- **Read the dropped games first.** Three faults were in the run's own files and nobody had looked, since the report said
  "stopped or unfinished, left out" and the log printed the first three errors, all of one kind. Two seats with Charismatic
  Conqueror drew 52 of 157 games of the real bots, which is a fault of the engine's that players could meet (rule 732.3); the
  quick bot paid for more targets than it chose (Twinflame with Inspiring Statuary); and either bot could give a copy of an
  "up to two" spell one target. All three were mended the same evening. The report begins with them now.
- **Say which build played.** `run.json` notes the commit, and the game each began at. The cards whose faults were mended at
  10:26 (Goblin Bombardment, One with Nothing, Mondrak) haven't been in a pool since, so their numbers are of a bot that is
  gone: put what was mended into the next pool.
- **No more "leaves at once" copies** unless asked for (`--fleeting`). Of 669, six were better than a blank by more than
  their error, where luck alone gives 17. They took a quarter of every permanent's deals.
- **A copy of a card with faces is a copy of each face** (2026-12-30). The test's copies were renamed and made generic by
  their front alone, so a two-faced card was still cast at its coloured cost, one time in five where others were four, and
  nobody who named one found it. 146 cards, 30 of them in the two batches above (Etali, Primal Conqueror the best known):
  their numbers there are too low.
- **Quote the size a card has in a real deck**, about half, and the real bots' beside the quick ones'.
- **Hours for the real bots go to what decides something**: 3,600 games of theirs take as long as some 27,000 of the quick
  bots'. Which of the misused cards they misuse too is worth that. That they put the strong cards in the same order isn't
  worth asking a third time.

**Tried for the review, and not worth it.** Fitting every card at once in place of one at a time: ± 2.3 for ± 2.4. Handing a
bot the card on eight saved boards and playing one round: it shows Sylvan Safekeeper, Spellskite and Skrelv and none of the
other twelve worst, for half the price of a screen that finds eight in ten. Counting places (1, 0.4, 0.15, 0) for wins is
worth it below some 5,000 games and not above (0.76 against 0.73 at 2,600, level at 10,000), so `--ends` goes by it and the
report doesn't.

**What it is for.** Three things so far: faults of the bots', faults of the engine's, and a deck's strength (above, 0.52).
None of them needs ± 2.4 on a card.
