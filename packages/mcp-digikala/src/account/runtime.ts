import { join } from "node:path";
import {
  BrowserLogin,
  clearBrowserProfile,
  type BrowserLoginOptions,
  type LoginState,
} from "./browser-login.js";
import { MockAccountAdapter } from "./mock.js";
import { RealAccountAdapter } from "./real.js";
import { browserProfileRoot, digikalaHome, redactErrorMessage, SessionStore } from "./session.js";
import {
  AccountError,
  type AccountAdapter,
  type AccountStatus,
  type BackendName,
} from "./types.js";

export interface AccountRuntimeOptions {
  /** Default `~/.diyar/digikala`; tests pass a temp directory. */
  home?: string;
  /** Overrides `DIGIKALA_BACKEND`, for tests. */
  backend?: BackendName;
  fetchImpl?: typeof fetch;
  login?: BrowserLoginOptions;
}

export interface LogoutResult {
  backend: BackendName;
  logged_out: true;
  cleared: string[];
  notice: string;
}

export interface AccountRuntime {
  readonly home: string;
  backend(): BackendName;
  adapter(): AccountAdapter;
  status(): Promise<AccountStatus>;
  login(waitMs?: number): Promise<AccountStatus>;
  logout(): Promise<LogoutResult>;
  store: SessionStore;
  mock: MockAccountAdapter;
  real: RealAccountAdapter;
  browserLogin: BrowserLogin;
}

/**
 * Selects the backend at call time. `DIGIKALA_BACKEND` is read on every call,
 * and `mock` is the default for all account actions.
 */
export function createAccountRuntime(options: AccountRuntimeOptions = {}): AccountRuntime {
  const home = options.home ?? digikalaHome();
  const store = new SessionStore(home);
  const mock = new MockAccountAdapter();
  const real = new RealAccountAdapter({ store, fetchImpl: options.fetchImpl });
  const browserLogin = new BrowserLogin(store, browserProfileRoot(home), options.login ?? {});

  function backend(): BackendName {
    if (options.backend !== undefined) return options.backend;
    return process.env.DIGIKALA_BACKEND?.trim().toLowerCase() === "real" ? "real" : "mock";
  }

  function adapter(): AccountAdapter {
    return backend() === "real" ? real : mock;
  }

  async function status(): Promise<AccountStatus> {
    const base = await adapter().status();
    if (base.backend !== "real" || base.logged_in) {
      if (base.backend === "real" && base.logged_in) return { ...base, state: "done" };
      return base;
    }

    const loginState = browserLogin.getStatus();
    if (loginState.state === "waiting") {
      return {
        ...base,
        state: "waiting",
        notice:
          "A Digikala sign-in window is open. Ask the user to finish signing in there, then call digikala_login_status.",
      };
    }
    if (loginState.state === "failed") {
      return {
        ...base,
        state: "failed",
        notice: `The last sign-in attempt failed: ${redactErrorMessage(loginState.error)}. Call digikala_login to try again.`,
      };
    }
    return { ...base, state: "idle" };
  }

  async function login(waitMs = 60_000): Promise<AccountStatus> {
    if (backend() === "mock") {
      mock.simulateLogin();
      return status();
    }

    // Avoid opening a window when the saved session still works.
    if (store.isLoggedIn()) {
      const current = await status();
      if (current.logged_in) return current;
    }

    const state: LoginState = await browserLogin.start(waitMs);

    if (state.state === "failed") {
      throw new AccountError(
        "login_failed",
        `Digikala sign-in failed: ${redactErrorMessage(state.error)}. Call digikala_login to try again.`,
      );
    }

    if (state.state === "done") {
      return {
        backend: "real",
        simulated: false,
        logged_in: true,
        verified: true,
        account: store.account(),
        state: "done",
        source: "https://api.digikala.com/account/v1/user/profile/info/",
        retrieved_at: new Date().toISOString(),
        notice: "Signed in to Digikala. The session is stored on this computer only.",
      };
    }

    const current = await status();
    if (current.logged_in) {
      return {
        ...current,
        state: "done",
        notice: "Signed in to Digikala. The session is stored on this computer only.",
      };
    }

    return {
      ...current,
      state: "waiting",
      notice:
        "A Digikala sign-in window is open. Ask the user to sign in there, then call digikala_login_status.",
    };
  }

  async function logout(): Promise<LogoutResult> {
    await browserLogin.stop();

    if (backend() === "real") {
      store.clear();
      clearBrowserProfile(join(home, "browser"));
      return {
        backend: "real",
        logged_out: true,
        cleared: ["saved_session", "browser_profile"],
        notice: "The saved Digikala session and browser profile were deleted from this computer.",
      };
    }

    mock.simulateLogout();
    return {
      backend: "mock",
      logged_out: true,
      cleared: ["mock_session"],
      notice: "Mock session cleared. No real Digikala data was touched.",
    };
  }

  return {
    home,
    backend,
    adapter,
    status,
    login,
    logout,
    store,
    mock,
    real,
    browserLogin,
  };
}
