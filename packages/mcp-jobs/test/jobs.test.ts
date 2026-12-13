import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CACHE_TTL_MS,
  JOBINJA_CATEGORIES_ENDPOINT,
  JOBINJA_PROVINCES_ENDPOINT,
  JOBVISION_CITIES_ENDPOINT,
  JOBVISION_DETAIL_ENDPOINT,
  JOBVISION_FILTERS_ENDPOINT,
  JOBVISION_SEARCH_ENDPOINT,
  clearCache,
  decodeHtml,
  getJobinjaJob,
  getJobvisionJob,
  htmlToText,
  jobinjaSearchUrl,
  listJobinjaCategories,
  listJobvisionCategories,
  searchJobinja,
  searchJobvision,
  type JobSource,
} from "../src/client.js";
import { handleJobsGetJob, handleJobsListCategories, handleJobsSearch } from "../src/tools.js";

const FIXTURE_DIR = new URL("./fixtures/", import.meta.url);

function fixtureText(name: string): string {
  return readFileSync(new URL(name, FIXTURE_DIR), "utf8");
}

function fixtureJson<T = unknown>(name: string): T {
  return JSON.parse(fixtureText(name)) as T;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function htmlResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function textResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain" },
  });
}

function retryResponse(status: number): Response {
  return new Response("", {
    status,
    headers: { "retry-after": "0.001" },
  });
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  clearCache();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function requestUrl(index = 0): URL {
  const call = fetchMock.mock.calls[index] as unknown[] | undefined;
  const input = call?.[0];
  if (typeof input !== "string") {
    throw new Error("Expected fetch to be called with a string URL");
  }
  return new URL(input);
}

function requestInit(index = 0): RequestInit {
  const call = fetchMock.mock.calls[index] as unknown[] | undefined;
  return (call?.[1] ?? {}) as RequestInit;
}

function requestBody(index = 0): Record<string, unknown> {
  const body = requestInit(index).body;
  if (typeof body !== "string") {
    throw new Error("Expected a JSON string request body");
  }
  return JSON.parse(body) as Record<string, unknown>;
}

function contentText(result: { content: Array<{ text: string }> }, index = 0): string {
  return result.content[index]?.text ?? "";
}

describe("text helpers", () => {
  it("decodes entities and turns HTML into readable text", () => {
    expect(decodeHtml("A &amp; B &#x627; &laquo;x&raquo;")).toBe("A & B ا «x»");
    expect(htmlToText("<p>Hello&nbsp;<b>world</b></p>")).toBe("Hello world");
  });
});

describe("jobvision search", () => {
  it("posts the keyword and page and maps the live-shaped response", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixtureJson("jobvision-search.json")));

    const result = await searchJobvision({ query: "backend", page: 1 });

    expect(requestUrl(0).toString()).toBe(JOBVISION_SEARCH_ENDPOINT);
    expect(requestInit(0).method).toBe("POST");
    expect(requestBody(0)).toEqual({ keyword: "backend", requestedPage: 1 });
    expect(result.source).toBe("jobvision");
    expect(result.query).toBe("backend");
    expect(result.page).toBe(1);
    expect(result.total_count).toBe(2);
    expect(Number.isNaN(Date.parse(result.retrieved_at))).toBe(false);
    expect(result.source_url).toContain("keyword=backend");

    const first = result.jobs[0];
    expect(first).toMatchObject({
      id: "1001",
      title: "Senior Backend Developer",
      company: "شرکت نمونه",
      company_url:
        "https://jobvision.ir/companies/501/%D8%A7%D8%B3%D8%AA%D8%AE%D8%AF%D8%A7%D9%85-%D8%B4%D8%B1%DA%A9%D8%AA-%D9%86%D9%85%D9%88%D9%86%D9%87",
      salary: null,
      is_remote: true,
      is_internship: false,
      is_urgent: true,
      url: "https://jobvision.ir/jobs/1001",
    });
    expect(first?.location).toMatchObject({
      province: "تهران",
      city: "تهران",
      region: "مرکز",
      province_slug: "all-cities-of-tehran",
      city_slug: "tehran",
    });
    expect(first?.categories).toEqual(["توسعه نرم افزار و برنامه نویسی"]);
  });

  it("resolves a Persian city name to the slug Jobvision expects", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixtureJson("jobvision-cities.json")))
      .mockResolvedValueOnce(jsonResponse(fixtureJson("jobvision-search.json")));

    const result = await searchJobvision({ query: "backend", city: "تهران" });

    expect(requestUrl(0).toString()).toBe(JOBVISION_CITIES_ENDPOINT);
    expect(requestUrl(1).toString()).toBe(JOBVISION_SEARCH_ENDPOINT);
    expect(requestBody(1)).toEqual({
      keyword: "backend",
      requestedPage: 1,
      locationWrapper: "tehran",
    });
    expect(result.city).toEqual({ input: "تهران", resolved: "تهران", kind: "city" });
  });

  it("resolves an English province name to all-cities-of-<slug>", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixtureJson("jobvision-cities.json")))
      .mockResolvedValueOnce(jsonResponse(fixtureJson("jobvision-search-province.json")));

    const result = await searchJobvision({
      query: "accountant",
      city: "Khorasan Razavi",
    });

    expect(requestBody(1)).toMatchObject({
      locationWrapper: "all-cities-of-khorasan-razavi",
    });
    expect(result.city).toEqual({
      input: "Khorasan Razavi",
      resolved: "خراسان رضوی",
      kind: "province",
    });
    expect(result.jobs[0]?.location?.city).toBe("مشهد");
  });

  it("returns an empty list when the API has no matches", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ isSuccess: true, data: { jobPosts: [], jobPostCount: 0 } }),
    );

    const result = await searchJobvision({ query: "nothing", page: 1 });

    expect(result.jobs).toEqual([]);
    expect(result.total_count).toBe(0);
  });

  it("reports malformed JSON with an actionable message", async () => {
    fetchMock.mockResolvedValueOnce(textResponse("<html>not json</html>"));

    await expect(searchJobvision({ query: "backend", page: 1 })).rejects.toThrow(
      /returned malformed JSON/,
    );
  });

  it("retries HTTP 429 twice and then succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(retryResponse(429))
      .mockResolvedValueOnce(retryResponse(429))
      .mockResolvedValueOnce(jsonResponse(fixtureJson("jobvision-search.json")));

    const result = await searchJobvision({ query: "backend", page: 1 });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.jobs).toHaveLength(2);
  });

  it("retries HTTP 5xx twice and then succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(retryResponse(503))
      .mockResolvedValueOnce(jsonResponse(fixtureJson("jobvision-search.json")));

    const result = await searchJobvision({ query: "backend", page: 1 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.jobs).toHaveLength(2);
  });

  it("stops after three 429 responses and explains the rate limit", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(retryResponse(429)));

    await expect(searchJobvision({ query: "backend", page: 1 })).rejects.toThrow(
      /rate-limiting requests \(HTTP 429\) after 3 attempts/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("validates the query and page without calling the network", async () => {
    await expect(searchJobvision({ query: "   ", page: 1 })).rejects.toThrow(/query is empty/);
    await expect(searchJobvision({ query: "backend", page: 0 })).rejects.toThrow(
      /Page must be a whole number between 1 and 50/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports an unknown Jobvision location", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixtureJson("jobvision-cities.json")));

    await expect(searchJobvision({ query: "backend", city: "شهر ناموجود" })).rejects.toThrow(
      /Could not resolve Jobvision city/,
    );
  });

  it("reports an API-level failure instead of returning jobs", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ isSuccess: false, message: "invalid keyword" }));

    await expect(searchJobvision({ query: "backend", page: 1 })).rejects.toThrow(
      /Jobvision rejected the search: invalid keyword/,
    );
  });
});

