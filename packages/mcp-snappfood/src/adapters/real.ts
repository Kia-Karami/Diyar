import {
  BASKET_PATH,
  MENU_PATH,
  ORDER_PATH,
  SEARCH_PATH,
  SnappfoodApiError,
  VENDOR_DETAILS_PATH,
  type SnappfoodClient,
} from "../snappfood/client.js";
import type {
  CartDraft,
  CartLine,
  CreateCartInput,
  Menu,
  MenuCategory,
  MenuProduct,
  Order,
  Restaurant,
  SearchInput,
} from "../types.js";
import type { SnappfoodAdapter } from "./adapter.js";

/**
 * EXPERIMENTAL real Snappfood backend.
 *
 * Search, vendor details and menus were verified live on 2026-12-13 without an
 * account. Cart creation and order placement use private endpoints that need a
 * signed-in session; their request bodies are reconstructed from the public
 * PWA bundle, not from documentation or a live successful call. They are
 * shipped so a user with their own account can try them, but they are NOT
 * live-verified and must not be described as working.
 *
 * Safety: cart creation and order placement are actions. They are sent exactly
 * once. A network error, timeout, 429 or 5xx may mean the action succeeded, so
 * the client never retries it and the error says to check the Snappfood app.
 */

const MAX_MENU_ITEMS = 300;
const DELIVERY_EXPEDITION_TYPE = "0";

export class RealSnappfoodAdapter implements SnappfoodAdapter {
  readonly name = "real" as const;
  readonly experimental = true;

  constructor(private readonly client: SnappfoodClient) {}

  isLoggedIn(): boolean {
    return this.client.isLoggedIn();
  }

  loginInfo(): { loggedIn: boolean; phoneMasked?: string; since?: string } {
    return this.client.whoami();
  }

  async searchRestaurants(input: SearchInput): Promise<Restaurant[]> {
    this.requireLogin();
    const body = await this.client.getPublic<unknown>(this.client.getWebUrl(SEARCH_PATH), {
      term: input.query,
      lat: input.lat,
      long: input.lng,
      page: 0,
    });
    return parseSearchResults(body).slice(0, input.limit);
  }

  async getMenu(vendorCode: string): Promise<Menu> {
    this.requireLogin();
    const menuBody = await this.client.getPublic<unknown>(
      this.client.getGatewayUrl(`${MENU_PATH}/${encodeURIComponent(vendorCode)}`),
    );
    // Vendor details carry the title and are cheap; a failure is not fatal.
    const detailsBody = await this.client
      .getPublic<unknown>(
        this.client.getGatewayUrl(`${VENDOR_DETAILS_PATH}/${encodeURIComponent(vendorCode)}`),
      )
      .catch(() => undefined);
    return parseMenu(menuBody, detailsBody, vendorCode);
  }

