import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  DOCS_SOURCE,
  DOCS_URL,
  MAX_AMOUNT_TOMAN,
  MAX_UNVERIFIED_FROM_API,
  PANEL_URL,
  SOURCE,
  UNVERIFIED_PAGE_SIZE,
  ZarinpalApiError,
  createPayment,
  endpointUrl,
  hasMerchantId,
  hintForApiCode,
  isSandboxEnabled,
  listUnverifiedPayments,
  resolveCallbackUrl,
  sanitizeText,
  verifyPayment,
} from "./client.js";

const EXPIRY_NOTE =
  "Zarinpal does not publish an exact lifetime for an unpaid authority in the v4 docs. Treat the link as single-use and time-limited; if the buyer does not pay, create a new payment link.";

const CREATE_NEXT_STEP =
  "Send the user to payment_url. This tool did not charge anything: the user pays on Zarinpal's page. Afterwards Zarinpal redirects to callback_url with Authority and Status in the query string. If Status=OK, call zarinpal_verify_payment with the same authority and the exact amount_toman.";

const VERIFY_NEXT_STEP =
  "Record ref_id only when verified is true. Do not call verify repeatedly: after the first success Zarinpal returns code 101 (already verified).";

const UNVERIFIED_NOTE = `Zarinpal returns at most the latest ${MAX_UNVERIFIED_FROM_API} unverified payments and documents no pagination parameter. This server paginates that list locally with ${UNVERIFIED_PAGE_SIZE} payments per page.`;

const createAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
} as const;

const verifyAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

const readAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

const setupAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