describe("jobvision detail", () => {
  it("fetches by numeric id and maps company and requirement fields", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixtureJson("jobvision-detail.json")));

    const result = await getJobvisionJob("1001");

    expect(requestUrl(0).toString()).toBe(`${JOBVISION_DETAIL_ENDPOINT}?jobPostId=1001`);
    expect(result.source).toBe("jobvision");
    expect(result.source_url).toBe("https://jobvision.ir/jobs/1001");
    expect(result.job).toMatchObject({
      id: "1001",
      numeric_id: "1001",
      title: "Senior Backend Developer",
      company: "شرکت نمونه",
      company_url: "https://jobvision.ir/companies/501/sample-co",
      company_description: "شرکت نمونه یک شرکت نرم‌افزاری است.",
      company_logo: "https://example.com/logo.png",
      salary: { min: 45, max: 60, currency: "IRT", unit: "month" },
      work_type: "تمام وقت",
      seniority: "کارشناس ارشد",
      is_remote: true,
      is_internship: false,
      is_urgent: true,
      experience_years: 5,
      work_days: "Saturday to Wednesday",
      is_expired: false,
      gender: "تفاوتی ندارد",
      industry: "فناوری اطلاعات",
      published_at: "2026-12-03T09:14:07Z",
      skills: ["Node.js", "PostgreSQL"],
      benefits: ["بیمه درمان تکمیلی"],
      academic_requirements: ["کامپیوتر — کارشناسی"],
      software_requirements: [{ name: "TypeScript", level: "پیشرفته" }],
      language_requirements: [{ language: "انگلیسی", level: "متوسط" }],
    });
    expect(result.job.description).toContain("Build APIs and services.");
    expect(result.job.description).not.toContain("<");
  });

  it("accepts a Jobvision job URL", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixtureJson("jobvision-detail.json")));

    await getJobvisionJob("https://jobvision.ir/jobs/1001?utm_source=test");

    expect(requestUrl(0).searchParams.get("jobPostId")).toBe("1001");
  });

  it("turns HTTP 404 into a not-found error", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ title: "Not Found", status: 404 }, 404));

    await expect(getJobvisionJob("999999")).rejects.toThrow(
      /Jobvision job 999999 was not found \(HTTP 404\)/,
    );
  });

  it("rejects an id that is not numeric", async () => {
    await expect(getJobvisionJob("abc")).rejects.toThrow(/not a Jobvision job id/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports malformed JSON", async () => {
    fetchMock.mockResolvedValueOnce(textResponse("{not json"));

    await expect(getJobvisionJob("1001")).rejects.toThrow(/returned malformed JSON/);
  });
});

