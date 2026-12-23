/**
 * The engine as a web page imports it (`engine/client`): every type, and the
 * values the client uses, with no import path to the card pool.
 *
 * A page fetches card definitions in shards as it needs them
 * (`cards/card-shards.ts`), and the main barrel can't promise to leave them
 * out: it exports `BUILTIN_CARDS` and `createDefaultRegistry`, which import
 * every card file. A production build drops those anyway, since the engine
 * declares `"sideEffects": false` and nothing uses them. Vite's dev server
 * doesn't tree-shake, though, and there the barrel fetched every card as its
 * own module on every page load, over five thousand requests.
 *
 * So this lists only modules that are clean all the way down, and
 * `test/client-entry.test.ts` fails if anything here comes to reach a card
 * definition. The types cost nothing either way: `export type` compiles to
 * nothing, so every type still comes from the whole engine.
 */

export type * from "./index.js";

export * from "./primitives.js";
export * from "./mana.js";
export * from "./target.js";
export { EVERY_CREATURE_TYPE } from "./subtypes.js";
export * from "./target-count.js";
export * from "./turn.js";
export * from "./state.js";
export type { TriggerOrderSetting } from "./trigger-order.js";
export type { PaymentPreview } from "./pay-preview.js";
export * from "./view.js";
export * from "./identity.js";
export * from "./deck-validation.js";
export * from "./companion.js";
export * from "./stickers.js";
export * from "./sample-decks.js";
export * from "./cards/classify.js";
export * from "./cards/edhrec-rank.js";
export * from "./cards/release-date.js";
export * from "./cards/flavor-names.js";
export * from "./cards/card-shards.js";
export * from "./cards/catalog.js";
export { CardRegistry } from "./cards/card-registry.js";
export { COMMANDER_BANNED, PINNED_ART, PLAYTEST_CARDS, TOKEN_NAMES } from "./cards/generated-index.js";
export { PHENOMENON_NAMES, PLANE_NAMES } from "./cards/generated-plane-names.js";
export { attackCompanyViolations, attackingViolations } from "./combat/attacking.js";
export { blockCompanyViolations, blockTaxTotal, blockingViolations } from "./combat/blocking.js";
export { damageAssignmentViolations, defaultAssignment, loyaltyStillOwed, standardAssignment } from "./combat/damage.js";
export { fitsSoFar, fitsTogether, slotsLeft } from "./zone-choice-together.js";
export { stackCopyKey } from "./stack-copies.js";
export type { KeywordCostsPaid } from "./keyword-values.js";
export type { StackCopyFields } from "./stack-copies.js";
export type { ConvokeOffer } from "./actions.js";
export { convokeProofFor, defaultTapPicks, delvePicksFit, shareACreatureType, tapCountForModes, tapPicksPower, waterbendAt } from "./actions.js";
export type { ZoneChoiceTogether } from "./zone-choice-together.js";
