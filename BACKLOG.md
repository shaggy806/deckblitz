# BACKLOG.md

What is going to be built, one short line each: a bold title and at most a clause. The
description of each is in its section's detail file, under the same bold title. Leads nobody
has judged, things measured or tried and left, and other findings are not planned work and are
not here: they are in `docs/backlog-notes.md`.

- **When something lands**, move its line to `COMPLETED.md` (newest first, under the same
  section, with the date and commit) and delete its detail; when part lands, move that part.
- **When you find something to build**, add a line here and its description to the section's
  detail file. A finding that isn't planned work goes to `docs/backlog-notes.md` alone.
- **Before starting work**, check this file, `COMPLETED.md` (it may be built) and the notes (it
  may have been tried).

## Questions for the user

- **Which of the cards left as majors to build?** Spellweaver Volute, Word of Command, Raging River, Swirl the Mists, Rhystic Cave, Drought, Volrath's Shapeshifter, Yixlid Jailer, Illusionary Mask, Stone Calendar, Cryptic Spires (`docs/card-blockers.md`, "Open leads").
- **Four keys that change what an offer says**: Cunning Giant, Hollow Warrior, Brutal Suppression, Stand or Fall (same place).
- **Engine**: replacement order at the sites that can't wait; the rest of leaving the game (`docs/engine-gaps.md`, "Waiting on the user's call").
- **Client**: the cohesion audit's last calls (items 3, 16, 19, 20); which fix for the Pass bar (`docs/client-gaps.md`).

## Commander gap

Nothing open: all 1000 are implemented. After a refetch of `top-commanders.txt`,
`npm run cmdrs:gaps -w engine` names any new ones.

## Card backlog

Detail: `docs/card-blockers.md`, "Open leads". Every Commander-legal card is triaged; new cards
come from new sets (`author-by-set`) and from refetching the EDHREC ranks.

- **Blocked cards whose missing feature is small** (Next: `author-top-cards`): Clandestine Chameleon and Pin Collection, the last two sticker cards; then Damping Engine, Volrath's Curse, Lost in Thought, Ice Cauldron, Extrapolate the Impossible, Tunnel of Love, Ferris Wheel, Drop Tower.
- **New sets, once their previews are out**: Nauctis (NAU, 2027-02-05); All Good Things..., Hela and Magik wait on rulings.
- **Cards banned in Commander for power: 2 left, each blocked**: Nadu, Trade Secrets.
- **Cards manifest and cloak may have unblocked**: recheck each.
- **Features with a family of cards behind them**: the rest of "enters tapped and attacking"; the limitation ledger.
- **More Oracle-parser templates.**
- **Wizards precons a card or more short of playing as printed**: `gen-tooling-precons.mjs --short`.

## Engine rules gaps

Detail: `docs/engine-gaps.md`.

- **Scan each new `games:pull` for rules faults**: `node scripts/game-rules-scan.mjs games/<day>/*.json.gz`; `npm run rules:uncited -w engine`.
- **Planechase**: the user to see the room option before players do; three official and four playtest planes that need a feature or a call (`docs/plans/planechase.md`).
- **What the card check left**: what its fixers saw beside their faults, none proven yet (`docs/card-check-2026-12-23.md`).
- **A cast that waits while its player makes mana by hand**: Ghalta sacrificed for with Blood Vassal.
- **"Defending player" is fixed as the ability triggers on some 115 abilities**
- **A cost "reduced by {N}" doesn't reach {X}**: The Meathook Massacre as Aminatou, Veil Piercer's miracle.
- **A granted foretell refuses a card with no mana cost**: Dream Devourer and Ancestral Vision.
- **Limited-duration control of a player: Word of Command** (a major, above).
- **Face-down leftovers: Illusionary Mask** (a major, above).
- **The 2026-11-30 run's leftovers** ("Larger than their worth today"): eight small gaps, each with its design.
- **Latent** (no pool card reaches them; fix each when a card needs it): a created token records no entry source, and the 2026-11-30 run's ten latent edges.

## Bots

Detail: `docs/bot-gaps.md`, under the same headings. `docs/plans/bot-effect-knowledge.md` is
the plan of record; its "Watching live games for" lists what waits on a live game.

