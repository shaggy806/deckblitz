# client: refactors worth doing

Ten findings, best first. Eight are marked `POSSIBLE BUG`. Everything here comes from reading the code and the
engine's side of each call. Nothing was run, so each bug case still needs one click-through. Line numbers are HEAD's
(dea78bb3f). `App.tsx` is `client/src/App.tsx` throughout.

## 3. Every frame measures the whole table again

`docs/client-gaps.md:174-182` leaves this open: 250-400 ms frames on the slow laptop, 190-260 ms of it forced style and
layout, "see which layout effect forces the layout". `Table` remounts per frame (`App.tsx:2246`), and four things start
from nothing each time:

- **The hand's text** (`client/src/ui/CardTile.tsx:249`, `:297`, `:312`): each hand card shrinks its rules text, type
  line and name 5% at a time and reads the layout after every step, then again for its hover size. By my count a wordy
  card is 10-20 forced layouts, for text and a size that haven't changed since the last frame.
- **A hit test per tile** (`client/src/ui/useHoverPopover.ts:98-110`, `hoverCarry.ts:60`): each tile calls
  `document.elementFromPoint` as it mounts, and `MiniTile.tsx:200-206` writes a style straight after, so the next tile's
  call forces a fresh layout. One hit test per mount would answer for all of them.
- **The hand's spacing** (`App.tsx:2497`, `:5654-5683`): it starts at 8px each time. With seven or more cards the
  measured spacing differs, so the whole table renders twice.
- **`computeBoardEntries`** per seat in `usePlayback.ts:303`, `App.tsx:3059` and every render (`:5361`), each turning
  every land and token into JSON (`game/board.ts:78`).

**Gain and risk:** remember the last answer outside `Table`, as `boardFitWidths` (`App.tsx:246`) and `textWidth.ts`
already do. A remembered fit goes stale on a resize or a late font, so key it by the box's size and `useFontEpoch`.
Specs: `hover-carry`, `hand-fan-width`, `hand-motion`, `tile-shift`, `library-top-hover`.

**Size** M, as four separate S steps. **Sure** of the repeated work; the gain is unmeasured, so take a throttled trace
before and after.

## 5. "How many of this tile are picked" is written out by mode in four functions: `POSSIBLE BUG`

**Where:** `App.tsx:4263` `pickIdForClick`, `:4328` `clickPermanent`, `:4995` `tileFor`, `:8717` `renderStackCountMenu`.

**Same and different:** a board tile can stand for several identical lands or tokens. Tap, convoke, waterbend,
sacrifice and proliferate count over all of the tile's ids. `choose-permanents` (`:5176`) and `time-travel` (`:5196`)
look at the first id only, while the click picks any of them.

- **Snap** ("untap up to two lands") with three tapped Islands in one tile: two clicks pick two and no count shows. A
  third click swaps the first out, and the tile goes back to looking unpicked while the strip says 2/2 chosen. With a
  choice of one, clicking again to undo picks another Island and shows none.
- **Time travel** on a ×3 tile of tokens with time counters: only the first can ever be given or lose one.
- The same split between board and banner: clicking a player's panel answers `choose-modes` with the mode alone
  (`:4768`), where the button for that player also sends "Same for all" and life for Phyrexian mana.

`ui/zoneFold.ts:74` `clickFolded` already has the right rule for popups (one more, then none).

**Gain and risk:** one `{ offered, copies, most, picks, set }` per mode, read by all four. Also dead on the way:
`tileFor`'s non-`mini` half (`:5331-5354`; both callers pass `mini: true`), with the `CardTile` props only it sends
(`stackCount`, `attackSeat`, `protectedBy`, `chosenPlayer`, `chosenBy`). Risk is a mode's click changing; `land-stack`
and `choose-on-resolve` specs cover part.

**Size** S for the two modes, M for the table. **Sure:** yes.

## 6. Ten places find a permanent's tile, and five miss one that is folded: `POSSIBLE BUG`

**Where:** right: `AnimationLayer.tsx:1664` `boardTileOf`, `ArrowLayer.tsx:50` `find`, `tutorial/anchors.ts:175`.
Wrong, by `data-obj-id` alone: `ui/highlight.ts:65`, `AnimationLayer.tsx:1388` `flyAbilityIn`, `:1497`
`captureGoneSources`, `:1520` `runPulse`, `ui/AbilityMenu.tsx:79`. (`elementFor` and `runTap` also see only the first id,
harmlessly.)

**Same and different:** a tile carries its first permanent's id in `data-obj-id` and everyone's in `data-obj-ids`. The
five look only at the first id, so any other member isn't found.

**Case:** you control two untapped Forests, drawn as one tile. Click the second one's name in the History: the tile
doesn't light, and your player panel pulses instead. Likewise a trigger from the second of three identical tokens has
no pulse and no flight to the stack.

**Cost too:** `ArrowLayer`'s `measure` (`:191`) searches the whole page up to twice for each end of each arrow, before it
drops the duplicates. 200 Soldiers blocking 100 Zombies is about 1,000 page searches a measure, on every mount, again
120 ms later, and on each scroll. One map built from `.board [data-obj-ids]` serves every lookup.

**Gain and risk:** one exported finder. `runHit` relies on a folded token not being found (one strike a tile, by
design), so leave `elementFor` alone. Specs: `resolve-arrows`, `token-stack-counters`.

**Size** S. **Sure:** yes.

## 7. The ways to use a card are listed separately, and two lists are short: `POSSIBLE BUG` (two cases)

**Where:** ways to cast: `App.tsx:265` `graveyardVariantLabel` (menus, zone viewer, library top) against the
`cast-now` banner's own list, `App.tsx:7321-7368`. What else a hand card can do: `App.tsx:4164` `handExtraWays`, `:8585`
`selectedHandExtras`, `:9184` (lit), `:9246` (pills), `:9499-9551` (menu).

