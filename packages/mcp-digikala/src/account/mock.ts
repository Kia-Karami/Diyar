import { formatToman, parseProductId } from "../client.js";
import {
  AccountError,
  invalidProductInput,
  notLoggedIn,
  type AccountAdapter,
  type AccountStatus,
  type Cart,
  type CartItem,
  type CartMutation,
} from "./types.js";
import type { MaskedAccount } from "./session.js";

/**
 * A complete, in-memory fake of the Digikala account backend. Nothing here
 * touches the network or the real Digikala account. State resets when the
 * server process restarts; the mock does not write to ~/.diyar.
 */

const MOCK_SOURCE = "mock://digikala/cart";
const MOCK_ACCOUNT: MaskedAccount = {
  display_name: "Mock Digikala user",
  phone_masked: null,
  email_masked: null,
};

const CATALOG: Record<number, { title: string; price: number }> = {
  1001: { title: "هدفون بی‌سیم نمونه", price: 2_450_000 },
  1002: { title: "کیف چرمی نمونه", price: 1_890_000 },
  1003: { title: "ساعت هوشمند نمونه", price: 5_200_000 },
};

interface MockLine {
  cartItemId: string;
  productId: number;
  variantId: number;
  title: string;
  quantity: number;
  unitPriceToman: number;
}

export class MockAccountAdapter implements AccountAdapter {
  readonly backend = "mock" as const;
  readonly experimental = false;

  private loggedIn = false;
  private lines: MockLine[] = [];
  private nextCartItemId = 1;

  /** Simulates a successful sign-in. No browser and no network. */
  simulateLogin(): void {
    this.loggedIn = true;
  }

  simulateLogout(): void {
    this.loggedIn = false;
    this.lines = [];
    this.nextCartItemId = 1;
  }

  async status(): Promise<AccountStatus> {
    return {
      backend: "mock",
      simulated: true,
      logged_in: this.loggedIn,
      verified: true,
      account: this.loggedIn ? { ...MOCK_ACCOUNT } : null,
      state: this.loggedIn ? "done" : "idle",
      source: MOCK_SOURCE,
      retrieved_at: new Date().toISOString(),
      ...(this.loggedIn
        ? { notice: "Mock backend: this is simulated. Nothing real happened." }
        : {
            notice:
              "Not signed in to the mock backend. Call digikala_login to simulate signing in.",
          }),
    };
  }

  async viewCart(): Promise<Cart> {
    this.requireLogin();
    return this.cart();
  }

  async addToCart(input: string, quantity: number): Promise<CartMutation> {
    this.requireLogin();
    const productId = productIdFrom(input);
    const existing = this.lines.find((line) => line.productId === productId);

    if (existing !== undefined) {
      // Digikala-style quantity cap. The tool input is validated 1-5.
      existing.quantity = Math.min(5, existing.quantity + quantity);
    } else {
      const catalog = CATALOG[productId];
      this.lines.push({
        cartItemId: `mock-cart-${this.nextCartItemId}`,
        productId,
        variantId: productId,
        title: catalog?.title ?? `Mock product ${productId}`,
        quantity,
        unitPriceToman: catalog?.price ?? mockPrice(productId),
      });
      this.nextCartItemId += 1;
    }

    const cart = this.cart();
    return {
      backend: "mock",
      experimental: false,
      action: "add",
      confirmed: true,
      added: { product_id: productId, variant_id: productId, quantity },
      cart,
      retrieved_at: cart.retrieved_at,
      notice: "Mock backend: the product was added to a simulated cart only.",
    };
  }

  async removeFromCart(input: string | number): Promise<CartMutation> {
    this.requireLogin();
    const key = String(input).trim();
    const productId = numericProductId(key);

    const index = this.lines.findIndex(
      (line) =>
        line.cartItemId === key ||
        (productId !== null && (line.productId === productId || line.variantId === productId)),
    );

    if (index === -1) {
      throw new AccountError(
        "not_found",
        "No matching item was found in the mock cart. Call digikala_cart_view to see the cart. Nothing was removed.",
      );
    }

    const [removed] = this.lines.splice(index, 1);
    if (removed === undefined) {
      throw new AccountError("not_found", "Nothing was removed.");
    }

    const cart = this.cart();
    return {
      backend: "mock",
      experimental: false,
      action: "remove",
      confirmed: true,
      removed: {
        cart_item_id: removed.cartItemId,
        product_id: removed.productId,
        title: removed.title,
        quantity: removed.quantity,
      },
      cart,
      retrieved_at: cart.retrieved_at,
      notice: "Mock backend: the item was removed from a simulated cart only.",
    };
  }

  private requireLogin(): void {
    if (!this.loggedIn) throw notLoggedIn("mock");
  }

  private cart(): Cart {
    const items: CartItem[] = this.lines.map((line) => {
      const total = line.unitPriceToman * line.quantity;
      return {
        cart_item_id: line.cartItemId,
        product_id: line.productId,
        variant_id: line.variantId,
        title: line.title,
        quantity: line.quantity,
        unit_price_toman: line.unitPriceToman,
        unit_price_formatted: formatToman(line.unitPriceToman),
        total_toman: total,
        total_formatted: formatToman(total),
        available: true,
        url: null,
        image_url: null,
      };
    });

    const subtotal = items.reduce((sum, item) => sum + (item.total_toman ?? 0), 0);
    const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);

    return {
      backend: "mock",
      experimental: false,
      items,
      items_count: items.length,
      total_quantity: totalQuantity,
      subtotal_toman: subtotal,
      discount_toman: 0,
      payable_toman: subtotal,
      payable_formatted: formatToman(subtotal),
      currency: "Toman",
      source: MOCK_SOURCE,
      retrieved_at: new Date().toISOString(),
      notice: "Mock backend: simulated cart. No real cart was read or changed.",
    };
  }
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

/** Deterministic, plausible Toman price for mock products not in the catalog. */
function mockPrice(productId: number): number {
  const raw = 300_000 + ((productId * 7919) % 4_700) * 1_000;
  return Math.max(100_000, Math.round(raw / 1_000) * 1_000);
}
