import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearCache } from "../src/client.js";
import { createAccountRuntime, type AccountRuntime } from "../src/account/runtime.js";
import { CART_ADD_INPUT, CART_REMOVE_INPUT, requireConfirm } from "../src/account/tools.js";
import { createServer, createServerFromEnv } from "../src/index.js";

let home: string;

beforeEach(() => {
  clearCache();
  home = mkdtempSync(join(tmpdir(), "diyar-dk-tools-"));
});

afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

async function connect(account?: AccountRuntime): Promise<{
  client: Client;
  disconnect: () => Promise<void>;
}> {
  const server = createServer(account === undefined ? {} : { account });
  const client = new Client({ name: "diyar-test", version: "0.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return {
    client,
    disconnect: async () => {
      await client.close();
      await server.close();
    },
  };
}

function textOf(result: Awaited<ReturnType<Client["callTool"]>>): string {
  const content = result.content as Array<{ type: string; text: string }>;
  const first = content[0];
  if (first === undefined) throw new Error("tool returned no content");
  return first.text;
}

async function callMaybeError(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<{ text: string; isError: boolean }> {
  try {
    const result = await client.callTool({ name, arguments: args });
    return { text: textOf(result), isError: result.isError === true };
  } catch (error) {
    return {
      text: error instanceof Error ? error.message : String(error),
      isError: true,
    };
  }
}

const ACCOUNT_TOOL_NAMES = [
  "digikala_cart_add",
  "digikala_cart_remove",
  "digikala_cart_view",
  "digikala_login",
  "digikala_login_status",
  "digikala_logout",
];

describe("digikala account tools", () => {
  it("keeps the read-only server at four tools when no account runtime is supplied", async () => {
    const { client, disconnect } = await connect();
    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
      "digikala_get_price",
      "digikala_get_product",
      "digikala_get_suggestions",
      "digikala_search_products",
    ]);
    await disconnect();
  });

  it("registers the six account tools alongside the four read-only tools", async () => {
    const account = createAccountRuntime({ home, backend: "mock" });
    const { client, disconnect } = await connect(account);

    const names = (await client.listTools()).tools.map((tool) => tool.name);
    expect(names.sort()).toEqual(
      [
        "digikala_get_price",
        "digikala_get_product",
        "digikala_get_suggestions",
        "digikala_search_products",
        ...ACCOUNT_TOOL_NAMES,
      ].sort(),
    );

    await disconnect();
  });

  it("runs the mock login, cart, and logout flow end to end", async () => {
    const account = createAccountRuntime({ home, backend: "mock" });
    const { client, disconnect } = await connect(account);

    const before = await client.callTool({
      name: "digikala_cart_view",
      arguments: {},
    });
    expect(before.isError).toBe(true);
    expect(textOf(before)).toMatch(/digikala_login/);

    const login = await client.callTool({ name: "digikala_login", arguments: {} });
    expect(login.isError).toBeFalsy();
    const loginBody = JSON.parse(textOf(login)) as {
      backend: string;
      logged_in: boolean;
      simulated: boolean;
      account: { display_name: string } | null;
    };
    expect(loginBody.backend).toBe("mock");
    expect(loginBody.logged_in).toBe(true);
    expect(loginBody.simulated).toBe(true);
    expect(loginBody.account?.display_name).toBe("Mock Digikala user");

    const status = await client.callTool({ name: "digikala_login_status", arguments: {} });
    const statusBody = JSON.parse(textOf(status)) as { logged_in: boolean; backend: string };
    expect(statusBody.logged_in).toBe(true);
    expect(statusBody.backend).toBe("mock");

    const empty = await client.callTool({ name: "digikala_cart_view", arguments: {} });
    const emptyCart = JSON.parse(textOf(empty)) as { items: unknown[]; payable_toman: number };
    expect(emptyCart.items).toEqual([]);
    expect(emptyCart.payable_toman).toBe(0);

    const added = await client.callTool({
      name: "digikala_cart_add",
      arguments: { id_or_url: "1001", quantity: 2, confirm: true },
    });
    expect(added.isError).toBeFalsy();
    const addBody = JSON.parse(textOf(added)) as {
      action: string;
      confirmed: boolean;
      cart: {
        items: Array<{ cart_item_id: string; quantity: number }>;
        payable_toman: number;
      };
    };
    expect(addBody.action).toBe("add");
    expect(addBody.confirmed).toBe(true);
    expect(addBody.cart.items).toHaveLength(1);
    expect(addBody.cart.items[0]?.quantity).toBe(2);
    expect(addBody.cart.payable_toman).toBe(4_900_000);

    const removed = await client.callTool({
      name: "digikala_cart_remove",
      arguments: { id_or_product: "mock-cart-1", confirm: true },
    });
    expect(removed.isError).toBeFalsy();
    const removeBody = JSON.parse(textOf(removed)) as {
      action: string;
      removed: { cart_item_id: string };
      cart: { items: unknown[] };
    };
    expect(removeBody.action).toBe("remove");
    expect(removeBody.removed.cart_item_id).toBe("mock-cart-1");
    expect(removeBody.cart.items).toEqual([]);

    const logout = await client.callTool({ name: "digikala_logout", arguments: {} });
    const logoutBody = JSON.parse(textOf(logout)) as {
      logged_out: boolean;
      cleared: string[];
    };
    expect(logoutBody.logged_out).toBe(true);
    expect(logoutBody.cleared).toContain("mock_session");

    const afterLogout = await client.callTool({
      name: "digikala_login_status",
      arguments: {},
    });
    expect((JSON.parse(textOf(afterLogout)) as { logged_in: boolean }).logged_in).toBe(false);

    await disconnect();
  });

  it("rejects cart actions without literal confirmation", async () => {
    expect(CART_ADD_INPUT.confirm.safeParse(false).success).toBe(false);
    expect(CART_REMOVE_INPUT.confirm.safeParse(false).success).toBe(false);
    expect(() => requireConfirm(false, "add")).toThrow(/confirm: true/);
    expect(() => requireConfirm(false, "add")).toThrow(/Nothing was added/);
    expect(() => requireConfirm(false, "remove")).toThrow(/Nothing was removed/);

    const account = createAccountRuntime({ home, backend: "mock" });
    account.mock.simulateLogin();
    const { client, disconnect } = await connect(account);

    const addAttempt = await callMaybeError(client, "digikala_cart_add", {
      id_or_url: "1001",
      quantity: 1,
      confirm: false,
    });
    expect(addAttempt.isError).toBe(true);
    expect(addAttempt.text).toMatch(/confirm|invalid|Input validation/i);

    const removeAttempt = await callMaybeError(client, "digikala_cart_remove", {
      id_or_product: "mock-cart-1",
      confirm: false,
    });
    expect(removeAttempt.isError).toBe(true);
    expect(removeAttempt.text).toMatch(/confirm|invalid|Input validation/i);

    const cart = await client.callTool({ name: "digikala_cart_view", arguments: {} });
    expect((JSON.parse(textOf(cart)) as { items: unknown[] }).items).toEqual([]);

    await disconnect();
  });

  it("reports a not-logged-in real backend without touching the network", async () => {
    const account = createAccountRuntime({ home, backend: "real" });
    const { client, disconnect } = await connect(account);

    const cart = await client.callTool({ name: "digikala_cart_view", arguments: {} });
    expect(cart.isError).toBe(true);
    expect(textOf(cart)).toMatch(/digikala_login/);

    const status = await client.callTool({ name: "digikala_login_status", arguments: {} });
    const body = JSON.parse(textOf(status)) as {
      backend: string;
      logged_in: boolean;
      notice: string;
    };
    expect(body.backend).toBe("real");
    expect(body.logged_in).toBe(false);
    expect(body.notice).toMatch(/digikala_login/);

    await disconnect();
  });

  it("exposes only read tools when DIGIKALA_ACCOUNT=off", async () => {
    const server = createServerFromEnv({ DIGIKALA_ACCOUNT: "off" });
    const client = new Client({ name: "diyar-test", version: "0.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const tools = await client.listTools();
    expect(tools.tools).toHaveLength(4);
    expect(tools.tools.map((tool) => tool.name)).not.toContain("digikala_login");

    await client.close();
    await server.close();
  });
});
