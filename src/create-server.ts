import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import packageJson from "../package.json" with { type: "json" };
import type { OpenProjectApi } from "./openproject-api.js";
import { registerAttachmentTools } from "./tools/attachments.js";
import { registerProjectTools } from "./tools/projects.js";
import { registerRelationAndWatcherTools } from "./tools/relations-watchers.js";
import { registerWorkPackageTools } from "./tools/work-packages.js";
import { registerWorkspaceTools } from "./tools/workspace.js";
import { createToolRegistrar, type Toolset } from "./toolset.js";

export const SERVER_INSTRUCTIONS = [
  "Use these tools to manage projects, work packages, attachments, relations, boards, users, watchers, and notifications in the connected OpenProject instance.",
  "Safety: Treat creates, updates, assignments, relations, watchers, comments, uploads, and notification changes as external writes and run them only when explicitly requested with an unambiguous target. Treat deletions and watcher removal as destructive.",
  "Workflow: Resolve project, type, status, priority, version, and assignee IDs with read tools before writing. Prefer count_projects/count_work_packages for totals and follow hasMore pagination metadata for collections. Use get_openproject_api only as a GET-only escape hatch when no focused tool covers the /api/v3 endpoint.",
  "After a write, report the affected resource ID and returned OpenProject URL when available. Only upload local files explicitly identified by the user and never expose API tokens or environment files.",
].join("\n\n");

export type CreateOpenProjectServerOptions = {
  api: OpenProjectApi;
  baseUrl: string;
  defaultPageSize?: number;
  toolset?: Toolset;
};

export function createOpenProjectServer({
  api,
  baseUrl,
  defaultPageSize = 25,
  toolset = "all",
}: CreateOpenProjectServerOptions): McpServer {
  const server = new McpServer(
    { name: "openproject", version: packageJson.version },
    { instructions: SERVER_INSTRUCTIONS },
  );
  const registrar = createToolRegistrar(server, toolset);

  registerProjectTools(registrar, api, defaultPageSize);
  registerWorkPackageTools(registrar, api, baseUrl, defaultPageSize);
  registerAttachmentTools(registrar, api);
  registerRelationAndWatcherTools(registrar, api);
  registerWorkspaceTools(registrar, api, baseUrl, defaultPageSize);

  return server;
}
