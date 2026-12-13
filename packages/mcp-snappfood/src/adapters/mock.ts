import { randomUUID } from "node:crypto";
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
 * A simulated Snappfood. Search, menus, carts and orders all work end to end
 * in memory. Restaurant names, prices and the saved address are fictional.
 * Nothing real happens: no browser opens, no account is used, no food is
 * ordered.
 */

const DELIVERY_FEE_TOMAN = 15_000;
const DEFAULT_ETA_MINUTES = 35;
const MAX_ITEM_COUNT = 20;

interface MockVendor {
  restaurant: Restaurant;
  menu: Menu;
}

const PIZZA: MockVendor = {
  restaurant: {
    vendorCode: "mock-pizza",
    title: "پیتزا ونک (نمونه)",
    description: "پیتزا، برگر، سیب‌زمینی، نوشیدنی",
    rating: 8.6,
    address: "خیابان نمونه، کوچه آزمایشی، پلاک ۱ (آدرس ساختگی)",
    isOpen: true,
    deliveryFeeToman: DELIVERY_FEE_TOMAN,
    minOrderToman: 100_000,
  },
  menu: {
    vendorCode: "mock-pizza",
    title: "پیتزا ونک (نمونه)",
    categories: [
      {
        id: "pizza",
        title: "پیتزا",
        products: [
          product("margherita", "پیتزا مارگاریتا", 185_000, 15_000),
          product("pepperoni", "پیتزا پپرونی", 245_000, 0),
          product("veggie", "پیتزا سبزیجات", 205_000, 10_000),
        ],
      },
      {
        id: "sides",
        title: "پیش‌غذا و نوشیدنی",
        products: [
          product("fries", "سیب‌زمینی سرخ‌کرده", 85_000, 0),
          product("coke", "نوشابه قوطی", 25_000, 0),
        ],
      },
    ],
  },
};

const KABAB: MockVendor = {
  restaurant: {
    vendorCode: "mock-kabab",
    title: "چلوکباب نمونه",
    description: "چلوکباب، جوجه کباب، دوغ",
    rating: 8.2,
    address: "میدان نمونه، خیابان آزمایشی، پلاک ۲ (آدرس ساختگی)",
    isOpen: true,
    deliveryFeeToman: 0,
    minOrderToman: 150_000,
  },
  menu: {
    vendorCode: "mock-kabab",
    title: "چلوکباب نمونه",
    categories: [
      {
        id: "kabab",
        title: "کباب",
        products: [
          product("koobideh", "چلوکباب کوبیده", 320_000, 20_000),
          product("joojeh", "چلو جوجه کباب", 380_000, 0),
          product("barg", "چلوکباب برگ", 520_000, 0),
        ],
      },
      {
        id: "drinks",
        title: "نوشیدنی",
        products: [product("doogh", "دوغ", 35_000, 0)],
      },
    ],
  },
};

const BURGER: MockVendor = {
  restaurant: {
    vendorCode: "mock-burger",
    title: "برگر آزمایشی",
    description: "برگر، سیب‌زمینی، نوشیدنی",
    rating: 7.9,
    address: "بلوار نمونه، پلاک ۳ (آدرس ساختگی)",
    isOpen: true,
    deliveryFeeToman: DELIVERY_FEE_TOMAN,
    minOrderToman: 80_000,
  },
  menu: {
    vendorCode: "mock-burger",
    title: "برگر آزمایشی",
    categories: [
      {
        id: "burgers",
        title: "برگر",
        products: [
          product("cheese", "چیزبرگر", 210_000, 0),
          product("double", "دوبل برگر", 290_000, 25_000),
          product("mushroom", "برگر قارچ", 235_000, 0),
        ],
      },
      {
        id: "sides",
        title: "کنار غذا",
        products: [product("fries", "سیب‌زمینی", 75_000, 0)],
      },
    ],
  },
};

const SALAD: MockVendor = {
  restaurant: {
    vendorCode: "mock-salad",
    title: "سالاد بار نمونه",
    description: "سالاد، پیش‌غذا",
    rating: 8.8,
    address: "خیابان نمونه، پلاک ۴ (آدرس ساختگی)",
    isOpen: false,
    deliveryFeeToman: DELIVERY_FEE_TOMAN,
    minOrderToman: 60_000,
  },
  menu: {
    vendorCode: "mock-salad",
    title: "سالاد بار نمونه",
    categories: [
      {
        id: "salads",
        title: "سالاد",
        products: [
          product("caesar", "سالاد سزار", 190_000, 0),
          product("greek", "سالاد یونانی", 175_000, 0),
        ],
      },
    ],
  },
};

const VENDORS: MockVendor[] = [PIZZA, KABAB, BURGER, SALAD];

export interface MockOptions {
  /** Start signed in? Default true, so the mock works out of the box. */
  loggedIn?: boolean;
  now?: () => number;
  random?: () => number;
}

export class MockSnappfoodAdapter implements SnappfoodAdapter {
  readonly name = "mock" as const;
  readonly experimental = false;
  private readonly now: () => number;
  private readonly random: () => number;
  private loggedIn: boolean;
  private readonly orders: Order[] = [];

