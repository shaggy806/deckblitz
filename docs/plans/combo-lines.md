# Combo lines: the bots play a combo Commander Spellbook lists

Status: **in progress** (2026-11-28). Shipped the same day:
- A combo whose pieces are all on the board is played to the win the turn it's assembled.
- A loop that can't win this turn is played when the board it leaves is far ahead.
- A loop no one can stop, which never wins, isn't started: it would draw the game.
- Tutors fetch the missing piece, and discards keep the pieces.
- An opponent's assembled combo gets the removal.
- Any deck a player imports has its combos, once a bot plays it.

Since 2026-12-31 a combo that only makes mana is played too, and the mana spent ("Mana without end").
Not built: what "What's next" lists.

## Why

The user asked (2026-11-28) whether Commander Spellbook or EDHREC could give the bots combo lines
for higher-power decks. EDHREC's combo pages come from Spellbook, and EDHREC has no API, so the
source is **Commander Spellbook's bulk export** (`json.commanderspellbook.com/variants.json.gz`).
Their API asks bulk readers to use that file and to credit them with a link. The code is MIT; the
data states no licence, so we ship only the combos the bots' own decks hold (92 in 110 decks),
each with its Spellbook id.

**Measured first:**
- Of the export's 123,138 working, Commander-legal combos, 99.5% have every card in our pool, so
  the work is all in the bot, none in authoring cards.
- The strong decks hold 66 complete combos; the starter precons hold 7.
- Spellbook's steps are free text, and nearly every one says "repeat" (98% of the step texts),
  so they can't tell a loop that runs by itself from one a player has to keep choosing. Only
  playing a combo out tells them apart.

**The probe.** Each of the strong decks' 66 combos was put on a two-player board with
Spellbook's prerequisites met, and v2 played one turn at the live 1 s budget:
- **23 won.** 17 of those are trigger loops that run by themselves once started (Sanguine Bond
  with Exquisite Blood). 3 are optional loops v2 repeated by hand because each step scored on
  its own (Goblin Bombardment pings, Walking Ballista with Heliod). The other 3 won by an
  ordinary attack or activation.
- **34 never started the line.** Scripted directly through the engine, three of them ran:
  Dualcaster Mage + Twinflame, Krenko + Thornbite Staff + Ashnod's Altar, and Staff of
  Domination + Priest of Titania. So these misses are in the bot, not the engine.

**Why v2 misses them, all structural:**
1. Its candidate moves leave out mana abilities, so it never sacrifices to Ashnod's Altar or
   taps Priest of Titania as part of a loop.
2. Its planner (`turn-plan.ts`) moves only with an empty stack, so it never holds priority
   over its own Twinflame to cast Dualcaster Mage.
3. It scores one step at a time. Sacrificing a token for mana, or untapping Krenko, scores as
   a loss, and the payoff comes only at the end.

## What was built

`engine/src/bot/combo-lines.ts`, with the table in `combos.generated.ts` (`npm run gen:combos -w
engine -- --online`; the generator streams the export, which is too big to parse whole).

1. **Ready.** A combo is ready when every piece is ours and in a zone Spellbook says it may
   start from. The library is left out, since we don't know its order.
