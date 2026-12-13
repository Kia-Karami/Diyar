import { readFileSync } from "node:fs";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CACHE_TTL_MS,
  clearCache,
  cleanText,
  extractProductId,
  extractSellerIdentifier,
  getProduct,
  getSeller,
  listCategories,
  moneyFromRial,
  normalizeQuery,
  searchProducts,
  setCacheTtlForTests,
  setRetryDelaysForTests,
} from "../src/client.js";
import { registerBasalamTools } from "../src/tools.js";

function fixture<T>(name: string): T {
  const url = new URL(`./fixtures/${name}`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as T;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

interface RawSearch {
  meta: { count: number };
  products: Array<Record<string, unknown>>;
}

interface RawCategoryTree {
  data: Array<Record<string, unknown>>;
}

interface RawSellerList {
  data: Array<Record<string, unknown>>;
}

const searchFixture = fixture<RawSearch>("search.json");
const productFixture = fixture<Record<string, unknown>>("product.json");
const sellerByIdFixture = fixture<Record<string, unknown>>("seller-id.json");
const sellerByIdentifierFixture = fixture<RawSellerList>("seller-identifier.json");
const categoriesFixture = fixture<RawCategoryTree>("categories.json");

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  clearCache();
  setRetryDelaysForTests([0, 0]);
  setCacheTtlForTests(CACHE_TTL_MS);
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  clearCache();
  setRetryDelaysForTests([500, 1_500]);
  setCacheTtlForTests(CACHE_TTL_MS);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function calledUrl(index = 0): URL {
  const call = fetchMock.mock.calls[index];
  if (!call) throw new Error(`fetch was not called ${index + 1} time(s)`);
  return new URL(String(call[0]));
}

describe("input helpers", () => {
  it("cleans bidi and control characters but keeps ZWNJ", () => {
    expect(cleanText("a‮b\u0007c")).toBe("a b c");
    expect(cleanText("می‌روم")).toBe("می‌روم");
    expect(cleanText("x".repeat(310), 300)?.endsWith("...")).toBe(true);
    expect(normalizeQuery("  گوشی‮  سامسونگ  ")).toBe("گوشی سامسونگ");
  });

  it("extracts only safe numeric product ids", () => {
    expect(extractProductId("68334896")).toBe("68334896");
    expect(extractProductId("https://basalam.com/p/68334896/name")).toBe("68334896");
    expect(extractProductId("https://www.basalam.com/product/68334896")).toBe("68334896");
    expect(extractProductId("https://example.com/p/68334896")).toBeNull();
    expect(extractProductId("https://basalam.com/p/not-a-number")).toBeNull();
    expect(extractProductId("9007199254740993")).toBeNull();
  });

  it("extracts only safe seller identifiers", () => {
    expect(extractSellerIdentifier("bazargani-omid")).toBe("bazargani-omid");
    expect(extractSellerIdentifier("https://basalam.com/bazargani-omid")).toBe("bazargani-omid");
    expect(extractSellerIdentifier("https://basalam.com/@bazargani-omid")).toBe("bazargani-omid");
    expect(extractSellerIdentifier("https://basalam.com/cart")).toBeNull();
    expect(extractSellerIdentifier("https://example.com/shop")).toBeNull();
  });

  it("converts Rial to Toman and keeps the raw string", () => {
    expect(moneyFromRial(445000000)).toEqual({
      toman: 44_500_000,
      rial: 445_000_000,
      raw: "445000000",
    });
    expect(moneyFromRial("1000")).toEqual({ toman: 100, rial: 1000, raw: "1000" });
    expect(moneyFromRial(0)).toEqual({ toman: 0, rial: 0, raw: "0" });
    expect(moneyFromRial(-1)).toEqual({ toman: null, rial: null, raw: null });
  });
});

describe("basalam_search_products", () => {
  it("maps a search response and converts prices to Toman", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(searchFixture));

    const result = await searchProducts("گوشی سامسونگ", 1, 12);

    const url = calledUrl();
    expect(url.origin).toBe("https://services.basalam.com");
    expect(url.pathname).toBe("/web/v1/search/product/search");
    expect(url.searchParams.get("q")).toBe("گوشی سامسونگ");
    expect(url.searchParams.get("from")).toBe("0");
    expect(url.searchParams.get("size")).toBe("12");

    expect(result.query).toBe("گوشی سامسونگ");
    expect(result.page).toBe(1);
    expect(result.page_size).toBe(12);
    expect(result.total_matches).toBe(2);
    expect(result.total_matches_capped).toBe(false);
    expect(result.has_next_page).toBe(false);
    expect(result.source).toContain("Basalam");
    expect(result.source_url).toBe(url.toString());
    expect(Number.isNaN(Date.parse(result.retrieved_at))).toBe(false);

    expect(result.products).toHaveLength(2);
    const first = result.products[0];
    expect(first?.id).toBe(68334896);
    expect(first?.title).toBe("گوشی سامسونگ A07 64/4");
    expect(first?.price).toEqual({
      toman: 44_500_000,
      rial: 445_000_000,
      raw: "445000000",
    });
    expect(first?.primary_price).toEqual({
      toman: 49_900_000,
      rial: 499_000_000,
      raw: "499000000",
    });
    expect(first?.discount_percent).toBe(11);
    expect(first?.vendor?.id).toBe(1761655);
    expect(first?.vendor?.identifier).toBe("example-shop");
    expect(first?.vendor?.title).toBe("فروشگاه نمونه");
    expect(first?.category).toEqual({ id: 806, title: "گوشی موبایل" });
    expect(first?.rating).toEqual({ average: 4.6, count: 12 });
    expect(first?.stock).toBe(6);
    expect(first?.available).toBe(true);
    expect(first?.image_url).toBe("https://statics.basalam.com/public-000/example/phone-a07.webp");
    expect(first?.url).toBe("https://basalam.com/p/68334896");

    const second = result.products[1];
    expect(second?.id).toBe(45037704);
    expect(second?.price.toman).toBe(78_000_000);
    expect(second?.primary_price).toBeNull();
    expect(second?.discount_percent).toBeNull();
    expect(second?.available).toBe(false);
    expect(second?.stock).toBe(0);
  });

  it("sends offset paging understood by the API", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(searchFixture));

    await searchProducts("iphone", 3, 24);

    const url = calledUrl();
    expect(url.searchParams.get("from")).toBe("48");
    expect(url.searchParams.get("size")).toBe("24");
  });

  it("explains an empty result instead of inventing products", async () => {
    const empty = structuredClone(searchFixture);
    empty.products = [];
    empty.meta.count = 0;
    fetchMock.mockResolvedValueOnce(jsonResponse(empty));

    const result = await searchProducts("zzzzqqqxxnotathing");

    expect(result.products).toEqual([]);
    expect(result.total_matches).toBe(0);
    expect(result.has_next_page).toBe(false);
    expect(result.note).toMatch(/no products/i);
  });

  it("rejects an empty or invisible query before calling the network", async () => {
    await expect(searchProducts("   ")).rejects.toThrow(/Query is empty/);
    await expect(searchProducts("​‮")).rejects.toThrow(/Query is empty/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("caches identical GETs for the default 60 seconds", async () => {
    expect(CACHE_TTL_MS).toBe(60_000);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T00:00:00.000Z"));
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(searchFixture)));

    const first = await searchProducts("گوشی");
    const second = await searchProducts("گوشی");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.retrieved_at).toBe(first.retrieved_at);

    await searchProducts("سامسونگ");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(CACHE_TTL_MS + 1);
    const third = await searchProducts("گوشی");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(third.retrieved_at).not.toBe(first.retrieved_at);
  });

  it("retries 429 twice and then fails with an actionable message", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ detail: "slow down" }, 429)));

    await expect(searchProducts("گوشی")).rejects.toThrow(/rate limiting/i);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("retries a 5xx and succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ detail: "unavailable" }, 503))
      .mockResolvedValueOnce(jsonResponse(searchFixture));

    const result = await searchProducts("گوشی");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.products).toHaveLength(2);
  });

  it("reports malformed JSON and network failures plainly", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("<html>not json</html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    );
    await expect(searchProducts("گوشی")).rejects.toThrow(/malformed or non-JSON/);

    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(searchProducts("گوشی")).rejects.toThrow(/Could not reach Basalam/);
  });
});

