import { randomBytes } from "node:crypto";
import {
  ActionResultError,
  type Backend,
  type ListingAdapter,
  type MyListing,
  type NormalizedListing,
  type PostedListing,
} from "./action-types.js";
import {
  cookieHeader,
  redactSecrets,
  secretValues,
  type SessionStore,
  type SheypoorSession,
} from "./auth.js";
import { SheypoorError, sanitizeText } from "./client.js";
import { resolveCityId } from "./constants.js";

const API_BASE = "https://www.sheypoor.com/api/v10.0.0";
const SITE_BASE = "https://www.sheypoor.com";
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as JsonObject)
    : undefined;
}

function asArray(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function textOrNull(value: unknown): string | null {
  const text = asString(value);
  if (text === undefined) {
    return null;
  }
  const cleaned = sanitizeText(text);
  return cleaned.length > 0 ? cleaned : null;
}

function listingUrl(value: string | undefined, token: string): string {
  if (value !== undefined) {
    try {
      const url = new URL(value, SITE_BASE);
      if (/(^|\.)sheypoor\.com$/i.test(url.hostname)) {
        url.protocol = "https:";
        url.hostname = "www.sheypoor.com";
        url.search = "";
        url.hash = "";
        return url.toString();
      }
    } catch {
      // Fall through to the canonical form.
    }
  }
  return `${SITE_BASE}/v/${encodeURIComponent(token)}.html`;
}

// ---------------------------------------------------------------------------
// Mock backend
// ---------------------------------------------------------------------------

interface MockState {
  loggedIn: boolean;
  account: { user_id_masked: string; simulated: true };
  listings: PostedListing[];
}

const mockState: MockState = {
  loggedIn: false,
  account: { user_id_masked: "mock-user", simulated: true },
  listings: [],
};

export function mockLogin(): void {
  mockState.loggedIn = true;
}

export function mockLogout(): void {
  mockState.loggedIn = false;
}

export function mockLoginStatus(): {
  logged_in: boolean;
  account: { user_id_masked: string; simulated: true } | null;
} {
  return {
    logged_in: mockState.loggedIn,
    account: mockState.loggedIn ? mockState.account : null,
  };
}

/** Test helper: clear all simulated state. */
export function resetMockState(): void {
  mockState.loggedIn = false;
  mockState.listings.length = 0;
}

function mockMyListing(posted: PostedListing): MyListing {
  return {
    token: posted.token,
    title: sanitizeText(posted.title) || null,
    url: posted.url,
    price_text:
      posted.price_toman === null
        ? "Negotiable (توافقی)"
        : `${posted.price_toman.toLocaleString("en-US")} Toman`,
    status_text: posted.status,
    posted_at: posted.posted_at,
    untrusted: true,
  };
}

export class MockSheypoorAdapter implements ListingAdapter {
  readonly name: Backend = "mock";
  readonly experimental = false;

  async postListing(listing: NormalizedListing): Promise<PostedListing> {
    if (!mockState.loggedIn) {
      throw new SheypoorError(
        "Not signed in to Sheypoor (mock backend). Run sheypoor_login first; mock login is simulated and nothing real happens.",
      );
    }
    const token = `MOCK${randomBytes(4).toString("hex").toUpperCase()}`;
    const posted: PostedListing = {
      token,
      url: `${SITE_BASE}/v/mock-${token}.html`,
      title: listing.title,
      status: "published (simulated)",
      posted_at: new Date().toISOString(),
      category: listing.category,
      city: listing.city.name,
      price_toman: listing.price_toman,
    };
    mockState.listings.push(posted);
    return { ...posted };
  }

  async listMyListings(): Promise<MyListing[]> {
    if (!mockState.loggedIn) {
      throw new SheypoorError(
        "Not signed in to Sheypoor (mock backend). Run sheypoor_login first; mock login is simulated and nothing real happens.",
      );
    }
    return mockState.listings
      .slice()
      .reverse()
      .map((posted) => mockMyListing(posted));
  }
}

// ---------------------------------------------------------------------------
// Real backend (experimental)
// ---------------------------------------------------------------------------

interface RequestOptions {
  action: boolean;
  label: string;
}

/**
 * Experimental adapter over Sheypoor's own authenticated web API.
 *
 * The endpoints were found in Sheypoor's public Next.js bundles and probed
 * unauthenticated on 2026-12-13:
 *  - `POST /api/v10.0.0/listings` returned HTTP 401 (login required).
 *  - `GET  /api/v10.0.0/user/listings/active` returned HTTP 401.
 * The request payloads and success response shapes could not be verified
 * without an account. This adapter is deliberately conservative: it never
 * retries a posting request, and it reports success only when the response
 * contains a listing id/token.
 */
export class RealSheypoorAdapter implements ListingAdapter {
  readonly name: Backend = "real";
  readonly experimental = true;

  constructor(
    private readonly store: SessionStore,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async postListing(listing: NormalizedListing): Promise<PostedListing> {
    const categoryId = await this.resolveCategoryId(listing);
    const payload = buildExperimentalSubmitPayload(listing, categoryId);
    const body = await this.request(
      "/listings",
      { method: "POST", body: JSON.stringify(payload) },
      { action: true, label: "posting" },
    );

    const object = asObject(body);
    if (object?.success === false) {
      const message = redactSecrets(extractMessage(body) ?? "no reason was returned");
      throw new SheypoorError(
        `Sheypoor rejected the listing: ${message}. Nothing was posted. Check the title, description, category, city and price, then preview again.`,
      );
    }

    const token = findListingToken(body);
    if (token === undefined) {
      throw new ActionResultError(
        "Sheypoor responded, but the experimental posting adapter could not find a listing id. " +
          "The listing may not have been published, or Sheypoor's posting flow may need more steps than this adapter implements. " +
          "Check sheypoor_list_my_listings or sheypoor.com before doing anything else. Do not post again automatically.",
        true,
      );
    }

    return {
      token,
      url: listingUrl(undefined, token),
      title: listing.title,
      status: "published (id returned; experimental flow)",
      posted_at: new Date().toISOString(),
      category: listing.category,
      city: listing.city.name,
      price_toman: listing.price_toman,
    };
  }

  async listMyListings(limit: number): Promise<MyListing[]> {
    const url = new URL(`${API_BASE}/user/listings/active`);
    url.searchParams.set("page[number]", "1");
    url.searchParams.set("page[size]", String(limit));
    const body = await this.request(
      url.pathname.replace(/^\/api\/v10\.0\.0/, "") + `?${url.searchParams.toString()}`,
      { method: "GET" },
      { action: false, label: "my listings" },
    );
    return parseMyListings(body);
  }

  /**
   * Resolve the numeric category id Sheypoor's submit endpoint expects.
   * Numeric input is used as-is, maintained top-level slugs use the static
   * list, and other slugs are looked up in the public category tree.
   */
  private async resolveCategoryId(listing: NormalizedListing): Promise<string> {
    if (/^\d+$/.test(listing.category)) {
      return listing.category;
    }
    if (listing.category_id !== null) {
      return listing.category_id;
    }

    const body = await this.request(
      "/categories",
      { method: "GET" },
      { action: false, label: "categories" },
    );
    const id = findCategoryId(body, listing.category, listing.category_input);
    if (id === undefined) {
      throw new SheypoorError(
        `Sheypoor's category list does not contain "${listing.category_input}". Call sheypoor_list_categories, or pass a numeric category id. Nothing was posted.`,
      );
    }
    return id;
  }

  private requireSession(): SheypoorSession {
    const session = this.store.load();
    if (session === undefined || !this.store.isLoggedIn()) {
      throw new SheypoorError(
        "Not signed in to Sheypoor. Run sheypoor_login first; it opens Sheypoor's own sign-in page in a browser.",
      );
    }
    return session;
  }

  private async request(
    path: string,
    init: RequestInit,
    options: RequestOptions,
  ): Promise<unknown> {
    const session = this.requireSession();
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    if (init.body !== undefined) {
      headers.set("Content-Type", "application/json");
    }
    headers.set("User-Agent", BROWSER_USER_AGENT);
    headers.set("Origin", SITE_BASE);
    headers.set("Referer", `${SITE_BASE}/listing/new`);
    headers.set("Cookie", cookieHeader(session.cookies));

    let response: Response;
    try {
      response = await this.fetchImpl(`${API_BASE}${path}`, {
        ...init,
        headers,
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error: unknown) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      const message = redactSecrets(
        (timedOut
          ? "Sheypoor did not respond within 20 seconds."
          : "Could not reach Sheypoor. Check your internet connection.") +
          (options.action
            ? " The request may have reached Sheypoor and the listing may exist. Do not retry automatically; check sheypoor_list_my_listings first."
            : " Try again later."),
        secretValues(session),
      );
      throw new ActionResultError(message, options.action);
    }

    return this.readResponse(response, options, session);
  }

  private async readResponse(
    response: Response,
    options: RequestOptions,
    session: SheypoorSession,
  ): Promise<unknown> {
    let text: string;
    try {
      text = await response.text();
    } catch {
      throw new ActionResultError(
        "The Sheypoor response was cut off while reading it. The action may or may not have completed. Do not retry automatically.",
        options.action,
      );
    }

    let body: unknown;
    let parsed = false;
    if (text.trim().length > 0) {
      try {
        body = JSON.parse(text) as unknown;
        parsed = true;
      } catch {
        body = undefined;
      }
    }

    if (!response.ok) {
      const fallback = text.replace(/\s+/g, " ").trim();
      const rawMessage =
        extractMessage(body) ??
        (fallback.length > 0 ? fallback.slice(0, 240) : `HTTP ${response.status}`);
      const message = redactSecrets(rawMessage, secretValues(session));

      if (response.status === 401) {
        throw new SheypoorError(
          "Sheypoor rejected the saved session (HTTP 401). Run sheypoor_login to sign in again. Nothing was posted.",
        );
      }
      if (response.status === 429) {
        throw new SheypoorError(
          "Sheypoor is rate-limiting requests (HTTP 429). Wait a minute and try again. Nothing was posted.",
        );
      }
      if (response.status >= 500) {
        throw new ActionResultError(
          `Sheypoor returned a server error (HTTP ${response.status}): ${message}. ` +
            (options.action
              ? "The request may have been processed; do not retry automatically. Check sheypoor_list_my_listings first."
              : "Try again later."),
          options.action,
        );
      }
      throw new SheypoorError(
        `Sheypoor returned HTTP ${response.status}: ${message}.` +
          (options.action ? " Nothing was posted according to this response." : ""),
      );
    }

    if (text.trim().length === 0) {
      return {};
    }
    if (!parsed) {
      throw new ActionResultError(
        `Sheypoor returned a non-JSON response for ${options.label}.` +
          (options.action
            ? " The posting may or may not have happened. Check sheypoor_list_my_listings before retrying."
            : " The experimental endpoint may have changed."),
        options.action,
      );
    }
    return body;
  }
}

function extractMessage(body: unknown): string | undefined {
  if (typeof body === "string" && body.trim().length > 0) {
    return body.trim().slice(0, 240);
  }
  const object = asObject(body);
  if (object === undefined) {
    return undefined;
  }
  for (const key of ["message", "error_description", "error", "detail"]) {
    const value = asString(object[key]);
    if (value !== undefined) {
      return value.slice(0, 240);
    }
  }
  const errors = asArray(object.errors);
  const first = asString(errors?.[0]) ?? asString(asObject(errors?.[0])?.message);
  if (first !== undefined) {
    return first.slice(0, 240);
  }
  const data = asObject(object.data);
  const message = asString(data?.message);
  return message === undefined ? undefined : message.slice(0, 240);
}

/**
 * Best-effort payload for the experimental posting adapter. The field names
 * come from Sheypoor's public legacy submit form (name, description, price,
 * category, city, attributes, tags) and from the current public API's numeric
 * category/city ids. The exact current payload is not live-verified.
 */
function buildExperimentalSubmitPayload(
  listing: NormalizedListing,
  categoryId: string,
): JsonObject {
  const cityId = resolveCityId(listing.city);
  return {
    name: listing.title,
    description: listing.description,
    category: Number.isFinite(Number(categoryId)) ? Number(categoryId) : categoryId,
    city: cityId !== undefined && Number.isFinite(Number(cityId)) ? Number(cityId) : cityId,
    price: listing.price_toman,
    negotiable: listing.price_toman === null,
    attributes: {},
    tags: [],
    userType: "personal",
    IDSource: "web",
  };
}

function findListingToken(body: unknown): string | undefined {
  const object = asObject(body);
  if (object === undefined) {
    return undefined;
  }
  const data = asObject(object.data) ?? object;

  for (const key of [
    "id",
    "token",
    "listing_id",
    "listingId",
    "post_token",
    "postToken",
    "token_value",
  ]) {
    const value = typeof data[key] === "number" ? String(data[key]) : asString(data[key]);
    if (value !== undefined) {
      return value;
    }
  }
  return undefined;
}

/** Walk the public category tree and match a slug, Persian name or id. */
function findCategoryId(body: unknown, slug: string, input: string): string | undefined {
  const object = asObject(body);
  if (object === undefined) {
    return undefined;
  }
  const nodes: unknown[] = [...(asArray(object.data) ?? []), ...(asArray(object.included) ?? [])];
  const wantedSlug = slug.toLowerCase();
  for (const node of nodes) {
    const record = asObject(node);
    const attributes = asObject(record?.attributes);
    if (record === undefined || attributes === undefined) {
      continue;
    }
    const nodeSlug = asString(attributes.slug)?.toLowerCase();
    const nodeName = asString(attributes.name);
    if (
      nodeSlug === wantedSlug ||
      nodeName === input ||
      (record.id !== undefined && String(record.id) === slug)
    ) {
      return String(record.id);
    }
  }
  return undefined;
}

function parseMyListings(body: unknown): MyListing[] {
  const object = asObject(body);
  if (object === undefined) {
    throw new SheypoorError(
      "Sheypoor returned an unexpected my-listings response. The experimental endpoint may have changed.",
    );
  }
  const items = asArray(object.data) ?? asArray(object.listings);
  if (items === undefined) {
    throw new SheypoorError(
      "Sheypoor's my-listings response did not contain a data array. The experimental response shape is unverified and may have changed.",
    );
  }

  const listings: MyListing[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const listing = mapMyListing(item);
    if (listing !== null && !seen.has(listing.token)) {
      seen.add(listing.token);
      listings.push(listing);
    }
  }
  return listings;
}

function mapMyListing(item: unknown): MyListing | null {
  const record = asObject(item);
  if (record === undefined) {
    return null;
  }
  const attributes = asObject(record.attributes) ?? record;
  const rawToken = attributes.id ?? record.id ?? attributes.token;
  const token = typeof rawToken === "number" ? String(rawToken) : asString(rawToken);
  if (token === undefined) {
    return null;
  }

  return {
    token,
    title: textOrNull(attributes.title ?? attributes.name),
    url: listingUrl(asString(attributes.url), token),
    price_text:
      priceText(attributes.price) ??
      textOrNull(attributes.price_text ?? attributes.priceText ?? attributes.priceToman),
    status_text: textOrNull(attributes.status ?? attributes.statusText ?? attributes.state),
    posted_at: textOrNull(
      attributes.addedAt ??
        attributes.created_at ??
        attributes.posted_at ??
        attributes.timePassedLabel,
    ),
    untrusted: true,
  };
}

function priceText(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return `${value.toLocaleString("en-US")} Toman`;
  }
  const direct = textOrNull(value);
  if (direct !== null) {
    return direct;
  }
  const entries = asArray(value);
  const first = asObject(entries?.[0]);
  return textOrNull(first?.amount ?? first?.price);
}

export function createListingAdapter(backend: Backend, store: SessionStore): ListingAdapter {
  return backend === "mock" ? new MockSheypoorAdapter() : new RealSheypoorAdapter(store);
}
