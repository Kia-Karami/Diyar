import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  MelipayamakError,
  SOURCE,
  getAccountCredit,
  messageStatus,
  redactSecrets,
  sendOtp,
  sendSms,
} from "./client.js";

const IRAN_MOBILE_PATTERN = /^(?:\+98|0098|98|0)?9\d{9}$/;
const MAX_RECIPIENTS = 5;
const MAX_MESSAGE_LENGTH = 500;
const MAX_REC_IDS = 100;

const confirmSchema = z
  .literal(true)
  .describe(
    "Must be literally true. Sending costs money and delivers a real message to a real person. Set it only after the user explicitly agreed to the recipients and the exact content.",
  );

const senderSchema = z
  .string()
  .min(1)
  .max(30)
  .regex(/^\S+$/, "Sender must not contain spaces.")
  .optional()
  .describe(
    "Sender line owned by the Melipayamak account. Optional; defaults to MELIPAYAMAK_SENDER. The line must be configured in the Melipayamak console.",
  );

const receptorListSchema = z
  .union([z.string().min(1), z.array(z.string().min(1)).min(1).max(MAX_RECIPIENTS)])
  .describe(
    "One to five Iranian mobile numbers. Pass a single number, a comma-separated string, or an array. Accepted forms: 09121234567, 9121234567, +989121234567, 00989121234567.",
  );

const singleReceptorSchema = z
  .string()
  .min(1)
  .describe(
    "Exactly one Iranian mobile number. Accepted forms: 09121234567, 9121234567, +989121234567, 00989121234567.",
  );

const messageSchema = z
  .string()
  .min(1)
  .max(MAX_MESSAGE_LENGTH)
  .describe("SMS text, at most 500 characters. Persian and English are both supported.");

const otpRecordIdSchema = z
  .number()
  .int()
  .positive()
  .optional()
  .describe(
    "Melipayamak OTP settings record id (sent as `with`). Omit it when the account has a single OTP settings record; Melipayamak then uses the first record.",
  );

const recIdsSchema = z
  .union([
    z.string().min(1),
    z
      .array(z.union([z.string().min(1), z.number().int()]))
      .min(1)
      .max(MAX_REC_IDS),
  ])
  .describe(
    "One to 100 Melipayamak delivery record ids (recId), as a comma-separated string or an array. Numeric ids only.",
  );

const sendAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: true,
} as const;

const readAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

