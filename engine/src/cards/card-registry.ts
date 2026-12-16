/**
 * `CardRegistry` — resolves a card name to its printed definition.
 *
 * Its own module, apart from `createDefaultRegistry` (`registry.ts`), because
 * that one imports every card: a web page builds its registry from the card
 * shards it has loaded instead, and must be able to reach the class without
 * the pool (see `client.ts`).
 */

import { changeDefinitionText, parseTextChangedKey, TEXT_CHANGED_PREFIX, tokenNamedByTypes } from "../text-change.js";
import type { CardDefinition } from "./define.js";

/** The prefix of a merged permanent's combined definition's key (rule 730 —
 * `GameObject.merged`, `state.ts`'s `mergedTextName`): the component names
 * follow, topmost first, each after a {@link MERGED_SEPARATOR}. */
export const MERGED_PREFIX = "\u0001merged\u0001";
/** What separates the component names in a merged key. */
export const MERGED_SEPARATOR = "\u0001";

/** How many names `CardRegistry` keeps at hand: more than a game has, so
 * only something that walks the pool ever empties them. */
const ASKED_NAMES = 4096;

export class CardRegistry {
  private readonly byName = new Map<string, CardDefinition>();
  /** The names asked for lately: a game reads the same couple of hundred
   * over and over, and finding one among the pool's thirty thousand costs
   * several times what it does here. */
  private readonly asked = new Map<string, CardDefinition>();
  /** Combined definitions already built, by key. */
  private readonly merged = new Map<string, CardDefinition>();
  /** Text-changed definitions already built, by key. */
  private readonly textChanged = new Map<string, CardDefinition>();

  register(def: CardDefinition): this {
    if (this.byName.has(def.name)) {
      throw new Error(`card already registered: ${def.name}`);
    }
    this.byName.set(def.name, def);
    return this;
  }

  has(name: string): boolean {
    if (this.asked.has(name)) return true;
    if (name.startsWith(TEXT_CHANGED_PREFIX)) return this.has(parseTextChangedKey(name).base);
    if (name.startsWith(MERGED_PREFIX)) return this.mergedParts(name).every((part) => this.byName.has(part));
    return this.byName.has(name);
  }

  get(name: string): CardDefinition {
    // A registered name first: nearly every lookup, and no key made up of
    // other names (below) is ever registered as one.
    const recent = this.asked.get(name);
    if (recent !== undefined) return recent;
    const def = this.byName.get(name);
    if (def !== undefined) {
      if (this.asked.size >= ASKED_NAMES) this.asked.clear();
      this.asked.set(name, def);
      return def;
    }
    if (name.startsWith(TEXT_CHANGED_PREFIX)) return this.textChangedDefinition(name);
    if (name.startsWith(MERGED_PREFIX)) return this.mergedDefinition(name);
    throw new Error(`unknown card: ${name}`);
  }

  /** Every definition registered, in registration order. */
  definitions(): IterableIterator<CardDefinition> {
    return this.byName.values();
  }

  get size(): number {
    return this.byName.size;
  }

  /** A text-changed object's rules text (rule 612, layer 3): its base
   * definition — its own, another's after an exchange, or a merged one —
   * with the key's changes applied in order (`text-change.ts`). Read only
   * through `rulesTextName`, so only its text fields differ. */
  private textChangedDefinition(key: string): CardDefinition {
    const known = this.textChanged.get(key);
    if (known !== undefined) return known;
    const { base, changes } = parseTextChangedKey(key);
    // A token it makes with a name of its own ("named Llanowar Elves") keeps
    // that name in its text (rule 612.2).
    const tokenNamed = (token: string): string | undefined => {
      if (!this.byName.has(token)) return undefined;
      const made = this.byName.get(token)!;
      return tokenNamedByTypes(made) ? undefined : (made.tokenName ?? made.name.replace(/ Token$/, ""));
    };
    const def = changeDefinitionText(this.get(base), changes, tokenNamed);
    this.textChanged.set(key, def);
    return def;
  }

  private mergedParts(key: string): readonly string[] {
    return key.slice(MERGED_PREFIX.length).split(MERGED_SEPARATOR);
  }

  /**
   * A merged permanent's abilities (rule 702.140e): "all abilities of each
   * card and token that represents it", its other characteristics the
   * topmost's (730.2a). Read only through `rulesTextName`, so only the
   * ability fields matter: the topmost component's definition with every
   * component's keywords, activated, triggered and static abilities, in
   * component order (topmost first, so the topmost card's own indices are
   * unchanged), and their texts one after another. Fields that work only off
   * the battlefield — casting, cycling, a graveyard's — are the topmost's:
   * a merged permanent that leaves comes apart into its cards (730.3).
   */
  private mergedDefinition(key: string): CardDefinition {
    const known = this.merged.get(key);
    if (known !== undefined) return known;
    const parts = this.mergedParts(key).map((part) => this.get(part));
    const [top] = parts;
    if (top === undefined) throw new Error("a merged key with no components");
    const def: CardDefinition = {
      ...top,
      keywords: [...new Set(parts.flatMap((p) => p.keywords))],
      toxic: parts.reduce((n, p) => n + p.toxic, 0),
      activated: parts.flatMap((p) => p.activated),
      triggered: parts.flatMap((p) => p.triggered),
      static: parts.flatMap((p) => p.static),
      revealsOwnLibraryTop: parts.some((p) => p.revealsOwnLibraryTop),
      looksAtOwnLibraryTop: parts.some((p) => p.looksAtOwnLibraryTop),
      text: parts
        .map((p) => p.text)
        .filter((t) => t.length > 0)
        .join("\n"),
    };
    this.merged.set(key, def);
    return def;
  }
}
