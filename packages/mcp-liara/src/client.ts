/**
 * Minimal, dependency-free client for the official Liara API.
 *
 * API docs: https://developers.liara.ir/
 * Base URL: https://api.liara.ir
 * Auth:     Authorization: Bearer $LIARA_TOKEN
 *
 * The token is sent only in the Authorization header. Every error produced
 * here is run through redactSecrets() before it leaves this module.
 */
import { randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";

const API_BASE = "https://api.liara.ir";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;
const GET_CACHE_TTL_MS = 30_000;
const GET_CACHE_MAX_ENTRIES = 50;
const MAX_SOURCE_BYTES = 256 * 1024 * 1024;
const USER_AGENT = "diyar-mcp/liara (+https://github.com/Kia-Karami/Diyar)";

export const SETUP_URL = "https://console.liara.ir";
export const DOCS_URL = "https://docs.liara.ir/references/api/about/";
export const SOURCE = "liara-api";

export const PLATFORMS = [
  "node",
  "next",
  "react",
  "vue",
  "angular",
  "static",
  "laravel",
  "php",
  "django",
  "flask",
  "python",
  "netcore",
  "dotnet",
  "go",
  "docker",
] as const;

export type Platform = (typeof PLATFORMS)[number];

const TERMINAL_RELEASE_STATES = new Set(["READY", "FAILED", "CANCELED", "TIMEDOUT", "UNHEALTHY"]);

interface CacheEntry {
  expiresAt: number;
  value: unknown;
  retrievedAt: string;
}

export interface ClientResult<T> {
  data: T;
  retrieved_at: string;
  cached: boolean;
}

export interface NetworkInfo {
  id: string | null;
  name: string | null;
}

export interface LiaraApp {
  id: string | null;
  name: string | null;
  type: string | null;
  scale: number | null;
  plan_id: string | null;
  bundle_plan_id: string | null;
  status: string | null;
  network: NetworkInfo | null;
  is_deployed: boolean | null;
  created_at: string | null;
}

export interface LiaraAppDetails extends LiaraApp {
  /**
   * Environment variable names only. Values are intentionally not returned:
   * Liara stores secrets such as database URLs and API keys in this list.
   */
  env_keys: string[];
  env_count: number;
  env_values_included: false;
  fixed_ip_status: string | null;
  default_subdomain: boolean | null;
  zero_downtime: boolean | null;
  read_only_root_filesystem: boolean | null;
  dns: unknown[];
  hourly_price: number | null;
  bundle_hourly_price: number | null;
  reserved_disk_space: number | null;
}

export interface LiaraLogEntry {
  timestamp: string | null;
  timestamp_ns: string;
  line: string;
  instance_id: string | null;
  release_id: string | null;
}

export interface LiaraDatabase {
  id: string | null;
  hostname: string | null;
  type: string | null;
  status: string | null;
  plan_id: string | null;
  bundle_plan_id: string | null;
  scale: number | null;
  public_network: boolean | null;
  network: NetworkInfo | null;
  created_at: string | null;
}

export interface LiaraRelease {
  id: string | null;
  tag: string | null;
  type: string | null;
  state: string | null;
  fail_reason: string | null;
  project_type: string | null;
  port: number | null;
  message: string | null;
  client: string | null;
  build_location: string | null;
  source_available: boolean | null;
  queue: number | null;
  platform_config: Record<string, unknown> | null;
  created_at: string | null;
  finished_at: string | null;
  is_terminal: boolean;
  is_ready: boolean;
}

export interface LiaraReleaseStatus {
  release: LiaraRelease | null;
  queue: number | null;
  platform_config: Record<string, unknown> | null;
}

export interface LogQuery {
  start?: number;
  end?: number;
  direction?: "backward" | "forward";
  search?: string;
  lastLines?: boolean;
  releaseId?: string;
  appletId?: string;
}

export interface CreateReleaseInput {
  type: Platform;
  port: number;
  sourceId?: string;
  image?: string;
  message?: string;
}

export interface SourceArchive {
  bytes: Uint8Array;
  filename: string;
  contentType: "application/gzip" | "application/zip";
}

const getCache = new Map<string, CacheEntry>();

/** Test helper; the cache is otherwise managed automatically. */
export function clearCache(): void {
  getCache.clear();
}

export class LiaraError extends Error {
  readonly apiStatus?: number;
  /** True when a non-idempotent request may have reached Liara. */
  readonly ambiguous: boolean;

  constructor(message: string, apiStatus?: number, ambiguous = false) {
    super(message);
    this.name = "LiaraError";
    this.apiStatus = apiStatus;
    this.ambiguous = ambiguous;
  }
}

export function getToken(env: Record<string, string | undefined> = process.env): string {
  const token = env.LIARA_TOKEN?.trim();
  if (!token) {
    throw new LiaraError(
      `LIARA_TOKEN is not set. Create an API token in the Liara console at ${SETUP_URL} (API menu), set LIARA_TOKEN in the MCP server environment, then restart the server. API docs: ${DOCS_URL}`,
    );
  }
  return token;
}

export function getTeamId(
  explicit: string | undefined,
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  return explicit?.trim() || env.LIARA_TEAM_ID?.trim() || undefined;
}

/**
 * Remove the API token and any bearer credential from text.
 * Safe to call when no token is configured.
 */
export function redactSecrets(text: string, token?: string): string {
  const secret = token?.trim() || process.env.LIARA_TOKEN?.trim();
  let redacted = text;

  if (secret !== undefined && secret.length >= 4) {
    redacted = redacted.split(secret).join("[REDACTED]");
    const encoded = encodeURIComponent(secret);
    if (encoded !== secret) {
      redacted = redacted.split(encoded).join("[REDACTED]");
    }
  }

  return redacted.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]");
}

