import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ENDPOINTS, SETUP_URL, clearCache } from "../src/client.js";
import { createServer } from "../src/index.js";

const API_KEY = "test-api-key-123456";
const LOGIN = "owner@example.com";
const PASSWORD = "test-password-123456";

function fixture<T>(name: string): T {
  const url = new URL(`./fixtures/${name}`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as T;
}

function jsonResponse(body: unknown, status = 200): Response {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return new Response(text, {
    status,
    headers: { "content-type": "application/json" },
  });
}

interface ToolReply {
  isError: boolean;
  text: string;
  json: Record<string, unknown> | null;
}

async function callTool(name: string, args: Record<string, unknown> = {}): Promise<ToolReply> {
  const server = createServer();
  const client = new Client({ name: "diyar-test", version: "0.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  try {
    const result = await client.callTool({ name, arguments: args });
    const blocks = result.content as Array<{ type: string; text?: string }>;
    const text = blocks.find((block) => block.type === "text")?.text ?? "";
    let json: Record<string, unknown> | null = null;
    if (result.isError !== true) {
      try {
        json = JSON.parse(text) as Record<string, unknown>;
      } catch {
        json = null;
      }
    }
    return { isError: result.isError === true, text, json };
  } finally {
    await client.close();
    await server.close();
  }
}

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  clearCache();
  vi.stubEnv("HESABFA_API_KEY", API_KEY);
  vi.stubEnv("HESABFA_LOGIN", LOGIN);
  vi.stubEnv("HESABFA_PASSWORD", PASSWORD);
  vi.stubEnv("HESABFA_LOGIN_TOKEN", "");
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function requestBody(call = 0): Record<string, unknown> {
  const init = fetchMock.mock.calls[call]?.[1] as RequestInit | undefined;
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

const VALID_CREATE = {
  confirm: true,
  invoice_type: 0,
  date: "2026-12-13",
  due_date: "2026-12-20",
  contact_code: "000001",
  contact_title: "Tohid Store",
  reference: "TEST-ORDER-1",
  note: "Test fixture, no live invoice",
  items: [
    {
      description: "Sample goods",
      item_code: "1001",
      quantity: 2,
      unit_price: 100000,
      discount: 0,
      tax: 0,
      unit: "pcs",
    },
  ],
};

describe("diyar-hesabfa MCP server", () => {
  it("registers the five namespaced tools", async () => {
    const server = createServer();
    const client = new Client({ name: "diyar-test", version: "0.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);

    try {
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
        "hesabfa_create_invoice",
        "hesabfa_get_invoice",
        "hesabfa_list_contacts",
        "hesabfa_list_invoices",
        "hesabfa_list_items",
      ]);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("lists invoices with pagination, source, and retrieved_at", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("invoices.json")));

    const reply = await callTool("hesabfa_list_invoices", {
      invoice_type: 0,
      take: 5,
      skip: 0,
    });

    expect(reply.isError).toBe(false);
    const out = reply.json ?? {};
    expect(out.backend).toBe("hesabfa-live");
    expect(out.invoice_type).toBe(0);
    expect(out.invoice_type_label).toBe("sales");
    expect(out.count).toBe(2);
    expect(out.total_count).toBe(2);
    expect(out.source).toBe(ENDPOINTS.invoiceList);
    expect(Number.isNaN(Date.parse(String(out.retrieved_at)))).toBe(false);

    const invoices = out.invoices as Array<Record<string, unknown>>;
    expect(invoices[0]?.id).toBe(3);
    expect(invoices[0]?.number).toBe("1002");
    expect(invoices[0]?.contact_name).toBe("Saeed Mohammadi");
    expect(invoices[0]?.items).toEqual([
      expect.objectContaining({ item_code: "1001", quantity: 2, total_amount: 228000 }),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(ENDPOINTS.invoiceList);
    expect(requestBody()).toMatchObject({
      apiKey: API_KEY,
      userId: LOGIN,
      password: PASSWORD,
      type: 0,
      queryInfo: { sortBy: "Date", sortDesc: true, take: 5, skip: 0 },
    });
    expect(reply.text).not.toContain(API_KEY);
    expect(reply.text).not.toContain(PASSWORD);
  });

  it("gets one invoice by numeric id", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("invoice.json")));

    const reply = await callTool("hesabfa_get_invoice", { invoice_id: 2 });

    expect(reply.isError).toBe(false);
    const out = reply.json ?? {};
    expect(out.source).toBe(ENDPOINTS.invoiceById);
    const invoice = out.invoice as Record<string, unknown>;
    expect(invoice.id).toBe(2);
    expect(invoice.number).toBe("1001");
    expect(invoice.contact_name).toBe("Tohid Store");
    expect(invoice.items).toEqual([
      expect.objectContaining({
        item_code: "1001",
        serial_numbers: ["SN-1"],
      }),
    ]);
    expect(invoice.others).toEqual([{ title: "Customs", amount: 1540000, add: true }]);

    expect(requestBody()).toMatchObject({ id: 2, apiKey: API_KEY });
  });

  it("lists contacts and sends a name filter when search is given", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("contacts.json")));

    const reply = await callTool("hesabfa_list_contacts", {
      take: 10,
      search: "Tohid",
    });

    expect(reply.isError).toBe(false);
    const out = reply.json ?? {};
    expect(out.count).toBe(2);
    expect(out.search).toBe("Tohid");
    expect(out.source).toBe(ENDPOINTS.contactList);
    const contacts = out.contacts as Array<Record<string, unknown>>;
    expect(contacts[0]?.code).toBe("000001");
    expect(contacts[0]?.email).toBe("contact@example.com");
    expect(contacts[0]?.is_customer).toBe(true);

    expect(requestBody()).toMatchObject({
      queryInfo: {
        sortBy: "Name",
        sortDesc: false,
        take: 10,
        skip: 0,
        filters: [{ property: "Name", operator: "*", value: "Tohid" }],
      },
    });
  });

  it("lists items with stock, prices, and price lists", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("items.json")));

    const reply = await callTool("hesabfa_list_items", { take: 20, skip: 0 });

    expect(reply.isError).toBe(false);
    const out = reply.json ?? {};
    expect(out.count).toBe(2);
    expect(out.source).toBe(ENDPOINTS.itemList);
    const items = out.items as Array<Record<string, unknown>>;
    expect(items[0]?.code).toBe("1001");
    expect(items[0]?.stock).toBe(25);
    expect(items[0]?.sell_price).toBe(100000);
    expect(items[0]?.price_list).toEqual([{ title: "Default", currency: "IRR", price: 100000 }]);

    expect(requestBody()).toMatchObject({
      queryInfo: { sortBy: "Name", sortDesc: false, take: 20, skip: 0 },
    });
  });

  it("refuses to create an invoice when confirm is false and makes no request", async () => {
    const reply = await callTool("hesabfa_create_invoice", {
      ...VALID_CREATE,
      confirm: false,
    });

    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/confirm/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses to create an invoice when confirm is omitted and makes no request", async () => {
    const { confirm: _confirm, ...withoutConfirm } = VALID_CREATE;
    void _confirm;

    const reply = await callTool("hesabfa_create_invoice", withoutConfirm);

    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/confirm/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates one invoice, sends exact normalized values, and returns the id", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("invoice-saved.json")));

    const reply = await callTool("hesabfa_create_invoice", VALID_CREATE);

    expect(reply.isError).toBe(false);
    const out = reply.json ?? {};
    expect(out.backend).toBe("hesabfa-live");
    expect(out.created).toBe(true);
    expect(out.id).toBe(42);
    expect(out.number).toBe("1003");
    expect(out.source).toBe(ENDPOINTS.invoiceSave);
    expect(typeof out.request_unique_id).toBe("string");
    expect((out.request_unique_id as string).length).toBeGreaterThan(20);

    const submitted = out.submitted as Record<string, unknown>;
    expect(submitted.date).toBe("2026-12-13 00:00:00");
    expect(submitted.dueDate).toBe("2026-12-20 00:00:00");
    expect(submitted.contactCode).toBe("000001");
    expect(submitted.invoiceType).toBe(0);
    expect(submitted.number).toBeUndefined();
    expect(submitted.invoiceItems).toEqual([
      {
        rowNumber: 0,
        description: "Sample goods",
        itemCode: "1001",
        quantity: 2,
        unitPrice: 100000,
        discount: 0,
        tax: 0,
        unit: "pcs",
      },
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(ENDPOINTS.invoiceSave);
    const body = requestBody();
    expect(body).toMatchObject({
      apiKey: API_KEY,
      userId: LOGIN,
      password: PASSWORD,
      requestUniqueId: out.request_unique_id,
      invoice: {
        date: "2026-12-13 00:00:00",
        dueDate: "2026-12-20 00:00:00",
        contactCode: "000001",
        invoiceType: 0,
        invoiceItems: submitted.invoiceItems,
      },
    });
    expect((body.invoice as Record<string, unknown>).number).toBeUndefined();

    expect(reply.text).not.toContain(API_KEY);
    expect(reply.text).not.toContain(PASSWORD);
  });

  it("does not retry invoice creation on a 5xx response", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 503 }));

    const reply = await callTool("hesabfa_create_invoice", VALID_CREATE);

    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/may already have been created/i);
    expect(reply.text).toMatch(/Do not retry/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry invoice creation on a network error", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));

    const reply = await callTool("hesabfa_create_invoice", VALID_CREATE);

    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/Could not reach Hesabfa/i);
    expect(reply.text).toMatch(/Do not retry/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns an actionable error when HESABFA_API_KEY is missing", async () => {
    vi.stubEnv("HESABFA_API_KEY", "");

    const reply = await callTool("hesabfa_list_invoices", { take: 5 });

    expect(reply.isError).toBe(true);
    expect(reply.text).toContain("HESABFA_API_KEY");
    expect(reply.text).toContain(SETUP_URL);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns an actionable error when login and password are missing", async () => {
    vi.stubEnv("HESABFA_LOGIN", "");
    vi.stubEnv("HESABFA_PASSWORD", "");

    const reply = await callTool("hesabfa_list_contacts", { take: 5 });

    expect(reply.isError).toBe(true);
    expect(reply.text).toContain("HESABFA_LOGIN");
    expect(reply.text).toContain("HESABFA_PASSWORD");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts HESABFA_LOGIN_TOKEN instead of login and password", async () => {
    vi.stubEnv("HESABFA_LOGIN", "");
    vi.stubEnv("HESABFA_PASSWORD", "");
    vi.stubEnv("HESABFA_LOGIN_TOKEN", "test-login-token-123456");
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture("invoices.json")));

    const reply = await callTool("hesabfa_list_invoices", { take: 5 });

    expect(reply.isError).toBe(false);
    expect(requestBody()).toMatchObject({
      apiKey: API_KEY,
      loginToken: "test-login-token-123456",
    });
    expect(requestBody().userId).toBeUndefined();
    expect(requestBody().password).toBeUndefined();
    expect(reply.text).not.toContain("test-login-token-123456");
  });

  it("maps HTTP 401 to an actionable credential error", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 401 }));

    const reply = await callTool("hesabfa_get_invoice", { invoice_id: 2 });

    expect(reply.isError).toBe(true);
    expect(reply.text).toContain("401");
    expect(reply.text).toContain("HESABFA_API_KEY");
    expect(reply.text).toContain("HESABFA_LOGIN");
  });

  it("maps HTTP 403 to an actionable credential error", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 403 }));

    const reply = await callTool("hesabfa_list_items", { take: 5 });

    expect(reply.isError).toBe(true);
    expect(reply.text).toContain("403");
    expect(reply.text).toContain("HESABFA_API_KEY");
  });

  it("maps HTTP 404 to a not-found error", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));

    const reply = await callTool("hesabfa_get_invoice", { invoice_id: 999999 });

    expect(reply.isError).toBe(true);
    expect(reply.text).toContain("404");
    expect(reply.text).toMatch(/not found/i);
  });

  it("maps a Hesabfa ErrorCode 112 logical error to not-found", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        Success: false,
        ErrorCode: 112,
        ErrorMessage: "Object not found",
        Result: null,
      }),
    );

    const reply = await callTool("hesabfa_get_invoice", { invoice_id: 999999 });

    expect(reply.isError).toBe(true);
    expect(reply.text).toContain("ErrorCode 112");
    expect(reply.text).toMatch(/not found/i);
  });

  it("retries a read after HTTP 429 and succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 429, headers: { "retry-after": "0" } }))
      .mockResolvedValueOnce(new Response("", { status: 429, headers: { "retry-after": "0" } }))
      .mockResolvedValueOnce(jsonResponse(fixture("invoices.json")));

    const reply = await callTool("hesabfa_list_invoices", { take: 5 });

    expect(reply.isError).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("returns an actionable rate-limit error after the retry budget", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 429, headers: { "retry-after": "0" } }));

    const reply = await callTool("hesabfa_list_invoices", { take: 5 });

    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/rate-limit/i);
    expect(reply.text).toMatch(/10 seconds/i);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("returns an actionable error for malformed JSON", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("{not-json", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const reply = await callTool("hesabfa_list_contacts", { take: 5 });

    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/not valid JSON/i);
  });

  it("returns an actionable error when the list shape is missing", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ Success: true, ErrorCode: 0, ErrorMessage: "", Result: {} }),
    );

    const reply = await callTool("hesabfa_list_items", { take: 5 });

    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/unexpected response/i);
    expect(reply.text).toContain("Result.List");
  });

  it("rejects a bad date before calling the API", async () => {
    const reply = await callTool("hesabfa_create_invoice", {
      ...VALID_CREATE,
      date: "13/12/2026",
    });

    expect(reply.isError).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
