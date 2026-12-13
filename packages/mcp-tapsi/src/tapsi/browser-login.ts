import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { BrowserContext, Cookie } from "playwright-core";
import { defaultTapsiHome, maskPhone, type StoredCookie, type TapsiClient } from "./client.js";

/**
 * Logs in on Tapsi's own web app. app.tapsi.cab redirects to
 * accounts.tapsi.ir/login, where the user enters their phone number, Tapsi's
 * captcha, and SMS code. Once the site has a session we keep its cookies and
 * close the window. This server never sees or relays the OTP or captcha.
 */

const APP_URL = "https://app.tapsi.cab/";
const LOGIN_TIMEOUT_MS = 5 * 60_000;

export type LoginState =
  | { state: "idle" }
  | { state: "waiting"; startedAt: string }
  | { state: "done"; at: string }
  | { state: "failed"; error: string };

export class BrowserLogin {
  private status: LoginState = { state: "idle" };
  private running?: Promise<void>;

  constructor(
    private readonly client: TapsiClient,
    private readonly home: string = defaultTapsiHome(),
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
      await page.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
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
      throw new Error("Login timed out after 5 minutes. Call tapsi_login to try again.");
    } finally {
      await context.close().catch(() => {
        /* best effort */
      });
    }
  }
}

interface DetectedSession {
  cookies: StoredCookie[];
  phoneMasked?: string;
  userId?: string;
}

async function detectSession(
  context: BrowserContext,
  page: Awaited<ReturnType<BrowserContext["newPage"]>>,
): Promise<DetectedSession | undefined> {
  const cookies = await context.cookies().catch(() => []);
  const snapshot = await page
    .evaluate(() => {
      const result: {
        isSignedIn: string | null;
        phoneNumber: string | null;
        userId: string | null;
        oidc: string | null;
      } = {
        isSignedIn: localStorage.getItem("isSignedIn"),
        phoneNumber: localStorage.getItem("phoneNumber"),
        userId: localStorage.getItem("userId"),
        oidc: null,
      };
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (key !== null && key.startsWith("oidc.user:")) {
          result.oidc = localStorage.getItem(key);
          break;
        }
      }
      return result;
    })
    .catch(() => undefined);

  const oidc = parseOidcUser(snapshot?.oidc);
  const tokenCookie = cookies.find(
    (cookie) =>
      cookie.name === "token" && isUsableCookieValue(cookie.value) && isTapsiDomain(cookie.domain),
  );
  if (
    tokenCookie === undefined &&
    (snapshot?.isSignedIn !== "true" || oidc?.accessToken === undefined)
  ) {
    return undefined;
  }

  const stored = cookies
    .filter((cookie) => isTapsiDomain(cookie.domain) && isUsableCookieValue(cookie.value))
    .map(toStoredCookie);
  if (tokenCookie === undefined && oidc?.accessToken !== undefined) {
    // The web app also sets a `token` cookie from the OIDC session. Mirror that.
    stored.push({
      name: "token",
      value: oidc.accessToken,
      domain: ".tapsi.cab",
      path: "/",
      secure: true,
    });
  }
  if (!stored.some((cookie) => cookie.name === "token" && isUsableCookieValue(cookie.value))) {
    return undefined;
  }

  const phone = oidc?.phone ?? snapshot?.phoneNumber ?? undefined;
  const userId = oidc?.sub ?? snapshot?.userId ?? undefined;
  return {
    cookies: stored,
    ...(maskPhone(phone) !== undefined && { phoneMasked: maskPhone(phone) }),
    ...(userId !== null && userId !== undefined && userId !== "null" && { userId }),
  };
}

function toStoredCookie(cookie: Cookie): StoredCookie {
  return {
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    path: cookie.path,
    ...(cookie.expires > 0 && { expires: cookie.expires * 1000 }),
    ...(cookie.httpOnly && { httpOnly: true }),
    ...(cookie.secure && { secure: true }),
    ...(cookie.sameSite !== undefined && { sameSite: cookie.sameSite }),
  };
}

function isTapsiDomain(domain: string): boolean {
  const clean = domain.replace(/^\./, "");
  return clean === "tapsi.cab" || clean.endsWith(".tapsi.cab");
}

function isUsableCookieValue(value: string): boolean {
  const cleaned = value.trim().replace(/^"|"$/g, "");
  return cleaned !== "" && cleaned !== "null" && cleaned !== "undefined";
}

interface OidcUser {
  accessToken?: string;
  phone?: string;
  sub?: string;
}

function parseOidcUser(raw: string | null | undefined): OidcUser | undefined {
  if (raw === null || raw === undefined || raw === "") return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isObject(parsed)) return undefined;
    const profile = isObject(parsed.profile) ? parsed.profile : undefined;
    const accessToken = str(parsed.access_token);
    const phone = str(profile?.phone_number);
    const sub = str(parsed.sub);
    return {
      ...(accessToken !== undefined && { accessToken }),
      ...(phone !== undefined && { phone }),
      ...(sub !== undefined && { sub }),
    };
  } catch {
    return undefined;
  }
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
      "No browser is available for Tapsi login. Install Google Chrome or Microsoft Edge, or run " +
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
