import { randomUUID } from "node:crypto";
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
 * A fake Okala that behaves like the real grocery store: a small Persian
 * catalog, a simulated sign-in, an in-memory cart with a delivery fee, and an
 * order that clears the cart. Nothing here talks to Okala.
 */

interface MockProduct {
  id: number;
  name: string;
  name_en: string;
  brand: string;
  category: string;
  price_toman: number;
  previous_price_toman: number | null;
  discount_percent: number;
  available: boolean;
  stock: number;
  image_url: string | null;
  description: string;
}

const CATALOG: MockProduct[] = [
  {
    id: 1001,
    name: "شیر پرچرب میهن ۱ لیتری",
    name_en: "Mihan full-fat milk 1L",
    brand: "میهن",
    category: "لبنیات",
    price_toman: 42_000,
    previous_price_toman: 45_000,
    discount_percent: 7,
    available: true,
    stock: 40,
    image_url: "https://example.invalid/okala/milk-mihan.jpg",
    description: "شیر پرچرب تازه، ۱ لیتر، مناسب مصرف روزانه.",
  },
  {
    id: 1002,
    name: "نان سنگک تازه",
    name_en: "Fresh sangak bread",
    brand: "نانوایی",
    category: "نان و شیرینی",
    price_toman: 15_000,
    previous_price_toman: null,
    discount_percent: 0,
    available: true,
    stock: 25,
    image_url: "https://example.invalid/okala/sangak.jpg",
    description: "نان سنگک تازه پخته‌شده در روز.",
  },
  {
    id: 1003,
    name: "تخم‌مرغ ۲۰ عددی",
    name_en: "Eggs 20 pack",
    brand: "تلاونگ",
    category: "لبنیات",
    price_toman: 98_000,
    previous_price_toman: null,
    discount_percent: 0,
    available: true,
    stock: 18,
    image_url: "https://example.invalid/okala/eggs.jpg",
    description: "تخم‌مرغ تازه، بسته ۲۰ عددی.",
  },
  {
    id: 1004,
    name: "برنج ایرانی هاشمی ۵ کیلوگرم",
    name_en: "Iranian Hashemi rice 5kg",
    brand: "گلستان",
    category: "مواد غذایی",
    price_toman: 890_000,
    previous_price_toman: 950_000,
    discount_percent: 6,
    available: true,
    stock: 10,
    image_url: "https://example.invalid/okala/rice.jpg",
    description: "برنج ایرانی هاشمی درجه یک، بسته ۵ کیلوگرمی.",
  },
  {
    id: 1005,
    name: "روغن مایع آفتابگردان ۱.۸ لیتری",
    name_en: "Sunflower oil 1.8L",
    brand: "غبشه",
    category: "مواد غذایی",
    price_toman: 185_000,
    previous_price_toman: null,
    discount_percent: 0,
    available: true,
    stock: 22,
    image_url: "https://example.invalid/okala/oil.jpg",
    description: "روغن مایع آفتابگردان مناسب پخت‌وپز.",
  },
  {
    id: 1006,
    name: "ماست پرچرب کاله ۱.۵ کیلوگرم",
    name_en: "Kalleh full-fat yogurt 1.5kg",
    brand: "کاله",
    category: "لبنیات",
    price_toman: 78_000,
    previous_price_toman: null,
    discount_percent: 0,
    available: true,
    stock: 15,
    image_url: "https://example.invalid/okala/yogurt.jpg",
    description: "ماست پرچرب کاله، بسته ۱.۵ کیلوگرمی.",
  },
  {
    id: 1007,
    name: "پنیر سفید صبحانه ۴۰۰ گرم",
    name_en: "White breakfast cheese 400g",
    brand: "صبحانه",
    category: "لبنیات",
    price_toman: 65_000,
    previous_price_toman: 72_000,
    discount_percent: 10,
    available: true,
    stock: 12,
    image_url: "https://example.invalid/okala/cheese.jpg",
    description: "پنیر سفید صبحانه، بسته ۴۰۰ گرمی.",
  },
  {
    id: 1008,
    name: "سیب قرمز ۱ کیلوگرم",
    name_en: "Red apple 1kg",
    brand: "میوه تازه",
    category: "میوه و سبزیجات",
    price_toman: 55_000,
    previous_price_toman: null,
    discount_percent: 0,
    available: true,
    stock: 30,
    image_url: "https://example.invalid/okala/apple.jpg",
    description: "سیب قرمز تازه، وزن حدود ۱ کیلوگرم.",
  },
  {
    id: 1009,
    name: "موز ۱ کیلوگرم",
    name_en: "Banana 1kg",
    brand: "میوه تازه",
    category: "میوه و سبزیجات",
    price_toman: 89_000,
    previous_price_toman: null,
    discount_percent: 0,
    available: false,
    stock: 0,
    image_url: "https://example.invalid/okala/banana.jpg",
    description: "موز تازه؛ فعلاً موجود نیست.",
  },
  {
    id: 1010,
    name: "گوجه‌فرنگی ۱ کیلوگرم",
    name_en: "Tomato 1kg",
    brand: "میوه تازه",
    category: "میوه و سبزیجات",
    price_toman: 32_000,
    previous_price_toman: null,
    discount_percent: 0,
    available: true,
    stock: 35,
    image_url: "https://example.invalid/okala/tomato.jpg",
    description: "گوجه‌فرنگی تازه، وزن حدود ۱ کیلوگرم.",
  },
  {
    id: 1011,
    name: "مرغ تازه ۱ کیلوگرم",
    name_en: "Fresh chicken 1kg",
    brand: "پروتئین",
    category: "گوشت و مرغ",
    price_toman: 145_000,
    previous_price_toman: null,
    discount_percent: 0,
    available: true,
    stock: 8,
    image_url: "https://example.invalid/okala/chicken.jpg",
    description: "مرغ تازه کامل، وزن حدود ۱ کیلوگرم.",
  },
  {
    id: 1012,
    name: "چای کیسه‌ای گلستان ۱۰۰ عددی",
    name_en: "Golestan tea bags 100",
    brand: "گلستان",
    category: "نوشیدنی",
    price_toman: 120_000,
    previous_price_toman: 135_000,
    discount_percent: 11,
    available: true,
    stock: 20,
    image_url: "https://example.invalid/okala/tea.jpg",
    description: "چای کیسه‌ای گلستان، بسته ۱۰۰ عددی.",
  },
  {
    id: 1013,
    name: "قهوه فوری نسکافه ۲۰۰ گرم",
    name_en: "Nescafe instant coffee 200g",
    brand: "نسکافه",
    category: "نوشیدنی",
    price_toman: 210_000,
    previous_price_toman: null,
    discount_percent: 0,
    available: true,
    stock: 9,
    image_url: "https://example.invalid/okala/coffee.jpg",
    description: "قهوه فوری نسکافه، شیشه ۲۰۰ گرمی.",
  },
  {
    id: 1014,
    name: "مایع ظرفشویی فیری ۱ لیتری",
    name_en: "Fairy dish soap 1L",
    brand: "فیری",
    category: "نظافت خانه",
    price_toman: 68_000,
    previous_price_toman: 75_000,
    discount_percent: 9,
    available: true,
    stock: 16,
    image_url: "https://example.invalid/okala/dish-soap.jpg",
    description: "مایع ظرفشویی فیری، بطری ۱ لیتری.",
  },
];

