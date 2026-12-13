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
  setCookiesFromResponse,
  type DivarSession,
  type SessionStore,
} from "./auth.js";
import { DivarError, sanitizeText } from "./client.js";

const API_BASE = "https://api.divar.ir";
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

// ---------------------------------------------------------------------------
// Mock backend
// ---------------------------------------------------------------------------

interface MockState {
  loggedIn: boolean;
  account: { id_masked: string; simulated: true };
  listings: PostedListing[];
}

const mockState: MockState = {
  loggedIn: false,
  account: { id_masked: "mock-user", simulated: true },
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
  account: { id_masked: string; simulated: true } | null;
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
  const price =
    posted.price_toman !== null
      ? `${posted.price_toman.toLocaleString("en-US")} Toman`
      : posted.deposit_toman !== null || posted.rent_toman !== null
        ? `deposit ${(posted.deposit_toman ?? 0).toLocaleString("en-US")}, rent ${(
            posted.rent_toman ?? 0
          ).toLocaleString("en-US")} Toman`
        : null;
  return {
    token: posted.token,
    title: sanitizeText(posted.title) || null,
    url: posted.url,
    price_text: price,
    status_text: posted.status,
    posted_at: posted.posted_at,
    untrusted: true,
  };
}

export class MockDivarAdapter implements ListingAdapter {
  readonly name: Backend = "mock";
  readonly experimental = false;

  async postListing(listing: NormalizedListing): Promise<PostedListing> {
    if (!mockState.loggedIn) {
      throw new DivarError(
        "Not signed in to Divar (mock backend). Run divar_login first; mock login is simulated and nothing real happens.",
      );
    }
    const token = `MOCK${randomBytes(4).toString("hex").toUpperCase()}`;
    const posted: PostedListing = {
      token,
      url: `https://divar.ir/v/${token}`,
      title: listing.title,
      status: "published (simulated)",
      posted_at: new Date().toISOString(),
      category: listing.category,
      city: listing.city.name,
      price_toman: listing.price_toman,
      deposit_toman: listing.deposit_toman,
      rent_toman: listing.rent_toman,
      images: [...listing.images],
    };
    mockState.listings.push(posted);
    return { ...posted, images: [...posted.images] };
  }

