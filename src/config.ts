import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { parseToolset, type Toolset } from "./toolset.js";

export type OpenProjectConfig = {
  baseUrl: string;
  apiToken: string;
  timeoutMs: number;
  defaultPageSize: number;
  authMode: "basic" | "bearer";
  toolset: Toolset;
};

export function resolveEnvFile(
  explicitPath?: string,
  home = homedir(),
  _fileExists: (path: string) => boolean = existsSync,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const configured = explicitPath ?? env.OPENPROJECT_ENV_FILE;
  if (configured) {
    return isAbsolute(configured) ? configured : resolve(configured);
  }

  const configHome = env.XDG_CONFIG_HOME || join(home, ".config");
  return join(configHome, "openproject-mcp", "env");
}

export function loadEnvFile(
  path: string,
  targetEnv: NodeJS.ProcessEnv = process.env,
): void {
  const source = readFileSync(path, "utf8");
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 1) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!targetEnv[key]) targetEnv[key] = value;
  }
}

export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  options: {
    home?: string;
    fileExists?: (path: string) => boolean;
    readEnvFile?: (path: string, targetEnv: NodeJS.ProcessEnv) => void;
  } = {},
): OpenProjectConfig {
  const fileExists = options.fileExists ?? existsSync;
  const readEnv = options.readEnvFile ?? loadEnvFile;
  const envFile = resolveEnvFile(undefined, options.home, fileExists, env);

  if (
    (!(env.OPENPROJECT_URL ?? env.OPENPROJECT_BASE_URL) ||
      !(env.OPENPROJECT_API_TOKEN ?? env.OPENPROJECT_API_KEY)) &&
    fileExists(envFile)
  ) {
    readEnv(envFile, env);
  }

  const baseUrl = (
    env.OPENPROJECT_URL ?? env.OPENPROJECT_BASE_URL
  )?.replace(/\/$/, "");
  const apiToken = env.OPENPROJECT_API_TOKEN ?? env.OPENPROJECT_API_KEY;
  if (!baseUrl || !apiToken) {
    throw new Error(
      "OPENPROJECT_URL and OPENPROJECT_API_TOKEN are required either as " +
        `environment variables or in ${envFile}. OPENPROJECT_BASE_URL and ` +
        "OPENPROJECT_API_KEY are accepted as compatibility aliases.",
    );
  }

  const timeoutMs = Number(env.OPENPROJECT_TIMEOUT_MS ?? "30000");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 300_000) {
    throw new Error("OPENPROJECT_TIMEOUT_MS must be between 1000 and 300000");
  }

  const defaultPageSize = Number(env.OPENPROJECT_PAGE_SIZE ?? "25");
  if (
    !Number.isInteger(defaultPageSize) ||
    defaultPageSize < 1 ||
    defaultPageSize > 100
  ) {
    throw new Error("OPENPROJECT_PAGE_SIZE must be between 1 and 100");
  }

  const authMode = env.OPENPROJECT_AUTH_MODE ?? "basic";
  if (authMode !== "basic" && authMode !== "bearer") {
    throw new Error("OPENPROJECT_AUTH_MODE must be basic or bearer");
  }

  const toolset = parseToolset(env);

  return {
    baseUrl,
    apiToken,
    timeoutMs,
    defaultPageSize,
    authMode,
    toolset,
  };
}
