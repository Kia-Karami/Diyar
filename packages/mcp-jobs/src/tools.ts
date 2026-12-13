import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getJob, listCategories, searchJobs, type JobSource } from "./client.js";

type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
};

const sourceSchema = z
  .enum(["jobvision", "jobinja"])
  .describe("Job board to use: jobvision or jobinja.");

function jsonResult(data: unknown): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function errorResult(error: unknown): ToolResult {
  const message = error instanceof Error ? error.message : String(error);
  return {
    content: [{ type: "text", text: `Error: ${message}` }],
    isError: true,
  };
}

export async function handleJobsSearch(input: {
  source: JobSource;
  query: string;
  city?: string;
  page?: number;
}): Promise<ToolResult> {
  try {
    const result = await searchJobs(input.source, {
      query: input.query,
      city: input.city,
      page: input.page,
    });
    return jsonResult(result);
  } catch (error: unknown) {
    return errorResult(error);
  }
}

export async function handleJobsGetJob(input: {
  source: JobSource;
  id_or_url: string;
}): Promise<ToolResult> {
  try {
    const result = await getJob(input.source, input.id_or_url);
    return jsonResult(result);
  } catch (error: unknown) {
    return errorResult(error);
  }
}

export async function handleJobsListCategories(input: { source: JobSource }): Promise<ToolResult> {
  try {
    const result = await listCategories(input.source);
    return jsonResult(result);
  } catch (error: unknown) {
    return errorResult(error);
  }
}

export function registerTools(server: McpServer): void {
  server.registerTool(
    "jobs_search",
    {
      title: "Search jobs",
      description:
        "Search public job postings on Jobvision or Jobinja. Read-only; no login. " +
        "Jobvision returns 10 jobs per page; Jobinja returns 20. " +
        "Location is a city or province name; Jobvision also accepts English city slugs. " +
        'Persian example: {"source":"jobinja","query":"برنامه‌نویس","city":"تهران","page":1}.',
      inputSchema: {
        source: sourceSchema,
        query: z
          .string()
          .trim()
          .min(1)
          .max(200)
          .describe('Search keywords, for example "backend developer" or "برنامه‌نویس".'),
        city: z
          .string()
          .trim()
          .max(100)
          .optional()
          .describe(
            'Optional location filter. Jobvision accepts a Persian city name or English slug (for example "تهران" or "tehran"). Jobinja accepts a Persian city or province name (for example "مشهد" or "تهران").',
          ),
        page: z.number().int().min(1).max(50).default(1).describe("Page number, starting at 1."),
      },
    },
    async ({ source, query, city, page }) => handleJobsSearch({ source, query, city, page }),
  );

  server.registerTool(
    "jobs_get_job",
    {
      title: "Get job details",
      description:
        "Fetch one public job posting from Jobvision or Jobinja by id or URL. Read-only; no login. " +
        "For Jobinja, prefer the full job URL; a short id is looked up in public search and may not resolve. " +
        'Persian example: {"source":"jobinja","id_or_url":"https://jobinja.ir/companies/example/jobs/tyTA/استخدام"}.',
      inputSchema: {
        source: sourceSchema,
        id_or_url: z
          .string()
          .trim()
          .min(1)
          .max(2000)
          .describe(
            'Jobvision numeric id or URL (for example "1641065" or https://jobvision.ir/jobs/1641065), or a full Jobinja job URL. A Jobinja short id such as "tyTA" is supported only when public search can resolve it.',
          ),
      },
    },
    async ({ source, id_or_url }) => handleJobsGetJob({ source, id_or_url }),
  );

  server.registerTool(
    "jobs_list_categories",
    {
      title: "List job categories",
      description:
        "List the job categories published by Jobvision or Jobinja. Read-only; no login. " +
        'Persian example: {"source":"jobinja"}.',
      inputSchema: {
        source: sourceSchema,
      },
    },
    async ({ source }) => handleJobsListCategories({ source }),
  );
}
