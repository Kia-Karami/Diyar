/**
 * Minimal, dependency-free client for the Pushe and Chabok push APIs.
 *
 * Pushe docs: https://docs.pushe.co/docs/mobile-api/intro
 *   - auth: `Authorization: Token <PUSHE_TOKEN>`
 *   - broadcast: POST https://api.pushe.co/v2/messaging/notifications/
 *   - targeted:  POST https://api.pushe.co/v2/messaging/rapid/ (custom_id)
 *
 * Chabok docs (official docs repository):
 *   https://github.com/chabok-io/chabok-docs/blob/dev/rest-api/send-push-notification.md
 *   - auth: `access_token` query parameter
 *   - production base: https://{APP_ID}.push.adpdigital.com/api
 *   - broadcast: POST /push/notifyUsers (target: {})
 *   - targeted:  POST /push/notifyUser (userId)
 *
 * Sending is non-idempotent. A network error or 5xx may still mean the
 * notification was accepted, so this client never retries a send.
 */

const REQUEST_TIMEOUT_MS = 15_000;
const USER_AGENT = "diyar-mcp/push (+https://github.com/Kia-Karami/Diyar)";

export const PROVIDERS = ["pushe", "chabok"] as const;
export type Provider = (typeof PROVIDERS)[number];

const TOKEN_ENV: Record<Provider, string> = {
  pushe: "PUSHE_TOKEN",
  chabok: "CHABOK_TOKEN",
};

const APP_ID_ENV: Record<Provider, string> = {
  pushe: "PUSHE_APP_ID",
  chabok: "CHABOK_APP_ID",
};

const SETUP_URLS: Record<Provider, string> = {
  pushe: "https://console.pushe.co",
  chabok: "https://github.com/chabok-io/chabok-docs/blob/dev/rest-api/guide.md",
};

const DOCS_URLS: Record<Provider, string> = {
  pushe: "https://docs.pushe.co/docs/mobile-api/intro",
  chabok: "https://github.com/chabok-io/chabok-docs/blob/dev/rest-api/send-push-notification.md",
};

const SOURCES: Record<Provider, string> = {
  pushe: "pushe-api",
  chabok: "chabok-api",
};

const BROADCAST_BEHAVIOR: Record<Provider, string> = {
  pushe:
    "Without target, Pushe's simple notification is sent to every user of the configured app (documented default).",
  chabok:
    "Without target, Chabok notifyUsers is called with target {} to every user of the configured app (documented default).",
};

type Env = Record<string, string | undefined>;

export class PushError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PushError";
  }
}

export interface ProviderStatus {
  provider: Provider;
  token_env: string;
  app_id_env: string;
  token_configured: boolean;
  app_id_configured: boolean;
  missing_env: string[];
  base_url: string;
  docs_url: string;
  setup_url: string;
  auth: string;
  broadcast_behavior: string;
  endpoints: {
    broadcast: string;
    targeted: string;
  };
  source: string;
  retrieved_at: string;
}

export interface ProviderConfig {
  provider: Provider;
  token: string;
  appId: string;
  baseUrl: string;
  source: string;
}

export interface SendNotificationInput {
  provider: Provider;
  title: string;
  body: string;
  target?: string;
}

export interface SendNotificationResult {
  sent: true;
  provider: Provider;
  mode: "broadcast" | "targeted";
  target_type: "custom_id" | "user_id" | null;
  target_count: number | null;
  broadcast: boolean;
  broadcast_scope: string | null;
  http_status: number;
  malformed_response: boolean;
  response: unknown;
  source: string;
  retrieved_at: string;
}

/**
 * Remove tokens and access_token query values from text. Safe to call with
 * undefined or short values. Used for provider responses and defensive error
 * formatting; request URLs are never included in errors.
 */
