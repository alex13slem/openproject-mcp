import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
import { createOpenProjectServer } from "./create-server.js";
import { createOpenProjectApi } from "./openproject-api.js";

let config;
try {
  config = loadConfig();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const api = createOpenProjectApi(
  config.baseUrl,
  config.apiToken,
  fetch,
  config.timeoutMs,
  config.authMode,
);

const server = createOpenProjectServer({
  api,
  baseUrl: config.baseUrl,
  defaultPageSize: config.defaultPageSize,
  toolset: config.toolset,
});

const shutdown = () => {
  void server.close().finally(() => process.exit(0));
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

await server.connect(new StdioServerTransport());
