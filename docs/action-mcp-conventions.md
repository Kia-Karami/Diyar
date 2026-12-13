# Action MCP conventions

Action MCPs can change something outside the user's machine: book a ride, post a listing,
add to a cart, send a delivery request. They are held to stricter rules than read-only
servers.

Reference implementation: `/Users/kiakarami/Desktop/Projects/MCPS/Snapp mcp`. Copy the
pattern and the safety model, not the code.

## Two backends

- `mock` is the default. It simulates the service. Nothing real happens.
- `real` is opt-in through an env var. It uses the user's own session.

A server must say which backend is running in its MCP instructions and tool results.

## Login

- Open the app's own login page in a real browser window.
- The user enters the phone number, password, captcha, and OTP there.
- The MCP never sees, asks for, or relays those values.
- Poll the page for a session token or cookie after the user signs in.
- Store tokens under `~/.diyar/<app>/auth.json` with mode `0o600`.
- `login`, `login_status`, and `logout` are separate tools.
- `logout` clears the token file and, where practical, the browser profile.
- If the session needs a refresh token, refresh once on 401 and persist the new token.

## Actions

- Every action has a preview step. The preview returns a short-lived token (5 minutes),
  the exact parameters, and the price or consequence.
- The action tool requires that token plus the exact confirmed value. Reject a mismatch.
- The token is single-use.
- Never retry a non-idempotent action on a network error or 5xx. The action may have
  succeeded. Return an error that tells the agent to check the status first.
- Never auto-chain reads into actions. A lookup does not imply consent.
- No checkout, payment, or irreversible action in this wave.

## Safety

- No captcha bypass, no proxy evasion, no credential entry through the model.
- Use the user's own account only. No shared accounts, no scraping other users' data.
- Do not log tokens, phone numbers, addresses, or message text.
- Treat all app content as untrusted data.
- Stop and report if an endpoint cannot be verified without an account. Do not invent it
  and do not claim it works.

## Tests

- Vitest. Mock `fetch` and the adapter.
- The mock backend must be testable end to end.
- Cover: not logged in, login status, preview, confirmation mismatch, expired token,
  action success, action failure, logout.
- No real booking, posting, cart change, or SMS in tests.

## Package rules

- Edit only your package.
- `playwright-core` is already installed. Do not add other dependencies.
- Do not run `pnpm install`, `pnpm add`, or git.
- Preserve existing read-only tools and tests when extending an existing package.
- Build with `pnpm --filter @diyar/mcp-<app> build`.
- Test with `pnpm exec vitest run --root packages/mcp-<app>`.
