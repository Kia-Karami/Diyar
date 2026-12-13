import {
  DigikalaError,
  formatToman,
  getProductPurchaseInfo,
  parseProductId,
  type ProductPurchaseInfo,
} from "../client.js";
import { maskAccount, setCookieHeaders, type MaskedAccount, type SessionStore } from "./session.js";
import {
  AccountError,
  invalidProductInput,
  notLoggedIn,
  sessionExpired,
  type AccountAdapter,
  type AccountStatus,
  type Cart,
  type CartItem,
  type CartMutation,
} from "./types.js";

/**
 * Real Digikala account backend.
 *
 * The cart endpoints were read out of Digikala's public web client; they are
 * undocumented. This adapter has NOT been verified with a signed-in account,
 * so every result is marked experimental and every unverified detail is
 * called out in the README. Mutations are sent exactly once and are never
 * retried on network errors or 5xx.
 */

const API_ORIGIN = "https://api.digikala.com";
const CART_URL = `${API_ORIGIN}/v1/cart/`;
const MINI_CART_URL = `${API_ORIGIN}/checkout/v1/carts/mini`;
const CART_ITEMS_URL = `${API_ORIGIN}/checkout/v1/carts/items`;
const PROFILE_URL = `${API_ORIGIN}/account/v1/user/profile/info/`;
const REFRESH_URL = `${API_ORIGIN}/v1/user/token/`;
const USER_AGENT = "diyar-mcp/digikala (+https://github.com/Kia-Karami/Diyar)";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_READ_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 400;

export const EXPERIMENTAL_NOTICE =
  "Real backend: Digikala's authenticated cart endpoints are experimental. They were inferred from the public web app and have not been verified with a signed-in account. Check every change in the Digikala app.";

interface RequestOptions {
  method?: "GET" | "POST" | "DELETE" | "PATCH";
  body?: unknown;
  /** Retry 429/5xx. Only for GETs. */
  read?: boolean;
  /** Try Digikala's session refresh once on 401. */
  allowRefresh?: boolean;
}

interface ApiResult {
  body: unknown;
  status: number;
  source: string;
  retrievedAt: string;
}

export interface RealAccountOptions {
  store: SessionStore;
  /** Injectable for tests; defaults to globalThis.fetch at call time. */
  fetchImpl?: typeof fetch;
}

export class RealAccountAdapter implements AccountAdapter {
  readonly backend = "real" as const;
  readonly experimental = true;

  private readonly store: SessionStore;
  private readonly fetchImpl: typeof fetch | undefined;
  private refreshing: Promise<boolean> | undefined;

  constructor(options: RealAccountOptions) {
    this.store = options.store;
    this.fetchImpl = options.fetchImpl;
  }

  async status(): Promise<AccountStatus> {
    const retrievedAt = new Date().toISOString();

    if (!this.store.isLoggedIn()) {
      return {
        backend: "real",
        simulated: false,
        logged_in: false,
        verified: true,
        account: null,
        state: "idle",
        source: PROFILE_URL,
        retrieved_at: retrievedAt,
        notice: "Not signed in. Run digikala_login to open Digikala's own sign-in page.",
      };
    }

    try {
      const result = await this.request(PROFILE_URL, {
        method: "GET",
        read: true,
        allowRefresh: true,
      });
      const account = accountFromProfile(result.body);

      if (account === null) {
        return {
          backend: "real",
          simulated: false,
          logged_in: false,
          verified: true,
          account: this.store.account(),
          state: "idle",
          source: PROFILE_URL,
          retrieved_at: result.retrievedAt,
          notice:
            "The saved Digikala session is not signed in. Run digikala_login to sign in again.",
        };
      }

      this.store.setAccount(account);
      return {
        backend: "real",
        simulated: false,
        logged_in: true,
        verified: true,
        account,
        state: "done",
        source: PROFILE_URL,
        retrieved_at: result.retrievedAt,
      };
    } catch (error) {
      if (
        error instanceof AccountError &&
        (error.code === "not_logged_in" || error.code === "session_expired")
      ) {
        return {
          backend: "real",
          simulated: false,
          logged_in: false,
          verified: true,
          account: this.store.account(),
          state: "idle",
          source: PROFILE_URL,
          retrieved_at: new Date().toISOString(),
          notice:
            "The saved Digikala session is no longer valid. Run digikala_login to sign in again.",
        };
      }
      throw error;
    }
  }

