import { describe, expect, it } from "vitest";
import { MockAccountAdapter } from "../src/account/mock.js";

describe("mock account backend", () => {
  it("is not logged in until a sign-in is simulated", async () => {
    const adapter = new MockAccountAdapter();

    const status = await adapter.status();
    expect(status.backend).toBe("mock");
    expect(status.logged_in).toBe(false);
    expect(status.account).toBeNull();
    expect(status.simulated).toBe(true);

    await expect(adapter.viewCart()).rejects.toMatchObject({ code: "not_logged_in" });
    await expect(adapter.addToCart("1001", 1)).rejects.toMatchObject({
      code: "not_logged_in",
    });
  });

  it("reports a masked account after simulated sign-in", async () => {
    const adapter = new MockAccountAdapter();
    adapter.simulateLogin();

    const status = await adapter.status();
    expect(status.logged_in).toBe(true);
    expect(status.verified).toBe(true);
    expect(status.account?.display_name).toBe("Mock Digikala user");
    expect(status.notice).toMatch(/simulated/i);
  });

  it("views an empty simulated cart", async () => {
    const adapter = new MockAccountAdapter();
    adapter.simulateLogin();

    const cart = await adapter.viewCart();
    expect(cart.items).toEqual([]);
    expect(cart.items_count).toBe(0);
    expect(cart.total_quantity).toBe(0);
    expect(cart.payable_toman).toBe(0);
    expect(cart.currency).toBe("Toman");
    expect(cart.experimental).toBe(false);
  });

  it("adds a product with a quantity and returns the new cart", async () => {
    const adapter = new MockAccountAdapter();
    adapter.simulateLogin();

    const result = await adapter.addToCart("1001", 2);
    expect(result.action).toBe("add");
    expect(result.confirmed).toBe(true);
    expect(result.added).toEqual({ product_id: 1001, variant_id: 1001, quantity: 2 });

    expect(result.cart.items).toHaveLength(1);
    const item = result.cart.items[0];
    expect(item?.cart_item_id).toBe("mock-cart-1");
    expect(item?.product_id).toBe(1001);
    expect(item?.title).toBe("هدفون بی‌سیم نمونه");
    expect(item?.quantity).toBe(2);
    expect(item?.unit_price_toman).toBe(2_450_000);
    expect(item?.unit_price_formatted).toBe("۲٬۴۵۰٬۰۰۰ تومان");
    expect(item?.total_toman).toBe(4_900_000);
    expect(item?.total_formatted).toBe("۴٬۹۰۰٬۰۰۰ تومان");

    expect(result.cart.items_count).toBe(1);
    expect(result.cart.total_quantity).toBe(2);
    expect(result.cart.payable_toman).toBe(4_900_000);
    expect(result.cart.payable_formatted).toBe("۴٬۹۰۰٬۰۰۰ تومان");
  });

  it("increments an existing line and caps the quantity at five", async () => {
    const adapter = new MockAccountAdapter();
    adapter.simulateLogin();

    await adapter.addToCart("1002", 3);
    const result = await adapter.addToCart("1002", 3);

    expect(result.cart.items).toHaveLength(1);
    expect(result.cart.items[0]?.quantity).toBe(5);
    expect(result.cart.total_quantity).toBe(5);
  });

  it("accepts a full Digikala product URL", async () => {
    const adapter = new MockAccountAdapter();
    adapter.simulateLogin();

    const result = await adapter.addToCart("https://www.digikala.com/product/dkp-1003/sample/", 1);
    expect(result.added?.product_id).toBe(1003);
    expect(result.cart.items[0]?.title).toBe("ساعت هوشمند نمونه");
  });

  it("removes by cart item id and by product id", async () => {
    const adapter = new MockAccountAdapter();
    adapter.simulateLogin();
    await adapter.addToCart("1001", 1);
    await adapter.addToCart("1002", 1);

    const first = await adapter.removeFromCart("mock-cart-1");
    expect(first.removed).toMatchObject({ cart_item_id: "mock-cart-1", product_id: 1001 });
    expect(first.cart.items).toHaveLength(1);
    expect(first.cart.items[0]?.product_id).toBe(1002);

    const second = await adapter.removeFromCart(1002);
    expect(second.removed?.product_id).toBe(1002);
    expect(second.cart.items).toEqual([]);
  });

  it("rejects removing an item that is not in the cart", async () => {
    const adapter = new MockAccountAdapter();
    adapter.simulateLogin();

    await expect(adapter.removeFromCart("missing")).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(adapter.removeFromCart(999_999)).rejects.toThrow(/digikala_cart_view/);
  });

  it("clears the cart and session on simulated logout", async () => {
    const adapter = new MockAccountAdapter();
    adapter.simulateLogin();
    await adapter.addToCart("1001", 1);

    adapter.simulateLogout();

    expect((await adapter.status()).logged_in).toBe(false);
    await expect(adapter.viewCart()).rejects.toMatchObject({ code: "not_logged_in" });
  });
});
