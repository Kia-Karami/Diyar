import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { SnappfoodAdapter } from "./adapters/adapter.js";
import type { CartDraft, Menu, Order, Restaurant } from "./types.js";
import type { BrowserLogin, LoginState } from "./snappfood/browser-login.js";
import type { SnappfoodClient } from "./snappfood/client.js";

const DEFAULT_LAT = 35.774;
const DEFAULT_LNG = 51.418;
const CART_TOKEN_TTL_MS = 5 * 60_000;
const DELIVERY_NOTE_MAX = 300;

type ToolResult = { content: Array<{ type: "text"; text: string }>; isError?: boolean };

interface CartTokenRecord {
  draft: CartDraft;
  expiresAt: number;
}

export interface AuthDeps {
  client: SnappfoodClient;
  login: BrowserLogin;
}

export interface ServerOptions {
  now?: () => number;
  cartTtlMs?: number;
}

function ok(summary: string, data?: unknown): ToolResult {
  const text = data === undefined ? summary : `${summary}\n\n${JSON.stringify(data, null, 2)}`;
  return { content: [{ type: "text", text }] };
}

async function guard(fn: () => Promise<ToolResult> | ToolResult): Promise<ToolResult> {
  try {
    return await fn();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
  }
}

const toman = (amount: number) => `${Math.round(amount).toLocaleString("en-US")} Toman`;

function sourceName(adapter: SnappfoodAdapter): string {
  return adapter.name === "mock"
    ? "Snappfood mock backend"
    : "Snappfood web app API (unofficial, experimental)";
}

function backendNote(adapter: SnappfoodAdapter): string {
  return adapter.name === "mock"
    ? "Mock backend: nothing real was ordered."
    : "Real backend (experimental, not live-verified): this used the user's own Snappfood session.";
}

function nowIso(now: () => number): string {
  return new Date(now()).toISOString();
}

/** Never echo a user's full delivery address back to the model. */
export function safeAddressLabel(label: string | undefined): string {
  if (label === undefined || label.trim() === "") return "Delivery address (redacted)";
  if (/[0-9۰-۹]|خیابان|کوچه|پلاک|بلوار|\b(street|st\.|avenue|ave|road)\b/i.test(label)) {
    return "Delivery address (redacted)";
  }
  return label;
}

function restaurantData(restaurant: Restaurant): Record<string, unknown> {
  return {
    vendor_code: restaurant.vendorCode,
    title: restaurant.title,
    ...(restaurant.description !== undefined && { description: restaurant.description }),
    ...(restaurant.rating !== undefined && restaurant.rating !== null
      ? { rating: restaurant.rating }
      : {}),

    ...(restaurant.address !== undefined && { address: restaurant.address }),
    is_open: restaurant.isOpen,
    ...(restaurant.deliveryFeeToman !== undefined && {
      delivery_fee_toman: restaurant.deliveryFeeToman,
    }),
    ...(restaurant.minOrderToman !== undefined && { min_order_toman: restaurant.minOrderToman }),
    ...(restaurant.logoUrl !== undefined && { logo_url: restaurant.logoUrl }),
  };
}

function menuData(menu: Menu): Record<string, unknown> {
  return {
    vendor_code: menu.vendorCode,
    title: menu.title,
    categories: menu.categories.map((category) => ({
      id: category.id,
      title: category.title,
      products: category.products.map((product) => ({
        variation_id: product.variationId,
        ...(product.productId !== undefined && { product_id: product.productId }),
        title: product.title,
        ...(product.description !== undefined && { description: product.description }),
        price_toman: product.priceToman,
        discount_toman: product.discountToman,
        final_price_toman: product.finalPriceToman,
        is_available: product.isAvailable,
        ...(product.imageUrl !== undefined && { image_url: product.imageUrl }),
      })),
    })),
  };
}

