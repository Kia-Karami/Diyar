import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RealOkalaAdapter } from "../src/adapters/okala.js";
import { authFilePath, redactSecrets, SessionStore } from "../src/auth.js";
import { clearCache, OkalaClient, OkalaError } from "../src/client.js";
import type { PlacedOrder } from "../src/types.js";

const fetchMock = vi.fn();
let home: string;
let store: SessionStore;
let token: string;

function makeJwt(payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `header.${body}.signature`;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function adapter(): RealOkalaAdapter {
  return new RealOkalaAdapter(new OkalaClient(store, fetchMock as unknown as typeof fetch));
}

function saveSession(withRefresh = true): void {
  store.save({
    token,
    refresh_token: withRefresh ? "refresh-token-value" : undefined,
    user_uuid: "user-uuid-value",
  });
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "okala-real-"));
  vi.stubEnv("OKALA_MCP_HOME", home);
  vi.stubEnv("OKALA_BACKEND", "real");
  vi.stubEnv("OKALA_STORE_ID", "2077");
  vi.stubEnv("OKALA_LAT", "");
  vi.stubEnv("OKALA_LON", "");
  token = makeJwt({ sub: "abcdef123456", exp: Math.floor(Date.now() / 1000) + 3600 });
  store = new SessionStore();
  clearCache();
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

describe("session storage", () => {
  it("stores tokens with mode 0600 and never exposes the raw value", () => {
    saveSession();

    expect(statSync(authFilePath()).mode & 0o777).toBe(0o600);
    const client = new OkalaClient(store, fetchMock as unknown as typeof fetch);
    const who = client.whoami();
    expect(who.logged_in).toBe(true);
    expect(who.account?.id_masked).toBe("ab****56");
    const serialized = JSON.stringify(who);
    expect(serialized).not.toContain(token);
    expect(serialized).not.toContain("abcdef123456");
    expect(serialized).not.toContain("refresh-token-value");
  });

  it("redacts tokens, phone numbers, e-mail addresses and address lines", () => {
    const text = redactSecrets(
      "Bearer abc.def.ghi secret-value 09123456789 user@example.com\nآدرس: تهران، خیابان ولیعصر",
      ["secret-value"],
    );
    expect(text).toContain("[redacted]");
    expect(text).toContain("[phone redacted]");
    expect(text).toContain("[email redacted]");
    expect(text).toContain("[address redacted]");
    expect(text).not.toContain("09123456789");
    expect(text).not.toContain("secret-value");
  });
});

describe("public product endpoint (live-verified path)", () => {
  it("parses a product and converts Rial to Toman", async () => {
    saveSession();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        id: 10617,
        storeId: 2077,
        storeName: "مشیریه 4",
        name: "کلوچه پیک نیک نارگیل 65 گ نادری",
        okPrice: 906400,
        price: 916400,
        quantity: 0,
        supplyStatus: 2,
        hasQuantity: false,
        discountPercent: 1,
        brandName: "نادری",
        categoryName: "کیک و کلوچه",
        description: "کلوچه نارگیل",
        images: ["https://asset.okala.com/product/470531.png"],
        imageUrl: "https://asset.okala.com/product/470531.png",
      }),
    );

    const product = await adapter().getProduct(10617);
    expect(product.id).toBe(10617);
    expect(product.name).toContain("کلوچه");
    expect(product.price_toman).toBe(90_640);
    expect(product.previous_price_toman).toBe(91_640);
    expect(product.discount_percent).toBe(1);
    expect(product.available).toBe(false);
    expect(product.brand).toBe("نادری");
    expect(product.store_name).toBe("مشیریه 4");
    expect(product.url).toContain("/product/10617/");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://apigateway.okala.com/api/Unicorn/v1/catalog/pdp?sId=2077&pId=10617");
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBeNull();
    expect(headers.get("x-skip-authorization")).toBe("true");
  });

  it("asks for a store or coordinates when none is configured", async () => {
    saveSession();
    vi.stubEnv("OKALA_STORE_ID", "");
    vi.stubEnv("OKALA_LAT", "");
    vi.stubEnv("OKALA_LON", "");

    await expect(adapter().getProduct(10617)).rejects.toThrow(/OKALA_STORE_ID/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("can use the nearby product endpoint with OKALA_LAT and OKALA_LON", async () => {
    saveSession();
    vi.stubEnv("OKALA_STORE_ID", "");
    vi.stubEnv("OKALA_LAT", "35.7575");
    vi.stubEnv("OKALA_LON", "51.4100");
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        id: 10617,
        name: "کلوچه",
        okPrice: 906400,
        price: 916400,
        hasQuantity: false,
      }),
    );

    const product = await adapter().getProduct(10617);
    expect(product.price_toman).toBe(90_640);
    const [url] = fetchMock.mock.calls[0] as [string];
    const parsed = new URL(url);
    expect(parsed.pathname).toBe("/api/Unicorn/v1/catalog/pdp-nearby");
    expect(parsed.searchParams.get("pId")).toBe("10617");
    expect(parsed.searchParams.get("lat")).toBe("35.7575");
    expect(parsed.searchParams.get("lon")).toBe("51.41");
  });
});

