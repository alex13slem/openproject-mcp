import { realpathSync } from "node:fs";
import { delimiter, extname, isAbsolute, relative } from "node:path";
import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  collectionResult,
  compact,
  elements,
  type HalLink,
  type HalResource,
} from "../openproject-api.js";

export const READ_ONLY_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

export const CREATE_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
};

export const UPDATE_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

export const DESTRUCTIVE_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: true,
};

export const filterSchema = z
  .array(
    z.object({
      field: z.string().min(1).describe("Native OpenProject filter field name"),
      operator: z
        .string()
        .min(1)
        .describe("Native operator such as =, !, ~, o, c, *, or !*"),
      values: z
        .array(z.string())
        .nullable()
        .describe("String values, or null for operators that take no values"),
    }),
  )
  .optional();

export const sortSchema = z
  .array(z.tuple([z.string().min(1), z.enum(["asc", "desc"])]))
  .optional();

export function createPaginationSchema(defaultPageSize: number) {
  return {
    offset: z
      .number()
      .int()
      .positive()
      .default(1)
      .describe("One-based page number"),
    pageSize: z
      .number()
      .int()
      .min(1)
      .max(100)
      .default(defaultPageSize)
      .describe("Items per page, from 1 to 100"),
  };
}

export const relationTypeSchema = z.enum([
  "relates",
  "duplicates",
  "duplicated",
  "blocks",
  "blocked",
  "precedes",
  "follows",
  "includes",
  "partof",
  "requires",
  "required",
]);

export function result(value: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
  };
}

export function collection(
  resource: HalResource,
  transform: (value: HalResource) => unknown = compact,
) {
  return {
    ...collectionResult(resource),
    elements: elements(resource).map(transform),
  };
}

export function link(resource: HalResource, key: string): HalLink | null {
  const value = resource._links?.[key];
  return value && !Array.isArray(value) ? value : null;
}

export function summarizeUser(user: HalResource) {
  return {
    id: user.id,
    name: user.name,
    login: user.login,
    email: user.email,
    status: user.status,
    admin: user.admin,
    self: link(user, "self"),
  };
}

export function summarizeReference(resource: HalResource) {
  return {
    id: resource.id,
    name: resource.name,
    position: resource.position,
    isDefault: resource.isDefault,
    isClosed: resource.isClosed,
    color: resource.color,
    status: resource.status,
    startDate: resource.startDate,
    endDate: resource.endDate,
  };
}

export function summarizeRelation(resource: HalResource) {
  return {
    id: resource.id,
    type: resource.type,
    reverseType: resource.reverseType,
    description: resource.description,
    lag: resource.lag,
    from: link(resource, "from"),
    to: link(resource, "to"),
  };
}

export function summarizeNotification(resource: HalResource) {
  return {
    id: resource.id,
    subject: resource.subject,
    reason: resource.reason,
    read: resource.readIAN,
    createdAt: resource.createdAt,
    updatedAt: resource.updatedAt,
    project: link(resource, "project"),
    actor: link(resource, "actor"),
    activity: link(resource, "activity"),
    relatedResource: link(resource, "resource"),
  };
}

export function contentTypeFor(path: string): string {
  const known: Record<string, string> = {
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".csv": "text/csv",
    ".json": "application/json",
    ".xml": "application/xml",
    ".yaml": "application/yaml",
    ".yml": "application/yaml",
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".zip": "application/zip",
  };
  return known[extname(path).toLowerCase()] ?? "application/octet-stream";
}

export function assertAllowedUploadPath(
  filePath: string,
  configuredRoots = process.env.OPENPROJECT_ALLOWED_UPLOAD_DIRS,
): string {
  const resolvedFile = realpathSync(filePath);
  const roots = (
    configuredRoots
      ? configuredRoots.split(delimiter).filter(Boolean)
      : [process.cwd()]
  ).map((root) => realpathSync(root));
  const allowed = roots.some((root) => {
    const child = relative(root, resolvedFile);
    return child === "" || (!child.startsWith("..") && !isAbsolute(child));
  });
  if (!allowed) {
    throw new Error(
      "Upload path is outside OPENPROJECT_ALLOWED_UPLOAD_DIRS " +
        `(default: current working directory): ${resolvedFile}`,
    );
  }
  return resolvedFile;
}
