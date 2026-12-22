import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export type Toolset = "core" | "all";

export type ToolRegistrar = Pick<McpServer, "registerTool">;

/**
 * Tools kept when OPENPROJECT_TOOLSET=core is selected for budget-constrained
 * environments. Additional read coverage remains available through
 * get_openproject_api.
 */
export const CORE_TOOLS: readonly string[] = [
  "get_current_user",
  "list_projects",
  "get_project",
  "search_work_packages",
  "get_work_package",
  "count_work_packages",
  "list_work_package_activities",
  "create_work_package",
  "update_work_package",
  "add_work_package_comment",
  "delete_work_package",
  "list_work_package_attachments",
  "get_work_package_attachment",
  "upload_work_package_attachment",
  "list_work_package_relations",
  "create_work_package_relation",
  "list_available_assignees",
  "list_work_package_types",
  "list_work_package_statuses",
  "get_openproject_api",
];

export const CORE_TOOL_NAMES: ReadonlySet<string> = new Set(CORE_TOOLS);

export function parseToolset(env: NodeJS.ProcessEnv = process.env): Toolset {
  const value = env.OPENPROJECT_TOOLSET?.trim().toLowerCase();
  if (!value) return "all";
  if (value === "core" || value === "all") return value;
  throw new Error(
    `OPENPROJECT_TOOLSET must be "core" or "all" (received: ${value}).`,
  );
}

/**
 * Returns a registrar that only registers tools included in the selected
 * toolset before the server connects. When toolset is "all", returns the
 * McpServer directly with no wrapping.
 */
export function createToolRegistrar(
  server: McpServer,
  toolset: Toolset,
): ToolRegistrar {
  if (toolset === "all") {
    return server;
  }

  return {
    registerTool: ((name: string, ...args: unknown[]) => {
      if (!CORE_TOOL_NAMES.has(name)) {
        return undefined;
      }
      return (server.registerTool as (...params: unknown[]) => unknown)(
        name,
        ...args,
      );
    }) as ToolRegistrar["registerTool"],
  };
}