export async function listApps(teamId?: string): Promise<ClientResult<LiaraApp[]>> {
  const result = await request({
    method: "GET",
    path: "/v1/projects",
    query: { teamID: teamId },
    cache: true,
  });

  const body = requireRecord(result.data, "app list");
  const projects = body.projects;
  if (!Array.isArray(projects)) {
    throw new LiaraError(
      "Liara returned an unexpected app list: the `projects` field is missing. Try again later.",
    );
  }

  return {
    data: projects.map((project) => parseApp(project)),
    retrieved_at: result.retrieved_at,
    cached: result.cached,
  };
}

export async function getApp(
  appName: string,
  teamId?: string,
): Promise<ClientResult<LiaraAppDetails>> {
  const result = await request({
    method: "GET",
    path: `/v1/projects/${encodeURIComponent(appName)}`,
    query: { teamID: teamId },
    cache: true,
  });

  const body = requireRecord(result.data, "app");
  const project = body.project;
  if (!isRecord(project)) {
    throw new LiaraError(
      "Liara returned an unexpected app response: the `project` field is missing. Try again later.",
    );
  }

  return {
    data: parseAppDetails(project),
    retrieved_at: result.retrieved_at,
    cached: result.cached,
  };
}

export async function getAppLogs(
  appName: string,
  query: LogQuery,
  teamId?: string,
): Promise<ClientResult<LiaraLogEntry[]>> {
  const result = await request({
    method: "GET",
    path: `/v2/projects/${encodeURIComponent(appName)}/logs`,
    query: {
      teamID: teamId,
      start: query.start,
      end: query.end,
      direction: query.direction,
      search: query.search,
      last_lines: query.lastLines,
      releaseId: query.releaseId,
      appletId: query.appletId,
    },
    // Logs are live data; do not serve a cached snapshot.
    cache: false,
  });

  if (result.data === null) {
    // HTTP 204: the app has no releases yet, so there are no logs.
    return { data: [], retrieved_at: result.retrieved_at, cached: false };
  }

  const body = requireRecord(result.data, "log");
  const data = body.data;
  if (data === undefined) {
    return { data: [], retrieved_at: result.retrieved_at, cached: false };
  }
  if (!Array.isArray(data)) {
    throw new LiaraError(
      "Liara returned an unexpected log response: the `data` field is not a list. Try again later.",
    );
  }

  return {
    data: parseLogGroups(data),
    retrieved_at: result.retrieved_at,
    cached: false,
  };
}