function cartData(
  adapter: SnappfoodAdapter,
  token: string,
  draft: CartDraft,
  expiresAt: number,
): Record<string, unknown> {
  return {
    backend: adapter.name,
    source: sourceName(adapter),
    retrieved_at: new Date().toISOString(),
    experimental: adapter.experimental,
    cart_token: token,
    expires_at: new Date(expiresAt).toISOString(),
    vendor_code: draft.vendorCode,
    vendor_title: draft.vendorTitle,
    items: draft.items.map((item) => ({
      variation_id: item.variationId,
      title: item.title,
      count: item.count,
      unit_price_toman: item.unitPriceToman,
      line_total_toman: item.lineTotalToman,
    })),
    subtotal_toman: draft.subtotalToman,
    delivery_fee_toman: draft.deliveryFeeToman,
    packaging_toman: draft.packagingToman,
    total_toman: draft.totalToman,
    delivery_address: safeAddressLabel(draft.addressLabel),
    ...(draft.deliveryNote !== undefined && { delivery_note: draft.deliveryNote }),
    nothing_ordered: true,
  };
}

function orderData(adapter: SnappfoodAdapter, order: Order): Record<string, unknown> {
  return {
    backend: adapter.name,
    source: sourceName(adapter),
    retrieved_at: new Date().toISOString(),
    experimental: adapter.experimental,
    order_id: order.orderId,
    status: order.status,
    vendor_code: order.vendorCode,
    vendor_title: order.vendorTitle,
    total_toman: order.totalToman,
    item_count: order.itemCount,
    placed_at: order.placedAt,
    ...(order.etaMinutes !== undefined && { eta_minutes: order.etaMinutes }),
    ...(order.trackingUrl !== undefined && { tracking_url: order.trackingUrl }),
  };
}

function loginStateText(state: LoginState): string {
  switch (state.state) {
    case "waiting":
      return "Still waiting for the user to sign in in the Snappfood window.";
    case "failed":
      return `Last sign-in attempt failed: ${state.error}. Call snappfood_login to try again.`;
    case "done":
      return "The last sign-in window closed. Check status; if not signed in, call snappfood_login again.";
    case "idle":
      return "Not signed in. Call snappfood_login.";
  }
}