  async listMyListings(): Promise<MyListing[]> {
    if (!mockState.loggedIn) {
      throw new DivarError(
        "Not signed in to Divar (mock backend). Run divar_login first; mock login is simulated and nothing real happens.",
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
  headers?: Record<string, string>;
}

/**
 * Experimental adapter over Divar's own authenticated web endpoints.
 *
 * The endpoints were found in Divar's public web app bundle and probed
 * unauthenticated on 2026-12-13 (they exist and require a session), but the
 * request payloads and response shapes could not be verified without an
 * account. It is deliberately conservative: it never retries a posting
 * request, and it reports success only when the response contains a post
 * token.
 */
export class RealDivarAdapter implements ListingAdapter {
  readonly name: Backend = "real";
  readonly experimental = true;

  constructor(
    private readonly store: SessionStore,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async postListing(listing: NormalizedListing): Promise<PostedListing> {
    const payload = buildExperimentalSubmitPayload(listing);
    const body = await this.request(
      "/v8/submit-v2/simple-submit",
      { method: "POST", body: JSON.stringify(payload) },
      { action: true, label: "posting" },
    );

    const token = findPostToken(body);
    if (token === undefined) {
      throw new ActionResultError(
        "Divar responded, but the experimental posting adapter could not find a post token. " +
          "The listing may not have been published, or Divar's posting flow may need more steps than this adapter implements. " +
          "Check divar_list_my_listings or divar.ir/my-divar before doing anything else. Do not post again automatically.",
        true,
      );
    }

    return {
      token,
      url: `https://divar.ir/v/${token}`,
      title: listing.title,
      status: "published (token returned; experimental flow)",
      posted_at: new Date().toISOString(),
      category: listing.category,
      city: listing.city.name,
      price_toman: listing.price_toman,
      deposit_toman: listing.deposit_toman,
      rent_toman: listing.rent_toman,
      images: [...listing.images],
    };
  }

  async listMyListings(): Promise<MyListing[]> {
    const body = await this.request(
      "/v8/my-posts/w/list",
      {
        method: "POST",
        body: JSON.stringify({
          specification: { tab_identifier: "", last_item_identifier: "" },
          request_data: { business_type: "PERSONAL" },
        }),
      },
      {
        action: false,
        label: "my listings",
        headers: { "X-Api-Version": "8129" },
      },
    );
    return parseMyListings(body);
  }

  private async request(
    path: string,
    init: RequestInit,
    options: RequestOptions,
  ): Promise<unknown> {
    let session = this.requireSession();
    let response = await this.send(path, init, session, options);

    if (response.status === 401 && (session.cookies.sRefreshToken?.length ?? 0) > 0) {
      await this.refresh();
      session = this.requireSession();
      response = await this.send(path, init, session, options);
    }

    return this.readResponse(response, options, session);
  }

  private requireSession(): DivarSession {
    const session = this.store.load();
    if (
      session === undefined ||
      ((session.cookies.sAccessToken?.length ?? 0) === 0 &&
        (session.cookies.sRefreshToken?.length ?? 0) === 0)
    ) {
      throw new DivarError("Not signed in to Divar. Run divar_login first.");
    }
    return session;
  }

  private async send(
    path: string,
    init: RequestInit,
    session: DivarSession,
    options: RequestOptions,
  ): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    headers.set("Content-Type", "application/json");
    headers.set("User-Agent", BROWSER_USER_AGENT);
    headers.set("Origin", "https://divar.ir");
    headers.set("Referer", "https://divar.ir/");
    headers.set("Cookie", cookieHeader(session.cookies));
    for (const [name, value] of Object.entries(options.headers ?? {})) {
      headers.set(name, value);
    }

    try {
      return await this.fetchImpl(`${API_BASE}${path}`, {
        ...init,
        headers,
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error: unknown) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      const secrets = Object.values(session.cookies);
      throw new ActionResultError(
        redactSecrets(
          (timedOut
            ? "Divar did not respond within 20 seconds."
            : "Could not reach Divar. Check your internet connection.") +
            (options.action
              ? " The request may have reached Divar and the listing may exist. Do not retry automatically; check divar_list_my_listings first."
              : " Try again later."),
          secrets,
        ),
        options.action,
      );
    }
  }

  private async refresh(): Promise<void> {
    const session = this.store.load();
    const refreshToken = session?.cookies.sRefreshToken;
    if (session === undefined || refreshToken === undefined || refreshToken.length === 0) {
      throw new DivarError(
        "The Divar session expired and there is no refresh token. Run divar_login to sign in again.",
      );
    }

    let response: Response;
    try {
      response = await this.fetchImpl(`${API_BASE}/v8/authenticate/session/refresh`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "User-Agent": BROWSER_USER_AGENT,
          Origin: "https://divar.ir",
          Referer: "https://divar.ir/",
          Cookie: cookieHeader(session.cookies),
        },
        body: "{}",
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new DivarError(
        "Could not refresh the Divar session. Run divar_login to sign in again.",
      );
    }

    if (!response.ok) {
      throw new DivarError("The Divar session expired. Run divar_login to sign in again.");
    }

    const updates = setCookiesFromResponse(response);
    const body = (await response.json().catch(() => undefined)) as unknown;
    const tokenBody = asObject(body);
    if (tokenBody !== undefined) {
      const access = asString(tokenBody.access_token) ?? asString(tokenBody.accessToken);
      const refresh = asString(tokenBody.refresh_token) ?? asString(tokenBody.refreshToken);
      if (access !== undefined) {
        updates.sAccessToken = access;
      }
      if (refresh !== undefined) {
        updates.sRefreshToken = refresh;
      }
    }

    if (Object.keys(updates).length === 0) {
      throw new DivarError(
        "Divar did not return a refreshed session. Run divar_login to sign in again.",
      );
    }

    const merged = this.store.mergeCookies(updates);
    if (merged === undefined) {
      throw new DivarError("The saved Divar session is no longer usable. Run divar_login again.");
    }
  }

  private async readResponse(
    response: Response,
    options: RequestOptions,
    session: DivarSession,
  ): Promise<unknown> {
    let text: string;
    try {
      text = await response.text();
    } catch {
      throw new ActionResultError(
        "The Divar response was cut off while reading it. The action may or may not have completed. Do not retry automatically.",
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
      const message = redactSecrets(rawMessage, Object.values(session.cookies));

      if (response.status === 401) {
        throw new DivarError(
          "Divar rejected the saved session (HTTP 401). Run divar_login to sign in again.",
        );
      }
      if (response.status === 400 && /user id|user_id|وارد حساب|حساب کاربری/i.test(message)) {
        throw new DivarError(
          "Divar did not recognise the saved session. Run divar_login to sign in again.",
        );
      }
      if (response.status === 429) {
        throw new DivarError(
          "Divar is rate-limiting requests (HTTP 429). Wait a minute and try again. Nothing was changed.",
        );
      }
      if (response.status >= 500) {
        throw new ActionResultError(
          `Divar returned a server error (HTTP ${response.status}): ${message}. ` +
            (options.action
              ? "The request may have been processed; do not retry automatically. Check divar_list_my_listings first."
              : "Try again later."),
          options.action,
        );
      }
      throw new DivarError(
        `Divar returned HTTP ${response.status}: ${message}.` +
          (options.action ? " Nothing was posted according to this response." : ""),
      );
    }

    if (text.trim().length === 0) {
      return {};
    }
    if (!parsed) {
      throw new ActionResultError(
        `Divar returned a non-JSON response for ${options.label}.` +
          (options.action
            ? " The posting may or may not have happened. Check divar_list_my_listings before retrying."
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
  for (const key of ["message", "error_description", "error"]) {
    const value = asString(object[key]);
    if (value !== undefined) {
      return value.slice(0, 240);
    }
  }
  const data = asObject(object.data);
  const message = asString(data?.message);
  return message === undefined ? undefined : message.slice(0, 240);
}

/**
 * Best-effort payload for the experimental posting adapter. Divar's real
 * submit page is a multi-page, server-driven form; this single-step shape is
 * inferred from its web bundle and has not been verified live.
 */
function buildExperimentalSubmitPayload(listing: NormalizedListing): JsonObject {
  const data: JsonObject = {
    category: { str: { value: listing.category } },
    city: { str: { value: listing.city.id } },
    title: { str: { value: listing.title } },
    description: { str: { value: listing.description } },
  };

  if (listing.price_toman !== null) {
    data.price = { number: { value: listing.price_toman } };
  }
  if (listing.deposit_toman !== null) {
    data.credit = { number: { value: listing.deposit_toman } };
  }
  if (listing.rent_toman !== null) {
    data.rent = { number: { value: listing.rent_toman } };
  }
  if (listing.images.length > 0) {
    // Divar uploads images separately; these URLs are not guaranteed to work.
    data.images = { image_list: { value: listing.images } };
  }

  return {
    default_values: { data },
    data: { data },
    changed_fields: Object.keys(data),
    page: 0,
    skip_review: true,
    business_data: { business_ref: "", business_type: "PERSONAL" },
  };
}

function findPostToken(body: unknown): string | undefined {
  const object = asObject(body);
  if (object === undefined) {
    return undefined;
  }

  for (const key of ["post_token", "manage_token", "mng_token"]) {
    const value = asString(object[key]);
    if (value !== undefined) {
      return value;
    }
  }

  for (const containerKey of ["data", "post", "result"]) {
    const container = asObject(object[containerKey]);
    if (container === undefined) {
      continue;
    }
    for (const key of ["post_token", "manage_token", "token"]) {
      const value = asString(container[key]);
      if (value !== undefined) {
        return value;
      }
    }
  }

  const looksLikeAnotherFormPage =
    object.widget_list !== undefined || object.page !== undefined || object.carry !== undefined;
  if (!looksLikeAnotherFormPage) {
    return asString(object.token);
  }
  return undefined;
}

function parseMyListings(body: unknown): MyListing[] {
  const object = asObject(body);
  if (object === undefined) {
    throw new DivarError(
      "Divar returned an unexpected my-listings response. The experimental endpoint may have changed.",
    );
  }

  const data = asObject(object.data);
  const widgets =
    asArray(object.widget_list) ??
    asArray(object.posts) ??
    asArray(data?.widget_list) ??
    asArray(data?.posts);

  if (widgets === undefined) {
    throw new DivarError(
      "Divar's my-listings response did not contain a widget list. The experimental response shape is unverified and may have changed.",
    );
  }

  const listings: MyListing[] = [];
  const seen = new Set<string>();
  for (const widget of widgets) {
    const listing = mapMyListing(widget);
    if (listing !== null && !seen.has(listing.token)) {
      seen.add(listing.token);
      listings.push(listing);
    }
  }
  return listings;
}

function mapMyListing(widget: unknown): MyListing | null {
  const object = asObject(widget);
  if (object === undefined) {
    return null;
  }
  const data = asObject(object.data) ?? object;
  const action = asObject(data.action);
  const payload = asObject(action?.payload);
  const token =
    asString(data.token) ?? asString(payload?.token) ?? asString(object.token) ?? undefined;
  if (token === undefined) {
    return null;
  }

  const actionLog = asObject(object.action_log);
  const serverInfo = asObject(actionLog?.server_side_info);
  const info = asObject(serverInfo?.info);

  return {
    token,
    title: textOrNull(data.title ?? object.title),
    url: `https://divar.ir/v/${token}`,
    price_text: textOrNull(
      data.middle_description_text ?? data.price_text ?? data.price ?? object.price_text,
    ),
    status_text: textOrNull(
      data.bottom_description_text ?? data.status_text ?? data.status ?? data.top_description_text,
    ),
    posted_at: textOrNull(info?.sort_date ?? data.sort_date ?? data.posted_at ?? object.posted_at),
    untrusted: true,
  };
}

export function createListingAdapter(backend: Backend, store: SessionStore): ListingAdapter {
  return backend === "mock" ? new MockDivarAdapter() : new RealDivarAdapter(store);
}
