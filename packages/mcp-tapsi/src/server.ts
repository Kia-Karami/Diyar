import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { TapsiAdapter } from "./adapters/adapter.js";
import { parsePoint, type LocationInput } from "./geo.js";
import type { BrowserLogin, LoginState } from "./tapsi/browser-login.js";
import type { TapsiClient } from "./tapsi/client.js";
import type { Quote, Ride } from "./types.js";

const LOCATION_HELP =
  'Coordinates as "lat,lng" (for example "35.70095,51.39115"), optionally "lat,lng,label", ' +
  "or an object with numeric lat and lng and an optional label. This server does not geocode addresses.";

const locationSchema = z
  .union([
    z.string().describe(LOCATION_HELP),
    z.object({
      lat: z.number().min(-90).max(90).describe("Latitude in decimal degrees."),
      lng: z.number().min(-180).max(180).describe("Longitude in decimal degrees."),
      label: z.string().optional().describe("Optional display name for this point."),
    }),
  ])
  .describe(LOCATION_HELP);

type ToolResult = { content: Array<{ type: "text"; text: string }>; isError?: boolean };

function ok(summary: string, data?: unknown): ToolResult {
  const text = data === undefined ? summary : `${summary}\n\n${JSON.stringify(data, null, 2)}`;
  return { content: [{ type: "text", text }] };
}

async function guard(fn: () => Promise<ToolResult> | ToolResult): Promise<ToolResult> {
  try {
    return await fn();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
  }
}

const toman = (amount: number) => `${Math.round(amount).toLocaleString("en-US")} Toman`;

function sourceName(adapter: TapsiAdapter): string {
  return adapter.name === "mock"
    ? "Tapsi mock backend"
    : "Tapsi web app API (unofficial, experimental)";
}

function now(): string {
  return new Date().toISOString();
}

function driverText(ride: Ride): string {
  const driver = ride.driver;
  if (driver === undefined) return "the driver";
  const rating =
    driver.rating !== null && Number.isFinite(driver.rating) ? ` (${driver.rating}★)` : "";
  const car = [driver.color, driver.car].filter((value) => value !== "").join(" ");
  const plate = driver.plate === "" ? "" : `, plate ${driver.plate}`;
  return `${driver.name}${rating}${car === "" ? "" : `, ${car}`}${plate}`;
}

function etaText(minutes: number | null | undefined, label: string): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return "";
  return ` ${label} ~${Math.max(0, Math.round(minutes))} min.`;
}

function describeRide(ride: Ride): string {
  const fare =
    Number.isFinite(ride.priceToman) && ride.priceToman > 0
      ? ` Fare ${toman(ride.priceToman)}.`
      : "";
  switch (ride.status) {
    case "searching":
      return `Ride ${ride.rideId}: looking for a driver.`;
    case "driver_assigned":
      return `Ride ${ride.rideId}: ${driverText(ride)} is on the way to pick you up.${etaText(
        ride.pickupEtaMinutes,
        "Pickup in",
      )}${fare}`;
    case "driver_arrived":
      return `Ride ${ride.rideId}: ${driverText(ride)} has arrived at ${ride.origin.label}.${fare}`;
    case "on_trip":
      return `Ride ${ride.rideId}: on the way to ${ride.destination.label}.${etaText(
        ride.dropoffEtaMinutes,
        "About",
      )}${fare}`;
    case "completed":
      return `Ride ${ride.rideId}: completed.${fare}`;
    case "cancelled":
      return `Ride ${ride.rideId}: cancelled.`;
    case "no_driver_found":
      return `Ride ${ride.rideId}: no driver was found. Try again or pick another service.`;
  }
}