  async createCart(input: CreateCartInput): Promise<CartDraft> {
    this.requireLogin();
    if (input.items.length === 0) {
      throw new Error("The cart is empty. Pass at least one item from snappfood_get_menu.");
    }

    const menu = await this.getMenu(input.vendorCode);
    const lines: CartLine[] = input.items.map((item) => {
      const product = findProduct(menu, item.variation_id);
      const count = normaliseCount(item.count);
      return {
        variationId: product.variationId,
        title: product.title,
        count,
        unitPriceToman: product.finalPriceToman,
        lineTotalToman: product.finalPriceToman * count,
      };
    });
    const subtotalToman = lines.reduce((sum, line) => sum + line.lineTotalToman, 0);
    // Neither the menu nor vendor-details endpoint reports the delivery fee.
    // The final fee is set by Snappfood at checkout; the preview is therefore
    // an estimate and the order response may differ.
    const deliveryFeeToman = 0;
    const totalToman = subtotalToman + deliveryFeeToman;

    const actions: Record<string, unknown>[] = [
      { action: "setVendor", vendorCode: input.vendorCode },
      { action: "setExpeditionType", expeditionType: DELIVERY_EXPEDITION_TYPE },
      {
        action: "setProducts",
        products: lines.map((line) => ({
          id: line.variationId,
          count: line.count,
          toppings: [],
        })),
      },
    ];
    if (input.addressId !== undefined) {
      actions.push({ action: "setAddress", addressId: input.addressId });
    }

    const body = await this.client.call<unknown>(
      this.client.getWebUrl(BASKET_PATH),
      { actions },
      { action: true, actionLabel: "Snappfood cart creation", retry: false },
    );
    const basket = parseBasket(body);
    if (basket.basketId === undefined) {
      throw new Error(
        "Snappfood accepted the cart request but returned no basket id, so this cart cannot be ordered. " +
          "The real cart path is experimental and unverified. Use SNAPPFOOD_BACKEND=mock, or try again; " +
          "if it keeps happening the web app API has changed. Nothing was ordered.",
      );
    }

    return {
      vendorCode: input.vendorCode,
      vendorTitle: menu.title,
      items: lines,
      subtotalToman,
      deliveryFeeToman,
      packagingToman: 0,
      totalToman,
      addressLabel:
        input.addressId === undefined
          ? "Account default address (redacted; address may be required)"
          : "Saved address (redacted)",
      ...(input.addressId !== undefined && { addressId: input.addressId }),
      ...(input.deliveryNote !== undefined && { deliveryNote: input.deliveryNote }),
      backendRef: {
        basketId: basket.basketId,
        ...(basket.addressId !== undefined && { addressId: basket.addressId }),
        experimental: true,
      },
    };
  }

  async placeOrder(draft: CartDraft): Promise<Order> {
    this.requireLogin();
    const basketId = str(draft.backendRef?.basketId);
    if (basketId === undefined) {
      throw new Error(
        "This cart has no Snappfood basket id, so it cannot be ordered. Call snappfood_add_to_cart again. Nothing was ordered.",
      );
    }

    // Body reconstructed from the checkout bundle (2026-12-13). Not live-verified.
    const body = {
      vendorCode: draft.vendorCode,
      bankCode: "CASH",
      reserverIdentity: basketId,
      customerComment: draft.deliveryNote ?? "",
      expeditionType: DELIVERY_EXPEDITION_TYPE,
      addressId: draft.addressId ?? null,
      products: JSON.stringify(
        draft.items.map((item) => ({
          id: item.variationId,
          count: item.count,
          toppings: [],
        })),
      ),
      local: "PWA",
      paidByCashback: 0,
      isSpecial: false,
      paidByCredit: 0,
      paymentType: "CASH",
      preorderDate: "",
      dealProjectCode: "",
      click_id: "",
      bills: JSON.stringify([{ alias: "TOTAL_PRICE", value: draft.totalToman }]),
      total: draft.totalToman,
      storeName: "Bazzar",
      appVersion: "diyar-mcp",
      client: "PWA",
      platform: "PWA",
      walletPaymentOptions: [],
      groupOrderMembers: "[]",
      paymentProviders: ["CASH"],
    };

    const response = await this.client.call<unknown>(this.client.getWebUrl(ORDER_PATH), body, {
      action: true,
      actionLabel: "Snappfood order placement",
      retry: false,
      headers: { "Payment-Provider": "CASH" },
    });

    const orderCode = parseOrderCode(response);
    if (orderCode === undefined) {
      throw new SnappfoodApiError(
        "Snappfood accepted the order request but returned no order code. The order may have been created. " +
          "Do NOT retry automatically: check the Snappfood app or your order history first.",
        { status: 200, code: "NO_ORDER_CODE", mayHaveSucceeded: true },
      );
    }

    const totalToman =
      findNumber(response, ["totalCost", "totalPrice", "total"]) ?? draft.totalToman;
    return {
      orderId: orderCode,
      status: "placed",
      vendorCode: draft.vendorCode,
      vendorTitle: draft.vendorTitle,
      totalToman,
      itemCount: draft.items.reduce((sum, item) => sum + item.count, 0),
      placedAt: new Date().toISOString(),
      trackingUrl: `${this.client.getWebUrl("")}/order/follow/${encodeURIComponent(orderCode)}`,
    };
  }

