import type { MaskedAccount } from "./session.js";

export type BackendName = "mock" | "real";

export type AccountErrorCode =
  | "not_logged_in"
  | "session_expired"
  | "login_failed"
  | "confirmation_required"
  | "invalid_input"
  | "not_found"
  | "unavailable"
  | "action_failed"
  | "network_error"
  | "rate_limited"
  | "forbidden"
  | "server_error"
  | "invalid_response";

export class AccountError extends Error {
  readonly code: AccountErrorCode;
  readonly status: number | undefined;

  constructor(code: AccountErrorCode, message: string, status?: number) {
    super(message);
    this.name = "AccountError";
    this.code = code;
    this.status = status;
  }
}

export interface CartItem {
  /** Opaque cart line id from Digikala. Not a product id. */
  cart_item_id: string;
  product_id: number | null;
  /** Digikala's product variant id, when the cart includes it. */
  variant_id: number | null;
  title: string;
  quantity: number;
  unit_price_toman: number | null;
  unit_price_formatted: string | null;
  total_toman: number | null;
  total_formatted: string | null;
  available: boolean;
  url: string | null;
  image_url: string | null;
}

export interface Cart {
  backend: BackendName;
  /** True when the endpoint shape has not been verified with a signed-in account. */
  experimental: boolean;
  items: CartItem[];
  items_count: number;
  total_quantity: number;
  subtotal_toman: number;
  discount_toman: number;
  payable_toman: number;
  payable_formatted: string;
  currency: "Toman";
  source: string;
  retrieved_at: string;
  notice?: string;
}

export interface AccountStatus {
  backend: BackendName;
  simulated: boolean;
  logged_in: boolean;
  verified: boolean;
  account: MaskedAccount | null;
  state: "idle" | "waiting" | "failed" | "done";
  source: string;
  retrieved_at: string;
  notice?: string;
}

export interface CartMutation {
  backend: BackendName;
  experimental: boolean;
  action: "add" | "remove";
  confirmed: true;
  cart: Cart;
  added?: {
    product_id: number;
    variant_id: number;
    quantity: number;
  };
  removed?: {
    cart_item_id: string;
    product_id: number | null;
    title: string;
    quantity: number;
  };
  retrieved_at: string;
  notice?: string;
}

export interface AccountAdapter {
  readonly backend: BackendName;
  /** Settable at call time; the real cart endpoints are experimental. */
  readonly experimental: boolean;
  status(): Promise<AccountStatus>;
  viewCart(): Promise<Cart>;
  addToCart(input: string, quantity: number): Promise<CartMutation>;
  removeFromCart(input: string | number): Promise<CartMutation>;
}

export function notLoggedIn(backend: BackendName): AccountError {
  const suffix =
    backend === "mock"
      ? "Call digikala_login to simulate signing in to the mock backend, then try again."
      : "Run digikala_login to open Digikala's own sign-in page, then try again.";
  return new AccountError(
    "not_logged_in",
    `Not signed in to Digikala (${backend} backend). ${suffix}`,
  );
}

export function sessionExpired(): AccountError {
  return new AccountError(
    "session_expired",
    "The saved Digikala session is no longer valid. Run digikala_login to sign in again.",
  );
}

export function confirmationRequired(action: "add" | "remove"): AccountError {
  return new AccountError(
    "confirmation_required",
    `Confirmation is required before changing the cart. Ask the user to explicitly confirm, then call the tool again with confirm: true. Nothing was ${action === "add" ? "added" : "removed"}.`,
  );
}

/** Converts the public product-id parser's error into an account-action error. */
export function invalidProductInput(error: unknown): AccountError {
  const message =
    error instanceof Error && error.message !== ""
      ? error.message
      : "Pass a numeric Digikala product id or a full digikala.com product URL.";
  return new AccountError("invalid_input", message);
}