describe("jobvision categories", () => {
  it("maps the public filter list", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixtureJson("jobvision-categories.json")));

    const result = await listJobvisionCategories();

    expect(requestUrl(0).toString()).toBe(JOBVISION_FILTERS_ENDPOINT);
    expect(result.categories).toEqual([
      {
        id: "30",
        slug: "software",
        name: "توسعه نرم افزار و برنامه نویسی",
        name_en: "Software",
      },
      {
        id: "12",
        slug: "finance",
        name: "مالی و حسابداری",
        name_en: "Finance",
      },
    ]);
  });
});

describe("jobinja search", () => {
  it("uses Jobinja's public filter parameters and maps cards", async () => {
    fetchMock.mockResolvedValueOnce(htmlResponse(fixtureText("jobinja-search.txt")));

    const result = await searchJobinja({ query: "برنامه‌نویس", page: 1 });

    const url = requestUrl(0);
    expect(url.origin + url.pathname).toBe(
      jobinjaSearchUrl("برنامه‌نویس", undefined, 1).split("?")[0],
    );
    expect(url.searchParams.get("filters[keywords][0]")).toBe("برنامه‌نویس");
    expect(url.searchParams.get("filters[locations][0]")).toBeNull();
    expect(result.source).toBe("jobinja");
    expect(result.jobs).toHaveLength(2);

    expect(result.jobs[0]).toMatchObject({
      id: "tyTA",
      title: "توسعه‌دهنده بک‌اند",
      company: "شرکت نمونه",
      work_type: "تمام‌وقت",
      contract: "قرارداد تمام‌وقت",
      posted_text: "(۲ روز پیش)",
      url: "https://jobinja.ir/companies/sample-co/jobs/tyTA/backend-developer",
      salary: null,
    });
    expect(result.jobs[0]?.location).toMatchObject({
      province: "تهران",
      city: "تهران",
      text: "تهران، تهران",
    });
    expect(result.jobs[1]?.location).toMatchObject({
      province: "خراسان رضوی",
      city: "مشهد",
    });
  });

  it("adds the page parameter", async () => {
    fetchMock.mockResolvedValueOnce(htmlResponse(fixtureText("jobinja-search.txt")));

    await searchJobinja({ query: "حسابدار", page: 2 });

    expect(requestUrl(0).searchParams.get("page")).toBe("2");
  });

  it("returns an empty list for a no-result page", async () => {
    fetchMock.mockResolvedValueOnce(htmlResponse(fixtureText("jobinja-empty.txt")));

    const result = await searchJobinja({ query: "zzzz-not-found", page: 1 });

    expect(result.jobs).toEqual([]);
  });

  it("maps an English province name to Persian and filters by it", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixtureJson("jobinja-provinces.json")))
      .mockResolvedValueOnce(htmlResponse(fixtureText("jobinja-search.txt")));

    const result = await searchJobinja({ query: "backend", city: "Tehran" });

    expect(requestUrl(0).toString()).toBe(JOBINJA_PROVINCES_ENDPOINT);
    expect(requestUrl(1).searchParams.get("filters[locations][0]")).toBe("تهران");
    expect(result.city).toEqual({ input: "Tehran", resolved: "تهران", kind: "province" });
  });

  it("accepts a Persian city name, not only a province", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixtureJson("jobinja-provinces.json")))
      .mockResolvedValueOnce(htmlResponse(fixtureText("jobinja-search-mashhad.txt")));

    const result = await searchJobinja({ query: "حسابدار", city: "مشهد" });

    expect(requestUrl(1).searchParams.get("filters[locations][0]")).toBe("مشهد");
    expect(result.city).toEqual({ input: "مشهد", resolved: "مشهد", kind: "city" });
    expect(result.jobs[0]?.location?.city).toBe("مشهد");
  });

  it("rejects an unknown English location before searching", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixtureJson("jobinja-provinces.json")));

    await expect(searchJobinja({ query: "backend", city: "Atlantis" })).rejects.toThrow(
      /Could not resolve Jobinja location/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports an unexpected page instead of inventing jobs", async () => {
    fetchMock.mockResolvedValueOnce(htmlResponse("<html><body>blocked</body></html>"));

    await expect(searchJobinja({ query: "backend", page: 1 })).rejects.toThrow(
      /unexpected page without a job list/,
    );
  });

  it("retries HTTP 429 and then succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(retryResponse(429))
      .mockResolvedValueOnce(htmlResponse(fixtureText("jobinja-search.txt")));

    const result = await searchJobinja({ query: "backend", page: 1 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.jobs).toHaveLength(2);
  });
});

