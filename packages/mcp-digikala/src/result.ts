import { DigikalaError } from "./client.js";
import { redactErrorMessage } from "./account/session.js";
import { AccountError } from "./account/types.js";

export interface ToolTextResult {
  [key: string]: unknown;
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

export function ok(value: unknown): ToolTextResult {
  return {
    content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
  };
}

export function fail(error: unknown): ToolTextResult {
  const message =
    error instanceof AccountError || error instanceof DigikalaError
      ? error.message
      : "Unexpected error while calling Digikala. Try again; if it persists, the service may have changed.";
  return {
    content: [{ type: "text", text: `Error: ${redactErrorMessage(message)}` }],
    isError: true,
  };
}

export async function run(action: () => Promise<unknown>): Promise<ToolTextResult> {
  try {
    return ok(await action());
  } catch (error) {
    return fail(error);
  }
}
