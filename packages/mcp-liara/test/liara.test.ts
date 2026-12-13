import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "../src/client.js";
import { createServer } from "../src/index.js";

const TOKEN = "TEST_LIARA_TOKEN_1234567890";
const AUTH_HEADER = `Bearer ${TOKEN}`;

const APP_SUMMARY = {
  _id: "000000000000000000000050",
  project_id: "my-app",
  type: "node",
  scale: 1,
  planID: "small-g2",
  bundlePlanID: "standard",
  status: "ACTIVE",
  network: { _id: "000000000000000000000160", name: "my-network" },
  isDeployed: true,
  created_at: "2026-01-01T08:00:00.000Z",
};

const APP_LIST = { projects: [APP_SUMMARY] };

const APP_DETAILS = {
  project: {
    ...APP_SUMMARY,
    envs: [
      { key: "NODE_ENV", value: "production" },
      { key: "DATABASE_URL", value: "postgres://user:super-secret@db:5432/app" },
    ],
    fixedIPStatus: "DISABLED",
    defaultSubdomain: true,
    zeroDowntime: true,
    readOnlyRootFilesystem: true,
    dns: [{ name: "8.8.8.8" }],
    hourlyPrice: 100,
    bundleHourlyPrice: 50,
    reservedDiskSpace: 1,
  },
};

const LOG_RESPONSE = {
  data: [
    {
      metaData: {
        appletId: "instance-a",
        releaseId: "000000000000000000000170",
      },
      values: [
        ["1767254400000000000", "Server listening on port 3000"],
        ["1767254401000000000", "GET / 200 5ms"],
      ],
    },
  ],
};

const DATABASE_LIST = {
  databases: [
    {
      _id: "000000000000000000000300",
      hostname: "my-db",
      type: "postgres",
      status: "RUNNING",
      planID: "small-g2",
      bundlePlanID: "standard",
      scale: 1,
      publicNetwork: false,
      network: { _id: "000000000000000000000160", name: "my-network" },
      created_at: "2026-01-01T08:00:00.000Z",
    },
  ],
};

const RELEASE_RESPONSE = {
  release: {
    _id: "000000000000000000000170",
    type: "DEPLOY",
    state: "READY",
    projectType: "node",
    port: 3000,
    message: "Fix login page",
    createdAt: "2026-01-01T08:00:00.000Z",
    finishedAt: "2026-01-01T08:03:00.000Z",
  },
  queue: 0,
  platformConfig: { version: "22" },
};

type FetchMock = ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function textResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html" },
  });
}

