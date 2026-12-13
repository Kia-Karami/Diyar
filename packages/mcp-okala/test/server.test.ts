import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OkalaService } from "../src/actions.js";
import { MockOkalaAdapter } from "../src/adapters/mock.js";
import { createServer } from "../src/index.js";

function textOf(result: Awaited<ReturnType<Client["callTool"]>>): string {
  const content = result.content as Array<{ type: string; text: string }>;
  const first = content[0];
  if (first === undefined) {
    throw new Error("tool returned no content");
  }
  return first.text;
}

function parse(result: Awaited<ReturnType<Client["callTool"]>>): Record<string, unknown> {
  return JSON.parse(textOf(result)) as Record<string, unknown>;
}

let client: Client;
let disconnect: () => Promise<void>;

async function connect(service: OkalaService): Promise<void> {
  const server = createServer({ service });
  client = new Client({ name: "diyar-okala-test", version: "0.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  disconnect = async () => {
    await client.close();
    await server.close();
  };
}

beforeEach(async () => {
  await connect(new OkalaService(new MockOkalaAdapter()));
});

afterEach(async () => {
  await disconnect();
});

describe("diyar-okala MCP server", () => {
  it("registers the eight namespaced tools", async () => {
    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
      "okala_cart_add",
      "okala_cart_view",
      "okala_get_product",
      "okala_login",
      "okala_login_status",
      "okala_logout",
      "okala_place_order",
      "okala_search_products",
    ]);
  });

  it("runs the whole mock flow through tool envelopes", async () => {
    const login = parse(await client.callTool({ name: "okala_login", arguments: {} }));
    expect(login.logged_in).toBe(true);
    expect(login.backend).toBe("mock");
    expect(login.simulated).toBe(true);

    const search = parse(
      await client.callTool({
        name: "okala_search_products",
        arguments: { query: "شیر" },
      }),
    );
    const products = search.products as Array<{ id: number }>;
    expect(products[0]?.id).toBe(1001);

    const product = parse(
      await client.callTool({
        name: "okala_get_product",
        arguments: { product_id: 1001 },
      }),
    );
    expect(product.price_toman).toBe(42_000);

    const added = parse(
      await client.callTool({
        name: "okala_cart_add",
        arguments: { product_id: 1001, quantity: 2, confirm: true },
      }),
    );
    const addedCart = added.cart as { total_toman: number; items: unknown[] };
    expect(addedCart.items).toHaveLength(1);
    expect(addedCart.total_toman).toBe(103_000);

    const view = parse(await client.callTool({ name: "okala_cart_view", arguments: {} }));
    const quoteToken = view.quote_token as string;
    const total = view.total_toman as number;
    expect(quoteToken).toMatch(/^oq_/);
    expect(total).toBe(103_000);

    const placed = parse(
      await client.callTool({
        name: "okala_place_order",
        arguments: { quote_token: quoteToken, confirmed_total_toman: total, confirm: true },
      }),
    );
    expect(placed.simulated).toBe(true);
    const order = placed.order as { order_id: string; status: string };
    expect(order.order_id).toMatch(/^OKM-/);
    expect(order.status).toContain("simulated");

    const logout = parse(await client.callTool({ name: "okala_logout", arguments: {} }));
    expect(logout.logged_out).toBe(true);
  });

  it("requires confirmation for cart add and order", async () => {
    await client.callTool({ name: "okala_login", arguments: {} });

    const add = await client.callTool({
      name: "okala_cart_add",
      arguments: { product_id: 1001, quantity: 1, confirm: false },
    });
    expect(add.isError).toBe(true);

    const view = parse(await client.callTool({ name: "okala_cart_view", arguments: {} }));
    expect(view.items).toEqual([]);

    const order = await client.callTool({
      name: "okala_place_order",
      arguments: { quote_token: "oq_x", confirmed_total_toman: 1, confirm: false },
    });
    expect(order.isError).toBe(true);
  });

  it("reports a missing sign-in with an actionable error", async () => {
    const result = await client.callTool({ name: "okala_cart_view", arguments: {} });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/^Error: /);
    expect(textOf(result)).toMatch(/okala_login/i);
  });

  it("reports an unknown product with the next step", async () => {
    const result = await client.callTool({
      name: "okala_get_product",
      arguments: { product_id: 999_999 },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/okala_search_products/);
  });

  it("rejects a reused quote token", async () => {
    await client.callTool({ name: "okala_login", arguments: {} });
    await client.callTool({
      name: "okala_cart_add",
      arguments: { product_id: 1001, quantity: 1, confirm: true },
    });
    const view = parse(await client.callTool({ name: "okala_cart_view", arguments: {} }));
    const args = {
      quote_token: view.quote_token as string,
      confirmed_total_toman: view.total_toman as number,
      confirm: true as const,
    };

    const first = await client.callTool({ name: "okala_place_order", arguments: args });
    expect(first.isError).toBeFalsy();

    const second = await client.callTool({ name: "okala_place_order", arguments: args });
    expect(second.isError).toBe(true);
    expect(textOf(second)).toMatch(/unknown, expired or already used/i);
  });
});
