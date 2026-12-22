/**
 * Putting a sticker on an object (rule 123.3) — the `put-sticker` effect,
 * "you may put a sticker on it" (any kind), _____ Goblin's "you may put a
 * name sticker on it", Proficient Pyrodancer's art sticker. The player
 * putting it chooses which of their stickers (one not on anything they own,
 * 123.3, and, for an ability or power and toughness sticker, one whose
 * ticket cost they can pay, 123.3c), or none when the card says "may". For a
 * name sticker the object's controller chooses where its words go — at the
 * beginning or after any number of its words (123.6b). One answer carries
 * both when one player makes both choices, which is nearly always; when
 * someone else controls the object, they're asked for the place afterwards
 * (`stage: "place"`).
 *
 * The raise is `Game.putSticker`, reached from the effect; the answer is
 * `Game.applyPutSticker`. A sticker kicker's (rule 702.33h — Wicker Picker)
 * is asked as the spell is cast, the cast held until it's answered
 * (`Game.requestKickerStickers`, `StickerKickerAsk`). See
 * docs/plans/stickers.md.
 */

import type { Action, LegalAction } from "../actions.js";
import { nameIfAny, playerCountersHeld } from "../state.js";
import type { AwaitingDecision, GameState } from "../state.js";
import { blankSlot, nameWithSticker, nameWordCount, type StickerOption } from "../stickers.js";
import { defineDecision } from "./define.js";

type Offer = Extract<LegalAction, { kind: "put-sticker" }>;
type Asked = Extract<AwaitingDecision, { kind: "put-sticker" }>;

/** The name of what's to have the sticker: a sticker kicker's is the spell
 * being cast (`StickerKickerAsk`), whose card isn't on the stack yet. */
function namedFor(state: Readonly<GameState>, awaiting: Asked): string | null {
  if (awaiting.kicker !== undefined) return awaiting.kicker.name;
  const object = state.objects[awaiting.object];
  return object === undefined ? null : nameIfAny(object);
}

/** The ticket counters the putter pays with: a sticker kicker's gives one
 * before its sticker is chosen (rule 702.33h). */
const ticketsFor = (state: Readonly<GameState>, awaiting: Asked): number =>
  awaiting.kicker !== undefined ? awaiting.kicker.tickets : playerCountersHeld(state, awaiting.putter, "ticket");

/** How many places the one answering chooses among for a name sticker: one
 * when someone else places it, else the object's words and one (rule
 * 123.6b). Any other kind has one. */
export function stickerPlaces(state: Readonly<GameState>, awaiting: Asked, kind: StickerOption["kind"] = "name"): number {
  if (kind !== "name") return 1;
  if (awaiting.stage === "choose" && awaiting.placer !== awaiting.putter) return 1;
  return nameWordCount(namedFor(state, awaiting)) + 1;
}

/** The ticket cost a sticker costs its putter here: none up to `free`. */
export const stickerCostHere = (option: StickerOption, free: number | undefined): number =>
  free !== undefined && option.cost <= free ? 0 : option.cost;