2. **Cycle.** A depth-first search over our moves that use a piece, on a copy of the game where
   the opponents pass:
   - **Moves:** casts and activations of pieces, mana abilities included; each sacrifice a
     token or other non-piece could pay; targets ordered piece, then opponent, then anything
     else, then ourselves; and letting the top of the stack resolve, which is always tried
     first. At most three of our own objects go on the stack before something resolves.
   - **Cycle:** a return to a position whose pieces stand as they stood (zone, tapped, attached,
     damage marked, our other non-token permanents, the stack's names), better in something and
     worse in nothing. "Something" is the opponents' life or library, our permanents, floating
     mana, counters or life. Untapped lands and other non-piece permanents may not be spent.
     Each of these rules came from a wrong cycle the trace showed:
     - Kiki-Jiki sacrificing the one Goblin it copies.
     - Bombardment pinging Krenko.
     - Ashnod's Altar eating the tokens with nothing making more.
     - Thornbite Staff re-equipped from the lands each time round.
3. **Repeat to the win.** The cycle goes round on the copy, each step matched by what it does,
   by name: the same objects where they're still there, else the newest of each name.
   - **Checks:** after 1, 2, 4, 8… repeats, the loop is wound down and the turn played on, with
     our attack as v1's. To wind it down, the last question a piece asks is answered with
     something that isn't a piece (the last Twinflame copy goes to the Goblin), and the stack
     resolves.
   - **Kept** only if the game is won, or an opponent is out by the end of our turn. Infinite
     mana with nothing to spend it on wins nothing, and isn't played.
4. **Replay.** The line is concrete: the copy makes the same object ids the real game will.
   `EvalBotController.comboStep` plays it step by step while each step's board
   (`comboKey`: `boardKey` plus the stack, the decision waiting, token counts and who holds
   priority) is the one it was found on. An opponent's answer that changes the board ends the
   line, and the usual search takes over.

**Cost and timing.** The search is bounded by a count of simulated moves (600, with each win
check counted as 8), never the clock, so a seed still replays. It runs at most once a turn for
each set of ready combos, and **off the decision's clock**. Charged to the clock, a search that
found nothing left the window's own search no time, and the deadline aborted the search's own
simulations: Krenko + Thornbite Staff + Bombardment, which v2 had won by hand, did nothing. It
takes 0.5–1 s when it finds a line, and up to 1.2 s when it finds nothing (Staff of Domination +
Priest of Titania). `EvalBotOptions.comboLines: false` turns it off, and the deep rollouts'
responder runs with it off.

**Result on the probe:** 23 wins → 34, none lost. The new wins:
- Kiki-Jiki + Thornbite Staff with Goblin Bombardment and with Goblin Sharpshooter.
- Umbral Mantle with each of five mana creatures: the creature grows, then attacks.
- Dualcaster Mage with Twinflame, Molten Duplication, Heat Shimmer and Electroduplicate.

There are two gate scenarios (Dualcaster + Twinflame; Kiki-Jiki + Staff + Bombardment), each
failing with `comboLines: false`, and `test/combo-lines.test.ts`.

## Second step: any deck, and the pieces before the combo (2026-11-28)

The user: keep going on the missing pieces, and scan the decks players import, so a bot handed
the seat ("Let a bot play for me") plays their combos too.

**Any deck.**
- `gen:combos` also writes `engine/data/spellbook-combos.json`: every working Commander combo all
  of whose cards the pool has, 115,662 of them, 4.4 MB (0.77 MB gzipped). It is compact: a name
  list, and per combo its popularity, a decisive flag, and each card's index and starting zones.
- Each host provides the table, as it does the card registry:
  - The server's shards read it from disk the first time a bot asks (`combo-table-file.ts`),
    from the checkout as `card-data.ts` reads the Oracle snapshot.
  - A browser's room worker fetches it as a content-hashed asset, cached for good, the first time
    a bot asks. Until it arrives, the bots know their own decks' combos (`combos.generated.ts`).
- `EvalBotOptions.comboTable` hands the table to a bot. The bot takes out its own deck's combos
  (`deckCombos`) from every card it owns, its library included: a player knows their own list.
- No decklist leaves the site. Spellbook's API has a "find my combos" endpoint, but the export is
  enough, and it works offline and in a solo game.
- Checked: Kiki-Jiki with Zealous Conscripts, Pestermite or Deceiver Exarch (none in any bot deck)
  is found through the table in 0.4–1.2 s, and v2 handed only the table wins with Kiki-Jiki and
  Pestermite.

**Decisive.** Spellbook's features say what a combo makes. A combo is **decisive** when one of
them wins: the game won, an opponent losing it, or infinite damage, life loss, mill or hasty
attackers. That's 27,482 of the table's combos. Infinite mana, enters or tokens alone need
something more to finish with. Tutors, discards and the opponents' threats read only decisive
combos.

**What it adds:**
- **A piece that starts on the battlefield may be in hand.** The search casts it if the mana is
  there: Pestermite beside Kiki-Jiki.
- **A line played for its board** (`ComboSearchLimits.value`). With no win, v2 searches again on
  its own budget of 300 moves, scoring each repeat count by `evaluateState` with the turn played
  out, and plays the best if it beats passing by 10 points.
  - Two passes, because in one, the repeats of loops that only grow spent the budget before the
    search reached the combo that wins: Kiki-Jiki + Thornbite Staff + Goblin Sharpshooter was
    lost.
  - Repeating stops at 200 permanents of ours: Krenko with Ashnod's Altar doubles the Goblins each
    time round, four billion at 32 repeats, and combat wakes a stack into one object per token.
  - Krenko + Thornbite Staff with Ashnod's Altar or with Skirk Prospector, without haste, now
    makes the army.
- **Draws refused** (`ComboSearch.drawing`). A cycle made only of passes is a loop no player has
  a choice in. Repeated, if it never wins, the move that began it draws the game (rule 104.4b),
  and v2 leaves that move out of its candidates for the turn. Polyraptor beside Marauding Raptor
  is held now (a gate scenario); v2's rollout had stopped on a board of a few hundred Dinosaurs
  before the draw came.
- **Tutors** (`EvalBotController.comboTutor`). A search of our library answers with the one
  piece a decisive combo of ours waits on (`oneShort`), when the search offers it and it goes
  somewhere the combo can use it from. Without this, Demonic Tutor took Craw Wurm, the highest
  mana value.
- **Discards** (`keepPieces`). A discard that would throw away a piece of a decisive combo ready
  or one short swaps it for a card in hand that isn't one.
- **The opponents' combos** (`answerAssembled`). When an opponent has every piece of a decisive
  combo on the battlefield, v2 first tries each of its harming or stealing spells and abilities
  aimed at a piece. Each is played out on a copy until the stack settles, at most 8 tries a board,
  and v2 plays the first that takes the piece off the battlefield or out of their control. Murder
  went at Craw Wurm before; it goes at Kiki-Jiki or Pestermite now.

**The probe now** (the 66 with their prerequisites): 34 wins, none lost against the first step,
no draws, the slowest board 19 s.

**Third step (2026-11-28):** a dig that names a card (Demonic Consultation) names the piece a
decisive combo waits on, where the dig is as safe for it as for the tutor's own pick
(`dig.ts`'s `RISK_MAX`). The discard guard also covers a forced sacrifice (an edict, an
exploit): a piece is swapped for anything else the sacrifice may take. The probe: still 34 wins.

## Mana without end (2026-12-31)

Of the 100 most played commanders' average decks (`card-strength.md`, "The commanders"), 34 hold no combo, 42 one that wins
by itself, and 45 one that makes mana and needs something to spend it on. Kinnan, Urza, Kilo, Sisay, Fire Lord Azula, Avatar
Aang and Thrasios hold only the last kind, and all but Thrasios are among the weakest decks in the bots' hands. On 2026-12-28 these
combos had been counted in people's games and left, as next to never up; in these decks they are the plan.

**Finding one.** A cycle whose pieces stand as they stood, and that leaves nothing but mana, is a mana loop
(`ComboLine.mana`, what it `made`). Three things kept them from being seen:
- Judged after one or two rounds, a loop reads as no gain: three mana, and the turn's lands tapped to begin it. A first round
  paid from the lands goes round once more (`paidBack`, `roundAgain`), and one that makes mana is judged by what a great
  deal of it buys: one turn played out with plenty floating (`spendEndless`), for each colour it makes.
- A false one comes round once: Basalt Monolith tapped to pay for its own untapping. `goesOn` plays a round with plenty
  floating, and it has to make as much again.
- Isochron Scepter and Dramatic Reversal need the board's other rocks tapped first, a move each: such a combo may have
  `SOURCES_DEEPER` more moves.

**Spending it.** The search has a second for each choice, which with twenty cards in hand and a hundred mana floating is no
time at all: Kinnan drew Walking Ballista and twenty cards more, passed with 89 mana and discarded them. So the mana is spent
by v1's rules (`EndlessManaController`), one thing after another:
- `spendLoopMana` shows the spender a table without what the loop needs next (ten mana, its own sources and moves), never
  gives up a piece as a cost, lets what it bought resolve before the next, and goes round again when the mana runs short
  (`MANA_LOOPS_A_TURN`, 12).
- An X takes what floats and not the lands; one that draws keeps eight cards of library (`enough-x.ts`).
- Digging stops at 25 cards of library, unless a card that wins with mana is still in it (`mana-outlets.ts`,
  `killsWithMana`: Walking Ballista, Exsanguinate, Crackle with Power).
- The same ability over and over is one shortcut (`sameAgain`), what it asks each time included: with Rings of Brighthearth
  out every ping of Walking Ballista asked for a copy, each was looked ahead afresh, and one turn ran thirteen minutes.
- A turn's spending has 20 decisions' time and 80 purchases. Then the turn goes on.

**The last piece.** A tutor is cast for it, X no larger than it takes (`tutorForCombo`; Reshape for Rings of Brighthearth), where
the mana the loop would make leaves us far better off (`pieceForMana`). With a loop running, a tutor finds what wins with the
mana first, then what digs with it (`digsWithMana`: Thrasios, Urza, Kinnan).

**What it is worth** (2026-12-31, live bots in every seat, the build before against this one):
- From 32 positions saved as a loop first came up, played on to the end over fresh deals by each: **30 won against 7 on the
  same 46 deals** (+50 ± 16 points), and 39 of 64 in all. Kinnan 26 of 34 against 6 of 31, Urza 7 of 22 against none of 11.
- Whole games on 158 deals with Kinnan, Urza, Thrasios and Lathril: 40 won against 32 (+5.1 ± 5.8). A loop came up in one game
  in five, in Kinnan's in two of five.

**A cycle that takes a card or energy is no loop** (`Mark.runsOut`). Skirge Familiar's "discard a card: add {B}" passed every
check, `goesOn` too with another card in hand, and Sol Ring, Demonic Tutor and Gray Merchant went for a mana each. None of the
decks above has one; it was found by reading what the bot did with each of the 100 commanders.

**What a review of it found** (2026-12-31, each played out before and after; `bot-mana-loops.test.ts`):
- Artifact tokens tapped for Urza, Lord High Artificer were a loop, one round a token. What is untapped runs out as well now, and
  a cycle that makes mana for something used up is a step like any other. The search spent on those false loops had hidden
  the real one beside them: Thopter Foundry and Sword of the Meek, which no build had found.
- A loop that makes mana and grows a creature (Umbral Mantle on Priest of Titania or Marwyn, Valley Floodcaller with Retraction
  Helix) was taken for its mana alone, and the attack that wins with it no longer seen.
- The tutor for the last piece was cast whatever it cost: Grim Tutor on 3 life, Doomsday, Diabolic Intent sacrificing
  another piece of the same combo, Entomb for a card the combo wants in play. It is played out first now (`completes`).
  And it went ahead of the search, so that it found Ancient Gold Dragon where casting The Ur-Dragon was all that kept its
  seat alive (kept game F52JG-1 turn 39, from `games:turns -- wide`). It takes the place of the search's pick now, and of
  nothing much better than passing (`orTutor`). And Enlightened Tutor found Heliod, whom the next fetch land shuffled away
  (E5MJM-1 turn 16).
- Blue Sun's Zenith at ourselves for eighty-five, and a Walking Ballista already out fired to its last counter.

Over 346 popular combos on one test board the search wins with 45, where the build before all of this won with 44.

**Not found yet**: loops of drawing (Sensei's Divining Top, a cost reducer and Mystic Forge), loops that want lands tapped before
an untap (Peregrine Drake and Deadeye Navigator), and those whose second rock no list names (Tidespout Tyrant and two of
them); a combo that works only in combat (Najeela, the Blade-Blossom: `comboStep` asks in the main phases); and a tutor for two
pieces at once (Buried Alive).

## What's next

- ~~Pieces in combat and on the stack~~: built 2026-12-16 as a worth in the evaluation
  (`bot/combo-worth.ts`) for a combo with every piece ready, handed to the deciding seat's
  evaluation alone, as its deck plan is.
- **The census's misses** (`bot-card-census.md`, "Combos"). The search itself was rewritten there:
  best first, past the first opponent out. Of the combos that need an outlet those that make mana are
  built ("Mana without end"); enters, storm and the rest are as they were.
- **The opponents' combos one piece short.** The last piece is usually in a hand we can't see,
  and with 27,000 decisive combos, many built on staples, firing removal on a guess would spend
  it badly more often than not. Left until there's a better signal (a tutor whose card is shown).
- ~~A rule-732.2a shortcut~~: built (`loop-shortcuts.md`). A combo line whose cycle goes round
  three times or more is now marked, played once and the rest proposed as a shortcut.
