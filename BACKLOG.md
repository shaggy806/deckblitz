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

- **Which of the cards left as majors to build?** Spellweaver Volute, Word of Command, Raging River, Swirl the Mists, Rhystic Cave, Drought, Volrath's Shapeshifter, Yixlid Jailer, Illusionary Mask, Stone Calendar, Cryptic Spires, Command Performance (`docs/card-blockers.md`, "Open leads").
- **Four keys that change what an offer says**: Cunning Giant, Hollow Warrior, Brutal Suppression, Stand or Fall (same place).
- **Engine**: replacement order at the sites that can't wait; the rest of leaving the game (`docs/engine-gaps.md`, "Waiting on the user's call").
- **Client**: the cohesion audit's last calls (items 3, 16, 19, 20); which fix for the Pass bar (`docs/client-gaps.md`).

## Commander gap

Nothing open: all 1000 are implemented. After a refetch of `top-commanders.txt`,
`npm run cmdrs:gaps -w engine` names any new ones.

## Card backlog

Detail: `docs/card-blockers.md`, "Open leads". Every Commander-legal card is triaged; new cards
come from new sets (`author-by-set`) and from refetching the EDHREC ranks.

- **The last three sticker cards**: Wicker Picker, Pin Collection, Clandestine Chameleon (`B347.json`).
- **New sets, once their previews are out**: Nauctis (NAU, 2027-02-05); All Good Things..., Hela and Magik wait on rulings.
- **Cards banned in Commander for power: 2 left, each blocked**: Nadu, Trade Secrets.
- **Cards manifest and cloak may have unblocked**: recheck each.
- **Features with a family of cards behind them**: the rest of "enters tapped and attacking"; the limitation ledger.
- **More Oracle-parser templates.**
- **Wizards precons a card or more short of playing as printed**: `gen-tooling-precons.mjs --short`.

## Engine rules gaps

Detail: `docs/engine-gaps.md`.

- **Scan each new `games:pull` for rules faults**: `node scripts/game-rules-scan.mjs games/<day>/*.json.gz`; `npm run rules:uncited -w engine`.
- **Planechase, steps 3-4**: the client and room option, the bots' rolls, the other ~205 planes (`docs/plans/planechase.md`).
- **Limited-duration control of a player: Word of Command** (a major, above).
- **Face-down leftovers: Illusionary Mask** (a major, above).
- **The 2026-11-30 run's leftovers** ("Larger than their worth today"): eight small gaps, each with its design.
- **Latent** (no pool card reaches them; fix each when a card needs it): a created token records no entry source, and the 2026-11-30 run's ten latent edges.

## Bots

Detail: `docs/bot-gaps.md`, under the same headings. `docs/plans/bot-effect-knowledge.md` is
the plan of record; its "Watching live games for" lists what waits on a live game.

Speed and budgets
- **The combo search's nodes cost ~24 ms on a wide board**
- **A Krenko loop's turn still takes minutes at the live clock**: a bot proposing the 732.2a shortcut.
- **One v2 simulation can take 3-9 s on a huge board, past any decision budget**
- **Play with the bots' simulation budget**: count-only budgets against the clock.
- **Deeper lookahead**: make a horizon cheap enough to bench.
- **A decision overruns its second, what's left**

Combat
- **Our own attack in our turn's rollouts by v2 only where a move sets one up**: a `"v2-for-setups"` mode.
- **Mana spent on its own turn with a block tax coming**
- **What lost the kept live games**: a blocker kept for a countable attack; a counterspell held up.
- **What step 1 left**: the attack climb scored against real blocks; a gate scenario for the attack check.
- **Neither the block arithmetic nor the played-out blocks use a creature that blocks any number of attackers**
- **Lifelink in the blocks a bot predicts.**
- **A bot controlling another player doesn't play their combat**
- **Bots never band, and price a band's blocker as blocking one creature**

