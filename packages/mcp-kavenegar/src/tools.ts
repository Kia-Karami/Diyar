import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  KavenegarError,
  SOURCE,
  getAccountInfo,
  messageStatus,
  redactSecrets,
  sendOtp,
  sendSms,
  type KavenegarMessage,
} from "./client.js";

const IRAN_MOBILE_PATTERN = /^(?:\+98|0098|98|0)?9\d{9}$/;
const MAX_RECIPIENTS = 5;
const MAX_MESSAGE_LENGTH = 500;
const MAX_MESSAGE_IDS = 500;
const MAX_TOKEN_LENGTH = 100;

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
    "Sender line owned by the Kavenegar account. Optional; defaults to KAVENEGAR_SENDER, then to the account's default line.",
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
    "One Iranian mobile number. Accepted forms: 09121234567, 9121234567, +989121234567, 00989121234567.",
  );

const messageSchema = z
  .string()
  .min(1)
  .max(MAX_MESSAGE_LENGTH)
  .describe("SMS text, at most 500 characters. Persian and English are both supported.");

const tokenSchema = z
  .string()
  .min(1)
  .max(MAX_TOKEN_LENGTH)
  .describe(
    "The OTP value inserted into the template's %token placeholder. Never echo this value in logs or summaries unless the user asked.",
  );

const templateSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^\S+$/, "Template name must not contain spaces.")
  .describe(
    "Name of an approved OTP template in the Kavenegar panel. The template must contain %token.",
  );