export function redactSecrets(text: string, secrets: Array<string | undefined> = []): string {
  let redacted = text;

  for (const secret of secrets) {
    const value = secret?.trim();
    if (value === undefined || value.length === 0) {
      continue;
    }
    redacted = redacted.split(value).join("[REDACTED]");
    const encoded = encodeURIComponent(value);
    if (encoded !== value) {
      redacted = redacted.split(encoded).join("[REDACTED]");
    }
  }

  return redacted.replace(/access_token=[^&\s"'<>]+/gi, "access_token=[REDACTED]");
}

export function getProviderStatus(provider: Provider, env: Env = process.env): ProviderStatus {
  const token = env[TOKEN_ENV[provider]]?.trim();
  const appId = env[APP_ID_ENV[provider]]?.trim();
  const missing: string[] = [];
  if (token === undefined || token.length === 0) {
    missing.push(TOKEN_ENV[provider]);
  }
  if (appId === undefined || appId.length === 0) {
    missing.push(APP_ID_ENV[provider]);
  }

  const baseUrl =
    provider === "pushe"
      ? "https://api.pushe.co"
      : `https://${appId !== undefined && appId.length > 0 ? appId : "{CHABOK_APP_ID}"}.push.adpdigital.com/api`;

  return {
    provider,
    token_env: TOKEN_ENV[provider],
    app_id_env: APP_ID_ENV[provider],
    token_configured: token !== undefined && token.length > 0,
    app_id_configured: appId !== undefined && appId.length > 0,
    missing_env: missing,
    base_url: baseUrl,
    docs_url: DOCS_URLS[provider],
    setup_url: SETUP_URLS[provider],
    auth:
      provider === "pushe"
        ? "Authorization: Token <PUSHE_TOKEN> (header)"
        : "access_token=<CHABOK_TOKEN> (query parameter)",
    broadcast_behavior: BROADCAST_BEHAVIOR[provider],
    endpoints: {
      broadcast:
        provider === "pushe"
          ? "POST https://api.pushe.co/v2/messaging/notifications/"
          : "POST https://{CHABOK_APP_ID}.push.adpdigital.com/api/push/notifyUsers",
      targeted:
        provider === "pushe"
          ? "POST https://api.pushe.co/v2/messaging/rapid/"
          : "POST https://{CHABOK_APP_ID}.push.adpdigital.com/api/push/notifyUser",
    },
    source: `${provider}-docs`,
    retrieved_at: new Date().toISOString(),
  };
}

export function requireProviderConfig(provider: Provider, env: Env = process.env): ProviderConfig {
  const token = env[TOKEN_ENV[provider]]?.trim();
  if (token === undefined || token.length === 0) {
    throw new PushError(
      `${TOKEN_ENV[provider]} is not set. Create an access token at ${SETUP_URLS[provider]} and set ${TOKEN_ENV[provider]} in the MCP server environment, then restart the server.`,
    );
  }

  const appId = env[APP_ID_ENV[provider]]?.trim();
  if (appId === undefined || appId.length === 0) {
    throw new PushError(
      `${APP_ID_ENV[provider]} is not set. Copy the app id from ${SETUP_URLS[provider]} and set ${APP_ID_ENV[provider]} in the MCP server environment, then restart the server.`,
    );
  }

  if (provider === "chabok" && !isValidChabokAppId(appId)) {
    throw new PushError(
      `CHABOK_APP_ID must be a single hostname label (letters, digits, and hyphens, at most 63 characters). Check the app id in the Chabok panel.`,
    );
  }

  if (provider === "pushe" && /[\s/]/.test(appId)) {
    throw new PushError(
      "PUSHE_APP_ID must not contain whitespace or slashes. Copy the app id from https://console.pushe.co.",
    );
  }

  return {
    provider,
    token,
    appId,
    baseUrl:
      provider === "pushe" ? "https://api.pushe.co" : `https://${appId}.push.adpdigital.com/api`,
    source: SOURCES[provider],
  };
}

export async function sendNotification(
  input: SendNotificationInput,
  env: Env = process.env,
): Promise<SendNotificationResult> {
  const config = requireProviderConfig(input.provider, env);
  const request = buildRequest(config, input);
  const secrets = [config.token, input.target, input.title, input.body];

  let response: Response;
  try {
    response = await fetch(request.url, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(request.payload),
      // A redirect could forward the Pushe Authorization header or Chabok
      // access_token to another host. Treat it as a failed send instead.
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new PushError(networkErrorMessage(config.provider, error));
  }

  const raw = await response.text().catch(() => "");
  const parsed = parseJson(raw);

  if (!response.ok) {
    throw new PushError(httpErrorMessage(config.provider, response.status));
  }

  const targeted = input.target !== undefined;

  return {
    sent: true,
    provider: config.provider,
    mode: targeted ? "targeted" : "broadcast",
    target_type: targeted ? (config.provider === "pushe" ? "custom_id" : "user_id") : null,
    target_count: targeted ? 1 : null,
    broadcast: !targeted,
    broadcast_scope: targeted ? null : BROADCAST_BEHAVIOR[config.provider],
    http_status: response.status,
    malformed_response: parsed === undefined,
    response: sanitizeValue(parsed, secrets),
    source: config.source,
    retrieved_at: new Date().toISOString(),
  };
}

interface BuiltRequest {
  url: string;
  headers: Record<string, string>;
  payload: Record<string, unknown>;
}

function buildRequest(config: ProviderConfig, input: SendNotificationInput): BuiltRequest {
  const targeted = input.target !== undefined;

  if (config.provider === "pushe") {
    if (targeted) {
      return {
        url: `${config.baseUrl}/v2/messaging/rapid/`,
        headers: pusheHeaders(config.token),
        payload: {
          app_id: config.appId,
          custom_id: [input.target],
          data: { title: input.title, content: input.body },
        },
      };
    }

    return {
      url: `${config.baseUrl}/v2/messaging/notifications/`,
      headers: pusheHeaders(config.token),
      payload: {
        app_ids: config.appId,
        data: { title: input.title, content: input.body },
      },
    };
  }

  const url = new URL(`${config.baseUrl}/push/${targeted ? "notifyUser" : "notifyUsers"}`);
  url.searchParams.set("access_token", config.token);

  return {
    url: url.toString(),
    headers: chabokHeaders(),
    payload: targeted
      ? {
          userId: input.target,
          content: input.body,
          notification: { title: input.title, body: input.body },
        }
      : {
          target: {},
          content: input.body,
          notification: { title: input.title, body: input.body },
        },
  };
}

function pusheHeaders(token: string): Record<string, string> {
  return {
    Accept: "application/json",
    "Content-Type": "application/json",
    Authorization: `Token ${token}`,
    "User-Agent": USER_AGENT,
  };
}

function chabokHeaders(): Record<string, string> {
  return {
    Accept: "application/json",
    "Content-Type": "application/json",
    "User-Agent": USER_AGENT,
  };
}

function httpErrorMessage(provider: Provider, status: number): string {
  const label = provider === "pushe" ? "Pushe" : "Chabok";

  if (status === 401 || status === 403) {
    return `${label} rejected the token (HTTP ${status}). Set a valid ${TOKEN_ENV[provider]} in the MCP server environment and restart the server.`;
  }

  if (status === 404) {
    return `${label} returned HTTP 404. Check that ${APP_ID_ENV[provider]} matches an existing app with the push API enabled.`;
  }

  if (status === 429) {
    return `${label} rate-limited the request (HTTP 429). No retry was attempted. Wait, then check the ${label} panel before trying again.`;
  }

  if (status >= 500) {
    return `${label} returned HTTP ${status}. The notification may or may not have been accepted. Check the ${label} panel before retrying, to avoid sending it twice.`;
  }

  return `${label} rejected the request (HTTP ${status}). Check the exact title, body, target, and app configuration, then try again.`;
}

function networkErrorMessage(provider: Provider, error: unknown): string {
  const label = provider === "pushe" ? "Pushe" : "Chabok";
  const timedOut = error instanceof Error && error.name === "TimeoutError";
  const reason = timedOut
    ? `${label} did not respond within 15 seconds.`
    : `Could not reach ${label}.`;

  return `${reason} The notification may or may not have been accepted. Check the ${label} panel before retrying, to avoid sending it twice.`;
}

function isValidChabokAppId(appId: string): boolean {
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(appId);
}

function parseJson(raw: string): unknown | undefined {
  if (raw.trim().length === 0) {
    return undefined;
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

function sanitizeValue(value: unknown, secrets: Array<string | undefined>, depth = 0): unknown {
  if (depth > 6) {
    return "[truncated]";
  }

  if (typeof value === "string") {
    return redactSecrets(value, secrets).slice(0, 1000);
  }

  if (typeof value === "number" || typeof value === "boolean" || value === null) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeValue(item, secrets, depth + 1));
  }

  if (isRecord(value)) {
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value).slice(0, 50)) {
      output[redactSecrets(key, secrets)] = sanitizeValue(item, secrets, depth + 1);
    }
    return output;
  }

  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
