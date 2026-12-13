import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getProduct, getSeller, listCategories, searchProducts } from "./client.js";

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

export function registerBasalamTools(server: McpServer): void {
  server.registerTool(
    "basalam_search_products",
    {
      title: "Search Basalam products",
      description:
        "Search Basalam, an Iranian social-commerce marketplace, and return product ids, titles, prices in Toman, vendor ids and identifiers, ratings, stock, image URLs, and basalam.com links. Read-only, unauthenticated, no side effects. Example (Persian): «گوشی سامسونگ A55 را در باسلام پیدا کن».",
      inputSchema: {
        query: z
          .string()
          .min(1)
          .max(200)
          .describe("Product name or model in Persian or English, for example «گوشی سامسونگ A55»."),
        page: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(1)
          .describe("1-based result page. Basalam pages by offset, about 12 products per page."),
        page_size: z
          .number()
          .int()
          .min(1)
          .max(48)
          .default(12)
          .describe("Products per page, 1-48. Default 12."),
      },
    },
    async ({ query, page, page_size }) => {
      try {
        return ok(await searchProducts(query, page, page_size));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    "basalam_get_product",
    {
      title: "Get a Basalam product",
      description:
        "Get one Basalam product by numeric id or basalam.com product URL: title, description, price in Toman, stock, rating, category, attributes, images, and vendor. Read-only, unauthenticated, no side effects. Example (Persian): «مشخصات این محصول باسلام را بگیر».",
      inputSchema: {
        id: z
          .string()
          .min(1)
          .max(64)
          .optional()
          .describe("Numeric product id returned by basalam_search_products."),
        url: z
          .string()
          .min(1)
          .max(2_048)
          .optional()
          .describe("A basalam.com product URL, for example https://basalam.com/p/68334896"),
      },
    },
    async ({ id, url }) => {
      try {
        return ok(await getProduct({ id, url }));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    "basalam_get_seller",
    {
      title: "Get a Basalam seller",
      description:
        "Get one Basalam seller (vendor) by numeric id, vendor identifier, or basalam.com seller URL: title, city, province, activity status, product count, score, summary, and logo. Personal owner details are intentionally omitted. Read-only, unauthenticated, no side effects. Example (Persian): «اطلاعات فروشنده باسلام را نشان بده».",
      inputSchema: {
        id: z
          .string()
          .min(1)
          .max(64)
          .optional()
          .describe("Numeric vendor id returned by basalam_search_products."),
        identifier: z
          .string()
          .min(1)
          .max(80)
          .optional()
          .describe("Vendor identifier, for example bazargani-omid."),
        url: z
          .string()
          .min(1)
          .max(2_048)
          .optional()
          .describe("A basalam.com seller URL, for example https://basalam.com/bazargani-omid"),
      },
    },
    async ({ id, identifier, url }) => {
      try {
        return ok(await getSeller({ id, identifier, url }));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    "basalam_list_categories",
    {
      title: "List Basalam categories",
      description:
        "List Basalam's public category tree, or the children of one category. Each node has an id, title, slug, level, parent id, child count, and image URL. Use the id to browse subcategories or to describe where a product sits. Read-only, unauthenticated, no side effects. Example (Persian): «دسته‌بندی‌های باسلام را نشان بده».",
      inputSchema: {
        parent_id: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("Return children of this category id. Omit for top-level categories."),
        depth: z
          .number()
          .int()
          .min(1)
          .max(3)
          .default(1)
          .describe("Levels to include, 1-3. Default 1 returns the requested level only."),
      },
    },
    async ({ parent_id, depth }) => {
      try {
        return ok(await listCategories(parent_id, depth));
      } catch (error) {
        return fail(error);
      }
    },
  );
}