export function createServer(
  adapter: SnappfoodAdapter,
  auth?: AuthDeps,
  options: ServerOptions = {},
): McpServer {
  const now = options.now ?? Date.now;
  const cartTtlMs = options.cartTtlMs ?? CART_TOKEN_TTL_MS;
  const backend = adapter.name;
  const source = sourceName(adapter);
  const cartTokens = new Map<string, CartTokenRecord>();

  const instructions =
    "Order food with Snappfood. Flow: snappfood_search_restaurants -> snappfood_get_menu -> " +
    "snappfood_add_to_cart -> show the user the exact total -> snappfood_place_order only after the user " +
    "explicitly confirms that total and the address. snappfood_place_order requires the cart_token from " +
    "snappfood_add_to_cart and confirm: true. Cart tokens are single-use and expire after 5 minutes. " +
    "Never order food the user did not ask for, and never retry an order automatically on a network error or 5xx: " +
    "it may already have been placed. Prices are in Toman. " +
    (backend === "mock"
      ? "NOTE: this server runs on the MOCK Snappfood backend; nothing real is ordered and no real account is used."
      : "This server uses Snappfood's unofficial web API with the user's own session; the real backend is experimental and not live-verified. " +
        "If a tool says you're not signed in, call snappfood_login: it opens Snappfood's own sign-in page.") +
    (auth === undefined
      ? ""
      : " The user enters the phone number, captcha and OTP only in that window.");

  const server = new McpServer({ name: "diyar-snappfood", version: "0.0.0" }, { instructions });

  const requireLogin = (): void => {
    if (!adapter.isLoggedIn()) {
      throw new Error(
        "Not signed in to Snappfood. Call snappfood_login to open Snappfood's own sign-in page, then try again.",
      );
    }
  };

  // --- auth -------------------------------------------------------------

  server.registerTool(
    "snappfood_login",
    {
      title: "Sign in to Snappfood",
      description:
        "Opens Snappfood's own sign-in page (snappfood.ir/login/phone/) in a browser window. The user enters their " +
        "phone number, Snappfood's captcha, and SMS code there. This server never sees, asks for, or relays those " +
        "values. Waits up to a minute, then returns; if still waiting, tell the user to finish in the window and call " +
        "snappfood_login_status. On the mock backend this only marks a simulated session as signed in and opens nothing. " +
        "Persian example: صفحه ورود اسنپ‌فود را باز می‌کند.",
      annotations: { openWorldHint: true },
    },
    () =>
      guard(async () => {
        if (backend === "mock") {
          await adapter.login?.();
          return ok(
            "Mock backend: signed in. No browser was opened and no real account was used.",
            {
              backend,
              source,
              retrieved_at: nowIso(now),
              experimental: adapter.experimental,
              logged_in: true,
            },
          );
        }
        if (auth === undefined) {
          throw new Error(
            "The real Snappfood backend is not configured. Set SNAPPFOOD_BACKEND=real.",
          );
        }
        cartTokens.clear();
        const state = await auth.login.start(60_000);
        if (state.state === "done") {
          const who = auth.client.whoami();
          return ok("Signed in to Snappfood.", {
            backend,
            source,
            retrieved_at: nowIso(now),
            experimental: adapter.experimental,
            logged_in: who.loggedIn,
            ...(who.phoneMasked !== undefined && { phone_masked: who.phoneMasked }),
          });
        }
        if (state.state === "failed") {
          throw new Error(`Snappfood sign-in failed: ${state.error}`);
        }
        return ok(
          "A Snappfood sign-in window is open. Ask the user to finish signing in there (phone, captcha, SMS code), then call snappfood_login_status.",
          {
            backend,
            source,
            retrieved_at: nowIso(now),
            experimental: adapter.experimental,
            logged_in: false,
            login_state: state.state,
          },
        );
      }),
  );

  server.registerTool(
    "snappfood_login_status",
    {
      title: "Snappfood sign-in status",
      description:
        "Says whether this server has a Snappfood session, or whether a sign-in window is still waiting. " +
        "Persian example: وضعیت ورود به اسنپ‌فود را نشان می‌دهد.",
      annotations: { readOnlyHint: true },
    },
    () =>
      guard(() => {
        if (backend === "mock") {
          const info = adapter.loginInfo?.() ?? { loggedIn: adapter.isLoggedIn() };
          return ok(
            info.loggedIn
              ? "Mock backend: signed in."
              : "Mock backend: not signed in. Call snappfood_login to start a simulated session.",
            {
              backend,
              source,
              retrieved_at: nowIso(now),
              experimental: adapter.experimental,
              logged_in: info.loggedIn,
              ...(info.phoneMasked !== undefined && { phone_masked: info.phoneMasked }),
              login_state: "mock",
            },
          );
        }
        if (auth === undefined) {
          throw new Error(
            "The real Snappfood backend is not configured. Set SNAPPFOOD_BACKEND=real.",
          );
        }
        const who = auth.client.whoami();
        if (who.loggedIn) {
          return ok("Signed in to Snappfood.", {
            backend,
            source,
            retrieved_at: nowIso(now),
            experimental: adapter.experimental,
            logged_in: true,
            ...(who.phoneMasked !== undefined && { phone_masked: who.phoneMasked }),
            ...(who.since !== undefined && { since: who.since }),
          });
        }
        const state = auth.login.getStatus();
        return ok(loginStateText(state), {
          backend,
          source,
          retrieved_at: nowIso(now),
          experimental: adapter.experimental,
          logged_in: false,
          login_state: state.state,
        });
      }),
  );

  server.registerTool(
    "snappfood_logout",
    {
      title: "Sign out of Snappfood",
      description:
        "Deletes the saved Snappfood session on this computer and, on the real backend, the browser profile too. " +
        "It also discards pending cart tokens. It does not cancel an order that was already placed. " +
        "Persian example: نشست ذخیره‌شده اسنپ‌فود را پاک می‌کند.",
      annotations: { destructiveHint: true },
    },
    () =>
      guard(async () => {
        cartTokens.clear();
        if (backend === "mock") {
          await adapter.logout?.();
          return ok("Mock backend: signed out.", {
            backend,
            source,
            retrieved_at: nowIso(now),
            experimental: adapter.experimental,
            logged_in: false,
          });
        }
        if (auth === undefined) {
          throw new Error(
            "The real Snappfood backend is not configured. Set SNAPPFOOD_BACKEND=real.",
          );
        }
        auth.client.logout();
        auth.login.clearProfile();
        return ok(
          "Signed out. The saved Snappfood session and browser profile were deleted from this computer.",
          {
            backend,
            source,
            retrieved_at: nowIso(now),
            experimental: adapter.experimental,
            logged_in: false,
          },
        );
      }),
  );

  // --- discovery --------------------------------------------------------

  server.registerTool(
    "snappfood_search_restaurants",
    {
      title: "Search Snappfood restaurants",
      description:
        "Searches Snappfood restaurants by name or food type. Returns vendor_code, name, rating, open state and " +
        "delivery fee. Does not add anything to a cart. On the real backend the public search endpoint requires an " +
        "approximate location; lat/lng default to central Tehran. Persian example: رستوران‌های «پیتزا» را جست‌وجو می‌کند.",
      inputSchema: {
        query: z
          .string()
          .min(1)
          .describe('Restaurant or food name, for example "پیتزا" or "kabab".'),
        lat: z
          .number()
          .min(-90)
          .max(90)
          .default(DEFAULT_LAT)
          .describe("Latitude for the search area."),
        lng: z
          .number()
          .min(-180)
          .max(180)
          .default(DEFAULT_LNG)
          .describe("Longitude for the search area."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .default(10)
          .describe("How many results to return (1-20)."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    ({ query, lat, lng, limit }) =>
      guard(async () => {
        requireLogin();
        const restaurants = await adapter.searchRestaurants({ query, lat, lng, limit });
        if (restaurants.length === 0) {
          return ok(
            `No Snappfood restaurants matched "${query}". Try a shorter or different search.`,
            {
              backend,
              source,
              retrieved_at: nowIso(now),
              experimental: adapter.experimental,
              query,
              count: 0,
              restaurants: [],
            },
          );
        }
        const lines = restaurants.map(
          (restaurant, index) =>
            `${index + 1}. ${restaurant.title} (vendor_code ${restaurant.vendorCode})` +
            (restaurant.rating !== undefined && restaurant.rating !== null
              ? `, rating ${restaurant.rating}/10`
              : "") +
            (restaurant.isOpen ? "" : ", CLOSED") +
            (restaurant.deliveryFeeToman !== undefined
              ? `, delivery ${toman(restaurant.deliveryFeeToman)}`
              : ""),
        );
        return ok(`Snappfood results for "${query}":\n${lines.join("\n")}`, {
          backend,
          source,
          retrieved_at: nowIso(now),
          experimental: adapter.experimental,
          query,
          count: restaurants.length,
          restaurants: restaurants.map(restaurantData),
        });
      }),
  );

  server.registerTool(
    "snappfood_get_menu",
    {
      title: "Get a Snappfood menu",
      description:
        "Returns a restaurant's menu with categories and selectable variations. Use variation_id with " +
        "snappfood_add_to_cart. Does not add anything to a cart. Persian example: منوی رستوران انتخاب‌شده را نشان می‌دهد.",
      inputSchema: {
        vendor_code: z
          .string()
          .min(1)
          .describe("The vendor_code from snappfood_search_restaurants."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    ({ vendor_code }) =>
      guard(async () => {
        requireLogin();
        const menu = await adapter.getMenu(vendor_code);
        const lines = menu.categories.map(
          (category) =>
            `- ${category.title}: ${category.products
              .map(
                (product) =>
                  `${product.title} ${toman(product.finalPriceToman)} [${product.variationId}]` +
                  (product.isAvailable ? "" : " (unavailable)"),
              )
              .join("; ")}`,
        );
        return ok(
          `Menu for ${menu.title} (vendor_code ${menu.vendorCode}):\n${lines.join("\n")}\n\nNothing was added. Use variation_id with snappfood_add_to_cart.`,
          {
            backend,
            source,
            retrieved_at: nowIso(now),
            experimental: adapter.experimental,
            ...menuData(menu),
          },
        );
      }),
  );

  // --- cart -------------------------------------------------------------

  server.registerTool(
    "snappfood_add_to_cart",
    {
      title: "Add items to a Snappfood cart",
      description:
        "Builds a cart from menu variation ids and returns a short-lived cart_token plus the exact total. This " +
        "changes the cart but does NOT place an order. Show the user every item, the delivery fee and the total, then " +
        "call snappfood_place_order only if they confirm. The token is single-use and expires after 5 minutes. " +
        "Persian example: اقلام انتخاب‌شده را به سبد خرید اضافه می‌کند و مبلغ کل را نشان می‌دهد.",
      inputSchema: {
        vendor_code: z
          .string()
          .min(1)
          .describe("The vendor_code from snappfood_search_restaurants."),
        items: z
          .array(
            z.object({
              variation_id: z.string().min(1).describe("The variation_id from snappfood_get_menu."),
              count: z
                .number()
                .int()
                .min(1)
                .max(20)
                .default(1)
                .describe("How many of this item (1-20)."),
              topping_ids: z
                .array(z.string())
                .optional()
                .describe("Optional topping ids. The mock backend ignores them."),
            }),
          )
          .min(1)
          .describe("At least one menu item."),
        address_id: z
          .string()
          .min(1)
          .optional()
          .describe(
            "Optional saved-address id on the user's account. Required by the real Snappfood order API in practice; the mock accepts anything.",
          ),
        note: z
          .string()
          .max(DELIVERY_NOTE_MAX)
          .optional()
          .describe("Optional delivery note for the restaurant."),
      },
      annotations: { destructiveHint: true, openWorldHint: true },
    },
    ({ vendor_code, items, address_id, note }) =>
      guard(async () => {
        requireLogin();
        const draft = await adapter.createCart({
          vendorCode: vendor_code,
          items: items.map((item) => ({
            variation_id: item.variation_id,
            count: item.count,
            ...(item.topping_ids !== undefined && { topping_ids: item.topping_ids }),
          })),
          ...(address_id !== undefined && { addressId: address_id }),
          ...(note !== undefined && { deliveryNote: note }),
        });
        const token = `ct_${randomUUID()}`;
        const expiresAt = now() + cartTtlMs;
        cartTokens.set(token, { draft, expiresAt });
        const lineText = draft.items
          .map((item) => `${item.count} × ${item.title} = ${toman(item.lineTotalToman)}`)
          .join("\n");
        return ok(
          `Cart ready for ${draft.vendorTitle}:\n${lineText}\n` +
            `Subtotal ${toman(draft.subtotalToman)}, delivery ${toman(draft.deliveryFeeToman)}, ` +
            `total ${toman(draft.totalToman)}. Nothing has been ordered yet. ` +
            `If the user confirms this exact total and the address, call snappfood_place_order with cart_token ${token} and confirm: true. ` +
            `The token is single-use and expires at ${new Date(expiresAt).toISOString()}. ${backendNote(adapter)}`,
          cartData(adapter, token, draft, expiresAt),
        );
      }),
  );

  // --- order ------------------------------------------------------------

  server.registerTool(
    "snappfood_place_order",
    {
      title: "Place a Snappfood order",
      description:
        "Places the order behind a cart_token from snappfood_add_to_cart. This spends the user's money, so call it " +
        "only after the user explicitly confirms the exact total and delivery address shown by snappfood_add_to_cart. " +
        "confirm must be true. The cart token is single-use and expires after 5 minutes. No automatic retry on a " +
        "network error, timeout, 429 or 5xx: the order may already have been placed, so check the Snappfood app first. " +
        "Persian example: سفارش را با کد سبد و تأیید صریح ثبت می‌کند.",
      inputSchema: {
        cart_token: z.string().min(1).describe("The cart_token returned by snappfood_add_to_cart."),
        confirm: z
          .literal(true)
          .describe(
            "Must be true. Set it only after the user explicitly confirms the exact total and address.",
          ),
      },
      annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    ({ cart_token }) =>
      guard(async () => {
        requireLogin();
        const record = cartTokens.get(cart_token);
        if (record === undefined) {
          throw new Error(
            `Cart token ${cart_token} is unknown or already used. Call snappfood_add_to_cart again and ask the user to confirm the new total. Nothing was ordered.`,
          );
        }
        if (record.expiresAt <= now()) {
          cartTokens.delete(cart_token);
          throw new Error(
            `Cart token ${cart_token} expired at ${new Date(record.expiresAt).toISOString()}. Call snappfood_add_to_cart again and ask the user to confirm the new total. Nothing was ordered.`,
          );
        }

        // Single-use and consumed before the network call, so a retry cannot order twice.
        cartTokens.delete(cart_token);
        const order = await adapter.placeOrder(record.draft);
        return ok(
          `Order placed with ${order.vendorTitle}: ${order.itemCount} item(s), total ${toman(order.totalToman)}. ` +
            `Order id ${order.orderId} (${order.status}).` +
            (order.etaMinutes !== undefined ? ` Estimated ${order.etaMinutes} minutes.` : "") +
            (order.trackingUrl !== undefined ? ` Track it at ${order.trackingUrl}.` : "") +
            ` ${backendNote(adapter)}`,
          orderData(adapter, order),
        );
      }),
  );

  return server;
}
