const SITE_ORIGIN = "https://www.aparat.com";
const API_V1_ORIGIN = `${SITE_ORIGIN}/api/fa/v1`;
const ETC_API_ORIGIN = `${SITE_ORIGIN}/etc/api`;
const USER_AGENT = "diyar-mcp/aparat (+https://github.com/Kia-Karami/Diyar)";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 400;
const MAX_RETRY_DELAY_MS = 5_000;
const MAX_CACHE_ENTRIES = 100;
const MAX_DESCRIPTION_CHARS = 5_000;
const MAX_COMMENT_CHARS = 2_000;
const MAX_TAGS = 20;

export const CACHE_TTL_MS = 60_000;

export const SEARCH_ENDPOINT = `${API_V1_ORIGIN}/video/video/search/text`;
export const VIDEO_ENDPOINT = `${ETC_API_ORIGIN}/video/videohash`;
export const USER_VIDEOS_ENDPOINT = `${API_V1_ORIGIN}/user/video/list/username`;
export const COMMENTS_ENDPOINT = `${API_V1_ORIGIN}/video/comment/list/videohash`;

export type AparatErrorCode =
  | "invalid_input"
  | "not_found"
  | "rate_limited"
  | "server_error"
  | "forbidden"
  | "http_error"
  | "invalid_response"
  | "network_error";

export class AparatError extends Error {
  readonly code: AparatErrorCode;
  readonly status: number | undefined;

  constructor(code: AparatErrorCode, message: string, status?: number) {
    super(message);
    this.name = "AparatError";
    this.code = code;
    this.status = status;
  }
}

export interface VideoSummary {
  id: string;
  hash: string;
  title: string;
  duration_seconds: number | null;
  views: number | null;
  views_label: string | null;
  likes: number | null;
  published_at: string | null;
  published_label: string | null;
  thumbnail_url: string | null;
  url: string;
  owner_username: string | null;
}

export interface VideoOwner {
  username: string | null;
  name: string | null;
  url: string | null;
}

export interface VideoDetails {
  id: string;
  hash: string;
  title: string;
  description: string | null;
  duration_seconds: number | null;
  views: number | null;
  likes: number | null;
  published_at: string | null;
  published_label: string | null;
  owner: VideoOwner;
  tags: string[];
  category: string | null;
  official: boolean;
  video_url: string | null;
  thumbnail_url: string | null;
  page_url: string;
  embed_url: string | null;
  source: string;
  retrieved_at: string;
}

export interface SearchResult {
  query: string;
  page: number;
  videos: VideoSummary[];
  has_more: boolean;
  source: string;
  retrieved_at: string;
}

export interface UserVideosResult {
  username: string;
  page: number;
  videos: VideoSummary[];
  has_more: boolean;
  source: string;
  retrieved_at: string;
}

export interface CommentItem {
  id: string;
  body: string;
  author_username: string | null;
  author_name: string | null;
  published_at: string | null;
  published_label: string | null;
  likes: number | null;
  replies: number | null;
  pinned: boolean;
}

export interface CommentsResult {
  video_hash: string;
  page: number;
  comments: CommentItem[];
  has_more: boolean;
  source: string;
  retrieved_at: string;
}

interface CachedResponse {
  body: unknown;
  retrievedAt: string;
  expiresAt: number;
}

const cache = new Map<string, CachedResponse>();

