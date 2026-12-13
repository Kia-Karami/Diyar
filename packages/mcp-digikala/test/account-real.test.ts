import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "../src/client.js";
import { createAccountRuntime } from "../src/account/runtime.js";
import { RealAccountAdapter } from "../src/account/real.js";
import { SessionStore } from "../src/account/session.js";

const PRODUCT_URL = "https://api.digikala.com/product/v1/products/17986495/";
const CART_URL = "https://api.digikala.com/v1/cart/";
const MINI_CART_URL = "https://api.digikala.com/checkout/v1/carts/mini";
const CART_ITEMS_URL = "https://api.digikala.com/checkout/v1/carts/items";
const PROFILE_URL = "https://api.digikala.com/account/v1/user/profile/info/";
const REFRESH_URL = "https://api.digikala.com/v1/user/token/";

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function errorResponse(status: number): Response {
  return jsonResponse({ status }, status);
}

function cartBody() {
  return {
    status: 200,
    data: {
      cart: {
        id: 1,
        items_count: 2,
        total_quantity: 3,
        payable_price: 6_000_000,
        rrp_price_total: 7_000_000,
        items_discount: 1_000_000,
        total_discount: 1_000_000,
      },
      cart_items: [
        {
          cartItemId: "cart-1",
          cartItemQuantity: 2,
          cartItemProduct: {
            productId: 17986495,
            productTitle: "iPhone 16 sample",
            productImage: { imageSrc: "https://static.digikala.com/ip.jpg" },
            productUrl: "/product/dkp-17986495/sample/",
          },
          cartItemVariant: {
            variantId: 92760943,
            variantPrice: { priceSellingPrice: 2_500_000 },
          },
        },
        {
          cartItemId: "cart-2",
          cartItemQuantity: 1,
          cartItemProduct: { productId: 1002, productTitle: "Sample two" },
          cartItemVariant: {
            variantId: 1002,
            variantPrice: { priceSellingPrice: 1_000_000 },
          },
        },
      ],
      packages: [],
    },
  };
}

function productBody() {
  return {
    status: 200,
    data: {
      product: {
        id: 17986495,
        title_fa: "iPhone 16 sample",
        status: "marketable",
        default_variant: {
          id: 92760943,
          status: "marketable",
          price: { selling_price: 2_500_000, rrp_price: 2_500_000 },
        },
      },
    },
  };
}

function saveSession(home: string): SessionStore {
  const store = new SessionStore(home);
  store.save({
    version: 1,
    backend: "real",
    cookies: [
      {
        name: "access_token",
        value: "secret-token",
        domain: ".digikala.com",
        path: "/",
        expires: null,
        http_only: true,
        secure: true,
        same_site: "Lax",
      },
    ],
    local_storage: {},
    account: null,
    obtained_at: new Date().toISOString(),
  });
  return store;
}

let home: string;
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  clearCache();
  home = mkdtempSync(join(tmpdir(), "diyar-dk-real-"));
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  rmSync(home, { recursive: true, force: true });
  vi.unstubAllGlobals();
  clearCache();
});

function adapter(): RealAccountAdapter {
  return new RealAccountAdapter({ store: new SessionStore(home) });
}

