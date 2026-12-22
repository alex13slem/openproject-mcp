import { describe, expect, test } from "bun:test";
import { join, resolve } from "node:path";
import {
  assertApiV3Path,
  buildCollectionPath,
  buildWorkPackageSearchPath,
  buildWorkPackageUpdatePayload,
  collectionResult,
  compact,
  compactAttachment,
  compactWorkPackage,
  createOpenProjectApi,
  elements,
  isTextAttachment,
  workPackageWebUrl,
} from "../src/openproject-api.js";
import { loadConfig, resolveEnvFile } from "../src/config.js";

describe("configuration", () => {
  test("uses a vendor-neutral config path under ~/.config by default", () => {
    const home = join("home", "test");
    expect(resolveEnvFile(undefined, home, () => false, {})).toBe(
      join(home, ".config", "openproject-mcp", "env"),
    );
  });

  test("respects XDG_CONFIG_HOME when set", () => {
    const xdg = join("custom", "xdg");
    expect(
      resolveEnvFile(undefined, join("home", "test"), () => false, {
        XDG_CONFIG_HOME: xdg,
      }),
    ).toBe(join(xdg, "openproject-mcp", "env"));
  });

  test("prefers an explicitly configured environment file", () => {
    const explicitPath = join(process.cwd(), "secure", "openproject.env");
    expect(
      resolveEnvFile(explicitPath, join("home", "test"), () => false, {}),
    ).toBe(resolve(explicitPath));
    expect(
      resolveEnvFile(undefined, join("home", "test"), () => false, {
        OPENPROJECT_ENV_FILE: explicitPath,
      }),
    ).toBe(resolve(explicitPath));
  });

  test("validates OpenProject configuration options", () => {
    const config = loadConfig(
      {
        OPENPROJECT_URL: "https://tasks.example.com/",
        OPENPROJECT_API_TOKEN: "secret-token",
        OPENPROJECT_PAGE_SIZE: "40",
        OPENPROJECT_TIMEOUT_MS: "15000",
        OPENPROJECT_AUTH_MODE: "bearer",
        OPENPROJECT_TOOLSET: "core",
      },
      { fileExists: () => false },
    );

    expect(config).toEqual({
      baseUrl: "https://tasks.example.com",
      apiToken: "secret-token",
      defaultPageSize: 40,
      timeoutMs: 15000,
      authMode: "bearer",
      toolset: "core",
    });

    expect(() =>
      loadConfig(
        {
          OPENPROJECT_URL: "https://tasks.example.com",
          OPENPROJECT_API_TOKEN: "t",
          OPENPROJECT_TOOLSET: "invalid",
        },
        { fileExists: () => false },
      ),
    ).toThrow(/OPENPROJECT_TOOLSET/);

    expect(() =>
      loadConfig(
        {
          OPENPROJECT_URL: "https://tasks.example.com",
          OPENPROJECT_API_TOKEN: "t",
          OPENPROJECT_PAGE_SIZE: "0",
        },
        { fileExists: () => false },
      ),
    ).toThrow(/OPENPROJECT_PAGE_SIZE/);

    expect(() =>
      loadConfig(
        {
          OPENPROJECT_URL: "https://tasks.example.com",
          OPENPROJECT_API_TOKEN: "t",
          OPENPROJECT_TIMEOUT_MS: "500",
        },
        { fileExists: () => false },
      ),
    ).toThrow(/OPENPROJECT_TIMEOUT_MS/);

    expect(() =>
      loadConfig(
        {
          OPENPROJECT_URL: "https://tasks.example.com",
          OPENPROJECT_API_TOKEN: "t",
          OPENPROJECT_AUTH_MODE: "oauth",
        },
        { fileExists: () => false },
      ),
    ).toThrow(/OPENPROJECT_AUTH_MODE/);
  });

  test("accepts OPENPROJECT_BASE_URL and OPENPROJECT_API_KEY aliases", () => {
    const config = loadConfig(
      {
        OPENPROJECT_BASE_URL: "https://alias.example.com",
        OPENPROJECT_API_KEY: "alias-key",
      },
      { fileExists: () => false },
    );
    expect(config.baseUrl).toBe("https://alias.example.com");
    expect(config.apiToken).toBe("alias-key");
    expect(config.toolset).toBe("all");
    expect(config.defaultPageSize).toBe(25);
  });
});

