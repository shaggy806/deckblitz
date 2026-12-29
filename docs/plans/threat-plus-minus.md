# A +/- for permanents: can games tell the bots what is a threat?

Status: **proposed** (2026-12-28). Nothing here is built, and each step waits on the one before it.

## The question

A friend of the user's finds the bots poor at judging which creature is the threat. The user's
idea: keep every game the bots play, testing included, and give each creature, spell and permanent
a plus-minus, as basketball gives a player: how much its side's position improves while it is in
play. They expect little of it and want it explored.

## What is known already

- **The bots' aim isn't blind.** For each one there to take, their removal takes a commander 0.30 to
  0.33 times, a token maker 0.26, a plain card 0.12 to 0.16 (`bot-next-steps.md`, step 7).
- **Aiming more at commanders and token makers didn't help**: of 17 changed aims 3 were better, 4
  worse and 10 even. Neither EDHREC's salt score nor its rank sorts the cards that come before big
  turns.
- **Weights fitted to results have failed twice**: 27.1% ± 4.3 and 23.4% ± 5.8 of games won where
  even is 25, and each broke six to eleven gate positions (`bot-card-census.md`).
- **A small plus-minus exists**: `trackRecord` credits a permanent with the cards it has drawn and
  the damage it has dealt this game.

## What a pilot on the saved turns says

1,406 saved turns of 240 kept games, 117 of them with a winner (`.scratch/plusminus/` on the main
PC).

- **"The position improves" can be measured.** The score read as a win chance (one scale fitted, 0.01
  a point) matches who won: 5% expected and 6% won, 17 and 16, 25 and 25, 35 and 31, 51 and 54, 68 and
  73, 92 and 94.
- **The plain plus-minus measures the deck and who plays it.** Norin the Wary tops the list at +61
  points over 14 games, all one person's Ephara deck, which stands at +66 with him out of play. Two
  halves of the games agree about the cards (r = 0.48, 64 cards), and no longer do once a card's turns
  are set against the same deck's turns without it (0.06).
- **The change over the next round** holds up little better. Set against the same deck and the same
  part of the game, 110 cards seen in six games or more agree at 0.09, as they do shuffled (0.08). The
  40 seen in ten or more agree at 0.27, against 0.04 shuffled (-0.12 to 0.22 over 14 shuffles).
- **A single card is hardly ever in play.** In 138 whole bot games the middle card, of those that
  showed up at all, was on the battlefield in 10% of its deck's games, for under three of its player's
  turns.

One game's number for a card spreads 42 points by who won and 9 by the change over a round, so 300
games with a card in play put ± 1 point a round on it. At 10% that is 3,000 games of its deck: a night
of about 3,000 games measures the cards of four decks.

## The plan

**1. Is the aim wrong, and what does it cost?** (about two hours of machine time) From the kept games,
400 positions with several opposing creatures to choose from. Each of up to five is taken off in turn,
and the game played on from the same 40 deals: the creature whose loss helps us most, against the
bot's own order. The best is picked on half the deals and measured on the other half, each way round,
so luck isn't read as insight, and the average cost of the bot's pick comes out to about ± 1.2 points
of win chance. Fast bots play it out, and the bots themselves replay the 40 worst. **Stop here if that
cost is a point or less**: no threat number could then win games worth having. Otherwise the misread
creatures are a list to read, whatever comes of the rest.

**2. Keep every bot game, from now on.** Benches, surveys and hunts write the record the site keeps
(its deal and inputs, about 12 KB) with the build, and one row a turn: each seat's win chance and what
it has in play. A night of games is under 100 MB, outside git. The fuzzer's games are left out: random
players say nothing about a card. It costs nothing to start beside step 1.

**3. The plus-minus, two ways.**
- *From the kept games*, for what is in play often enough: commanders, and kinds of card (token
  makers, draw engines, doublers, Equipment). A turn with it in play against the same deck's turns
  without it, at the same stage, and a ridge regression over everything on the table, which is
  basketball's adjusted plus-minus, to split the credit between cards that are out together. The count
  starts the turn after a card lands, since the score has already paid for it by then. If the score
  were right nobody could say which way the win chance goes next, so a card whose side keeps climbing
  is one the score underrates.
- *By putting the card there*, for single creatures: the same mid-game position with and without it on
  an opponent's board, played out from the same shuffles, as `bot:price` does. Nothing of the deck or
  its player is in it, and what it costs us is the threat. About five minutes a creature for ± 1.5
  points, so the hundred most played in a night. The fast bots attack more than they build, which
  sells engines short, so the surprises are played again by the real ones.

**Go on only if two halves of the data agree** well above shuffled, and again on fresh games.

**4. Use what survives**, in the removal's aim alone at first: as what a card does rather than its
name, so that it holds for decks nobody has played. Judged by changed aims played on to the end, the
gate, then a bench.

## What it can't do

A table by card name covers the decks we play and little of a 29,000-card pool. And the bots' games
say what a card is worth in the bots' hands: a combo piece they can't use reads as harmless.
