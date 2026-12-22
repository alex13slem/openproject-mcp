# Troubleshooting

## Environment variables or env file not found

Pass `OPENPROJECT_URL` and `OPENPROJECT_API_TOKEN` in your MCP client's `env`
configuration, or create the default env file and restrict its permissions:

```bash
mkdir -p ~/.config/openproject-mcp
cp .env.example ~/.config/openproject-mcp/env
chmod 600 ~/.config/openproject-mcp/env
```

On Windows PowerShell:

```powershell
$envDir = Join-Path $HOME ".config\openproject-mcp"
New-Item -ItemType Directory -Force $envDir
Copy-Item .env.example (Join-Path $envDir "env")
```

To use a different location, set `OPENPROJECT_ENV_FILE` to the absolute path of
your file. If `XDG_CONFIG_HOME` is set, the default path is
`$XDG_CONFIG_HOME/openproject-mcp/env`.

## OpenProject returns 401 or 403

- Confirm that the API token is active and copied without surrounding spaces.
- Confirm that `OPENPROJECT_URL` points to the instance root, not `/api/v3`.
- Check that the token owner can access the requested project in OpenProject.
- Try `OPENPROJECT_AUTH_MODE=bearer` if your OpenProject 17.2+ instance
  requires bearer auth.
- Revoke and replace the token if it may have been exposed.

## Your MCP client cannot find the tools

- Verify the `command` (`npx`, `bun`, `node`, or `docker`) and arguments in
  your client's MCP configuration.
- Confirm `OPENPROJECT_URL` and `OPENPROJECT_API_TOKEN` (or
  `OPENPROJECT_ENV_FILE`) are passed cleanly.
- Restart or start a new session in your MCP client after changing config.
- If running from source, confirm `bun install --frozen-lockfile` and
  `bun run build` (when running `dist/openproject-mcp.js` with Node) succeeded.

## A work-package update conflicts

OpenProject uses `lockVersion` to prevent lost updates. Retry the request after
reading the work package again so the server can use its latest version.

## Dependency installation reports a frozen lockfile error

Use the committed Bun version and do not edit dependency versions without also
updating `bun.lock`:

```bash
bun install
bun run check
```

Commit both `package.json` and `bun.lock` when dependencies change.

## Collecting diagnostics

Include the operating system, Bun/Node version, MCP client name and version,
OpenProject version, tool name, and sanitized error message in a bug report.
Never include tokens, private instance URLs, customer data, or complete private
API responses.
