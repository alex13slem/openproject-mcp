import { z } from "zod";
import type { OpenProjectApi } from "../openproject-api.js";
import type { ToolRegistrar } from "../toolset.js";
import {
  collection,
  CREATE_ANNOTATIONS,
  DESTRUCTIVE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
  relationTypeSchema,
  result,
  summarizeRelation,
  summarizeUser,
  UPDATE_ANNOTATIONS,
} from "./shared.js";

export function registerRelationAndWatcherTools(
  server: ToolRegistrar,
  api: OpenProjectApi,
) {
  server.registerTool(
    "list_work_package_relations",
    {
      description:
        "List all typed relations involving one work package, including direction and lag. Use to inspect dependencies or duplicates before creating or deleting a relation; this is read-only.",
      inputSchema: { workPackageId: z.number().int().positive() },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ workPackageId }) => {
      const data = await api(
        `/api/v3/work_packages/${workPackageId}/relations`,
      );
      return result(collection(data, summarizeRelation));
    },
  );

  server.registerTool(
    "get_work_package_relation",
    {
      description:
        "Get one relation by relation ID, including its from/to links, type, description, and lag. Use after listing relations when complete details for a known relation are needed.",
      inputSchema: { id: z.number().int().positive() },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ id }) =>
      result(summarizeRelation(await api(`/api/v3/relations/${id}`))),
  );

  server.registerTool(
    "create_work_package_relation",
    {
      description:
        "Create a directed typed relation from one work package to another, such as blocks, precedes, duplicates, or relates. Use after verifying both IDs and existing relations; this writes immediately and duplicate validity is enforced by OpenProject.",
      inputSchema: {
        fromId: z
          .number()
          .int()
          .positive()
          .describe("Source work-package ID; direction starts here"),
        toId: z
          .number()
          .int()
          .positive()
          .describe("Target work-package ID; direction points here"),
        type: relationTypeSchema.describe(
          "OpenProject relation type; directional pairs such as blocks/blocked have different meaning",
        ),
        description: z.string().optional(),
        lag: z
          .number()
          .int()
          .nullable()
          .optional()
          .describe("Optional lag in days for scheduling relations"),
      },
      annotations: CREATE_ANNOTATIONS,
    },
    async ({ fromId, toId, type, description, lag }) => {
      const created = await api("/api/v3/relations", {
        method: "POST",
        body: JSON.stringify({
          type,
          ...(description !== undefined ? { description } : {}),
          ...(lag !== undefined ? { lag } : {}),
          _links: {
            from: { href: `/api/v3/work_packages/${fromId}` },
            to: { href: `/api/v3/work_packages/${toId}` },
          },
        }),
      });
      return result(summarizeRelation(created));
    },
  );

  server.registerTool(
    "delete_work_package_relation",
    {
      description:
        "Permanently delete one relation without deleting either work package. Use only after list_work_package_relations confirms the relation ID; this destructive change removes the dependency or association.",
      inputSchema: { id: z.number().int().positive() },
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    async ({ id }) => {
      await api(`/api/v3/relations/${id}`, { method: "DELETE" });
      return result({ deleted: id });
    },
  );

  server.registerTool(
    "list_work_package_watchers",
    {
      description:
        "List current watchers of one work package. Use before adding or removing a watcher to verify membership and user IDs; this does not change subscriptions.",
      inputSchema: { workPackageId: z.number().int().positive() },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ workPackageId }) => {
      const data = await api(
        `/api/v3/work_packages/${workPackageId}/watchers`,
      );
      return result(collection(data, summarizeUser));
    },
  );

  server.registerTool(
    "add_work_package_watcher",
    {
      description:
        "Subscribe a user as a watcher of one work package so OpenProject can notify them about changes. Use only for an explicit subscription request; adding an existing watcher is idempotent.",
      inputSchema: {
        workPackageId: z.number().int().positive(),
        userId: z.number().int().positive(),
      },
      annotations: UPDATE_ANNOTATIONS,
    },
    async ({ workPackageId, userId }) => {
      const watcher = await api(
        `/api/v3/work_packages/${workPackageId}/watchers`,
        {
          method: "POST",
          body: JSON.stringify({ user: { href: `/api/v3/users/${userId}` } }),
        },
      );
      return result(summarizeUser(watcher));
    },
  );

  server.registerTool(
    "remove_work_package_watcher",
    {
      description:
        "Unsubscribe a user from one work package's watchers. Use only after verifying workPackageId and userId; this changes notification behavior but does not delete the user or work package.",
      inputSchema: {
        workPackageId: z.number().int().positive(),
        userId: z.number().int().positive(),
      },
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    async ({ workPackageId, userId }) => {
      await api(`/api/v3/work_packages/${workPackageId}/watchers/${userId}`, {
        method: "DELETE",
      });
      return result({ removed: userId, workPackageId });
    },
  );
}