export function clearCache(): void {
  cache.clear();
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function get(value: unknown, ...keys: string[]): unknown {
  let current: unknown = value;
  for (const key of keys) {
    const item = record(current);
    if (item === null) return undefined;
    current = item[key];
  }
  return current;
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

const DIGIT_MAP: Record<string, string> = {
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
};

function numberFrom(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;

  const normalized = value
    .trim()
    .replace(/,/g, "")
    .replace(/[۰-۹٠-٩]/g, (digit) => DIGIT_MAP[digit] ?? digit);
  if (normalized === "") return null;

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function limitedText(value: unknown, maxChars: number): string | null {
  const raw = text(value);
  if (raw === null) return null;
  return raw.length > maxChars ? `${raw.slice(0, maxChars)}…` : raw;
}

function httpsUrl(value: unknown): string | null {
  const raw = text(value);
  if (raw === null) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function posterUrl(value: unknown): string | null {
  const url = httpsUrl(value);
  if (url === null) return null;
  const [base] = url.split("?");
  return base ?? null;
}

function videoPageUrl(hash: string): string {
  return `${SITE_ORIGIN}/v/${hash}`;
}

function publishedIso(value: unknown): string | null {
  const raw = text(value);
  if (raw === null) return null;

  const match = raw.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/);
  if (match?.[1] === undefined || match[2] === undefined) return null;

  // Aparat reports Iran local time. Iran has used UTC+03:30 year-round since 2022.
  return `${match[1]}T${match[2]}+03:30`;
}

function tagNames(value: unknown): string[] {
  const names: string[] = [];
  const seen = new Set<string>();

  for (const item of array(value)) {
    const entry = record(item);
    const name = text(entry?.name) ?? text(item);
    if (name === null || seen.has(name)) continue;

    seen.add(name);
    names.push(name);
    if (names.length >= MAX_TAGS) break;
  }

  return names;
}

function safeNextUrl(value: unknown): string | null {
  const raw = text(value);
  if (raw === null) return null;

  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    if (url.hostname !== "www.aparat.com" && url.hostname !== "aparat.com") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function invalidShape(detail: string): AparatError {
  return new AparatError(
    "invalid_response",
    `Aparat returned an unexpected response (missing ${detail}). The public API may have changed; try again later.`,
  );
}

function statusError(status: number): AparatError {
  if (status === 404) {
    return new AparatError(
      "not_found",
      "Aparat returned 404 (not found). Check the video hash or video URL, or the channel username, then try again.",
      404,
    );
  }
  if (status === 429) {
    return new AparatError(
      "rate_limited",
      "Aparat is rate-limiting this client (HTTP 429). Wait about a minute, then try again.",
      429,
    );
  }
  if (status === 403) {
    return new AparatError(
      "forbidden",
      "Aparat blocked this request (HTTP 403). The public API may be blocking automated traffic; wait a moment and retry, or open the page in a browser.",
      403,
    );
  }
  if (status >= 500) {
    return new AparatError(
      "server_error",
      `Aparat returned a server error (HTTP ${status}) after retries. Try again in a minute.`,
      status,
    );
  }
  return new AparatError(
    "http_error",
    `Aparat returned HTTP ${status}. Try again; if it persists, the public API may have changed.`,
    status,
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryAfterMs(value: string | null): number | null {
  if (value === null) return null;

  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, MAX_RETRY_DELAY_MS);
  }

  const date = Date.parse(value);
  if (Number.isFinite(date)) {
    return Math.min(Math.max(date - Date.now(), 0), MAX_RETRY_DELAY_MS);
  }

  return null;
}

async function fetchWithRetry(url: string): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Language": "fa-IR,fa;q=0.9,en;q=0.8",
    "User-Agent": USER_AGENT,
  };

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers,
        redirect: "follow",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new AparatError(
        "network_error",
        "Could not reach Aparat. Check the network connection, then try again.",
      );
    }

    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable) return response;

    if (attempt === MAX_RETRIES) throw statusError(response.status);

    const wait =
      retryAfterMs(response.headers.get("retry-after")) ??
      Math.min(RETRY_BASE_DELAY_MS * 2 ** attempt, MAX_RETRY_DELAY_MS);
    await sleep(wait);
  }

  throw new AparatError(
    "server_error",
    "Aparat did not return a usable response after retries. Try again in a minute.",
  );
}

