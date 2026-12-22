# OpenProject MCP Server

<p align="center">
  <img src="assets/banner-v3.svg" alt="OpenProject MCP Server" width="100%">
</p>

[![CI](https://github.com/alex13slem/openproject-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/alex13slem/openproject-mcp/actions/workflows/ci.yml)
[![GitHub release](https://img.shields.io/github/v/release/alex13slem/openproject-mcp)](https://github.com/alex13slem/openproject-mcp/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![OpenProject API v3](https://img.shields.io/badge/OpenProject-API%20v3-1A67A3)](https://www.openproject.org/docs/api/)
[![GitHub stars](https://img.shields.io/github/stars/alex13slem/openproject-mcp?style=flat)](https://github.com/alex13slem/openproject-mcp/stargazers)

**Manage OpenProject from any MCP-compatible client — projects, work packages,
attachments, relations, boards, users, watchers, and notifications.** This free,
open-source stdio MCP server exposes 41 focused OpenProject API v3 tools and
works with both Community and Enterprise editions.

<p align="center">
  <img src="assets/demo.svg" alt="An MCP client finding and updating an OpenProject work package" width="900">
</p>

## Why this project

- **Broad read and write coverage:** manage projects and work packages, upload
  attachments, connect related tasks, inspect boards, and handle notifications.
- **Community Edition friendly:** uses the standard OpenProject API v3 rather
  than requiring an Enterprise add-on.
- **Client-agnostic & standards-compliant:** follows the official Model Context
  Protocol specification over stdio with full JSON Schema validation, explicit
  tool annotations, and built-in server instructions.
- **Runs locally:** credentials stay on your machine, and OpenProject remains
  the source of truth for permissions.

OpenProject also provides an official MCP server in Professional plans and
above. As of July 2026, that server exposes read-only tools. This community
project is a good fit when you need write operations or Community Edition
support. See the
[official MCP documentation](https://www.openproject.org/docs/system-admin-guide/integrations/mcp-server/)
for the current capabilities of OpenProject's server.

## What it can do

- Create, inspect, update, count, archive, and delete projects.
- Search work packages with native filters, sorting, and pagination metadata.
- Create and update tasks, dates, estimates, progress, hierarchy, assignees,
  responsible users, priorities, statuses, and versions.
- Read activity history, add comments, and delete work packages.
- List, download, upload, and delete attachments with size limits.
- Create and inspect work-package relations and manage watchers.
- Find users and valid assignees, including without global user-list access.
- Read and clear notifications and inspect Kanban-style boards.
- Discover statuses, priorities, types, and project versions.
- Read otherwise unsupported API v3 resources through a restricted GET-only
  escape hatch.

## Example workflow

```text
You:       Find checkout-related tasks in the Storefront project.
Assistant: I found #142 "Handle expired checkout sessions" and
           #157 "Add payment retry telemetry".

You:       Add a comment to #142 saying the API fix is ready for review.
Assistant: Added the comment to work package #142.
```

## Requirements

- Node.js 20+ (when running via `npx` or Docker) or [Bun](https://bun.sh/) 1.3+
  (when running from source or developing)
- Any MCP client that supports stdio MCP servers
- An OpenProject API token with access to the projects you want to manage

## Configuration

The server is published under `io.github.alex13slem/openproject` in the official
MCP Registry. Configure it in your MCP client using any of the options below.

### Run via npm (`npx`)

```json
{
  "mcpServers": {
    "openproject": {
      "command": "npx",
      "args": ["-y", "@alex13slem/openproject-mcp"],
      "env": {
        "OPENPROJECT_URL": "https://tasks.example.com",
        "OPENPROJECT_API_TOKEN": "your-api-token"
      }
    }
  }
}
```

### Run from source with Bun

```bash
git clone https://github.com/alex13slem/openproject-mcp.git
cd openproject-mcp
bun install --frozen-lockfile
```

```json
{
  "mcpServers": {
    "openproject": {
      "command": "bun",
      "args": ["/full/path/to/openproject-mcp/src/server.ts"],
      "env": {
        "OPENPROJECT_URL": "https://tasks.example.com",
        "OPENPROJECT_API_TOKEN": "your-api-token"
      }
    }
  }
}
```

### Run with Docker

```bash
docker build -t openproject-mcp .
```

```json
{
  "mcpServers": {
    "openproject": {
      "command": "docker",
      "args": [
        "run",
        "--rm",
        "-i",
        "-e",
        "OPENPROJECT_URL",
        "-e",
        "OPENPROJECT_API_TOKEN",
        "openproject-mcp"
      ],
      "env": {
        "OPENPROJECT_URL": "https://tasks.example.com",
        "OPENPROJECT_API_TOKEN": "your-api-token"
      }
    }
  }
}
```

### Using an environment file

If `OPENPROJECT_URL` or `OPENPROJECT_API_TOKEN` is not set in the process
environment, the server reads a private env file from `OPENPROJECT_ENV_FILE`,
or defaults to:

- `$XDG_CONFIG_HOME/openproject-mcp/env` when `XDG_CONFIG_HOME` is set
- `~/.config/openproject-mcp/env` otherwise (including Windows)

Copy `.env.example` to that location, restrict its permissions, and fill in
your values:

```bash
mkdir -p ~/.config/openproject-mcp
cp .env.example ~/.config/openproject-mcp/env
chmod 600 ~/.config/openproject-mcp/env
```

```dotenv
OPENPROJECT_URL=https://tasks.example.com
OPENPROJECT_API_TOKEN=your-api-token
```

### Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENPROJECT_URL` | required | Root URL of the OpenProject instance |
| `OPENPROJECT_API_TOKEN` | required | OpenProject API token |
| `OPENPROJECT_ENV_FILE` | `~/.config/openproject-mcp/env` | Optional path to a private env file |
| `OPENPROJECT_PAGE_SIZE` | `25` | Default collection page size, from 1 to 100 |
| `OPENPROJECT_TIMEOUT_MS` | `30000` | Request timeout, from 1000 to 300000 milliseconds |
| `OPENPROJECT_AUTH_MODE` | `basic` | Use `basic` for broad compatibility or `bearer` for OpenProject 17.2+ |
| `OPENPROJECT_ALLOWED_UPLOAD_DIRS` | Current working directory | Platform-separated directories from which upload tools may read files |
| `OPENPROJECT_TOOLSET` | `all` | `core` to register only the 20 essential tools, `all` for the full 41-tool surface |

Existing configurations may use `OPENPROJECT_BASE_URL` and
`OPENPROJECT_API_KEY` as compatibility aliases.

## Tools

The 41 tools form one consistent OpenProject API v3 surface:

| Area | Read tools | Write tools |
| --- | --- | --- |
| Projects | `list_projects`, `get_project`, `count_projects` | `create_project`, `update_project`, `delete_project` |
| Work packages | `search_work_packages`, `get_work_package`, `count_work_packages`, `list_work_package_activities` | `create_work_package`, `update_work_package`, `add_work_package_comment`, `delete_work_package` |
| Attachments | `list_work_package_attachments`, `get_work_package_attachment` | `upload_work_package_attachment`, `delete_work_package_attachment` |
| Relations | `list_work_package_relations`, `get_work_package_relation` | `create_work_package_relation`, `delete_work_package_relation` |
| Users | `get_current_user`, `list_users`, `get_user`, `list_available_assignees` | — |
| Watchers | `list_work_package_watchers` | `add_work_package_watcher`, `remove_work_package_watcher` |
| Notifications | `list_notifications`, `get_notification` | `mark_notification_read`, `mark_all_notifications_read` |
| Boards | `list_boards`, `get_board`, `list_board_lanes` | — |
| Reference data | `list_work_package_types`, `list_work_package_statuses`, `list_work_package_priorities`, `list_project_versions` | — |
| Advanced | `get_openproject_api` | — |

List and search tools return pagination metadata (`total`, `count`, `offset`,
`pageSize`, `hasMore`) alongside `elements`. Every tool publishes standard MCP
annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`,
`openWorldHint`) so clients can apply appropriate confirmation policies.
`get_openproject_api` accepts only relative GET paths under `/api/v3` and
cannot call another host.

Setting `OPENPROJECT_TOOLSET=core` registers only the 20 essential tools
before the server connects (with no runtime `tools/list_changed` churn),
leaving remaining read paths accessible via `get_openproject_api`.

## OpenProject's MCP server compared

| Capability | This project | OpenProject MCP server |
| --- | --- | --- |
| Community Edition | Yes | Enterprise add-on |
| Search and read | Yes | Yes |
| Create, update, comment, relate, and attach | Yes | Read-only as of July 2026 |
| Deployment | Local stdio process | Built into OpenProject |

The official server may be preferable for centrally administered, multi-user
OAuth deployments. This project is aimed at users who want a portable,
client-agnostic integration with write-capable workflows.

## Documentation

- [Architecture and security boundaries](docs/architecture.md)
- [Troubleshooting](docs/troubleshooting.md)
- [Roadmap](ROADMAP.md)
- [Changelog](CHANGELOG.md)
- [Contributing](CONTRIBUTING.md)

## Community

- Ask setup questions and share workflows in
  [GitHub Discussions](https://github.com/alex13slem/openproject-mcp/discussions).
- Report reproducible bugs with the
  [bug template](https://github.com/alex13slem/openproject-mcp/issues/new?template=bug_report.yml).
- Propose focused improvements with the
  [feature template](https://github.com/alex13slem/openproject-mcp/issues/new?template=feature_request.yml).

Please do not include API tokens, private instance URLs, or customer data in
public posts.

## Development

```bash
bun install --frozen-lockfile
bun run check
bun run build
```

Generate a local coverage report with:

```bash
bun run test:coverage
```

Tests verify both the API client helpers and the live MCP protocol surface via
the official SDK `Client` over `InMemoryTransport`. See
[CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Project layout

```text
.
├── src/
│   ├── server.ts                # Stdio entrypoint
│   ├── create-server.ts         # McpServer factory and server instructions
│   ├── config.ts                # Environment and config loading/validation
│   ├── openproject-api.ts       # HTTP client, HAL helpers, and path guards
│   ├── toolset.ts               # Core/full toolset selection before connect
│   └── tools/
│       ├── shared.ts            # Annotations, pagination, and summarizers
│       ├── projects.ts          # Project tools
│       ├── work-packages.ts     # Work-package tools
│       ├── attachments.ts       # Attachment tools
│       ├── relations-watchers.ts # Relation and watcher tools
│       └── workspace.ts         # Users, reference data, notifications, boards, GET escape hatch
├── tests/
│   ├── mcp-server.test.ts       # Protocol-level tests via MCP SDK Client
│   └── openproject-api.test.ts  # Config, API client, and helper unit tests
├── docs/                        # Architecture and troubleshooting guides
├── Dockerfile                   # Multi-stage local Docker build
└── server.json                  # MCP Registry metadata
```

## Project status

This project is community-maintained and is not affiliated with or endorsed by
OpenProject GmbH. OpenProject is a trademark of OpenProject GmbH.

If this integration saves you time, consider
[starring the repository](https://github.com/alex13slem/openproject-mcp) to
help other OpenProject users discover it.

## License

[MIT](LICENSE)