function stubFetch(response: Response): FetchMock {
  const fetchMock = vi.fn(async () => response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function stubFetchSequence(responses: Response[]): FetchMock {
  const fetchMock = vi.fn(async () => {
    const next = responses.shift();
    if (next === undefined) {
      throw new Error("unexpected extra fetch call");
    }
    return next;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function textOf(result: unknown): string {
  const value = result as {
    content: Array<{ type: string; text?: string }>;
    isError?: boolean;
  };
  return value.content.map((block) => block.text ?? "").join("\n");
}

function jsonOf(result: unknown): Record<string, unknown> {
  return JSON.parse(textOf(result)) as Record<string, unknown>;
}

function firstCall(fetchMock: FetchMock): [string, RequestInit | undefined] {
  const call = fetchMock.mock.calls[0] as [string, RequestInit | undefined] | undefined;
  if (call === undefined) {
    throw new Error("fetch was not called");
  }
  return call;
}

function callAt(fetchMock: FetchMock, index: number): [string, RequestInit | undefined] {
  const call = fetchMock.mock.calls[index] as [string, RequestInit | undefined] | undefined;
  if (call === undefined) {
    throw new Error(`fetch call ${index} was not made`);
  }
  return call;
}

async function withClient(run: (client: Client) => Promise<void>): Promise<void> {
  const server = createServer();
  const client = new Client({ name: "diyar-liara-test", version: "0.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  try {
    await run(client);
  } finally {
    await client.close();
    await server.close();
  }
}

beforeEach(() => {
  clearCache();
  vi.stubEnv("LIARA_TOKEN", TOKEN);
  vi.stubEnv("LIARA_TEAM_ID", "");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("mcp-liara", () => {
  it("lists the six Liara tools", async () => {
    await withClient(async (client) => {
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
        "liara_deploy_app",
        "liara_get_app",
        "liara_get_app_logs",
        "liara_get_deploy_status",
        "liara_list_apps",
        "liara_list_databases",
      ]);
    });
  });

  it("lists apps with auth, source and retrieved_at", async () => {
    const fetchMock = stubFetch(jsonResponse(APP_LIST));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_list_apps",
        arguments: {},
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.source).toBe("liara-api");
      expect(typeof data.retrieved_at).toBe("string");
      expect(data.count).toBe(1);

      const apps = data.apps as Array<Record<string, unknown>>;
      expect(apps[0]).toMatchObject({
        id: "000000000000000000000050",
        name: "my-app",
        type: "node",
        scale: 1,
        plan_id: "small-g2",
        bundle_plan_id: "standard",
        status: "ACTIVE",
        is_deployed: true,
      });
      expect(apps[0]?.network).toEqual({
        id: "000000000000000000000160",
        name: "my-network",
      });
    });

    const [url, init] = firstCall(fetchMock);
    expect(new URL(url).pathname).toBe("/v1/projects");
    expect(init?.method).toBe("GET");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(AUTH_HEADER);
    expect(headers["User-Agent"]).toContain("diyar-mcp/liara");
  });

  it("caches read-only GET responses for a short time", async () => {
    const fetchMock = stubFetch(jsonResponse(APP_LIST));

    await withClient(async (client) => {
      const first = await client.callTool({ name: "liara_list_apps", arguments: {} });
      const second = await client.callTool({ name: "liara_list_apps", arguments: {} });
      expect(first.isError).toBeFalsy();
      expect(second.isError).toBeFalsy();
      expect(jsonOf(first).cached).toBe(false);
      expect(jsonOf(second).cached).toBe(true);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gets an app and never returns environment variable values", async () => {
    const fetchMock = stubFetch(jsonResponse(APP_DETAILS));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_get_app",
        arguments: { app_id: "my-app" },
      });

      expect(result.isError).toBeFalsy();
      const text = textOf(result);
      expect(text).not.toContain("super-secret");
      expect(text).not.toContain("postgres://");

      const data = jsonOf(result);
      const app = data.app as Record<string, unknown>;
      expect(app.env_keys).toEqual(["NODE_ENV", "DATABASE_URL"]);
      expect(app.env_count).toBe(2);
      expect(app.env_values_included).toBe(false);
      expect(app.fixed_ip_status).toBe("DISABLED");
      expect(app.zero_downtime).toBe(true);
      expect(app.hourly_price).toBe(100);
    });

    const [url] = firstCall(fetchMock);
    expect(new URL(url).pathname).toBe("/v1/projects/my-app");
  });

  it("reads app logs and converts nanosecond timestamps", async () => {
    const fetchMock = stubFetch(jsonResponse(LOG_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_get_app_logs",
        arguments: { app_id: "my-app" },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.count).toBe(2);
      expect((data.logs as Array<Record<string, unknown>>)[0]).toMatchObject({
        timestamp: "2026-01-01T08:00:00.000Z",
        timestamp_ns: "1767254400000000000",
        line: "Server listening on port 3000",
        instance_id: "instance-a",
        release_id: "000000000000000000000170",
      });
    });

    const [url, init] = firstCall(fetchMock);
    const parsedUrl = new URL(url);
    expect(parsedUrl.pathname).toBe("/v2/projects/my-app/logs");
    expect(parsedUrl.searchParams.get("last_lines")).toBe("true");
    expect(parsedUrl.searchParams.has("start")).toBe(false);
    expect(init?.method).toBe("GET");
  });

  it("returns an empty log list for HTTP 204", async () => {
    stubFetch(new Response(null, { status: 204 }));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_get_app_logs",
        arguments: { app_id: "my-app" },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.logs).toEqual([]);
      expect(data.count).toBe(0);
    });
  });

  it("rejects a log request that combines release_id and applet_id before fetch", async () => {
    const fetchMock = stubFetch(jsonResponse(LOG_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_get_app_logs",
        arguments: { app_id: "my-app", release_id: "r1", applet_id: "a1" },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/either release_id or applet_id/i);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lists databases without credentials", async () => {
    const fetchMock = stubFetch(jsonResponse(DATABASE_LIST));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_list_databases",
        arguments: {},
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.count).toBe(1);
      const databases = data.databases as Array<Record<string, unknown>>;
      expect(databases[0]).toMatchObject({
        id: "000000000000000000000300",
        hostname: "my-db",
        type: "postgres",
        status: "RUNNING",
        plan_id: "small-g2",
        public_network: false,
      });
      expect(textOf(result)).not.toContain("root_password");
    });

    const [url] = firstCall(fetchMock);
    expect(new URL(url).pathname).toBe("/v1/databases");
  });

  it("requires confirm: true before deploying", async () => {
    const fetchMock = stubFetch(jsonResponse({ releaseID: "rel-1" }, 201));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_deploy_app",
        arguments: {
          app_id: "my-app",
          type: "docker",
          port: 80,
          image: "nginx:1.27",
        },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/confirm/i);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("deploys a Docker image once and reports exactly what was requested", async () => {
    const fetchMock = stubFetch(jsonResponse({ releaseID: "rel-1" }, 201));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_deploy_app",
        arguments: {
          app_id: "my-app",
          type: "docker",
          port: 80,
          image: "nginx:1.27",
          message: "deploy web",
          confirm: true,
        },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      expect(data.release_created).toBe(true);
      expect(data.release_id).toBe("rel-1");
      expect(data.requested).toMatchObject({
        app_id: "my-app",
        type: "docker",
        port: 80,
        image: "nginx:1.27",
        message: "deploy web",
      });
      expect(data.source_used).toEqual({ kind: "image", image: "nginx:1.27" });
      expect(data.source).toBe("liara-api");
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = firstCall(fetchMock);
    expect(new URL(url).pathname).toBe("/v2/projects/my-app/releases");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      type: "docker",
      port: 80,
      image: "nginx:1.27",
      message: "deploy web",
    });
  });

  it("uploads a local archive, then creates the release", async () => {
    const directory = await mkdtemp(join(tmpdir(), "diyar-liara-"));
    const archivePath = join(directory, "app.zip");
    await writeFile(archivePath, Buffer.from("PK fake zip bytes"));

    try {
      const fetchMock = stubFetchSequence([
        jsonResponse({ sourceID: "uploaded-source-1" }),
        jsonResponse({ releaseID: "rel-2" }, 201),
      ]);

      await withClient(async (client) => {
        const result = await client.callTool({
          name: "liara_deploy_app",
          arguments: {
            app_id: "my-app",
            type: "node",
            port: 3000,
            source_archive_path: archivePath,
            confirm: true,
          },
        });

        expect(result.isError).toBeFalsy();
        const data = jsonOf(result);
        expect(data.release_id).toBe("rel-2");
        expect(data.source_used).toEqual({
          kind: "uploaded_archive",
          filename: "app.zip",
          source_id: "uploaded-source-1",
        });
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);

      const [uploadUrl, uploadInit] = callAt(fetchMock, 0);
      expect(new URL(uploadUrl).pathname).toBe("/v2/projects/my-app/sources");
      const uploadHeaders = uploadInit?.headers as Record<string, string>;
      expect(uploadHeaders["Content-Type"]).toContain("multipart/form-data; boundary=");
      expect(Number(uploadHeaders["Content-Length"])).toBeGreaterThan(0);
      const uploadBody = Buffer.from(uploadInit?.body as Uint8Array).toString("utf8");
      expect(uploadBody).toContain('name="file"; filename="app.zip"');

      const [releaseUrl, releaseInit] = callAt(fetchMock, 1);
      expect(new URL(releaseUrl).pathname).toBe("/v2/projects/my-app/releases");
      expect(JSON.parse(String(releaseInit?.body))).toEqual({
        type: "node",
        port: 3000,
        sourceID: "uploaded-source-1",
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("does not retry a deploy after a 5xx and says the result is ambiguous", async () => {
    const fetchMock = stubFetch(
      jsonResponse({ statusCode: 500, error: "Internal Server Error" }, 500),
    );

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_deploy_app",
        arguments: {
          app_id: "my-app",
          type: "docker",
          port: 80,
          image: "nginx:1.27",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/may or may not have been accepted/i);
      expect(text).toMatch(/liara_get_deploy_status/);
      expect(text).not.toContain(TOKEN);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a deploy with both image and source_id before fetch", async () => {
    const fetchMock = stubFetch(jsonResponse({ releaseID: "rel-1" }, 201));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_deploy_app",
        arguments: {
          app_id: "my-app",
          type: "docker",
          port: 80,
          image: "nginx:1.27",
          source_id: "source-1",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/exactly one/i);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads a release's deploy status", async () => {
    const fetchMock = stubFetch(jsonResponse(RELEASE_RESPONSE));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_get_deploy_status",
        arguments: { release_id: "000000000000000000000170" },
      });

      expect(result.isError).toBeFalsy();
      const data = jsonOf(result);
      const release = data.release as Record<string, unknown>;
      expect(release.state).toBe("READY");
      expect(release.is_terminal).toBe(true);
      expect(release.is_ready).toBe(true);
      expect(data.queue).toBe(0);
      expect(data.platform_config).toEqual({ version: "22" });
    });

    const [url] = firstCall(fetchMock);
    expect(new URL(url).pathname).toBe("/v1/releases/000000000000000000000170");
  });

  it("reads the current release by app name", async () => {
    const fetchMock = stubFetch(
      jsonResponse({
        currentRelease: {
          _id: "rel-current",
          type: "DEPLOY",
          state: "BUILDING",
          projectType: "node",
        },
      }),
    );

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_get_deploy_status",
        arguments: { app_id: "my-app" },
      });

      expect(result.isError).toBeFalsy();
      const release = jsonOf(result).release as Record<string, unknown>;
      expect(release.id).toBe("rel-current");
      expect(release.state).toBe("BUILDING");
      expect(release.is_terminal).toBe(false);
    });

    const [url] = firstCall(fetchMock);
    expect(new URL(url).pathname).toBe("/v1/projects/my-app/releases/current");
  });

  it("returns an actionable error when LIARA_TOKEN is missing, without calling fetch", async () => {
    vi.stubEnv("LIARA_TOKEN", "");
    const fetchMock = stubFetch(jsonResponse(APP_LIST));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_list_apps",
        arguments: {},
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("LIARA_TOKEN");
      expect(text).toContain("console.liara.ir");
      expect(text).toContain("docs.liara.ir");
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([401, 403])("reports HTTP %s as an invalid token and redacts it", async (status) => {
    const fetchMock = stubFetch(jsonResponse({ error: "Unauthorized." }, status));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_list_apps",
        arguments: {},
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/LIARA_TOKEN is invalid/i);
      expect(text).toContain("console.liara.ir");
      expect(text).not.toContain(TOKEN);
      expect(text).not.toContain(AUTH_HEADER);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports HTTP 404 with a team hint and does not retry", async () => {
    const fetchMock = stubFetch(
      jsonResponse({ statusCode: 404, message: "project_not_found" }, 404),
    );

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_get_app",
        arguments: { app_id: "missing-app" },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/could not find/i);
      expect(text).toMatch(/team_id/);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries HTTP 429 for a GET, then reports the rate limit", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ error: "Too Many Requests" }, 429));
    vi.stubGlobal("fetch", fetchMock);

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_list_apps",
        arguments: {},
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/rate limit/i);
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("reports malformed JSON without leaking the token", async () => {
    stubFetch(textResponse("<html>bad gateway</html>", 200));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_list_apps",
        arguments: {},
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/non-JSON/i);
      expect(text).not.toContain(TOKEN);
    });
  });

  it("treats a non-JSON 201 deploy response as ambiguous and does not retry", async () => {
    const fetchMock = stubFetch(textResponse("<html>created</html>", 201));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_deploy_app",
        arguments: {
          app_id: "my-app",
          type: "docker",
          port: 80,
          image: "nginx:1.27",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/non-JSON/i);
      expect(text).toMatch(/may or may not have been accepted/i);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports a missing projects field as a malformed response", async () => {
    stubFetch(jsonResponse({ unexpected: true }));

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_list_apps",
        arguments: {},
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/unexpected app list/i);
    });
  });

  it("redacts the token when Liara echoes it in an error message", async () => {
    stubFetch(
      jsonResponse(
        {
          statusCode: 400,
          error: "Bad Request",
          message: `invalid token ${TOKEN} in Bearer ${TOKEN}`,
        },
        400,
      ),
    );

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_deploy_app",
        arguments: {
          app_id: "my-app",
          type: "docker",
          port: 80,
          image: "nginx:1.27",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toContain("400");
      expect(text).not.toContain(TOKEN);
    });
  });

  it("does not retry a deploy after a network error and explains the ambiguity", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error(`connect ECONNREFUSED with ${TOKEN}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await withClient(async (client) => {
      const result = await client.callTool({
        name: "liara_deploy_app",
        arguments: {
          app_id: "my-app",
          type: "docker",
          port: 80,
          image: "nginx:1.27",
          confirm: true,
        },
      });

      expect(result.isError).toBe(true);
      const text = textOf(result);
      expect(text).toMatch(/may or may not have been accepted/i);
      expect(text).not.toContain(TOKEN);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
