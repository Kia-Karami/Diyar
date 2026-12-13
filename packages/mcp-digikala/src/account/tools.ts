import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { run } from "../result.js";
import type { AccountRuntime } from "./runtime.js";
import { confirmationRequired } from "./types.js";

const PRODUCT_INPUT_HELP =
  "Numeric Digikala product id (e.g. 17986495) or a full digikala.com product URL (e.g. https://www.digikala.com/product/dkp-17986495/...).";

const CONFIRM_HELP =
  "Must be true. Pass it only after the user explicitly confirms the exact product and quantity. Nothing changes without it.";

export const CART_ADD_INPUT = {
  id_or_url: z.string().min(1).describe(PRODUCT_INPUT_HELP),
  quantity: z
    .number()
    .int()
    .min(1)
    .max(5)
    .default(1)
    .describe("Number of units to add, from 1 to 5. Default 1."),
  confirm: z.literal(true).describe(CONFIRM_HELP),
};

export const CART_REMOVE_INPUT = {
  id_or_product: z
    .union([z.string().min(1), z.number().int().positive()])
    .describe(
      "Cart item id from digikala_cart_view, or a numeric product id. If a product id matches more than one cart item, pass the cart item id instead.",
    ),
  confirm: z.literal(true).describe(CONFIRM_HELP),
};

/** Defense in depth: the Zod schema already requires literal `true`. */
export function requireConfirm(
  confirm: unknown,
  action: "add" | "remove",
): asserts confirm is true {
  if (confirm !== true) throw confirmationRequired(action);
}

export function registerAccountTools(server: McpServer, runtime: AccountRuntime): void {
  server.registerTool(
    "digikala_login",
    {
      title: "Sign in to Digikala",
      description:
        "Opens Digikala's own sign-in page (www.digikala.com/users/login/) in a browser window on the user's computer. The user enters their phone number, password or OTP, and captcha there; this server never asks for, sees, or relays those values. Waits up to a minute, then returns. If still waiting, tell the user to finish in the window and call digikala_login_status. On the mock backend this only simulates sign-in. Persian example: «می‌خواهم وارد دیجی‌کالا شوم».",
      annotations: { openWorldHint: true },
    },
    () => run(() => runtime.login(60_000)),
  );

  server.registerTool(
    "digikala_login_status",
    {
      title: "Digikala sign-in status",
      description:
        "Reports whether a Digikala session is stored on this computer, which backend is active (mock or real), and a masked account if available. Read-only. Persian example: «وضعیت ورود من به دیجی‌کالا چیست؟».",
      annotations: { readOnlyHint: true },
    },
    () => run(() => runtime.status()),
  );

  server.registerTool(
    "digikala_logout",
    {
      title: "Sign out of Digikala",
      description:
        "Signs out of Digikala: deletes the saved session and, on the real backend, the browser profile used for sign-in. Destructive; only call when the user asks. Persian example: «از حساب دیجی‌کالا خارج شو».",
      annotations: { destructiveHint: true },
    },
    () => run(() => runtime.logout()),
  );

  server.registerTool(
    "digikala_cart_view",
    {
      title: "View the Digikala cart",
      description:
        "Shows the current Digikala cart: items, quantities, unit and line prices in Toman, and totals. Read-only. Requires a signed-in session; on the mock backend it shows a simulated cart. Persian example: «سبد خرید من چه چیزهایی دارد؟».",
      annotations: { readOnlyHint: true },
    },
    () => run(() => runtime.adapter().viewCart()),
  );

  server.registerTool(
    "digikala_cart_add",
    {
      title: "Add a product to the Digikala cart",
      description:
        "Adds a product to the Digikala cart once, by numeric product id or full digikala.com product URL, with quantity 1-5. Requires confirm: true and only after the user explicitly confirms the product and quantity. Returns the new cart. No checkout, payment, or address changes. On the mock backend it only changes a simulated cart. Persian example: «این محصول را به سبد اضافه کن».",
      inputSchema: CART_ADD_INPUT,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    ({ id_or_url, quantity, confirm }) =>
      run(async () => {
        requireConfirm(confirm, "add");
        return runtime.adapter().addToCart(id_or_url, quantity);
      }),
  );

  server.registerTool(
    "digikala_cart_remove",
    {
      title: "Remove an item from the Digikala cart",
      description:
        "Removes one item from the Digikala cart by cart item id (from digikala_cart_view) or product id. Requires confirm: true and only after the user explicitly confirms. Removes once and returns the new cart. No checkout or payment. On the mock backend it only changes a simulated cart. Persian example: «این کالا را از سبد حذف کن».",
      inputSchema: CART_REMOVE_INPUT,
      annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    ({ id_or_product, confirm }) =>
      run(async () => {
        requireConfirm(confirm, "remove");
        return runtime.adapter().removeFromCart(id_or_product);
      }),
  );
}