export async function listDatabases(teamId?: string): Promise<ClientResult<LiaraDatabase[]>> {
  const result = await request({
    method: "GET",
    path: "/v1/databases",
    query: { teamID: teamId },
    cache: true,
  });

  const body = requireRecord(result.data, "database list");
  const databases = body.databases;
  if (!Array.isArray(databases)) {
    throw new LiaraError(
      "Liara returned an unexpected database list: the `databases` field is missing. Try again later.",
    );
  }

  return {
    data: databases.map((database) => parseDatabase(database)),
    retrieved_at: result.retrieved_at,
    cached: result.cached,
  };
}

export async function readSourceArchive(path: string): Promise<SourceArchive> {
  const lower = path.toLowerCase();
  const isGzip = lower.endsWith(".tar.gz");
  const isZip = lower.endsWith(".zip");
  if (!isGzip && !isZip) {
    throw new LiaraError(
      "source_archive_path must point to a .tar.gz or .zip archive, as Liara requires. Create one from your project directory and pass its path.",
    );
  }

  let size: number;
  try {
    const info = await stat(path);
    if (!info.isFile()) {
      throw new LiaraError(
        "source_archive_path is not a file. Pass the path to a .tar.gz or .zip archive.",
      );
    }
    size = info.size;
  } catch (error) {
    if (error instanceof LiaraError) {
      throw error;
    }
    throw new LiaraError(
      "Could not read source_archive_path. Check that the path exists and is readable, then try again.",
    );
  }

  if (size === 0) {
    throw new LiaraError("source_archive_path is empty. Build the archive again and retry.");
  }
  if (size > MAX_SOURCE_BYTES) {
    throw new LiaraError(
      "source_archive_path is larger than 256 MB, Liara's maximum source size. Reduce the archive (for example with .gitignore) and try again.",
    );
  }

  let bytes: Uint8Array;
  try {
    bytes = await readFile(path);
  } catch {
    throw new LiaraError(
      "Could not read source_archive_path. Check that the path exists and is readable, then try again.",
    );
  }

  return {
    bytes,
    filename: sanitizeFilename(basename(path)),
    contentType: isZip ? "application/zip" : "application/gzip",
  };
}

