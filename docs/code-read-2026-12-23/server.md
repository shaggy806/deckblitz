# Server: rooms, tables, the wire, and the room worker

Nine findings, best first; five are marked `POSSIBLE BUG`. All of it is from reading: nothing was run or measured.

## 2. POSSIBLE BUG: a new `Room` under an old code forgets what its seats and host had set

**Cases**
- **Table rematch**: the host sets the bots to Fast mid-game, then rematches. The bots are back at the lobby's speed
  (`tables.ts:703` keeps the recipe, `table-copy.ts:310` reads `recipe.botSpeed`). A server room keeps it
  (`room-manager.ts:219`).
- **Table copy dealt again** (it drifted, or lost its place): `LocalRoomHost.table` builds a new `Room`, whose seats start
  at `NO_PASS_SETTINGS` (`room.ts:294`, `:783`). The page sends its settings only when the game screen mounts, `status`
  changes or a setting changes (`App.tsx:2007`), and the screen's key (`App.tsx:1435`) is unchanged. So stops stop working
  and every window with only mana to tap is held, until a setting is touched. A seat handed to a bot comes back too. If
  the host's device is on another build that plays differently, everyone else is dealt again at each comparison.
- **Lesson Retry** (`tutorial-session.ts:318`): the same settings are lost, and bot speed returns to normal. Mild: it shows
  in the board tour, or when playing on after a scripted lesson ends.
- **Server rematch**: `takenFrom` (`room.ts:670`) isn't carried, so a device whose seat was taken over is told "seat alice
  is already claimed" rather than where it went. A table's `retired` survives a rematch.
- The builder's version is known and called dev-only (`docs/backlog-notes.md:65`). It is the same cause.

**Where**: `room-manager.ts:199`, `tutorial-session.ts:289-335`, `builder.ts:813-850`, `local-host.ts:121-198`.

**Same / differs.** Each builds a `Room`, moves the claims, seats the bots and starts. Each carries a different part of the
old one.

**Gain / risk.** One method on `Room` that takes over from the old one: each seat's `pass`, the bot speed, `takenFrom`, and
for the same game also a seat handed to a bot and the bots' pause. Don't carry an armed auto-pass or resolve-all: they hold
places in the old log. Tests: `rematch`, `tutorial`, `builder`, and `local-tables.test.ts:302` and `:547`. A host who
reloads mid-game still gets the lobby's speed, since only the copy knew the new one.

**Size** S to M. **Sure**: yes for each case by reading; none was played.

## 3. POSSIBLE BUG: the browser's room host never lets go of a solo game

**Cases**
- **Left games pile up.** "Leave the room" mid-blitz only loads the landing page (`SeatMenu.tsx:289`). The game stays saved,
  and each later worker start seats every saved game again. From then on `save()` copies and rewrites *all* of them each
  second there are frames, with a new date (`savedRooms.ts:68`). So the 24-hour limit (`:14`, `:48`) never comes for
  someone who plays daily, and each left game adds a state copy and an IndexedDB write a second on the bots' thread.
- **Two tabs.** Tab B's worker also restores tab A's running game and goes on saving its stale copy over A's. Reload A after
  B wrote last, and A is back where it stood when B's worker started.
- **Memory.** "Blitz again" leaves the finished `Room` in the worker's manager: `leave-room` on a started game only
  disconnects (`room-service.ts:1059`), and there is no reaper here. `RoomService.sentEvents` (`:166`) and `boundRoom`
  (`:136`) hold the `Room` itself, though `boundRoom` only ever reads its id.

**Where**: `server/src/local-host.ts:326` (`save`), `:357` (`restore`); `client/src/local/room-worker.ts:155-166`, `:196`;
`client/src/local/savedRooms.ts`.

**Same / differs.** The server reaps a room nobody is in. The browser runs the same rooms and has nothing in its place.

**Gain / risk.** Write only games the page is connected to, and delete only those that are over: untouched saves then keep
their date and expire. On `leave-room`, remove a started solo room. Keep ids in `boundRoom` and drop `sentEvents` entries as
a room goes. **Watch** `room-worker.ts:160`: it deletes whatever `save()` stops returning, so narrowing `save()` alone would
delete left games at once, and browser Back into one should work today (read, not tried). Tests: `local-host.test.ts`, `e2e/local-blitz.spec.ts`.

**Size** S. **Sure**: yes on the behaviour; the cost per game is not measured.

## 4. One priority window works out the seat's legal actions four to six times, and every bot pass once or twice more

**Where**: `server/src/room.ts:2228`, `:2242`, `:2259`, `:2262`, `:1790`, then `:1994` for the frame; and `:2444` for bots.
`engine/src/game.ts:6606`, `:6625`, `:6644`, `:19338`.

**What.** `isDeadForMana`, `isDeadButForAbilities` and `canChangeCombat` each call `offersFor` afresh on an unchanged state.
`offersFor` runs `legalActions` twice when life is even and at most 20 (plus 2 for each cast of the player's most-cast
commander). Nothing is kept between calls outside a bot's look-ahead. `docs/backlog-notes.md:49` has one `legalActions` at 22 ms on a
356-permanent board, so a window there is about 90 ms, or 180 ms at low life, on the dev PC. Line 2444 asks
`isDeadForMana(bot)` before looking at the move, so each bot pass pays for an answer it doesn't need.

**Gain / risk.** Give the three predicates an optional `offers` argument and pass the list from line 2228. At 2444, test
`move.type` first. Neither changes an answer. A memo on the room would save the frame's call too, but dev-rooms' commands
change the game without telling the room, so I'd leave that. Tests: the stops and settings tests in `room.test.ts`
(1400-1660), `room-pacing.test.ts`.