Holding and timing
- **A batch of one ability outbids a cheap spell**
- **Standing answers a rollout doesn't use yet**
- **Sunforger is equipped but its ability is hardly used, and then on the wrong instant**: needs a design for instant-speed toolbox abilities.
- **The next steps, in order**: 3, the archetype passes; 5, playing to its outs (`docs/plans/bot-next-steps.md`).
- **The bots read their deck's payoffs and enablers**: the turn plan reads it behind `payoffReading`, off by default; judged +690 points over six decisions on eight pods, the bench is left (`docs/plans/deck-knowledge-survey.md`, step 2).
- **A commander sacrificed to its own edict with a Reassembling Skeleton beside it**: Sephiroth to its own Merciless Executioner; the Skeleton instead ends the turn 15 points better (`docs/bot-gaps.md`).
- **A land returned to hand is priced as a card**: Soratami Mirror-Mage's cost paid down to no lands; `spareLands` built, judged mixed, off; a bounce scored as a removal is the other half (`docs/bot-gaps.md`).
- **An attack that taps the blocker the next two swings need**: `dangerHold` built and off, judged on thirty games (`docs/bot-gaps.md`).
- **Read as dead anyway, blockers tapped for mana**: `nearlyDead` built and off, judged even (`docs/bot-gaps.md`).
- **Life paid for cards down to the last points**: `lifeBrink` built and off (`docs/bot-gaps.md`).
- **Untimely Malfunction spent on an opponent's Arcane Signet in round 5**
- **Waiting for the later window, what isn't built**
- **The hold-for-value floors are hand-set and not measured**

Evaluation and choices
- **Looting is worth a tie**
- **What the top decks' average lists showed**: five misplays, positions kept.
- **A phased-out permanent counts as lost**: Teferi's Protection held through a board wipe.
- **How many to sacrifice is asked as none or all**: Scapeshift, God-Eternal Bontu, Famished Worldsire.
- **The creature type named isn't the one the card counts**: Distant Melody, Crippling Fear.
- **Join forces is paid nothing**
- **A "you may discard, if you do draw" is declined**
- **"Hand or graveyard" is answered graveyard**
- **A trade of like for like is a tie, and passing wins it**: Mishra's Bauble.
- **A gift to an opponent is priced as theirs**: Akroan Horse.
- **Converge is paid with whatever colours come first**
- **An untap spell isn't read as mana**
- **Ad Nauseam is never cast**
- **The Slicer bot's habits, from a friend's notes, what the fixes leave**: five habits.
- **By-hand mana where the payer already casts something, and inside a plan**
- **A deck's removal aimed first at what stops its attacks**
- **What a dig still doesn't know**
- **A permanent several players choose for one fate (Malik, Grim Manipulator, a council's vote) is answered by v1 with the first one listed**
- **Removal aimed at token makers, judged over enough games**
- **A planeswalker is valued without the loyalty ability it would use the turn it lands**
- **What the bot audit's fixes left**
- **A draw the bot can't decline can still deck it**
- **Sylvan Library's draw is a close call to v2 at 20 life**
- **The as-enters menus a bot still answers with the first option**
- **v1 prices "sacrifice a permanent" as one card whatever is sacrificed**
- **What a discard still can't tell apart**
- **72 targeted slots have no polarity rating**
- **The autopsies' open bot items**
- **Bots and token stacks: three tokens of one stack as three targets**
- **B335's bot reads**
- **B344's bot reads**
- **v2 gives up a permanent to keep a hand card in `exile-from-zones` choices**

Hidden information
- **v2 reads other players' secret votes of other kinds**
- **What the bots still know that a player doesn't**

Combos
- **Combo lines past the third step** (`docs/plans/combo-lines.md`, "What's next")
- **Combos that need an outlet**: infinite mana with something to spend it on (`docs/plans/bot-card-census.md`)
- **The combo census's misses** (`bot:combos`)

Decks
- **A plan for the strong decks with no guide**
- **Atraxa has no Bracket 4 deck**: read its losses first.
- **Re-measure the upgraded pool's weakest decks on today's bot**
- **What the four weak upgraded decks' autopsies found in the bots**: six habits.
- **Jeskai Striker (Upgraded) is kept from the bots** until those habits are fixed.

Training scenarios
- **More training scenarios.**

## Client / UI

Detail: `docs/client-gaps.md`; the animation follow-ups are in
`docs/plans/legibility-of-play.md`, "Follow-ups".

- **What the seat takeover left**
- **Watching a blitz or other local game from another device**: to explore, nothing designed.
- **A permanent's own menu and the payment preview on touch**
- **What one player alone knows of a hand or library isn't kept**
- **B335's display gaps**
- **B334's prompt and log wording**
- **Read through a couple of games' history logs, and let a finished game's full log be downloaded**
- **What the scenario builder can't say yet**
- **The scenario builder can't hold the initiative or a dungeon position**
- **A touch view for phones and tablets**: the stack, the mulligan, zone viewers, menus, the top bar.
- **A deck can't name its sticker sheets**
- **The Pass bar sits over the rightmost hand cards** (the user's call, above)
- **Quality-of-life room options (house rules)**
- **Server-side deck save and share**
- **Save a game and load it later** (`docs/plans/replicated-rooms.md`, "Saving a game to play on later")
- **The game page's own rendering on a slow laptop**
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