export async function uploadSource(
  appName: string,
  archive: SourceArchive,
  teamId?: string,
): Promise<ClientResult<string>> {
  const boundary = `----diyar-liara-${randomBoundary()}`;
  const head = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="${archive.filename}"\r\n` +
      `Content-Type: ${archive.contentType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  const body = Buffer.concat([head, Buffer.from(archive.bytes), tail]);

  const result = await request({
    method: "POST",
    path: `/v2/projects/${encodeURIComponent(appName)}/sources`,
    query: { teamID: teamId },
    body,
    contentType: `multipart/form-data; boundary=${boundary}`,
    contentLength: body.byteLength,
  });

  const parsed = isRecord(result.data) ? result.data : undefined;
  const sourceId = parsed === undefined ? undefined : asString(parsed.sourceID);
  if (sourceId === undefined) {
    throw new LiaraError(
      "Liara accepted the upload but did not return a sourceID. The source may or may not have been stored; check the app in the Liara console before uploading again.",
      undefined,
      true,
    );
  }

  return { data: sourceId, retrieved_at: result.retrieved_at, cached: false };
}

export async function createRelease(
  appName: string,
  input: CreateReleaseInput,
  teamId?: string,
): Promise<ClientResult<string>> {
  const body: Record<string, unknown> = {
    type: input.type,
    port: input.port,
  };
  if (input.sourceId !== undefined) {
    body.sourceID = input.sourceId;
  }
  if (input.image !== undefined) {
    body.image = input.image;
  }
  if (input.message !== undefined) {
    body.message = input.message;
  }

  const result = await request({
    method: "POST",
    path: `/v2/projects/${encodeURIComponent(appName)}/releases`,
    query: { teamID: teamId },
    json: body,
  });

  const parsed = isRecord(result.data) ? result.data : undefined;
  const releaseId = parsed === undefined ? undefined : asString(parsed.releaseID);
  if (releaseId === undefined) {
    throw new LiaraError(
      "Liara accepted the deploy request but did not return a releaseID. The release may or may not have been created; check the app's release state with liara_get_deploy_status or in the Liara console before retrying.",
      undefined,
      true,
    );
  }

  return { data: releaseId, retrieved_at: result.retrieved_at, cached: false };
}

export async function getReleaseStatus(
  releaseId: string,
  teamId?: string,
): Promise<ClientResult<LiaraReleaseStatus>> {
  const result = await request({
    method: "GET",
    path: `/v1/releases/${encodeURIComponent(releaseId)}`,
    query: { teamID: teamId },
    cache: false,
  });

  return {
    data: parseReleaseStatus(result.data),
    retrieved_at: result.retrieved_at,
    cached: false,
  };
}

export async function getCurrentRelease(
  appName: string,
  teamId?: string,
): Promise<ClientResult<LiaraRelease | null>> {
  const result = await request({
    method: "GET",
    path: `/v1/projects/${encodeURIComponent(appName)}/releases/current`,
    query: { teamID: teamId },
    cache: false,
  });

  const body = requireRecord(result.data, "current release");
  const current = body.currentRelease;
  return {
    data: current === null || current === undefined ? null : parseRelease(current, null),
    retrieved_at: result.retrieved_at,
    cached: false,
  };
}

type QueryValue = string | number | boolean | undefined;

interface RequestOptions {
  method: "GET" | "POST";
  path: string;
  query?: Record<string, QueryValue>;
  json?: unknown;
  body?: Uint8Array;
  contentType?: string;
  contentLength?: number;
  cache?: boolean;
}

async function request(options: RequestOptions): Promise<ClientResult<unknown>> {
  const token = getToken();
  const fail = (message: string, apiStatus?: number, ambiguous = false): LiaraError =>
    new LiaraError(redactSecrets(message, token), apiStatus, ambiguous);

  const url = new URL(`${API_BASE}${options.path}`);
  for (const [name, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(name, String(value));
    }
  }

  const cacheKey =
    options.method === "GET" && options.cache === true ? `${token}|${url.toString()}` : undefined;
  if (cacheKey !== undefined) {
    const cached = getCache.get(cacheKey);
    if (cached !== undefined) {
      if (cached.expiresAt > Date.now()) {
        return { data: cached.value, retrieved_at: cached.retrievedAt, cached: true };
      }
      getCache.delete(cacheKey);
    }
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
    "User-Agent": USER_AGENT,
  };

  let body: string | Uint8Array | undefined;
  if (options.body !== undefined) {
    body = options.body;
    if (options.contentType !== undefined) {
      headers["Content-Type"] = options.contentType;
    }
    if (options.contentLength !== undefined) {
      headers["Content-Length"] = String(options.contentLength);
    }
  } else if (options.json !== undefined) {
    body = JSON.stringify(options.json);
    headers["Content-Type"] = "application/json";
  }

  const requestUrl = url.toString();
  let response: Response | undefined;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      response = await fetch(requestUrl, {
        method: options.method,
        headers,
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      // A GET is safe to retry. A POST may already have been accepted, so on
      // a network error it is reported as ambiguous instead of retried.
      if (options.method === "GET" && attempt < MAX_ATTEMPTS - 1) {
        await sleep(backoff(attempt));
        continue;
      }
      throw fail(networkErrorMessage(options.method, error));
    }

    const retryable =
      response.status === 429 || (options.method === "GET" && response.status >= 500);
    if (retryable && attempt < MAX_ATTEMPTS - 1) {
      await sleep(backoff(attempt));
      continue;
    }

    break;
  }

  if (response === undefined) {
    throw fail("Liara did not return a response. Try again later.");
  }

  const httpStatus = response.status;
  let raw: string;
  try {
    raw = await response.text();
  } catch {
    throw fail(
      `Liara returned HTTP ${httpStatus} but the response could not be read. Try again later.`,
      httpStatus,
    );
  }

  let parsed: unknown = null;
  if (raw.trim().length > 0) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      if (httpStatus === 401 || httpStatus === 403) {
        throw fail(authError(httpStatus), httpStatus);
      }
      if (options.method === "POST" && httpStatus >= 200 && httpStatus < 300) {
        throw fail(
          `Liara returned a non-JSON response (HTTP ${httpStatus}) for a non-idempotent request. The request may or may not have been accepted. Do not retry blindly: check the app's release state first.`,
          httpStatus,
          true,
        );
      }
      throw fail(
        `Liara returned a non-JSON response (HTTP ${httpStatus}). The service may be unavailable; try again later.`,
        httpStatus,
      );
    }
  }

  if (httpStatus === 401 || httpStatus === 403) {
    throw fail(authError(httpStatus), httpStatus);
  }

  if (httpStatus === 404) {
    throw fail(
      "Liara could not find the requested resource (HTTP 404). Check the app name or release ID, and pass team_id if the app belongs to a team.",
      404,
    );
  }

  if (httpStatus === 429) {
    throw fail(
      "Liara rate limit reached (HTTP 429). Wait a minute and try again. The request was not accepted.",
      429,
    );
  }

  if (httpStatus >= 500) {
    if (options.method === "POST") {
      throw fail(ambiguousPostError(httpStatus), httpStatus, true);
    }
    throw fail(
      `Liara is temporarily unavailable (HTTP ${httpStatus}). Try again later.`,
      httpStatus,
    );
  }

  if (httpStatus >= 400) {
    throw fail(describeApiError(httpStatus, apiMessageOf(parsed)), httpStatus, false);
  }

  if (parsed !== null && !isRecord(parsed) && !Array.isArray(parsed)) {
    if (options.method === "POST" && httpStatus >= 200 && httpStatus < 300) {
      throw fail(
        `Liara returned an unexpected response (HTTP ${httpStatus}) for a non-idempotent request. The request may or may not have been accepted. Check the app's release state before retrying.`,
        httpStatus,
        true,
      );
    }
    throw fail(
      `Liara returned an unexpected response (HTTP ${httpStatus}). Try again later.`,
      httpStatus,
    );
  }

  const retrievedAt = new Date().toISOString();
  if (cacheKey !== undefined) {
    getCache.set(cacheKey, {
      expiresAt: Date.now() + GET_CACHE_TTL_MS,
      value: parsed,
      retrievedAt,
    });
    if (getCache.size > GET_CACHE_MAX_ENTRIES) {
      const oldestKey = getCache.keys().next().value;
      if (oldestKey !== undefined) {
        getCache.delete(oldestKey);
      }
    }
  }

  return { data: parsed, retrieved_at: retrievedAt, cached: false };
}

