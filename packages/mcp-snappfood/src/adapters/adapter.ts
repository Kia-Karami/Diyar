import type {
  CartDraft,
  CreateCartInput,
  LoginInfo,
  Menu,
  Order,
  Restaurant,
  SearchInput,
} from "../types.js";

/**
 * Everything the MCP tools need from Snappfood. The mock backend and the
 * experimental real backend implement the same shape, so the cart-token and
 * confirmation checks in server.ts apply to both.
 */
export interface SnappfoodAdapter {
  readonly name: "mock" | "real";
  /** True when the backend talks to an undocumented API that is not live-verified. */
  readonly experimental: boolean;

  isLoggedIn(): boolean;
  loginInfo?(): LoginInfo;

  /** Mock only: starts/ends a simulated session. Real login uses BrowserLogin. */
  login?(): Promise<void>;
  logout?(): Promise<void>;

  searchRestaurants(input: SearchInput): Promise<Restaurant[]>;
  getMenu(vendorCode: string): Promise<Menu>;
  createCart(input: CreateCartInput): Promise<CartDraft>;
  placeOrder(draft: CartDraft): Promise<Order>;
}