function remember(url: string, body: unknown, retrievedAt: string): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (typeof oldest === "string") cache.delete(oldest);
  }
  cache.set(url, {
    body,
    retrievedAt,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

async function requestJson(url: string): Promise<{ body: unknown; retrievedAt: string }> {
  const cached = cache.get(url);
  if (cached !== undefined && cached.expiresAt > Date.now()) {
    return { body: cached.body, retrievedAt: cached.retrievedAt };
  }

  const response = await fetchWithRetry(url);
  if (!response.ok) throw statusError(response.status);

  const raw = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new AparatError(
      "invalid_response",
      `Aparat returned a non-JSON response (HTTP ${response.status}). The public API may have changed; try again later.`,
      response.status,
    );
  }

  const retrievedAt = new Date().toISOString();
  remember(url, body, retrievedAt);
  return { body, retrievedAt };
}

export function parseVideoHash(input: string): string {
  const value = input.trim();
  if (value === "") {
    throw new AparatError(
      "invalid_input",
      "Pass an Aparat video hash (5–10 letters or digits) or a full https://www.aparat.com/v/<hash> URL.",
    );
  }

  if (/^[A-Za-z0-9]{5,10}$/.test(value)) return value;

  if (/^https?:\/\//i.test(value)) {
    let parsed: URL;
    try {
      parsed = new URL(value);
    } catch {
      throw new AparatError(
        "invalid_input",
        "That URL could not be parsed. Pass a full https://www.aparat.com/v/<hash> URL or the video hash.",
      );
    }

    const host = parsed.hostname.toLowerCase();
    if (host !== "aparat.com" && !host.endsWith(".aparat.com")) {
      throw new AparatError(
        "invalid_input",
        "Only aparat.com video URLs are supported. Pass an Aparat video hash or a full https://www.aparat.com/v/<hash> URL.",
      );
    }

    const slashMatch = parsed.pathname.match(/^\/v\/([A-Za-z0-9]{5,10})(?:\/|$)/);
    if (slashMatch?.[1] !== undefined) return slashMatch[1];

    const embedMatch = parsed.pathname.match(/\/videohash\/([A-Za-z0-9]{5,10})(?:\/|$)/);
    if (embedMatch?.[1] !== undefined) return embedMatch[1];

    throw new AparatError(
      "invalid_input",
      "No video hash was found in that URL. Use a URL like https://www.aparat.com/v/kQ1Mm or pass the hash.",
    );
  }

  throw new AparatError(
    "invalid_input",
    "Pass an Aparat video hash (5–10 letters or digits) or a full https://www.aparat.com/v/<hash> URL.",
  );
}

export function normalizeUsername(input: string): string {
  const value = input.trim().replace(/^@/, "").replace(/\/+$/, "");
  if (value === "") {
    throw new AparatError(
      "invalid_input",
      "Channel username is empty. Pass a public Aparat username, e.g. «aparat».",
    );
  }
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(value)) {
    throw new AparatError(
      "invalid_input",
      "That is not a valid Aparat username. Use 1–64 letters, digits, dots, underscores, or hyphens.",
    );
  }
  return value;
}

function summaryFromIncluded(value: unknown): VideoSummary | null {
  const entry = record(value);
  if (entry === null) return null;

  const attributes = record(entry.attributes);
  if (attributes === null) return null;

  const hash = text(attributes.uid);
  if (hash === null) return null;

  const id = text(attributes.id) ?? hash;

  return {
    id,
    hash,
    title: text(attributes.title) ?? `Video ${hash}`,
    duration_seconds: numberFrom(attributes.duration),
    views: numberFrom(attributes.visit_cnt_int) ?? numberFrom(attributes.visit_cnt),
    views_label: text(attributes.visit_cnt),
    likes: numberFrom(attributes.like_cnt),
    published_at: publishedIso(attributes.sdate_rss),
    published_label: text(attributes.sdate),
    thumbnail_url:
      posterUrl(attributes.medium_poster) ??
      posterUrl(attributes.big_poster) ??
      posterUrl(attributes.small_poster),
    url: videoPageUrl(hash),
    owner_username: text(attributes.username),
  };
}