Speed and budgets
- **The combo search's nodes cost ~24 ms on a wide board**
- **A Krenko loop's stack still takes minutes at the live clock**: a bot proposing the 732.2a shortcut.
- **One v2 simulation can take 3-9 s on a huge board, past any decision budget**
- **Play with the bots' simulation budget**: count-only budgets against the clock.
- **Deeper lookahead**: make a horizon cheap enough to bench.
- **A decision overruns its second, what's left**

Combat
- **Mana spent on its own turn with a block tax coming**
- **An attack is picked as its combat ends, not as the turn does**: 6 of 139 kept attacks come out otherwise.
- **What lost the kept live games**: a blocker kept for a countable attack; a counterspell held up.
- **What step 1 left**: the attack climb scored against real blocks; a gate scenario for the attack check.
- **Neither the block arithmetic nor the played-out blocks use a creature that blocks any number of attackers**
- **Lifelink in the blocks a bot predicts.**
- **A bot controlling another player doesn't play their combat**
- **Bots never band, and price a band's blocker as blocking one creature**

Holding and timing
- **A batch of one ability outbids a cheap spell**
- **An instant kept for later blocks a cast that could be paid without its lands**
- **Standing answers a rollout doesn't use yet**
- **Sunforger is equipped but its ability is hardly used, and then on the wrong instant**: needs a design for instant-speed toolbox abilities.
- **The next steps, in order**: 3, the archetype passes; 5, playing to its outs (`docs/plans/bot-next-steps.md`).
- **An attack that taps the blocker the next two swings need**: `dangerHold` built and off, judged on thirty games (`docs/bot-gaps.md`).
- **Life paid for cards down to the last points**: `lifeBrink` built and off (`docs/bot-gaps.md`).
- **Waiting for the later window, what isn't built**
- **The hold-for-value floors are hand-set and not measured**

