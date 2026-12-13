import { OkalaError } from "../client.js";
import type { OkalaClient } from "../client.js";
import type {
  AdapterIdentity,
  AdapterSession,
  Cart,
  CartItem,
  OkalaAdapter,
  PlacedOrder,
  ProductDetail,
  ProductSummary,
  SearchResult,
} from "../types.js";

/**
 * Experimental adapter over Okala's own web API.
 *
 * Live-verified on 2026-12-13: the public product endpoint
 * `Unicorn/v1/catalog/pdp?sId=<store>&pId=<product>` returns product details
 * (prices in Rial). All search, cart and order paths below were found in the
 * public Next.js bundle and probed unauthenticated (they exist and require a
 * session), but their request/response shapes could not be verified without an
 * account. The adapter is deliberately conservative:
 *   - it never retries a cart action on a network error or 5xx;
 *   - it re-reads the cart after an add and reports an error if the product is
 *     not there instead of claiming success;
 *   - it refuses to submit a real order.
 */

const PDP_PATH = "Unicorn/v1/catalog/pdp";
const PDP_NEARBY_PATH = "Unicorn/v1/catalog/pdp-nearby";
const SEARCH_PATH = "unicorn/v2/search/store";
const CART_PATH = "Basket/v4/ShoppingCart/GetCustomerShoppingCartItems";
const ADD_TO_CART_PATH = "Basket/v2/ShoppingCart/AddToShoppingCart";