describe("real account backend: session", () => {
  it("reports not logged in without calling the network when no session is stored", async () => {
    const status = await adapter().status();
    expect(status.backend).toBe("real");
    expect(status.logged_in).toBe(false);
    expect(status.account).toBeNull();
    expect(status.notice).toMatch(/digikala_login/);
    expect(fetchMock).not.toHaveBeenCalled();

    await expect(adapter().viewCart()).rejects.toMatchObject({ code: "not_logged_in" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("treats an empty profile response as not signed in", async () => {
    saveSession(home);
    fetchMock.mockResolvedValueOnce(jsonResponse({}));

    const status = await adapter().status();
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(PROFILE_URL);
    expect(status.logged_in).toBe(false);
    expect(status.verified).toBe(true);
    expect(status.notice).toMatch(/digikala_login/);
  });

  it("reports a masked account for a signed-in profile", async () => {
    saveSession(home);
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: {
          id: 12,
          first_name: "Ali",
          last_name: "Rezaei",
          phone_number: "09123456789",
          email: "ali@example.com",
        },
      }),
    );

    const status = await adapter().status();
    expect(status.logged_in).toBe(true);
    expect(status.account?.display_name).toBe("A***");
    expect(status.account?.phone_masked).toBe("0912****89");
    expect(status.account?.email_masked).toBe("a***@example.com");
    expect(JSON.stringify(status)).not.toContain("09123456789");
    expect(JSON.stringify(status)).not.toContain("Rezaei");
  });

  it("refreshes once on 401, persists the new cookie, and retries", async () => {
    saveSession(home);
    let profileCalls = 0;

    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url === PROFILE_URL) {
        profileCalls += 1;
        return Promise.resolve(
          profileCalls === 1
            ? errorResponse(401)
            : jsonResponse({ data: { id: 1, first_name: "Ali", phone_number: "09123456789" } }),
        );
      }
      if (url === REFRESH_URL) {
        return Promise.resolve(
          jsonResponse({}, 200, {
            "set-cookie": "access_token=refreshed; Path=/; Domain=.digikala.com; HttpOnly; Secure",
          }),
        );
      }
      throw new Error(`unexpected URL ${url}`);
    });

    const status = await adapter().status();
    expect(status.logged_in).toBe(true);
    expect(profileCalls).toBe(2);
    expect(fetchMock.mock.calls.filter(([url]) => String(url) === REFRESH_URL)).toHaveLength(1);
    expect(
      new SessionStore(home).load()?.cookies.find((cookie) => cookie.name === "access_token")
        ?.value,
    ).toBe("refreshed");
  });

  it("treats a failed refresh as a signed-out session", async () => {
    saveSession(home);
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url === PROFILE_URL) return Promise.resolve(errorResponse(401));
      if (url === REFRESH_URL) return Promise.resolve(errorResponse(401));
      throw new Error(`unexpected URL ${url}`);
    });

    const status = await adapter().status();
    expect(status.logged_in).toBe(false);
    expect(status.notice).toMatch(/no longer valid|digikala_login/i);
  });
});

describe("real account backend: cart view", () => {
  it("maps items and totals, converting Rial to Toman", async () => {
    saveSession(home);
    fetchMock.mockResolvedValueOnce(jsonResponse(cartBody()));

    const cart = await adapter().viewCart();
    expect(cart.backend).toBe("real");
    expect(cart.experimental).toBe(true);
    expect(cart.notice).toMatch(/experimental/i);
    expect(cart.currency).toBe("Toman");
    expect(cart.source).toBe(CART_URL);

    expect(cart.items).toHaveLength(2);
    const first = cart.items[0];
    expect(first?.cart_item_id).toBe("cart-1");
    expect(first?.product_id).toBe(17986495);
    expect(first?.variant_id).toBe(92760943);
    expect(first?.title).toBe("iPhone 16 sample");
    expect(first?.quantity).toBe(2);
    expect(first?.unit_price_toman).toBe(250_000);
    expect(first?.unit_price_formatted).toBe("۲۵۰٬۰۰۰ تومان");
    expect(first?.total_toman).toBe(500_000);
    expect(first?.url).toBe("https://www.digikala.com/product/dkp-17986495/sample/");
    expect(first?.image_url).toBe("https://static.digikala.com/ip.jpg");

    expect(cart.items_count).toBe(2);
    expect(cart.total_quantity).toBe(3);
    expect(cart.payable_toman).toBe(600_000);
    expect(cart.payable_formatted).toBe("۶۰۰٬۰۰۰ تومان");
    expect(cart.subtotal_toman).toBe(700_000);
    expect(cart.discount_toman).toBe(100_000);

    const init = fetchMock.mock.calls[0]?.[1];
    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(init?.method).toBe("GET");
    expect(headers.Cookie).toContain("access_token=secret-token");
    expect(headers["x-site"]).toBe("DIGIKALA");
    expect(headers["x-source"]).toBe("WEB");
  });

  it("sends a localStorage token as a bearer token when no cookie is stored", async () => {
    const store = new SessionStore(home);
    store.save({
      version: 1,
      backend: "real",
      cookies: [],
      local_storage: { accessToken: "local-token" },
      account: null,
      obtained_at: new Date().toISOString(),
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(cartBody()));

    await new RealAccountAdapter({ store }).viewCart();

    const init = fetchMock.mock.calls[0]?.[1];
    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer local-token");
    expect(headers.Cookie).toBeUndefined();
  });

  it("falls back to the verified mini-cart endpoint when the full cart 404s", async () => {
    saveSession(home);
    const mini = cartBody();
    mini.data.cart_items = [mini.data.cart_items[1]!];
    mini.data.cart.items_count = 1;
    mini.data.cart.total_quantity = 1;
    mini.data.cart.payable_price = 1_000_000;
    mini.data.cart.rrp_price_total = 1_000_000;
    mini.data.cart.items_discount = 0;

    fetchMock.mockResolvedValueOnce(errorResponse(404)).mockResolvedValueOnce(jsonResponse(mini));

    const cart = await adapter().viewCart();
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(CART_URL);
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe(MINI_CART_URL);
    expect(cart.source).toBe(MINI_CART_URL);
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]?.product_id).toBe(1002);
  });

  it("falls back to the mini cart when the full cart returns a 404 body with HTTP 200", async () => {
    saveSession(home);
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ status: 404 }))
      .mockResolvedValueOnce(jsonResponse(cartBody()));

    const cart = await adapter().viewCart();
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe(MINI_CART_URL);
    expect(cart.items).toHaveLength(2);
  });

  it("treats a 401 body inside an HTTP 200 response as an expired session", async () => {
    saveSession(home);
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: 401 }));

    await expect(adapter().viewCart()).rejects.toMatchObject({
      code: "session_expired",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps totals when the response omits item details", async () => {
    saveSession(home);
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: {
          cart: {
            id: 2,
            items_count: 2,
            total_quantity: 2,
            payable_price: 4_000_000,
            rrp_price_total: 4_000_000,
            items_discount: 0,
          },
        },
      }),
    );

    const cart = await adapter().viewCart();
    expect(cart.items).toEqual([]);
    expect(cart.items_count).toBe(2);
    expect(cart.payable_toman).toBe(400_000);
    expect(cart.notice).toMatch(/did not include cart item details/i);
  });
});

