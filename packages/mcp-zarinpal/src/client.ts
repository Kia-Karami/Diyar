/**
 * HTTP client for the official Zarinpal v4 REST API.
 *
 * Endpoints (verified against docs.zarinpal.com, 2026-12-13):
 *   POST https://payment.zarinpal.com/pg/v4/payment/request.json
 *   POST https://payment.zarinpal.com/pg/v4/payment/verify.json
 *   POST https://payment.zarinpal.com/pg/v4/payment/unVerified.json
 *   Payment page: https://payment.zarinpal.com/pg/StartPay/{authority}
 *
 * Sandbox: replace payment.zarinpal.com with sandbox.zarinpal.com. Authorities
 * created in the sandbox start with "S".
 *
 * Amounts: the API takes Rial. Tool inputs are Toman, so every amount is
 * multiplied by 10 at this boundary and both values are returned to callers.
 */

const PRODUCTION_HOST = "https://payment.zarinpal.com";
const SANDBOX_HOST = "https://sandbox.zarinpal.com";
const REQUEST_TIMEOUT_MS = 15_000;
const USER_AGENT = "diyar-mcp/zarinpal (+https://github.com/Kia-Karami/Diyar)";

export const SOURCE = "zarinpal-api";
export const DOCS_SOURCE = "zarinpal-docs";
export const MAX_AMOUNT_TOMAN = 100_000_000;
export const UNVERIFIED_PAGE_SIZE = 20;
export const MAX_UNVERIFIED_FROM_API = 100;
export const PANEL_URL = "https://next.zarinpal.com/beta/panel";
export const DOCS_URL = "https://docs.zarinpal.com/paymentGateway/connectToGateway.html";

const ENDPOINT_PATHS = {
  request: "/pg/v4/payment/request.json",
  verify: "/pg/v4/payment/verify.json",
  unverified: "/pg/v4/payment/unVerified.json",
} as const;

export type EndpointKind = keyof typeof ENDPOINT_PATHS;

export class ZarinpalConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZarinpalConfigError";
  }
}

export class ZarinpalInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZarinpalInputError";
  }
}

export class ZarinpalApiError extends Error {
  readonly code: number | undefined;

  constructor(code: number | undefined, message: string) {
    super(message);
    this.name = "ZarinpalApiError";
    this.code = code;
  }
}

export function isSandboxEnabled(): boolean {
  const value = (process.env.ZARINPAL_SANDBOX ?? "").trim().toLowerCase();
  return value === "true" || value === "1" || value === "yes";
}

export function hasMerchantId(): boolean {
  return (process.env.ZARINPAL_MERCHANT_ID ?? "").trim().length > 0;
}

/**
 * Reads the merchant id at call time. The value is never logged, echoed, or
 * included in an error message.
 */
export function requireMerchantId(): string {
  const merchantId = (process.env.ZARINPAL_MERCHANT_ID ?? "").trim();
  if (merchantId.length === 0) {
    throw new ZarinpalConfigError(
      "ZARINPAL_MERCHANT_ID is not set. Add your 36-character Zarinpal merchant ID to the MCP server environment and restart it. " +
        `Get it from the Zarinpal panel: ${PANEL_URL} (docs: ${DOCS_URL}).`,
    );
  }
  return merchantId;
}

export function endpointUrl(kind: EndpointKind, sandbox: boolean): string {
  return `${sandbox ? SANDBOX_HOST : PRODUCTION_HOST}${ENDPOINT_PATHS[kind]}`;
}

export function paymentPageUrl(authority: string, sandbox: boolean): string {
  const host = sandbox ? SANDBOX_HOST : PRODUCTION_HOST;
  return `${host}/pg/StartPay/${encodeURIComponent(authority)}`;
}

/** Convert Toman to Rial after checking the API's hard maximum. */
export function tomanToRial(amountToman: number): number {
  if (!Number.isInteger(amountToman) || amountToman <= 0) {
    throw new ZarinpalInputError(
      "amount_toman must be a positive integer number of Toman (for example 50000, not 50000.5).",
    );
  }
  if (amountToman > MAX_AMOUNT_TOMAN) {
    throw new ZarinpalInputError(
      `amount_toman is too large. Zarinpal accepts at most ${MAX_AMOUNT_TOMAN.toLocaleString("en-US")} Toman per payment.`,
    );
  }
  return amountToman * 10;
}

