import { rmSync } from "node:fs";
import { join } from "node:path";
import type { BrowserContext, Cookie, Page } from "playwright-core";
import {
  maskAccount,
  redactErrorMessage,
  type MaskedAccount,
  type SessionStore,
  type StoredCookie,
} from "./session.js";

/**
 * Sign-in flow for the real Digikala backend.
 *
 * It opens Digikala's own login page in a real browser window. The user enters
 * their phone number, password / OTP, and captcha there; this process never
 * sees, asks for, or relays those values. We poll Digikala's own
 * `user/profile/info/` endpoint (with the browser's cookies) until it returns
 * a user, then capture the browser's cookies and save them 0600.
 */

const LOGIN_URL = "https://www.digikala.com/users/login/";
const PROFILE_URL = "https://api.digikala.com/account/v1/user/profile/info/";
const DEFAULT_TIMEOUT_MS = 5 * 60_000;
const DEFAULT_POLL_MS = 1_500;

export type LoginState =
  | { state: "idle" }
  | { state: "waiting"; startedAt: string }
  | { state: "done"; at: string; account: MaskedAccount | null }
  | { state: "failed"; error: string };

export type BrowserLauncher = (profileRoot: string) => Promise<BrowserContext>;

export interface BrowserLoginOptions {
  launch?: BrowserLauncher;
  timeoutMs?: number;
  pollMs?: number;
}

interface ProfileFields {
  first_name: string | null;
  last_name: string | null;
  phone_number: string | null;
  email: string | null;
}

export class BrowserLogin {
  private status: LoginState = { state: "idle" };
  private running?: Promise<void>;
  private context?: BrowserContext;
  private cancelled = false;
  private readonly launch: BrowserLauncher;
  private readonly timeoutMs: number;
  private readonly pollMs: number;

  constructor(
    private readonly store: SessionStore,
    private readonly profileRoot: string,
    options: BrowserLoginOptions = {},
  ) {
    this.launch = options.launch ?? launchPersistent;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.pollMs = options.pollMs ?? DEFAULT_POLL_MS;
  }

  getStatus(): LoginState {
    return this.status;
  }

  /** Starts the window if needed; resolves when sign-in finishes or `waitMs` passes. */
  async start(waitMs: number): Promise<LoginState> {
    if (!this.running) {
      this.cancelled = false;
      this.status = { state: "waiting", startedAt: new Date().toISOString() };
      this.running = this.run()
        .then((account) => {
          if (this.cancelled) return;
          this.status = { state: "done", at: new Date().toISOString(), account };
        })
        .catch((error: unknown) => {
          if (this.cancelled) return;
          this.status = {
            state: "failed",
            error: redactErrorMessage(
              error instanceof Error && error.message !== ""
                ? error.message
                : "The sign-in window failed.",
            ),
          };
        })
        .finally(() => {
          this.running = undefined;
          this.context = undefined;
        });
    }

    await Promise.race([this.running, delay(waitMs)]);
    return this.status;
  }

  /** Closes the window (if open) and resets the state. */
  async stop(): Promise<void> {
    this.cancelled = true;
    const context = this.context;
    this.context = undefined;
    if (context !== undefined) await context.close().catch(() => undefined);
    this.status = { state: "idle" };
  }

  private async run(): Promise<MaskedAccount | null> {
    const context = await this.launch(this.profileRoot);
    this.context = context;

    try {
      const page = context.pages()[0] ?? (await context.newPage());
      await page.goto(LOGIN_URL, { waitUntil: "domcontentloaded", timeout: 60_000 });

      const deadline = Date.now() + this.timeoutMs;
      while (Date.now() < deadline) {
        if (this.cancelled) throw new Error("Sign-in cancelled.");
        if (page.isClosed()) {
          throw new Error("The Digikala sign-in window was closed before signing in.");
        }

        const profile = await readProfile(context);
        if (profile !== null) {
          const account = maskAccount(profile);
          this.store.save({
            version: 1,
            backend: "real",
            cookies: (await context.cookies()).filter(isDigikalaCookie).map(toStoredCookie),
            local_storage: await readAuthStorage(page),
            account,
            obtained_at: new Date().toISOString(),
          });
          return account;
        }

        await delay(this.pollMs);
      }

      throw new Error("Digikala sign-in timed out after 5 minutes.");
    } finally {
      await context.close().catch(() => undefined);
    }
  }
}

