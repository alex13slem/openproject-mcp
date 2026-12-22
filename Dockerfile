FROM oven/bun:1.3-alpine AS build

WORKDIR /app
COPY package.json bun.lock tsconfig.json ./
RUN bun install --frozen-lockfile
COPY src ./src
RUN bun run build

FROM node:20-alpine

WORKDIR /app
COPY --from=build /app/dist/openproject-mcp.js ./dist/openproject-mcp.js
COPY --from=build /app/package.json ./package.json

ENTRYPOINT ["node", "/app/dist/openproject-mcp.js"]