/** Convert a Rial amount from Zarinpal back to Toman for display. */
export function rialToToman(amountRial: number): number {
  return amountRial / 10;
}

export function resolveCallbackUrl(override: string | undefined): string {
  const raw = (override ?? process.env.ZARINPAL_CALLBACK_URL ?? "").trim();
  if (raw.length === 0) {
    throw new ZarinpalConfigError(
      "Zarinpal requires a callback_url (the page the buyer returns to after paying). " +
        "Pass callback_url to the tool or set ZARINPAL_CALLBACK_URL. The URL must be one you control and should match the domain registered in your Zarinpal panel.",
    );
  }
  return assertHttpUrl(raw);
}

function assertHttpUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ZarinpalInputError(
      "callback_url is not a valid absolute URL. Use a full http(s) URL such as https://example.com/payment/callback.",
    );
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ZarinpalInputError(
      "callback_url must use http or https. Zarinpal cannot redirect the buyer to another scheme.",
    );
  }
  return value;
}

async function postJson(
  kind: EndpointKind,
  body: Record<string, unknown>,
  sandbox: boolean,
): Promise<unknown> {
  const url = endpointUrl(kind, sandbox);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    // A fresh signal per attempt: a retried request must get its own timeout.
    const request: RequestInit = {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "user-agent": USER_AGENT,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    };

    let response: Response;
    try {
      response = await fetch(url, request);
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError")
      ) {
        throw new Error(
          `Zarinpal did not respond within ${REQUEST_TIMEOUT_MS / 1000} seconds. Try again; if it keeps timing out, check network access to ${new URL(url).host}.`,
        );
      }
      throw new Error(
        `Could not reach Zarinpal at ${new URL(url).host}. Check your network connection and try again.`,
      );
    }

    if (response.status === 429 || response.status >= 500) {
      if (attempt < 2) {
        await sleep(250 * (attempt + 1));
        continue;
      }
      throw new Error(
        `Zarinpal returned HTTP ${response.status} after 3 attempts. Wait a moment and try again.`,
      );
    }

    const text = await response.text();
    if (text.trim().length === 0) {
      throw new Error(
        `Zarinpal returned an empty response (HTTP ${response.status}). Try again; if it persists, check the Zarinpal status page.`,
      );
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new Error(
        `Zarinpal returned a response that was not valid JSON (HTTP ${response.status}). The service may be unavailable or changed; try again later.`,
      );
    }
  }

  throw new Error("Zarinpal request failed after 3 attempts. Try again later.");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function asArray(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** Replace ASCII control characters without a control-character regex. */
export function sanitizeText(value: string): string {
  let out = "";
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    out += code < 32 || code === 127 ? " " : char;
  }
  return out;
}

function cleanMessage(value: string | undefined): string {
  if (value === undefined) {
    return "Unknown response";
  }
  return sanitizeText(value).trim().slice(0, 500);
}

interface ApiErrorDetail {
  code: number | undefined;
  message: string | undefined;
}

function firstApiError(payload: Record<string, unknown>): ApiErrorDetail {
  const errors = asArray(payload.errors);
  if (errors !== undefined) {
    for (const entry of errors) {
      const record = asRecord(entry);
      if (record !== undefined) {
        const code = asNumber(record.code);
        const message = asString(record.message);
        if (code !== undefined || message !== undefined) {
          return { code, message };
        }
      }
    }
  }
  return { code: undefined, message: undefined };
}