function videosFromBody(body: unknown): { videos: VideoSummary[]; next: string | null } {
  const firstRow = record(array(get(body, "data"))[0]);

  const included = new Map<string, VideoSummary>();
  for (const item of array(get(body, "included"))) {
    const entry = record(item);
    if (entry === null || text(entry.type) !== "Video") continue;

    const video = summaryFromIncluded(entry);
    if (video !== null) included.set(video.id, video);
  }

  const ordered: VideoSummary[] = [];
  for (const reference of array(get(firstRow, "relationships", "video", "data"))) {
    const id = text(get(reference, "id"));
    if (id === null) continue;

    const video = included.get(id);
    if (video !== undefined) {
      ordered.push(video);
      included.delete(id);
    }
  }

  if (ordered.length === 0 && included.size > 0) {
    ordered.push(...included.values());
  }

  return {
    videos: ordered,
    next: safeNextUrl(get(firstRow, "attributes", "link", "next")),
  };
}

function detailsFromVideo(
  video: Record<string, unknown>,
  source: string,
  retrievedAt: string,
): VideoDetails {
  const hash = text(video.uid);
  if (hash === null) throw invalidShape("video.uid");

  const id = text(video.id) ?? hash;
  const username = text(video.username);
  const senderName = text(video.sender_name);
  const videoUrl = httpsUrl(video.file_link);
  const embedUrl =
    httpsUrl(video.frame) ?? `${SITE_ORIGIN}/video/video/embed/videohash/${hash}/vt/frame`;

  return {
    id,
    hash,
    title: text(video.title) ?? `Video ${hash}`,
    description: limitedText(video.description, MAX_DESCRIPTION_CHARS),
    duration_seconds: numberFrom(video.duration),
    views: numberFrom(video.visit_cnt),
    likes: numberFrom(video.like_cnt),
    published_at: publishedIso(video.create_date) ?? publishedIso(video.sdate_rss),
    published_label: text(video.sdate),
    owner: {
      username,
      name: senderName,
      url: username === null ? null : `${SITE_ORIGIN}/${encodeURIComponent(username)}`,
    },
    tags: tagNames(video.tags),
    category: text(video.cat_name),
    official: text(video.official) === "yes",
    video_url: videoUrl,
    thumbnail_url:
      posterUrl(video.medium_poster) ??
      posterUrl(video.big_poster) ??
      posterUrl(video.small_poster),
    page_url: videoPageUrl(hash),
    embed_url: embedUrl,
    source,
    retrieved_at: retrievedAt,
  };
}

function commentsFromBody(body: unknown): { comments: CommentItem[]; next: string | null } {
  const channels = new Map<string, { username: string | null; name: string | null }>();

  for (const item of array(get(body, "included"))) {
    const entry = record(item);
    if (entry === null || text(entry.type) !== "channel") continue;

    const attributes = record(entry.attributes);
    if (attributes === null) continue;

    const id = text(attributes.id) ?? text(entry.id);
    if (id === null) continue;

    channels.set(id, {
      username: text(attributes.username),
      name: text(attributes.displayName) ?? text(attributes.name),
    });
  }

  const comments: CommentItem[] = [];
  for (const item of array(get(body, "data"))) {
    const entry = record(item);
    if (entry === null) continue;

    const attributes = record(entry.attributes);
    if (attributes === null) continue;

    const id = text(attributes.id);
    const commentBody = limitedText(attributes.body, MAX_COMMENT_CHARS);
    if (id === null || commentBody === null) continue;

    const channelId = text(get(entry, "relationships", "channel", "data", "id"));
    const channel = channelId === null ? undefined : channels.get(channelId);

    comments.push({
      id,
      body: commentBody,
      author_username: channel?.username ?? null,
      author_name: channel?.name ?? null,
      published_at: publishedIso(attributes.sdate_gregorian),
      published_label: text(attributes.sdate),
      likes: numberFrom(attributes.like_cnt),
      replies: numberFrom(attributes.reply_cnt),
      pinned: attributes.is_pinned === true,
    });
  }

  return { comments, next: safeNextUrl(get(body, "links", "more")) };
}

