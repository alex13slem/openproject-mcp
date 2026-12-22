import { describe, expect, test } from "bun:test";
import {
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ToolListChangedNotificationSchema } from "@modelcontextprotocol/sdk/types.js";
import packageJson from "../package.json" with { type: "json" };
import { createOpenProjectServer } from "../src/create-server.js";
import type { OpenProjectApi } from "../src/openproject-api.js";
import { assertAllowedUploadPath } from "../src/tools/shared.js";
import { CORE_TOOLS, type Toolset } from "../src/toolset.js";

const READ_ONLY_TOOLS = [
  "list_projects",
  "get_project",
  "count_projects",
  "search_work_packages",
  "get_work_package",
  "count_work_packages",
  "list_work_package_activities",
  "list_work_package_attachments",
  "get_work_package_attachment",
  "list_work_package_relations",
  "get_work_package_relation",
  "get_current_user",
  "list_users",
  "get_user",
  "list_available_assignees",
  "list_work_package_types",
  "list_work_package_statuses",
  "list_work_package_priorities",
  "list_project_versions",
  "list_work_package_watchers",
  "list_notifications",
  "get_notification",
  "list_boards",
  "get_board",
  "list_board_lanes",
  "get_openproject_api",
];

const DESTRUCTIVE_TOOLS = [
  "delete_project",
  "delete_work_package",
  "delete_work_package_relation",
  "delete_work_package_attachment",
  "remove_work_package_watcher",
];

async function connectTestClient({
  api,
  defaultPageSize = 25,
  toolset = "all",
}: {
  api?: OpenProjectApi;
  defaultPageSize?: number;
  toolset?: Toolset;
} = {}) {
  const mcpServer = createOpenProjectServer({
    api: api ?? ((async () => ({})) as unknown as OpenProjectApi),
    baseUrl: "https://tasks.example.com",
    defaultPageSize,
    toolset,
  });
  const client = new Client({ name: "test-client", version: "1.0.0" });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();

  let listChangedCount = 0;
  client.setNotificationHandler(ToolListChangedNotificationSchema, async () => {
    listChangedCount += 1;
  });

  await Promise.all([
    mcpServer.connect(serverTransport),
    client.connect(clientTransport),
  ]);

  return {
    client,
    server: mcpServer,
    getListChangedCount: () => listChangedCount,
    close: async () => {
      await client.close();
      await mcpServer.close();
    },
  };
}

function getTextPayload(result: Record<string, unknown>): string {
  const items = Array.isArray(result.content) ? result.content : [];
  const first = items[0] as { type?: string; text?: string } | undefined;
  return first?.type === "text" && typeof first.text === "string"
    ? first.text
    : "";
}