describe("jobinja detail", () => {
  const jobUrl = "https://jobinja.ir/companies/sample-co/jobs/tyTA/backend-developer?_ref=16";

  it("fetches a full job URL and maps the JobPosting JSON-LD", async () => {
    fetchMock.mockResolvedValueOnce(htmlResponse(fixtureText("jobinja-detail.txt")));

    const result = await getJobinjaJob(jobUrl);

    expect(requestUrl(0).toString()).toBe(
      "https://jobinja.ir/companies/sample-co/jobs/tyTA/backend-developer",
    );
    expect(result.source).toBe("jobinja");
    expect(result.job).toMatchObject({
      id: "tyTA",
      numeric_id: "1140617",
      title: "توسعه‌دهنده بک‌اند",
      company: "شرکت نمونه",
      company_url: "https://jobinja.ir/companies/sample-co/jobs",
      company_logo: "https://example.com/logo.png",
      work_type: "FULL_TIME",
      employment_type: "FULL_TIME",
      is_remote: true,
      date_posted: "2026-12-10",
      applicant_location: "IR",
      salary: {
        min: 40000000,
        max: 40000000,
        currency: "IRT",
        unit: "MONTH",
      },
    });
    expect(result.job.description).toContain("Design and build backend services.");
    expect(result.job.description).toContain("• Node.js");
    expect(result.job.company_description).toContain("شرکت نمونه");
  });

  it("resolves a short id through public search, then fetches the detail page", async () => {
    fetchMock
      .mockResolvedValueOnce(htmlResponse(fixtureText("jobinja-search.txt")))
      .mockResolvedValueOnce(htmlResponse(fixtureText("jobinja-detail.txt")));

    const result = await getJobinjaJob("tyTA");

    expect(requestUrl(0).searchParams.get("filters[keywords][0]")).toBe("tyTA");
    expect(requestUrl(1).pathname).toBe("/companies/sample-co/jobs/tyTA/backend-developer");
    expect(result.job.id).toBe("tyTA");
  });

  it("explains how to recover when a short id is not in search results", async () => {
    fetchMock.mockResolvedValueOnce(htmlResponse(fixtureText("jobinja-empty.txt")));

    await expect(getJobinjaJob("tyZZ")).rejects.toThrow(
      /was not found in the public search results.*full job URL/s,
    );
  });

  it("turns HTTP 404 into a not-found error", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: "not found" }, 404));

    await expect(getJobinjaJob(jobUrl)).rejects.toThrow(/was not found \(HTTP 404\)/);
  });

  it("reports a page without public JobPosting data", async () => {
    fetchMock.mockResolvedValueOnce(
      htmlResponse("<html><body><h1>Login required</h1></body></html>"),
    );

    await expect(getJobinjaJob(jobUrl)).rejects.toThrow(/did not include public JobPosting data/);
  });

  it("rejects a URL from another host", async () => {
    await expect(
      getJobinjaJob("https://example.com/companies/sample-co/jobs/tyTA/backend"),
    ).rejects.toThrow(/not a Jobinja URL/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("jobinja categories", () => {
  it("maps the public category endpoint", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixtureJson("jobinja-categories.json")));

    const result = await listJobinjaCategories();

    expect(requestUrl(0).toString()).toBe(JOBINJA_CATEGORIES_ENDPOINT);
    expect(result.categories).toEqual([
      {
        id: "1",
        slug: "web-software",
        name: "وب، برنامه‌نویسی و نرم‌افزار",
        name_en: "web, software development",
      },
      {
        id: "2",
        slug: "finance",
        name: "مالی و حسابداری",
        name_en: "finance and accounting",
      },
    ]);
  });
});