describe("search (experimental)", () => {
  it("calls the session search path with the bearer token and parses products", async () => {
    saveSession();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: {
          products: [
            {
              id: 1001,
              name: "شیر پرچرب",
              price: 450_000,
              okPrice: 420_000,
              discountPercent: 7,
              quantity: 5,
              hasQuantity: true,
              brandName: "میهن",
              storeId: 2077,
              imageUrl: "https://asset.okala.com/milk.png",
            },
          ],
        },
        totalCount: 1,
      }),
    );

    const result = await adapter().searchProducts("شیر");
    expect(result.total).toBe(1);
    expect(result.products[0]).toMatchObject({
      id: 1001,
      name: "شیر پرچرب",
      price_toman: 42_000,
      previous_price_toman: 45_000,
      discount_percent: 7,
      available: true,
      store_id: 2077,
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsed = new URL(url);
    expect(parsed.pathname).toBe("/api/unicorn/v2/search/store/2077");
    expect(parsed.searchParams.get("q")).toBe("شیر");
    expect(new Headers(init.headers).get("authorization")).toBe(`Bearer ${token}`);
  });

  it("refreshes once on 401 and persists the new token pair", async () => {
    saveSession();
    const newToken = makeJwt({ sub: "newuser999", exp: Math.floor(Date.now() / 1000) + 3600 });
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(
        jsonResponse({ access_token: newToken, refresh_token: "new-refresh-token" }),
      )
      .mockResolvedValueOnce(jsonResponse({ data: { products: [] }, totalCount: 0 }));

    const result = await adapter().searchProducts("milk");
    expect(result.products).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const [refreshUrl, refreshInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(refreshUrl).toBe("https://apigateway.okala.com/api/v1/accounts/tokens");
    expect(refreshInit.method).toBe("POST");
    expect(String(refreshInit.body)).toContain("grant_type=refresh_token");

    expect(store.load()?.token).toBe(newToken);
    expect(store.load()?.refresh_token).toBe("new-refresh-token");

    const [, retryInit] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(new Headers(retryInit.headers).get("authorization")).toBe(`Bearer ${newToken}`);
  });

  it("tells the agent to sign in when a 401 has no refresh token", async () => {
    saveSession(false);
    fetchMock.mockResolvedValueOnce(new Response("UnAuthorized", { status: 401 }));

    await expect(adapter().searchProducts("milk")).rejects.toThrow(/okala_login/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not invent products when the response shape is unknown", async () => {
    saveSession();
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: { unexpected: true } }));

    await expect(adapter().searchProducts("milk")).rejects.toThrow(/experimental|unverified/i);
  });
});

describe("cart (experimental)", () => {
  it("reads the cart with the web app's request body", async () => {
    saveSession();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: {
          result: [
            {
              storeId: 2077,
              items: [
                {
                  productId: 1001,
                  name: "شیر پرچرب",
                  quantity: 2,
                  price: 84_000,
                  hasQuantity: true,
                },
              ],
            },
          ],
        },
      }),
    );

    const cart = await adapter().getCart();
    expect(cart.items[0]).toMatchObject({
      product_id: 1001,
      quantity: 2,
      unit_price_toman: 8_400,
      line_total_toman: 16_800,
    });
    expect(cart.total_toman).toBe(16_800);
    expect(cart.store_id).toBe(2077);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "https://apigateway.okala.com/api/Basket/v4/ShoppingCart/GetCustomerShoppingCartItems",
    );
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      storeIds: [2077],
      isFromCartPage: false,
      cartDetails: true,
    });
  });

  it("treats an empty result list as an empty cart", async () => {
    saveSession();
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: { result: [] } }));

    const cart = await adapter().getCart();
    expect(cart.items).toEqual([]);
    expect(cart.total_toman).toBe(0);
  });

  it("adds once and re-reads the cart", async () => {
    saveSession();
    fetchMock.mockResolvedValueOnce(jsonResponse({ success: true })).mockResolvedValueOnce(
      jsonResponse({
        data: {
          result: [
            {
              storeId: 2077,
              items: [
                { productId: 1001, name: "شیر", quantity: 2, price: 84_000, hasQuantity: true },
              ],
            },
          ],
        },
      }),
    );

    const cart = await adapter().addToCart(1001, 2);
    expect(cart.items[0]?.quantity).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://apigateway.okala.com/api/Basket/v2/ShoppingCart/AddToShoppingCart");
    expect(JSON.parse(String(init.body))).toEqual({
      StoreId: 2077,
      ProductId: 1001,
      Quantity: 2,
    });
  });

  it("does not retry an add on 5xx and says the change may have happened", async () => {
    saveSession();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));

    const error = await adapter()
      .addToCart(1001, 1)
      .catch((caught: unknown) => caught);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(OkalaError);
    expect((error as OkalaError).maybeCompleted).toBe(true);
    expect((error as Error).message).toMatch(/Do not retry/i);
  });

  it("does not claim success when the product is missing from the re-read cart", async () => {
    saveSession();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ success: true }))
      .mockResolvedValueOnce(jsonResponse({ data: { result: [{ storeId: 2077, items: [] }] } }));

    const error = await adapter()
      .addToCart(1001, 1)
      .catch((caught: unknown) => caught);
    expect((error as OkalaError).maybeCompleted).toBe(true);
    expect((error as Error).message).toMatch(/not in the cart/i);
  });
});

describe("place order (real, guarded)", () => {
  it("refuses to submit a real order and makes no network call", async () => {
    saveSession();
    const error = await adapter()
      .placeOrder()
      .catch((caught: unknown) => caught as PlacedOrder);
    expect(error).toBeInstanceOf(OkalaError);
    expect((error as OkalaError).code).toBe("unverified");
    expect((error as Error).message).toMatch(/unverified/i);
    expect((error as Error).message).toMatch(/Nothing was ordered/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