  private requireLogin(): void {
    if (!this.isLoggedIn()) {
      throw new Error("Not signed in to Snappfood. Call snappfood_login first.");
    }
  }
}

export function parseSearchResults(body: unknown): Restaurant[] {
  const root = isObject(body) ? body : {};
  const data = isObject(root.data) ? root.data : root;
  const items = Array.isArray(data.result)
    ? data.result
    : Array.isArray(data.vendors)
      ? data.vendors
      : [];
  const results: Restaurant[] = [];
  for (const item of items) {
    if (!isObject(item)) continue;
    const vendorCode = str(item.vendorCode) ?? str(item.code);
    if (vendorCode === undefined) continue;
    const rating = firstNumber(item.normalized_rating, item.rating);
    const deliveryFee = firstNumber(item.delivery_fee, item.deliveryFee, item.maxDeliveryFee);
    const minOrder = firstNumber(item.min_order, item.minOrder);
    results.push({
      vendorCode,
      title: str(item.title) ?? str(item.name) ?? vendorCode,
      ...(str(item.description) !== undefined && { description: str(item.description) }),
      ...(rating !== undefined && { rating }),
      ...(str(item.address) !== undefined && { address: str(item.address) }),
      isOpen: item.is_open !== false && item.isOpen !== false,
      ...(deliveryFee !== undefined && { deliveryFeeToman: deliveryFee }),
      ...(minOrder !== undefined && { minOrderToman: minOrder }),
      ...(str(item.featured) !== undefined && { logoUrl: str(item.featured) }),
    });
  }
  return results;
}

export function parseMenu(menuBody: unknown, detailsBody: unknown, vendorCode: string): Menu {
  const root = isObject(menuBody) ? menuBody : {};
  const data = isObject(root.data) ? root.data : root;
  const detailsRoot = isObject(detailsBody) ? detailsBody : {};
  const details = isObject(detailsRoot.data) ? detailsRoot.data : detailsRoot;
  const categories: MenuCategory[] = [];
  let productCount = 0;

  const rawCategories = Array.isArray(data.menuCategories) ? data.menuCategories : [];
  for (const rawCategory of rawCategories) {
    if (!isObject(rawCategory)) continue;
    const products: MenuProduct[] = [];
    const rawProducts = Array.isArray(rawCategory.products) ? rawCategory.products : [];
    for (const rawProduct of rawProducts as unknown[]) {
      if (!isObject(rawProduct)) continue;
      const rawVariations = Array.isArray(rawProduct.variations)
        ? rawProduct.variations
        : [rawProduct];
      for (const rawVariation of rawVariations) {
        if (!isObject(rawVariation)) continue;
        const variationId = str(rawVariation.id) ?? str(rawVariation.alias);
        if (variationId === undefined) continue;
        const priceToman = firstNumber(rawVariation.price, rawProduct.price);
        if (priceToman === undefined) continue;
        const discountToman = variationDiscount(rawVariation);
        const stock = firstNumber(rawVariation.stock);
        const productTitle = str(rawProduct.title) ?? str(rawVariation.title) ?? "Menu item";
        const variationTitle = str(rawVariation.title);
        const title =
          variationTitle !== undefined && variationTitle !== ""
            ? `${productTitle} — ${variationTitle}`
            : productTitle;
        const imageUrl = imageFrom(rawProduct, rawVariation);
        products.push({
          variationId,
          ...(str(rawProduct.id) !== undefined && { productId: str(rawProduct.id) }),
          title,
          ...(str(rawVariation.description) !== undefined
            ? { description: str(rawVariation.description) }
            : str(rawProduct.description) !== undefined
              ? { description: str(rawProduct.description) }
              : {}),
          priceToman,
          discountToman,
          finalPriceToman: Math.max(0, priceToman - discountToman),
          isAvailable:
            rawVariation.active !== false &&
            rawVariation.disabledUntil !== true &&
            (stock === undefined || stock > 0),
          ...(imageUrl !== undefined && { imageUrl }),
        });
        productCount += 1;
        if (productCount >= MAX_MENU_ITEMS) break;
      }
      if (productCount >= MAX_MENU_ITEMS) break;
    }
    if (products.length > 0) {
      categories.push({
        id: str(rawCategory.id) ?? str(rawCategory.menuCategoryID) ?? "category",
        title: str(rawCategory.title) ?? "Menu",
        products,
      });
    }
    if (productCount >= MAX_MENU_ITEMS) break;
  }

  return {
    vendorCode,
    title: str(details.title) ?? str(data.title) ?? vendorCode,
    categories,
  };
}