Evaluation and choices
- **A repeatable mill isn't read as a clock**, nor its pieces aimed at: 73 points at the turn that showed it (`docs/bot-misplays.md`, 2026-12-24).
- **What the hunt of 24 December left**: ten smaller faults that held up on their boards (`docs/bot-misplays.md`).
- **A threat score as an evaluation bonus for strong creatures**: tried on 2026-12-29, no gain to see (50.0% ± 2.9); the user to say whether it's closed (`docs/plans/card-strength.md`).
- **The format's best engines are worth a blank card to the bots**: Necropotence, The One Ring, Mana Vault, Bolas's Citadel, Black Market Connections.
- **A dig by name doesn't count how often it leaves too little**: Demonic Consultation for one card ends about one game in four on an empty library.
- **"Sacrifice any number of creatures" is offered at its largest only**: Plumb the Forbidden; v1 gives up its whole board, and v2 is offered all or nothing.
- **An X spell that sacrifices something that makes mana promises an X it can't then pay**: Reshape with a Treasure; the quick bot's game stops.
- **The quick bot does whatever reads as worth nothing**: Spellskite, Sylvan Safekeeper, Reconnaissance, Skrelv, and never a tap for Charismatic Conqueror.
- **A wide, shallow screen of the cards past rank 1,171, then its two ends**: how the card-strength runs go on (`docs/plans/card-strength.md`, "The method, reviewed"); 1,520 of its 18,000 games are played.
- **What the games read by eye left**: four leads, the first what a land is worth late in a game.
- **A Vehicle its player could crew isn't a blocker**
- **A loot's discard doesn't ask what the card would do this turn**
- **A card drawn with the land drop or mana still to use is only a card in hand**
- **A creature with decayed counts as a whole one**: it can't block and dies attacking, so it stays home.
- **An engine counts in full while its "if" isn't met**
- **A cost reducer is worth mana in a deck with nothing to reduce**
- **What a permanent has to run on is read only in part**
- **A creature type that does nothing is named**: Arcane Adaptation, Cavern of Souls.
- **A wipe another card casts goes off before our own attack**: Feldon copying Impulsivity.
- **Looting is worth a tie**
- **A kill three casts deep**
- **A gift to an opponent is priced as theirs**: Akroan Horse.
- **Abilities that are a step toward something**: Dark Depths on idle mana, Sterling Grove, Arcane Lighthouse before a removal spell.
- **Cards that repeat a process for a price, what is left**
- **The Slicer bot's habits, from a friend's notes, what the fixes leave**: five habits.
- **By-hand mana where the payer already casts something, and inside a plan**
- **A deck's removal aimed first at what stops its attacks**
- **What a dig still doesn't know**
- **A helpful vote every player may cast (Agitator Ant's counters) is declined by v1**
- **Removal aimed at token makers, judged over enough games**
- **What the bot audit's fixes left**
- **A draw the bot can't decline can still deck it**
- **Sylvan Library's draw is a close call to v2 at 20 life**
- **The as-enters menus a bot still answers with the first option**
- **What a discard still can't tell apart**
- **72 targeted slots have no polarity rating**
- **The autopsies' open bot items**
- **B335's bot reads**
- **B344's bot reads**
- **v2 gives up a permanent to keep a hand card in `exile-from-zones` choices**

Hidden information
- **v2 reads other players' secret votes of other kinds**
- **What the averaging of uncertain moves leaves**: looks into hand, other permanents' triggers.
- **What the bots still know that a player doesn't**

Combos
- **Combo lines past the third step** (`docs/plans/combo-lines.md`, "What's next")
- **The combo census's misses** (`bot:combos`)

Decks
- **A plan for the strong decks with no guide**
- **Atraxa has no Bracket 4 deck**: read its losses first.
- **Abzan Armor (Upgraded) is at the line where a deck comes out of the bots' pool**: the user's call.
- **What the four weak upgraded decks' autopsies found in the bots**: six habits.
- **Jeskai Striker (Upgraded) is kept from the bots** until it has a better list.

Training scenarios
- **More training scenarios.**

## Client / UI

Detail: `docs/client-gaps.md`; the animation follow-ups are in
`docs/plans/legibility-of-play.md`, "Follow-ups".

- **What the seat takeover left**
- **A host's reload at a table loses their pause, the bot speed and a seat handed to a bot** (a design call)
- **Watching a blitz or other local game from another device**: to explore, nothing designed.
- **What one player alone knows of a hand or library isn't kept**
- **B335's display gaps**
- **B334's prompt and log wording**
- **Read through a couple of games' history logs, and let a finished game's full log be downloaded**
- **What the scenario builder can't say yet**
- **The scenario builder can't hold the initiative or a dungeon position**
- **A touch view for phones and tablets**: a real phone and Safari unchecked; the tutorials' coach at phone sizes.
- **The Pass bar sits over the rightmost hand cards** (the user's call, above)
- **Quality-of-life room options (house rules)**
- **Server-side deck save and share**
- **The game page's own rendering on a slow laptop**
- **A second target two relations don't narrow**: Glyph of Delusion and Glen Elendra.
- **The lasting effects the effects list doesn't cover yet**

## Tooling / docs

Detail: `docs/tooling-gaps.md`.

- **Two browser tests that fail on a busy machine** (four by now)
- **`exile-from-library.spec.ts` flakes under load**
- **Random decks: what's left out, and no way to watch one in the client**: the hunt carries on with `bot:hunt -- --from 29`.
- **The prompt review can't see the client's own cast steps**
- **An audit of the engine's trigger order by playout**
- **What `run-check` still can't show an agent**
- **Agents over the rest of the manual-checks list**
- **Three manual checks whose boards can't show what they expect**
- **The scaffolder doesn't read a d20 results table**
- **The watch page covers `bot:ab` alone**
- **Verify's change selection has five coverage holes**
- **Confirm the box's room cap of 6 with a load test there**
- **Refresh the snapshots.**
- **Keyword-ability citations (702) on an older numbering**

## Code health

Detail: `docs/tooling-gaps.md`, "Code health".

- **Playwright can't run in parallel yet**
- **`resolve-arrows.spec.ts`'s 2-player creature test fails after the 4-player one**
- **A player's problem report can't carry a screenshot**
- **More rooms at once, and a bigger box that pays**
- **Drop the saved-deck migrations** (from about 2027)
- **Vocabulary built ahead of any card.**
- **Phoenix Fleet Airship doubles without end under random play**: the fuzzer needs a ceiling.
- **Prohibition scans are quadratic.**
