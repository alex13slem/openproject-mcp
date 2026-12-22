import { z } from "zod";
import {
  assertApiV3Path,
  buildCollectionPath,
  collectionResult,
  compactWorkPackage,
  elements,
  type HalResource,
  type OpenProjectApi,
  type OpenProjectFilter,
} from "../openproject-api.js";
import type { ToolRegistrar } from "../toolset.js";
import {
  collection,
  createPaginationSchema,
  filterSchema,
  link,
  READ_ONLY_ANNOTATIONS,
  result,
  sortSchema,
  summarizeNotification,
  summarizeReference,
  summarizeUser,
  UPDATE_ANNOTATIONS,
} from "./shared.js";

export function registerWorkspaceTools(
  server: ToolRegistrar,
  api: OpenProjectApi,
  baseUrl: string,
  defaultPageSize: number,
) {
  const paginationSchema = createPaginationSchema(defaultPageSize);

  server.registerTool(
    "get_current_user",
    {
      description:
        "Return the current OpenProject user authenticated by the API token. Use to identify 'me' or verify credentials; unlike list_users, this does not require global user-management permission.",
      inputSchema: {},
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () => result(summarizeUser(await api("/api/v3/users/me"))),
  );

  server.registerTool(
    "list_users",
    {
      description:
        "List or search the global OpenProject user directory with native filters and pagination. Use for administrator-level discovery; for ordinary task assignment prefer list_available_assignees because OpenProject may restrict this endpoint to user managers. This is read-only.",
      inputSchema: {
        query: z.string().optional(),
        filters: filterSchema,
        sortBy: sortSchema,
        ...paginationSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ query, filters, sortBy, offset, pageSize }) => {
      const combined = [...(filters ?? [])] as OpenProjectFilter[];
      if (query) {
        combined.push({ field: "name", operator: "~", values: [query] });
      }
      const data = await api(
        buildCollectionPath("/api/v3/users", {
          filters: combined,
          sortBy,
          offset,
          pageSize,
        }),
      );
      return result(collection(data, summarizeUser));
    },
  );

  server.registerTool(
    "get_user",
    {
      description:
        "Get one OpenProject user by numeric ID. Use when the ID is already known; use list_available_assignees for assignment choices and list_users for administrator-level discovery.",
      inputSchema: { id: z.number().int().positive() },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ id }) => result(summarizeUser(await api(`/api/v3/users/${id}`))),
  );

  server.registerTool(
    "list_available_assignees",
    {
      description:
        "List users permitted as assignees for exactly one project or work package. Use this before assignment when the global user list is unavailable; provide projectId or workPackageId, never both. This is read-only.",
      inputSchema: {
        projectId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe(
            "Project to find valid assignees for; mutually exclusive with workPackageId",
          ),
        workPackageId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe(
            "Work package to find valid assignees for; mutually exclusive with projectId",
          ),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ projectId, workPackageId }) => {
      if ((projectId ? 1 : 0) + (workPackageId ? 1 : 0) !== 1) {
        throw new Error("Provide exactly one of projectId or workPackageId");
      }
      const path = projectId
        ? `/api/v3/projects/${projectId}/available_assignees`
        : `/api/v3/work_packages/${workPackageId}/available_assignees`;
      return result(collection(await api(path), summarizeUser));
    },
  );

  for (const definition of [
    ["list_work_package_types", "/api/v3/types", "work package types"],
    [
      "list_work_package_statuses",
      "/api/v3/statuses",
      "work package statuses",
    ],
    [
      "list_work_package_priorities",
      "/api/v3/priorities",
      "work package priorities",
    ],
  ] as const) {
    const [name, path, label] = definition;
    server.registerTool(
      name,
      {
        description: `List configured OpenProject ${label} and their IDs. Use this read-only discovery tool before creating, filtering, or updating work packages that reference ${label}.`,
        inputSchema: {},
        annotations: READ_ONLY_ANNOTATIONS,
      },
      async () => result(collection(await api(path), summarizeReference)),
    );
  }

  server.registerTool(
    "list_project_versions",
    {
      description:
        "List version or milestone IDs globally or for one project. Use before assigning a work package to a version; projectId returns only versions available in that project. This is read-only.",
      inputSchema: {
        projectId: z.number().int().positive().optional(),
        ...paginationSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ projectId, offset, pageSize }) => {
      const path = projectId
        ? `/api/v3/projects/${projectId}/versions`
        : "/api/v3/versions";
      const data = await api(buildCollectionPath(path, { offset, pageSize }));
      return result(collection(data, summarizeReference));
    },
  );

  server.registerTool(
    "list_notifications",
    {
      description:
        "List paginated in-app notifications for the authenticated user, optionally unread only. Use for inbox triage; this leaves read state unchanged. Use get_notification for one item's details and mark tools only after review.",
      inputSchema: {
        unreadOnly: z.boolean().default(false),
        ...paginationSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ unreadOnly, offset, pageSize }) => {
      const data = await api(
        buildCollectionPath("/api/v3/notifications", {
          filters: unreadOnly
            ? [{ field: "readIAN", operator: "=", values: ["f"] }]
            : undefined,
          sortBy: [["id", "desc"]],
          offset,
          pageSize,
        }),
      );
      return result(collection(data, summarizeNotification));
    },
  );

  server.registerTool(
    "get_notification",
    {
      description:
        "Get one in-app notification by ID with actor, project, activity, and related-resource links. Use after list_notifications when full context for a known notification is required; it remains unread.",
      inputSchema: { id: z.number().int().positive() },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ id }) =>
      result(summarizeNotification(await api(`/api/v3/notifications/${id}`))),
  );

  server.registerTool(
    "mark_notification_read",
    {
      description:
        "Mark one in-app notification as read for the authenticated user. Use after the notification has been reviewed; this changes inbox state but not the related project resource.",
      inputSchema: { id: z.number().int().positive() },
      annotations: UPDATE_ANNOTATIONS,
    },
    async ({ id }) => {
      await api(`/api/v3/notifications/${id}/read_ian`, { method: "POST" });
      return result({ id, read: true });
    },
  );

  server.registerTool(
    "mark_all_notifications_read",
    {
      description:
        "Mark every visible in-app notification as read for the authenticated user. Use only for an explicit clear-inbox request; this bulk state change is idempotent and does not modify related work packages.",
      inputSchema: {},
      annotations: UPDATE_ANNOTATIONS,
    },
    async () => {
      await api("/api/v3/notifications/read_ian", { method: "POST" });
      return result({ allRead: true });
    },
  );

  server.registerTool(
    "list_boards",
    {
      description:
        "List paginated Kanban-style boards scoped to one project ID or identifier. Use to discover board grid IDs; use get_board for configuration or list_board_lanes for cards. This read-only call may return no boards when the module is disabled.",
      inputSchema: {
        projectIdOrIdentifier: z
          .string()
          .min(1)
          .describe("Numeric project ID or identifier used in the board scope"),
        ...paginationSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ projectIdOrIdentifier, offset, pageSize }) => {
      const scope = `/projects/${projectIdOrIdentifier}/boards`;
      const data = await api(
        buildCollectionPath("/api/v3/grids", {
          filters: [{ field: "scope", operator: "=", values: [scope] }],
          offset,
          pageSize,
        }),
      );
      return result(
        collection(data, (board) => ({
          id: board.id,
          name: board.name,
          rowCount: board.rowCount,
          columnCount: board.columnCount,
          widgets: board.widgets,
          scope: link(board, "scope"),
        })),
      );
    },
  );

  server.registerTool(
    "get_board",
    {
      description:
        "Get one OpenProject board by grid ID, including its widget and column configuration. Use when the board ID is already known; use list_boards for project discovery or list_board_lanes for cards.",
      inputSchema: { id: z.number().int().positive() },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ id }) => result(await api(`/api/v3/grids/${id}`)),
  );

  server.registerTool(
    "list_board_lanes",
    {
      description:
        "Resolve one board's work-package query widgets into lanes with card summaries and pagination metadata. Use after list_boards identifies a board; pageSize limits cards per lane. This is read-only and does not move cards.",
      inputSchema: {
        boardId: z
          .number()
          .int()
          .positive()
          .describe("Board grid ID returned by list_boards"),
        pageSize: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(20)
          .describe("Maximum cards requested for each lane"),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ boardId, pageSize }) => {
      const board = await api(`/api/v3/grids/${boardId}`);
      const widgets = Array.isArray(board.widgets) ? board.widgets : [];
      const queryIds = widgets
        .map((widget) => {
          if (!widget || typeof widget !== "object") return undefined;
          const options = (widget as Record<string, unknown>).options;
          if (!options || typeof options !== "object") return undefined;
          const queryId = (options as Record<string, unknown>).queryId;
          return typeof queryId === "number" ? queryId : undefined;
        })
        .filter((id): id is number => id !== undefined);
      const queries = await Promise.all(
        queryIds.map((id) =>
          api(buildCollectionPath(`/api/v3/queries/${id}`, { pageSize })),
        ),
      );
      return result({
        boardId,
        name: board.name,
        lanes: queries.map((query, index) => {
          const embedded = query._embedded as
            | { results?: HalResource }
            | undefined;
          const results = embedded?.results ?? {};
          return {
            queryId: queryIds[index],
            name: query.name,
            ...collectionResult(results),
            cards: elements(results).map((workPackage) =>
              compactWorkPackage(workPackage, baseUrl),
            ),
          };
        }),
      });
    },
  );

  server.registerTool(
    "get_openproject_api",
    {
      description:
        "Read an OpenProject API v3 endpoint not covered by a focused tool. Use only as a read-only escape hatch after checking the typed tools. The path must be relative under /api/v3; absolute URLs, other origins, writes, and filesystem access are rejected.",
      inputSchema: {
        path: z.string().min(1).describe("For example: /api/v3/queries/42"),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ path }) => result(await api(assertApiV3Path(path))),
  );
}