describe("basalam_get_product", () => {
  it("maps a product response by id", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(productFixture));

    const result = await getProduct({ id: "68334896" });

    expect(calledUrl().pathname).toBe("/web/v1/core/product/68334896");
    expect(result.id).toBe(68334896);
    expect(result.title).toBe("گوشی سامسونگ A07 64/4");
    expect(result.description).toContain("سامسونگ");
    expect(result.description_truncated).toBe(false);
    expect(result.price).toEqual({
      toman: 44_500_000,
      rial: 445_000_000,
      raw: "445000000",
    });
    expect(result.primary_price).toEqual({
      toman: 49_900_000,
      rial: 499_000_000,
      raw: "499000000",
    });
    expect(result.discount_percent).toBe(11);
    expect(result.available).toBe(true);
    expect(result.saleable).toBe(true);
    expect(result.stock).toBe(6);
    expect(result.rating).toEqual({ average: 4.6, count: 12 });
    expect(result.sales_count).toBe(35);
    expect(result.view_count).toBe(640);
    expect(result.category).toEqual({
      id: 806,
      title: "گوشی موبایل",
      parent_id: 10,
      parent_title: "کالای دیجیتال",
    });
    expect(result.category_path).toEqual(["کالای دیجیتال", "گوشی موبایل"]);
    expect(result.category_ids).toEqual([10, 806]);
    expect(result.attributes).toHaveLength(3);
    expect(result.attributes[0]).toEqual({
      key: "نوع پردازنده - CPU",
      value: "Mediatek Helio G99 (6 nm)",
    });
    expect(result.attributes_truncated).toBe(false);
    expect(result.images[0]).toBe(
      "https://statics.basalam.com/public-000/example/phone-a07-large.webp",
    );
    expect(result.vendor?.id).toBe(1761655);
    expect(result.vendor?.identifier).toBe("example-shop");
    expect(result).not.toHaveProperty("user");
    expect(result).not.toHaveProperty("owner");
    expect(result.url).toBe("https://basalam.com/p/68334896");
    expect(result.source).toContain("Basalam");
    expect(result.retrieved_at).toBeTruthy();
  });

  it("accepts a basalam.com product URL", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(productFixture));

    await getProduct({ url: "https://basalam.com/p/68334896/گوشی-سامسونگ" });

    expect(calledUrl().pathname).toBe("/web/v1/core/product/68334896");
  });

  it("rejects invalid, missing, and conflicting identifiers", async () => {
    await expect(getProduct({})).rejects.toThrow(/Pass a numeric product id/);
    await expect(getProduct({ id: "not-an-id" })).rejects.toThrow(/Invalid product id/);
    await expect(getProduct({ url: "https://example.com/p/1" })).rejects.toThrow(
      /Invalid product URL/,
    );
    await expect(
      getProduct({
        id: "68334896",
        url: "https://basalam.com/p/68334897",
      }),
    ).rejects.toThrow(/different products/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("turns a 404 into product-specific guidance", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: "product not found" }, 404));

    await expect(getProduct({ id: "123" })).rejects.toMatchObject({
      name: "BasalamError",
      status: 404,
      message: expect.stringMatching(/no product with id 123/),
    });
  });
});

