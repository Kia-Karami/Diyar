import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { comparePrices, getProduct, getSuggestions, searchProducts } from "./client.js";

type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
};

function ok(data: unknown): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function fail(error: unknown): ToolResult {
  const message = error instanceof Error ? error.message : String(error);
  return {
    content: [{ type: "text", text: `Error: ${message}` }],
    isError: true,
  };
}

const productRefShape = {
  prk: z
    .string()
    .min(1)
    .optional()
    .describe("Torob product id (prk) returned by torob_search_products."),
  url: z
    .string()
    .url()
    .optional()
    .describe("A torob.com product URL, for example https://torob.com/p/<prk>/..."),
};

export function registerTorobTools(server: McpServer): void {
  server.registerTool(
    "torob_search_products",
    {
      title: "Search Torob products",
      description:
        "Search Torob, Iran's price-comparison engine, and return product ids (prk), titles, price ranges in Toman, shop counts, image URLs, and torob.com product URLs. Read-only and unauthenticated. Example (Persian): «قیمت گوشی سامسونگ A55 را پیدا کن».",
      inputSchema: {
        query: z
          .string()
          .min(1)
          .describe("Product name or model in Persian or English, for example «گوشی سامسونگ A55»."),
        page: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(1)
          .describe("1-based result page. Torob returns about 20 products per page."),
      },
    },
    async ({ query, page }) => {
      try {
        return ok(await searchProducts(query, page));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    "torob_get_product",
    {
      title: "Get a Torob product",
      description:
        "Get one Torob product by prk or torob.com product URL: title, category path, specifications, price range in Toman, and number of sellers. Read-only and unauthenticated. Example (Persian): «مشخصات این گوشی را از ترب بگیر».",
      inputSchema: productRefShape,
    },
    async ({ prk, url }) => {
      try {
        return ok(await getProduct({ prk, url }));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    "torob_compare_prices",
    {
      title: "Compare Torob seller prices",
      description:
        "Compare every seller offer Torob has for one product, by prk or torob.com product URL. Returns shop names, prices in Toman (numeric and raw text), availability, shop links, and marks the cheapest available offer. Read-only and unauthenticated. Example (Persian): «این گوشی را از کدام فروشگاه ارزان‌تر می‌شود خرید؟».",
      inputSchema: productRefShape,
    },
    async ({ prk, url }) => {
      try {
        return ok(await comparePrices({ prk, url }));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    "torob_get_suggestions",
    {
      title: "Get Torob search suggestions",
      description:
        "Get Torob's own autocomplete suggestions for a partial or colloquial query. Use this before searching when the wording is uncertain. Read-only and unauthenticated. Example (Persian): «برای عبارت قاب گوشی پیشنهاد جستجو بده».",
      inputSchema: {
        query: z
          .string()
          .min(1)
          .describe("Partial or colloquial product wording, for example «قاب گوشی»."),
      },
    },
    async ({ query }) => {
      try {
        return ok(await getSuggestions(query));
      } catch (error) {
        return fail(error);
      }
    },
  );
}
