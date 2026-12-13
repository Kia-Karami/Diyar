import { describe, expect, it } from "vitest";
import { MockSnappfoodAdapter } from "../src/adapters/mock.js";

function setup(options: { loggedIn?: boolean } = {}) {
  let now = 1_700_000_000_000;
  const adapter = new MockSnappfoodAdapter({
    now: () => now,
    random: () => 0.5,
    ...(options.loggedIn !== undefined && { loggedIn: options.loggedIn }),
  });
  return { adapter, advance: (seconds: number) => (now += seconds * 1000) };
}

const search = { query: "", lat: 35.774, lng: 51.418, limit: 10 };

describe("mock Snappfood adapter", () => {
  it("searches restaurants and filters by name or food", async () => {
    const { adapter } = setup();
    const all = await adapter.searchRestaurants(search);
    expect(all.length).toBe(4);

    const pizza = await adapter.searchRestaurants({ ...search, query: "پیتزا" });
    expect(pizza).toHaveLength(1);
    expect(pizza[0]?.vendorCode).toBe("mock-pizza");
    expect(pizza[0]?.isOpen).toBe(true);

    const closed = await adapter.searchRestaurants({ ...search, query: "سالاد" });
    expect(closed[0]?.isOpen).toBe(false);
    expect(await adapter.searchRestaurants({ ...search, query: "does-not-exist" })).toEqual([]);
  });

  it("returns a menu with selectable variations and prices", async () => {
    const { adapter } = setup();
    const menu = await adapter.getMenu("mock-pizza");
    expect(menu.title).toContain("پیتزا");
    expect(menu.categories.length).toBeGreaterThan(0);
    const margherita = menu.categories
      .flatMap((category) => category.products)
      .find((product) => product.variationId === "margherita");
    expect(margherita).toMatchObject({
      priceToman: 185_000,
      discountToman: 15_000,
      finalPriceToman: 170_000,
      isAvailable: true,
    });
  });

  it("builds a cart with item lines and a total", async () => {
    const { adapter } = setup();
    const draft = await adapter.createCart({
      vendorCode: "mock-pizza",
      items: [
        { variation_id: "margherita", count: 2 },
        { variation_id: "coke", count: 1 },
      ],
    });

    expect(draft.vendorTitle).toContain("پیتزا");
    expect(draft.items).toHaveLength(2);
    expect(draft.subtotalToman).toBe(170_000 * 2 + 25_000);
    expect(draft.deliveryFeeToman).toBe(15_000);
    expect(draft.totalToman).toBe(170_000 * 2 + 25_000 + 15_000);
    expect(draft.addressLabel).not.toContain("خیابان");
  });

  it("places a mock order end to end and records it", async () => {
    const { adapter } = setup();
    const draft = await adapter.createCart({
      vendorCode: "mock-burger",
      items: [{ variation_id: "cheese", count: 1 }],
    });
    const order = await adapter.placeOrder(draft);

    expect(order.orderId).toMatch(/^ord_mock_/);
    expect(order.status).toBe("confirmed");
    expect(order.totalToman).toBe(draft.totalToman);
    expect(order.itemCount).toBe(1);
    expect(order.etaMinutes).toBeGreaterThanOrEqual(35);
    expect(adapter.listOrders()).toHaveLength(1);
  });

  it("rejects unknown items, empty carts and closed restaurants", async () => {
    const { adapter } = setup();
    await expect(
      adapter.createCart({ vendorCode: "mock-pizza", items: [{ variation_id: "nope" }] }),
    ).rejects.toThrow(/Unknown item/);
    await expect(adapter.createCart({ vendorCode: "mock-pizza", items: [] })).rejects.toThrow(
      /empty/,
    );
    await expect(
      adapter.createCart({ vendorCode: "mock-salad", items: [{ variation_id: "caesar" }] }),
    ).rejects.toThrow(/closed/);
  });

  it("requires a mock sign-in, and login/logout toggles it", async () => {
    const { adapter } = setup();
    expect(adapter.isLoggedIn()).toBe(true);

    await adapter.logout();
    expect(adapter.isLoggedIn()).toBe(false);
    await expect(adapter.searchRestaurants(search)).rejects.toThrow(/Not signed in/);
    await expect(
      adapter.createCart({ vendorCode: "mock-pizza", items: [{ variation_id: "coke" }] }),
    ).rejects.toThrow(/Not signed in/);

    await adapter.login();
    expect(adapter.isLoggedIn()).toBe(true);
    await expect(adapter.searchRestaurants(search)).resolves.toHaveLength(4);
  });
});
