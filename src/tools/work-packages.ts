import { z } from "zod";
import {
  buildCollectionPath,
  buildWorkPackageSearchPath,
  buildWorkPackageUpdatePayload,
  compactWorkPackage,
  elements,
  type HalLink,
  type OpenProjectApi,
  type OpenProjectFilter,
  workPackageWebUrl,
} from "../openproject-api.js";
import type { ToolRegistrar } from "../toolset.js";
import {
  collection,
  CREATE_ANNOTATIONS,
  createPaginationSchema,
  DESTRUCTIVE_ANNOTATIONS,
  filterSchema,
  link,
  READ_ONLY_ANNOTATIONS,
  result,
  sortSchema,
  UPDATE_ANNOTATIONS,
} from "./shared.js";

async function resolveProjectType(
  api: OpenProjectApi,
  projectId: number,
  requestedTypeId?: number,
): Promise<number> {
  if (requestedTypeId) return requestedTypeId;
  const typesCollection = await api(`/api/v3/projects/${projectId}/types`);
  const types = elements(typesCollection);
  const task = types.find(
    (type) => String(type.name ?? "").toLowerCase() === "task",
  );
  const selected = task ?? types[0];
  if (!selected?.id) {
    throw new Error(
      `No work package types are available for project ${projectId}`,
    );
  }
  return selected.id;
}

