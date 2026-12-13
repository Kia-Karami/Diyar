import type { BrowserContext } from "playwright-core";
import { browserProfileDir, redactSecrets, type SessionStore } from "./auth.js";

/**
 * Signs in on Okala's own website.
 *
 * A real browser window opens on https://www.okala.com/auth, which is Okala's
 * own sign-in page. The user enters their phone number, captcha and OTP there.
 * This process never asks for, reads or relays any of those values; it only
 * polls the browser's localStorage and cookie jar for the session token once
 * the site has it.
 */

const LOGIN_URL = "https://www.okala.com/auth";
const TIMEOUT_MS = 5 * 60_000;
const POLL_MS = 1_000;

export type LoginState =
  | { state: "idle" }
  | { state: "waiting"; startedAt: string; url: string }
  | { state: "done"; at: string }
  | { state: "failed"; error: string };

export class BrowserLogin {
  private status: LoginState = { state: "idle" };
  private running?: Promise<void>;

  constructor(private readonly store: SessionStore) {}

  getStatus(): LoginState {
    return this.status;
  }

  /** Forget the last attempt's state (used by logout). */
  reset(): void {
    this.status = { state: "idle" };
  }

  /**
   * Start the login window if it is not already open, then wait up to `waitMs`
   * for the user to finish. Resolves with the current state.
   */
  async start(waitMs: number): Promise<LoginState> {
    if (this.running === undefined) {
      this.status = {
        state: "waiting",
        startedAt: new Date().toISOString(),
        url: LOGIN_URL,
      };
      this.running = this.run()
        .then(() => {
          this.status = { state: "done", at: new Date().toISOString() };
        })
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          this.status = { state: "failed", error: redactSecrets(message) };
        })
        .finally(() => {
          this.running = undefined;
        });
    }

    await Promise.race([
      this.running,
      new Promise<void>((resolve) => {
        setTimeout(resolve, waitMs);
      }),
    ]);
    return this.status;
  }

  private async run(): Promise<void> {
    const context = await launchBrowser();
    try {
      const page = context.pages()[0] ?? (await context.newPage());
      await page.goto(LOGIN_URL, { waitUntil: "domcontentloaded" });
      await page.bringToFront().catch(() => {
        /* focus is best-effort */
      });

      const deadline = Date.now() + TIMEOUT_MS;
      while (Date.now() < deadline) {
        if (context.pages().length === 0) {
          throw new Error("The Okala sign-in window was closed before signing in.");
        }

        const storage = await page
          .evaluate(() => ({
            token: localStorage.getItem("token") ?? localStorage.getItem("tokenMS"),
            refresh: localStorage.getItem("refresh_token"),
            user: localStorage.getItem("user_uuid"),
            session: localStorage.getItem("sessionId"),
          }))
          .catch(() => undefined); // the page may be navigating

        const cookies = await context.cookies("https://www.okala.com").catch(() => []);
        const jar: Record<string, string> = {};
        for (const cookie of cookies) {
          jar[cookie.name] = cookie.value;
        }

        const token =
          clean(storage?.token) ?? clean(jar.token) ?? clean(jar.access_token) ?? clean(jar.Token);
        if (token !== undefined) {
          this.store.save({
            token,
            refresh_token: clean(storage?.refresh) ?? clean(jar.refresh_token),
            user_uuid: clean(storage?.user),
            session_id: clean(storage?.session),
          });
          return;
        }

        await new Promise<void>((resolve) => {
          setTimeout(resolve, POLL_MS);
        });
      }

      throw new Error("Okala sign-in timed out after 5 minutes. Run okala_login again.");
    } finally {
      await context.close().catch(() => {
        /* the window may already be closed */
      });
    }
  }
}

function clean(value: string | null | undefined): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  const trimmed = value.trim().replace(/^"|"$/g, "");
  if (trimmed.length === 0 || trimmed === "null" || trimmed === "undefined") {
    return undefined;
  }
  return trimmed;
}

async function launchBrowser(): Promise<BrowserContext> {
  const { chromium, webkit } = await import("playwright-core");
  const profile = browserProfileDir();
  const options = {
    headless: false,
    viewport: { width: 430, height: 860 },
    locale: "fa-IR",
  };

  const failures: string[] = [];
  for (const channel of ["chrome", "msedge"] as const) {
    try {
      return await chromium.launchPersistentContext(profile, { ...options, channel });
    } catch (error: unknown) {
      failures.push(error instanceof Error ? (error.message.split("\n")[0] ?? "") : "");
    }
  }

  try {
    return await webkit.launchPersistentContext(profile, options);
  } catch (error: unknown) {
    const detail = error instanceof Error ? (error.message.split("\n")[0] ?? "") : "";
    const reason = redactSecrets([detail, ...failures].filter((line) => line.length > 0).join(" "));
    throw new Error(
      "No browser is available for Okala sign-in. Install Google Chrome, or run " +
        "`npx playwright-core install webkit`, then call okala_login again." +
        (reason.length > 0 ? ` (${reason})` : ""),
    );
  }
}
