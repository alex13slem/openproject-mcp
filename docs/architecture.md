# Architecture

The project is intentionally small: any MCP client starts one local stdio
process, and that process talks directly to the configured OpenProject API v3
instance.

```mermaid
flowchart LR
    User[User] --> Client[MCP Client]
    Client <-->|MCP over stdio| Server[OpenProject MCP server]
    Server --> Tools[Domain tool modules]
    Tools --> ApiClient[OpenProject API client]
    ApiClient <-->|HTTPS + HAL/JSON| API[OpenProject API v3]
    Env[Environment / optional env file] --> Server
```

## Components

- `src/server.ts` is the thin stdio entrypoint: loads configuration, creates
  the API client and MCP server, attaches `StdioServerTransport`, and closes
  cleanly on `SIGINT`/`SIGTERM`.
- `src/create-server.ts` constructs `McpServer` with the package version and
  standard protocol `instructions`, then registers all tool modules.
- `src/config.ts` resolves the optional env file
  (`$XDG_CONFIG_HOME/openproject-mcp/env` or `~/.config/openproject-mcp/env`),
  loads missing variables, and validates configuration bounds.
- `src/toolset.ts` filters registrations before `server.connect()` when
  `OPENPROJECT_TOOLSET=core` is set, without overriding SDK handlers or
  emitting runtime list-changed notifications.
- `src/openproject-api.ts` owns HTTP authentication, HAL collection helpers,
  filter encoding, multipart transfers, update payloads, timeouts, and API error
  handling.
- `src/tools/` splits the 41 tools into focused domain modules (`projects.ts`,
  `work-packages.ts`, `attachments.ts`, `relations-watchers.ts`,
  `workspace.ts`) with shared schemas, annotations, and summarizers in
  `shared.ts`.
- `tests/openproject-api.test.ts` covers config validation, request
  construction, headers, errors, HAL helpers, filters, and optimistic-lock
  update payloads.
- `tests/mcp-server.test.ts` connects the official MCP SDK `Client` over
  `InMemoryTransport` to verify protocol metadata, instructions, JSON Schemas,
  annotations, core toolset filtering, pagination, and upload path guards.

## Write path

OpenProject work-package updates use optimistic concurrency:

1. The server reads the current work package.
2. It copies the current `lockVersion` into the update payload.
3. It sends only the fields requested by the user.
4. OpenProject rejects the update if another client changed the work package
   first.

This avoids silently overwriting concurrent changes.

## Security boundaries

- The API token stays in the local environment or private env file and is sent
  only to the configured OpenProject origin.
- The MCP server communicates with the MCP client over local standard
  input/output.
- OpenProject remains the authorization authority; the server cannot exceed
  the API token owner's permissions.
- Every tool sets explicit MCP annotations (`readOnlyHint`, `destructiveHint`,
  `idempotentHint`, `openWorldHint`) so clients can apply appropriate
  confirmation policies.
- Server instructions direct clients to require explicit, unambiguous requests
  before performing writes or deletions.
- The generic read escape hatch rejects absolute URLs and paths outside
  `/api/v3`, so the configured OpenProject origin remains the only network
  destination.
- Attachment downloads and local-file uploads enforce explicit byte limits;
  uploads also resolve symlinks/junctions and stay inside configured
  allowlisted roots.