function parseApp(value: unknown): LiaraApp {
  const record = requireRecord(value, "app");
  return {
    id: asString(record._id) ?? null,
    name: asString(record.project_id) ?? null,
    type: asString(record.type) ?? null,
    scale: asNumber(record.scale) ?? null,
    plan_id: asString(record.planID) ?? null,
    bundle_plan_id: asString(record.bundlePlanID) ?? null,
    status: asString(record.status) ?? null,
    network: parseNetwork(record.network),
    is_deployed: asBoolean(record.isDeployed) ?? null,
    created_at: asString(record.created_at) ?? null,
  };
}

function parseAppDetails(record: Record<string, unknown>): LiaraAppDetails {
  const envs = Array.isArray(record.envs) ? record.envs : [];
  const envKeys = envs
    .map((entry) => (isRecord(entry) ? asString(entry.key) : undefined))
    .filter((key): key is string => key !== undefined);

  return {
    ...parseApp(record),
    env_keys: envKeys,
    env_count: envKeys.length,
    env_values_included: false,
    fixed_ip_status: asString(record.fixedIPStatus) ?? null,
    default_subdomain: asBoolean(record.defaultSubdomain) ?? null,
    zero_downtime: asBoolean(record.zeroDowntime) ?? null,
    read_only_root_filesystem: asBoolean(record.readOnlyRootFilesystem) ?? null,
    dns: Array.isArray(record.dns) ? record.dns : [],
    hourly_price: asNumber(record.hourlyPrice) ?? null,
    bundle_hourly_price: asNumber(record.bundleHourlyPrice) ?? null,
    reserved_disk_space: asNumber(record.reservedDiskSpace) ?? null,
  };
}

