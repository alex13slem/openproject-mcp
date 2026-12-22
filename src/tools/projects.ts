import { z } from "zod";
import {
  buildCollectionPath,
  elements,
  type OpenProjectApi,
  type OpenProjectFilter,
} from "../openproject-api.js";
import type { ToolRegistrar } from "../toolset.js";
import {
  collection,
  CREATE_ANNOTATIONS,
  createPaginationSchema,
  DESTRUCTIVE_ANNOTATIONS,
  filterSchema,
  READ_ONLY_ANNOTATIONS,
  result,
  sortSchema,
  UPDATE_ANNOTATIONS,
} from "./shared.js";

export function registerProjectTools(
  server: ToolRegistrar,
  api: OpenProjectApi,
  defaultPageSize: number,
) {
  const paginationSchema = createPaginationSchema(defaultPageSize);

  server.registerTool(
    "list_projects",
    {
      description:
        "List visible projects with native filters, sorting, and pagination. Use this to discover project IDs or identifiers; use get_project when the target is already known and count_projects when only a total is needed.",
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe(
            "Case-insensitive name or identifier fragment; combined with filters using AND",
          ),
        filters: filterSchema,
        sortBy: sortSchema,
        ...paginationSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ query, filters, sortBy, offset, pageSize }) => {
      const combined = [...(filters ?? [])] as OpenProjectFilter[];
      if (query) {
        combined.push({
          field: "name_and_identifier",
          operator: "~",
          values: [query],
        });
      }
      const response = await api(
        buildCollectionPath("/api/v3/projects", {
          filters: combined,
          sortBy,
          offset,
          pageSize,
        }),
      );
      return result(collection(response));
    },
  );

  server.registerTool(
    "get_project",
    {
      description:
        "Get one complete project by numeric ID or identifier. Use when the target is already known and full project fields or links are needed; use list_projects for discovery. This is read-only.",
      inputSchema: {
        idOrIdentifier: z
          .string()
          .min(1)
          .describe("Numeric project ID or identifier slug"),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ idOrIdentifier }) =>
      result(await api(`/api/v3/projects/${encodeURIComponent(idOrIdentifier)}`)),
  );

  server.registerTool(
    "create_project",
    {
      description:
        "Create a project or subproject immediately. Use only after confirming a new project is wanted; parentId creates it below an existing project. Requires add-project permission and is not idempotent.",
      inputSchema: {
        name: z.string().min(1),
        identifier: z
          .string()
          .regex(/^[a-z0-9][a-z0-9_-]*$/)
          .optional(),
        description: z.string().optional(),
        public: z.boolean().optional(),
        parentId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("Existing parent project ID; omit for a top-level project"),
      },
      annotations: CREATE_ANNOTATIONS,
    },
    async ({ name, identifier, description, public: isPublic, parentId }) => {
      const created = await api("/api/v3/projects", {
        method: "POST",
        body: JSON.stringify({
          name,
          ...(identifier ? { identifier } : {}),
          ...(description
            ? { description: { format: "markdown", raw: description } }
            : {}),
          ...(isPublic !== undefined ? { public: isPublic } : {}),
          ...(parentId
            ? { _links: { parent: { href: `/api/v3/projects/${parentId}` } } }
            : {}),
        }),
      });
      return result(created);
    },
  );

  server.registerTool(
    "update_project",
    {
      description:
        "Patch only the supplied fields on an existing project. Use for renaming, description, visibility, activation, or archival changes; omitted fields are preserved. Requires project administration permission.",
      inputSchema: {
        idOrIdentifier: z.string().min(1),
        name: z.string().min(1).optional(),
        description: z.string().optional(),
        public: z.boolean().optional(),
        active: z.boolean().optional(),
      },
      annotations: UPDATE_ANNOTATIONS,
    },
    async ({ idOrIdentifier, name, description, public: isPublic, active }) => {
      const updated = await api(
        `/api/v3/projects/${encodeURIComponent(idOrIdentifier)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            ...(name !== undefined ? { name } : {}),
            ...(description !== undefined
              ? { description: { format: "markdown", raw: description } }
              : {}),
            ...(isPublic !== undefined ? { public: isPublic } : {}),
            ...(active !== undefined ? { active } : {}),
          }),
        },
      );
      return result(updated);
    },
  );

  server.registerTool(
    "delete_project",
    {
      description:
        "Permanently schedule deletion of a project by numeric ID. Use only after get_project verifies an explicit deletion target. OpenProject archives it immediately and deletes it asynchronously; this destructive action cannot be undone through this server.",
      inputSchema: { id: z.number().int().positive() },
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    async ({ id }) => {
      await api(`/api/v3/projects/${id}`, { method: "DELETE" });
      return result({ deleted: id, asynchronous: true });
    },
  );

  server.registerTool(
    "count_projects",
    {
      description:
        "Return only the total number of projects matching native OpenProject filters. Use instead of list_projects when no project records are needed; this is read-only and minimizes response size.",
      inputSchema: { filters: filterSchema },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ filters }) => {
      const data = await api(
        buildCollectionPath("/api/v3/projects", {
          filters: filters as OpenProjectFilter[] | undefined,
          pageSize: 1,
        }),
      );
      return result({ total: data.total ?? elements(data).length });
    },
  );
}
