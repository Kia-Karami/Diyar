export type Backend = "mock" | "real";

/** A product as returned by a search result. */
export interface ProductSummary {
  id: number;
  name: string;
  brand: string | null;
  category: string | null;
  /** Selling price in Toman. Okala's API reports Rial; the server divides by 10. */
  price_toman: number;
  previous_price_toman: number | null;
  discount_percent: number;
  available: boolean;
  quantity: number | null;
  image_url: string | null;
  url: string;
  store_id: number | null;
  source: string;
  retrieved_at: string;
}

/** One product with the extra detail the product page shows. */
export interface ProductDetail extends ProductSummary {
  description: string | null;
  images: string[];
  store_name: string | null;
}

export interface SearchResult {
  query: string;
  page: number;
  products: ProductSummary[];
  total: number;
  total_pages: number;
  source: string;
  retrieved_at: string;
}

export interface CartItem {
  product_id: number;
  name: string;
  quantity: number;
  unit_price_toman: number;
  line_total_toman: number;
  available: boolean;
  image_url: string | null;
}

export interface Cart {
  items: CartItem[];
  item_count: number;
  subtotal_toman: number;
  delivery_toman: number;
  total_toman: number;
  store_id: number | null;
  source: string;
  retrieved_at: string;
}

/** A cart snapshot plus the short-lived token that place_order requires. */
export interface CartView extends Cart {
  quote_token: string;
  expires_at: string;
}

export interface PlacedOrder {
  order_id: string;
  status: string;
  total_toman: number;
  item_count: number;
  items: CartItem[];
  placed_at: string;
  backend: Backend;
  simulated: boolean;
  source: string;
}

export interface AdapterIdentity {
  id_masked: string;
  simulated?: boolean;
}

export interface AdapterSession {
  saved_at: string;
  expires_at: string | null;
}

/** Everything the MCP tools need from Okala. The mock and real adapters both implement it. */
export interface OkalaAdapter {
  readonly name: Backend;
  readonly experimental: boolean;
  isLoggedIn(): boolean;
  account(): AdapterIdentity | null;
  session(): AdapterSession | null;
  /** Mock only: mark the simulated account as signed in. */
  login(): Promise<void>;
  logout(): Promise<void>;
  searchProducts(
    query: string,
    options?: { page?: number; storeId?: number },
  ): Promise<SearchResult>;
  getProduct(productId: number, options?: { storeId?: number }): Promise<ProductDetail>;
  getCart(options?: { storeId?: number }): Promise<Cart>;
  addToCart(productId: number, quantity: number, options?: { storeId?: number }): Promise<Cart>;
  /** Submits the snapshot as an order. The real adapter refuses: the endpoint is unverified. */
  placeOrder(cart: Cart): Promise<PlacedOrder>;
}
