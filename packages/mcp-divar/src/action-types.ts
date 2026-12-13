/**
 * Types shared by the action tools, the session store and the adapters.
 *
 * The mock backend implements this fully. The real backend is an experimental
 * adapter over Divar's own authenticated web endpoints; it is not live
 * verified. See the README and the tool descriptions.
 */

export type Backend = "mock" | "real";

export interface NormalizedListing {
  title: string;
  description: string;
  /** Normalized category slug, e.g. apartment-rent. */
  category: string;
  /** Category exactly as the caller supplied it. */
  category_input: string;
  city: {
    id: string;
    name: string;
    slug: string;
  };
  price_toman: number | null;
  deposit_toman: number | null;
  rent_toman: number | null;
  pricing: "sale" | "rent";
  images: string[];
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
  deposit_toman: number | null;
  rent_toman: number | null;
  images: string[];
}

/** A row from divar_list_my_listings. Text is third-party data. */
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
  listMyListings(): Promise<MyListing[]>;
}

/**
 * Raised by an action adapter. `maybePosted` is true when Divar may have
 * accepted the action even though the request failed (network error, 5xx,
 * or an unrecognised success response). Callers must not retry those blindly.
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
