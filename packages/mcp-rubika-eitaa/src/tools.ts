import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  EITAA_NO_UPDATES_MESSAGE,
  MessengerError,
  PROVIDERS,
  getMe,
  getUpdates,
  redactSecrets,
  sendMessage,
} from "./client.js";

const MAX_TEXT_LENGTH = 4096;
const MAX_LIMIT = 100;

const providerSchema = z
  .enum(["rubika", "eitaa"])
  .describe(
    "Messaging provider. rubika uses RUBIKA_BOT_TOKEN; eitaa uses EITAA_BOT_TOKEN. Each provider needs its own bot token.",
  );

const chatIdSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^\S+$/, "chat_id must not contain spaces.")
  .describe(
    "Target chat, group, or channel id as shown by the provider, for example c0A1B2C3D4 or @channelusername. Do not include a message.",
  );

const textSchema = z
  .string()
  .min(1)
  .max(MAX_TEXT_LENGTH)
  .describe(
    "Message text, at most 4096 characters. Persian and English are both supported. The text is never echoed in tool output.",
  );

const confirmSchema = z
  .literal(true)
  .describe(
    "Must be literally true. Sending posts a real message to a real chat. Set it only after the user explicitly agreed to the provider, the exact chat, and the exact text.",
  );

const offsetIdSchema = z
  .string()
  .min(1)
  .max(200)
  .optional()
  .describe(
    "Rubika only: the next_offset_id returned by the previous getUpdates call. Omit to start from the oldest available update.",
  );

const limitSchema = z
  .number()
  .int()
  .min(1)
  .max(MAX_LIMIT)
  .default(10)
  .describe("Rubika only: maximum number of updates to return, 1-100. Defaults to 10.");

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
    "messenger_send_message",
    {
      title: "Send a real Rubika or Eitaa message",
      description:
        "Send a real text message through a Rubika or Eitaa bot. This posts to an actual chat and is visible to real people; only call it after the user explicitly asked and confirmed the provider, the exact chat_id, and the exact text. Requires confirm: true. The message text is not echoed in the result. Persian example: «به شناسه چت ۱۲۳ در روبیکا پیام «سلام» را بفرست».",
      inputSchema: {
        provider: providerSchema,
        chat_id: chatIdSchema,
        text: textSchema,
        confirm: confirmSchema,
      },
      annotations: sendAnnotations,
    },
    async ({ provider, chat_id, text }): Promise<CallToolResult> => {
      if (text.trim().length === 0) {
        return errorResult(new MessengerError("The message text must not be empty.", provider));
      }

      try {
        const result = await sendMessage(provider, chat_id, text);
        return jsonResult({
          sent: true,
          provider,
          message_id: result.data.message_id,
          source: PROVIDERS[provider].source,
          retrieved_at: result.retrieved_at,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "messenger_get_me",
    {
      title: "Read the bot's own profile",
      description:
        "Read the Rubika or Eitaa bot profile behind the selected token, including the bot id and username. Read-only; sends nothing. Returns source and retrieved_at, and cached: true when the 60-second in-memory cache was used. Persian example: «اطلاعات بات روبیکا را نشان بده».",
      inputSchema: {
        provider: providerSchema,
      },
      annotations: readAnnotations,
    },
    async ({ provider }): Promise<CallToolResult> => {
      try {
        const result = await getMe(provider);
        return jsonResult({
          provider,
          me: result.data,
          source: PROVIDERS[provider].source,
          retrieved_at: result.retrieved_at,
          cached: result.cached,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "messenger_get_updates",
    {
      title: "Read pending bot updates",
      description:
        "Read pending updates (new messages, edits, and events) for a Rubika bot using long polling. Read-only; sends nothing. Pass next_offset_id from the previous call as offset_id to continue. Eitaa's official bot API has no getUpdates method, so this tool returns a clear error for provider eitaa. Persian example: «آپدیت‌های جدید بات روبیکا را بخوان».",
      inputSchema: {
        provider: providerSchema,
        offset_id: offsetIdSchema,
        limit: limitSchema,
      },
      annotations: readAnnotations,
    },
    async ({ provider, offset_id, limit }): Promise<CallToolResult> => {
      if (provider === "eitaa") {
        return errorResult(new MessengerError(EITAA_NO_UPDATES_MESSAGE, "eitaa"));
      }

      try {
        const result = await getUpdates(provider, offset_id, limit);
        return jsonResult({
          provider,
          updates: result.data.updates,
          next_offset_id: result.data.next_offset_id,
          source: PROVIDERS[provider].source,
          retrieved_at: result.retrieved_at,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}

function jsonResult(data: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function errorResult(error: unknown): CallToolResult {
  const message = error instanceof Error ? error.message : "The messaging request failed.";
  return {
    content: [{ type: "text", text: `Error: ${redactSecrets(message)}` }],
    isError: true,
  };
}