const PAGE_SIZE = 10;
const DELIVERY_TOMAN = 19_000;
const MAX_QUANTITY = 99;

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/‌/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function productUrl(product: MockProduct): string {
  return `https://www.okala.com/product/${product.id}/${encodeURIComponent(product.name)}`;
}

function summary(product: MockProduct, retrievedAt = new Date().toISOString()): ProductSummary {
  return {
    id: product.id,
    name: product.name,
    brand: product.brand,
    category: product.category,
    price_toman: product.price_toman,
    previous_price_toman: product.previous_price_toman,
    discount_percent: product.discount_percent,
    available: product.available,
    quantity: product.stock,
    image_url: product.image_url,
    url: productUrl(product),
    store_id: null,
    source: "mock:okala-catalog",
    retrieved_at: retrievedAt,
  };
}

function detail(product: MockProduct): ProductDetail {
  return {
    ...summary(product),
    description: product.description,
    images: product.image_url === null ? [] : [product.image_url],
    store_name: "Mock Okala store",
  };
}

function cartItem(product: MockProduct, quantity: number): CartItem {
  return {
    product_id: product.id,
    name: product.name,
    quantity,
    unit_price_toman: product.price_toman,
    line_total_toman: product.price_toman * quantity,
    available: product.available,
    image_url: product.image_url,
  };
}

export class MockOkalaAdapter implements OkalaAdapter {
  readonly name = "mock" as const;
  readonly experimental = false;

  private loggedIn = false;
  private signedInAt: string | null = null;
  private readonly cart = new Map<number, number>();

  isLoggedIn(): boolean {
    return this.loggedIn;
  }

  account(): AdapterIdentity | null {
    return this.loggedIn ? { id_masked: "mock-user", simulated: true } : null;
  }

