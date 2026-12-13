import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  MAX_MESSAGE_LENGTH,
  SOURCE,
  TelegramError,
  getChat,
  getMe,
  getUpdates,
  redactSecrets,
  sendMessage,
} from "./client.js";

const confirmSchema = z
  .literal(true)
  .describe(
    "Must be literally true. Sending posts a real message to a real Telegram chat. Set it only after the user explicitly agreed to the chat and the exact text.",
  );

const chatIdSchema = z
  .union([z.number().int(), z.string().trim().min(1).max(100)])
  .describe(
    "Target chat: the numeric chat id (for example -1001234567890), a public @username, or a t.me link target. The bot must already be able to reach this chat.",
  );

const textSchema = z
  .string()
  .min(1)
  .max(MAX_MESSAGE_LENGTH)
  .describe(
    `Message text, 1-${MAX_MESSAGE_LENGTH} characters. Persian and English are both supported. Longer messages are rejected before any request is made.`,
  );

const parseModeSchema = z
  .enum(["HTML", "MarkdownV2", "Markdown"])
  .optional()
  .describe(
    "Optional formatting parser. HTML and MarkdownV2 are the current options; Markdown is the legacy mode. Leave it unset for plain text.",
  );

const disablePreviewSchema = z
  .boolean()
  .optional()
  .describe("Set true to disable link previews in the sent message. Defaults to false.");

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

const updatesAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
} as const;

export function registerTools(server: McpServer): void {
  server.registerTool(
    "telegram_send_message",
    {
      title: "Send a real Telegram message",
      description: `Send a message to a Telegram chat as the configured bot. This posts a real message to a real chat; only call it after the user explicitly asked for it and confirmed the chat_id and the exact text. The text is limited to ${MAX_MESSAGE_LENGTH} characters, and the bot must already be able to reach the chat. Requires confirm: true. Persian example: «به چت @mychannel پیام «سلام» را بفرست».`,
      inputSchema: {
        chat_id: chatIdSchema,
        text: textSchema,
        parse_mode: parseModeSchema,
        disable_preview: disablePreviewSchema,
        confirm: confirmSchema,
      },
      annotations: sendAnnotations,
    },
    async ({ chat_id, text, parse_mode, disable_preview }): Promise<CallToolResult> => {
      if (text.trim().length === 0) {
        return errorResult(
          new TelegramError("The message text must not be empty or only whitespace."),
        );
      }

      try {
        const result = await sendMessage({
          chatId: chat_id,
          text,
          parseMode: parse_mode,
          disablePreview: disable_preview === true,
        });
        return jsonResult({
          sent: true,
          message_id: result.data.message_id,
          date: result.data.date,
          date_iso: result.data.date_iso,
          chat: result.data.chat,
          source: SOURCE,
          retrieved_at: result.retrieved_at,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "telegram_get_me",
    {
      title: "Read the bot's own profile",
      description:
        "Read the profile of the bot that TELEGRAM_BOT_TOKEN belongs to: id, name, username, and language. Read-only; sends nothing. Useful for checking that the token works. Persian example: «مشخصات ربات تلگرام را نشان بده».",
      inputSchema: {},
      annotations: readAnnotations,
    },
    async (): Promise<CallToolResult> => {
      try {
        const result = await getMe();
        return jsonResult({
          user: result.data,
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
    "telegram_get_updates",
    {
      title: "Read pending bot updates",
      description:
        "Read pending updates for the bot with getUpdates: incoming messages and other updates in chats the bot can see. Read-only; sends nothing. Pass the previous last update_id + 1 as offset to confirm earlier updates. Telegram keeps updates for 24 hours, and getUpdates does not work while a webhook is set. Persian example: «پیام‌های جدید ربات را بخوان».",
      inputSchema: {
        offset: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe(
            "Identifier of the first update to return. Use the previous call's last update_id + 1 to confirm those updates. Omit to read from the oldest pending update.",
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(100)
          .describe("Maximum number of updates to return, 1-100. Defaults to 100."),
        timeout: z
          .number()
          .int()
          .min(0)
          .max(10)
          .default(0)
          .describe(
            "Long-polling timeout in seconds, 0-10. Defaults to 0 (return immediately). Capped at 10 so the request stays inside the server's 15-second HTTP timeout.",
          ),
      },
      annotations: updatesAnnotations,
    },
    async ({ offset, limit, timeout }): Promise<CallToolResult> => {
      try {
        const result = await getUpdates({ offset, limit, timeout });
        return jsonResult({
          updates: result.data,
          count: result.data.length,
          source: SOURCE,
          retrieved_at: result.retrieved_at,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "telegram_get_chat",
    {
      title: "Read a Telegram chat",
      description:
        "Read details about one chat the bot can access: id, type, title, username, description, and member count when Telegram returns it. Read-only; sends nothing. Works for private chats that have messaged the bot, groups the bot is in, and public channels or groups. Persian example: «اطلاعات چت @mychannel را بگو».",
      inputSchema: {
        chat_id: chatIdSchema,
      },
      annotations: readAnnotations,
    },
    async ({ chat_id }): Promise<CallToolResult> => {
      try {
        const result = await getChat(chat_id);
        return jsonResult({
          chat: result.data,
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

function jsonResult(data: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function errorResult(error: unknown): CallToolResult {
  const message = error instanceof Error ? error.message : "The Telegram request failed.";
  return {
    content: [{ type: "text", text: `Error: ${redactSecrets(message)}` }],
    isError: true,
  };
}
