import { randomBytes } from "node:crypto";
import { clearBrowserProfile, SessionStore } from "./auth.js";
import { BrowserLogin } from "./browser-login.js";
import { OkalaClient, OkalaError } from "./client.js";
import { MockOkalaAdapter } from "./adapters/mock.js";
import { RealOkalaAdapter } from "./adapters/okala.js";
import type {
  Backend,
  Cart,
  CartView,
  OkalaAdapter,
  PlacedOrder,
  ProductDetail,
  SearchResult,
} from "./types.js";

const CART_QUOTE_TTL_MS = 5 * 60_000;

interface CartQuote {
  cart: Cart;
  backend: Backend;
  expiresAt: number;
}

export interface AuthRuntime {
  login: BrowserLogin;
  clearProfile: () => void;
}

export interface LoginResult {
  backend: Backend;
  experimental: boolean;
  logged_in: boolean;
  simulated: boolean;
  account: { id_masked: string; simulated?: boolean } | null;
  session: { saved_at: string; expires_at: string | null } | null;
  message: string;
  source: string;
  retrieved_at: string;
}

export interface LogoutResult {
  backend: Backend;
  logged_out: boolean;
  browser_profile_cleared: boolean;
  message: string;
  source: string;
  retrieved_at: string;
}

export interface CartAddResult {
  backend: Backend;
  simulated: boolean;
  cart: Cart;
  message: string;
  source: string;
  retrieved_at: string;
}

export interface PlaceOrderResult {
  backend: Backend;
  simulated: boolean;
  order: PlacedOrder;
  message: string;
  source: string;
  retrieved_at: string;
}

export interface CartAddInput {
  product_id: number;
  quantity: number;
  store_id?: number | undefined;
  confirm: boolean;
}

export interface PlaceOrderInput {
  quote_token: string;
  confirmed_total_toman: number;
  confirm: boolean;
}

function now(): string {
  return new Date().toISOString();
}

/**
 * The safety layer above the adapters. Login, cart snapshots, quote tokens and
 * the exact confirmed total live here so both backends get the same checks.
 */
export class OkalaService {
  private readonly cartQuotes = new Map<string, CartQuote>();

  constructor(
    private readonly adapter: OkalaAdapter,
    private readonly auth?: AuthRuntime,
  ) {}

  get backend(): Backend {
    return this.adapter.name;
  }

  get experimental(): boolean {
    return this.adapter.experimental;
  }

  async login(): Promise<LoginResult> {
    const retrievedAt = now();
    if (this.adapter.isLoggedIn()) {
      return this.loginResult(true, "Already signed in to Okala.", retrievedAt);
    }

    if (this.adapter.name === "mock") {
      await this.adapter.login();
      return this.loginResult(
        true,
        "Signed in to Okala (mock backend). This is simulated; nothing real happens.",
        retrievedAt,
      );
    }

    if (this.auth === undefined) {
      throw new OkalaError(
        "unauthorized",
        "The real Okala backend has no browser login configured. Restart the server with OKALA_BACKEND=real.",
      );
    }

    const state = await this.auth.login.start(60_000);
    if (state.state === "failed") {
      throw new OkalaError("unauthorized", `Okala sign-in failed: ${state.error}`);
    }
    if (state.state === "waiting") {
      return this.loginResult(
        false,
        "An Okala sign-in window is open. Ask the user to finish signing in there, then call okala_login_status.",
        retrievedAt,
      );
    }
    if (!this.adapter.isLoggedIn()) {
      return this.loginResult(
        false,
        "The Okala sign-in window closed without a captured session. Ask the user to try again with okala_login.",
        retrievedAt,
      );
    }
    return this.loginResult(true, "Signed in to Okala.", retrievedAt);
  }

  loginStatus(): LoginResult {
    const retrievedAt = now();
    const loggedIn = this.adapter.isLoggedIn();
    return this.loginResult(
      loggedIn,
      loggedIn
        ? "Signed in to Okala."
        : "Not signed in to Okala. Call okala_login; it opens Okala's own sign-in page.",
      retrievedAt,
    );
  }

  async logout(): Promise<LogoutResult> {
    await this.adapter.logout();
    let browserProfileCleared = false;
    if (this.adapter.name === "real" && this.auth !== undefined) {
      this.auth.login.reset();
      this.auth.clearProfile();
      browserProfileCleared = true;
    }
    this.cartQuotes.clear();
    return {
      backend: this.adapter.name,
      logged_out: true,
      browser_profile_cleared: browserProfileCleared,
      message:
        this.adapter.name === "mock"
          ? "Signed out of the simulated Okala account. No real session existed."
          : "Signed out of Okala. The saved session and browser profile were deleted from this computer.",
      source: "session",
      retrieved_at: now(),
    };
  }

  async searchProducts(input: {
    query: string;
    page?: number | undefined;
    store_id?: number | undefined;
  }): Promise<SearchResult> {
    return this.adapter.searchProducts(input.query, {
      page: input.page,
      storeId: input.store_id,
    });
  }

  async getProduct(input: {
    product_id: number;
    store_id?: number | undefined;
  }): Promise<ProductDetail> {
    return this.adapter.getProduct(input.product_id, { storeId: input.store_id });
  }

  async cartView(input: { store_id?: number | undefined } = {}): Promise<CartView> {
    this.requireLogin();
    const cart = await this.adapter.getCart({ storeId: input.store_id });
    const token = `oq_${randomBytes(8).toString("hex")}`;
    const expiresAt = Date.now() + CART_QUOTE_TTL_MS;
    this.pruneQuotes();
    this.cartQuotes.set(token, { cart, backend: this.adapter.name, expiresAt });
    return {
      ...cart,
      quote_token: token,
      expires_at: new Date(expiresAt).toISOString(),
    };
  }

