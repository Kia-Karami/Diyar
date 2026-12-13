import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { MockSnappfoodAdapter } from "../src/adapters/mock.js";
import { createServer } from "../src/server.js";

interface CallResult {
  text: string;
  isError: boolean;
}

interface ConnectOptions {
  now?: () => number;
  cartTtlMs?: number;
  adapter?: MockSnappfoodAdapter;
}

async function connect(options: ConnectOptions = {}) {
  const adapter =
    options.adapter ??
    new MockSnappfoodAdapter({
      random: () => 0.5,
      ...(options.now !== undefined && { now: options.now }),
    });
  const server = createServer(adapter, undefined, {
    ...(options.now !== undefined && { now: options.now }),
    ...(options.cartTtlMs !== undefined && { cartTtlMs: options.cartTtlMs }),
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "diyar-snappfood-test", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  const call = async (name: string, args: Record<string, unknown> = {}): Promise<CallResult> => {
    try {
      const result = (await client.callTool({ name, arguments: args })) as {
        content: Array<{ type: string; text?: string }>;
        isError?: boolean;
      };
      const text = result.content.map((block) => block.text ?? "").join("");
      return { text, isError: result.isError === true };
    } catch (error) {
      return { text: error instanceof Error ? error.message : String(error), isError: true };
    }
  };

  const payload = (result: CallResult): Record<string, unknown> => {
    const start = result.text.lastIndexOf("\n\n");
    return JSON.parse(start === -1 ? "{}" : result.text.slice(start + 2)) as Record<
      string,
      unknown
    >;
  };

  return { client, call, payload, adapter };
}

const searchArgs = { query: "پیتزا", lat: 35.774, lng: 51.418 };

describe("diyar-snappfood server (mock backend)", () => {
  it("lists all seven Snappfood tools", async () => {
    const { client } = await connect();
    const names = (await client.listTools()).tools.map((tool) => tool.name).sort();
    expect(names).toEqual([
      "snappfood_add_to_cart",
      "snappfood_get_menu",
      "snappfood_login",
      "snappfood_login_status",
      "snappfood_logout",
      "snappfood_place_order",
      "snappfood_search_restaurants",
    ]);
  });

  it("handles login status, logout and login on the mock backend", async () => {
    const { call, payload } = await connect();

    const initial = await call("snappfood_login_status");
    expect(initial.isError).toBe(false);
    expect(initial.text).toMatch(/signed in/);
    expect(payload(initial).logged_in).toBe(true);
    expect(payload(initial).login_state).toBe("mock");

    const loggedOut = await call("snappfood_logout");
    expect(loggedOut.isError).toBe(false);
    expect(payload(loggedOut).logged_in).toBe(false);

    const blocked = await call("snappfood_search_restaurants", searchArgs);
    expect(blocked.isError).toBe(true);
    expect(blocked.text).toMatch(/Not signed in.*snappfood_login/);

    const loggedIn = await call("snappfood_login");
    expect(loggedIn.isError).toBe(false);
    expect(payload(loggedIn).logged_in).toBe(true);
    expect(loggedIn.text).toMatch(/Mock backend/);
  });

  it("searches, reads a menu, carts and orders with explicit confirmation", async () => {
    const { call, payload } = await connect();

    const search = await call("snappfood_search_restaurants", { ...searchArgs, query: "پیتزا" });
    expect(search.isError).toBe(false);
    expect(search.text).toContain("mock-pizza");
    const restaurants = payload(search).restaurants as Array<{ vendor_code: string }>;
    expect(restaurants[0]?.vendor_code).toBe("mock-pizza");

    const menu = await call("snappfood_get_menu", { vendor_code: "mock-pizza" });
    expect(menu.isError).toBe(false);
    expect(menu.text).toContain("margherita");
    const categories = payload(menu).categories as Array<{
      products: Array<{ variation_id: string; final_price_toman: number }>;
    }>;
    const margherita = categories
      .flatMap((category) => category.products)
      .find((product) => product.variation_id === "margherita");
    expect(margherita?.final_price_toman).toBe(170_000);

    const cart = await call("snappfood_add_to_cart", {
      vendor_code: "mock-pizza",
      items: [
        { variation_id: "margherita", count: 2 },
        { variation_id: "coke", count: 1 },
      ],
    });
    expect(cart.isError).toBe(false);
    expect(cart.text).toMatch(/Nothing has been ordered yet/);
    expect(cart.text).toMatch(/total 380,000 Toman/);
    const cartPayload = payload(cart);
    const cartToken = String(cartPayload.cart_token);
    expect(cartToken).toMatch(/^ct_/);
    expect(cartPayload.total_toman).toBe(380_000);
    expect(cartPayload.nothing_ordered).toBe(true);
    expect(cartPayload.delivery_address).toBe("Mock saved address (آدرس ساختگی)");

    const unconfirmed = await call("snappfood_place_order", {
      cart_token: cartToken,
      confirm: false,
    });
    expect(unconfirmed.isError).toBe(true);

    const unknown = await call("snappfood_place_order", {
      cart_token: "ct_missing",
      confirm: true,
    });
    expect(unknown.isError).toBe(true);
    expect(unknown.text).toMatch(/unknown or already used/);

    const placed = await call("snappfood_place_order", {
      cart_token: cartToken,
      confirm: true,
    });
    expect(placed.isError).toBe(false);
    expect(placed.text).toMatch(/Order placed/);
    expect(placed.text).toMatch(/total 380,000 Toman/);
    expect(placed.text).toMatch(/Mock backend: nothing real was ordered/);
    const order = payload(placed);
    expect(order.order_id).toMatch(/^ord_mock_/);
    expect(order.total_toman).toBe(380_000);

    const reused = await call("snappfood_place_order", {
      cart_token: cartToken,
      confirm: true,
    });
    expect(reused.isError).toBe(true);
    expect(reused.text).toMatch(/unknown or already used/);
  });

  it("rejects an expired cart token", async () => {
    let now = 1_700_000_000_000;
    const { call, payload } = await connect({ now: () => now });

    const cart = await call("snappfood_add_to_cart", {
      vendor_code: "mock-kabab",
      items: [{ variation_id: "koobideh", count: 1 }],
    });
    const token = String(payload(cart).cart_token);

    now += 301_000;
    const expired = await call("snappfood_place_order", { cart_token: token, confirm: true });
    expect(expired.isError).toBe(true);
    expect(expired.text).toMatch(/expired/);
    expect(expired.text).toMatch(/Nothing was ordered/);
  });

  it("discards pending cart tokens on logout", async () => {
    const { call, payload } = await connect();
    const cart = await call("snappfood_add_to_cart", {
      vendor_code: "mock-pizza",
      items: [{ variation_id: "fries", count: 1 }],
    });
    const token = String(payload(cart).cart_token);

    await call("snappfood_logout");
    await call("snappfood_login");
    const placed = await call("snappfood_place_order", { cart_token: token, confirm: true });
    expect(placed.isError).toBe(true);
    expect(placed.text).toMatch(/unknown or already used/);
  });

  it("returns an actionable error for an unknown restaurant or item", async () => {
    const { call } = await connect();
    const badVendor = await call("snappfood_get_menu", { vendor_code: "nope" });
    expect(badVendor.isError).toBe(true);
    expect(badVendor.text).toMatch(/snappfood_search_restaurants/);

    const badItem = await call("snappfood_add_to_cart", {
      vendor_code: "mock-pizza",
      items: [{ variation_id: "nope", count: 1 }],
    });
    expect(badItem.isError).toBe(true);
    expect(badItem.text).toMatch(/Unknown item.*margherita/);
  });
});