- The `cast-now` buttons leave out the optional life, who chooses the targets, assist and overload. With **Defiler of
  Vigor** out, a cascade into a green creature offers two buttons, both "Cast … (free)", and one of them pays 2 life.
  Evangelize cast that way at a four-player table gives three identical buttons, one per opponent choosing.
- **Plot** lights the card and has a pill, but isn't in `handExtraWays` or the menu. A click on a card you could plot
  or cast casts it outright, where one with foretell opens its menu. If plot is all you can do, the lit card ignores
  the click.

**Gain and risk:** build the banner's text from the same parts as the menu, and one list of hand extras for all five
uses. The banner's wording changes, so re-read it with `npm run prompts`. Whether plot should open the menu is the
user's call; the comment above `handExtraWays` reads as if it was missed.

**Size** S. **Sure:** yes about the code; the Defiler case is read from `castSpellVariants`, not played.

## 8. What a thing is called has several formulas: `POSSIBLE BUG` (three cases)

**Where:** the tile (`MiniTile.tsx:151`+`:196`, `CardTile.tsx:208`+`:355`), the stack (`Stack.tsx:129`) and
`viewTargetFacts` (`App.tsx:1034`) use renamed, then copied, then face name. `nameInView` (`useNetworkGame.ts:208`,
which is `game.nameOf`, 62 lines of `App.tsx`) and `damageAssignment.ts:90` use the card's own face name.

- A **Clone** copying Serra Angel reads "Serra Angel" on its tile and "Clone" in the menu heading, "must attack", the
  damage rows and "Divide 4 damage" (`App.tsx:6782`). One activation can say both: the X prompt uses the offer's name
  (`:7666`), the tap prompt `game.nameOf` (`:6497`). `Stack.tsx` was put right on 2026-11-30; the banners weren't.
- The **blocker's badge** (`App.tsx:5026`) means to name the attacker off the board shown, but `.name` is set only on a
  renamed permanent. Otherwise it falls back to the newest view, where a token that just died is gone, so it reads
  "🛡 obj-412" while the deaths play.
- **Keywords:** `CardTile.tsx:95` has a partial table beside the full `KEYWORD_REMINDER`. Bear Umbra's bold line reads
  "Umbra-armor", and Howlsquad Heavy prints "Start-your-engines" above "Start your engines!".

**Gain and risk:** one `shownName(object)`, and `Table` naming from the view it draws (the rule in `client/CLAUDE.md`).
The History must keep the true identity, by design (`engine/src/view.ts:171`), so don't change `nameInView` itself.

**Size** S for the badge and keywords, M for the banners. **Sure:** yes.

## 9. An open History draws every line again on each update

**Where:** `App.tsx:2307-2320` (a new `nameAt` and new handlers each render, and `abilitySourcesOf` over the whole log),
`ui/EventLog.tsx:273` (every line), `:63` `LogCardName` (a full hover-popover hook per card name).

**What:** no component in the client is wrapped in `memo`, so each render of `GameScreen` re-renders the whole log:
several times a frame, whenever the hand tray rises or drops, and on each payment preview's answer. The panel is meant to
stay open beside the game, and the list only grows. Late in a four-player game I'd expect a few thousand lines (my
estimate, not counted).

**Gain and risk:** work out each line's marked sentence in the parent and memoise the row on that string, with stable
click handlers. A past line's text can change (a card becomes known), which keying on the string handles. Spec:
`event-log`.

**Size** S to M. **Sure** of the repeated work, not of how much it costs.

## 10. The deck builder's search reads less than the library's: `POSSIBLE BUG`

**Where:** `deck-builder/DeckEditor.tsx:78` `searchTextOf` against `library/LibraryPage.tsx:299`.

**Same and different:** both feed `library/search.ts`. The library searches names, the whole type line, the text, the
other face and split halves. The builder searches names, subtypes and the front's text, though its comment says "as the
library's search reads it" and `docs/architecture/client.md:82` says both read the type line.

**Case:** "legendary dragon" lists every legendary Dragon in the library, but in the builder only cards whose text says
"legendary". "Insectile Aberration" finds Delver of Secrets in the library and nothing in the builder.

**Smaller, same kind:** a deck becomes what the server takes in three places (`lobby/SeatBoard.tsx:22`,
`lobby/blitzDeck.ts:80`, `net/useNetworkGame.ts:2002`). The third drops the sideboard and Attractions, so after a lobby
reload a bot playing one of your saved decks starts without its sideboard. `blitzWireDeck` was written to end exactly
that.

**Gain and risk:** one function each. The builder's results grow for short words such as "creature". `search.test.ts`
and `blitzDeck.test.ts` can hold them.

**Size** S. **Sure:** yes.

---

**Read closely:** all of `App.tsx`; `ui/` MiniTile, CardTile, CardFlags, Stack, ZoneViewer, PileViewer, ArrowLayer,
EventLog, highlight, AbilityMenu, useHoverPopover, hoverCarry, tileShift, zoneFold; `game/` board, usePlayback,
attackGroups, blockGroups, stackMembers, abilityMenu; `decks.ts`, `importDeck.ts`, `localStart.ts`; and the engine code
behind findings 1, 2, 4 and 7. **Skimmed or read in part:** AnimationLayer, animationSchedule, `format.ts`,
useNetworkGame, localSocket, PlayerPanel, DeckEditor, LibraryPage, SeatBoard. **Not read:** the CSS beyond a few rules,
`builder/`, most of `tutorial/`, `replay/`, sound and music, the room worker. Touch and desktop share their rules; I
found no drifted copy between them.