describe("cache", () => {
  it("serves a repeated request from cache for 60 seconds", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T00:00:00Z"));
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse(fixtureJson("jobvision-search.json"))),
    );

    await searchJobvision({ query: "backend", page: 1 });
    await searchJobvision({ query: "backend", page: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date(Date.now() + CACHE_TTL_MS + 1));
    await searchJobvision({ query: "backend", page: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("tool handlers", () => {
  it("returns pretty JSON for a successful search", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixtureJson("jobvision-search.json")));

    const result = await handleJobsSearch({
      source: "jobvision",
      query: "backend",
      page: 1,
    });

    expect(result.isError).toBeUndefined();
    const data = JSON.parse(contentText(result)) as { source: string; jobs: unknown[] };
    expect(data.source).toBe("jobvision");
    expect(data.jobs).toHaveLength(2);
  });

  it("returns an actionable Error result for invalid input", async () => {
    const result = await handleJobsSearch({
      source: "jobvision",
      query: "   ",
      page: 1,
    });

    expect(result.isError).toBe(true);
    expect(contentText(result)).toMatch(/^Error: .*query is empty/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns detail and categories through their handlers", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(fixtureJson("jobvision-detail.json")))
      .mockResolvedValueOnce(jsonResponse(fixtureJson("jobinja-categories.json")));

    const detail = await handleJobsGetJob({ source: "jobvision", id_or_url: "1001" });
    expect(detail.isError).toBeUndefined();
    expect(JSON.parse(contentText(detail))).toMatchObject({
      source: "jobvision",
      job: { id: "1001" },
    });

    const categories = await handleJobsListCategories({ source: "jobinja" });
    expect(categories.isError).toBeUndefined();
    expect(JSON.parse(contentText(categories))).toMatchObject({
      source: "jobinja",
    });
  });

  it("rejects an unknown source at runtime", async () => {
    const result = await handleJobsSearch({
      source: "monster" as JobSource,
      query: "backend",
      page: 1,
    });

    expect(result.isError).toBe(true);
    expect(contentText(result)).toMatch(/Unknown job source "monster"/);
  });
});
