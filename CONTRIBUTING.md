# Contributing

Contributions are welcome. Please open an issue before starting a substantial
change so the approach can be discussed first.

## Development setup

1. Install Bun 1.3 or newer.
2. Install dependencies and run checks from the repository root:

   ```bash
   bun install --frozen-lockfile
   bun run check
   bun run build
   ```

Use a test OpenProject instance or a least-privilege token while developing.
Never include tokens, environment files, customer data, or private instance
URLs in commits, issues, logs, or screenshots.

## Pull requests

- Keep each pull request focused.
- Explain user-visible behavior and validation steps.
- Add or update documentation when behavior changes.
- Add tests for request-building, API, and MCP protocol behavior changes.
- Use Conventional Commits, for example `feat: add status lookup` or
  `fix: preserve work package lock version`.