function parseDatabase(value: unknown): LiaraDatabase {
  const record = requireRecord(value, "database");
  return {
    id: asString(record._id) ?? null,
    hostname: asString(record.hostname) ?? null,
    type: asString(record.type) ?? null,
    status: asString(record.status) ?? null,
    plan_id: asString(record.planID) ?? null,
    bundle_plan_id: asString(record.bundlePlanID) ?? null,
    scale: asNumber(record.scale) ?? null,
    public_network: asBoolean(record.publicNetwork) ?? null,
    network: parseNetwork(record.network),
    created_at: asString(record.created_at) ?? null,
  };
}

function parseLogGroups(groups: unknown[]): LiaraLogEntry[] {
  const entries: LiaraLogEntry[] = [];

  for (const group of groups) {
    if (!isRecord(group)) {
      continue;
    }
    const meta = isRecord(group.metaData) ? group.metaData : {};
    const instanceId = asString(meta.appletId) ?? null;
    const releaseId = asString(meta.releaseId) ?? null;
    const values = group.values;
    if (!Array.isArray(values)) {
      continue;
    }

    for (const value of values) {
      if (!Array.isArray(value) || value.length < 2) {
        continue;
      }
      const timestampNs = asString(value[0]);
      const line = typeof value[1] === "string" ? value[1] : undefined;
      if (timestampNs === undefined || line === undefined) {
        continue;
      }
      entries.push({
        timestamp: nanosecondsToIso(timestampNs),
        timestamp_ns: timestampNs,
        line,
        instance_id: instanceId,
        release_id: releaseId,
      });
    }
  }

  return entries;
}

function parseReleaseStatus(data: unknown): LiaraReleaseStatus {
  const body = requireRecord(data, "release status");
  const release = body.release;
  if (!isRecord(release)) {
    throw new LiaraError(
      "Liara returned an unexpected release response: the `release` field is missing. Try again later.",
    );
  }

  return {
    release: parseRelease(release, asNumber(body.queue) ?? null),
    queue: asNumber(body.queue) ?? null,
    platform_config: isRecord(body.platformConfig) ? body.platformConfig : null,
  };
}