describe("basalam_get_seller", () => {
  it("maps a seller response by numeric id", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(sellerByIdFixture));

    const result = await getSeller({ id: "1761655" });

    expect(calledUrl().pathname).toBe("/web/v1/core/vendors/1761655");
    expect(result.id).toBe(1761655);
    expect(result.identifier).toBe("example-shop");
    expect(result.title).toBe("فروشگاه نمونه");
    expect(result.city).toBe("ارومیه");
    expect(result.province).toBe("آذربایجان غربی");
    expect(result.status).toBe("فعال");
    expect(result.is_active).toBe(true);
    expect(result.product_count).toBe(24);
    expect(result.score).toBe(4.8);
    expect(result.summary).toBe("فروشگاه نمونه");
    expect(result.logo_url).toBe("https://statics.basalam.com/public-000/example/logo.webp");
    expect(result.cover_url).toBe("https://statics.basalam.com/public-000/example/cover.webp");
    expect(result.url).toBe("https://basalam.com/example-shop");
    expect(result).not.toHaveProperty("user");
    expect(result).not.toHaveProperty("owner");
    expect(result.source).toContain("Basalam");
    expect(result.retrieved_at).toBeTruthy();
  });

  it("looks up a seller by identifier or seller URL", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(sellerByIdentifierFixture)));

    const byIdentifier = await getSeller({ identifier: "example-shop" });
    expect(calledUrl(0).pathname).toBe("/web/v1/echo-core/vendors");
    expect(calledUrl(0).searchParams.get("identifiers")).toBe("example-shop");
    expect(byIdentifier.id).toBe(1761655);

    await getSeller({ url: "https://basalam.com/another-shop" });
    expect(calledUrl(1).searchParams.get("identifiers")).toBe("another-shop");
  });

  it("explains a missing seller identifier and 404", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: [], result_count: 0 }));

    await expect(getSeller({ identifier: "missing-shop" })).rejects.toMatchObject({
      status: 404,
      message: expect.stringMatching(/no seller with identifier «missing-shop»/),
    });

    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: "vendor not found" }, 404));
    await expect(getSeller({ id: "123" })).rejects.toMatchObject({
      status: 404,
      message: expect.stringMatching(/no seller with id 123/),
    });
  });

  it("rejects invalid or ambiguous seller inputs before the network", async () => {
    await expect(getSeller({})).rejects.toThrow(/Pass a seller id/);
    await expect(getSeller({ id: "1", identifier: "example-shop" })).rejects.toThrow(
      /Pass only one/,
    );
    await expect(getSeller({ id: "abc" })).rejects.toThrow(/Invalid seller id/);
    await expect(getSeller({ identifier: "has spaces" })).rejects.toThrow(
      /Invalid seller identifier/,
    );
    await expect(getSeller({ url: "https://example.com/shop" })).rejects.toThrow(
      /Invalid seller URL/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("basalam_list_categories", () => {
  it("returns top-level categories", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(categoriesFixture));

    const result = await listCategories();

    expect(calledUrl().pathname).toBe("/web/v1/navigation/navigation/tree");
    expect(result.depth).toBe(1);
    expect(result.parent).toBeNull();
    expect(result.categories).toHaveLength(2);
    expect(result.categories[0]).toMatchObject({
      id: 11,
      title: "خانه و آشپزخانه",
      slug: "home",
      level: 1,
      parent_id: 0,
      children_count: 2,
    });
    expect(result.categories[0]?.children).toBeUndefined();
    expect(result.returned_count).toBe(2);
    expect(result.truncated).toBe(false);
    expect(result.note).toBeUndefined();
    expect(result.source).toContain("Basalam");
    expect(result.retrieved_at).toBeTruthy();
  });

  it("returns the children of a parent at the requested depth", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(categoriesFixture));

    const result = await listCategories(11, 2);

    expect(result.parent).toEqual({ id: 11, title: "خانه و آشپزخانه" });
    expect(result.categories.map((category) => category.id)).toEqual([53, 54]);
    expect(result.categories[0]?.children?.map((category) => category.id)).toEqual([176, 177]);
    expect(result.categories[1]?.children).toBeUndefined();
    expect(result.returned_count).toBe(4);
    expect(result.truncated).toBe(false);
  });

  it("clamps depth and explains an unknown parent", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(categoriesFixture)));

    const clamped = await listCategories(undefined, 99);
    expect(clamped.depth).toBe(3);

    await expect(listCategories(999)).rejects.toMatchObject({
      status: 404,
      message: expect.stringMatching(/no category with id 999/),
    });
  });

  it("explains an empty category tree", async () => {
    const empty = structuredClone(categoriesFixture);
    empty.data = [];
    fetchMock.mockResolvedValueOnce(jsonResponse(empty));

    const result = await listCategories();

    expect(result.categories).toEqual([]);
    expect(result.returned_count).toBe(0);
    expect(result.note).toMatch(/no categories/i);
  });
});