function rideData(ride: Ride): Record<string, unknown> {
  return {
    ride_id: ride.rideId,
    status: ride.status,
    service_key: ride.serviceKey,
    ...(ride.serviceName !== undefined && { service_name: ride.serviceName }),
    origin: ride.origin,
    destination: ride.destination,
    price_toman: ride.priceToman,
    requested_at: ride.requestedAt,
    ...(ride.driver !== undefined && { driver: ride.driver }),
    ...(ride.pickupEtaMinutes !== undefined && { pickup_eta_minutes: ride.pickupEtaMinutes }),
    ...(ride.dropoffEtaMinutes !== undefined && { dropoff_eta_minutes: ride.dropoffEtaMinutes }),
    ...(ride.statusText !== undefined && { status_text: ride.statusText }),
    ...(ride.cancellationFeeToman !== undefined && {
      cancellation_fee_toman: ride.cancellationFeeToman,
    }),
    ...(ride.cancellationReason !== undefined && {
      cancellation_reason: ride.cancellationReason,
    }),
    ...(ride.completedAt !== undefined && { completed_at: ride.completedAt }),
    ...(ride.cancelledAt !== undefined && { cancelled_at: ride.cancelledAt }),
  };
}

function quoteLine(quote: Quote): string {
  const discount = quote.discountToman > 0 ? ` (discount ${toman(quote.discountToman)})` : "";
  const pickup = quote.pickupEtaMinutes;
  const trip = quote.tripMinutes;
  const pickupKnown = pickup !== null && Number.isFinite(pickup);
  const tripKnown = trip !== null && Number.isFinite(trip);
  const eta =
    pickupKnown && tripKnown
      ? `, pickup in ~${pickup} min, ~${trip} min trip`
      : pickupKnown
        ? `, pickup in ~${pickup} min`
        : tripKnown
          ? `, ~${trip} min trip`
          : ", ETA not reported";
  return `- ${quote.serviceName}: ${toman(quote.priceToman)}${discount}${eta} (quote_id ${quote.quoteId}; expires ${quote.expiresAt})`;
}

function quoteData(quote: Quote): Record<string, unknown> {
  return {
    quote_id: quote.quoteId,
    service_key: quote.serviceKey,
    service_name: quote.serviceName,
    price_toman: quote.priceToman,
    discount_toman: quote.discountToman,
    pickup_eta_minutes: quote.pickupEtaMinutes,
    trip_minutes: quote.tripMinutes,
    eta_source: quote.etaSource,
    expires_at: quote.expiresAt,
  };
}

function loginStateText(state: LoginState): string {
  switch (state.state) {
    case "waiting":
      return "Still waiting for the user to sign in in the Tapsi window.";
    case "failed":
      return `Last sign-in attempt failed: ${state.error}. Call tapsi_login to try again.`;
    case "done":
      return "The last sign-in window closed. Check status; if not signed in, call tapsi_login again.";
    case "idle":
      return "Not signed in. Call tapsi_login.";
  }
}

export interface AuthDeps {
  client: TapsiClient;
  login: BrowserLogin;
}