function parseRelease(value: unknown, queue: number | null): LiaraRelease {
  const record = requireRecord(value, "release");
  const state = asString(record.state) ?? null;
  const platformConfig =
    isRecord(record.platformConfig) && Object.keys(record.platformConfig).length > 0
      ? record.platformConfig
      : null;

  return {
    id: asString(record._id) ?? null,
    tag: asString(record.tag) ?? null,
    type: asString(record.type) ?? null,
    state,
    fail_reason: asString(record.failReason) ?? null,
    project_type: asString(record.projectType) ?? null,
    port: asNumber(record.port) ?? null,
    message: asString(record.message) ?? null,
    client: asString(record.client) ?? null,
    build_location: asString(record.buildLocation) ?? null,
    source_available: asBoolean(record.sourceAvailable) ?? null,
    queue: queue ?? asNumber(record.queue) ?? null,
    platform_config: platformConfig,
    created_at: asString(record.createdAt) ?? null,
    finished_at: asString(record.finishedAt) ?? null,
    is_terminal: state !== null && TERMINAL_RELEASE_STATES.has(state),
    is_ready: state === "READY",
  };
}

function parseNetwork(value: unknown): NetworkInfo | null {
  if (!isRecord(value)) {
    return null;
  }
  return {
    id: asString(value._id) ?? null,
    name: asString(value.name) ?? null,
  };
}

function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new LiaraError(
      `Liara returned an unexpected ${label} response. The service may have changed; try again later.`,
    );
  }
  return value;
}

function authError(status: 401 | 403): string {
  const access =
    status === 403
      ? " The token may also lack access to this app or team; if it belongs to a team, pass team_id or set LIARA_TEAM_ID."
      : "";
  return `Liara rejected the API token (HTTP ${status}). LIARA_TOKEN is invalid, expired, or lacks permission. Create a new token in the Liara console at ${SETUP_URL} (API menu), set LIARA_TOKEN in the MCP server environment, then restart the server.${access}`;
}

function ambiguousPostError(status: number): string {
  return `Liara returned HTTP ${status} for a non-idempotent request. The request may or may not have been accepted. Do not retry blindly: check the app's release state with liara_get_deploy_status or in the Liara console first.`;
}

function describeApiError(status: number, apiMessage?: string): string {
  const detail =
    apiMessage !== undefined && apiMessage.length > 0
      ? ` Liara said: "${apiMessage}".`
      : " Check the request parameters and try again.";
  const hint =
    status === 428
      ? " The daily deployment limit or a build-location restriction may have been reached; check the Liara console."
      : "";
  return `Liara rejected the request (HTTP ${status}).${detail}${hint}`;
}

function apiMessageOf(parsed: unknown): string | undefined {
  if (!isRecord(parsed)) {
    return undefined;
  }
  const message = asString(parsed.message) ?? asString(parsed.error);
  return message === undefined ? undefined : sanitizeText(message);
}

function networkErrorMessage(method: "GET" | "POST", error: unknown): string {
  const timedOut = error instanceof Error && error.name === "TimeoutError";
  if (method === "POST") {
    const reason = timedOut ? "Liara did not respond within 15 seconds." : "Could not reach Liara.";
    return `${reason} The request may or may not have been accepted. Do not retry blindly: check the app's release state with liara_get_deploy_status or in the Liara console first.`;
  }
  return timedOut
    ? "Liara did not respond within 15 seconds. Try again."
    : "Could not reach Liara. Check your connection and try again.";
}

function sanitizeText(value: string): string {
  let output = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    output += code <= 0x1f || code === 0x7f ? " " : character;
  }
  return output.replace(/\s+/g, " ").trim().slice(0, 300);
}

function sanitizeFilename(value: string): string {
  const cleaned = value.replace(/["\r\n\\/]/g, "_").trim();
  return cleaned.length > 0 ? cleaned : "source.tar.gz";
}

function randomBoundary(): string {
  return randomUUID().replace(/-/g, "");
}

function nanosecondsToIso(value: string): string | null {
  try {
    const milliseconds = BigInt(value) / 1_000_000n;
    const date = new Date(Number(milliseconds));
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  } catch {
    return null;
  }
}

function backoff(attempt: number): number {
  return 300 * 2 ** attempt;
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}