  async cartAdd(input: CartAddInput): Promise<CartAddResult> {
    if (input.confirm !== true) {
      throw new OkalaError(
        "http_error",
        "Adding to the cart needs explicit confirmation. Show the user the product and quantity, then call " +
          "okala_cart_add again with confirm: true. Nothing was added.",
      );
    }
    this.requireLogin();
    const cart = await this.adapter.addToCart(input.product_id, input.quantity, {
      storeId: input.store_id,
    });
    this.invalidateQuotes();
    return {
      backend: this.adapter.name,
      simulated: this.adapter.name === "mock",
      cart,
      message:
        "Added to the cart. Call okala_cart_view to get the new total and a quote token before ordering.",
      source: cart.source,
      retrieved_at: cart.retrieved_at,
    };
  }

  async placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
    if (input.confirm !== true) {
      throw new OkalaError(
        "http_error",
        "Placing an order needs explicit confirmation. Show the user the total, then call okala_place_order " +
          "again with confirm: true. Nothing was ordered.",
      );
    }
    this.requireLogin();

    const quote = this.cartQuotes.get(input.quote_token);
    if (quote === undefined) {
      throw new OkalaError(
        "not_found",
        "That cart quote is unknown, expired or already used. Call okala_cart_view to get a fresh total and " +
          "quote token. Nothing was ordered.",
      );
    }
    if (quote.backend !== this.adapter.name) {
      this.cartQuotes.delete(input.quote_token);
      throw new OkalaError(
        "http_error",
        `That quote was created on the ${quote.backend} backend, but this server is running on the ` +
          `${this.adapter.name} backend. Call okala_cart_view again. Nothing was ordered.`,
      );
    }
    if (Date.now() > quote.expiresAt) {
      this.cartQuotes.delete(input.quote_token);
      throw new OkalaError(
        "not_found",
        "That cart quote expired (quotes last 5 minutes). Call okala_cart_view to get a fresh total. " +
          "Nothing was ordered.",
      );
    }
    if (quote.cart.items.length === 0) {
      throw new OkalaError(
        "http_error",
        "The cart is empty. Add a product with okala_cart_add before ordering. Nothing was ordered.",
      );
    }

    const confirmed = Math.round(input.confirmed_total_toman);
    if (confirmed !== quote.cart.total_toman) {
      throw new OkalaError(
        "http_error",
        `Total mismatch: the cart total is ${quote.cart.total_toman.toLocaleString("en-US")} Toman, not ` +
          `${confirmed.toLocaleString("en-US")} Toman. Show the user the actual total and call again with ` +
          `confirmed_total_toman: ${quote.cart.total_toman}. Nothing was ordered.`,
      );
    }

    // Single-use: consume the token before the action, so a network failure
    // cannot lead to a second automatic attempt with the same quote.
    this.cartQuotes.delete(input.quote_token);

    let order: PlacedOrder;
    try {
      order = await this.adapter.placeOrder(quote.cart);
    } catch (error: unknown) {
      if (error instanceof OkalaError) {
        throw error;
      }
      const detail = error instanceof Error ? error.message : String(error);
      throw new OkalaError(
        "server_error",
        `Order submission failed: ${detail}. The order may or may not have been placed. Do not retry ` +
          "automatically; check okala_cart_view or the Okala app first.",
        { maybeCompleted: true },
      );
    }

    return {
      backend: this.adapter.name,
      simulated: this.adapter.name === "mock",
      order,
      message:
        this.adapter.name === "mock"
          ? "Order placed in the simulated Okala store. Nothing real was ordered."
          : "Order submitted to Okala.",
      source: order.source,
      retrieved_at: order.placed_at,
    };
  }

  private requireLogin(): void {
    if (!this.adapter.isLoggedIn()) {
      throw new OkalaError(
        "not_logged_in",
        "Not signed in to Okala. Call okala_login first; it opens Okala's own sign-in page. Nothing was changed.",
      );
    }
  }

  private loginResult(loggedIn: boolean, message: string, retrievedAt: string): LoginResult {
    return {
      backend: this.adapter.name,
      experimental: this.adapter.experimental,
      logged_in: loggedIn,
      simulated: this.adapter.name === "mock",
      account: this.adapter.account(),
      session: this.adapter.session(),
      message,
      source: "session",
      retrieved_at: retrievedAt,
    };
  }

  private invalidateQuotes(): void {
    this.cartQuotes.clear();
  }

  private pruneQuotes(): void {
    const current = Date.now();
    for (const [token, quote] of this.cartQuotes) {
      if (quote.expiresAt < current) {
        this.cartQuotes.delete(token);
      }
    }
  }
}

export interface Runtime {
  service: OkalaService;
  backend: Backend;
}

/** Reads OKALA_BACKEND at call time: mock (default) or real. */
export function getBackendFromEnv(): Backend {
  const value = (process.env.OKALA_BACKEND ?? "mock").toLowerCase();
  if (value === "mock" || value === "real") {
    return value;
  }
  throw new Error(`Unknown OKALA_BACKEND "${value}". Use "mock" (default) or "real".`);
}

export function createRuntimeFromEnv(): Runtime {
  const backend = getBackendFromEnv();
  if (backend === "mock") {
    return { service: new OkalaService(new MockOkalaAdapter()), backend };
  }

  const store = new SessionStore();
  const client = new OkalaClient(store);
  const login = new BrowserLogin(store);
  return {
    service: new OkalaService(new RealOkalaAdapter(client), {
      login,
      clearProfile: clearBrowserProfile,
    }),
    backend,
  };
}
