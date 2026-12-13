import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getBackendFromEnv, OkalaService } from "../src/actions.js";
import { MockOkalaAdapter } from "../src/adapters/mock.js";
import { OkalaError } from "../src/client.js";
import type { PlacedOrder } from "../src/types.js";

let home: string;

function mockService(): { service: OkalaService; adapter: MockOkalaAdapter } {
  const adapter = new MockOkalaAdapter();
  return { service: new OkalaService(adapter), adapter };
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "okala-actions-"));
  vi.stubEnv("OKALA_MCP_HOME", home);
  vi.stubEnv("OKALA_BACKEND", "mock");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  rmSync(home, { recursive: true, force: true });
});

describe("backend selection", () => {
  it("defaults to mock and rejects an unknown backend", () => {
    vi.stubEnv("OKALA_BACKEND", "mock");
    expect(getBackendFromEnv()).toBe("mock");
    vi.stubEnv("OKALA_BACKEND", "real");
    expect(getBackendFromEnv()).toBe("real");
    vi.stubEnv("OKALA_BACKEND", "something-else");
    expect(() => getBackendFromEnv()).toThrow(/Unknown OKALA_BACKEND/i);
  });
});

describe("login, status and logout (mock)", () => {
  it("simulates sign-in and reports a masked account", async () => {
    const { service } = mockService();

    const before = service.loginStatus();
    expect(before.logged_in).toBe(false);
    expect(before.backend).toBe("mock");
    expect(before.message).toMatch(/okala_login/i);

    const login = await service.login();
    expect(login.logged_in).toBe(true);
    expect(login.simulated).toBe(true);
    expect(login.account).toEqual({ id_masked: "mock-user", simulated: true });
    expect(login.source).toBe("session");
    expect(Number.isNaN(Date.parse(login.retrieved_at))).toBe(false);

    expect(service.loginStatus().logged_in).toBe(true);

    const logout = await service.logout();
    expect(logout.logged_out).toBe(true);
    expect(logout.browser_profile_cleared).toBe(false);
    expect(service.loginStatus().logged_in).toBe(false);
  });
});

describe("search and product (mock)", () => {
  it("searches in Persian and English", async () => {
    const { service } = mockService();

    const persian = await service.searchProducts({ query: "شیر" });
    expect(persian.total).toBeGreaterThan(0);
    expect(persian.products[0]?.id).toBe(1001);
    expect(persian.products[0]?.price_toman).toBe(42_000);
    expect(persian.source).toBe("mock:okala-catalog");

    const english = await service.searchProducts({ query: "milk" });
    expect(english.products.some((product) => product.id === 1001)).toBe(true);
  });

  it("reports availability and pagination", async () => {
    const { service } = mockService();

    const banana = await service.searchProducts({ query: "موز" });
    expect(banana.products[0]?.id).toBe(1009);
    expect(banana.products[0]?.available).toBe(false);

    const page = await service.searchProducts({ query: "", page: 2 });
    expect(page.page).toBe(2);
    expect(page.products.length).toBeGreaterThan(0);
  });

  it("returns product details and a helpful error for an unknown id", async () => {
    const { service } = mockService();

    const product = await service.getProduct({ product_id: 1001 });
    expect(product.id).toBe(1001);
    expect(product.description).toContain("شیر");
    expect(product.images).toHaveLength(1);
    expect(product.url).toContain("/product/1001/");

    await expect(service.getProduct({ product_id: 999_999 })).rejects.toThrow(
      /okala_search_products/,
    );
  });
});

