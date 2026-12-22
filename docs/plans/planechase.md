# Planechase (rule 901)

Status: in progress — steps 1 (the engine core) and 2 (44 planes and phenomena) done 2026-12-02; step 3
(the client, the room setting, bots that roll) built 2026-12-22, the setting out of sight on the site until
the user has seen it; step 4 (the rest of the planes) done that night, 227 of the 257 (`BACKLOG.md` "Planechase"), and each of them read against its
official text afterwards (`COMPLETED.md` "Every plane read against its official text"). The user picked a **single communal planar deck**
(901.15a) that day, over each player bringing their own: it needs no deck-building UI and works in a
blitz game against bots on day one.

Planechase is a casual variant: a shared deck of plane and phenomenon cards (all 257 on Scryfall:
226 planes, 31 phenomena), one face up at a time in the command zone, changing the game for
everyone, and a planar die the active player may roll in their main phase. Commander + Planechase
is a common casual table, so it is a room option on top of whatever format the room already plays,
not a format of its own.

## The rules it follows

- **Cards stay in the command zone** (901.4, 311.2, 312.2): the planar deck and the face-up card
  both. Neither is a permanent; neither can be cast; one "leaving" the command zone stays there.
- **Communal deck** (901.15a–c): at least min(40, 10 × players) cards, each a different English
  name, at most 2 × players phenomena. The **planar controller is the owner of every card in
  it** (901.15b), so ownership moves with the planar controller.
- **Planar controller** (311.5, 312.4, 901.6): the active player; if they would leave the game, the
  next player in turn order who wouldn't leave becomes it first, and keeps it until they leave or
  someone else becomes active.
- **Starting plane** (901.5): once every hand is kept and opening-hand actions are taken, the
  starting player turns the top card up; a phenomenon goes to the bottom and they repeat until a
  plane comes up. Nothing triggers during this.
- **Rolling the planar die** (901.9, a special action, 116.2i): active player, has priority, empty
  stack, their main phase. Costs {N} where N is how many times they've *taken this action* this
  turn (not rolls caused by effects — Fractured Powerstone's don't count). Faces: Planeswalker
  symbol, chaos symbol, four blanks (901.3a).
  - blank: nothing (901.9a);
  - chaos: chaos ensues (901.9b), so the face-up plane's chaos ability triggers (311.7);
  - Planeswalker: the inherent **planeswalking ability** triggers (901.8): no source, controlled by
    the roller, an exception to 113.8. It resolves as "planeswalk".
  - Either way it is a die roll for "whenever you roll one or more dice" (901.9d), but has no
    numerical result: "roll a 4 or higher" etc. never match it.
- **Planeswalk** (701.31, 901.11): each face-up plane and phenomenon goes to the bottom of the
  planar deck face down, then the top card is turned up. "Until a player planeswalks" durations
  end; "when you planeswalk to/away from" triggers. A card turned face down and up again is a new
  object (311.6, 312.6, 901.7a). Only the planar controller may planeswalk (701.31a).
- **Chaos ensues** (311.7) from the die, or from a resolving spell or ability saying so (the four
  "Path of the …" sorceries' Will of the Planeswalkers vote) — including "chaos ensues for [a
  revealed card]", which can trigger a plane still in the deck. The chaos ability is controlled by
  the planar controller.
- **Phenomena** (312.5, 312.7): "When you encounter" triggers on being turned up; then, once it is
  no longer the source of a trigger waiting to leave the stack, the planar controller planeswalks
  the next time a player would receive priority — a state-based action.
- **Leaving the game** (901.10): a player's objects leave with them. If that takes the face-up
  card, the planar controller turns up the next one; a planeswalking ability on the stack then
  ceases to exist (901.10a); a phenomenon's abilities stay, under the new planar controller
  (901.10b). With the communal deck the planar controller owns the planes (901.15b), so the
  owner who leaves is always the outgoing planar controller — handled by passing the designation
  first (311.5), then the deck staying with the game.
- **Range of influence** (901.13): planes affect every player; the engine has no limited range of
  influence anyway. Two-Headed Giant (901.12) and Grand Melee (901.14) aren't games the engine
  plays, so neither is built.

## Shape in the engine

- **Config**: `GameRulesConfig.planechase?: true` (it is a rule of the game, beside the rest of
  `GameRules`), threaded from a room setting the way `RoomSettings.takeBacks` is
  (`protocol/src/room.ts`, `server/src/pending-room.ts`).