describe("createOpenProjectApi", () => {
  test("normalizes the base URL and sends required headers", async () => {
    let requestUrl = "";
    let requestInit: RequestInit | undefined;
    const api = createOpenProjectApi(
      "https://tasks.example.com/",
      "test-token",
      async (input, init) => {
        requestUrl = String(input);
        requestInit = init;
        return new Response(JSON.stringify({ id: 42, subject: "Ship it" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    );

    const result = await api("/api/v3/work_packages/42");
    const headers = new Headers(requestInit?.headers);

    expect(requestUrl).toBe("https://tasks.example.com/api/v3/work_packages/42");
    expect(headers.get("Accept")).toBe("application/hal+json");
    expect(headers.get("Authorization")).toBe(
      `Basic ${Buffer.from("apikey:test-token").toString("base64")}`,
    );
    expect(result).toEqual({ id: 42, subject: "Ship it" });
  });

  test("adds a JSON content type when sending a body", async () => {
    let requestInit: RequestInit | undefined;
    const api = createOpenProjectApi(
      "https://tasks.example.com",
      "test-token",
      async (_input, init) => {
        requestInit = init;
        return new Response("{}", { status: 200 });
      },
    );

    await api("/api/v3/work_packages/1", {
      method: "PATCH",
      body: JSON.stringify({ subject: "Updated" }),
    });

    expect(new Headers(requestInit?.headers).get("Content-Type")).toBe(
      "application/json",
    );
  });

  test("supports bearer authentication for newer OpenProject instances", async () => {
    let requestInit: RequestInit | undefined;
    const api = createOpenProjectApi(
      "https://tasks.example.com",
      "test-token",
      async (_input, init) => {
        requestInit = init;
        return new Response("{}", { status: 200 });
      },
      30_000,
      "bearer",
    );

    await api("/api/v3/users/me");

    expect(new Headers(requestInit?.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
  });

  test("reports OpenProject status and response details", async () => {
    const api = createOpenProjectApi(
      "https://tasks.example.com",
      "test-token",
      async () =>
        new Response(
          JSON.stringify({
            errorIdentifier: "urn:openproject-org:api:v3:errors:NotFound",
          }),
          { status: 404 },
        ),
    );

    await expect(api("/api/v3/work_packages/404")).rejects.toThrow(
      /OpenProject HTTP 404.*NotFound/,
    );
  });

  test("downloads authenticated attachment content with a size limit", async () => {
    let requestInit: RequestInit | undefined;
    const api = createOpenProjectApi(
      "https://tasks.example.com",
      "test-token",
      async (_input, init) => {
        requestInit = init;
        return new Response("attachment body", {
          status: 200,
          headers: { "Content-Type": "text/markdown", "Content-Length": "15" },
        });
      },
    );

    const downloaded = await api.download("/api/v3/attachments/4/content", 100);
    const headers = new Headers(requestInit?.headers);

    expect(headers.get("Accept")).toBe("*/*");
    expect(headers.get("Authorization")).toStartWith("Basic ");
    expect(downloaded.contentType).toBe("text/markdown");
    expect(new TextDecoder().decode(downloaded.bytes)).toBe("attachment body");
  });

  test("uploads attachment metadata and bytes as multipart form data", async () => {
    let requestInit: RequestInit | undefined;
    const api = createOpenProjectApi(
      "https://tasks.example.com",
      "test-token",
      async (_input, init) => {
        requestInit = init;
        return new Response(JSON.stringify({ id: 5, fileName: "notes.md" }), {
          status: 200,
        });
      },
    );

    const uploaded = await api.upload(
      "/api/v3/work_packages/4/attachments",
      "notes.md",
      "text/markdown",
      new TextEncoder().encode("hello"),
      "Release notes",
    );

    const form = requestInit?.body as FormData;
    expect(requestInit?.method).toBe("POST");
    expect(form).toBeInstanceOf(FormData);
    expect(form.get("file")).toBeInstanceOf(Blob);
    expect(new Headers(requestInit?.headers).has("Content-Type")).toBe(false);
    expect(uploaded).toEqual({ id: 5, fileName: "notes.md" });
  });

  test("rejects attachment downloads above the declared size limit", async () => {
    const api = createOpenProjectApi(
      "https://tasks.example.com",
      "test-token",
      async () =>
        new Response("too large", {
          status: 200,
          headers: { "Content-Length": "1000" },
        }),
    );

    await expect(
      api.download("/api/v3/attachments/4/content", 100),
    ).rejects.toThrow(/1000 bytes.*100 bytes/);
  });
});

describe("HAL helpers", () => {
  test("extracts embedded collection elements", () => {
    expect(elements({ _embedded: { elements: [{ id: 1 }, { id: 2 }] } })).toEqual(
      [{ id: 1 }, { id: 2 }],
    );
    expect(elements({})).toEqual([]);
  });

  test("compacts a resource to fields useful in tool results", () => {
    expect(
      compact({
        id: 7,
        subject: "Review API",
        lockVersion: 3,
        _links: { self: { href: "/api/v3/work_packages/7" } },
        ignored: "large payload",
      }),
    ).toEqual({
      id: 7,
      name: undefined,
      identifier: undefined,
      subject: "Review API",
      lockVersion: 3,
      links: { self: { href: "/api/v3/work_packages/7" } },
    });
  });

  test("compacts a work package without returning every HAL action link", () => {
    expect(
      compactWorkPackage(
        {
          id: 8,
          subject: "Due today",
          startDate: "2026-07-12",
          dueDate: "2026-07-13",
          percentageDone: 25,
          _links: {
            project: { href: "/api/v3/projects/2", title: "ERP" },
            status: { href: "/api/v3/statuses/7", title: "In progress" },
            assignee: { href: "/api/v3/users/4", title: "Alex" },
            update: { href: "/api/v3/work_packages/8/form" },
          },
        },
        "https://tasks.example.com/",
      ),
    ).toEqual({
      id: 8,
      subject: "Due today",
      url: "https://tasks.example.com/work_packages/8",
      startDate: "2026-07-12",
      dueDate: "2026-07-13",
      percentageDone: 25,
      project: { href: "/api/v3/projects/2", title: "ERP" },
      type: null,
      status: { href: "/api/v3/statuses/7", title: "In progress" },
      priority: null,
      assignee: { href: "/api/v3/users/4", title: "Alex" },
      self: null,
    });
  });

  test("builds clickable work package URLs", () => {
    expect(workPackageWebUrl("https://tasks.example.com/", 42)).toBe(
      "https://tasks.example.com/work_packages/42",
    );
    expect(
      workPackageWebUrl("https://tasks.example.com", undefined),
    ).toBeUndefined();
  });

  test("compacts attachment metadata and detects readable text files", () => {
    expect(
      compactAttachment({
        id: 3,
        fileName: "accounting.md",
        fileSize: 120,
        contentType: "application/octet-stream",
        status: "uploaded",
        _links: { author: { href: "/api/v3/users/2", title: "Alex" } },
      }),
    ).toEqual({
      id: 3,
      fileName: "accounting.md",
      fileSize: 120,
      contentType: "application/octet-stream",
      status: "uploaded",
      author: { href: "/api/v3/users/2", title: "Alex" },
      downloadLocation: null,
    });
    expect(isTextAttachment("accounting.md", "application/octet-stream")).toBe(
      true,
    );
    expect(isTextAttachment("report.pdf", "application/pdf")).toBe(false);
  });
});

describe("work package request builders", () => {
  test("encodes subject and project filters", () => {
    const path = buildWorkPackageSearchPath({
      query: "checkout flow",
      projectId: 12,
      pageSize: 25,
    });
    const url = new URL(path, "https://tasks.example.com");

    expect(url.pathname).toBe("/api/v3/work_packages");
    expect(url.searchParams.get("pageSize")).toBe("25");
    expect(JSON.parse(url.searchParams.get("filters") ?? "[]")).toEqual([
      { subject: { operator: "~", values: ["checkout flow"] } },
      { project: { operator: "=", values: ["12"] } },
    ]);
  });

  test("encodes assignee, due date, and open status filters", () => {
    const path = buildWorkPackageSearchPath({
      assigneeId: 7,
      dueDate: "2026-07-13",
      statusCategory: "open",
      pageSize: 50,
    });
    const url = new URL(path, "https://tasks.example.com");

    expect(JSON.parse(url.searchParams.get("filters") ?? "[]")).toEqual([
      { assignee: { operator: "=", values: ["7"] } },
      { dueDate: { operator: "=d", values: ["2026-07-13"] } },
      { status: { operator: "o", values: [] } },
    ]);
  });

  test("encodes an exact status ID", () => {
    const path = buildWorkPackageSearchPath({
      statusId: 4,
      pageSize: 50,
    });
    const url = new URL(path, "https://tasks.example.com");

    expect(JSON.parse(url.searchParams.get("filters") ?? "[]")).toEqual([
      { status: { operator: "=", values: ["4"] } },
    ]);
  });

  test("adds native filters, sorting, and pagination", () => {
    const path = buildWorkPackageSearchPath({
      filters: [{ field: "type", operator: "=", values: ["3"] }],
      sortBy: [["updatedAt", "desc"]],
      offset: 2,
      pageSize: 25,
    });
    const url = new URL(path, "https://tasks.example.com");

    expect(url.searchParams.get("offset")).toBe("2");
    expect(JSON.parse(url.searchParams.get("sortBy") ?? "[]")).toEqual([
      ["updatedAt", "desc"],
    ]);
    expect(JSON.parse(url.searchParams.get("filters") ?? "[]")).toEqual([
      { type: { operator: "=", values: ["3"] } },
    ]);
  });

  test("builds optimistic-lock update payloads", () => {
    expect(
      buildWorkPackageUpdatePayload(9, {
        subject: "Updated subject",
        description: "Progress details",
        assigneeId: null,
        priorityId: 4,
        statusId: 2,
      }),
    ).toEqual({
      lockVersion: 9,
      subject: "Updated subject",
      description: { format: "markdown", raw: "Progress details" },
      _links: {
        assignee: { href: null },
        priority: { href: "/api/v3/priorities/4" },
        status: { href: "/api/v3/statuses/2" },
      },
    });
  });
});

describe("collection helpers", () => {
  test("builds native OpenProject collection parameters", () => {
    const path = buildCollectionPath("/api/v3/users", {
      filters: [{ field: "name", operator: "~", values: ["Alex"] }],
      sortBy: [["name", "asc"]],
      offset: 2,
      pageSize: 10,
    });
    const url = new URL(path, "https://tasks.example.com");

    expect(url.searchParams.get("offset")).toBe("2");
    expect(url.searchParams.get("pageSize")).toBe("10");
    expect(JSON.parse(url.searchParams.get("filters") ?? "[]")).toEqual([
      { name: { operator: "~", values: ["Alex"] } },
    ]);
  });

  test("reports pagination and validates safe passthrough paths", () => {
    expect(
      collectionResult({ total: 25, count: 10, offset: 2, pageSize: 10 }),
    ).toEqual({
      total: 25,
      count: 10,
      offset: 2,
      pageSize: 10,
      hasMore: true,
    });
    expect(assertApiV3Path("/api/v3/queries/42?pageSize=5")).toBe(
      "/api/v3/queries/42?pageSize=5",
    );
    expect(() => assertApiV3Path("//evil.example/api/v3/users")).toThrow();
    expect(() => assertApiV3Path("/api/v3/../users")).toThrow();
    expect(() => assertApiV3Path("/api/v30/users")).toThrow();
    expect(() => assertApiV3Path("/api/v3/%2e%2e/users")).toThrow();
  });
});