export const putSticker = defineDecision({
  kind: "put-sticker",

  hasSource: true,

  legal: (ctx, awaiting): LegalAction[] => {
    const name = namedFor(ctx.state, awaiting);
    const fill = blankSlot(name);
    const nameStickerPlaces = stickerPlaces(ctx.state, awaiting);
    return [
      {
        kind: "put-sticker",
        source: awaiting.source,
        object: awaiting.object,
        stage: awaiting.stage,
        stickers: [...awaiting.options],
        names: awaiting.options.map((o) =>
          o.kind !== "name"
            ? [name ?? ""]
            : nameStickerPlaces === 1
              ? [nameWithSticker(name, o.text, fill)]
              : Array.from({ length: nameStickerPlaces }, (_, p) => nameWithSticker(name, o.text, p)),
        ),
        optional: awaiting.stage === "choose" && awaiting.optional,
        fill: nameStickerPlaces === 1 ? 0 : fill,
        tickets: ticketsFor(ctx.state, awaiting),
        ...(awaiting.free !== undefined ? { free: awaiting.free } : {}),
        ...(awaiting.count !== undefined ? { count: awaiting.count } : {}),
      },
    ];
  },

  whyCannot: (ctx, action, player): string | null => {
    const asked = `${player} is not being asked to put a sticker`;
    if (action.type !== "put-sticker") return asked;
    const awaiting = ctx.state.awaiting;
    if (awaiting === null || awaiting.kind !== "put-sticker" || awaiting.player !== player) return asked;
    if (action.sticker === null) {
      return awaiting.stage === "choose" && awaiting.optional ? null : "A sticker must be put";
    }
    const chosen = action.sticker;
    const option = awaiting.options.find((o) => o.sheet === chosen.sheet && o.kind === chosen.kind && o.index === chosen.index);
    if (option === undefined) return `${player} can't put that sticker`;
    if (awaiting.stage === "choose" && stickerCostHere(option, awaiting.free) > ticketsFor(ctx.state, awaiting)) {
      return `${player} can't pay that sticker's ticket cost`;
    }
    const places = stickerPlaces(ctx.state, awaiting, option.kind);
    if (!Number.isInteger(action.position) || action.position < 0 || action.position >= places) {
      return places === 1 ? "That sticker has no place to choose" : `A name sticker goes after 0 to ${places - 1} of its words`;
    }
    return null;
  },

  apply: (host, action): void => {
    if (action.type !== "put-sticker") return;
    host.applyPutSticker(action.player, action.sticker, action.position);
  },

  ask: (controller, view, _awaiting, player): Action => {
    const offer = view.legalActions().find((a): a is Offer => a.kind === "put-sticker");
    if (offer === undefined) throw new Error(`${player} has no put-sticker offer`);
    const answer = controller.putSticker(view, offer);
    return { type: "put-sticker", player, sticker: answer.sticker, position: answer.position };
  },

  /** Which sticker is the question: for a card that counts something on it,
   * those with the most first, each where the name waits for one; else the
   * dearest first (an ability or power and toughness sticker's ticket cost
   * is what it's worth on its sheet), then none. */
  candidates: (legal, player, limit): Action[] => {
    if (legal.kind !== "put-sticker") return [];
    const ranked = rankStickers(legal);
    const position = legal.names[0]?.length === 1 ? 0 : legal.fill;
    const answers: Action[] = ranked.slice(0, Math.max(2, limit)).map(({ s }) => ({
      type: "put-sticker",
      player,
      sticker: { sheet: s.sheet, kind: s.kind, index: s.index },
      position: s.kind === "name" ? position : 0,
    }));
    if (legal.optional) answers.push({ type: "put-sticker", player, sticker: null, position: 0 });
    return answers;
  },

  randomAnswer: (legal, player, rng): Action => {
    const pick = rng.pickIndex(legal.stickers.length + (legal.optional ? 1 : 0));
    if (pick >= legal.stickers.length) return { type: "put-sticker", player, sticker: null, position: 0 };
    const s = legal.stickers[pick];
    return {
      type: "put-sticker",
      player,
      sticker: { sheet: s.sheet, kind: s.kind, index: s.index },
      position: rng.pickIndex(legal.names[pick].length),
    };
  },
});

/** The offer's stickers best first, as `candidates` and the plain bot take
 * them: by what the card counts, else by ticket cost, then sheet order. */
export function rankStickers(legal: Offer): { s: StickerOption; i: number }[] {
  return legal.stickers
    .map((s, i) => ({ s, i }))
    .sort(
      (a, b) =>
        (legal.count === undefined ? b.s.cost - a.s.cost : b.s.uniqueVowels - a.s.uniqueVowels) || a.i - b.i,
    );
}