**Size** S. **Sure**: yes on the counts; the saving is worked out, not measured.

## 5. POSSIBLE BUG: a lobby moved into the tab loses a companion, Attractions, or all its settings

**Cases**
- `client/src/net/useNetworkGame.ts:2002` turns saved decks into wire decks by hand, without `sideboard` or `attractions`.
  The other two copies have both: `SeatBoard.tsx:23` (`toWire`) and `blitzDeck.ts:80` (`blitzWireDeck`, whose comment
  records this same bug, 2026-11-30). It is used when this visit didn't send the deck: give a bot your saved deck with a
  companion, reload the lobby, press Start, and the bot plays without it.
- `localStart.ts:73` passes `firstPlayer` through as a seat id, but the new room's seats are always the first N. Remove the
  second seat of three, pick the third to go first, press Start: `set-room-settings` names `carol` in a room of alice and
  bob, and `pending-room.ts:409` refuses the whole message. Starting life, take-backs and planes go with it. The error also
  clears the page's pending claim, so its seat token is never stored for a reload.

**Gain / risk.** Use one deck converter in all three places, and map `firstPlayer` by its place in the seats. Tests:
`localStart.test.ts` (its settings test never checks `firstPlayer`).

**Size** S. **Sure**: yes; both need an unusual lobby.

## 6. POSSIBLE BUG: the importer decides the commander twice, and stand-ins follow the wrong answer

**Where**: `server/src/import-deck.ts:838` (`commandersOf`, used by `chooseReplacements`), `:1002` (`formatCheck`), and
`:1434-1446`, `:1474` (`runImportJob`).

**Same / differs.** Both start from the list's named commanders. `formatCheck` drops a trailing card the pool knows can't
lead, and splits a trailing pair that can't pair. `commandersOf` trusts them as they are. The list is evaluated again only
if `settleCommanders` disagrees with `formatCheck`, never when the stand-ins' own answer did.

**Cases**
- The last block is Krenko and Atraxa: the commander is Krenko, but stand-ins may be any of the five colours.
- The last block is Sol Ring alone and the list has one legend, Atraxa: she is the commander, but stand-ins are held to
  colourless cards.
- With no commander named, a sideboard's stand-ins are chosen for a commander guessed from the sideboard's own cards.

**Gain / risk.** Run `formatCheck` first (it needs only the entries and the pool), pass its commanders to both evaluations,
and delete `commandersOf`. It matters only for a list with a card the pool lacks, so rarely now. Tests: `import-deck.test.ts`.

**Size** S. **Sure**: yes on the code path.

## 7. How an input is applied to a game is written twice, and its kinds are listed in several places

**Where**: `server/src/room.ts:818-856` (`applyInput`, `applyTo`); `server/src/game-record.ts:345-372` (`replayRecord`);
the kinds again at `tables.ts:106` and `table-copy.ts:657`.

**Same / differs.** Mark the turn's start, then the same five-way switch. `server/CLAUDE.md` asks for both to be changed
together, and they already weren't: `384a18adb` (2026-12-11) made the room put the mark back when an input is refused, and
the replay still leaves it. I found no replay that ends differently, since the next input marks the same state. The newest
kind, `permanent-preference`, is also in neither fuzzer's list of things people do (`room-copies.ts:370`, `table-fuzz.ts:518`).

**Gain / risk.** One function beside `concession` in `game-record.ts`, which `room.ts` already imports from, returning the
game (a take-back replaces it). Make `INPUT_KINDS` a `Record<RoomInput["kind"], true>` so a missing kind fails the type
check. The room must still drop a conceding player's bot and use its own `putGame`. Tests: `game-record`, `take-back`,
`table-races`.

**Size** S. **Sure**: yes on the drift; no wrong result known.

## 8. Five handlers in `room-service.ts` repeat the catch that already surrounds them

**Where**: `server/src/room-service.ts:941` (`add-bot`), `:965` (`set-bot-deck`), `:987` (`add-seat`, `remove-seat`),
`:1010` (`fill-bots`), `:1030` (`set-ready`), against `handle` at `:255-261`.

**What.** Each catches, sends the same `error` and returns, which is what `handle` does with a throw. (`claim-seat` and
`take-seat` also send the seats again, so theirs stay.) In the same file, `tableFor` (`:678-688`) builds the member list
`membersOf` (`:722`) returns. `Room.setBotDeck` always throws, so the branches for a started room after it can't run.

**Gain / risk.** About 45 lines, and one place to change what a refusal carries. Tests: `room-service.test.ts`,
`ws-server.test.ts`.

**Size** S. **Sure**: yes.

## 9. Three POST routes share about 35 copied lines each

**Where**: `server/src/usage.ts:239-288`, `game-store.ts:491-542`, `problem-reports.ts:159-204`; the hourly count per address
at `game-store.ts:202` and `problem-reports.ts:110`.

**What.** The preflight answer, the capped body and the JSON parse are the same. Small differences only: a malformed game
counts against the hourly cap and a malformed report doesn't. `import-route.ts` streams and answers 413, so leave it out.

**Gain / risk.** About 70 lines, no behaviour gained. The least of these. Tests: `usage`, `game-record`, `problem-reports`.

**Size** S. **Sure**: yes.

---

**Read closely**: every non-test file in `server/src` except the three lessons' own data, `protocol/src/room.ts` and
`import-deck.ts`, `client/src/local/*`, `lobby/localStart.ts`, and the parts of `useNetworkGame.ts` and `App.tsx` that talk
to a room. **Skimmed**: the tests (only those named here), `server/scripts`, the plans. **Not read**: the lesson data,
`load-test.mjs`, `gen-oracle-tags.mjs`, and `protocol/src/scenario.ts` and `tutorial.ts`.
