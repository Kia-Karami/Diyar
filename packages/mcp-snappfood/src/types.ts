/** A restaurant result from search. Addresses here are public business listings. */
export interface Restaurant {
  vendorCode: string;
  title: string;
  description?: string;
  /** Snappfood's 0-10 score, the unit its own web app shows. */
  rating?: number | null;
  address?: string;
  isOpen: boolean;
  deliveryFeeToman?: number;
  minOrderToman?: number;
  logoUrl?: string;
}

/** One selectable menu variation. Snappfood orders are placed by variation id. */
export interface MenuProduct {
  variationId: string;
  productId?: string;
  title: string;
  description?: string;
  priceToman: number;
  discountToman: number;
  finalPriceToman: number;
  isAvailable: boolean;
  imageUrl?: string;
}

export interface MenuCategory {
  id: string;
  title: string;
  products: MenuProduct[];
}

export interface Menu {
  vendorCode: string;
  title: string;
  categories: MenuCategory[];
}

export interface CartItemInput {
  variation_id: string;
  count?: number;
  topping_ids?: string[];
}

export interface CartLine {
  variationId: string;
  title: string;
  count: number;
  unitPriceToman: number;
  lineTotalToman: number;
}

/** What the user is about to buy. The server stores this behind a cart token. */
export interface CartDraft {
  vendorCode: string;
  vendorTitle: string;
  items: CartLine[];
  subtotalToman: number;
  deliveryFeeToman: number;
  packagingToman: number;
  totalToman: number;
  /** A label safe to show: never the user's full delivery address. */
  addressLabel: string;
  addressId?: string;
  deliveryNote?: string;
  /** Backend-only data (for example a real basket id); never shown to the model. */
  backendRef?: Record<string, unknown>;
}

export type OrderStatus = "placed" | "confirmed" | "unknown";

export interface Order {
  orderId: string;
  status: OrderStatus;
  vendorCode: string;
  vendorTitle: string;
  totalToman: number;
  itemCount: number;
  placedAt: string;
  etaMinutes?: number;
  trackingUrl?: string;
}

export interface LoginInfo {
  loggedIn: boolean;
  phoneMasked?: string;
  since?: string;
}

export interface SearchInput {
  query: string;
  lat: number;
  lng: number;
  limit: number;
}

export interface CreateCartInput {
  vendorCode: string;
  items: CartItemInput[];
  addressId?: string;
  deliveryNote?: string;
}