type ToolResult = {
  content: Array<{ type: string; text: string }>;
  isError?: boolean;
};

type ToolHandler = (args: Record<string, unknown>) => Promise<ToolResult>;

interface RegisteredTool {
  config: {
    title?: string;
    description?: string;
    inputSchema?: Record<string, unknown>;
  };
  handler: ToolHandler;
}

function captureTools(): Map<string, RegisteredTool> {
  const tools = new Map<string, RegisteredTool>();
  const fakeServer = {
    registerTool(name: string, config: RegisteredTool["config"], handler: ToolHandler): void {
      tools.set(name, { config, handler });
    },
  };
  registerBasalamTools(fakeServer as unknown as McpServer);
  return tools;
}

function getTool(tools: Map<string, RegisteredTool>, name: string): RegisteredTool {
  const tool = tools.get(name);
  if (!tool) throw new Error(`tool ${name} was not registered`);
  return tool;
}

function textOf(result: ToolResult): string {
  const block = result.content[0];
  if (!block) throw new Error("tool returned no content");
  return block.text;
}

describe("tool registration", () => {
  it("registers the four documented tools", () => {
    const tools = captureTools();
    expect([...tools.keys()]).toEqual([
      "basalam_search_products",
      "basalam_get_product",
      "basalam_get_seller",
      "basalam_list_categories",
    ]);
    for (const tool of tools.values()) {
      expect(tool.config.title).toBeTruthy();
      expect(tool.config.description).toContain("Read-only");
      expect(tool.config.inputSchema).toBeTruthy();
    }
  });

  it("returns pretty JSON on success and Error text on failure", async () => {
    const tools = captureTools();
    fetchMock.mockResolvedValueOnce(jsonResponse(searchFixture));

    const search = await getTool(tools, "basalam_search_products").handler({
      query: "گوشی",
      page: 1,
      page_size: 12,
    });
    expect(search.isError).toBeUndefined();
    expect(textOf(search)).toContain("\n  ");
    expect(JSON.parse(textOf(search))).toMatchObject({ query: "گوشی" });

    const product = await getTool(tools, "basalam_get_product").handler({
      id: "not-an-id",
    });
    expect(product.isError).toBe(true);
    expect(textOf(product)).toMatch(/^Error: Invalid product id/);
  });
});