export function hintForApiCode(code: number | undefined): string {
  switch (code) {
    case -9:
      return "One or more fields were rejected. Check amount_toman, authority, description (max 500 characters), callback_url, and optional metadata.";
    case -10:
      return "The merchant ID or this server's IP is not valid for Zarinpal. Check ZARINPAL_MERCHANT_ID and the terminal settings in the Zarinpal panel.";
    case -11:
      return "The Zarinpal terminal is not active. Contact Zarinpal support or check the panel.";
    case -12:
      return "Too many attempts in a short time. Wait before retrying.";
    case -13:
      return "The terminal transaction limit was reached. Check the panel's limits.";
    case -14:
      return "The callback_url domain does not match the domain registered for this terminal. Use the registered domain.";
    case -15:
      return "The Zarinpal terminal is suspended. Contact Zarinpal support.";
    case -16:
    case -17:
      return "The Zarinpal terminal's verification level is not sufficient. Check the panel or contact Zarinpal support.";
    case -18:
      return "This server is not allowed to use the terminal from this referrer. Check the panel's domain settings.";
    case -19:
      return "This terminal is not allowed to create transactions. Contact Zarinpal support.";
    case -40:
      return "An extra parameter was rejected. This server sends only documented fields; report this as a bug.";
    case -41:
      return `Zarinpal's maximum amount is ${MAX_AMOUNT_TOMAN.toLocaleString("en-US")} Toman per payment.`;
    case -50:
      return "The amount does not match the amount used to create this payment. Use the exact amount_toman that was passed to zarinpal_create_payment.";
    case -51:
      return "The payment was not successful or was cancelled. Only verify after Zarinpal redirects with Status=OK.";
    case -52:
      return "Zarinpal reported an unexpected error. Try again later or contact Zarinpal support.";
    case -53:
      return "This payment belongs to a different merchant. Check ZARINPAL_MERCHANT_ID.";
    case -54:
      return "The authority is invalid. Use the authority returned by zarinpal_create_payment.";
    case -55:
      return "Zarinpal could not find this manual payment request. Check the authority.";
    case 101:
      return "This payment was already verified. Do not verify it again.";
    default:
      return "Check the Zarinpal error code and the values you sent. Do not assume the payment succeeded.";
  }
}

export interface CreatePaymentInput {
  amountToman: number;
  description: string;
  callbackUrl: string;
  mobile?: string;
  email?: string;
  orderId?: string;
}

export interface CreatePaymentResult {
  authority: string;
  paymentUrl: string;
  amountToman: number;
  amountRial: number;
  code: number;
  message: string;
  feeType: string | null;
  feeRial: number | null;
  sandbox: boolean;
  sourceUrl: string;
}

export async function createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
  const sandbox = isSandboxEnabled();
  const merchantId = requireMerchantId();
  const amountRial = tomanToRial(input.amountToman);
  const callbackUrl = assertHttpUrl(input.callbackUrl);

  const metadata: Record<string, string> = {};
  if (input.mobile !== undefined) {
    metadata.mobile = input.mobile;
  }
  if (input.email !== undefined) {
    metadata.email = input.email;
  }
  if (input.orderId !== undefined) {
    metadata.order_id = input.orderId;
  }

  const body: Record<string, unknown> = {
    merchant_id: merchantId,
    amount: amountRial,
    currency: "IRR",
    description: input.description,
    callback_url: callbackUrl,
  };
  if (Object.keys(metadata).length > 0) {
    body.metadata = metadata;
  }

  const payload = asRecord(await postJson("request", body, sandbox));
  const data = asRecord(payload?.data);
  const fallback =
    payload === undefined ? { code: undefined, message: undefined } : firstApiError(payload);
  const code = asNumber(data?.code) ?? fallback.code;
  const message = cleanMessage(asString(data?.message) ?? fallback.message);
  const authority = asString(data?.authority);

  if (code !== 100) {
    throw new ZarinpalApiError(code, message);
  }
  if (authority === undefined || authority.trim().length === 0) {
    throw new Error(
      "Zarinpal reported success but did not return an authority. Do not send the user to a payment page; try creating the payment again.",
    );
  }

  return {
    authority,
    paymentUrl: paymentPageUrl(authority, sandbox),
    amountToman: input.amountToman,
    amountRial,
    code,
    message,
    feeType: asString(data?.fee_type) ?? null,
    feeRial: asNumber(data?.fee) ?? null,
    sandbox,
    sourceUrl: endpointUrl("request", sandbox),
  };
}

