# Combo lines: the bots play a combo Commander Spellbook lists

Status: **in progress** (2026-11-28). Shipped the same day:
- A combo whose pieces are all on the board is played to the win the turn it's assembled.
- A loop that can't win this turn is played when the board it leaves is far ahead.
- A loop no one can stop, which never wins, isn't started: it would draw the game.
- Tutors fetch the missing piece, and discards keep the pieces.
- An opponent's assembled combo gets the removal.
- Any deck a player imports has its combos, once a bot plays it.

Not built: a rule-732.2a shortcut, and what "What's next" lists.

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

## What's next

- ~~Pieces in combat and on the stack~~: built 2026-12-16 as a worth in the evaluation
  (`bot/combo-worth.ts`) for a combo with every piece ready, handed to the deciding seat's
  evaluation alone, as its deck plan is.
- **The census's misses** (`bot-card-census.md`, "Combos"; the combos that need an outlet were
  counted on 2026-12-28 and dropped: `docs/bot-methods.md`, "Tried"). The
  search itself was rewritten there: best first, past the first opponent out.
- **The opponents' combos one piece short.** The last piece is usually in a hand we can't see,
  and with 27,000 decisive combos, many built on staples, firing removal on a guess would spend
  it badly more often than not. Left until there's a better signal (a tutor whose card is shown).
- ~~A rule-732.2a shortcut~~: built (`loop-shortcuts.md`). A combo line whose cycle goes round
  three times or more is now marked, played once and the rest proposed as a shortcut.
