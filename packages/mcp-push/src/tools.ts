import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  PROVIDERS,
  PushError,
  getProviderStatus,
  requireProviderConfig,
  sendNotification,
} from "./client.js";

const MAX_TITLE_LENGTH = 200;
const MAX_BODY_LENGTH = 4000;
const MAX_TARGET_LENGTH = 500;

const providerSchema = z.enum(["pushe", "chabok"]).describe("Push provider: pushe or chabok.");

const titleSchema = z
  .string()
  .min(1)
  .max(MAX_TITLE_LENGTH)
  .refine((value) => value.trim().length > 0, "Title must not be only whitespace.")
  .describe("Exact notification title, 1-200 characters. It is sent unchanged.");

const bodySchema = z
  .string()
  .min(1)
  .max(MAX_BODY_LENGTH)
  .refine((value) => value.trim().length > 0, "Body must not be only whitespace.")
  .describe("Exact notification body text, 1-4000 characters. It is sent unchanged.");

const targetSchema = z
  .string()
  .min(1)
  .max(MAX_TARGET_LENGTH)
  .refine((value) => value.trim().length > 0, "Target must not be only whitespace.")
  .optional()
  .describe(
    "One recipient. Pushe: a custom_id assigned by your app through the Pushe SDK. Chabok: a Chabok userId. When omitted, the notification is broadcast to all users of the configured app; the result states this.",
  );

const confirmSchema = z
  .literal(true)
  .describe(
    "Must be literally true. This sends a real push notification to real devices and cannot be undone. Set it only after the user explicitly agreed to the provider, the exact title and body, and the audience.",
  );

const sendAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: true,
} as const;

const localReadAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

export function registerTools(server: McpServer): void {
  server.registerTool(
    "push_send_notification",
    {
      title: "Send a real push notification",
      description:
        "Send a real push notification through Pushe or Chabok. This delivers a notification to real devices and cannot be undone; only call it after the user explicitly asked for it and confirmed the provider, the exact title and body, and the audience. Without target, it is broadcast to all users of the configured app (Pushe simple notification; Chabok notifyUsers with target {}), and the result states that. With target, it goes to one recipient: a Pushe custom_id or a Chabok userId. Requires confirm: true. Persian example: «با پوشه اعلانی با عنوان «سلام» و متن «به دیار خوش آمدید» برای همه کاربران بفرست».",
      inputSchema: {
        provider: providerSchema,
        title: titleSchema,
        body: bodySchema,
        target: targetSchema,
        confirm: confirmSchema,
      },
      annotations: sendAnnotations,
    },
    async ({ provider, title, body, target }): Promise<CallToolResult> => {
      try {
        const result = await sendNotification({ provider, title, body, target });
        return jsonResult(result);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "push_provider_info",
    {
      title: "Show push provider setup",
      description:
        "Show the Pushe or Chabok configuration: required environment variables, API base URL, auth style, send endpoints, and whether the token and app id are set. Read-only; sends nothing and never returns token values. Persian example: «تنظیمات پوشه را نشان بده».",
      inputSchema: {
        provider: providerSchema
          .optional()
          .describe("Provider to describe. When omitted, both Pushe and Chabok are returned."),
      },
      annotations: localReadAnnotations,
    },
    ({ provider }): CallToolResult => {
      const providers = provider === undefined ? PROVIDERS : [provider];
      return jsonResult({
        providers: providers.map((item) => getProviderStatus(item)),
        source: "pushe-docs+chabok-docs",
        retrieved_at: new Date().toISOString(),
      });
    },
  );

  server.registerTool(
    "push_validate_token",
    {
      title: "Check push credentials are configured",
      description:
        "Check that the selected provider's token and app id environment variables are set and locally well-formed. Read-only and offline: it sends nothing. Neither Pushe nor Chabok documents a token-introspection endpoint, so this cannot prove the token is accepted remotely; only a successful send proves that. The result says remote_checked: false. Persian example: «توکن چابک را بررسی کن».",
      inputSchema: {
        provider: providerSchema,
      },
      annotations: localReadAnnotations,
    },
    ({ provider }): CallToolResult => {
      try {
        const status = getProviderStatus(provider);
        requireProviderConfig(provider);

        return jsonResult({
          provider,
          ready: true,
          token_configured: status.token_configured,
          app_id_configured: status.app_id_configured,
          locally_well_formed: true,
          remote_checked: false,
          notification_sent: false,
          note: "Configuration is complete. Neither Pushe nor Chabok documents a token-introspection endpoint, so remote validity is only proven by a successful send. No notification was sent.",
          source: status.source,
          retrieved_at: new Date().toISOString(),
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
  const message =
    error instanceof PushError
      ? error.message
      : error instanceof Error
        ? error.message
        : "Unknown error while contacting the push provider.";

  return {
    content: [{ type: "text", text: `Error: ${message}` }],
    isError: true,
  };
}