export interface VerifyPaymentInput {
  authority: string;
  amountToman: number;
}

export interface VerifyPaymentResult {
  verified: boolean;
  alreadyVerified: boolean;
  code: number;
  message: string;
  refId: string | number | null;
  cardPan: string | null;
  feeType: string | null;
  feeRial: number | null;
  amountToman: number;
  amountRial: number;
  sandbox: boolean;
  sourceUrl: string;
}

export async function verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
  const sandbox = isSandboxEnabled();
  const merchantId = requireMerchantId();
  const amountRial = tomanToRial(input.amountToman);
  const authority = input.authority.trim();
  if (authority.length === 0) {
    throw new ZarinpalInputError(
      "authority is required. Use the authority returned by zarinpal_create_payment.",
    );
  }

  const body: Record<string, unknown> = {
    merchant_id: merchantId,
    amount: amountRial,
    authority,
  };

  const payload = asRecord(await postJson("verify", body, sandbox));
  const data = asRecord(payload?.data);
  const fallback =
    payload === undefined ? { code: undefined, message: undefined } : firstApiError(payload);
  const code = asNumber(data?.code) ?? fallback.code;
  const message = cleanMessage(asString(data?.message) ?? fallback.message);

  if (code === undefined) {
    throw new Error(
      "Zarinpal returned a response without a status code, so the payment cannot be verified. Do not assume it succeeded; check the Zarinpal panel before retrying.",
    );
  }

  const rawRefId = data?.ref_id;
  const refId = typeof rawRefId === "number" || typeof rawRefId === "string" ? rawRefId : null;

  return {
    verified: code === 100 || code === 101,
    alreadyVerified: code === 101,
    code,
    message,
    refId,
    cardPan: asString(data?.card_pan) ?? null,
    feeType: asString(data?.fee_type) ?? null,
    feeRial: asNumber(data?.fee) ?? null,
    amountToman: input.amountToman,
    amountRial,
    sandbox,
    sourceUrl: endpointUrl("verify", sandbox),
  };
}

export interface UnverifiedPayment {
  authority: string;
  amountRial: number | null;
  amountToman: number | null;
  callbackUrl: string | null;
  referer: string | null;
  date: string | null;
}

export interface UnverifiedResult {
  code: number;
  message: string;
  payments: UnverifiedPayment[];
  sandbox: boolean;
  sourceUrl: string;
}

function parseAuthorities(value: unknown): unknown[] {
  const direct = asArray(value);
  if (direct !== undefined) {
    return direct;
  }
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      return asArray(parsed) ?? [];
    } catch {
      throw new Error(
        "Zarinpal returned an unverified-payments list that was not valid JSON. Do not assume there are no unverified payments; try again later.",
      );
    }
  }
  return [];
}

export async function listUnverifiedPayments(): Promise<UnverifiedResult> {
  const sandbox = isSandboxEnabled();
  const merchantId = requireMerchantId();

  // The official docs list only merchant_id. Zarinpal returns at most the
  // latest 100 unverified payments and documents no pagination parameter.
  const payload = asRecord(await postJson("unverified", { merchant_id: merchantId }, sandbox));
  const data = asRecord(payload?.data);
  const fallback =
    payload === undefined ? { code: undefined, message: undefined } : firstApiError(payload);
  const code = asNumber(data?.code) ?? fallback.code;
  const message = cleanMessage(asString(data?.message) ?? fallback.message);

  if (code !== 100) {
    throw new ZarinpalApiError(code, message);
  }

  const entries = parseAuthorities(data?.authorities);
  const payments: UnverifiedPayment[] = entries.map((entry) => {
    const record = asRecord(entry) ?? {};
    const amountRial = asNumber(record.amount) ?? null;
    return {
      authority: asString(record.authority) ?? "",
      amountRial,
      amountToman: amountRial === null ? null : rialToToman(amountRial),
      callbackUrl: asString(record.callback_url) ?? null,
      referer: asString(record.referer) ?? null,
      date: asString(record.date) ?? null,
    };
  });

  return {
    code,
    message,
    payments,
    sandbox,
    sourceUrl: endpointUrl("unverified", sandbox),
  };
}