describe("real account backend: add", () => {
  it("resolves the default variant and posts one add request", async () => {
    saveSession(home);
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url === PRODUCT_URL) return Promise.resolve(jsonResponse(productBody()));
      if (url === CART_ITEMS_URL) return Promise.resolve(jsonResponse(cartBody()));
      throw new Error(`unexpected URL ${url}`);
    });

    const result = await adapter().addToCart("17986495", 2);

    expect(result.action).toBe("add");
    expect(result.confirmed).toBe(true);
    expect(result.added).toEqual({ product_id: 17986495, variant_id: 92760943, quantity: 2 });
    expect(result.cart.items).toHaveLength(2);
    expect(result.experimental).toBe(true);

    const addCall = fetchMock.mock.calls.find(([url]) => String(url) === CART_ITEMS_URL);
    expect(addCall).toBeDefined();
    const init = addCall?.[1];
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      variant_ids: [92760943, 92760943],
      pass: true,
      remove_from_next_cart: false,
    });

    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(headers.Cookie).toContain("access_token=secret-token");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("accepts a product URL", async () => {
    saveSession(home);
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url === PRODUCT_URL) return Promise.resolve(jsonResponse(productBody()));
      if (url === CART_ITEMS_URL) return Promise.resolve(jsonResponse(cartBody()));
      throw new Error(`unexpected URL ${url}`);
    });

    const result = await adapter().addToCart(
      "https://www.digikala.com/product/dkp-17986495/sample/",
      1,
    );
    expect(result.added?.product_id).toBe(17986495);
  });

  it("fails once, without retrying, when the add request errors", async () => {
    saveSession(home);
    let addCalls = 0;

    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url === PRODUCT_URL) return Promise.resolve(jsonResponse(productBody()));
      if (url === CART_ITEMS_URL) {
        addCalls += 1;
        return Promise.resolve(errorResponse(500));
      }
      throw new Error(`unexpected URL ${url}`);
    });

    await expect(adapter().addToCart("17986495", 1)).rejects.toMatchObject({
      code: "action_failed",
    });
    expect(addCalls).toBe(1);

    await expect(adapter().addToCart("17986495", 1)).rejects.toThrow(/digikala_cart_view/);
    await expect(adapter().addToCart("17986495", 1)).rejects.toThrow(/Nothing was retried/);
  });

  it("does not add an unavailable product", async () => {
    saveSession(home);
    const body = productBody();
    body.data.product.status = "out_of_stock";
    body.data.product.default_variant.status = "out_of_stock";
    fetchMock.mockResolvedValueOnce(jsonResponse(body));

    await expect(adapter().addToCart("17986495", 1)).rejects.toMatchObject({
      code: "unavailable",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("real account backend: remove", () => {
  it("removes by cart item id and returns the new cart", async () => {
    saveSession(home);
    const after = cartBody();
    after.data.cart_items = [after.data.cart_items[1]!];
    after.data.cart.items_count = 1;
    after.data.cart.total_quantity = 1;
    after.data.cart.payable_price = 1_000_000;
    after.data.cart.rrp_price_total = 1_000_000;
    after.data.cart.items_discount = 0;

    fetchMock
      .mockResolvedValueOnce(jsonResponse(cartBody()))
      .mockResolvedValueOnce(jsonResponse(after));

    const result = await adapter().removeFromCart("cart-1");
    expect(result.action).toBe("remove");
    expect(result.confirmed).toBe(true);
    expect(result.removed).toMatchObject({
      cart_item_id: "cart-1",
      product_id: 17986495,
      quantity: 2,
    });
    expect(result.cart.items).toHaveLength(1);
    expect(result.cart.items[0]?.product_id).toBe(1002);

    const deleteInit = fetchMock.mock.calls[1]?.[1];
    expect(deleteInit?.method).toBe("DELETE");
    expect(JSON.parse(String(deleteInit?.body))).toEqual({ cartItemIds: ["cart-1"] });
  });

  it("removes by product id", async () => {
    saveSession(home);
    fetchMock
      .mockResolvedValueOnce(jsonResponse(cartBody()))
      .mockResolvedValueOnce(jsonResponse({ data: { cart: { items_count: 0 }, cart_items: [] } }));

    const result = await adapter().removeFromCart(1002);
    expect(result.removed?.cart_item_id).toBe("cart-2");
    const deleteInit = fetchMock.mock.calls[1]?.[1];
    expect(JSON.parse(String(deleteInit?.body))).toEqual({ cartItemIds: ["cart-2"] });
  });

  it("refuses an ambiguous product id without deleting anything", async () => {
    saveSession(home);
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: {
          cart: { items_count: 2, total_quantity: 2, payable_price: 2_000_000 },
          cart_items: [
            {
              cartItemId: "a",
              cartItemQuantity: 1,
              cartItemProduct: { productId: 1002, productTitle: "A" },
              cartItemVariant: {
                variantId: 2002,
                variantPrice: { priceSellingPrice: 1_000_000 },
              },
            },
            {
              cartItemId: "b",
              cartItemQuantity: 1,
              cartItemProduct: { productId: 1002, productTitle: "B" },
              cartItemVariant: {
                variantId: 2003,
                variantPrice: { priceSellingPrice: 1_000_000 },
              },
            },
          ],
        },
      }),
    );

    await expect(adapter().removeFromCart(1002)).rejects.toMatchObject({
      code: "invalid_input",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails once, without retrying, when the remove request errors", async () => {
    saveSession(home);
    let deleteCalls = 0;

    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url === CART_URL) return Promise.resolve(jsonResponse(cartBody()));
      if (url === CART_ITEMS_URL) {
        deleteCalls += 1;
        return Promise.resolve(errorResponse(500));
      }
      throw new Error(`unexpected URL ${url}`);
    });

    await expect(adapter().removeFromCart("cart-1")).rejects.toMatchObject({
      code: "action_failed",
    });
    expect(deleteCalls).toBe(1);
  });
});

describe("real account backend: logout", () => {
  it("clears the saved session and the browser profile", async () => {
    saveSession(home);
    mkdirSync(join(home, "browser"), { recursive: true });
    writeFileSync(join(home, "browser", "marker"), "x");

    const runtime = createAccountRuntime({ home, backend: "real" });
    const result = await runtime.logout();

    expect(result.backend).toBe("real");
    expect(result.logged_out).toBe(true);
    expect(result.cleared).toContain("saved_session");
    expect(result.cleared).toContain("browser_profile");
    expect(new SessionStore(home).load()).toBeNull();
    expect(existsSync(join(home, "browser"))).toBe(false);
  });
});
