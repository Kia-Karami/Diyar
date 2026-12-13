import { randomBytes } from "node:crypto";
import type { QuoteDraft, StoredQuote } from "./types.js";

export const DEFAULT_QUOTE_TTL_MS = 5 * 60_000;

/**
 * Short-lived, single-use quote store. A quote id is an MCP-local construct:
 * Alopeyk's price API is stateless and returns no quote token, so this store
 * binds the quoted price and resolved addresses to the later order request.
 */
export class QuoteStore {
  private readonly quotes = new Map<string, StoredQuote>();
  private readonly now: () => number;
  private readonly ttlMs: number;

  constructor(options: { now?: () => number; ttlMs?: number } = {}) {
    this.now = options.now ?? (() => Date.now());
    this.ttlMs = options.ttlMs ?? DEFAULT_QUOTE_TTL_MS;
  }

  create(draft: QuoteDraft): StoredQuote {
    this.purgeExpired();
    const createdAt = this.now();
    const quote: StoredQuote = {
      ...draft,
      quote_id: `q_${randomBytes(12).toString("hex")}`,
      created_at_ms: createdAt,
      expires_at_ms: createdAt + this.ttlMs,
    };
    this.quotes.set(quote.quote_id, quote);
    return quote;
  }

  get(quoteId: string): StoredQuote | undefined {
    // Do not purge here: the handler needs to distinguish an expired quote
    // from one that never existed, and only the handler can explain that.
    return this.quotes.get(quoteId);
  }

  isExpired(quote: StoredQuote): boolean {
    return quote.expires_at_ms <= this.now();
  }

  consume(quoteId: string): void {
    const quote = this.quotes.get(quoteId);
    if (quote !== undefined) {
      quote.used_at_ms = this.now();
    }
  }

  purgeExpired(): void {
    const now = this.now();
    const retentionMs = 60 * 60_000;
    for (const [id, quote] of this.quotes) {
      if (quote.expires_at_ms + retentionMs <= now) {
        this.quotes.delete(id);
      }
    }
  }

  clear(): void {
    this.quotes.clear();
  }
}