export function registerTools(server: McpServer): void {
  server.registerTool(
    "melipayamak_send_sms",
    {
      title: "Send a real SMS",
      description:
        "Send a real SMS through Melipayamak to 1-5 Iranian mobile numbers. This sends an actual paid SMS to real people; only call it after the user explicitly asked for it and confirmed the recipients, sender line, and exact message text. The message is limited to 500 characters. One recipient uses the simple endpoint; two to five use the advanced endpoint. Requires confirm: true. Persian example: «به شماره ۰۹۱۲… پیام «سلام» را با خط ۵۰۰۰… بفرست».",
      inputSchema: {
        receptor: receptorListSchema,
        message: messageSchema,
        sender: senderSchema,
        confirm: confirmSchema,
      },
      annotations: sendAnnotations,
    },
    async ({ receptor, message, sender }): Promise<CallToolResult> => {
      const receptors = parseReceptors(receptor);
      if (!receptors.ok) {
        return errorResult(new MelipayamakError(receptors.error));
      }
      if (message.trim().length === 0) {
        return errorResult(
          new MelipayamakError("The message must not be empty or only whitespace."),
        );
      }

      const resolvedSender = resolveSender(sender);
      if (!resolvedSender.ok) {
        return errorResult(new MelipayamakError(resolvedSender.error));
      }

      try {
        const result = await sendSms({
          recipients: receptors.value,
          message,
          sender: resolvedSender.value,
        });
        return jsonResult({
          sent: true,
          rec_ids: result.data,
          recipients_count: receptors.value.length,
          source: SOURCE,
          retrieved_at: result.retrieved_at,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "melipayamak_send_otp",
    {
      title: "Send a real OTP message",
      description:
        "Send a real one-time-password SMS through Melipayamak's OTP service to exactly one Iranian mobile number. Melipayamak generates the code, sends it, and returns it as `code` so the calling system can verify the user. This sends an actual paid SMS; only call it after the user explicitly asked for it and confirmed the recipient. The account needs an OTP service configured in the Melipayamak console. Do not print the returned code to the user. Requires confirm: true. Persian example: «یک رمز یکبار مصرف برای ۰۹۱۲… بفرست».",
      inputSchema: {
        receptor: singleReceptorSchema,
        otp_record_id: otpRecordIdSchema,
        confirm: confirmSchema,
      },
      annotations: sendAnnotations,
    },
    async ({ receptor, otp_record_id }): Promise<CallToolResult> => {
      const normalizedReceptor = normalizeIranMobile(receptor);
      if (normalizedReceptor === undefined) {
        return errorResult(
          new MelipayamakError(
            `Invalid Iranian mobile number ${maskPhone(receptor)}. Use a number such as 09121234567.`,
          ),
        );
      }

      try {
        const result = await sendOtp({
          recipient: normalizedReceptor,
          otpRecordId: otp_record_id,
        });
        return jsonResult({
          sent: true,
          code: result.data,
          source: SOURCE,
          retrieved_at: result.retrieved_at,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "melipayamak_message_status",
    {
      title: "Check SMS delivery status",
      description:
        "Read delivery status for up to 100 Melipayamak delivery record ids (recId). Read-only; sends nothing. Returns the Persian status text Melipayamak reports plus a plain-language English meaning. Codes: 1 = delivered to phone, 0 = sent to carrier, 8 = reached carrier, 2 = not delivered, 100 = unknown, 200 = sent, 300 = filtered, 400 = in the send queue, 500 = not accepted, -1 = not sent. Persian example: «وضعیت پیامک با شناسه ۳۷۴۱۴۳۷۴۱۴ را بگو».",
      inputSchema: {
        rec_ids: recIdsSchema,
      },
      annotations: readAnnotations,
    },
    async ({ rec_ids }): Promise<CallToolResult> => {
      const ids = parseRecIds(rec_ids);
      if (!ids.ok) {
        return errorResult(new MelipayamakError(ids.error));
      }

      try {
        const result = await messageStatus(ids.value);
        return jsonResult({
          results: result.data,
          source: SOURCE,
          retrieved_at: result.retrieved_at,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "melipayamak_account_credit",
    {
      title: "Read Melipayamak account credit",
      description:
        "Read the Melipayamak account's remaining credit. Read-only; sends nothing. Melipayamak returns the amount in Rials; this tool also converts it to Tomans (1 Toman = 10 Rials). Persian example: «اعتبار ملی پیامک چقدر است؟».",
      inputSchema: {},
      annotations: readAnnotations,
    },
    async (): Promise<CallToolResult> => {
      try {
        const result = await getAccountCredit();
        return jsonResult({
          account: result.data,
          source: SOURCE,
          retrieved_at: result.retrieved_at,
          cached: result.cached,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}

type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

function parseReceptors(input: string | string[]): ParseResult<string[]> {
  const rawItems = Array.isArray(input) ? input : input.split(",");
  const items = rawItems.map((item) => item.trim()).filter((item) => item.length > 0);

  if (items.length === 0) {
    return {
      ok: false,
      error:
        "At least one receptor is required. Use 1-5 Iranian mobile numbers such as 09121234567.",
    };
  }
  if (items.length > MAX_RECIPIENTS) {
    return {
      ok: false,
      error: "At most 5 receptors are allowed per call. Split the recipients into groups of 5.",
    };
  }

  const normalized: string[] = [];
  for (const item of items) {
    const mobile = normalizeIranMobile(item);
    if (mobile === undefined) {
      return {
        ok: false,
        error: `Invalid Iranian mobile number ${maskPhone(item)}. Use a number such as 09121234567, +989121234567, or 00989121234567.`,
      };
    }
    normalized.push(mobile);
  }

  if (new Set(normalized).size !== normalized.length) {
    return {
      ok: false,
      error: "Duplicate receptors are not allowed; sending twice would cost twice.",
    };
  }

  return { ok: true, value: normalized };
}

function parseRecIds(input: string | Array<string | number>): ParseResult<number[]> {
  const rawItems = Array.isArray(input) ? input.map((item) => String(item)) : input.split(",");
  const items = rawItems.map((item) => item.trim()).filter((item) => item.length > 0);

  if (items.length === 0) {
    return { ok: false, error: "At least one delivery record id is required." };
  }
  if (items.length > MAX_REC_IDS) {
    return {
      ok: false,
      error: `At most ${MAX_REC_IDS} delivery record ids are allowed per call.`,
    };
  }

  const ids: number[] = [];
  for (const item of items) {
    if (!/^\d{1,20}$/.test(item)) {
      return {
        ok: false,
        error: `Invalid delivery record id ${item.slice(0, 20)}. Melipayamak recIds are numeric.`,
      };
    }
    const parsed = Number(item);
    if (!Number.isSafeInteger(parsed)) {
      return {
        ok: false,
        error: `Delivery record id ${item.slice(0, 20)} is too large.`,
      };
    }
    ids.push(parsed);
  }

  return { ok: true, value: [...new Set(ids)] };
}

function resolveSender(explicit?: string): ParseResult<string> {
  const sender = explicit?.trim() || process.env.MELIPAYAMAK_SENDER?.trim();
  if (sender === undefined || sender.length === 0) {
    return {
      ok: false,
      error:
        "A sender line is required. Pass the sender line owned by the Melipayamak account, or set MELIPAYAMAK_SENDER in the MCP server environment.",
    };
  }
  if (/\s/.test(sender) || sender.length > 30) {
    return {
      ok: false,
      error: "The sender line is invalid. Use a line owned by this account, without spaces.",
    };
  }
  return { ok: true, value: sender };
}

function normalizeIranMobile(raw: string): string | undefined {
  const cleaned = raw.trim().replace(/[\s\-().]/g, "");
  if (!IRAN_MOBILE_PATTERN.test(cleaned)) {
    return undefined;
  }

  if (cleaned.startsWith("+98")) {
    return `0${cleaned.slice(3)}`;
  }
  if (cleaned.startsWith("0098")) {
    return `0${cleaned.slice(4)}`;
  }
  if (cleaned.startsWith("98") && cleaned.length === 12) {
    return `0${cleaned.slice(2)}`;
  }
  if (cleaned.startsWith("9") && cleaned.length === 10) {
    return `0${cleaned}`;
  }
  return cleaned;
}

function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.length < 6) {
    return "****";
  }
  return `${digits.slice(0, 4)}****${digits.slice(-2)}`;
}

function jsonResult(data: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function errorResult(error: unknown): CallToolResult {
  const message = error instanceof Error ? error.message : "The Melipayamak request failed.";
  return {
    content: [{ type: "text", text: `Error: ${redactSecrets(message)}` }],
    isError: true,
  };
}
