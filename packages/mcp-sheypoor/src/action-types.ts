/**
 * Types shared by the action tools, the session store and the adapters.
 *
 * The mock backend implements this fully. The real backend is an experimental
 * adapter over Sheypoor's own authenticated web API. The create endpoint was
 * probed without a session on 2026-12-13 (it exists and returns HTTP 401), but
 * its request payload and response shape are not live-verified. See the README.
 */

export type Backend = "mock" | "real";

export interface NormalizedListing {
  title: string;
  description: string;
  /** Category exactly as the caller supplied it. */
  category_input: string;
  /** Normalized slug, or a numeric category id when the caller passed one. */
  category: string;
  /** Numeric Sheypoor category id when it is known without a network call. */
  category_id: string | null;
  city: {
    /** Numeric Sheypoor city id. */
    id: string;
    name: string;
    slug: string;
  };
  /** Sale/asking price in Toman. Null means negotiable (توافقی). */
  price_toman: number | null;
  pricing: "sale" | "negotiable";
}

export interface PostedListing {
  token: string;
  url: string;
  title: string;
  status: string;
  posted_at: string;
  category: string;
  city: string;
  price_toman: number | null;
}

/** A row from sheypoor_list_my_listings. Text is third-party data. */
export interface MyListing {
  token: string;
  title: string | null;
  url: string;
  price_text: string | null;
  status_text: string | null;
  posted_at: string | null;
  untrusted: true;
}

export interface ListingAdapter {
  readonly name: Backend;
  /** True when the adapter is not live-verified. */
  readonly experimental: boolean;
  postListing(listing: NormalizedListing): Promise<PostedListing>;
  listMyListings(limit: number): Promise<MyListing[]>;
}

/**
 * Raised by an action adapter. `maybePosted` is true when Sheypoor may have
 * accepted the listing even though the request failed (network error, 5xx, or
 * an unrecognised success response). Callers must not retry those blindly.
 */
export class ActionResultError extends Error {
  constructor(
    message: string,
    readonly maybePosted = false,
  ) {
    super(message);
    this.name = "ActionResultError";
  }
}