function asObject(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asArray(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

function asString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim().length > 0) {
    return value;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "string") {
    const trimmed = value.replace(/,/g, "").trim();
    if (trimmed.length === 0) {
      return undefined;
    }
    const number = Number(trimmed);
    return Number.isFinite(number) ? number : undefined;
  }
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function positiveInt(value: string | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : undefined;
}

function productUrl(id: number, name: string): string {
  return `https://www.okala.com/product/${id}/${encodeURIComponent(name)}`;
}

function availability(source: Record<string, unknown>, sellingPrice: number): boolean {
  const hasQuantity = source.hasQuantity === true;
  const quantity = asNumber(source.quantity) ?? 0;
  return sellingPrice > 0 && (hasQuantity || quantity > 0);
}

function itemName(source: Record<string, unknown>, id: number): string {
  return asString(source.name) ?? asString(source.productName) ?? `Product ${id}`;
}

function parseProduct(
  source: Record<string, unknown>,
  options: { storeId: number | null; source: string; retrievedAt: string },
): ProductDetail {
  const id = asNumber(source.id) ?? asNumber(source.productId);
  if (id === undefined) {
    throw new OkalaError(
      "invalid_response",
      "Okala returned a product without an id. The experimental product response may have changed; try again later.",
    );
  }

  const name = itemName(source, id);
  const priceRial = asNumber(source.price) ?? 0;
  const okRial = asNumber(source.okPrice) ?? 0;
  const sellingRial = okRial > 0 && (priceRial === 0 || okRial <= priceRial) ? okRial : priceRial;
  const priceToman = Math.round(sellingRial / 10);
  const previousToman =
    priceRial > sellingRial && priceRial > 0 ? Math.round(priceRial / 10) : null;
  const discount = asNumber(source.discountPercent);

  const images = (asArray(source.images) ?? [])
    .map((value) => asString(value))
    .filter((value): value is string => value !== undefined);
  const imageUrl = asString(source.imageUrl) ?? images[0] ?? null;
  if (images.length === 0 && imageUrl !== null) {
    images.push(imageUrl);
  }

  return {
    id,
    name,
    brand: asString(source.brandName) ?? null,
    category: asString(source.categoryName) ?? null,
    price_toman: priceToman,
    previous_price_toman: previousToman,
    discount_percent:
      discount ??
      (previousToman === null || priceToman === 0
        ? 0
        : Math.round((1 - priceToman / previousToman) * 100)),
    available: availability(source, sellingRial),
    quantity: asNumber(source.quantity) ?? null,
    image_url: imageUrl,
    url: productUrl(id, name),
    store_id: asNumber(source.storeId) ?? options.storeId,
    source: options.source,
    retrieved_at: options.retrievedAt,
    description: asString(source.description) ?? null,
    images,
    store_name: asString(source.storeName) ?? null,
  };
}

function findProductArray(
  body: unknown,
): { items: unknown[]; total: number | undefined } | undefined {
  const top = asObject(body);
  if (top === undefined) {
    return undefined;
  }
  const data = asObject(top.data);
  const candidates: Array<unknown[] | undefined> = [
    asArray(top.data),
    asArray(top.products),
    asArray(data?.products),
    asArray(top.result),
    asArray(data?.result),
    asArray(top.items),
    asArray(data?.items),
    asArray(top.searchResults),
    asArray(data?.searchResults),
  ];

  const entities = asArray(top.entities) ?? asArray(data?.entities);
  if (entities !== undefined) {
    const flattened: unknown[] = [];
    for (const entity of entities) {
      const object = asObject(entity);
      const products = asArray(object?.products);
      if (products !== undefined) {
        flattened.push(...products);
      }
    }
    candidates.push(flattened);
  }

  const items = candidates.find((candidate) => candidate !== undefined);
  if (items === undefined) {
    return undefined;
  }
  return {
    items,
    total:
      asNumber(top.totalCount) ??
      asNumber(top.total) ??
      asNumber(data?.totalCount) ??
      asNumber(data?.total),
  };
}

function summaryFromSearchItem(
  item: unknown,
  options: { storeId: number | null; source: string; retrievedAt: string },
): ProductSummary | undefined {
  const object = asObject(item);
  if (object === undefined) {
    return undefined;
  }
  const id = asNumber(object.id) ?? asNumber(object.productId) ?? asNumber(object.catalogId);
  if (id === undefined) {
    return undefined;
  }
  const name = itemName(object, id);
  const priceRial = asNumber(object.price) ?? 0;
  const okRial = asNumber(object.okPrice) ?? 0;
  const sellingRial = okRial > 0 && (priceRial === 0 || okRial <= priceRial) ? okRial : priceRial;
  const priceToman = Math.round(sellingRial / 10);
  const previousToman =
    priceRial > sellingRial && priceRial > 0 ? Math.round(priceRial / 10) : null;
  const discount = asNumber(object.discountPercent);

  return {
    id,
    name,
    brand: asString(object.brandName) ?? null,
    category: asString(object.categoryName) ?? null,
    price_toman: priceToman,
    previous_price_toman: previousToman,
    discount_percent:
      discount ??
      (previousToman === null || priceToman === 0
        ? 0
        : Math.round((1 - priceToman / previousToman) * 100)),
    available: availability(object, sellingRial),
    quantity: asNumber(object.quantity) ?? null,
    image_url: asString(object.imageUrl) ?? asString(asArray(object.images)?.[0]) ?? null,
    url: productUrl(id, name),
    store_id: asNumber(object.storeId) ?? options.storeId,
    source: options.source,
    retrieved_at: options.retrievedAt,
  };
}

interface CartGroup {
  storeId: number | null;
  items: unknown[];
}

function findCartGroups(body: unknown): CartGroup[] | undefined {
  const top = asObject(body);
  const data = asObject(top?.data);
  const candidates: Array<unknown[] | undefined> = [
    asArray(top?.result),
    asArray(data?.result),
    asArray(top?.data),
    asArray(top?.items),
    asArray(data?.items),
  ];
  const entries = candidates.find((candidate) => candidate !== undefined);
  if (entries === undefined) {
    return undefined;
  }

  const groups: CartGroup[] = [];
  for (const entry of entries) {
    const object = asObject(entry);
    if (object !== undefined && asArray(object.items) !== undefined) {
      groups.push({
        storeId: asNumber(object.storeId) ?? null,
        items: asArray(object.items) ?? [],
      });
      continue;
    }
    // Some responses may be a flat list of cart lines.
    groups.push({ storeId: asNumber(object?.storeId) ?? null, items: [entry] });
  }
  return groups;
}

function cartItemFromLine(line: unknown): CartItem | undefined {
  const object = asObject(line);
  if (object === undefined) {
    return undefined;
  }
  const productId = asNumber(object.productId) ?? asNumber(object.id);
  if (productId === undefined) {
    return undefined;
  }
  const quantity = asNumber(object.quantity) ?? 1;
  const priceRial =
    asNumber(object.okPrice) ??
    asNumber(object.price) ??
    asNumber(object.unitPrice) ??
    asNumber(object.priceValue) ??
    0;
  const unit = Math.round(priceRial / 10);
  return {
    product_id: productId,
    name: itemName(object, productId),
    quantity,
    unit_price_toman: unit,
    line_total_toman: unit * quantity,
    available: availability(object, priceRial),
    image_url: asString(object.imageUrl) ?? asString(object.image) ?? null,
  };
}

export class RealOkalaAdapter implements OkalaAdapter {
  readonly name = "real" as const;
  readonly experimental = true;

  constructor(private readonly client: OkalaClient) {}

  isLoggedIn(): boolean {
    return this.client.isLoggedIn();
  }

  account(): AdapterIdentity | null {
    const who = this.client.whoami();
    return who.account === null ? null : { id_masked: who.account.id_masked };
  }

  session(): AdapterSession | null {
    return this.client.whoami().session;
  }

  async login(): Promise<void> {
    throw new OkalaError(
      "unauthorized",
      "The real Okala backend signs in through a browser window. Call okala_login instead.",
    );
  }

  async logout(): Promise<void> {
    this.client.logout();
  }

  async searchProducts(
    query: string,
    options: { page?: number; storeId?: number } = {},
  ): Promise<SearchResult> {
    const storeId = this.requireStoreId(options.storeId);
    const retrievedAt = new Date().toISOString();
    const params = new URLSearchParams({
      q: query,
      Page: String(options.page ?? 1),
      s: "0",
    });
    const source = `api:${SEARCH_PATH}`;
    const body = await this.client.get(`${SEARCH_PATH}/${storeId}?${params.toString()}`);
    const found = findProductArray(body);
    if (found === undefined) {
      throw new OkalaError(
        "invalid_response",
        "Okala's search response did not contain a product list. The real search endpoint is experimental " +
          "and its response shape is unverified. Nothing was changed; try again later or use the Okala website.",
      );
    }
    const products = found.items
      .map((item) => summaryFromSearchItem(item, { storeId, source, retrievedAt }))
      .filter((item): item is ProductSummary => item !== undefined);
    if (products.length === 0 && found.items.length > 0) {
      throw new OkalaError(
        "invalid_response",
        "Okala's search response contained items this experimental adapter could not read. " +
          "Nothing was changed; try again later or use the Okala website.",
      );
    }
    const total = found.total ?? products.length;
    const pageSize = 20;
    return {
      query,
      page: options.page ?? 1,
      products,
      total,
      total_pages: Math.max(1, Math.ceil(total / pageSize)),
      source,
      retrieved_at: retrievedAt,
    };
  }

  async getProduct(productId: number, options: { storeId?: number } = {}): Promise<ProductDetail> {
    const retrievedAt = new Date().toISOString();
    const storeId = this.resolveStoreId(options.storeId);
    const source = `api:${PDP_PATH}`;

    if (storeId !== undefined) {
      const body = await this.client.getPublic(`${PDP_PATH}?sId=${storeId}&pId=${productId}`);
      const object = asObject(body);
      if (object === undefined) {
        throw new OkalaError(
          "invalid_response",
          "Okala returned an unexpected product response. The public product API may have changed; try again later.",
        );
      }
      return parseProduct(object, { storeId, source, retrievedAt });
    }

    const lat = asNumber(process.env.OKALA_LAT);
    const lon = asNumber(process.env.OKALA_LON);
    if (lat !== undefined && lon !== undefined) {
      const body = await this.client.getPublic(
        `${PDP_NEARBY_PATH}?pId=${productId}&lat=${lat}&lon=${lon}`,
      );
      const object = asObject(body);
      if (object === undefined) {
        throw new OkalaError(
          "invalid_response",
          "Okala returned an unexpected product response. The public product API may have changed; try again later.",
        );
      }
      return parseProduct(object, { storeId: null, source: `api:${PDP_NEARBY_PATH}`, retrievedAt });
    }

    throw new OkalaError(
      "invalid_response",
      "No Okala store is selected. Set OKALA_STORE_ID to the store id from Okala (for example the number in " +
        "a store URL), or set OKALA_LAT and OKALA_LON, then try again. The public product endpoint needs one of them.",
    );
  }

  async getCart(options: { storeId?: number } = {}): Promise<Cart> {
    const storeId = this.requireStoreId(options.storeId);
    const retrievedAt = new Date().toISOString();
    const body = await this.client.post(CART_PATH, this.cartRequestBody(storeId));
    return this.parseCart(body, storeId, `api:${CART_PATH}`, retrievedAt);
  }

  async addToCart(
    productId: number,
    quantity: number,
    options: { storeId?: number } = {},
  ): Promise<Cart> {
    const storeId = this.requireStoreId(options.storeId);
    await this.client.post(ADD_TO_CART_PATH, {
      StoreId: storeId,
      ProductId: productId,
      Quantity: quantity,
    });

    let cart: Cart;
    try {
      cart = await this.getCart({ storeId });
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new OkalaError(
        "network_error",
        "Okala accepted the add-to-cart request but the cart could not be re-read, so this server cannot confirm " +
          `the change. Check the Okala app before trying again. Do not retry automatically. (${detail})`,
        { maybeCompleted: true },
      );
    }

    const line = cart.items.find((item) => item.product_id === productId);
    if (line === undefined) {
      throw new OkalaError(
        "invalid_response",
        "Okala accepted the add-to-cart request but the product is not in the cart. The experimental add " +
          "payload may be wrong. Check the Okala app before trying again; do not retry automatically.",
        { maybeCompleted: true },
      );
    }
    return cart;
  }

  async placeOrder(): Promise<PlacedOrder> {
    throw new OkalaError(
      "unverified",
      "The real Okala order endpoint (pinta/v3/Orders/<cartId>/Temp) is unverified and this server refuses to " +
        "submit a real order. Nothing was ordered. Use OKALA_BACKEND=mock to test ordering, or place the order " +
        "in the Okala app.",
    );
  }

  private cartRequestBody(storeId: number): Record<string, unknown> {
    const body: Record<string, unknown> = {
      storeIds: [storeId],
      isFromCartPage: false,
      cartDetails: true,
    };
    const lat = asNumber(process.env.OKALA_LAT);
    const lon = asNumber(process.env.OKALA_LON);
    if (lat !== undefined && lon !== undefined) {
      body.lat = lat;
      body.long = lon;
    }
    return body;
  }

  private parseCart(body: unknown, storeId: number, source: string, retrievedAt: string): Cart {
    const groups = findCartGroups(body);
    if (groups === undefined) {
      throw new OkalaError(
        "invalid_response",
        "Okala's cart response did not contain a cart list. The real cart endpoint is experimental and its " +
          "response shape is unverified. Nothing was changed; check the Okala app.",
      );
    }

    const items: CartItem[] = [];
    for (const group of groups) {
      for (const line of group.items) {
        const item = cartItemFromLine(line);
        if (item !== undefined) {
          items.push(item);
        }
      }
    }

    const subtotal = items.reduce((sum, item) => sum + item.line_total_toman, 0);
    return {
      items,
      item_count: items.reduce((sum, item) => sum + item.quantity, 0),
      subtotal_toman: subtotal,
      delivery_toman: 0,
      total_toman: subtotal,
      store_id: storeId,
      source,
      retrieved_at: retrievedAt,
    };
  }

  /** Per-tool store id first, then OKALA_STORE_ID (read at call time). */
  private resolveStoreId(explicit: number | undefined): number | undefined {
    if (explicit !== undefined) {
      if (!Number.isInteger(explicit) || explicit <= 0) {
        throw new OkalaError(
          "invalid_response",
          "store_id must be a positive whole number. Nothing was changed.",
        );
      }
      return explicit;
    }
    return positiveInt(process.env.OKALA_STORE_ID);
  }

  private requireStoreId(explicit: number | undefined): number {
    const storeId = this.resolveStoreId(explicit);
    if (storeId === undefined) {
      throw new OkalaError(
        "invalid_response",
        "No Okala store is selected. Set OKALA_STORE_ID to the store id from Okala (for example the number in " +
          "a store URL), or pass store_id, then try again.",
      );
    }
    return storeId;
  }
}
