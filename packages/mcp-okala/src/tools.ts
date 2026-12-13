import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { OkalaService } from "./actions.js";
import { redactSecrets } from "./auth.js";

interface ToolResult {
  [key: string]: unknown;
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

function ok(data: unknown): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function fail(error: unknown): ToolResult {
  const message = error instanceof Error ? error.message : String(error);
  return {
    content: [{ type: "text", text: `Error: ${redactSecrets(message)}` }],
    isError: true,
  };
}

async function guard(action: () => Promise<unknown>): Promise<ToolResult> {
  try {
    return ok(await action());
  } catch (error: unknown) {
    return fail(error);
  }
}

const STORE_ID = z
  .number()
  .int()
  .positive()
  .optional()
  .describe(
    "Optional Okala store id. On the real backend defaults to OKALA_STORE_ID; the public product endpoint " +
      "and the cart both need a store.",
  );

export function registerTools(server: McpServer, service: OkalaService): void {
  server.registerTool(
    "okala_login",
    {
      title: "Sign in to Okala",
      description:
        "Sign in to Okala. On the mock backend this simulates sign-in and nothing real happens. On the real " +
        "backend it opens Okala's own sign-in page (www.okala.com/auth) in a browser window; the user enters " +
        "their phone number, captcha and OTP there. This server never sees or relays those values. It waits up " +
        "to a minute, then returns; if it is still waiting, ask the user to finish in the window and call " +
        "okala_login_status. Persian example: «به اکالا وارد شو».",
      annotations: { openWorldHint: true },
    },
    () => guard(() => service.login()),
  );

  server.registerTool(
    "okala_login_status",
    {
      title: "Okala sign-in status",
      description:
        "Report whether this server has an Okala session, whether a sign-in window is still waiting, and the " +
        "masked account id. It never returns the raw token. Persian example: «وضعیت ورود به اکالا را بگو».",
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    () => guard(() => Promise.resolve(service.loginStatus())),
  );

  server.registerTool(
    "okala_logout",
    {
      title: "Sign out of Okala",
      description:
        "Forget the saved Okala session on this computer. On the real backend it also deletes the browser " +
        "profile used for sign-in. Persian example: «از اکالا خارج شو».",
      annotations: { destructiveHint: true },
    },
    () => guard(() => service.logout()),
  );

  server.registerTool(
    "okala_search_products",
    {
      title: "Search Okala products",
      description:
        "Search Okala grocery products by a Persian or English query. Returns product ids, names, brands, " +
        "prices in Toman, discounts, availability, images and URLs. Read-only; it never changes the cart or " +
        "orders anything. On the real backend the search endpoint requires a signed-in session and is " +
        "experimental. Persian example: «جست‌وجوی شیر در اکالا».",
      inputSchema: {
        query: z.string().min(1).max(200).describe('Search phrase, e.g. «شیر» or "milk".'),
        page: z.number().int().min(1).max(50).default(1).describe("1-based result page."),
        store_id: STORE_ID,
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    ({ query, page, store_id }) => guard(() => service.searchProducts({ query, page, store_id })),
  );

  server.registerTool(
    "okala_get_product",
    {
      title: "Get Okala product details",
      description:
        "Get one Okala product by numeric id: name, brand, category, price in Toman, discount, availability, " +
        "description, images and URL. Read-only. On the real backend this uses Okala's public product endpoint " +
        "(live-verified) and needs OKALA_STORE_ID or store_id (or OKALA_LAT and OKALA_LON). Persian example: " +
        "«مشخصات این محصول اکالا را بگو».",
      inputSchema: {
        product_id: z
          .number()
          .int()
          .positive()
          .describe("Numeric Okala product id from a search result."),
        store_id: STORE_ID,
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    ({ product_id, store_id }) => guard(() => service.getProduct({ product_id, store_id })),
  );

  server.registerTool(
    "okala_cart_view",
    {
      title: "View the Okala cart",
      description:
        "Show the current Okala cart, its items, subtotal, delivery fee, total in Toman, and a quote token " +
        "that is valid for 5 minutes. Requires sign-in. Read-only. Show the user the items and total; call " +
        "okala_place_order with the quote_token and that exact total only after the user agrees. Persian " +
        "example: «سبد خرید اکالا را نشان بده».",
      inputSchema: { store_id: STORE_ID },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    ({ store_id }) => guard(() => service.cartView({ store_id })),
  );

  server.registerTool(
    "okala_cart_add",
    {
      title: "Add a product to the Okala cart",
      description:
        "Add a product to the Okala cart. Requires sign-in and confirm: true. Only call it after the user " +
        "explicitly agrees to the product and quantity; show them first. Returns the updated cart. This " +
        "changes the cart, but never places an order. Persian example: «دو عدد شیر به سبد اضافه کن».",
      inputSchema: {
        product_id: z
          .number()
          .int()
          .positive()
          .describe("Numeric Okala product id from a search result."),
        quantity: z.number().int().min(1).max(99).default(1).describe("How many to add."),
        store_id: STORE_ID,
        confirm: z
          .literal(true)
          .describe(
            "Must be exactly true. Call only after the user explicitly agrees. Never triggers an order.",
          ),
      },
      annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    ({ product_id, quantity, store_id, confirm }) =>
      guard(() => service.cartAdd({ product_id, quantity, store_id, confirm })),
  );

  server.registerTool(
    "okala_place_order",
    {
      title: "Place the Okala order",
      description:
        "Place the Okala order for the cart snapshot behind a quote_token from okala_cart_view. Requires " +
        "confirm: true, the quote token, and the exact total the user agreed to. A mismatch is rejected and " +
        "nothing is ordered. The token is single-use and expires after 5 minutes. Never retries on a network " +
        "error or 5xx; if that happens, check the cart before doing anything else. The real backend refuses to " +
        "submit a real order because its endpoint is unverified. Persian example: «سفارش را ثبت کن».",
      inputSchema: {
        quote_token: z
          .string()
          .min(1)
          .describe("The quote_token returned by the latest okala_cart_view."),
        confirmed_total_toman: z
          .number()
          .int()
          .min(0)
          .describe(
            "The exact cart total in Toman the user agreed to. Must match the quote or nothing is ordered.",
          ),
        confirm: z
          .literal(true)
          .describe(
            "Must be exactly true. Call only after the user explicitly agrees to this order and total.",
          ),
      },
      annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    ({ quote_token, confirmed_total_toman, confirm }) =>
      guard(() => service.placeOrder({ quote_token, confirmed_total_toman, confirm })),
  );
}