/** Removes the persistent browser profile. Call only from an explicit logout. */
export function clearBrowserProfile(profileRoot: string): void {
  rmSync(profileRoot, { recursive: true, force: true });
}

async function readProfile(context: BrowserContext): Promise<ProfileFields | null> {
  try {
    const response = await context.request.get(PROFILE_URL, {
      headers: { Accept: "application/json", "x-site": "DIGIKALA", "x-source": "WEB" },
      timeout: 15_000,
      failOnStatusCode: false,
    });
    if (response.status() !== 200) return null;

    const body: unknown = await response.json();
    const data = asRecord(asRecord(body)?.data);
    if (data === null) return null;

    const fields: ProfileFields = {
      first_name: asString(data.first_name),
      last_name: asString(data.last_name),
      phone_number: asString(data.phone_number),
      email: asString(data.email),
    };

    const hasIdentity =
      fields.first_name !== null ||
      fields.last_name !== null ||
      fields.phone_number !== null ||
      fields.email !== null ||
      asString(data.id) !== null ||
      typeof data.id === "number";
    return hasIdentity ? fields : null;
  } catch {
    return null;
  }
}

async function readAuthStorage(page: Page): Promise<Record<string, string>> {
  try {
    return await page.evaluate(() => {
      const storageHost = globalThis as unknown as {
        localStorage?: {
          length: number;
          key(index: number): string | null;
          getItem(key: string): string | null;
        };
      };
      const storage = storageHost.localStorage;
      if (storage === undefined) return {};

      const out: Record<string, string> = {};
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        // Only token/auth values are needed. Do not capture a whole user object.
        if (key === null || key === "" || !/(token|auth)/i.test(key)) continue;
        const value = storage.getItem(key);
        if (value !== null && value.length <= 4096) out[key] = value;
      }
      return out;
    });
  } catch {
    return {};
  }
}

function isDigikalaCookie(cookie: Cookie): boolean {
  const domain = cookie.domain.toLowerCase().replace(/^\./, "");
  return domain === "digikala.com" || domain.endsWith(".digikala.com");
}

function toStoredCookie(cookie: Cookie): StoredCookie {
  return {
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    path: cookie.path,
    expires: cookie.expires > 0 ? cookie.expires : null,
    http_only: cookie.httpOnly,
    secure: cookie.secure,
    same_site: cookie.sameSite ?? null,
  };
}

async function launchPersistent(profileRoot: string): Promise<BrowserContext> {
  const { chromium, webkit } = await import("playwright-core");
  const options = { headless: false, viewport: { width: 430, height: 860 }, locale: "fa-IR" };

  // Prefer the user's installed Chrome/Edge. A profile is browser-specific, so
  // each channel gets its own directory under ~/.diyar/digikala/browser.
  for (const channel of ["chrome", "msedge"] as const) {
    try {
      return await chromium.launchPersistentContext(join(profileRoot, channel), {
        ...options,
        channel,
      });
    } catch {
      /* this channel is not installed */
    }
  }

  try {
    return await chromium.launchPersistentContext(join(profileRoot, "chromium"), options);
  } catch {
    /* no bundled Chromium */
  }

  try {
    return await webkit.launchPersistentContext(join(profileRoot, "webkit"), options);
  } catch (error) {
    const detail = error instanceof Error ? error.message.split("\n")[0] : undefined;
    throw new Error(
      "No browser is available for Digikala sign-in. Install Google Chrome or run " +
        "`npx playwright-core install chromium`." +
        (detail === undefined ? "" : ` (${detail.slice(0, 200)})`),
    );
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}