describe("OpenProject MCP server", () => {
  test("advertises server metadata, instructions, all 41 tools, and annotations", async () => {
    const ctx = await connectTestClient();
    try {
      expect(ctx.client.getServerVersion()).toEqual({
        name: "openproject",
        version: packageJson.version,
      });
      expect(ctx.client.getInstructions()).toContain("OpenProject");
      expect(ctx.getListChangedCount()).toBe(0);

      const { tools } = await ctx.client.listTools();
      expect(tools).toHaveLength(41);

      const byName = new Map(tools.map((tool) => [tool.name, tool]));
      for (const tool of tools) {
        expect(tool.annotations?.openWorldHint).toBe(true);
      }
      for (const name of READ_ONLY_TOOLS) {
        expect(byName.get(name)?.annotations?.readOnlyHint).toBe(true);
      }
      for (const name of DESTRUCTIVE_TOOLS) {
        expect(byName.get(name)?.annotations?.destructiveHint).toBe(true);
      }
    } finally {
      await ctx.close();
    }
  });

  test("preserves standard JSON Schema constraints and custom defaultPageSize", async () => {
    const ctx = await connectTestClient({ defaultPageSize: 40 });
    try {
      const { tools } = await ctx.client.listTools();
      const byName = new Map(tools.map((tool) => [tool.name, tool]));

      const relationProps = byName.get("create_work_package_relation")
        ?.inputSchema.properties as Record<string, Record<string, unknown>>;
      expect(relationProps.type?.enum).toContain("blocks");
      expect(relationProps.type?.enum).toContain("precedes");

      const searchProps = byName.get("search_work_packages")?.inputSchema
        .properties as Record<string, Record<string, unknown>>;
      expect(searchProps.dueDate?.pattern).toBe("^\\d{4}-\\d{2}-\\d{2}$");
      expect(searchProps.statusCategory?.enum).toEqual(["open", "closed"]);
      expect(searchProps.pageSize?.minimum).toBe(1);
      expect(searchProps.pageSize?.maximum).toBe(100);
      expect(searchProps.pageSize?.default).toBe(40);

      const usersProps = byName.get("list_users")?.inputSchema
        .properties as Record<string, Record<string, unknown>>;
      expect(usersProps.pageSize?.default).toBe(40);

      const updateProps = byName.get("update_work_package")?.inputSchema
        .properties as Record<string, Record<string, unknown>>;
      const assigneeSchema = updateProps.assigneeId;
      const allowsNull =
        Array.isArray(assigneeSchema?.anyOf) &&
        assigneeSchema.anyOf.some(
          (variant) =>
            variant !== null &&
            typeof variant === "object" &&
            (variant as Record<string, unknown>).type === "null",
        );
      expect(allowsNull || (Array.isArray(assigneeSchema?.type) && assigneeSchema.type.includes("null"))).toBe(true);
    } finally {
      await ctx.close();
    }
  });

  test("core toolset exposes exact CORE_TOOLS without emitting list_changed", async () => {
    const ctx = await connectTestClient({ toolset: "core" });
    try {
      const { tools } = await ctx.client.listTools();
      const names = tools.map((tool) => tool.name).sort();
      expect(names).toEqual([...CORE_TOOLS].sort());
      expect(ctx.getListChangedCount()).toBe(0);
    } finally {
      await ctx.close();
    }
  });

  test("search_work_packages returns collection pagination metadata", async () => {
    const api = (async () => ({
      total: 3,
      count: 1,
      offset: 1,
      pageSize: 1,
      _embedded: {
        elements: [{ id: 10, subject: "Check pagination" }],
      },
    })) as unknown as OpenProjectApi;
    const ctx = await connectTestClient({ api });
    try {
      const response = await ctx.client.callTool({
        name: "search_work_packages",
        arguments: { pageSize: 1 },
      });
      expect(response.isError).toBeFalsy();
      const parsed = JSON.parse(getTextPayload(response));
      expect(parsed).toEqual({
        total: 3,
        count: 1,
        offset: 1,
        pageSize: 1,
        hasMore: true,
        elements: [
          {
            id: 10,
            subject: "Check pagination",
            url: "https://tasks.example.com/work_packages/10",
            project: null,
            type: null,
            status: null,
            priority: null,
            assignee: null,
            self: null,
          },
        ],
      });
    } finally {
      await ctx.close();
    }
  });

  test("creates relations with both work-package links", async () => {
    let path = "";
    let init: RequestInit | undefined;
    const api = (async (requestedPath: string, requestedInit?: RequestInit) => {
      path = requestedPath;
      init = requestedInit;
      return { id: 9, type: "blocks" };
    }) as OpenProjectApi;
    const ctx = await connectTestClient({ api });
    try {
      await ctx.client.callTool({
        name: "create_work_package_relation",
        arguments: {
          fromId: 2,
          toId: 3,
          type: "blocks",
        },
      });
      expect(path).toBe("/api/v3/relations");
      expect(init?.method).toBe("POST");
      expect(JSON.parse(String(init?.body))).toEqual({
        type: "blocks",
        _links: {
          from: { href: "/api/v3/work_packages/2" },
          to: { href: "/api/v3/work_packages/3" },
        },
      });
    } finally {
      await ctx.close();
    }
  });

  test("adds a watcher using the OpenProject link payload", async () => {
    let body: unknown;
    const api = (async (_path: string, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return { id: 7, name: "Alex" };
    }) as OpenProjectApi;
    const ctx = await connectTestClient({ api });
    try {
      await ctx.client.callTool({
        name: "add_work_package_watcher",
        arguments: {
          workPackageId: 4,
          userId: 7,
        },
      });
      expect(body).toEqual({ user: { href: "/api/v3/users/7" } });
    } finally {
      await ctx.close();
    }
  });

  test("rejects passthrough requests outside API v3 as an MCP tool error", async () => {
    const ctx = await connectTestClient();
    try {
      const response = await ctx.client.callTool({
        name: "get_openproject_api",
        arguments: {
          path: "//evil.example/api/v3/users",
        },
      });
      expect(response.isError).toBe(true);
      expect(getTextPayload(response)).toMatch(/relative|under \/api\/v3/);
    } finally {
      await ctx.close();
    }
  });

  test("allows uploads only from configured roots and resolves symlinks/junctions", () => {
    const allowed = mkdtempSync(join(tmpdir(), "openproject-allowed-"));
    const outside = mkdtempSync(join(tmpdir(), "openproject-outside-"));
    const allowedFile = join(allowed, "notes.md");
    const outsideFile = join(outside, "secret.txt");
    const linkedDir = join(allowed, "linked-outside");
    const linkedOutsideFile = join(linkedDir, "secret.txt");
    writeFileSync(allowedFile, "notes");
    writeFileSync(outsideFile, "secret");
    symlinkSync(
      outside,
      linkedDir,
      process.platform === "win32" ? "junction" : "dir",
    );

    try {
      expect(assertAllowedUploadPath(allowedFile, allowed)).toBe(
        realpathSync(allowedFile),
      );
      expect(() => assertAllowedUploadPath(outsideFile, allowed)).toThrow(
        /outside OPENPROJECT_ALLOWED_UPLOAD_DIRS/,
      );
      expect(() => assertAllowedUploadPath(linkedOutsideFile, allowed)).toThrow(
        /outside OPENPROJECT_ALLOWED_UPLOAD_DIRS/,
      );
    } finally {
      rmSync(allowed, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    }
  });
});
