import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RealSnappfoodAdapter } from "../src/adapters/real.js";
import { SnappfoodClient } from "../src/snappfood/client.js";
import type { CartDraft } from "../src/types.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function setup(): { adapter: RealSnappfoodAdapter; client: SnappfoodClient } {
  const file = join(mkdtempSync(join(tmpdir(), "diyar-snappfood-real-")), "auth.json");
  const client = new SnappfoodClient({ authFile: file });
  client.adoptSession({ accessToken: "test-access-token" });
  return { adapter: new RealSnappfoodAdapter(client), client };
}

function searchFixture(): unknown {
  return {
    data: {
      result: [
        {
          vendorCode: "vp1",
          title: "Test Pizza",
          description: "pizza, drinks",
          normalized_rating: 8.5,
          is_open: true,
          delivery_fee: 45_000,
          min_order: 100_000,
          address: "Public restaurant address",
          featured: "https://cdn.snappfood.ir/logo.png",
        },
        { code: "vp2", title: "Closed Place", is_open: false },
      ],
    },
  };
}

function menuFixture(): unknown {
  return {
    data: {
      menuCategories: [
        {
          id: 10,
          title: "Pizza",
          products: [
            {
              id: 100,
              title: "Margherita",
              description: "cheese",
              images: [{ src: "https://cdn.snappfood.ir/pizza.jpg" }],
              variations: [
                {
                  id: 111,
                  title: "",
                  active: true,
                  price: 200_000,
                  discount: { amount: 20_000, ratio: 10 },
                  stock: 5,
                },
                {
                  id: 112,
                  title: "Large",
                  active: true,
                  price: 300_000,
                  discount: null,
                  stock: 0,
                },
              ],
            },
          ],
        },
      ],
    },
  };
}

function detailsFixture(): unknown {
  return { data: { title: "Test Pizza", isOpen: true } };
}