  session(): AdapterSession | null {
    return this.loggedIn && this.signedInAt !== null
      ? { saved_at: this.signedInAt, expires_at: null }
      : null;
  }

  async login(): Promise<void> {
    this.loggedIn = true;
    this.signedInAt = new Date().toISOString();
  }

  async logout(): Promise<void> {
    this.loggedIn = false;
    this.signedInAt = null;
    this.cart.clear();
  }

  async searchProducts(
    query: string,
    options: { page?: number; storeId?: number } = {},
  ): Promise<SearchResult> {
    const retrievedAt = new Date().toISOString();
    const tokens = normalize(query)
      .split(" ")
      .filter((token) => token.length > 0);
    const matches =
      tokens.length === 0
        ? CATALOG
        : CATALOG.filter((product) => {
            const haystack = normalize(
              [product.name, product.name_en, product.brand, product.category].join(" "),
            );
            return tokens.every((token) => haystack.includes(token));
          });

    const page = options.page ?? 1;
    const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
    const start = (page - 1) * PAGE_SIZE;
    return {
      query,
      page,
      products: matches
        .slice(start, start + PAGE_SIZE)
        .map((product) => summary(product, retrievedAt)),
      total: matches.length,
      total_pages: totalPages,
      source: "mock:okala-catalog",
      retrieved_at: retrievedAt,
    };
  }

  async getProduct(productId: number): Promise<ProductDetail> {
    const product = CATALOG.find((item) => item.id === productId);
    if (product === undefined) {
      throw new Error(
        `No Okala product with id ${productId} in the mock catalog. Call okala_search_products first.`,
      );
    }
    return detail(product);
  }

  async getCart(): Promise<Cart> {
    this.requireLogin();
    return this.buildCart();
  }

  async addToCart(productId: number, quantity: number): Promise<Cart> {
    this.requireLogin();
    const product = CATALOG.find((item) => item.id === productId);
    if (product === undefined) {
      throw new Error(
        `No Okala product with id ${productId} in the mock catalog. Call okala_search_products first.`,
      );
    }
    if (!product.available || product.stock <= 0) {
      throw new Error(`"${product.name}" is out of stock in the mock catalog. Nothing was added.`);
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      throw new Error(
        `Quantity must be a whole number from 1 to ${MAX_QUANTITY}. Nothing was added.`,
      );
    }
    const current = this.cart.get(productId) ?? 0;
    this.cart.set(productId, Math.min(MAX_QUANTITY, current + quantity));
    return this.buildCart();
  }

  async placeOrder(cart: Cart): Promise<PlacedOrder> {
    this.requireLogin();
    if (cart.items.length === 0) {
      throw new Error("The mock cart is empty. Add a product with okala_cart_add first.");
    }
    const placedAt = new Date().toISOString();
    const order: PlacedOrder = {
      order_id: `OKM-${randomUUID().slice(0, 8).toUpperCase()}`,
      status: "placed (simulated)",
      total_toman: cart.total_toman,
      item_count: cart.item_count,
      items: cart.items.map((item) => ({ ...item })),
      placed_at: placedAt,
      backend: "mock",
      simulated: true,
      source: "mock:okala-order",
    };
    this.cart.clear();
    return order;
  }

  private requireLogin(): void {
    if (!this.loggedIn) {
      throw new Error(
        "Not signed in to Okala (mock backend). Call okala_login first; mock sign-in is simulated and nothing real happens.",
      );
    }
  }

  private buildCart(): Cart {
    const retrievedAt = new Date().toISOString();
    const items: CartItem[] = [];
    for (const [productId, quantity] of this.cart) {
      const product = CATALOG.find((item) => item.id === productId);
      if (product !== undefined && quantity > 0) {
        items.push(cartItem(product, quantity));
      }
    }
    const subtotal = items.reduce((sum, item) => sum + item.line_total_toman, 0);
    return {
      items,
      item_count: items.reduce((sum, item) => sum + item.quantity, 0),
      subtotal_toman: subtotal,
      delivery_toman: items.length > 0 ? DELIVERY_TOMAN : 0,
      total_toman: subtotal + (items.length > 0 ? DELIVERY_TOMAN : 0),
      store_id: null,
      source: "mock:okala-cart",
      retrieved_at: retrievedAt,
    };
  }
}

/** Test helper: the mock catalog is fixed, so tests can assert on it. */
export function mockCatalog(): readonly ProductSummary[] {
  const retrievedAt = new Date(0).toISOString();
  return CATALOG.map((product) => summary(product, retrievedAt));
}