  constructor(options: MockOptions = {}) {
    this.loggedIn = options.loggedIn ?? true;
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
  }

  isLoggedIn(): boolean {
    return this.loggedIn;
  }

  loginInfo(): { loggedIn: boolean; phoneMasked?: string } {
    return {
      loggedIn: this.loggedIn,
      ...(this.loggedIn && { phoneMasked: "0912****000" }),
    };
  }

  async login(): Promise<void> {
    this.loggedIn = true;
  }

  async logout(): Promise<void> {
    this.loggedIn = false;
    this.orders.length = 0;
  }

  async searchRestaurants(input: SearchInput): Promise<Restaurant[]> {
    this.requireLogin();
    const needle = input.query.trim().toLowerCase();
    const matches = VENDORS.map((vendor) => vendor.restaurant).filter((restaurant) => {
      if (needle === "") return true;
      const haystack = [
        restaurant.title,
        restaurant.description ?? "",
        restaurant.address ?? "",
        restaurant.vendorCode,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
    return matches.slice(0, input.limit);
  }

  async getMenu(vendorCode: string): Promise<Menu> {
    this.requireLogin();
    const vendor = this.findVendor(vendorCode);
    return {
      vendorCode: vendor.menu.vendorCode,
      title: vendor.menu.title,
      categories: vendor.menu.categories.map((category) => ({
        id: category.id,
        title: category.title,
        products: category.products.map((product) => ({ ...product })),
      })),
    };
  }

  async createCart(input: CreateCartInput): Promise<CartDraft> {
    this.requireLogin();
    if (input.items.length === 0) {
      throw new Error("The cart is empty. Pass at least one item from snappfood_get_menu.");
    }
    const vendor = this.findVendor(input.vendorCode);
    if (!vendor.restaurant.isOpen) {
      throw new Error(`${vendor.restaurant.title} is closed right now. Pick an open restaurant.`);
    }
    const lines: CartLine[] = input.items.map((item) => {
      const product = this.findProduct(vendor.menu, item.variation_id);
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
    const deliveryFeeToman = vendor.restaurant.deliveryFeeToman ?? 0;
    const totalToman = subtotalToman + deliveryFeeToman;
    return {
      vendorCode: vendor.restaurant.vendorCode,
      vendorTitle: vendor.restaurant.title,
      items: lines,
      subtotalToman,
      deliveryFeeToman,
      packagingToman: 0,
      totalToman,
      addressLabel: "Mock saved address (آدرس ساختگی)",
      addressId: input.addressId ?? "mock-address",
      ...(input.deliveryNote !== undefined && { deliveryNote: input.deliveryNote }),
      backendRef: { mock: true },
    };
  }

  async placeOrder(draft: CartDraft): Promise<Order> {
    this.requireLogin();
    if (draft.items.length === 0) {
      throw new Error("The cart is empty. Nothing was ordered.");
    }
    const order: Order = {
      orderId: `ord_mock_${randomUUID().slice(0, 8)}`,
      status: "confirmed",
      vendorCode: draft.vendorCode,
      vendorTitle: draft.vendorTitle,
      totalToman: draft.totalToman,
      itemCount: draft.items.reduce((sum, line) => sum + line.count, 0),
      placedAt: new Date(this.now()).toISOString(),
      etaMinutes: DEFAULT_ETA_MINUTES + Math.floor(this.random() * 11),
    };
    this.orders.push(order);
    return order;
  }

  /** Mock-only history, used by tests and future read tools. */
  listOrders(): Order[] {
    return this.orders.map((order) => ({ ...order }));
  }

  private findVendor(vendorCode: string): MockVendor {
    const vendor = VENDORS.find((item) => item.restaurant.vendorCode === vendorCode);
    if (vendor === undefined) {
      throw new Error(
        `Unknown restaurant "${vendorCode}". Use snappfood_search_restaurants to get a vendor_code.`,
      );
    }
    return vendor;
  }

  private findProduct(menu: Menu, variationId: string): MenuProduct {
    for (const category of menu.categories) {
      const product = category.products.find((item) => item.variationId === variationId);
      if (product !== undefined) return product;
    }
    const available = menu.categories
      .flatMap((category: MenuCategory) => category.products.map((item) => item.variationId))
      .slice(0, 20);
    throw new Error(
      `Unknown item "${variationId}" for ${menu.title}. Call snappfood_get_menu and use one of: ${available.join(", ")}.`,
    );
  }

  private requireLogin(): void {
    if (!this.loggedIn) {
      throw new Error("Not signed in to Snappfood. Call snappfood_login first.");
    }
  }
}

function product(
  variationId: string,
  title: string,
  priceToman: number,
  discountToman: number,
): MenuProduct {
  return {
    variationId,
    title,
    priceToman,
    discountToman,
    finalPriceToman: Math.max(0, priceToman - discountToman),
    isAvailable: true,
  };
}

function normaliseCount(count: number | undefined): number {
  const value = count ?? 1;
  if (!Number.isInteger(value) || value < 1 || value > MAX_ITEM_COUNT) {
    throw new Error(`Item count must be a whole number from 1 to ${MAX_ITEM_COUNT}.`);
  }
  return value;
}