interface ParsedBasket {
  basketId?: string;
  addressId?: string;
}

function parseBasket(body: unknown): ParsedBasket {
  if (!isObject(body)) return {};
  const data = isObject(body.data) ? body.data : body;
  const basket = isObject(data.basket) ? data.basket : data;
  return {
    ...(str(basket.id) !== undefined && { basketId: str(basket.id) }),
    ...(str(basket.addressId) !== undefined && { addressId: str(basket.addressId) }),
  };
}

export function parseOrderCode(body: unknown): string | undefined {
  const direct = str(body);
  if (direct !== undefined) return direct;
  if (!isObject(body)) return undefined;
  const data = isObject(body.data) ? body.data : body;
  const order = isObject(data.order) ? data.order : data;
  return (
    str(data.orderCode) ??
    str(data.order_code) ??
    str(order.orderCode) ??
    str(order.code) ??
    str(order.id)
  );
}

function findNumber(body: unknown, keys: string[]): number | undefined {
  if (!isObject(body)) return undefined;
  for (const key of keys) {
    const value = firstNumber(body[key]);
    if (value !== undefined) return value;
  }
  for (const nestedKey of ["data", "order", "orderData"]) {
    const nested = body[nestedKey];
    if (isObject(nested)) {
      const value = findNumber(nested, keys);
      if (value !== undefined) return value;
    }
  }
  return undefined;
}

function findProduct(menu: Menu, variationId: string): MenuProduct {
  for (const category of menu.categories) {
    const product = category.products.find((item) => item.variationId === variationId);
    if (product !== undefined) return product;
  }
  const available = menu.categories
    .flatMap((category) => category.products.map((item) => item.variationId))
    .slice(0, 20);
  throw new Error(
    `Unknown item "${variationId}" for ${menu.title}. Call snappfood_get_menu and use one of: ${available.join(", ")}.`,
  );
}

function variationDiscount(variation: Record<string, unknown>): number {
  const discount = isObject(variation.discount) ? variation.discount : undefined;
  return firstNumber(discount?.amount, variation.discountAmount, variation.onlineDiscount) ?? 0;
}

function imageFrom(
  product: Record<string, unknown>,
  variation: Record<string, unknown>,
): string | undefined {
  for (const source of [product.images, variation.images]) {
    if (!Array.isArray(source)) continue;
    const first = source[0];
    if (!isObject(first)) continue;
    return str(first.src) ?? str(first.thumbnailSrc);
  }
  return undefined;
}

function normaliseCount(count: number | undefined): number {
  const value = count ?? 1;
  if (!Number.isInteger(value) || value < 1 || value > 20) {
    throw new Error("Item count must be a whole number from 1 to 20.");
  }
  return value;
}

function firstNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    const number = num(value);
    if (number !== undefined) return number;
  }
  return undefined;
}

function num(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(/,/g, ""));
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function str(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim() !== "") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
