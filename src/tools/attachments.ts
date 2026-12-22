import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";
import { z } from "zod";
import {
  compactAttachment,
  elements,
  isTextAttachment,
  type OpenProjectApi,
} from "../openproject-api.js";
import type { ToolRegistrar } from "../toolset.js";
import {
  assertAllowedUploadPath,
  contentTypeFor,
  CREATE_ANNOTATIONS,
  DESTRUCTIVE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
  result,
} from "./shared.js";

export function registerAttachmentTools(
  server: ToolRegistrar,
  api: OpenProjectApi,
) {
  server.registerTool(
    "list_work_package_attachments",
    {
      description:
        "List metadata for files attached directly to a work package. Use before get_work_package_attachment to verify the attachment ID and size; no file content is downloaded.",
      inputSchema: { workPackageId: z.number().int().positive() },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ workPackageId }) => {
      const response = await api(
        `/api/v3/work_packages/${workPackageId}/attachments`,
      );
      return result(elements(response).map(compactAttachment));
    },
  );

  server.registerTool(
    "get_work_package_attachment",
    {
      description:
        "Download one verified attachment from a work package. Use after listing attachments. Text files return readable text; binary files return an embedded base64 MCP resource. The call fails before or during transfer if maxBytes is exceeded and does not write to disk.",
      inputSchema: {
        workPackageId: z.number().int().positive(),
        attachmentId: z.number().int().positive(),
        maxBytes: z
          .number()
          .int()
          .min(1)
          .max(5_000_000)
          .default(1_000_000)
          .describe("Maximum bytes to return, default 1 MB and hard limit 5 MB"),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ workPackageId, attachmentId, maxBytes }) => {
      const response = await api(
        `/api/v3/work_packages/${workPackageId}/attachments`,
      );
      const attachment = elements(response).find(
        (candidate) => candidate.id === attachmentId,
      );
      if (!attachment) {
        throw new Error(
          `Attachment ${attachmentId} does not belong to work package ${workPackageId}`,
        );
      }

      const fileName = attachment.fileName ?? `attachment-${attachmentId}`;
      const fileSize = attachment.fileSize ?? attachment.filesize;
      if (typeof fileSize === "number" && fileSize > maxBytes) {
        throw new Error(
          `Attachment is ${fileSize} bytes; increase maxBytes to read it (maximum 5000000)`,
        );
      }

      const downloaded = await api.download(
        `/api/v3/attachments/${attachmentId}/content`,
        maxBytes,
      );
      const contentType = attachment.contentType ?? downloaded.contentType;
      const metadata = JSON.stringify(
        { workPackageId, ...compactAttachment(attachment), contentType },
        null,
        2,
      );

      if (isTextAttachment(fileName, contentType)) {
        return {
          content: [
            { type: "text" as const, text: metadata },
            {
              type: "text" as const,
              text: new TextDecoder().decode(downloaded.bytes),
            },
          ],
        };
      }

      return {
        content: [
          { type: "text" as const, text: metadata },
          {
            type: "resource" as const,
            resource: {
              uri: `openproject://work-packages/${workPackageId}/attachments/${attachmentId}/${encodeURIComponent(fileName)}`,
              mimeType: contentType,
              blob: Buffer.from(downloaded.bytes).toString("base64"),
            },
          },
        ],
      };
    },
  );

  server.registerTool(
    "upload_work_package_attachment",
    {
      description:
        "Read one explicit allowlisted local file and upload it to a work package. Use only when the user identified both the file and target task. Paths must be under OPENPROJECT_ALLOWED_UPLOAD_DIRS (default: current working directory). The call rejects files above maxBytes, sends bytes only to the configured OpenProject origin, creates a permanent attachment, and never modifies the local file.",
      inputSchema: {
        workPackageId: z.number().int().positive(),
        filePath: z
          .string()
          .min(1)
          .describe("Explicit local file path to read and upload"),
        description: z.string().optional(),
        maxBytes: z
          .number()
          .int()
          .min(1)
          .max(50_000_000)
          .default(10_000_000)
          .describe("Maximum local file size, default 10 MB and hard limit 50 MB"),
      },
      annotations: CREATE_ANNOTATIONS,
    },
    async ({ workPackageId, filePath, description, maxBytes }) => {
      const allowedPath = assertAllowedUploadPath(filePath);
      const fileSize = statSync(allowedPath).size;
      if (fileSize > maxBytes) {
        throw new Error(
          `File is ${fileSize} bytes; the configured limit is ${maxBytes} bytes`,
        );
      }
      const uploaded = await api.upload(
        `/api/v3/work_packages/${workPackageId}/attachments`,
        basename(allowedPath),
        contentTypeFor(allowedPath),
        readFileSync(allowedPath),
        description,
      );
      return result(compactAttachment(uploaded));
    },
  );

  server.registerTool(
    "delete_work_package_attachment",
    {
      description:
        "Permanently delete one attachment by attachment ID. Use only after list_work_package_attachments verifies the file and ID; this is destructive and does not delete the work package.",
      inputSchema: { attachmentId: z.number().int().positive() },
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    async ({ attachmentId }) => {
      await api(`/api/v3/attachments/${attachmentId}`, { method: "DELETE" });
      return result({ deleted: attachmentId });
    },
  );
}