export function registerWorkPackageTools(
  server: ToolRegistrar,
  api: OpenProjectApi,
  baseUrl: string,
  defaultPageSize: number,
) {
  const paginationSchema = createPaginationSchema(defaultPageSize);

  server.registerTool(
    "search_work_packages",
    {
      description:
        "Search visible work packages with focused fields, pagination metadata, and optional native filters and sorting. Use this for discovery or lists; use get_work_package for the complete resource once an ID is known and count_work_packages for totals only.",
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe("Case-insensitive subject text fragment"),
        projectId: z.number().int().positive().optional(),
        assigneeId: z.number().int().positive().optional(),
        assignedToMe: z
          .boolean()
          .default(false)
          .describe(
            "Resolve the current user and filter by that assignee; cannot be combined with assigneeId",
          ),
        dueDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe("Exact due date in YYYY-MM-DD format"),
        statusId: z.number().int().positive().optional(),
        statusCategory: z
          .enum(["open", "closed"])
          .optional()
          .describe("Broad status group; cannot be combined with statusId"),
        filters: filterSchema,
        sortBy: sortSchema,
        ...paginationSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({
      query,
      projectId,
      assigneeId,
      assignedToMe,
      dueDate,
      statusId,
      statusCategory,
      filters,
      sortBy,
      offset,
      pageSize,
    }) => {
      if (assigneeId && assignedToMe) {
        throw new Error("Use either assigneeId or assignedToMe, not both");
      }
      if (statusId && statusCategory) {
        throw new Error("Use either statusId or statusCategory, not both");
      }
      const currentUser = assignedToMe
        ? await api("/api/v3/users/me")
        : undefined;
      if (assignedToMe && !currentUser?.id) {
        throw new Error("OpenProject did not return the current user ID");
      }
      const path = buildWorkPackageSearchPath({
        query,
        projectId,
        assigneeId: currentUser?.id ?? assigneeId,
        dueDate,
        statusId,
        statusCategory,
        filters: filters as OpenProjectFilter[] | undefined,
        sortBy,
        offset,
        pageSize,
      });
      const response = await api(path);
      return result(
        collection(response, (workPackage) =>
          compactWorkPackage(workPackage, baseUrl),
        ),
      );
    },
  );

  server.registerTool(
    "get_work_package",
    {
      description:
        "Get the complete HAL+JSON representation of one work package by numeric ID. Use after search when full descriptions, links, custom fields, or lockVersion are required; this performs no write.",
      inputSchema: { id: z.number().int().positive() },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ id }) => result(await api(`/api/v3/work_packages/${id}`)),
  );

  server.registerTool(
    "count_work_packages",
    {
      description:
        "Return only the total number of work packages matching native filters and an optional project. Use instead of search_work_packages when no task records are needed; all filters are combined with AND.",
      inputSchema: {
        projectId: z.number().int().positive().optional(),
        filters: filterSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ projectId, filters }) => {
      const combined = [...(filters ?? [])] as OpenProjectFilter[];
      if (projectId) {
        combined.push({
          field: "project",
          operator: "=",
          values: [String(projectId)],
        });
      }
      const data = await api(
        buildCollectionPath("/api/v3/work_packages", {
          filters: combined,
          pageSize: 1,
        }),
      );
      return result({ total: data.total ?? elements(data).length });
    },
  );

  server.registerTool(
    "list_work_package_activities",
    {
      description:
        "List paginated comments and field-change history for one work package. Use for audit context or conversation history; use get_work_package for current state and add_work_package_comment to append a new note. This is read-only.",
      inputSchema: {
        workPackageId: z.number().int().positive(),
        ...paginationSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ workPackageId, offset, pageSize }) => {
      const data = await api(
        buildCollectionPath(
          `/api/v3/work_packages/${workPackageId}/activities`,
          { offset, pageSize },
        ),
      );
      return result(
        collection(data, (activity) => ({
          id: activity.id,
          version: activity.version,
          comment: activity.comment,
          details: activity.details,
          createdAt: activity.createdAt,
          updatedAt: activity.updatedAt,
          user: link(activity, "user"),
        })),
      );
    },
  );

  server.registerTool(
    "create_work_package",
    {
      description:
        "Create a work package and return the created resource plus browser URL. Use only for a new task in a resolved project; this writes immediately and may notify interested users unless notify is false. Omit typeId to select the project's Task type or first available type.",
      inputSchema: {
        projectId: z.number().int().positive(),
        subject: z.string().min(1),
        description: z.string().optional(),
        typeId: z.number().int().positive().optional(),
        assigneeId: z.number().int().positive().optional(),
        priorityId: z.number().int().positive().optional(),
        statusId: z.number().int().positive().optional(),
        responsibleId: z.number().int().positive().optional(),
        parentId: z.number().int().positive().optional(),
        versionId: z.number().int().positive().optional(),
        startDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        dueDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        estimatedTime: z.string().regex(/^P/).optional(),
        notify: z.boolean().default(true),
      },
      annotations: CREATE_ANNOTATIONS,
    },
    async ({
      projectId,
      subject,
      description,
      typeId,
      assigneeId,
      priorityId,
      statusId,
      responsibleId,
      parentId,
      versionId,
      startDate,
      dueDate,
      estimatedTime,
      notify,
    }) => {
      const resolvedTypeId = await resolveProjectType(api, projectId, typeId);
      const links: Record<string, HalLink> = {
        type: { href: `/api/v3/types/${resolvedTypeId}` },
      };
      if (assigneeId) links.assignee = { href: `/api/v3/users/${assigneeId}` };
      if (priorityId)
        links.priority = { href: `/api/v3/priorities/${priorityId}` };
      if (statusId) links.status = { href: `/api/v3/statuses/${statusId}` };
      if (responsibleId) {
        links.responsible = { href: `/api/v3/users/${responsibleId}` };
      }
      if (parentId) links.parent = { href: `/api/v3/work_packages/${parentId}` };
      if (versionId) links.version = { href: `/api/v3/versions/${versionId}` };
      const created = await api(
        `/api/v3/projects/${projectId}/work_packages${notify ? "" : "?notify=false"}`,
        {
          method: "POST",
          body: JSON.stringify({
            subject,
            ...(description
              ? { description: { format: "markdown", raw: description } }
              : {}),
            ...(startDate ? { startDate } : {}),
            ...(dueDate ? { dueDate } : {}),
            ...(estimatedTime ? { estimatedTime } : {}),
            _links: links,
          }),
        },
      );
      return result({
        ...created,
        webUrl: workPackageWebUrl(baseUrl, created.id),
      });
    },
  );

  server.registerTool(
    "update_work_package",
    {
      description:
        "Update only the supplied fields on an existing work package and return its browser URL. The tool fetches the current lockVersion first to prevent stale overwrites; null clears supported optional links. It writes immediately and may notify users unless notify is false.",
      inputSchema: {
        id: z.number().int().positive(),
        subject: z.string().min(1).optional(),
        description: z.string().optional(),
        assigneeId: z.number().int().positive().nullable().optional(),
        priorityId: z.number().int().positive().optional(),
        statusId: z.number().int().positive().optional(),
        responsibleId: z.number().int().positive().nullable().optional(),
        parentId: z.number().int().positive().nullable().optional(),
        versionId: z.number().int().positive().nullable().optional(),
        startDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
        dueDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
        percentageDone: z.number().int().min(0).max(100).optional(),
        estimatedTime: z.string().regex(/^P/).nullable().optional(),
        notify: z.boolean().default(true),
      },
      annotations: UPDATE_ANNOTATIONS,
    },
    async ({
      id,
      subject,
      description,
      assigneeId,
      priorityId,
      statusId,
      responsibleId,
      parentId,
      versionId,
      startDate,
      dueDate,
      percentageDone,
      estimatedTime,
      notify,
    }) => {
      const current = await api(`/api/v3/work_packages/${id}`);
      const body = buildWorkPackageUpdatePayload(current.lockVersion, {
        subject,
        description,
        assigneeId,
        priorityId,
        statusId,
        responsibleId,
        parentId,
        versionId,
        startDate,
        dueDate,
        percentageDone,
        estimatedTime,
      });
      const updated = await api(
        `/api/v3/work_packages/${id}${notify ? "" : "?notify=false"}`,
        {
          method: "PATCH",
          body: JSON.stringify(body),
        },
      );
      return result({
        ...updated,
        webUrl: workPackageWebUrl(baseUrl, updated.id),
      });
    },
  );

  server.registerTool(
    "add_work_package_comment",
    {
      description:
        "Append a Markdown comment to one work package and return the activity plus work-package URL. Use for progress notes or follow-ups, not field changes; this creates a permanent activity and can notify subscribed users.",
      inputSchema: {
        id: z.number().int().positive(),
        comment: z.string().min(1),
      },
      annotations: CREATE_ANNOTATIONS,
    },
    async ({ id, comment }) => {
      const activity = await api(`/api/v3/work_packages/${id}/activities`, {
        method: "POST",
        body: JSON.stringify({ comment: { format: "markdown", raw: comment } }),
      });
      return result({
        ...activity,
        workPackageUrl: workPackageWebUrl(baseUrl, id),
      });
    },
  );

  server.registerTool(
    "delete_work_package",
    {
      description:
        "Permanently delete one work package by ID. Use only for an explicit deletion request after verifying the target with get_work_package; this is destructive and cannot be undone through this server.",
      inputSchema: { id: z.number().int().positive() },
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    async ({ id }) => {
      await api(`/api/v3/work_packages/${id}`, { method: "DELETE" });
      return result({ deleted: id });
    },
  );
}