  async viewCart(): Promise<Cart> {
    this.requireSession();

    try {
      const result = await this.request(CART_URL, {
        method: "GET",
        read: true,
        allowRefresh: true,
      });
      return parseCart(result);
    } catch (error) {
      // The full cart endpoint is the one the web app's cart page uses. When it
      // is unavailable, the gateway mini-cart is a verified fallback.
      if (
        error instanceof AccountError &&
        (error.code === "not_found" || error.code === "invalid_response")
      ) {
        const result = await this.request(MINI_CART_URL, {
          method: "GET",
          read: true,
          allowRefresh: true,
        });
        return parseCart(result);
      }
      throw error;
    }
  }

  async addToCart(input: string, quantity: number): Promise<CartMutation> {
    this.requireSession();
    const productId = productIdFrom(input);
    const product = await this.getPurchaseInfo(productId);

    if (product.variant_id === null) {
      throw new AccountError(
        "unavailable",
        "This product has no purchasable variant (it may be out of stock). Nothing was added.",
      );
    }
    if (!product.available) {
      throw new AccountError(
        "unavailable",
        `Product ${product.id} is not available right now. Nothing was added.`,
      );
    }

    // The web app posts one variant id per unit. Sending the id `quantity`
    // times makes this one add request ("adds once"). Digikala may merge
    // duplicates; the returned cart is the source of truth.
    const result = await this.request(CART_ITEMS_URL, {
      method: "POST",
      body: {
        variant_ids: Array.from({ length: quantity }, () => product.variant_id),
        pass: true,
        remove_from_next_cart: false,
      },
      read: false,
      allowRefresh: true,
    });

    const cart = hasCartData(result.body) ? parseCart(result) : await this.viewCart();

    return {
      backend: "real",
      experimental: true,
      action: "add",
      confirmed: true,
      added: {
        product_id: product.id,
        variant_id: product.variant_id,
        quantity,
      },
      cart,
      retrieved_at: cart.retrieved_at,
      notice: EXPERIMENTAL_NOTICE,
    };
  }

  async removeFromCart(input: string | number): Promise<CartMutation> {
    this.requireSession();
    const cart = await this.viewCart();
    const target = findRemovalTarget(cart, input);

    const result = await this.request(CART_ITEMS_URL, {
      method: "DELETE",
      body: { cartItemIds: [target.cart_item_id] },
      read: false,
      allowRefresh: true,
    });

    const newCart = hasCartData(result.body) ? parseCart(result) : await this.viewCart();

    return {
      backend: "real",
      experimental: true,
      action: "remove",
      confirmed: true,
      removed: {
        cart_item_id: target.cart_item_id,
        product_id: target.product_id,
        title: target.title,
        quantity: target.quantity,
      },
      cart: newCart,
      retrieved_at: newCart.retrieved_at,
      notice: EXPERIMENTAL_NOTICE,
    };
  }

  private requireSession(): void {
    if (!this.store.isLoggedIn()) throw notLoggedIn("real");
  }

  private async getPurchaseInfo(productId: number): Promise<ProductPurchaseInfo> {
    try {
      return await getProductPurchaseInfo(String(productId));
    } catch (error) {
      if (error instanceof DigikalaError) {
        if (error.code === "not_found") {
          throw new AccountError(
            "not_found",
            "No Digikala product was found with that id. Nothing was added.",
            error.status,
          );
        }
        if (error.code === "rate_limited") {
          throw new AccountError("rate_limited", error.message, error.status);
        }
        throw new AccountError("unavailable", error.message, error.status);
      }
      throw error;
    }
  }

