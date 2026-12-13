import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { BrowserContext } from "playwright-core";
import { defaultSnappfoodHome, maskPhone, type SnappfoodClient } from "./client.js";

/**
 * Logs in on Snappfood's own website. Opens snappfood.ir's sign-in page,
 * where the user enters their phone number, Snappfood's captcha, and SMS code
 * themselves. Once the site has a session this class captures the JWT cookies
 * and closes the window. The MCP never sees or relays the OTP or captcha.
 */

const LOGIN_URL = "https://snappfood.ir/login/phone/";
const LOGIN_TIMEOUT_MS = 5 * 60_000;

const ACCESS_COOKIE = "jwt-access_token";
const REFRESH_COOKIE = "jwt-refresh_token";

export type LoginState =
  | { state: "idle" }
  | { state: "waiting"; startedAt: string }
  | { state: "done"; at: string }
  | { state: "failed"; error: string };

export class BrowserLogin {
  private status: LoginState = { state: "idle" };
  private running?: Promise<void>;

  constructor(
    private readonly client: SnappfoodClient,
    private readonly home: string = defaultSnappfoodHome(),
  ) {}

  getStatus(): LoginState {
    return this.status;
  }

  /** Starts the login window if it isn't open; resolves when login finishes or `waitMs` passes. */
  async start(waitMs: number): Promise<LoginState> {
    if (this.running === undefined) {
      this.status = { state: "waiting", startedAt: new Date().toISOString() };
      this.running = this.run()
        .then(() => {
          this.status = { state: "done", at: new Date().toISOString() };
        })
        .catch((error: unknown) => {
          this.status = {
            state: "failed",
            error: error instanceof Error ? error.message : String(error),
          };
        })
        .finally(() => {
          this.running = undefined;
        });
    }
    await Promise.race([this.running, new Promise((resolve) => setTimeout(resolve, waitMs))]);
    return this.status;
  }

  /** Removes the persistent browser profile (cookies, localStorage). */
  clearProfile(): void {
    rmSync(join(this.home, "browser"), { recursive: true, force: true });
  }

  private async run(): Promise<void> {
    const context = await launch(join(this.home, "browser"));
    try {
      const page = context.pages()[0] ?? (await context.newPage());
      await page.goto(LOGIN_URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
      const deadline = Date.now() + LOGIN_TIMEOUT_MS;

      while (Date.now() < deadline) {
        if (page.isClosed()) throw new Error("The login window was closed before signing in.");
        const session = await detectSession(context, page);
        if (session !== undefined) {
          this.client.adoptSession(session);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1_000));
      }
      throw new Error("Login timed out after 5 minutes. Call snappfood_login to try again.");
    } finally {
      await context.close().catch(() => {
        /* best effort */
      });
    }
  }
}

interface DetectedSession {
  accessToken: string;
  refreshToken?: string;
  phoneMasked?: string;
}

async function detectSession(
  context: BrowserContext,
  page: Awaited<ReturnType<BrowserContext["newPage"]>>,
): Promise<DetectedSession | undefined> {
  const cookies = await context.cookies().catch(() => []);
  const snapshot = await page
    .evaluate(() => {
      const result: {
        accessToken: string | null;
        refreshToken: string | null;
        phone: string | null;
      } = {
        accessToken: localStorage.getItem("heimdall_jwt_accessToken"),
        refreshToken: localStorage.getItem("heimdall_jwt_refreshToken"),
        phone: localStorage.getItem("last_login_phone"),
      };
      if (result.accessToken === null) {
        for (let index = 0; index < localStorage.length; index += 1) {
          const key = localStorage.key(index);
          if (key !== null && key.startsWith("oidc.user:")) {
            result.accessToken = localStorage.getItem(key);
            break;
          }
        }
      }
      return result;
    })
    .catch(() => undefined);

  const accessCookie = cookies.find((cookie) => cookie.name === ACCESS_COOKIE);
  const refreshCookie = cookies.find((cookie) => cookie.name === REFRESH_COOKIE);
  const accessToken = cleanValue(accessCookie?.value) ?? parseAccessToken(snapshot?.accessToken);
  if (accessToken === undefined) return undefined;

  const refreshToken = cleanValue(refreshCookie?.value) ?? cleanValue(snapshot?.refreshToken);
  const phone = cleanValue(snapshot?.phone) ?? undefined;
  const phoneMasked = maskPhone(phone);

  return {
    accessToken,
    ...(refreshToken !== undefined && { refreshToken }),
    ...(phoneMasked !== undefined && { phoneMasked }),
  };
}

/** Heimdall stores a plain token; an OIDC entry is a JSON object with access_token. */
function parseAccessToken(raw: string | null | undefined): string | undefined {
  const cleaned = cleanValue(raw);
  if (cleaned === undefined || !cleaned.startsWith("{")) return cleaned;
  try {
    const parsed = JSON.parse(cleaned) as unknown;
    if (!isObject(parsed)) return undefined;
    return cleanValue(str(parsed.access_token)) ?? cleanValue(str(parsed.accessToken));
  } catch {
    return undefined;
  }
}

function cleanValue(value: string | null | undefined): string | undefined {
  if (value === null || value === undefined) return undefined;
  const cleaned = value.trim().replace(/^"|"$/g, "");
  return cleaned === "" || cleaned === "null" || cleaned === "undefined" ? undefined : cleaned;
}

async function launch(profileRoot: string): Promise<BrowserContext> {
  mkdirSync(profileRoot, { recursive: true, mode: 0o700 });
  const { chromium, webkit } = await import("playwright-core");
  const options = {
    headless: false,
    viewport: { width: 430, height: 860 },
    locale: "fa-IR",
  };

  // Prefer the user's installed Chrome/Edge, then Playwright's Chromium/WebKit.
  for (const channel of ["chrome", "msedge"] as const) {
    try {
      return await chromium.launchPersistentContext(join(profileRoot, channel), {
        ...options,
        channel,
      });
    } catch {
      /* not installed */
    }
  }
  try {
    return await chromium.launchPersistentContext(join(profileRoot, "chromium"), options);
  } catch {
    /* not installed */
  }
  try {
    return await webkit.launchPersistentContext(join(profileRoot, "webkit"), options);
  } catch (error) {
    const detail = error instanceof Error ? (error.message.split("\n")[0] ?? "") : String(error);
    throw new Error(
      "No browser is available for Snappfood login. Install Google Chrome or Microsoft Edge, or run " +
        `\`npx playwright-core install chromium\` (or \`webkit\`). ${detail}`,
    );
  }
}

function str(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim() !== "") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
