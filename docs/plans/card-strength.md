# Which cards unbalance a game

Status: **measured** (the night of 2026-12-28 to 29); the tool is `npm run bot:strength`. Telling the
bots what the cards are worth didn't make them win more, so no bonus was built. The cards they lose
with are the useful part ("Cards that lose games").

## The question

The user, 2026-12-29: which cards have an unbalanced effect on the games they are in, "in the form of
decks winning more when the card is played or just overall card strength"? Two warnings came with it.
Things around a card skew what it seems to do, such as removal cast before combat at an untapped
creature. And some cards do their work as they arrive, so they aren't worth removing, though they change
the game. The suggested way in was a small pool with clear outliers, to see whether a method finds them.

## Three ways to ask

1. **The shuffle's test** (`bot:strength`). Random decks from one pool of cards, whole four-player games
   between quick bots. A card counts for a seat when the shuffle dealt it in the opening hand or the next
   eight draws, cast or not. Nothing a player did chose that, so the difference in games won is the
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
- **The real bots say the same**: 3,765 games of v2 on a short clock (`work:25`) with the 132 cards at the two
  ends, ±3.0 a card. Their list and the quick bots' go together at 0.84, 0.91 but for the luck left in it.

- **Real decks keep the order, at a third of the size**: 6,748 games of the 111 EDHREC average decks, each seat
  set against how its own deck does. Over the 341 cards in both, a point in the random decks is 0.37 ± 0.07 in the
  real ones (eleven standard errors from nothing). The 38 strongest add 2.0 ± 0.9 there, the 24 below a blank
  -2.6 ± 1.0. Sol Ring, in every deck, adds 4.6 ± 1.3; Smothering Tithe +9.2 ± 3.2 in 25 of them, Propaganda +9.1 ±
  4.4 in 12, Skullclamp -3.8 ± 2.6 in 27. A real deck is better all through, and has its commander whatever is dealt.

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
Norn +35 and Toxrill +34 come up to Sheoldred's +36, Koma and Etali, Primal Conqueror to Authority of the Consuls' +30,
and of the top 25, nine cost six or more where the first list had five. What the bots were told ("Telling the bots") was
on neither: a scale fitted by mana value on vanilla creatures.

## The strongest

Points of win chance, by the quick bots: what a cast of the card adds over a blank; what being dealt it early
adds, where 25% is even; and the same if it leaves as soon as it has arrived. Last, being dealt it early by the
real bots, whose pool is stronger all round, so that everything stands out less in it.

| Card | Cost | Once cast | Dealt early | Leaves at once | Real bots |
|---|---|---|---|---|---|
| Sheoldred, the Apocalypse | 4 | +35.9 ± 3.7 | +23.9 ± 2.9 | -2.0 | +13.6 ± 3.6 |
| Elesh Norn, Grand Cenobite | 7 | +34.6 ± 5.0 | +15.8 ± 2.9 | -1.0 | +9.1 ± 3.7 |
| Toxrill, the Corrosive | 7 | +33.9 ± 5.0 | +14.9 ± 2.8 | -2.1 | +15.1 ± 3.7 |
| Authority of the Consuls | 1 | +30.2 ± 3.3 | +21.2 ± 2.7 | -3.6 | +16.1 ± 3.4 |
| Etali, Primal Conqueror | 7 | +29.9 ± 6.1 | +9.1 ± 2.7 | -1.9 | +2.5 ± 3.4 |
| Koma, Cosmos Serpent | 7 | +29.3 ± 4.9 | +12.5 ± 2.8 | -4.3 | +6.2 ± 3.4 |
| Exquisite Blood | 5 | +27.2 ± 3.8 | +16.0 ± 2.8 | -6.1 | +13.9 ± 3.6 |
| Y'shtola, Night's Blessed | 4 | +26.5 ± 3.6 | +16.4 ± 2.8 | -4.2 | +9.6 ± 3.5 |
| Soul's Attendant | 1 | +25.1 ± 3.3 | +17.1 ± 2.8 | -8.1 | +12.1 ± 3.5 |
| Sunscorch Regent | 5 | +24.6 ± 3.8 | +14.2 ± 2.8 | -2.8 | +16.8 ± 3.8 |
| Adeline, Resplendent Cathar | 3 | +24.2 ± 3.3 | +15.3 ± 2.7 | -1.2 | +4.2 ± 3.3 |
| Felidar Retreat | 4 | +23.8 ± 3.5 | +14.6 ± 2.8 | -2.6 | +9.0 ± 3.5 |
| Soul Warden | 1 | +23.4 ± 3.3 | +15.5 ± 2.8 | +0.5 | +8.2 ± 3.3 |
| Blind Obedience | 2 | +22.2 ± 3.3 | +14.4 ± 2.8 | -1.4 | +5.3 ± 3.2 |

- **They win by staying.** None of the strongest keeps its strength when it leaves at once, so all of
  them are worth a removal spell. A single fleeting copy is only known to ±4, too rough yet to name the
  cards that do their work on arrival.
- **Small life gain, again and again, is stronger than it looks** in a four-player game of eleven rounds
  with creatures entering all round the table.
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

A card worth less than one nobody can cast (about -4) loses games in its player's hands. For the quick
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

v1 is the real bot's stand-in for every player in its look-aheads, and its own pick when a search runs out
of time. Given One with Nothing on real boards, v2 cast it on eight of ten on the short clock, twice with
six cards in hand; on its full clock on one of six, with nothing in hand.