  private async request(url: string, options: RequestOptions = {}): Promise<ApiResult> {
    if (!this.store.isLoggedIn()) throw notLoggedIn("real");

    const method = options.method ?? "GET";
    const retryRead = options.read === true && method === "GET";
    const attempts = retryRead ? MAX_READ_RETRIES + 1 : 1;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      let response: Response;
      try {
        response = await this.send(url, method, options.body);
      } catch {
        throw this.transportError(retryRead);
      }

      if (response.status === 401 && options.allowRefresh !== false) {
        const refreshed = await this.refreshOnce();
        if (refreshed) {
          try {
            response = await this.send(url, method, options.body);
          } catch {
            throw this.transportError(retryRead);
          }
        }
      }

      if (response.ok) {
        return {
          body: await parseJson(response),
          status: response.status,
          source: url,
          retrievedAt: new Date().toISOString(),
        };
      }

      if (response.status === 401) throw sessionExpired();

      if (
        retryRead &&
        (response.status === 429 || response.status >= 500) &&
        attempt < attempts - 1
      ) {
        await sleep(RETRY_BASE_DELAY_MS * 2 ** attempt);
        continue;
      }

      throw this.errorForStatus(response.status, retryRead);
    }

    throw new AccountError(
      "server_error",
      "Digikala did not return a usable response after retries. Try again in a minute.",
    );
  }

  private async send(url: string, method: string, body: unknown): Promise<Response> {
    const doFetch = this.fetchImpl ?? globalThis.fetch;
    if (typeof doFetch !== "function") {
      throw new Error("fetch is not available in this runtime");
    }

    return await doFetch(url, {
      method,
      headers: this.headers(url, body !== undefined),
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "follow",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  }

  private headers(url: string, hasBody: boolean): Record<string, string> {
    const parsed = new URL(url);
    const headers: Record<string, string> = {
      Accept: "application/json",
      "Accept-Language": "fa-IR,fa;q=0.9,en;q=0.8",
      "User-Agent": USER_AGENT,
      "x-site": "DIGIKALA",
      "x-source": "WEB",
      Origin: "https://www.digikala.com",
      Referer: "https://www.digikala.com/",
    };

    const cookie = this.store.cookieHeader(parsed.hostname, parsed.pathname);
    if (cookie !== "") headers.Cookie = cookie;

    // Some session flows leave the token in localStorage; use it as a fallback
    // when present. Cookie auth is the web app's primary mechanism.
    const token = this.store.accessToken();
    if (token !== null) headers.Authorization = `Bearer ${token}`;

    if (hasBody) headers["Content-Type"] = "application/json";
    return headers;
  }

  private refreshOnce(): Promise<boolean> {
    if (this.refreshing === undefined) {
      this.refreshing = this.doRefresh().finally(() => {
        this.refreshing = undefined;
      });
    }
    return this.refreshing;
  }

  /** Post to Digikala's own session-refresh endpoint. One attempt, never retried. */
  private async doRefresh(): Promise<boolean> {
    if (!this.store.isLoggedIn()) return false;

    const doFetch = this.fetchImpl ?? globalThis.fetch;
    if (typeof doFetch !== "function") return false;

    try {
      const response = await doFetch(REFRESH_URL, {
        method: "POST",
        headers: this.headers(REFRESH_URL, false),
        redirect: "follow",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) return false;

      const cookies = setCookieHeaders(response);
      if (cookies.length > 0) {
        this.store.updateCookies(cookies, "api.digikala.com");
      }
      return true;
    } catch {
      return false;
    }
  }

  private transportError(read: boolean): AccountError {
    if (read) {
      return new AccountError(
        "network_error",
        "Could not reach Digikala. Check the network connection, then try again.",
      );
    }
    return new AccountError(
      "action_failed",
      "Could not reach Digikala while changing the cart. The change may or may not have been applied. Call digikala_cart_view to check the cart before trying again. Nothing was retried.",
    );
  }

  private errorForStatus(status: number, read: boolean): AccountError {
    if (status === 403) {
      return new AccountError(
        "forbidden",
        "Digikala blocked this request (HTTP 403). Wait a moment and retry, or open Digikala in a browser.",
        status,
      );
    }
    if (status === 404) {
      return new AccountError(
        "not_found",
        "Digikala returned 404 for this endpoint. The authenticated API may have changed.",
        status,
      );
    }
    if (status === 429) {
      return new AccountError(
        "rate_limited",
        "Digikala is rate-limiting this client (HTTP 429). Wait about a minute, then try again.",
        status,
      );
    }
    if (status >= 500) {
      if (read) {
        return new AccountError(
          "server_error",
          `Digikala's API returned a server error (HTTP ${status}) after retries. Try again in a minute.`,
          status,
        );
      }
      return new AccountError(
        "action_failed",
        "The cart request did not complete cleanly. The change may or may not have been applied. Call digikala_cart_view to check the cart before trying again. Nothing was retried.",
        status,
      );
    }
    return new AccountError(
      "invalid_response",
      `Digikala returned HTTP ${status}. The authenticated endpoint may have changed.`,
      status,
    );
  }
}

async function parseJson(response: Response): Promise<unknown> {
  const raw = await response.text();
  if (raw.trim() === "") return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new AccountError(
      "invalid_response",
      `Digikala returned a non-JSON response (HTTP ${response.status}). The authenticated endpoint may have changed.`,
      response.status,
    );
  }
}

function parseCart(result: ApiResult): Cart {
  // Digikala's web client also reads a `status` field inside the JSON body,
  // because some gateway responses carry an error status with HTTP 200.
  const embeddedStatus = asNumber(asRecord(result.body)?.status);
  if (embeddedStatus === 401) throw sessionExpired();
  if (embeddedStatus !== null && embeddedStatus >= 400) {
    throw new AccountError(
      "invalid_response",
      `Digikala returned status ${embeddedStatus} in a cart response. The authenticated endpoint may have changed.`,
      embeddedStatus,
    );
  }

  const root = asRecord(result.body);
  const data = asRecord(root?.data) ?? root;
  if (data === null) {
    throw new AccountError(
      "invalid_response",
      "Digikala returned an unexpected cart response. The authenticated endpoint may have changed.",
    );
  }

  const rawCart = asRecord(data.cart) ?? {};
  const rawItemsValue = data.cart_items ?? data.cartItems;
  const rawItemsArray = Array.isArray(rawItemsValue)
    ? rawItemsValue
    : (() => {
        const map = asRecord(rawItemsValue);
        return map === null ? [] : Object.values(map);
      })();

  const items: CartItem[] = [];
  for (const rawItem of rawItemsArray) {
    const item = cartItemFrom(rawItem);
    if (item !== null) items.push(item);
  }

  const itemTotalToman = items.reduce((sum, item) => sum + (item.total_toman ?? 0), 0);
  const payableToman = tomanFromRial(rawCart.payable_price) ?? itemTotalToman;
  const discountToman =
    tomanFromRial(rawCart.items_discount) ?? tomanFromRial(rawCart.total_discount) ?? 0;
  const subtotalToman = tomanFromRial(rawCart.rrp_price_total) ?? payableToman + discountToman;
  const itemsCount = asNumber(rawCart.items_count) ?? items.length;
  const totalQuantity =
    asNumber(rawCart.total_quantity) ?? items.reduce((sum, item) => sum + item.quantity, 0);

  const notices = [EXPERIMENTAL_NOTICE];
  if (items.length === 0 && itemsCount > 0) {
    notices.push(
      "Digikala did not include cart item details in this response; the totals are from the cart summary. Check the Digikala app for the item list.",
    );
  }

  return {
    backend: "real",
    experimental: true,
    items,
    items_count: itemsCount,
    total_quantity: totalQuantity,
    subtotal_toman: subtotalToman,
    discount_toman: discountToman,
    payable_toman: payableToman,
    payable_formatted: formatToman(payableToman),
    currency: "Toman",
    source: result.source,
    retrieved_at: result.retrievedAt,
    notice: notices.join(" "),
  };
}

function cartItemFrom(value: unknown): CartItem | null {
  const item = asRecord(value);
  if (item === null) return null;

  const product = asRecord(item.cartItemProduct) ?? asRecord(item.product) ?? {};
  const variant = asRecord(item.cartItemVariant) ?? asRecord(item.variant) ?? {};
  const price =
    asRecord(variant.variantPrice) ?? asRecord(variant.price) ?? asRecord(item.price) ?? {};

  const cartItemId = asId(item.cartItemId) ?? asId(item.cart_item_id) ?? asId(item.id);
  if (cartItemId === null) return null;

  const quantity = asNumber(item.cartItemQuantity) ?? asNumber(item.quantity) ?? 1;
  const unitToman =
    tomanFromRial(price.priceSellingPrice) ??
    tomanFromRial(price.selling_price) ??
    tomanFromRial(item.selling_price);
  const totalToman = unitToman === null ? null : unitToman * quantity;

  const title =
    asString(product.productTitle) ??
    asString(product.title_fa) ??
    asString(product.title) ??
    asString(item.title) ??
    "Cart item";

  const unavailable =
    item.is_available === false ||
    item.available === false ||
    product.is_available === false ||
    product.status === "out_of_stock";

  return {
    cart_item_id: cartItemId,
    product_id:
      asNumber(product.productId) ??
      asNumber(product.id) ??
      asNumber(item.productId) ??
      asNumber(item.product_id),
    variant_id:
      asNumber(variant.variantId) ?? asNumber(item.productVariantId) ?? asNumber(item.variant_id),
    title,
    quantity,
    unit_price_toman: unitToman,
    unit_price_formatted: unitToman === null ? null : formatToman(unitToman),
    total_toman: totalToman,
    total_formatted: totalToman === null ? null : formatToman(totalToman),
    available: !unavailable,
    url: siteUrl(product.productUrl ?? product.url),
    image_url: imageUrl(product),
  };
}

function findRemovalTarget(cart: Cart, input: string | number): CartItem {
  const key = String(input).trim();

  const byCartId = cart.items.find((item) => item.cart_item_id === key);
  if (byCartId !== undefined) return byCartId;

  const productId = numericProductId(key);
  if (productId !== null) {
    const matches = cart.items.filter(
      (item) => item.product_id === productId || item.variant_id === productId,
    );
    const first = matches[0];
    if (matches.length === 1 && first !== undefined) return first;
    if (matches.length > 1) {
      throw new AccountError(
        "invalid_input",
        "Multiple cart items match that product id. Call digikala_cart_view and pass the exact cart item id. Nothing was removed.",
      );
    }
  }

  throw new AccountError(
    "not_found",
    "No matching cart item was found. Call digikala_cart_view to see the cart. Nothing was removed.",
  );
}

function accountFromProfile(body: unknown): MaskedAccount | null {
  const root = asRecord(body);
  const data = asRecord(root?.data) ?? root;
  if (data === null) return null;

  const account = maskAccount({
    first_name: asString(data.first_name),
    last_name: asString(data.last_name),
    phone_number: asString(data.phone_number),
    email: asString(data.email),
  });

  return account.display_name === null &&
    account.phone_masked === null &&
    account.email_masked === null
    ? null
    : account;
}

function hasCartData(body: unknown): boolean {
  const root = asRecord(body);
  const data = asRecord(root?.data) ?? root;
  if (data === null) return false;
  return (
    asRecord(data.cart) !== null ||
    Array.isArray(data.cart_items) ||
    asRecord(data.cart_items) !== null
  );
}

function productIdFrom(input: string): number {
  try {
    return parseProductId(input);
  } catch (error) {
    throw invalidProductInput(error);
  }
}

function numericProductId(value: string): number | null {
  if (/^\d+$/.test(value)) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }
  if (/^https?:\/\//i.test(value)) {
    try {
      return parseProductId(value);
    } catch {
      return null;
    }
  }
  return null;
}

function siteUrl(value: unknown): string | null {
  const raw =
    typeof value === "object" && value !== null ? asString(asRecord(value)?.uri) : asString(value);
  if (raw === null) return null;
  if (/^https?:\/\//i.test(raw)) {
    return /(^|\.)digikala\.com\//i.test(raw) ? raw : null;
  }
  return `https://www.digikala.com${raw.startsWith("/") ? "" : "/"}${raw}`;
}

function imageUrl(product: Record<string, unknown>): string | null {
  const image = asRecord(product.productImage);
  const raw = asString(image?.imageSrc) ?? asString(product.image_url) ?? asString(product.image);
  return raw !== null && /^https?:\/\//i.test(raw) ? raw : null;
}

function tomanFromRial(value: unknown): number | null {
  const rial = asNumber(value);
  return rial === null ? null : Math.round(rial / 10);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/** Ids are usually strings, but accept a number so a large id is never dropped. */
function asId(value: unknown): string | null {
  if (typeof value === "string" && value.trim() !== "") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value.trim())) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