- **The planes as data**: the snapshot (`engine/data/oracle/cards.jsonl`) leaves planes and
  phenomena out, as it did dungeons. They go in a checked-in `engine/data/oracle/planes.json` from
  Scryfall, like `dungeons.json`, and a test pins each authored plane's text against it.
  `card:verify` never sees them (it reads the pool); `test/planes.test.ts` pins each against this file
  instead. Plane cards are authored as ordinary card definitions (`cards/define.ts` has `Plane` and
  `Phenomenon` card types) but in their own folder (`engine/src/cards/planes/`), never in a deck
  pool: no deck may play one (`deck-validation.ts` refuses them, rule 901.3), and the card library
  lists them apart.
- **State**: `GameState.planechase` (`PlanechaseState`: the deck as names, top first; the face-up
  cards, each with its statics copied as it was turned up; the planar controller; the turn's
  special-action rolls; the planar die's ability object). The face-up
  card is a command-zone object made with `makeCardObject(name, controller, { zone: "command" })`,
  the same way the initiative's and monarch's ability objects are, and like the initiative's its
  `controller` is moved when the planar controller changes (`ensureInitiativeAbility` is the
  pattern). Its static, triggered and activated abilities work from the command zone (901.7) —
  emblems and dungeons already do.
- **The deck**: built at setup from the planes the engine has, shuffled with the game's seeded RNG
  so a replicated room's copies agree (`docs/plans/replicated-rooms.md`). Size: every implemented
  card up to a cap, at least the 901.15a minimum; until enough planes are authored a room can't
  turn Planechase on for that many players (the option is greyed with the reason).
- **The special action**: a new `Action` `"roll-planar-die"`, offered through the same list as the
  other special actions (foretell, plot, turn face up), costed `{rollsTaken}`. The existing
  `roll-dice` `sides: "planar"` (Fractured Powerstone, today a no-op, `effects.ts`) and both share
  one `rollPlanarDie(player)` that emits `dice-rolled` with no number, then chaos or the
  planeswalking trigger.
- **Effects**: `{ kind: "planeswalk" }` (planar controller only — elsewhere a no-op, which is what
  the ten pool cards do today: TARDIS, Missy, Susan Foreman, Start the TARDIS, the four Paths,
  Fractured Powerstone, Ichor Elixir) and `{ kind: "chaos-ensues", for?: ObjectRef }`; a trigger
  event `chaos-ensues`, an event `planeswalked { player, to, from }` and a trigger on it; a
  `Duration` `"until-a-player-planeswalks"`; phenomena's "when you encounter" and the 312.7 check
  in the state-based actions.
- **Pregame**: the starting plane after mulligans and opening-hand actions, before turn 1.
  `restart-the-game` (rule 727) has to rebuild it too.

## Client

- The face-up plane is a strip at the bottom left, across from the priority buttons, in the band the hand and
  those buttons already keep clear (built 2026-12-22): its art, name and counters, the card itself on hover.
  Beside the stack, as first planned, it covered a board whenever the stack was empty, which is most of the time.
- A planar die button for the active player while it's legal, labelled with its cost ("Roll the
  planar die — {2}"), and the roll shown to everyone (face, then "Chaos ensues" / "Planeswalk").
- The planar deck's size; the log line for each planeswalk; a room-setup toggle.
- Scenario builder: pick the face-up plane and the deck's top cards, for the manual checks.

## Bots

v2's rollouts already play out what a plane does; what's new is the decision to roll. A bot weighs a roll
as the die falls (built 2026-12-22, `EvalBotController.overPlanarFaces`): one rollout for a blank, one for
chaos, two for a planeswalk (the plane walked to is hidden from it), by their chances. One rollout alone
showed it a single face, and it rolled only where that face was chaos.

## Order of work

1. **Done 2026-12-02.** Engine core with a handful of simple planes (Krosa, Tazeem, Gavony, The
   Fourth Sphere, Lethe Lake, Panopticon, Sanctum of Serra, Ten Wizards Mountain; the phenomena
   Planewide Disaster and Mutual Epiphany): state, the special action, planeswalk, chaos,
   phenomena, leaving the game, a restart (727.2), the pool cards' planeswalk and chaos made real
   (the four Paths, Missy, TARDIS, Start the TARDIS, Fractured Powerstone) and Path of the
   Ghosthunter authored; `test/planes.test.ts`; the fuzzer's `MTG_PLANECHASE=1`.
   Susan Foreman's and Ichor Elixir's replacements came 2026-12-22 (`would-planeswalk`, and the
   planar die as a roll in progress). "Chaos ensues for"
   a revealed card and two planes face up at once came 2026-12-22 (`reveal-planar-deck`). A face-up plane's owner stays the player who turned it up;
   only control follows the planar controller (901.15b makes them the same, and nothing the
   engine reads tells them apart for a plane).
2. **Done 2026-12-02.** 34 more planes and phenomena, 44 in all (a legal deck for four players),
   from the official sets, simplest first, one file each under `engine/src/cards/planes/` (the
   folder this record planned; `gen:cards` collects them into `generated-planes.ts`). The "verify
   step" is `test/planes.test.ts`'s pin against `planes.json`, not `card:verify`, which reads only
   the pool and Scryfall's card objects. Five static readers learned the command zone on the way,
   and `test/emblem-statics.test.ts` now holds every plane's statics to the fields a reader takes,
   so a plane whose static nothing reads fails there. Five it skipped landed 2026-12-04, 49 in
   all: Naar Isle (counters on a face-up plane, in the view's `faceUp[].counters`), Naya
   (`anyNumberOfLands`), Spectrox Mines and Hedron Fields of Agadeem (their tokens; a power-scoped
   restriction read off the command zone), Edge of Malacol (the untap replacement's
   `addCounter`). Still skipped: Glen Elendra (an end-of-combat exchange whose second target is a
   creature of the player the first dealt combat damage to). The Unknown Event playtest planes
   (`ounk`, 96 of the 257) wait for step 4.
3. **Built 2026-12-22.** The client (`ui/PlaneDock.tsx`), the room setting (`RoomSettings.planechase`,
   `offersPlanechase`), the scenario builder's planes, and bots that roll.
4. **Done 2026-12-22**, by agents in groups that share what they need from the engine: 178, so 227 in
   all — 158 of the 161 official ones and 69 of the 96 playtest ones. Of the other 30, 23 playtest
   planes ask about the world outside the game; `docs/engine-gaps.md` says what the last seven wait on.

Cards waiting on this outside the planes: Path of the Ghosthunter, Minnea, Planar Tourist, Polis
the Planeshifter, Interplanar Brushwagg, Seek Bolas's Counsel (each re-read before assuming
Planechase is its only blocker; `engine/data/sweep-3/B98.json`, `playtest/B341.json` hold the
records).

## How the unclear ones were read

Playtest cards have no rulings, and a few official planes leave something open in a digital game. Each was
settled by the nearest rule or card; change the plane if one plays wrong.

- **Who chooses the order.** Where two replacements could exile the same card, the engine picks. A divided
  trigger with nothing to divide asks for no targets. Two planes left together go under the deck in the
  order they were turned up.
- **"Your team"** (Valor's Reach) is you alone: there are no teams here. **"That player"** on Mojave Desert is you.
- **"The most"** with none anywhere is everyone, tied at zero (Waffle Hovel's Foods, Raiders' Allegiance's points).
- **The clans of Goldengrave** are chosen as it is walked to, so nobody has one when the game starts there.
- **The Sphere** gives a lasting +X/+Y, worked out as it resolves (701.10b, 611.2a). **Bagel Valley's** types last
  as long as the counter. **Event Horizon's** nonbasic lands stay nonbasic and keep their names.
- **Jace's Zendikar** "drains" a player's mana by untapping their lands and activating a mana ability of each: they
  lose that mana, and you add as much.
- **Georgia Technical Institute** counts a lowercase t, and the word "Token" in a token's name, on everyone's spells.
- **Pursued by Something's** cast is mandatory. **Clash Me Outside** is one clash with each opponent.
- **The Command Zone** covers any commander its player owns, in any zone; madness and miracle aren't doubled.
- **No Way Out** replaces every planeswalk, not only the die's. ❖ and @ are counters of two kinds.
- **Game Knights Live** does nothing if its plane is left before it resolves.
- **Neon Graveyard** can't make a colorless spell castable. **Preston's Stage's** flash reaches only the cards in
  hand as it resolves. **Mad Labs** doesn't offer the counters for "hexproof from" a quality.
- **Circus of the Sun's** "it" is the creature returned. **Elvish Impersonators** keep their printed cost.
- **"Perpetually"** (Ikori-All-You-Can-Eat) is as in MTG Arena: it follows the card between zones.
- **An effect that turns a permanent face up** is its own controller's doing (608.2c), so theirs are the choices.