function ok(data: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function fail(message: string): CallToolResult {
  return {
    content: [{ type: "text", text: redact(message) }],
    isError: true,
  };
}

function redact(text: string): string {
  const merchantId = (process.env.ZARINPAL_MERCHANT_ID ?? "").trim();
  let out = text;
  // Only redact a value long enough to be a real merchant ID; replacing a
  // very short mistyped value would mangle otherwise useful error text.
  if (merchantId.length >= 8) {
    out = out.split(merchantId).join("[redacted]");
  }
  return sanitizeText(out);
}

function failure(error: unknown): CallToolResult {
  if (error instanceof ZarinpalApiError) {
    const code = error.code === undefined ? "unknown code" : `code ${error.code}`;
    return fail(
      `Error: Zarinpal API rejected the request (${code}: ${error.message}). ${hintForApiCode(error.code)}`,
    );
  }
  if (error instanceof Error) {
    return fail(`Error: ${error.message}`);
  }
  return fail(
    "Error: the Zarinpal request failed for an unknown reason. Nothing was verified; check the Zarinpal panel before retrying.",
  );
}

function cardPanMatches(expected: string | undefined, actual: string | null): boolean | null {
  if (expected === undefined || actual === null) {
    return null;
  }
  const expectedDigits = expected.replace(/\D/g, "");
  const actualDigits = actual.replace(/\D/g, "");
  if (expectedDigits.length >= 4 && actualDigits.length >= 4) {
    return expectedDigits.slice(-4) === actualDigits.slice(-4);
  }
  return expected.replace(/[\s-]/g, "") === actual.replace(/[\s-]/g, "");
}

export function registerZarinpalTools(server: McpServer): void {
  server.registerTool(
    "zarinpal_create_payment",
    {
      title: "Create a Zarinpal payment link",
      description:
        "Create a Zarinpal payment link and return its URL. This only creates a link; it does not charge the user or move money. " +
        "Input amounts are Toman; the API receives Rial (amount_toman x 10) and both values are returned. " +
        `Maximum ${MAX_AMOUNT_TOMAN.toLocaleString("en-US")} Toman. ` +
        "Side effect: a pending payment authority is created on Zarinpal. The buyer must pay it on Zarinpal's page. " +
        "Example: «یک لینک پرداخت ۵۰ هزار تومانی برای سفارش ۱۲۳ بساز».",
      inputSchema: {
        amount_toman: z
          .number()
          .int()
          .positive()
          .max(MAX_AMOUNT_TOMAN)
          .describe(
            `Amount in Toman (not Rial). Positive integer, maximum ${MAX_AMOUNT_TOMAN}. The server multiplies it by 10 before calling Zarinpal.`,
          ),
        description: z
          .string()
          .min(1)
          .max(500)
          .describe(
            "Payment description shown to the buyer. Required by Zarinpal; maximum 500 characters.",
          ),
        callback_url: z
          .string()
          .min(1)
          .max(2048)
          .optional()
          .describe(
            "Absolute http(s) URL the buyer returns to after paying. Required by Zarinpal; falls back to ZARINPAL_CALLBACK_URL when omitted. Must match the domain registered in your Zarinpal panel.",
          ),
        mobile: z
          .string()
          .min(1)
          .max(20)
          .optional()
          .describe("Buyer mobile number, sent as metadata.mobile."),
        email: z
          .string()
          .email()
          .max(200)
          .optional()
          .describe("Buyer email address, sent as metadata.email."),
        order_id: z
          .string()
          .min(1)
          .max(100)
          .optional()
          .describe("Your order identifier, sent as metadata.order_id."),
      },
      annotations: createAnnotations,
    },
    async ({ amount_toman, description, callback_url, mobile, email, order_id }) => {
      try {
        const result = await createPayment({
          amountToman: amount_toman,
          description,
          callbackUrl: resolveCallbackUrl(callback_url),
          mobile,
          email,
          orderId: order_id,
        });
        return ok({
          ok: true,
          authority: result.authority,
          payment_url: result.paymentUrl,
          amount_toman: result.amountToman,
          amount_rial: result.amountRial,
          currency: "IRR",
          amount_rule: `amount_rial = amount_toman x 10 (${result.amountToman} Toman = ${result.amountRial} Rial)`,
          gateway_code: result.code,
          gateway_message: result.message,
          description,
          fee_type: result.feeType,
          fee_rial: result.feeRial,
          sandbox: result.sandbox,
          expires_note: EXPIRY_NOTE,
          next_step: CREATE_NEXT_STEP,
          source: SOURCE,
          source_url: result.sourceUrl,
          retrieved_at: new Date().toISOString(),
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "zarinpal_verify_payment",
    {
      title: "Verify a Zarinpal payment",
      description:
        "Verify one Zarinpal payment with its exact authority and the exact amount the buyer paid. This calls Zarinpal's verify endpoint, which confirms a payment the buyer already made; it does not charge a card or start a new transfer. " +
        "Requires confirm: true and the amount must match the payment exactly: if amount_toman differs even slightly, Zarinpal returns -50 and nothing is verified. " +
        "Only verify a payment the user explicitly asked about. Do not verify proactively or in the background. " +
        "Optional card_pan is a masked card number (never a full PAN); it is compared with the masked number Zarinpal returns, not sent to the API. " +
        "Example: «پرداخت ۵۰ هزار تومانی با کد A000... را تأیید کن».",
      inputSchema: {
        authority: z
          .string()
          .min(10)
          .describe(
            "The authority returned by zarinpal_create_payment (or by Zarinpal's callback). Use the exact value.",
          ),
        amount_toman: z
          .number()
          .int()
          .positive()
          .max(MAX_AMOUNT_TOMAN)
          .describe(
            "The exact amount in Toman used to create the payment. It must match exactly; the server sends amount_toman x 10 Rial.",
          ),
        card_pan: z
          .string()
          .min(4)
          .max(25)
          .regex(
            /^[0-9*\-\s]+$/,
            "Use a masked card number such as 6037-****-1234. Never pass a full card number.",
          )
          .optional()
          .describe(
            "Optional masked card number (for example 6037-****-1234) to compare with the card_pan returned by Zarinpal. Never pass a full PAN.",
          ),
        confirm: z
          .literal(true)
          .describe(
            "Must be literally true. Set it only after the user explicitly asks to verify this specific payment and has seen the exact amount. The amount must match the amount used to create the payment exactly.",
          ),
      },
      annotations: verifyAnnotations,
    },
    async ({ authority, amount_toman, card_pan }) => {
      const cleanAuthority = authority.trim();
      try {
        const result = await verifyPayment({
          authority: cleanAuthority,
          amountToman: amount_toman,
        });
        const matches = cardPanMatches(card_pan, result.cardPan);
        const nextStep = result.verified
          ? VERIFY_NEXT_STEP
          : `${hintForApiCode(result.code)} Do not assume the payment succeeded; tell the user the verification failed and show the code.`;

        return ok({
          verified: result.verified,
          already_verified: result.alreadyVerified,
          code: result.code,
          message: result.message,
          ref_id: result.refId,
          amount_toman: result.amountToman,
          amount_rial: result.amountRial,
          currency: "IRR",
          amount_rule: `amount_rial = amount_toman x 10 (${result.amountToman} Toman = ${result.amountRial} Rial)`,
          authority: cleanAuthority,
          card_pan: result.cardPan,
          card_pan_matches: matches,
          fee_type: result.feeType,
          fee_rial: result.feeRial,
          sandbox: result.sandbox,
          next_step: nextStep,
          source: SOURCE,
          source_url: result.sourceUrl,
          retrieved_at: new Date().toISOString(),
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "zarinpal_list_unverified",
    {
      title: "List unverified Zarinpal payments",
      description:
        "Read-only: list successful Zarinpal payments that have not been verified yet. " +
        `Zarinpal returns at most the latest ${MAX_UNVERIFIED_FROM_API} payments and has no documented pagination, so this server paginates that list locally (${UNVERIFIED_PAGE_SIZE} per page). ` +
        "Amounts are returned in both Toman and Rial. This tool changes nothing and moves no money. " +
        "Example: «پرداخت‌های تأیید نشده زرین‌پال را نشان بده».",
      inputSchema: {
        page: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(1)
          .describe(`Page of the local list (1-based, ${UNVERIFIED_PAGE_SIZE} payments per page).`),
      },
      annotations: readAnnotations,
    },
    async ({ page }) => {
      try {
        const result = await listUnverifiedPayments();
        const totalCount = result.payments.length;
        const totalPages = Math.max(1, Math.ceil(totalCount / UNVERIFIED_PAGE_SIZE));
        const start = (page - 1) * UNVERIFIED_PAGE_SIZE;
        const pageItems = result.payments.slice(start, start + UNVERIFIED_PAGE_SIZE);

        return ok({
          count: pageItems.length,
          total_count: totalCount,
          page,
          page_size: UNVERIFIED_PAGE_SIZE,
          total_pages: totalPages,
          page_note:
            page > totalPages ? `Page ${page} is empty. Available pages: 1-${totalPages}.` : null,
          gateway_code: result.code,
          gateway_message: result.message,
          payments: pageItems.map((payment) => ({
            authority: payment.authority,
            amount_rial: payment.amountRial,
            amount_toman: payment.amountToman,
            callback_url: payment.callbackUrl,
            referer: payment.referer,
            date: payment.date,
          })),
          pagination_note: UNVERIFIED_NOTE,
          sandbox: result.sandbox,
          next_step:
            "To verify one of these, use zarinpal_verify_payment with its exact authority and the same amount_toman (amount_rial / 10), and only after the user asks.",
          source: SOURCE,
          source_url: result.sourceUrl,
          retrieved_at: new Date().toISOString(),
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "zarinpal_get_gateway_info",
    {
      title: "Zarinpal gateway setup and flow",
      description:
        "Explain the Zarinpal payment flow, required environment variables, current sandbox/production mode, amount conversion rule, and endpoints. " +
        "Read-only and safe to call during setup; it works even when ZARINPAL_MERCHANT_ID is missing and never reveals the merchant ID. " +
        "Example: «راهنمای اتصال زرین‌پال و وضعیت سندباکس را بگو».",
      inputSchema: {},
      annotations: setupAnnotations,
    },
    async () => {
      const sandbox = isSandboxEnabled();
      const configured = hasMerchantId();
      return ok({
        server: "diyar-zarinpal",
        configured,
        merchant_id_configured: configured,
        sandbox,
        mode: sandbox ? "sandbox" : "production",
        mode_note: sandbox
          ? "Sandbox is enabled. Zarinpal's sandbox host is used and no real money moves. The sandbox accepts any UUID-shaped merchant ID, but this server still requires ZARINPAL_MERCHANT_ID."
          : "Production is enabled. Payments created here can be paid with real money, although this server itself does not charge cards or start transfers.",
        env_vars: [
          {
            name: "ZARINPAL_MERCHANT_ID",
            required: true,
            set: configured,
            description: `36-character merchant ID from the Zarinpal panel: ${PANEL_URL}`,
          },
          {
            name: "ZARINPAL_SANDBOX",
            required: false,
            set: (process.env.ZARINPAL_SANDBOX ?? "").trim().length > 0,
            description:
              "Set to true to call sandbox.zarinpal.com instead of payment.zarinpal.com.",
          },
          {
            name: "ZARINPAL_CALLBACK_URL",
            required: false,
            set: (process.env.ZARINPAL_CALLBACK_URL ?? "").trim().length > 0,
            description:
              "Default return URL used when zarinpal_create_payment is called without callback_url.",
          },
        ],
        amount_rule:
          "Tool inputs are Toman. Zarinpal receives Rial: amount_rial = amount_toman x 10. Every result returns both values.",
        max_amount_toman: MAX_AMOUNT_TOMAN,
        flow: [
          "1. Call zarinpal_create_payment with amount_toman. It returns authority and payment_url.",
          "2. Show the user payment_url. The user pays on Zarinpal's own page; this server never takes card details.",
          "3. Zarinpal redirects the buyer to callback_url with ?Authority=...&Status=OK or Status=NOK.",
          "4. If Status=OK and the user asks, call zarinpal_verify_payment with the same authority and the exact amount_toman, plus confirm: true.",
          "5. Only verified: true with code 100 or 101 means the payment is confirmed. Record ref_id.",
        ],
        endpoints: {
          request: endpointUrl("request", sandbox),
          verify: endpointUrl("verify", sandbox),
          unverified: endpointUrl("unverified", sandbox),
        },
        safety: [
          "This server creates payment links and verifies payments the buyer already made; it does not charge cards or start transfers on its own.",
          "Verification is a separate, explicit action with confirm: true and an exact amount.",
          "Never verify a payment the user did not ask about.",
          "Never ask the user for a full card number, CVV2, password, or OTP.",
        ],
        panel_url: PANEL_URL,
        docs_url: DOCS_URL,
        source: DOCS_SOURCE,
        source_url: DOCS_URL,
        retrieved_at: new Date().toISOString(),
      });
    },
  );
}