function cartDraft(): CartDraft {
  return {
    vendorCode: "vp1",
    vendorTitle: "Test Pizza",
    items: [
      {
        variationId: "111",
        title: "Margherita",
        count: 2,
        unitPriceToman: 180_000,
        lineTotalToman: 360_000,
      },
    ],
    subtotalToman: 360_000,
    deliveryFeeToman: 0,
    packagingToman: 0,
    totalToman: 360_000,
    addressLabel: "Saved address (redacted)",
    addressId: "addr-1",
    backendRef: { basketId: "basket-1" },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("experimental real Snappfood adapter", () => {
  it("is explicitly marked experimental", () => {
    const { adapter } = setup();
    expect(adapter.name).toBe("real");
    expect(adapter.experimental).toBe(true);
  });

  it("parses public search results", async () => {
    const { adapter } = setup();
    const mock = vi.fn().mockResolvedValueOnce(jsonResponse(searchFixture()));
    vi.stubGlobal("fetch", mock);

    const results = await adapter.searchRestaurants({
      query: "pizza",
      lat: 35.774,
      lng: 51.418,
      limit: 10,
    });

    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({
      vendorCode: "vp1",
      title: "Test Pizza",
      rating: 8.5,
      isOpen: true,
      deliveryFeeToman: 45_000,
      minOrderToman: 100_000,
    });
    expect(results[1]?.isOpen).toBe(false);
    const url = String(mock.mock.calls[0]?.[0]);
    expect(url).toContain("/search/api/v4/restaurant/search");
    expect(url).toContain("term=pizza");
    expect(url).toContain("lat=35.774");
  });

  it("flattens menu variations and marks unavailable items", async () => {
    const { adapter } = setup();
    const mock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(menuFixture()))
      .mockResolvedValueOnce(jsonResponse(detailsFixture()));
    vi.stubGlobal("fetch", mock);

    const menu = await adapter.getMenu("vp1");

    expect(menu.title).toBe("Test Pizza");
    expect(menu.categories).toHaveLength(1);
    const products = menu.categories[0]?.products ?? [];
    expect(products).toHaveLength(2);
    expect(products[0]).toMatchObject({
      variationId: "111",
      productId: "100",
      title: "Margherita",
      priceToman: 200_000,
      discountToman: 20_000,
      finalPriceToman: 180_000,
      isAvailable: true,
      imageUrl: "https://cdn.snappfood.ir/pizza.jpg",
    });
    expect(products[1]).toMatchObject({
      variationId: "112",
      title: "Margherita — Large",
      finalPriceToman: 300_000,
      isAvailable: false,
    });
    expect(String(mock.mock.calls[0]?.[0])).toContain("/menu-read-model/vp1");
    expect(String(mock.mock.calls[1]?.[0])).toContain("/menu-read-model/vendor-details/vp1");
  });

  it("creates a basket action and binds the basket id into the cart draft", async () => {
    const { adapter } = setup();
    const mock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(menuFixture()))
      .mockResolvedValueOnce(jsonResponse(detailsFixture()))
      .mockResolvedValueOnce(
        jsonResponse({ status: true, data: { basket: { id: "basket-1", addressId: "addr-1" } } }),
      );
    vi.stubGlobal("fetch", mock);

    const draft = await adapter.createCart({
      vendorCode: "vp1",
      items: [{ variation_id: "111", count: 2 }],
      addressId: "addr-1",
    });

    expect(draft.subtotalToman).toBe(360_000);
    expect(draft.totalToman).toBe(360_000);
    expect(draft.vendorTitle).toBe("Test Pizza");
    expect(draft.addressLabel).toBe("Saved address (redacted)");
    expect(draft.backendRef).toMatchObject({ basketId: "basket-1", experimental: true });

    const basketCall = mock.mock.calls[2];
    expect(String(basketCall?.[0])).toContain("/mobile/v2/basket/");
    const body = JSON.parse(String((basketCall?.[1] as RequestInit | undefined)?.body)) as {
      actions: Array<Record<string, unknown>>;
    };
    expect(body.actions).toEqual(
      expect.arrayContaining([
        { action: "setVendor", vendorCode: "vp1" },
        { action: "setExpeditionType", expeditionType: "0" },
        {
          action: "setProducts",
          products: [{ id: "111", count: 2, toppings: [] }],
        },
        { action: "setAddress", addressId: "addr-1" },
      ]),
    );
  });

  it("does not retry cart creation on 5xx", async () => {
    const { adapter } = setup();
    const mock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(menuFixture()))
      .mockResolvedValueOnce(jsonResponse(detailsFixture()))
      .mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
    vi.stubGlobal("fetch", mock);

    await expect(
      adapter.createCart({
        vendorCode: "vp1",
        items: [{ variation_id: "111", count: 1 }],
      }),
    ).rejects.toThrow(/Do NOT retry automatically/);
    expect(mock).toHaveBeenCalledTimes(3);
  });

  it("places an order once and parses its order code and total", async () => {
    const { adapter } = setup();
    const mock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ data: { orderCode: "98765", totalCost: 360_000 } }));
    vi.stubGlobal("fetch", mock);

    const order = await adapter.placeOrder(cartDraft());

    expect(order.orderId).toBe("98765");
    expect(order.status).toBe("placed");
    expect(order.totalToman).toBe(360_000);
    expect(order.itemCount).toBe(2);
    expect(order.trackingUrl).toBe("https://snappfood.ir/order/follow/98765");

    const init = mock.mock.calls[0]?.[1] as RequestInit | undefined;
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      vendorCode: "vp1",
      reserverIdentity: "basket-1",
      addressId: "addr-1",
      total: 360_000,
      paymentType: "CASH",
      local: "PWA",
    });
    expect(JSON.parse(String(body.products))).toEqual([{ id: "111", count: 2, toppings: [] }]);
    expect((init?.headers as Record<string, string>)["Payment-Provider"]).toBe("CASH");
  });

  it("does not retry an order on 5xx", async () => {
    const { adapter } = setup();
    const mock = vi.fn().mockResolvedValueOnce(jsonResponse({ message: "boom" }, 500));
    vi.stubGlobal("fetch", mock);

    await expect(adapter.placeOrder(cartDraft())).rejects.toThrow(
      /Do NOT retry automatically.*check the Snappfood app first/,
    );
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("reports a possibly-created order when no order code comes back", async () => {
    const { adapter } = setup();
    const mock = vi.fn().mockResolvedValueOnce(jsonResponse({ status: true, data: {} }));
    vi.stubGlobal("fetch", mock);

    await expect(adapter.placeOrder(cartDraft())).rejects.toThrow(
      /may have been created.*Do NOT retry automatically/,
    );
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("needs a basket id before it will place an order", async () => {
    const { adapter } = setup();
    const mock = vi.fn();
    vi.stubGlobal("fetch", mock);

    const draft = { ...cartDraft(), backendRef: {} };
    await expect(adapter.placeOrder(draft)).rejects.toThrow(/no Snappfood basket id/);
    expect(mock).not.toHaveBeenCalled();
  });

  it("requires a signed-in session", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "diyar-snappfood-real-")), "auth.json");
    const client = new SnappfoodClient({ authFile: file });
    const adapter = new RealSnappfoodAdapter(client);

    await expect(
      adapter.searchRestaurants({ query: "pizza", lat: 35.7, lng: 51.4, limit: 5 }),
    ).rejects.toThrow(/Not signed in/);
  });
});
