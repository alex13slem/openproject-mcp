# Changelog

All notable changes to this project are documented here. The project follows
[Semantic Versioning](https://semver.org/).

## Unreleased

### Changed

- Moved bundled SDK and Zod dependencies to `devDependencies` so `npm`/`npx`
  installs pull zero transitive packages.
- Moved the MCP server package to the repository root (`src/`, `tests/`, root
  `package.json`), renamed the npm package to `@alex13slem/openproject-mcp`,
  and renamed the repository to `openproject-mcp`.
- Removed vendor-specific plugin manifests, marketplace definitions, and
  client-specific install/uninstall scripts.
- Replaced the vendor-specific default env file path with
  `$XDG_CONFIG_HOME/openproject-mcp/env` (defaulting to
  `~/.config/openproject-mcp/env`).
- Split tool registrations into domain modules (`src/tools/*`), added standard
  MCP `instructions` and consistent `ToolAnnotations` across all 41 tools, and
  read server version from `package.json`.
- Switched `Dockerfile` to a multi-stage local build from repository sources.
- Replaced internal-field tests with protocol-level tests using the official
  MCP SDK `Client` and `InMemoryTransport`.

### Added

- Pre-registration `OPENPROJECT_TOOLSET=core|all` option (20 essential tools
  vs full 41-tool surface) without runtime `tools/list_changed` churn.

### Fixed

- `search_work_packages` now returns standard pagination metadata (`total`,
  `count`, `offset`, `pageSize`, `hasMore`, `elements`) matching other
  collection tools.
- `OPENPROJECT_PAGE_SIZE` now applies consistently across all paginated list
  tools.
- Cross-platform symlink/junction upload path check now passes on Windows
  without elevated privileges.

## 0.5.0 — 2026-07-14

### Added

- Project create, read, update, delete, filtering, pagination, and count tools.
- Work-package activity history, deletion, native filters, sorting, pagination,
  scheduling, estimates, progress, hierarchy, versions, and responsibility.
- Relation, watcher, user, available-assignee, notification, board, and
  reference-data tools.
- Attachment uploads and deletion with allowlisted local paths, symlink
  resolution, and explicit size controls.
- A restricted read-only escape hatch for relative OpenProject API v3 paths.
- Request timeout, default page-size, and authentication-mode configuration.

### Changed

- API-token authentication now defaults to broadly compatible Basic auth;
  Bearer auth remains available with `OPENPROJECT_AUTH_MODE=bearer`.
- Collection responses now include consistent pagination metadata and a
  `hasMore` indicator.
- GitHub workflows use the Node.js 24-based checkout action.

## 0.4.0 — 2026-07-14

### Added

- Work-package attachment listing and authenticated downloads.
- Direct text-file responses and embedded MCP resources for binary files, with
  configurable download size limits.

## 0.3.0 — 2026-07-14

### Added

- Published-package metadata and an npm executable for installation through
  MCP registries and clients.
- Official MCP Registry metadata and an OIDC-based publishing workflow.
- Direct OpenProject work-package URLs in compact search results and write
  responses.

### Changed

- Clarified Community Edition compatibility and the project's write-capable
  positioning relative to OpenProject's official MCP server.
- Added a visual example workflow and refreshed the project banner.
- Updated the roadmap after the v0.2.0 release.
- The MCP server can now read credentials directly from environment variables,
  while retaining support for the private environment file used by installers.

## 0.2.0 — 2026-07-14

### Added

- Cross-platform Bun installer with shell wrappers for macOS/Linux and
  PowerShell wrappers for Windows.
- CI coverage on Windows, macOS, and Linux.
- Work-package filters for assignee, current user, exact due date, and status.
- Compact work-package search results with scheduling and progress fields.
- Unit tests for authentication headers, API errors, HAL resources, filters,
  and optimistic-lock update payloads.
- Architecture, troubleshooting, and roadmap documentation.
- Project banner and expanded usage examples.

### Changed

- New installations use `~/.codex/openproject.env` on every desktop OS while
  retaining compatibility with the previous `~/.config/codex` location.
- Extracted OpenProject HTTP and payload logic into a testable API module.

## 0.1.0 — 2026-07-13

### Added

- Initial Codex plugin and MCP server.
- Project and work-package search tools.
- Work-package creation, updates, and comments.
- Installer, marketplace manifest, CI, and public project documentation.