export function createServer(adapter: TapsiAdapter, auth?: AuthDeps): McpServer {
  const backend = adapter.name;
  const source = sourceName(adapter);
  let lastRideId: string | undefined;

  const instructions =
    "Tapsi ride-hailing tools. Flow: tapsi_get_quotes -> show the user every price and ETA -> " +
    "tapsi_request_ride only after the user explicitly chooses a service and price. " +
    "Never book or cancel a ride the user did not ask for. Prices are in Toman. " +
    "Quotes expire, are single-use, and the exact confirmed price is required. " +
    "Booking and cancellation are never retried automatically. " +
    (backend === "mock"
      ? "NOTE: this server runs on the MOCK Tapsi backend; no real rides are booked and no real account is used."
      : "This server uses Tapsi's unofficial web app API with the user's own account; the real backend is experimental.") +
    (backend === "real"
      ? " If a tool says you're not signed in, call tapsi_login: it opens Tapsi's own sign-in page."
      : "");

  const server = new McpServer({ name: "diyar-tapsi", version: "0.0.0" }, { instructions });

  // --- auth -------------------------------------------------------------

  server.registerTool(
    "tapsi_login",
    {
      title: "Sign in to Tapsi",
      description:
        "Opens Tapsi's own web app (app.tapsi.cab, which redirects to accounts.tapsi.ir/login) in a browser window. " +
        "The user signs in there themselves: phone number, Tapsi's captcha, and SMS code. This server never sees, " +
        "asks for, or relays those values. Waits up to a minute, then returns; if still waiting, tell the user to " +
        "finish in the window and call tapsi_login_status. On the mock backend this only marks a simulated session " +
        "as signed in and opens nothing. Persian example: صفحه ورود تپسی را باز می‌کند.",
      annotations: { openWorldHint: true },
    },
    () =>
      guard(async () => {
        if (backend === "mock") {
          await adapter.login?.();
          return ok(
            "Mock backend: signed in. No browser was opened and no real account was used.",
            { backend, source, retrieved_at: now(), logged_in: true },
          );
        }
        if (auth === undefined) {
          throw new Error(
            "The real Tapsi backend is not configured. Set TAPSI_BACKEND=real and try again.",
          );
        }
        // Always open the window: a stored cookie may be stale, and the app
        // closes the window immediately if the session is still valid.
        const state = await auth.login.start(60_000);
        if (state.state === "done") {
          return ok("Signed in to Tapsi.", {
            backend,
            source,
            retrieved_at: now(),
            ...auth.client.whoami(),
          });
        }
        if (state.state === "failed") {
          throw new Error(`Tapsi sign-in failed: ${state.error}`);
        }
        return ok(
          "A Tapsi sign-in window is open. Ask the user to finish signing in there (phone, captcha, SMS code), then call tapsi_login_status.",
          { backend, source, retrieved_at: now(), logged_in: false, login_state: state.state },
        );
      }),
  );

  server.registerTool(
    "tapsi_login_status",
    {
      title: "Tapsi sign-in status",
      description:
        "Says whether this server has a Tapsi session, or whether a sign-in window is still waiting. " +
        "Persian example: وضعیت ورود به تپسی را نشان می‌دهد.",
      annotations: { readOnlyHint: true },
    },
    () =>
      guard(() => {
        if (backend === "mock") {
          const loggedIn = adapter.isLoggedIn();
          return ok(
            loggedIn
              ? "Mock backend: signed in."
              : "Mock backend: not signed in. Call tapsi_login to start a simulated session.",
            { backend, source, retrieved_at: now(), logged_in: loggedIn, login_state: "mock" },
          );
        }
        if (auth === undefined) {
          throw new Error(
            "The real Tapsi backend is not configured. Set TAPSI_BACKEND=real and try again.",
          );
        }
        if (auth.client.isLoggedIn()) {
          return ok("Signed in to Tapsi.", {
            backend,
            source,
            retrieved_at: now(),
            ...auth.client.whoami(),
          });
        }
        const state = auth.login.getStatus();
        return ok(loginStateText(state), {
          backend,
          source,
          retrieved_at: now(),
          logged_in: false,
          login_state: state.state,
        });
      }),
  );

  server.registerTool(
    "tapsi_logout",
    {
      title: "Sign out of Tapsi",
      description:
        "Deletes the saved Tapsi session on this computer and, on the real backend, the browser profile too. " +
        "This does not cancel an active ride. Persian example: نشست ذخیره‌شده تپسی را پاک می‌کند.",
      annotations: { destructiveHint: true },
    },
    () =>
      guard(async () => {
        if (backend === "mock") {
          await adapter.logout?.();
          return ok("Mock backend: signed out.", {
            backend,
            source,
            retrieved_at: now(),
            logged_in: false,
          });
        }
        if (auth === undefined) {
          throw new Error(
            "The real Tapsi backend is not configured. Set TAPSI_BACKEND=real and try again.",
          );
        }
        auth.client.logout();
        auth.login.clearProfile();
        return ok(
          "Signed out. The saved Tapsi session and browser profile were deleted from this computer.",
          { backend, source, retrieved_at: now(), logged_in: false },
        );
      }),
  );

  // --- quotes -----------------------------------------------------------

  server.registerTool(
    "tapsi_get_quotes",
    {
      title: "Get Tapsi ride quotes",
      description:
        "Gets one price and ETA quote per Tapsi service for a trip. Does NOT book anything. Show the user every option, " +
        "then call tapsi_request_ride with the service they choose and its exact price. Quotes expire at expires_at and " +
        "are single-use. Persian example: قیمت سفر از «35.70095,51.39115» تا «35.78917,51.37565» را می‌گیرد.",
      inputSchema: {
        origin: locationSchema.describe(`Pickup point. ${LOCATION_HELP}`),
        destination: locationSchema.describe(`Drop-off point. ${LOCATION_HELP}`),
        services: z
          .array(z.string())
          .optional()
          .describe(
            "Limit to these Tapsi service keys (for example STANDARD, PLUS). Default: all.",
          ),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    ({ origin, destination, services }) =>
      guard(async () => {
        const from = parsePoint(origin as LocationInput, "origin");
        const to = parsePoint(destination as LocationInput, "destination");
        const serviceKeys = services
          ?.map((service) => service.trim().toUpperCase())
          .filter((service) => service !== "");
        const quotes = await adapter.getQuotes(
          from,
          to,
          serviceKeys?.length ? serviceKeys : undefined,
        );
        const lines = quotes.map(quoteLine);
        const data = {
          backend,
          source,
          retrieved_at: now(),
          origin: from,
          destination: to,
          quotes: quotes.map(quoteData),
        };
        return ok(
          `Quotes for ${from.label} to ${to.label}:\n${lines.join("\n")}\n\nNothing was booked. Show these to the user and wait for an explicit choice.`,
          data,
        );
      }),
  );

  // --- booking ----------------------------------------------------------

  server.registerTool(
    "tapsi_request_ride",
    {
      title: "Book a Tapsi ride",
      description:
        "Books a ride using a quote_id from tapsi_get_quotes. This sends a real driver and charges the user, so only call " +
        "it after the user explicitly chooses the service and price. confirmed_price_toman must be the exact price shown " +
        "for that quote or nothing is booked. No automatic retry on network errors or 5xx: the ride may already exist. " +
        "Persian example: سفر را با کد قیمت انتخاب‌شده و مبلغ تأییدشده رزرو می‌کند.",
      inputSchema: {
        quote_id: z.string().min(1).describe("The quote_id the user chose."),
        confirmed_price_toman: z
          .number()
          .describe(
            "The exact price in Toman the user agreed to. Must match the quote or nothing is booked.",
          ),
      },
      annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    ({ quote_id, confirmed_price_toman }) =>
      guard(async () => {
        const quote = await adapter.getQuote(quote_id);
        if (quote === undefined) {
          throw new Error(
            `Quote ${quote_id} is unknown or expired. Call tapsi_get_quotes for a new quote and ask the user again. Nothing was booked.`,
          );
        }
        if (Date.parse(quote.expiresAt) <= Date.now()) {
          throw new Error(
            `Quote ${quote_id} expired at ${quote.expiresAt}. Call tapsi_get_quotes for a new quote and ask the user again. Nothing was booked.`,
          );
        }
        if (Math.round(confirmed_price_toman) !== quote.priceToman) {
          throw new Error(
            `Price mismatch: quote ${quote_id} is ${toman(quote.priceToman)}, not ${toman(
              confirmed_price_toman,
            )}. Confirm the actual price with the user first. Nothing was booked.`,
          );
        }

        const ride = await adapter.requestRide(quote_id);
        lastRideId = ride.rideId;
        const data = {
          backend,
          source,
          retrieved_at: now(),
          ...rideData(ride),
        };
        return ok(
          `Ride requested. ${describeRide(ride)} Check progress with tapsi_get_ride_status${ride.rideId === "" ? "" : ` using ride_id ${ride.rideId}`}.`,
          data,
        );
      }),
  );

  // --- status -----------------------------------------------------------

  server.registerTool(
    "tapsi_get_ride_status",
    {
      title: "Tapsi ride status",
      description:
        "Shows a ride's status, driver, car, plate, driver location, and ETAs. Use ride_id from tapsi_request_ride. " +
        "If omitted, this server tries the most recent ride it booked (mock also checks its active ride). " +
        "Persian example: وضعیت سفر، سفیر، خودرو، پلاک و زمان رسیدن را نشان می‌دهد.",
      inputSchema: {
        ride_id: z
          .string()
          .min(1)
          .optional()
          .describe(
            "Ride id from tapsi_request_ride. Omit to use the most recent ride this server booked.",
          ),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    ({ ride_id }) =>
      guard(async () => {
        const id = ride_id ?? lastRideId ?? (await adapter.getActiveRide())?.rideId;
        if (id === undefined) {
          throw new Error(
            "No ride id. Pass ride_id (the id returned by tapsi_request_ride); this server only knows rides it booked in this process.",
          );
        }
        const ride = await adapter.getRide(id);
        if (ride === undefined) {
          return ok(`No Tapsi ride with id ${id}.`, {
            backend,
            source,
            retrieved_at: now(),
            ride_id: id,
            found: false,
          });
        }
        return ok(describeRide(ride), {
          backend,
          source,
          retrieved_at: now(),
          ...rideData(ride),
        });
      }),
  );

  // --- cancel -----------------------------------------------------------

  server.registerTool(
    "tapsi_cancel_ride",
    {
      title: "Cancel a Tapsi ride",
      description:
        "Cancels a ride that has not started. Requires confirm: true, and only call it when the user explicitly asks to " +
        "cancel. The optional reason is matched to Tapsi's own cancellation-reason picker when possible. Tapsi may charge " +
        "a cancellation fee; the result reports the fee when Tapsi sends one. No automatic retry on network errors or 5xx: " +
        "the cancellation may already have gone through. Persian example: سفر را با تأیید صریح لغو می‌کند.",
      inputSchema: {
        ride_id: z.string().min(1).describe("The ride id to cancel."),
        confirm: z
          .boolean()
          .describe(
            "Must be true. Set it only after the user explicitly asks to cancel this ride.",
          ),
        reason: z
          .string()
          .min(1)
          .optional()
          .describe("Optional cancellation reason text, matched to Tapsi's own reasons."),
      },
      annotations: { destructiveHint: true, openWorldHint: true },
    },
    ({ ride_id, confirm, reason }) =>
      guard(async () => {
        if (confirm !== true) {
          throw new Error(
            "Cancellation not confirmed. Call tapsi_cancel_ride with confirm: true only after the user explicitly asks to cancel. Nothing was cancelled.",
          );
        }
        const result = await adapter.cancelRide(ride_id, reason);
        const feeText = result.feeReported
          ? result.feeToman === null || result.feeToman === 0
            ? "No cancellation fee."
            : `Cancellation fee: ${toman(result.feeToman)}.`
          : "Tapsi did not report a cancellation fee; check the Tapsi app.";
        return ok(`${describeRide(result.ride)} ${feeText}`, {
          backend,
          source,
          retrieved_at: now(),
          ride_id: result.ride.rideId,
          status: result.ride.status,
          fee_toman: result.feeToman,
          fee_reported: result.feeReported,
          ...(result.ride.cancellationReason !== undefined && {
            cancellation_reason: result.ride.cancellationReason,
          }),
        });
      }),
  );

  // --- history ----------------------------------------------------------

  server.registerTool(
    "tapsi_list_rides",
    {
      title: "Tapsi ride history",
      description:
        "Lists recent completed and cancelled Tapsi rides, newest first, when the backend can verify history. " +
        "Persian example: سفرهای گذشته را فهرست می‌کند.",
      inputSchema: {
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(10)
          .describe("How many rides to return (1-50)."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    ({ limit }) =>
      guard(async () => {
        const rides = await adapter.listRides(limit);
        if (rides.length === 0) {
          return ok("No Tapsi rides in history yet.", {
            backend,
            source,
            retrieved_at: now(),
            count: 0,
            rides: [],
          });
        }
        return ok(rides.map(describeRide).join("\n"), {
          backend,
          source,
          retrieved_at: now(),
          count: rides.length,
          rides: rides.map((ride) => rideData(ride)),
        });
      }),
  );

  return server;
}