describe("cart (mock)", () => {
  it("refuses cart tools when not signed in", async () => {
    const { service } = mockService();

    await expect(service.cartView()).rejects.toThrow(/okala_login/i);
    await expect(service.cartAdd({ product_id: 1001, quantity: 1, confirm: true })).rejects.toThrow(
      /okala_login/i,
    );
    await expect(
      service.placeOrder({ quote_token: "oq_x", confirmed_total_toman: 0, confirm: true }),
    ).rejects.toThrow(/okala_login/i);
  });

  it("adds items, merges quantities and returns a five-minute quote", async () => {
    const { service } = mockService();
    await service.login();

    const empty = await service.cartView();
    expect(empty.items).toEqual([]);
    expect(empty.total_toman).toBe(0);

    await expect(
      service.cartAdd({ product_id: 1001, quantity: 2, confirm: false }),
    ).rejects.toThrow(/confirm: true/i);

    const added = await service.cartAdd({ product_id: 1001, quantity: 2, confirm: true });
    expect(added.cart.items[0]).toMatchObject({ product_id: 1001, quantity: 2 });
    expect(added.cart.subtotal_toman).toBe(84_000);
    expect(added.cart.delivery_toman).toBe(19_000);
    expect(added.cart.total_toman).toBe(103_000);
    expect(added.simulated).toBe(true);

    const merged = await service.cartAdd({ product_id: 1001, quantity: 1, confirm: true });
    expect(merged.cart.items[0]?.quantity).toBe(3);

    const view = await service.cartView();
    expect(view.quote_token).toMatch(/^oq_[a-f0-9]+$/);
    expect(Date.parse(view.expires_at) - Date.parse(view.retrieved_at)).toBe(5 * 60_000);
    expect(view.total_toman).toBe(145_000);
  });

  it("rejects out-of-stock products without changing the cart", async () => {
    const { service } = mockService();
    await service.login();

    await expect(service.cartAdd({ product_id: 1009, quantity: 1, confirm: true })).rejects.toThrow(
      /out of stock/i,
    );
    expect((await service.cartView()).items).toEqual([]);
  });

  it("logout clears the mock cart", async () => {
    const { service } = mockService();
    await service.login();
    await service.cartAdd({ product_id: 1002, quantity: 1, confirm: true });
    await service.logout();
    await service.login();
    expect((await service.cartView()).items).toEqual([]);
  });
});

describe("place order (mock)", () => {
  async function ready() {
    const { service } = mockService();
    await service.login();
    await service.cartAdd({ product_id: 1001, quantity: 1, confirm: true });
    const view = await service.cartView();
    return { service, view };
  }

  it("requires confirmation and rejects a total mismatch without consuming the quote", async () => {
    const { service, view } = await ready();

    await expect(
      service.placeOrder({
        quote_token: view.quote_token,
        confirmed_total_toman: view.total_toman,
        confirm: false,
      }),
    ).rejects.toThrow(/confirm: true/i);

    await expect(
      service.placeOrder({
        quote_token: view.quote_token,
        confirmed_total_toman: view.total_toman + 1,
        confirm: true,
      }),
    ).rejects.toThrow(/Total mismatch/i);

    const order = await service.placeOrder({
      quote_token: view.quote_token,
      confirmed_total_toman: view.total_toman,
      confirm: true,
    });
    expect(order.simulated).toBe(true);
    expect(order.backend).toBe("mock");
    expect(order.order.order_id).toMatch(/^OKM-[A-F0-9]+$/);
    expect(order.order.total_toman).toBe(view.total_toman);
    expect(order.order.items).toHaveLength(1);
  });

  it("places once, clears the cart, and makes the token single-use", async () => {
    const { service, view } = await ready();

    const order = await service.placeOrder({
      quote_token: view.quote_token,
      confirmed_total_toman: view.total_toman,
      confirm: true,
    });
    expect(order.order.status).toContain("simulated");

    expect((await service.cartView()).items).toEqual([]);

    await expect(
      service.placeOrder({
        quote_token: view.quote_token,
        confirmed_total_toman: view.total_toman,
        confirm: true,
      }),
    ).rejects.toThrow(/unknown, expired or already used/i);
  });

  it("rejects an expired quote", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T10:00:00Z"));
    const { service, view } = await ready();

    vi.advanceTimersByTime(5 * 60_000 + 1);
    await expect(
      service.placeOrder({
        quote_token: view.quote_token,
        confirmed_total_toman: view.total_toman,
        confirm: true,
      }),
    ).rejects.toThrow(/expired/i);
  });

  it("rejects an unknown quote", async () => {
    const { service } = await ready();
    await expect(
      service.placeOrder({ quote_token: "oq_unknown", confirmed_total_toman: 1, confirm: true }),
    ).rejects.toThrow(/unknown, expired or already used/i);
  });

  it("does not retry a failed order and tells the agent to check the cart", async () => {
    class FailingOrderAdapter extends MockOkalaAdapter {
      calls = 0;
      override async placeOrder(): Promise<PlacedOrder> {
        this.calls += 1;
        throw new Error("network down");
      }
    }
    const adapter = new FailingOrderAdapter();
    const service = new OkalaService(adapter);
    await service.login();
    await service.cartAdd({ product_id: 1001, quantity: 1, confirm: true });
    const view = await service.cartView();

    const error = await service
      .placeOrder({
        quote_token: view.quote_token,
        confirmed_total_toman: view.total_toman,
        confirm: true,
      })
      .catch((caught: unknown) => caught);

    expect(adapter.calls).toBe(1);
    expect(error).toBeInstanceOf(OkalaError);
    expect((error as OkalaError).maybeCompleted).toBe(true);
    expect((error as Error).message).toMatch(/Do not retry/i);
    expect((error as Error).message).toMatch(/may or may not/i);
  });
});