const messageIdsSchema = z
  .union([
    z.string().min(1),
    z
      .array(z.union([z.string().min(1), z.number().int()]))
      .min(1)
      .max(MAX_MESSAGE_IDS),
  ])
  .describe(
    "One to 500 Kavenegar message ids, as a comma-separated string or an array. Numeric ids only.",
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
    "kavenegar_send_sms",
    {
      title: "Send a real SMS",
      description:
        "Send a real SMS through Kavenegar to 1-5 Iranian mobile numbers. This sends an actual paid SMS to real people; only call it after the user explicitly asked for it and confirmed the recipients, sender line, and exact message text. The message is limited to 500 characters. Requires confirm: true. Persian example: «به شماره ۰۹۱۲… پیام «سلام» را بفرست».",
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
        return errorResult(new KavenegarError(receptors.error));
      }
      if (message.trim().length === 0) {
        return errorResult(new KavenegarError("The message must not be empty or only whitespace."));
      }

      const resolvedSender = resolveSender(sender);
      if (!resolvedSender.ok) {
        return errorResult(new KavenegarError(resolvedSender.error));
      }

      try {
        const result = await sendSms({
          receptors: receptors.value,
          message,
          sender: resolvedSender.value,
        });
        const messages = result.data;
        return jsonResult({
          sent: true,
          message_ids: messages.map((item) => item.message_id),
          messages,
          cost_total_rials: totalCost(messages),
          source: SOURCE,
          retrieved_at: result.retrieved_at,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "kavenegar_send_otp",
    {
      title: "Send a real OTP message",
      description:
        "Send a real one-time-password message through Kavenegar's verify/lookup endpoint using an approved template. This sends an actual SMS (or a voice call when type is call) to a real person and costs money. The template must already exist and be approved in the Kavenegar panel and contain the %token placeholder. Requires confirm: true. Persian example: «کد تایید را با الگوی myverification برای ۰۹۱۲… بفرست».",
      inputSchema: {
        receptor: singleReceptorSchema,
        token: tokenSchema,
        template: templateSchema,
        type: z
          .enum(["sms", "call"])
          .default("sms")
          .describe(
            "Delivery channel. sms sends a text message; call sends a voice call. Defaults to sms.",
          ),
        confirm: confirmSchema,
      },
      annotations: sendAnnotations,
    },
    async ({ receptor, token, template, type }): Promise<CallToolResult> => {
      const normalizedReceptor = normalizeIranMobile(receptor);
      if (normalizedReceptor === undefined) {
        return errorResult(
          new KavenegarError(
            `Invalid Iranian mobile number ${maskPhone(receptor)}. Use a number such as 09121234567.`,
          ),
        );
      }

      const tokenError = validateToken(token);
      if (tokenError !== undefined) {
        return errorResult(new KavenegarError(tokenError));
      }
      if (template.trim().length === 0) {
        return errorResult(new KavenegarError("The template name must not be empty."));
      }

      try {
        const result = await sendOtp({
          receptor: normalizedReceptor,
          token,
          template: template.trim(),
          type,
        });
        const messages = result.data;
        return jsonResult({
          sent: true,
          message_ids: messages.map((item) => item.message_id),
          messages,
          cost_total_rials: totalCost(messages),
          source: SOURCE,
          retrieved_at: result.retrieved_at,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "kavenegar_message_status",
    {
      title: "Check SMS delivery status",
      description:
        "Read delivery status for up to 500 Kavenegar message ids. Read-only; sends nothing. Returns status, status text, a plain-language meaning, and the message timestamp and cost when Kavenegar includes them. Status 10 = delivered, 11 = undelivered, 4/5 = sent to carrier, 100 = invalid or unknown id. Persian example: «وضعیت پیامک ۱۲۳۴۵۶ را بگو».",
      inputSchema: {
        message_ids: messageIdsSchema,
      },
      annotations: readAnnotations,
    },
    async ({ message_ids }): Promise<CallToolResult> => {
      const ids = parseMessageIds(message_ids);
      if (!ids.ok) {
        return errorResult(new KavenegarError(ids.error));
      }

      try {
        const result = await messageStatus(ids.value);
        const messages = result.data;
        return jsonResult({
          message_ids: messages.map((item) => item.message_id),
          messages,
          source: SOURCE,
          retrieved_at: result.retrieved_at,
          cached: result.cached,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "kavenegar_account_info",
    {
      title: "Read Kavenegar account info",
      description:
        "Read the Kavenegar account's remaining credit and account details. Read-only; sends nothing. Credit is returned in Rials and converted to Tomans. Persian example: «اعتبار کاوهنگار چقدر است؟».",
      inputSchema: {},
      annotations: readAnnotations,
    },
    async (): Promise<CallToolResult> => {
      try {
        const result = await getAccountInfo();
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

function parseMessageIds(input: string | Array<string | number>): ParseResult<string[]> {
  const rawItems = Array.isArray(input) ? input.map((item) => String(item)) : input.split(",");
  const items = rawItems.map((item) => item.trim()).filter((item) => item.length > 0);

  if (items.length === 0) {
    return { ok: false, error: "At least one message id is required." };
  }
  if (items.length > MAX_MESSAGE_IDS) {
    return {
      ok: false,
      error: `At most ${MAX_MESSAGE_IDS} message ids are allowed per call.`,
    };
  }

  const ids: string[] = [];
  for (const item of items) {
    if (!/^\d{1,20}$/.test(item)) {
      return {
        ok: false,
        error: `Invalid message id ${item.slice(0, 20)}. Kavenegar message ids are numeric.`,
      };
    }
    ids.push(item);
  }

  return { ok: true, value: [...new Set(ids)] };
}

function resolveSender(explicit?: string): ParseResult<string | undefined> {
  const sender = explicit?.trim() || process.env.KAVENEGAR_SENDER?.trim();
  if (sender === undefined || sender.length === 0) {
    return { ok: true, value: undefined };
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

function validateToken(token: string): string | undefined {
  if (token.length > MAX_TOKEN_LENGTH) {
    return `The OTP token must be at most ${MAX_TOKEN_LENGTH} characters.`;
  }
  if (/\s/.test(token)) {
    return "The OTP token must not contain spaces or line breaks.";
  }
  if (token.includes("_")) {
    return "The OTP token must not contain underscores; Kavenegar rejects them.";
  }
  return undefined;
}

function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.length < 6) {
    return "****";
  }
  return `${digits.slice(0, 4)}****${digits.slice(-2)}`;
}

function totalCost(messages: KavenegarMessage[]): number | null {
  let total = 0;
  let found = false;
  for (const message of messages) {
    if (message.cost !== null) {
      total += message.cost;
      found = true;
    }
  }
  return found ? total : null;
}

function jsonResult(data: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function errorResult(error: unknown): CallToolResult {
  const message = error instanceof Error ? error.message : "The Kavenegar request failed.";
  return {
    content: [{ type: "text", text: `Error: ${redactSecrets(message)}` }],
    isError: true,
  };
}