export async function searchVideos(options: {
  query: string;
  page?: number | undefined;
}): Promise<SearchResult> {
  const query = options.query.trim();
  if (query === "") {
    throw new AparatError(
      "invalid_input",
      "Search query is empty. Pass a phrase in Persian or English, e.g. «آموزش پایتون».",
    );
  }
  if (query.length > 200) {
    throw new AparatError(
      "invalid_input",
      "Search query is too long (over 200 characters). Shorten it and try again.",
    );
  }

  const page = options.page ?? 1;
  if (!Number.isInteger(page) || page < 1 || page > 20) {
    throw new AparatError(
      "invalid_input",
      "Page must be an integer from 1 to 20. Aparat returns 10 videos per search page.",
    );
  }

  const source = `${SEARCH_ENDPOINT}/${encodeURIComponent(query)}/?type_search=search`;
  let url = source;
  let body: unknown;
  let retrievedAt = "";

  for (let current = 1; current <= page; current += 1) {
    const response = await requestJson(url);
    body = response.body;
    retrievedAt = response.retrievedAt;

    if (current === page) break;

    const parsed = videosFromBody(body);
    if (parsed.videos.length === 0 || parsed.next === null) {
      return {
        query,
        page,
        videos: [],
        has_more: false,
        source,
        retrieved_at: retrievedAt,
      };
    }
    url = parsed.next;
  }

  const parsed = videosFromBody(body);
  return {
    query,
    page,
    videos: parsed.videos,
    has_more: parsed.videos.length > 0 && parsed.next !== null,
    source,
    retrieved_at: retrievedAt,
  };
}

export async function getVideo(input: string): Promise<VideoDetails> {
  const hash = parseVideoHash(input);
  const source = `${VIDEO_ENDPOINT}/${hash}`;
  const { body, retrievedAt } = await requestJson(source);

  const video = record(get(body, "video"));
  if (video === null) throw invalidShape("video");

  return detailsFromVideo(video, source, retrievedAt);
}

export async function listUserVideos(options: {
  username: string;
  page?: number | undefined;
}): Promise<UserVideosResult> {
  const username = normalizeUsername(options.username);

  const page = options.page ?? 1;
  if (!Number.isInteger(page) || page < 1 || page > 50) {
    throw new AparatError(
      "invalid_input",
      "Page must be an integer from 1 to 50. Aparat returns 40 videos per channel page.",
    );
  }

  const source = `${USER_VIDEOS_ENDPOINT}/${encodeURIComponent(username)}`;
  let url = source;
  let body: unknown;
  let retrievedAt = "";

  for (let current = 1; current <= page; current += 1) {
    const response = await requestJson(url);
    body = response.body;
    retrievedAt = response.retrievedAt;

    if (current === page) break;

    const parsed = videosFromBody(body);
    if (parsed.videos.length === 0 || parsed.next === null) {
      return {
        username,
        page,
        videos: [],
        has_more: false,
        source,
        retrieved_at: retrievedAt,
      };
    }
    url = parsed.next;
  }

  const parsed = videosFromBody(body);
  return {
    username,
    page,
    videos: parsed.videos,
    has_more: parsed.videos.length > 0 && parsed.next !== null,
    source,
    retrieved_at: retrievedAt,
  };
}

export async function getComments(options: {
  video: string;
  page?: number | undefined;
}): Promise<CommentsResult> {
  const hash = parseVideoHash(options.video);

  const page = options.page ?? 1;
  if (!Number.isInteger(page) || page < 1 || page > 50) {
    throw new AparatError(
      "invalid_input",
      "Page must be an integer from 1 to 50. Aparat returns 10 comments per page.",
    );
  }

  const source = `${COMMENTS_ENDPOINT}/${hash}`;
  let url = source;
  let body: unknown;
  let retrievedAt = "";

  for (let current = 1; current <= page; current += 1) {
    const response = await requestJson(url);
    body = response.body;
    retrievedAt = response.retrievedAt;

    if (current === page) break;

    const parsed = commentsFromBody(body);
    if (parsed.comments.length === 0 || parsed.next === null) {
      return {
        video_hash: hash,
        page,
        comments: [],
        has_more: false,
        source,
        retrieved_at: retrievedAt,
      };
    }
    url = parsed.next;
  }

  const parsed = commentsFromBody(body);
  return {
    video_hash: hash,
    page,
    comments: parsed.comments,
    has_more: parsed.comments.length > 0 && parsed.next !== null,
    source,
    retrieved_at: retrievedAt,
  };
}
